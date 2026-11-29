import React, { useState } from 'react';
import { formatRupiah, hitungHargaPerMalam } from '../utils/hotelHelper';

const toDateInputValue = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getNextDateInputValue = (value) => {
  const date = new Date(`${value}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return toDateInputValue(date);
};

const getDefaultStay = () => {
  const checkIn = new Date();
  checkIn.setDate(checkIn.getDate() + 1);
  const checkOut = new Date(checkIn);
  checkOut.setDate(checkOut.getDate() + 1);
  return { checkIn: toDateInputValue(checkIn), checkOut: toDateInputValue(checkOut) };
};

const isRoomAvailableForDates = (room, checkIn, checkOut, reservations) => {
  if (!checkIn || !checkOut || checkIn >= checkOut || room.status === 'MAINTENANCE') {
    return false;
  }

  const overlaps = reservations.some((reservation) => {
    const active = reservation.status === 'BOOKED' || reservation.status === 'CHECKED_IN';
    return (
      active &&
      reservation.roomNumber === room.nomor &&
      checkIn < reservation.checkOut &&
      reservation.checkIn < checkOut
    );
  });

  return !overlaps;
};

export default function ReservationsPage({
  guests,
  rooms,
  reservations,
  searchQuery = '',
  onRefresh,
}) {
  const [form, setForm] = useState({
    ...getDefaultStay(),
    guestId: '',
    roomNumber: '',
  });
  const [filterTipe, setFilterTipe] = useState('ALL');
  const [submitting, setSubmitting] = useState(false);
  const [todayISO] = useState(() => toDateInputValue(new Date()));

  const availableRooms = rooms.filter(
    (room) =>
      isRoomAvailableForDates(
        room,
        form.checkIn,
        form.checkOut,
        reservations
      ) &&
      (filterTipe === 'ALL' || room.tipe === filterTipe)
  );

  const handleSelectRoomCard = (roomNumber) => {
    setForm((prev) => ({ ...prev, roomNumber }));
  };

  const handleDateChange = (field, value) => {
    const nextForm = { ...form, [field]: value };
    const selectedRoom = rooms.find((room) => room.nomor === form.roomNumber);
    const keepSelectedRoom =
      selectedRoom &&
      isRoomAvailableForDates(
        selectedRoom,
        nextForm.checkIn,
        nextForm.checkOut,
        reservations
      );

    setForm({ ...nextForm, roomNumber: keepSelectedRoom ? form.roomNumber : '' });
  };

  const handleCreateReservation = async (e) => {
    e.preventDefault();
    const payload = {
      guestId: form.guestId,
      roomNumber: form.roomNumber,
      checkIn: form.checkIn,
      checkOut: form.checkOut,
    };

    if (payload.checkIn < todayISO) {
      alert('Tanggal check-in tidak boleh sebelum hari ini.');
      return;
    }
    if (payload.checkOut <= payload.checkIn) {
      alert('Tanggal check-out harus setelah tanggal check-in.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error || 'Gagal membuat reservasi di backend Java');
        return;
      }

      if (onRefresh) await onRefresh();
      setForm({ ...getDefaultStay(), guestId: '', roomNumber: '' });
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Gagal terhubung ke backend.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredReservations = reservations.filter((res) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      String(res.reservationId || '').toLowerCase().includes(q) ||
      String(res.guestId || '').toLowerCase().includes(q) ||
      String(res.roomNumber || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#011C40]">Reservasi & Cek Ketersediaan Kamar</h1>
          <p className="text-sm text-slate-500">
            Ketersediaan kamar disesuaikan dengan tanggal check-in dan check-out yang dipilih.
          </p>
        </div>

        <div className="flex gap-2">
          {['ALL', 'STANDARD', 'DELUXE', 'SUITE'].map((tipe) => (
            <button
              key={tipe}
              type="button"
              onClick={() => setFilterTipe(tipe)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                filterTipe === tipe
                  ? 'bg-[#011C40] text-white border-[#011C40]'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {tipe === 'ALL' ? 'Semua' : tipe}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="reservation-check-in" className="text-xs font-semibold text-slate-600">
            Tanggal Check-in
          </label>
          <input
            id="reservation-check-in"
            type="date"
            required
            min={todayISO}
            value={form.checkIn}
            onChange={(e) => handleDateChange('checkIn', e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="reservation-check-out" className="text-xs font-semibold text-slate-600">
            Tanggal Check-out
          </label>
          <input
            id="reservation-check-out"
            type="date"
            required
            min={form.checkIn ? getNextDateInputValue(form.checkIn) : todayISO}
            value={form.checkOut}
            onChange={(e) => handleDateChange('checkOut', e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>
      </div>

      {/* Kartu Kamar Tersedia */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {availableRooms.map((room) => {
          const tarif = room.hargaPerMalam ?? hitungHargaPerMalam(room.tipe, room.hargaDasar);
          const selected = form.roomNumber === room.nomor;
          return (
            <div
              key={room.nomor}
              className={`bg-white p-4 rounded-xl border transition flex flex-col justify-between ${
                selected
                  ? 'reservation-room-selected border-[#D7B560] ring-2 ring-[#D7B560]/30'
                  : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-cyan-700">{room.tipe}</span>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      selected
                        ? 'bg-[#F8EDC7] text-[#815D16]'
                        : 'bg-emerald-100 text-emerald-700'
                    }`}
                  >
                    {selected ? 'DIPILIH' : 'TERSEDIA'}
                  </span>
                </div>
                <div className="text-lg font-bold text-[#011C40] mt-1">
                  Kamar {room.nomor} <span className="text-xs font-normal text-slate-500">(Lt. {room.lantai})</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">{room.fasilitas}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                <div className="font-bold text-[#011C40] text-sm">{formatRupiah(tarif)}/malam</div>
                <button
                  type="button"
                  onClick={() => handleSelectRoomCard(room.nomor)}
                  className="bg-[#011C40] hover:bg-[#023859] text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                >
                  {selected ? 'Dipilih' : 'Pilih Kamar'}
                </button>
              </div>
            </div>
          );
        })}
        {availableRooms.length === 0 && (
          <p className="md:col-span-3 rounded-lg bg-white p-4 text-sm text-slate-500 border border-slate-200">
            Tidak ada kamar yang tersedia untuk tanggal tersebut. Coba ubah tanggal menginap atau
            filter tipe kamar.
          </p>
        )}
      </div>

      {/* Form Reservasi */}
      <form
        onSubmit={handleCreateReservation}
        className="bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="reservation-guest" className="text-xs font-semibold text-slate-600">
            Nama Tamu
          </label>
          <select
            id="reservation-guest"
            required
            value={form.guestId}
            onChange={(e) => setForm({ ...form, guestId: e.target.value })}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          >
            <option value="">-- Pilih Tamu --</option>
            {guests.map((g) => (
              <option key={g.guestId} value={g.guestId}>
                {g.guestId} - {g.nama}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="reservation-room" className="text-xs font-semibold text-slate-600">
            Pilih Kamar
          </label>
          <select
            id="reservation-room"
            required
            value={form.roomNumber}
            onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
          >
            <option value="">-- Pilih Kamar Tersedia --</option>
            {availableRooms.map((r) => (
              <option key={r.nomor} value={r.nomor}>
                Kamar {r.nomor} ({r.tipe})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-slate-600">Aksi</span>
          <button
            type="submit"
            disabled={submitting}
            className="bg-[#0FB5BA] hover:bg-[#023859] text-white font-semibold rounded-lg px-4 py-2 text-sm transition disabled:opacity-60"
          >
            {submitting ? 'Memproses...' : 'Buat Reservasi'}
          </button>
        </div>
      </form>

      {/* Tabel Reservasi */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead className="bg-slate-50 border-b text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3.5">No. Reservasi</th>
              <th className="p-3.5">ID Tamu</th>
              <th className="p-3.5">Kamar</th>
              <th className="p-3.5">Check-In</th>
              <th className="p-3.5">Check-Out</th>
              <th className="p-3.5">Total Tagihan</th>
              <th className="p-3.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredReservations.map((res) => (
              <tr key={res.reservationId} className="hover:bg-slate-50/70">
                <td className="p-3.5 font-bold text-[#011C40]">{res.reservationId}</td>
                <td className="p-3.5">{res.guestId}</td>
                <td className="p-3.5 font-semibold">Kamar {res.roomNumber}</td>
                <td className="p-3.5">{res.checkIn}</td>
                <td className="p-3.5">{res.checkOut}</td>
                <td className="p-3.5 font-bold text-emerald-700">{formatRupiah(res.totalBiaya)}</td>
                <td className="p-3.5">
                  <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">
                    {res.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}