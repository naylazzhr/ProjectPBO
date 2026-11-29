# Laporan Presentasi Aplikasi Reservasi Hotel

**Nama aplikasi:** GrandLuxury Hotel & Residences  
**Tanggal laporan:** 29 November 2026  
**Tujuan:** Ringkasan fitur aplikasi dan penjelasan teknis, terutama implementasi Java dan konsep OOP.

---

## 1. Ringkasan

GrandLuxury adalah aplikasi reservasi dan operasional hotel yang menghubungkan antarmuka web dengan backend Java. Pengguna dapat melihat kamar, mendaftarkan tamu, membuat reservasi berdasarkan tanggal, melakukan check-in dan check-out, serta mencatat pembayaran.

Backend menyimpan data ke berkas CSV di folder `data/`. Saat aplikasi berjalan, backend memuat data CSV ke repository di memori. Perubahan data dari API ditulis kembali ke CSV sehingga tetap tersedia setelah backend dimulai ulang.

## 2. Teknologi dan arsitektur

| Bagian | Teknologi / tanggung jawab |
|---|---|
| Frontend | React, Vite, Tailwind CSS, dan Lucide icons |
| Backend | Java dengan `com.sun.net.httpserver.HttpServer` |
| Format komunikasi | HTTP dan JSON |
| Penyimpanan | Berkas CSV lokal |
| Port backend | `8081` secara default |
| Port frontend | `5173` saat memakai Vite |

Alur komunikasi:

```text
Pengguna
   ↓
Frontend React (localhost:5173)
   ↓  /api/* melalui proxy Vite
Backend Java HttpServer (localhost:8081)
   ↓
Repository Java
   ↓
data/rooms.csv, guests.csv, reservations.csv,
payments.csv, dan users.csv
```

Proxy API frontend dikonfigurasi di [`frontend/vite.config.js`](frontend/vite.config.js). Titik masuk backend berada di [`src/hotel/MainApp.java`](src/hotel/MainApp.java).

### JSON dan CSV: apa bedanya?

Keduanya dipakai, tetapi untuk tujuan yang berbeda:

- **JSON** adalah format pesan saat frontend dan backend berkomunikasi melalui HTTP.
- **CSV** adalah format berkas yang dipakai backend untuk menyimpan data secara permanen.

Contoh bentuk pesan reservasi dari frontend ke backend (nilai di bawah hanya placeholder):

```json
{
  "guestId": "ID_TAMU",
  "roomNumber": "NOMOR_KAMAR",
  "checkIn": "2026-12-01",
  "checkOut": "2026-12-02"
}
```

Alurnya:

1. Pengguna mengisi form reservasi di React.
2. React mengirim data dalam body JSON melalui `POST /api/reservations`.
3. Vite meneruskan `/api/*` ke backend Java. Java membaca JSON, memeriksa tanggal, tamu, kamar, dan bentrok reservasi.
4. Jika valid, `ReservationRepository` menyimpan datanya ke `data/reservations.csv`.
5. Java mengirim respons JSON kembali. Frontend meminta ulang data melalui `GET /api/reservations` dan memperbarui tampilan.

Jadi, **JSON bukan database dan tidak disimpan sebagai berkas reservasi**. JSON adalah “bungkus pesan” selama perjalanan; CSV adalah tempat penyimpanan backend.

## 3. Fitur aplikasi

Bagian ini merangkum fitur yang terhubung di aplikasi saat ini, bukan setiap kelas atau metode yang ada di source code. Sebagai contoh, `ReportsPage.jsx` tersedia di frontend tetapi belum dihubungkan ke navigasi aktif di `App.jsx`.

### Dashboard

- Menampilkan jumlah kamar tersedia, dipesan, dan sedang ditempati berdasarkan status kamar saat ini.
- Menampilkan jumlah pembayaran dan total nominal pembayaran.
- Memiliki pintasan untuk membuka pembuatan reservasi.

### Manajemen kamar

- Halaman ini hanya ditampilkan kepada admin.
- Admin dapat menambahkan kamar dan melihat daftar kamar beserta tipe, lantai, tarif, dan statusnya.
- Halaman yang aktif saat ini belum menyediakan fitur ubah atau hapus kamar.
- Resepsionis tidak mendapat menu Manajemen Kamar, tetapi tetap dapat memilih kamar yang tersedia ketika membuat reservasi.

