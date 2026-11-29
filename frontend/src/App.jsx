import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  BedDouble,
  Users,
  CalendarPlus,
  KeyRound,
  LogOut,
  Search,
  Bell,
} from 'lucide-react';
import InvoiceModal from './components/InvoiceModal';
import LoginPage from './pages/LoginPage';
import RoomsPage from './pages/RoomsPage';
import GuestsPage from './pages/GuestsPage';
import ReservationsPage from './pages/ReservationsPage';
import CheckoutPage from './pages/CheckoutPage';

const CURRENT_USER_KEY = 'grandluxury.currentUser';

const getStoredUser = () => {
  try {
    const storedUser = sessionStorage.getItem(CURRENT_USER_KEY);
    if (!storedUser) return null;

    const user = JSON.parse(storedUser);
    if (typeof user?.username === 'string' && typeof user?.role === 'string') {
      return user;
    }

    sessionStorage.removeItem(CURRENT_USER_KEY);
  } catch {
    return null;
  }
  return null;
};

const fetchBackendData = async () => {
  const paths = ['/api/rooms', '/api/guests', '/api/reservations', '/api/payments'];
  const responses = await Promise.all(paths.map((path) => fetch(path)));
  const failedResponse = responses.find((response) => !response.ok);
  if (failedResponse) {
    throw new Error(`Gagal memuat data dari backend (HTTP ${failedResponse.status}).`);
  }

  const data = await Promise.all(responses.map((response) => response.json()));
  if (!data.every(Array.isArray)) {
    throw new Error('Backend mengirim format data yang tidak valid.');
  }
  return { rooms: data[0], guests: data[1], reservations: data[2], payments: data[3] };
};

const getErrorMessage = (error) =>
  error instanceof Error ? error.message : 'Gagal terhubung ke backend.';

