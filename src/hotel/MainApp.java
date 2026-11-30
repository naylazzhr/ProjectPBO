package hotel;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import hotel.model.DeluxeRoom;
import hotel.model.Guest;
import hotel.model.Payment;
import hotel.model.PaymentMethod;
import hotel.model.Reservation;
import hotel.model.ReservationStatus;
import hotel.model.Room;
import hotel.model.RoomStatus;
import hotel.model.StandardRoom;
import hotel.model.SuiteRoom;
import hotel.model.User;
import hotel.repository.GuestRepository;
import hotel.repository.PaymentRepository;
import hotel.repository.ReservationRepository;
import hotel.repository.RoomRepository;
import hotel.repository.UserRepository;
import hotel.util.HotelException;
import hotel.util.RoomNotAvailableException;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainApp {
    private static final RoomRepository ROOMS = new RoomRepository();
    private static final GuestRepository GUESTS = new GuestRepository();
    private static final ReservationRepository RESERVATIONS = new ReservationRepository();
    private static final PaymentRepository PAYMENTS = new PaymentRepository();
    private static final UserRepository USERS = new UserRepository();
    private static final String SESSION_COOKIE = "grandluxury_session";
    private static final long SESSION_TTL_SECONDS = Duration.ofHours(8).getSeconds();
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final ConcurrentHashMap<String, AuthSession> ACTIVE_SESSIONS = new ConcurrentHashMap<>();

    public static void main(String[] args) throws IOException {
        ROOMS.load();
        GUESTS.load();
        RESERVATIONS.load();
        PAYMENTS.load();
        USERS.load();
        normalizeFutureCheckIns();
        synchronizeRoomStatuses();

        int port = Integer.parseInt(System.getProperty("server.port", "8081"));
        HttpServer server = HttpServer.create(new InetSocketAddress(port), 0);

        server.createContext("/api/login", MainApp::handleLogin);
        server.createContext("/api/logout", MainApp::handleLogout);
        server.createContext("/api/rooms", MainApp::handleRooms);
        server.createContext("/api/guests", MainApp::handleGuests);
        server.createContext("/api/reservations", MainApp::handleReservations);
        server.createContext("/api/payments", MainApp::handlePayments);

        server.setExecutor(null);
        server.start();
        System.out.println("Backend Java berjalan di http://localhost:" + port);
    }

    private static void handleLogin(HttpExchange exchange) throws IOException {
        if (handleOptions(exchange)) {
            return;
        }
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            methodNotAllowed(exchange);
            return;
        }

        String body = bacaBody(exchange.getRequestBody());
        Optional<User> user = USERS.autentikasi(
                ambilNilaiString(body, "username").trim(),
                ambilNilaiString(body, "password")
        );
        if (user.isEmpty()) {
            sendError(exchange, 401, "Username atau password salah.");
            return;
        }

        invalidateSession(exchange);
        User authenticated = user.get();
        String sessionToken = createSession(authenticated.getRole());
        exchange.getResponseHeaders().add("Set-Cookie", sessionCookie(sessionToken));
        kirimResponse(exchange, 200, "{\"userId\":\"" + escape(authenticated.getUserId())
                + "\",\"username\":\"" + escape(authenticated.getUsername())
                + "\",\"role\":\"" + escape(authenticated.getRole()) + "\"}");
    }

    private static void handleLogout(HttpExchange exchange) throws IOException {
        if (handleOptions(exchange)) {
            return;
        }
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            methodNotAllowed(exchange);
            return;
        }

        invalidateSession(exchange);
        exchange.getResponseHeaders().add(
                "Set-Cookie",
                SESSION_COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
        );
        kirimResponse(exchange, 200, "{\"message\":\"Sesi berhasil diakhiri.\"}");
    }

    private static void handleRooms(HttpExchange exchange) throws IOException {
        if (handleOptions(exchange)) {
            return;
        }

        if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            kirimResponse(exchange, 200, roomsToJson(ROOMS.findAll()));
            return;
        }
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            methodNotAllowed(exchange);
            return;
        }
        if (!requireAdmin(exchange)) {
            return;
        }

        try {
            String body = bacaBody(exchange.getRequestBody());
            String nomor = ambilNilaiString(body, "nomor").trim();
            int lantai = ambilNilaiInt(body, "lantai", 1);
            String tipe = ambilNilaiString(body, "tipe").trim();
            double hargaDasar = ambilNilaiDouble(body, "hargaDasar", 300000);

            Room room;
            if ("DELUXE".equalsIgnoreCase(tipe)) {
                room = new DeluxeRoom(nomor, lantai, hargaDasar, RoomStatus.AVAILABLE);
            } else if ("SUITE".equalsIgnoreCase(tipe)) {
                room = new SuiteRoom(nomor, lantai, hargaDasar, RoomStatus.AVAILABLE);
            } else {
                room = new StandardRoom(nomor, lantai, hargaDasar, RoomStatus.AVAILABLE);
            }

            ROOMS.add(room);
            kirimResponse(exchange, 201, roomToJson(room));
        } catch (HotelException | IllegalArgumentException ex) {
            sendError(exchange, 400, ex.getMessage());
        }
    }

    private static String createSession(String role) {
        byte[] tokenBytes = new byte[32];
        SECURE_RANDOM.nextBytes(tokenBytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(tokenBytes);
        ACTIVE_SESSIONS.put(token, new AuthSession(role, Instant.now().plusSeconds(SESSION_TTL_SECONDS)));
        return token;
    }

    private static boolean requireAdmin(HttpExchange exchange) throws IOException {
        AuthSession session = getSession(exchange);
        if (session == null) {
            sendError(exchange, 401, "Sesi login tidak valid atau sudah berakhir. Silakan masuk kembali.");
            return false;
        }
        if (!"ADMIN".equals(session.role)) {
            sendError(exchange, 403, "Hanya admin yang dapat mengelola data kamar.");
            return false;
        }
        return true;
    }

    private static AuthSession getSession(HttpExchange exchange) {
        String token = getSessionToken(exchange);
        if (token == null) {
            return null;
        }

        AuthSession session = ACTIVE_SESSIONS.get(token);
        if (session != null && Instant.now().isAfter(session.expiresAt)) {
            ACTIVE_SESSIONS.remove(token, session);
            return null;
        }
        return session;
    }

    private static void invalidateSession(HttpExchange exchange) {
        String token = getSessionToken(exchange);
        if (token != null) {
            ACTIVE_SESSIONS.remove(token);
        }
    }

    private static String getSessionToken(HttpExchange exchange) {
        String cookieHeader = exchange.getRequestHeaders().getFirst("Cookie");
        if (cookieHeader == null) {
            return null;
        }
        for (String cookie : cookieHeader.split(";")) {
            String[] parts = cookie.trim().split("=", 2);
            if (parts.length == 2 && SESSION_COOKIE.equals(parts[0])) {
                return parts[1];
            }
        }
        return null;
    }

    private static String sessionCookie(String token) {
        return SESSION_COOKIE + "=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age="
                + SESSION_TTL_SECONDS;
    }

    private static final class AuthSession {
        private final String role;
        private final Instant expiresAt;

        private AuthSession(String role, Instant expiresAt) {
            this.role = role;
            this.expiresAt = expiresAt;
        }
    }

    private static void handleGuests(HttpExchange exchange) throws IOException {
        if (handleOptions(exchange)) {
            return;
        }

        if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            kirimResponse(exchange, 200, guestsToJson(GUESTS.findAll()));
            return;
        }
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            methodNotAllowed(exchange);
            return;
        }

        try {
            String body = bacaBody(exchange.getRequestBody());
            String category = ambilNilaiString(body, "category").trim();
            Guest guest = new Guest(
                    nextId("G", GUESTS.findAll(), Guest::getId),
                    ambilNilaiString(body, "nama").trim(),
                    ambilNilaiString(body, "nik").trim(),
                    ambilNilaiString(body, "noTelepon").trim(),
                    ambilNilaiString(body, "email").trim(),
                    category.isEmpty() ? "REGULAR" : category
            );
            GUESTS.add(guest);
            kirimResponse(exchange, 201, guestToJson(guest));
        } catch (IllegalArgumentException ex) {
            sendError(exchange, 400, ex.getMessage());
        } catch (IOException ex) {
            sendStorageError(exchange, "Gagal menyimpan data tamu.", ex);
        }
    }

    private static void handleReservations(HttpExchange exchange) throws IOException {
        if (handleOptions(exchange)) {
            return;
        }

        if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            kirimResponse(exchange, 200, reservationsToJson(RESERVATIONS.findAll()));
            return;
        }

        if ("POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            createReservation(exchange);
        } else if ("PUT".equalsIgnoreCase(exchange.getRequestMethod())) {
            updateReservation(exchange);
        } else {
            methodNotAllowed(exchange);
        }
    }

    private static void createReservation(HttpExchange exchange) throws IOException {
        try {
            String body = bacaBody(exchange.getRequestBody());
            String guestId = ambilNilaiString(body, "guestId").trim();
            String roomNumber = ambilNilaiString(body, "roomNumber").trim();
            LocalDate checkIn = LocalDate.parse(ambilNilaiString(body, "checkIn").trim());
            LocalDate checkOut = LocalDate.parse(ambilNilaiString(body, "checkOut").trim());

            Guest guest = GUESTS.findById(guestId).orElse(null);
            if (guest == null) {
                sendError(exchange, 404, "Tamu tidak ditemukan.");
                return;
            }
            Room room = ROOMS.findById(roomNumber).orElse(null);
            if (room == null) {
                sendError(exchange, 404, "Kamar tidak ditemukan.");
                return;
            }
            long nights = ChronoUnit.DAYS.between(checkIn, checkOut);
            if (nights <= 0) {
                sendError(exchange, 400, "Tanggal check-out harus setelah check-in.");
                return;
            }
            if (checkIn.isBefore(LocalDate.now())) {
                sendError(exchange, 400, "Tanggal check-in tidak boleh sebelum hari ini.");
                return;
            }
            if (room.getStatus() == RoomStatus.MAINTENANCE) {
                throw new RoomNotAvailableException("Kamar sedang dalam perawatan.");
            }
            if (!RESERVATIONS.findOverlapping(roomNumber, checkIn, checkOut).isEmpty()) {
                throw new RoomNotAvailableException("Kamar sudah memiliki reservasi pada tanggal tersebut.");
            }

            BigDecimal totalCost = BigDecimal.valueOf(room.hitungHargaPerMalam())
                    .multiply(BigDecimal.valueOf(nights));
            Reservation reservation = new Reservation(
                    nextId("R", RESERVATIONS.findAll(), Reservation::getId),
                    guest.getId(),
                    room.getNomor(),
                    checkIn,
                    checkOut,
                    ReservationStatus.BOOKED,
                    totalCost
            );

            boolean roomWasAvailable = room.getStatus() == RoomStatus.AVAILABLE;
            if (roomWasAvailable) {
                room.pesan();
            }
            try {
                if (roomWasAvailable) {
                    ROOMS.update(room);
                }
                RESERVATIONS.add(reservation);
            } catch (IOException | RuntimeException ex) {
                if (roomWasAvailable) {
                    try {
                        room.batalkanPesanan();
                        ROOMS.update(room);
                    } catch (RuntimeException rollbackError) {
                        ex.addSuppressed(rollbackError);
                    }
                }
                throw ex;
            }
            kirimResponse(exchange, 201, reservationToJson(reservation));
        } catch (DateTimeParseException ex) {
            sendError(exchange, 400, "Format tanggal tidak valid.");
        } catch (HotelException | IllegalArgumentException ex) {
            sendError(exchange, 400, ex.getMessage());
        } catch (IOException ex) {
            sendStorageError(exchange, "Gagal menyimpan reservasi.", ex);
        }
    }

    private static void updateReservation(HttpExchange exchange) throws IOException {
        String body = bacaBody(exchange.getRequestBody());
        String reservationId = ambilNilaiString(body, "reservationId").trim();
        String action = ambilNilaiString(body, "action").trim().toUpperCase();
        Reservation current = RESERVATIONS.findById(reservationId).orElse(null);
        if (current == null) {
            sendError(exchange, 404, "Reservasi tidak ditemukan.");
            return;
        }

        Room room = ROOMS.findById(current.getRoomNumber()).orElse(null);
        if (room == null) {
            sendError(exchange, 404, "Kamar untuk reservasi tidak ditemukan.");
            return;
        }

        boolean checkingIn = "CHECK_IN".equals(action);
        boolean checkingOut = "CHECK_OUT".equals(action);
        if (!checkingIn && !checkingOut) {
            sendError(exchange, 400, "Aksi reservasi tidak dikenali.");
            return;
        }
        if (LocalDate.now().isBefore(current.getCheckInDate())) {
            String actionMessage = checkingIn
                    ? "Check-in baru dapat dilakukan mulai tanggal "
                    : "Check-out belum dapat dilakukan sebelum tanggal check-in ";
            sendError(exchange, 400, actionMessage + current.getCheckInDate() + ".");
            return;
        }

        Reservation updated;
        boolean roomTransitioned = false;
        RoomStatus previousRoomStatus = room.getStatus();
        try {
            if (checkingIn) {
                if (room.getStatus() == RoomStatus.AVAILABLE) {
                    room.pesan();
                    roomTransitioned = true;
                }
                room.checkIn();
                roomTransitioned = true;
                updated = current.checkIn(BigDecimal.valueOf(room.hitungHargaPerMalam()));
            } else {
                room.checkOut();
                roomTransitioned = true;
                updated = current.checkOut();
            }

            ROOMS.update(room);
            RESERVATIONS.update(updated);
            kirimResponse(exchange, 200, reservationToJson(updated));
        } catch (IOException | HotelException | IllegalArgumentException ex) {
            if (roomTransitioned) {
                try {
                    rollbackRoomTransition(room, checkingIn, previousRoomStatus);
                } catch (HotelException | IllegalArgumentException rollbackError) {
                    ex.addSuppressed(rollbackError);
                }
            }
            if (ex instanceof IOException) {
                sendStorageError(exchange, "Gagal memperbarui reservasi.", ex);
            } else {
                sendError(exchange, 400, ex.getMessage());
            }
        }
    }

    private static void rollbackRoomTransition(Room room, boolean checkingIn, RoomStatus previousRoomStatus) {
        if (checkingIn) {
            room.checkOut();
            if (previousRoomStatus == RoomStatus.RESERVED) {
                room.pesan();
            }
        } else {
            room.pesan();
            room.checkIn();
        }
        ROOMS.update(room);
    }

    private static void normalizeFutureCheckIns() throws IOException {
        LocalDate today = LocalDate.now();
        for (Reservation reservation : RESERVATIONS.findAll()) {
            if (reservation.getStatus() != ReservationStatus.CHECKED_IN
                    || !today.isBefore(reservation.getCheckInDate())) {
                continue;
            }

            Reservation reopened = new Reservation(
                    reservation.getId(),
                    reservation.getGuestId(),
                    reservation.getRoomNumber(),
                    reservation.getCheckInDate(),
                    reservation.getCheckOutDate(),
                    ReservationStatus.BOOKED,
                    reservation.getTotalCost()
            );
            RESERVATIONS.update(reopened);

            Room room = ROOMS.findById(reservation.getRoomNumber()).orElse(null);
            if (room != null
                    && room.getStatus() == RoomStatus.OCCUPIED
                    && !hasCurrentCheckedInReservation(room.getNomor(), today)) {
                room.checkOut();
                ROOMS.update(room);
            }
        }
    }

    private static void synchronizeRoomStatuses() throws IOException {
        for (Room room : ROOMS.findAll()) {
            if (room.getStatus() == RoomStatus.MAINTENANCE) {
                continue;
            }

            List<Reservation> roomReservations = RESERVATIONS.findByRoomNumber(room.getNomor());
            boolean occupied = roomReservations.stream()
                    .anyMatch(reservation -> reservation.getStatus() == ReservationStatus.CHECKED_IN);
            boolean reserved = roomReservations.stream()
                    .anyMatch(reservation -> reservation.getStatus() == ReservationStatus.BOOKED);
            RoomStatus targetStatus = occupied
                    ? RoomStatus.OCCUPIED
                    : reserved ? RoomStatus.RESERVED : RoomStatus.AVAILABLE;

            if (room.getStatus() == targetStatus) {
                continue;
            }
            if (targetStatus == RoomStatus.OCCUPIED) {
                if (room.getStatus() == RoomStatus.AVAILABLE) {
                    room.pesan();
                }
                room.checkIn();
            } else if (targetStatus == RoomStatus.RESERVED) {
                if (room.getStatus() == RoomStatus.OCCUPIED) {
                    room.checkOut();
                }
                room.pesan();
            } else if (room.getStatus() == RoomStatus.OCCUPIED) {
                room.checkOut();
            } else {
                room.batalkanPesanan();
            }
            ROOMS.update(room);
        }
    }

    private static boolean hasCurrentCheckedInReservation(String roomNumber, LocalDate today) {
        return RESERVATIONS.findByRoomNumber(roomNumber).stream().anyMatch(reservation ->
                reservation.getStatus() == ReservationStatus.CHECKED_IN
                        && !today.isBefore(reservation.getCheckInDate())
                        && today.isBefore(reservation.getCheckOutDate()));
    }

    private static void handlePayments(HttpExchange exchange) throws IOException {
        if (handleOptions(exchange)) {
            return;
        }

        if ("GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            kirimResponse(exchange, 200, paymentsToJson(PAYMENTS.findAll()));
            return;
        }
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            methodNotAllowed(exchange);
            return;
        }

        try {
            String body = bacaBody(exchange.getRequestBody());
            String reservationId = ambilNilaiString(body, "reservationId").trim();
            if (RESERVATIONS.findById(reservationId).isEmpty()) {
                sendError(exchange, 404, "Reservasi untuk pembayaran tidak ditemukan.");
                return;
            }

            double amount = ambilNilaiDouble(body, "amount", 0);
            if (!Double.isFinite(amount) || amount <= 0) {
                sendError(exchange, 400, "Jumlah pembayaran harus lebih dari 0.");
                return;
            }

            PaymentMethod method = PaymentMethod.valueOf(
                    ambilNilaiString(body, "method").trim().toUpperCase()
            );
            String dateValue = ambilNilaiString(body, "date").trim();
            LocalDateTime paymentDate = parsePaymentDate(dateValue);
            Payment payment = new Payment(
                    nextId("P", PAYMENTS.findAll(), Payment::getPaymentId),
                    reservationId,
                    amount,
                    method,
                    "LUNAS"
            );
            payment.setPaymentDate(paymentDate);
            PAYMENTS.add(payment);
            kirimResponse(exchange, 201, paymentToJson(payment));
        } catch (DateTimeParseException ex) {
            sendError(exchange, 400, "Tanggal pembayaran tidak valid.");
        } catch (IllegalArgumentException ex) {
            sendError(exchange, 400, "Metode pembayaran atau data pembayaran tidak valid.");
        } catch (IOException ex) {
            sendStorageError(exchange, "Gagal menyimpan pembayaran.", ex);
        }
    }

    private static boolean handleOptions(HttpExchange exchange) throws IOException {
        setCorsHeaders(exchange);
        if (!"OPTIONS".equalsIgnoreCase(exchange.getRequestMethod())) {
            return false;
        }
        exchange.sendResponseHeaders(204, -1);
        return true;
    }

    private static void setCorsHeaders(HttpExchange exchange) {
        exchange.getResponseHeaders().set("Access-Control-Allow-Origin", "*");
        exchange.getResponseHeaders().set("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
        exchange.getResponseHeaders().set("Access-Control-Allow-Headers", "Content-Type");
    }

    private static void methodNotAllowed(HttpExchange exchange) throws IOException {
        sendError(exchange, 405, "Method tidak diizinkan.");
    }

    private static void sendError(HttpExchange exchange, int statusCode, String message) throws IOException {
        kirimResponse(exchange, statusCode, "{\"error\":\"" + escape(message) + "\"}");
    }

    private static void sendStorageError(HttpExchange exchange, String message, Exception cause) throws IOException {
        System.err.println(message + " " + cause.getMessage());
        sendError(exchange, 500, message);
    }

    private static String roomsToJson(List<Room> rooms) {
        StringBuilder json = new StringBuilder("[");
        for (int i = 0; i < rooms.size(); i++) {
            if (i > 0) {
                json.append(',');
            }
            json.append(roomToJson(rooms.get(i)));
        }
        return json.append(']').toString();
    }

    private static String roomToJson(Room room) {
        return "{\"nomor\":\"" + escape(room.getNomor())
                + "\",\"lantai\":" + room.getLantai()
                + ",\"tipe\":\"" + escape(room.getTipe())
                + "\",\"hargaDasar\":" + room.getHargaDasar()
                + ",\"hargaPerMalam\":" + room.hitungHargaPerMalam()
                + ",\"fasilitas\":\"" + escape(room.getFasilitas())
                + "\",\"status\":\"" + room.getStatus().name() + "\"}";
    }

    private static String guestsToJson(List<Guest> guests) {
        StringBuilder json = new StringBuilder("[");
        for (int i = 0; i < guests.size(); i++) {
            if (i > 0) {
                json.append(',');
            }
            json.append(guestToJson(guests.get(i)));
        }
        return json.append(']').toString();
    }

    private static String guestToJson(Guest guest) {
        return "{\"guestId\":\"" + escape(guest.getId())
                + "\",\"nama\":\"" + escape(guest.getName())
                + "\",\"nik\":\"" + escape(guest.getNationalId())
                + "\",\"noTelepon\":\"" + escape(guest.getPhone())
                + "\",\"email\":\"" + escape(guest.getEmail())
                + "\",\"category\":\"" + escape(guest.getCategory()) + "\"}";
    }

    private static String reservationsToJson(List<Reservation> reservations) {
        StringBuilder json = new StringBuilder("[");
        for (int i = 0; i < reservations.size(); i++) {
            if (i > 0) {
                json.append(',');
            }
            json.append(reservationToJson(reservations.get(i)));
        }
        return json.append(']').toString();
    }

    private static String reservationToJson(Reservation reservation) {
        return "{\"reservationId\":\"" + escape(reservation.getId())
                + "\",\"guestId\":\"" + escape(reservation.getGuestId())
                + "\",\"roomNumber\":\"" + escape(reservation.getRoomNumber())
                + "\",\"checkIn\":\"" + reservation.getCheckInDate()
                + "\",\"checkOut\":\"" + reservation.getCheckOutDate()
                + "\",\"status\":\"" + reservation.getStatus().name()
                + "\",\"totalBiaya\":" + reservation.getTotalCost().toPlainString() + "}";
    }

    private static String paymentsToJson(List<Payment> payments) {
        StringBuilder json = new StringBuilder("[");
        for (int i = 0; i < payments.size(); i++) {
            if (i > 0) {
                json.append(',');
            }
            json.append(paymentToJson(payments.get(i)));
        }
        return json.append(']').toString();
    }

    private static String paymentToJson(Payment payment) {
        return "{\"paymentId\":\"" + escape(payment.getPaymentId())
                + "\",\"reservationId\":\"" + escape(payment.getReservationId())
                + "\",\"amount\":" + payment.getAmount()
                + ",\"method\":\"" + payment.getPaymentMethod().name()
                + "\",\"date\":\"" + payment.getPaymentDate() + "\""
                + ",\"status\":\"" + escape(payment.getStatus()) + "\"}";
    }

    private static LocalDateTime parsePaymentDate(String value) {
        if (value.isEmpty()) {
            return LocalDateTime.now();
        }
        try {
            return LocalDateTime.parse(value);
        } catch (DateTimeParseException ex) {
            return OffsetDateTime.parse(value).toLocalDateTime();
        }
    }

    private static <T> String nextId(String prefix, List<T> records, Function<T, String> idExtractor) {
        int highest = 0;
        for (T record : records) {
            String id = idExtractor.apply(record);
            if (id.startsWith(prefix)) {
                try {
                    highest = Math.max(highest, Integer.parseInt(id.substring(prefix.length())));
                } catch (NumberFormatException ignored) {
                    // Skip IDs that do not use the expected numeric suffix.
                }
            }
        }
        return String.format("%s%03d", prefix, highest + 1);
    }

    private static String bacaBody(InputStream input) throws IOException {
        return new String(input.readAllBytes(), StandardCharsets.UTF_8);
    }

    private static void kirimResponse(HttpExchange exchange, int statusCode, String responseText) throws IOException {
        byte[] bytes = responseText.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=UTF-8");
        exchange.sendResponseHeaders(statusCode, bytes.length);
        try (OutputStream output = exchange.getResponseBody()) {
            output.write(bytes);
        }
    }

    private static String escape(String text) {
        if (text == null) {
            return "";
        }
        return text.replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", "\\n")
                .replace("\r", "\\r")
                .replace("\t", "\\t");
    }

    private static String ambilNilaiString(String json, String key) {
        String pattern = "\"" + Pattern.quote(key) + "\"\\s*:\\s*\"((?:\\\\.|[^\"\\\\])*)\"";
        Matcher matcher = Pattern.compile(pattern).matcher(json);
        return matcher.find() ? matcher.group(1)
                .replace("\\\"", "\"")
                .replace("\\\\", "\\")
                .replace("\\n", "\n")
                .replace("\\r", "\r")
                .replace("\\t", "\t") : "";
    }

    private static int ambilNilaiInt(String json, String key, int defaultValue) {
        String pattern = "\"" + Pattern.quote(key) + "\"\\s*:\\s*(\\d+)";
        Matcher matcher = Pattern.compile(pattern).matcher(json);
        return matcher.find() ? Integer.parseInt(matcher.group(1)) : defaultValue;
    }

    private static double ambilNilaiDouble(String json, String key, double defaultValue) {
        String pattern = "\"" + Pattern.quote(key) + "\"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)";
        Matcher matcher = Pattern.compile(pattern).matcher(json);
        return matcher.find() ? Double.parseDouble(matcher.group(1)) : defaultValue;
    }
}