### Data tamu

- Mendaftarkan tamu dengan nama, NIK, nomor telepon, dan email.
- Backend memvalidasi format NIK, nomor telepon, dan email serta mencegah NIK duplikat.
- Menampilkan daftar tamu dan mendukung pencarian.

### Reservasi dan ketersediaan kamar

- Memilih tamu, tanggal check-in, tanggal check-out, dan kamar.
- Daftar kamar yang tersedia berubah mengikuti tanggal yang dipilih.
- Reservasi baru disimpan dengan status `BOOKED`.
- Check-in tidak dapat dilakukan sebelum tanggal reservasi.
- Tanggal check-out harus setelah tanggal check-in.

Ketersediaan memakai rentang **[check-in, check-out)**. Reservasi hanya dianggap bentrok bila rentang menginapnya beririsan dan status reservasi masih `BOOKED` atau `CHECKED_IN`. Karena tanggal check-out tidak termasuk malam menginap, tamu berikutnya dapat check-in pada tanggal yang sama dengan check-out reservasi sebelumnya.

Untuk pemesanan masa depan, status reservasi dan tanggalnya menjadi sumber ketersediaan; status kamar saat ini tidak langsung diubah menjadi `RESERVED`. Saat tamu check-in, status kamar berubah menjadi `OCCUPIED`, lalu kembali tersedia setelah check-out.

### Check-in, check-out, pembayaran, dan invoice

- Resepsionis dapat memproses check-in untuk reservasi yang sudah mencapai tanggalnya.
- Check-out memperbarui status reservasi dan kamar.
- Pembayaran dapat dicatat menggunakan tunai, transfer bank, QRIS, atau kartu kredit.
- Setelah proses check-out dan pembayaran berhasil, aplikasi menampilkan invoice.

### Tampilan responsif

- Layar laptop/desktop menggunakan menu di sisi kiri.
- Layar mobile menggunakan menu navigasi di bagian bawah.
- Tampilan menggunakan gradasi biru dan aksen emas champagne.

## 4. Struktur kode Java

### Model (`src/hotel/model/`)

| Kelas / enum | Peran |
|---|---|
| `Room` | Kelas abstrak yang menjadi induk semua tipe kamar |
| `StandardRoom` | Kamar standar; tarif per malam sama dengan harga dasar |
| `DeluxeRoom` | Tarif per malam sebesar harga dasar × `1.30` |
| `SuiteRoom` | Tarif per malam sebesar harga dasar × `1.75` |
| `Reservation` | Data reservasi, tanggal, status, dan total biaya |
| `Guest` | Data dan validasi profil tamu |
| `Payment` | Data pembayaran, metode, tanggal, dan status |
| `User` | Data dasar pengguna |
| `Admin`, `Receptionist` | Jenis pengguna yang mewarisi `User` |
| `RoomStatus` | Status kamar: `AVAILABLE`, `RESERVED`, `OCCUPIED`, `MAINTENANCE` |
| `ReservationStatus` | Status reservasi: `BOOKED`, `CHECKED_IN`, `CHECKED_OUT`, `CANCELLED` |
| `PaymentMethod` | Metode: `CASH`, `TRANSFER_BANK`, `QRIS`, `CREDIT_CARD` |

`Room` menjaga perubahan status melalui metode seperti `pesan()`, `checkIn()`, `checkOut()`, dan metode perawatan. Atribut tertentu, seperti nomor kamar dan lantai, bersifat `final` setelah objek dibuat.

### Repository (`src/hotel/repository/`)

- `Repository<T, ID>` mendefinisikan operasi umum `add`, `update`, `delete`, `findById`, `findAll`, `save`, dan `load`.
- `RoomRepository`, `GuestRepository`, `ReservationRepository`, `PaymentRepository`, dan `UserRepository` mengelola jenis data masing-masing.
- Repository menyimpan data aktif di `LinkedHashMap`, lalu memuat atau menyimpan data ke CSV.
- `CsvSupport` menangani pembacaan, parsing, escaping, dan penulisan CSV. Beberapa repository menulis melalui berkas sementara sebelum mengganti berkas lama.
- `GuestRepository` juga memvalidasi keunikan ID dan NIK.