export default function App() {
  const [initialUser] = useState(getStoredUser);
  const [currentUser, setCurrentUser] = useState(initialUser);
  const [activeTab, setActiveTab] = useState('overview');
  const [globalSearch, setGlobalSearch] = useState('');
  const [invoiceModal, setInvoiceModal] = useState(null);
  const [backendError, setBackendError] = useState('');

  const [rooms, setRooms] = useState([]);
  const [guests, setGuests] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [payments, setPayments] = useState([]);

  const applyBackendData = useCallback((data) => {
    setRooms(data.rooms);
    setGuests(data.guests);
    setReservations(data.reservations);
    setPayments(data.payments);
    setBackendError('');
  }, []);

  const refreshAllFromBackend = useCallback(async () => {
    try {
      applyBackendData(await fetchBackendData());
    } catch (error) {
      setBackendError(getErrorMessage(error));
      throw error;
    }
  }, [applyBackendData]);

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    fetchBackendData()
      .then((data) => {
        if (active) applyBackendData(data);
      })
      .catch((error) => {
        if (active) setBackendError(getErrorMessage(error));
        console.error('Gagal memuat ulang data setelah sesi dipulihkan.', error);
      });
    return () => {
      active = false;
    };
  }, [currentUser, applyBackendData]);

  const handleLoginSuccess = async (user) => {
    await refreshAllFromBackend();
    sessionStorage.setItem(CURRENT_USER_KEY, JSON.stringify(user));
    setCurrentUser(user);
    setActiveTab('overview');
  };

  const handleLogout = async () => {
    let logoutError = '';
    try {
      const response = await fetch('/api/logout', { method: 'POST' });
      if (!response.ok) {
        throw new Error(`Gagal mengakhiri sesi backend (HTTP ${response.status}).`);
      }
    } catch (error) {
      logoutError = getErrorMessage(error);
      console.error('Gagal mengakhiri sesi backend.', error);
    }

    sessionStorage.removeItem(CURRENT_USER_KEY);
    setCurrentUser(null);
    if (logoutError) {
      alert(`Sesi lokal ditutup, tetapi sesi backend gagal diakhiri: ${logoutError}`);
    }
  };

  const handleRefresh = async () => {
    try {
      await refreshAllFromBackend();
    } catch (error) {
      console.error('Gagal menyinkronkan data dari backend.', error);
    }
  };

  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const totalRevenue = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const availableCount = rooms.filter((r) => r.status === 'AVAILABLE').length;
  const reservedCount = rooms.filter((r) => r.status === 'RESERVED').length;
  const occupiedCount = rooms.filter((r) => r.status === 'OCCUPIED').length;

  const navItems = [
    { id: 'overview', label: 'Dashboard Utama', icon: LayoutDashboard },
    { id: 'rooms', label: 'Manajemen Kamar', icon: BedDouble },
    { id: 'guests', label: 'Data Tamu', icon: Users },
    { id: 'reservations', label: 'Reservasi & Cek Kamar', icon: CalendarPlus },
    { id: 'checkout', label: 'Check-In, Check-Out & Invoice', icon: KeyRound },
  ];
  const visibleNavItems =
    currentUser.role === 'ADMIN' ? navItems : navItems.filter((item) => item.id !== 'rooms');
  const mobileNavLabels = {
    overview: 'Beranda',
    rooms: 'Kamar',
    guests: 'Tamu',
    reservations: 'Reservasi',
    checkout: 'Check-in/out',
  };

  return (
    <div className="app-canvas h-dvh overflow-hidden text-slate-800 flex">
      {/* Sidebar Kiri */}
      <aside className="app-sidebar hidden lg:flex w-64 h-full text-white flex-col justify-between shrink-0">
        <div>
          <div className="p-5 border-b border-amber-200/15">
            <div className="font-bold text-lg tracking-wide text-[#F3D889]">GrandLuxury</div>
            <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-[#E2C374]">
              <span>Hotel & Residences</span>
            </div>
          </div>

          <div className="px-4 pt-5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Menu Operasional
          </div>

          <nav className="px-3 space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-left transition ${
                    active
                      ? 'bg-[#0FB5BA] text-white shadow-lg shadow-amber-950/20'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="leading-snug">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/10">
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold bg-white/10 hover:bg-rose-600 transition"
          >
            <LogOut className="w-4 h-4" />
            Keluar Sesi
          </button>
        </div>
      </aside>

      {/* Area Konten Utama */}
      <div className="flex-1 h-full min-h-0 flex flex-col min-w-0 overflow-y-auto">
        {/* Topbar */}
        <header className="h-16 shrink-0 bg-white/80 backdrop-blur-xl border-b border-amber-200/40 shadow-sm px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-4">
          <div className="relative w-full max-w-md min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Cari tamu, no. kamar, atau ID reservasi..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-100 rounded-lg border border-transparent focus:bg-white focus:border-cyan-500 outline-none transition"
            />
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <button
              onClick={handleRefresh}
              title="Sinkronkan ulang dari Backend Java"
              aria-label="Sinkronkan ulang data"
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 transition relative"
            >
              <Bell className="w-4 h-4" />
            </button>
            <div className="hidden sm:block text-right">
              <div className="text-sm font-bold text-[#011C40]">{currentUser.username}</div>
              <div className="text-[11px] font-semibold uppercase text-cyan-700">
                {currentUser.role}
              </div>
            </div>
            <button
              onClick={handleLogout}
              title="Keluar Sesi"
              aria-label="Keluar sesi"
              className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="px-4 py-4 pb-24 sm:p-6 sm:pb-24 lg:pb-6 max-w-7xl w-full mx-auto space-y-6">
          {backendError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {backendError}
            </div>
          )}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-[#011C40]">
                    Selamat Datang, {currentUser.username}
                  </h1>
                  <p className="text-sm text-slate-500">
                    Ringkasan status unit kamar, reservasi aktif, dan settlement kasir.
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('reservations')}
                  className="bg-[#011C40] hover:bg-[#023859] text-white text-sm font-semibold px-4 py-2.5 rounded-lg transition"
                >
                  + Buat Reservasi Baru
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <div className="text-xs font-semibold text-slate-500 uppercase">Kamar Tersedia</div>
                  <div className="text-3xl font-bold text-emerald-600 mt-1">{availableCount}</div>
                  <div className="text-xs text-slate-400 mt-1">Dari {rooms.length} total unit</div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <div className="text-xs font-semibold text-slate-500 uppercase">Kamar Dipesan</div>
                  <div className="text-3xl font-bold text-amber-600 mt-1">{reservedCount}</div>
                  <div className="text-xs text-slate-400 mt-1">Status RESERVED</div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <div className="text-xs font-semibold text-slate-500 uppercase">Sedang Menginap</div>
                  <div className="text-3xl font-bold text-blue-700 mt-1">{occupiedCount}</div>
                  <div className="text-xs text-slate-400 mt-1">Status OCCUPIED</div>
                </div>
                <div className="bg-white p-5 rounded-xl border border-slate-200">
                  <div className="text-xs font-semibold text-slate-500 uppercase">Settlement Kasir</div>
                  <div className="text-2xl font-bold text-[#011C40] mt-1">
                    Rp {totalRevenue.toLocaleString('id-ID')}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{payments.length} transaksi tercatat</div>
                </div>
              </div>
            </div>
          )}

          {currentUser.role === 'ADMIN' && activeTab === 'rooms' && (
            <RoomsPage
              rooms={rooms}
              searchQuery={globalSearch}
              onRefresh={refreshAllFromBackend}
            />
          )}

          {activeTab === 'guests' && (
            <GuestsPage
              guests={guests}
              searchQuery={globalSearch}
              onRefresh={refreshAllFromBackend}
            />
          )}

          {activeTab === 'reservations' && (
            <ReservationsPage
              guests={guests}
              rooms={rooms}
              reservations={reservations}
              searchQuery={globalSearch}
              onRefresh={refreshAllFromBackend}
            />
          )}

          {activeTab === 'checkout' && (
            <CheckoutPage
              guests={guests}
              reservations={reservations}
              searchQuery={globalSearch}
              onShowInvoice={setInvoiceModal}
              onRefresh={refreshAllFromBackend}
            />
          )}
        </main>
      </div>

      <nav
        aria-label="Navigasi utama"
        className="lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-amber-200/50 bg-white/90 backdrop-blur-xl pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(15,23,42,0.1)]"
      >
        <div className="flex min-h-16 items-stretch">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-center transition ${
                  active
                    ? 'text-[#9A741E] after:absolute after:top-0 after:h-0.5 after:w-8 after:rounded-full after:bg-[#D7B560]'
                    : 'text-slate-500 hover:text-[#011C40]'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="w-full truncate text-[10px] font-semibold leading-tight">
                  {mobileNavLabels[item.id] || item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <InvoiceModal invoiceData={invoiceModal} onClose={() => setInvoiceModal(null)} />
    </div>
  );
}