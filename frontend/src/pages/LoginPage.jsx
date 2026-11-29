import React, { useState } from 'react';
import { Eye, EyeOff, Hotel } from 'lucide-react';

export default function LoginPage({ onLoginSuccess }) {
  const [loginForm, setLoginForm] = useState({ username: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loginForm),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'Username atau password salah.');
      }

      await onLoginSuccess(result);
      setErrorMsg('');
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#011C40] via-[#07375B] to-[#0A7180] flex items-center justify-center p-4 font-sans">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-8 border-t-4 border-[#D7B560]">
        <div className="flex flex-col items-center mb-6">
          <div className="bg-[#023859] p-3 rounded-xl text-[#E8C96F] mb-3">
            <Hotel size={36} />
          </div>
          <h1 className="text-2xl font-bold text-[#011C40]">Hotel GrandLuxury</h1>
          <p className="text-sm text-slate-500">Sistem Manajemen Reservasi & OOP Backend</p>
        </div>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg mb-4">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Username</label>
            <input
              type="text"
              required
              placeholder="Masukkan username"
              className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0FB5BA]"
              value={loginForm.username}
              onChange={(e) => setLoginForm({ ...loginForm, username: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                placeholder="Masukkan password"
                className="w-full px-4 pr-11 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0FB5BA]"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((visible) => !visible)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-500 hover:text-[#011C40]"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#0FB5BA] hover:bg-[#B88A2D] disabled:opacity-60 font-semibold py-2.5 rounded-lg transition"
          >
            {submitting ? 'Memeriksa...' : 'Masuk ke Sistem'}
          </button>
        </form>
      </div>
    </div>
  );
}