### Service dan utilitas

- `ReservationService` berisi operasi domain seperti membuat, mengubah, membatalkan, check-in, check-out, dan mencari kamar tersedia.
- `RoomRepositoryGateway` menjadi penghubung `ReservationService` dengan repository kamar.
- Kelas di `src/hotel/util/` menyediakan validasi dan exception seperti `HotelException`, `InvalidInputException`, `DataNotFoundException`, dan `RoomNotAvailableException`.

**Catatan arsitektur:** API yang sedang digunakan di `MainApp` saat ini menjalankan sebagian aturan reservasi langsung melalui handler HTTP dan repository. `ReservationService` tersedia di source, tetapi tidak dipanggil oleh handler reservasi `MainApp`.

## 5. Penerapan konsep OOP Java

1. **Abstraction** — `Room` adalah kelas abstrak yang menetapkan kontrak tipe kamar, harga per malam, dan fasilitas.
2. **Inheritance** — `StandardRoom`, `DeluxeRoom`, dan `SuiteRoom` mewarisi `Room`. `Admin` dan `Receptionist` mewarisi `User`.
3. **Polymorphism** — objek bertipe `Room` dapat menjalankan implementasi harga dan fasilitas yang berbeda sesuai kelas konkretnya.
4. **Encapsulation** — model mengelola akses ke data melalui getter, setter tervalidasi, dan metode perubahan status.
5. **Interface dan generics** — `Repository<T, ID>` memungkinkan pola operasi data yang sama untuk beberapa jenis entitas.
6. **Exception handling** — input yang tidak valid dan operasi status yang tidak diizinkan menghasilkan exception yang dapat ditangani oleh backend.

Contoh polymorphism harga kamar:

```java
Room room = new DeluxeRoom("201", 2, 300000, RoomStatus.AVAILABLE);
double hargaPerMalam = room.hitungHargaPerMalam(); // 300000 × 1.30
```

Pemanggilan `hitungHargaPerMalam()` menjalankan rumus dari kelas aktual objek tersebut.

## 6. API backend

| Endpoint | Method | Fungsi |
|---|---|---|
| `/api/login` | `POST` | Memvalidasi username dan password |
| `/api/logout` | `POST` | Mengakhiri sesi backend |
| `/api/rooms` | `GET` | Mengirim daftar kamar |
| `/api/rooms` | `POST` | Menambahkan kamar; memerlukan sesi admin |
| `/api/guests` | `GET`, `POST` | Membaca dan mendaftarkan tamu |
| `/api/reservations` | `GET`, `POST` | Membaca dan membuat reservasi |
| `/api/reservations` | `PUT` | Menjalankan aksi `CHECK_IN` atau `CHECK_OUT` |
| `/api/payments` | `GET`, `POST` | Membaca dan mencatat pembayaran |

Backend mengeluarkan cookie sesi `HttpOnly` dengan masa aktif delapan jam. Token sesi disimpan di memori backend, sehingga sesi perlu dibuat kembali setelah backend dimulai ulang. Di aplikasi saat ini, pemeriksaan role admin pada backend diterapkan untuk `POST /api/rooms`; halaman frontend juga menyembunyikan menu Manajemen Kamar dari resepsionis.

## 7. Penyimpanan data CSV

Data berada di folder `data/`:

| Berkas | Isi kolom |
|---|---|
| `rooms.csv` | Nomor kamar, lantai, tipe, harga dasar, status |
| `guests.csv` | ID tamu, nama, NIK, telepon, email, kategori |
| `reservations.csv` | ID reservasi, ID tamu, kamar, check-in, check-out, status, total biaya |
| `payments.csv` | ID pembayaran, ID reservasi, nominal, metode, tanggal, status |
| `users.csv` | ID pengguna, username, password, role, detail role |

**Kelebihan CSV untuk prototipe:** sederhana, mudah diperiksa, dan tidak memerlukan instalasi server database.

**Hal yang perlu dijelaskan saat presentasi:** CSV tetap berupa berkas lokal, bukan database terpusat. Backup folder `data/` secara berkala. Jika komputer atau berkas rusak tanpa backup, aplikasi tidak memiliki pemulihan otomatis.

