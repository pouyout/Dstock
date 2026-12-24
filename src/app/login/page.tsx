'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Eye, EyeOff, Check, X, LogIn, UserPlus } from 'lucide-react';

function hasSequentialChars(value: string, minRun = 4): boolean {
  const lower = value.toLowerCase();
  let asc = 1;
  let desc = 1;

  for (let i = 1; i < lower.length; i++) {
    const prev = lower.charCodeAt(i - 1);
    const curr = lower.charCodeAt(i);
    const prevIsAlphaNum =
      (prev >= 48 && prev <= 57) || (prev >= 97 && prev <= 122);
    const currIsAlphaNum =
      (curr >= 48 && curr <= 57) || (curr >= 97 && curr <= 122);

    if (prevIsAlphaNum && currIsAlphaNum) {
      if (curr === prev + 1) {
        asc += 1;
        desc = 1;
      } else if (curr === prev - 1) {
        desc += 1;
        asc = 1;
      } else {
        asc = 1;
        desc = 1;
      }
      if (asc >= minRun || desc >= minRun) return true;
    } else {
      asc = 1;
      desc = 1;
    }
  }
  return false;
}

export default function LoginPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecialChar = /[@&%!=?]/.test(password);
  const hasNoSequence = password.length > 0 && !hasSequentialChars(password, 4);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const isPasswordValid =
    hasMinLength &&
    hasUppercase &&
    hasNumber &&
    hasSpecialChar &&
    hasNoSequence &&
    passwordsMatch;

  function validateBeforeRegister(): boolean {
    if (!hasMinLength) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return false;
    }
    if (!hasUppercase) {
      setError('La contraseña debe incluir al menos una letra mayúscula.');
      return false;
    }
    if (!hasNumber) {
      setError('La contraseña debe incluir al menos un número.');
      return false;
    }
    if (!hasSpecialChar) {
      setError(
        'La contraseña debe incluir al menos un carácter especial (@, &, %, !, =, ?).'
      );
      return false;
    }
    if (!hasNoSequence) {
      setError(
        'La contraseña no puede contener 4 o más letras ni números seguidos (ej: abcd, 1234).'
      );
      return false;
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return false;
    }
    return true;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }

    if (mode === 'register') {
      if (!validateBeforeRegister()) return;

      setLoading(true);
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim() || undefined,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      if (data.session) {
        window.location.href = '/';
        return;
      }

      setSuccessMsg(
        'Cuenta creada. Si tu proyecto exige confirmación de correo, revisa tu bandeja de entrada (o desactiva "Confirm email" en Supabase).'
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    window.location.href = '/';
  }

  return (
    <main className="relative min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 overflow-hidden">
      {/* Foto de fondo de la operaria DStock */}
      <img
        src="/brand/login-bg-rf.jpeg"
        alt=""
        aria-hidden="true"
        className="fixed inset-0 w-full h-full object-cover object-top z-0 pointer-events-none"
      />

      {/* Capa oscura para mantener legible el formulario */}
      <div
        className="fixed inset-0 bg-slate-950/75 backdrop-blur-[2px] z-10 pointer-events-none"
        aria-hidden="true"
      />

      {/* Tarjeta de login */}
      <div className="relative z-20 bg-slate-900/85 backdrop-blur-md border border-slate-700/70 rounded-2xl w-full max-w-md p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="text-center space-y-2">
          <img
            src="/brand/dstock-logo.png"
            alt="DStock"
            className="h-14 w-auto mx-auto object-contain"
          />
          <p className="text-xs font-medium text-emerald-400 tracking-wide">
            Escanea, valida y controla tu bodega sin errores.
          </p>
          <p className="text-sm text-slate-300">
            {mode === 'login'
              ? 'Inicia sesión para gestionar tu inventario'
              : 'Crea tu cuenta para vincularte a una empresa'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950/80 border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setSuccessMsg('');
            }}
            className={`flex items-center justify-center gap-2 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
              mode === 'login'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <LogIn className="w-4 h-4" />
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
              setSuccessMsg('');
            }}
            className={`flex items-center justify-center gap-2 py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
              mode === 'register'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            Registrarse
          </button>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-sm p-3 rounded-lg">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm p-3 rounded-lg">
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div className="space-y-1">
              <label className="block text-xs text-slate-300">
                Nombre completo (opcional)
              </label>
              <input
                type="text"
                placeholder="Ej: Juan Pérez"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-slate-950/80 border border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs text-slate-300">
              Correo electrónico
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="tu@correo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-950/80 border border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs text-slate-300">Contraseña</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={
                  mode === 'login' ? 'current-password' : 'new-password'
                }
                placeholder="Mínimo 8 caracteres"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-slate-950/80 border border-slate-700 rounded-lg px-3 py-2.5 pr-10 text-sm focus:outline-none focus:border-emerald-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <>
              <div className="space-y-1">
                <label className="block text-xs text-slate-300">
                  Confirmar contraseña
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    placeholder="Repite tu contraseña"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`w-full bg-slate-950/80 border rounded-lg px-3 py-2.5 pr-10 text-sm focus:outline-none ${
                      confirmPassword.length > 0 && !passwordsMatch
                        ? 'border-red-500/70 focus:border-red-500'
                        : 'border-slate-700 focus:border-emerald-500'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    title={
                      showConfirmPassword
                        ? 'Ocultar contraseña'
                        : 'Ver contraseña'
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <ul className="text-xs space-y-1 pt-1">
                {[
                  { ok: hasMinLength, label: 'Mínimo 8 caracteres' },
                  { ok: hasUppercase, label: 'Al menos una letra mayúscula' },
                  { ok: hasNumber, label: 'Al menos un número' },
                  {
                    ok: hasSpecialChar,
                    label: 'Al menos un carácter especial (@, &, %, !, =, ?)',
                  },
                  {
                    ok: hasNoSequence,
                    label: 'Sin 4+ letras o números seguidos (ej: abcd, 1234)',
                  },
                  { ok: passwordsMatch, label: 'Las contraseñas coinciden' },
                ].map((rule) => (
                  <li
                    key={rule.label}
                    className={`flex items-center gap-1.5 ${
                      rule.ok ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {rule.ok ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <X className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {rule.label}
                  </li>
                ))}
              </ul>
            </>
          )}

          <button
            type="submit"
            disabled={loading || (mode === 'register' && !isPasswordValid)}
            className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-2.5 rounded-lg transition cursor-pointer"
          >
            {loading
              ? 'Procesando...'
              : mode === 'login'
              ? 'Entrar a DStock'
              : 'Crear cuenta'}
          </button>
        </form>
      </div>
    </main>
  );
}