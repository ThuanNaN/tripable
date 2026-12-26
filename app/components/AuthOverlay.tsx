'use client';

import React, { useEffect, useState } from 'react';
import type { AuthUser } from '../lib/api-store';

export default function AuthOverlay({
  onSuccess,
  onClose,
}: {
  onSuccess: (user: AuthUser) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErr('');
    setBusy(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'login' ? { email, password } : { name, email, password }),
      });
      const data = (await res.json().catch(() => null)) as { user?: AuthUser; message?: string } | null;
      if (!res.ok || !data?.user) {
        setErr(data?.message || 'Đăng nhập chưa thành công.');
        setBusy(false);
        return;
      }
      onSuccess(data.user);
    } catch {
      setErr('Không kết nối được máy chủ.');
      setBusy(false);
    }
  };

  return (
    <div
      className="overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet auth-sheet">
        <header>
          <h3 id="auth-title">{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</h3>
          <button type="button" className="btn sm" onClick={onClose}>Đóng</button>
        </header>
        <div className="body">
          <div className="seg auth-seg" role="group" aria-label="Chế độ xác thực">
            <button
              type="button"
              aria-pressed={mode === 'login'}
              onClick={() => { setMode('login'); setErr(''); }}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              aria-pressed={mode === 'register'}
              onClick={() => { setMode('register'); setErr(''); }}
            >
              Đăng ký
            </button>
          </div>

          <form className="auth-form" onSubmit={submit}>
            {mode === 'register' && (
              <label className="auth-field">
                <span>Tên hiển thị</span>
                <input
                  className="search"
                  type="text"
                  autoComplete="name"
                  placeholder="Ví dụ: An Nguyễn"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            <label className="auth-field">
              <span>Email</span>
              <input
                className="search"
                type="email"
                required
                autoComplete="email"
                placeholder="ban@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="auth-field">
              <span>Mật khẩu</span>
              <input
                className="search"
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                placeholder={mode === 'register' ? 'Tối thiểu 8 ký tự' : '••••••••'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>

            {err && <div className="alert" role="alert">{err}</div>}

            <button type="submit" className="btn primary auth-submit" disabled={busy}>
              {busy ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