## 8. Validasi dan pengujian

Pemeriksaan yang berhasil dilakukan:

- Kompilasi seluruh berkas Java dengan `javac`.
- Menjalankan `hotel.model.RoomTest` untuk mendemonstrasikan polymorphism, transisi status kamar, dan penolakan input/status yang tidak valid.
- `npm run lint` untuk frontend.
- `npm run build` untuk membangun frontend produksi.
- Uji API terisolasi menggunakan salinan CSV: reservasi yang tidak bentrok diterima, reservasi yang bertabrakan ditolak, check-in terlalu awal ditolak, dan batas akses admin pada penambahan kamar diperiksa.

`RoomTest` merupakan demo berbasis `main`, bukan test suite JUnit. Tidak ditemukan kumpulan test otomatis terpisah di folder `test/`.

## 9. Cara menjalankan untuk demo

### Backend Java

Pastikan Java JDK terpasang dan `java` serta `javac` tersedia di `PATH`. Dari root repository, jalankan:

```powershell
.\run-backend.bat
```

Skrip mengompilasi `MainApp` beserta source Java yang dibutuhkannya ke folder sementara `%TEMP%\ProjectPBO-classes`, lalu menjalankan backend. Skrip juga berpindah ke root repository terlebih dahulu agar path berkas CSV terbaca dengan benar. Biarkan terminal tetap terbuka selama backend digunakan; tekan `Ctrl+C` untuk menghentikannya.

### Frontend React

Buka terminal kedua:

```powershell
Set-Location D:\ProjectPBO\frontend
npm run dev
```

Kemudian buka alamat Vite yang ditampilkan di terminal, biasanya `http://localhost:5173`.

## 10. Catatan batasan dan pengembangan berikutnya

- Password pada `users.csv` saat ini dibandingkan langsung; belum menggunakan hashing. Untuk penggunaan nyata, password perlu disimpan dengan algoritma hashing yang sesuai.
- Session backend disimpan di memori dan hilang ketika backend restart.
- Pemeriksaan role backend belum diterapkan ke seluruh endpoint. API tamu, reservasi, dan pembayaran perlu proteksi akses tambahan sebelum aplikasi digunakan di lingkungan produksi.
- Halaman Manajemen Kamar saat ini hanya menambah dan memantau kamar; edit dan hapus belum tersedia melalui UI/API aktif.
- Status `CANCELLED` dan metode `cancelReservation()` tersedia pada model/service, tetapi belum dihubungkan ke endpoint atau tombol pembatalan di UI.
- Untuk banyak pengguna yang mengubah data bersamaan, CSV memiliki keterbatasan dibanding database dengan transaksi dan penguncian.

## 11. Naskah singkat presentasi

> “Aplikasi GrandLuxury menghubungkan frontend React dengan backend Java melalui REST API sederhana. Backend menerapkan konsep OOP melalui kelas abstrak `Room`, pewarisan untuk tipe kamar, polymorphism pada perhitungan tarif, serta repository generik untuk mengelola data. Data disimpan ke CSV agar mudah dipahami dan dipresentasikan. Ketersediaan kamar dihitung berdasarkan rentang tanggal reservasi, sehingga reservasi yang tidak tumpang tindih tetap bisa menggunakan kamar yang sama. Aplikasi juga mendukung data tamu, check-in, check-out, pembayaran, dan invoice.”

### Pertanyaan yang mungkin ditanyakan

**Mengapa memakai CSV?**  
CSV dipilih agar prototipe mudah dijalankan dan data mudah diperiksa tanpa memasang database. Untuk produksi atau akses banyak pengguna, sebaiknya migrasi ke database.

**Bagaimana sistem mencegah dua reservasi bentrok?**  
Frontend memfilter kamar menurut tanggal, dan backend memeriksa ulang interval reservasi aktif sebelum menyimpan reservasi.

**Di mana konsep OOP terlihat?**  
Pada abstraksi dan pewarisan kelas kamar, polymorphism perhitungan harga/fasilitas, enkapsulasi atribut model, serta interface repository.

**Bagaimana menjaga data jika komputer bermasalah?**  
Salin dan simpan backup folder `data/` di lokasi lain secara berkala. Aplikasi saat ini belum mempunyai backup otomatis.
