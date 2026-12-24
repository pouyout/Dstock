'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Building2, User, LogIn, UserPlus, AlertCircle, CheckCircle2 } from 'lucide-react';

type AuthMode = 'login' | 'register';
type EntryType = 'company' | 'user';

function cleanRut(value: string): string {
  return value.replace(/[^0-9kK]/g, '').toUpperCase();
}

function formatRut(value: string): string {
  const clean = cleanRut(value);
  if (clean.length <= 1) return clean;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  const formattedBody = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${formattedBody}-${dv}`;
}

function isValidRut(value: string): boolean {
  const clean = cleanRut(value);
  if (clean.length < 2) return false;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  if (!/^\d+$/.test(body)) return false;

  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const rest = 11 - (sum % 11);
  const expectedDv = rest === 11 ? '0' : rest === 10 ? 'K' : String(rest);
  return dv === expectedDv;
}

function resolveIdentifierToEmail(raw: string): {
  email: string;
  rut: string | null;
  isRut: boolean;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { email: '', rut: null, isRut: false, error: 'Ingresa tu RUT o correo electrónico.' };
  }

  if (trimmed.includes('@')) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmed)) {
      return { email: '', rut: null, isRut: false, error: 'El correo electrónico no es válido.' };
    }
    return { email: trimmed.toLowerCase(), rut: null, isRut: false };
  }

  const cleaned = cleanRut(trimmed);
  if (!isValidRut(cleaned)) {
    return {
      email: '',
      rut: null,
      isRut: true,
      error: 'El RUT ingresado no es válido (revisa el dígito verificador).',
    };
  }

  return {
    email: `${cleaned.toLowerCase()}@rut.dstock.local`,
    rut: formatRut(cleaned),
    isRut: true,
  };
}

export default function LoginPage() {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [entryType, setEntryType] = useState<EntryType>('company');
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const resolved = resolveIdentifierToEmail(identifier);
    if (resolved.error) {
      setError(resolved.error);
      return;
    }

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    if (authMode === 'register' && !fullName.trim()) {
      setError('El nombre completo es obligatorio.');
      return;
    }

    setLoading(true);

    try {
      if (authMode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: resolved.email,
          password,
        });

        if (signInError) {
          setError(
            signInError.message === 'Invalid login credentials'
              ? 'RUT/correo o contraseña incorrectos.'
              : signInError.message
          );
          setLoading(false);
          return;
        }

        window.localStorage.setItem('dstock_entry_type', entryType);
        window.location.href = '/';
        return;
      }

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: resolved.email,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            rut: resolved.rut,
            entry_type: entryType,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      window.localStorage.setItem('dstock_entry_type', entryType);

      if (signUpData.session) {
        window.location.href = '/';
        return;
      }

      if (resolved.isRut) {
        const { error: autoLoginError } = await supabase.auth.signInWithPassword({
          email: resolved.email,
          password,
        });
        if (!autoLoginError) {
          window.location.href = '/';
          return;
        }
      }

      setSuccessMsg(
        resolved.isRut
          ? 'Cuenta creada. Ya puedes iniciar sesión con tu RUT y contraseña.'
          : 'Cuenta creada. Revisa tu correo para confirmar o inicia sesión si ya está activa.'
      );
      setAuthMode('login');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ocurrió un error inesperado.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-slate-900/95 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <img
            src="/brand/dstock-logo.png"
            alt="DStock"
            className="h-12 w-auto mx-auto object-contain"
          />
          <p className="text-sm text-slate-400">
            Control de inventario multi-bodega
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setAuthMode('login');
              setError('');
              setSuccessMsg('');
            }}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              authMode === 'login'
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
              setAuthMode('register');
              setError('');
              setSuccessMsg('');
            }}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              authMode === 'register'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            Crear cuenta
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-xs text-slate-400 font-medium">
            {authMode === 'login' ? '¿Cómo quieres entrar?' : '¿Cómo te vas a registrar?'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEntryType('company')}
              className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                entryType === 'company'
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Empresa (Admin)</span>
            </button>
            <button
              type="button"
              onClick={() => setEntryType('user')}
              className={`flex flex-col items-center gap-1 p-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                entryType === 'user'
                  ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <User className="w-4 h-4" />
              <span>Usuario (Equipo)</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/30 text-red-400 text-sm p-3 rounded-lg">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm p-3 rounded-lg">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {authMode === 'register' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Nombre completo
              </label>
              <input
                type="text"
                required
                placeholder="Ej: Juan Pérez"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              RUT o Correo electrónico (solo uno)
            </label>
            <input
              type="text"
              required
              placeholder="Ej: 12.345.678-5 o correo@empresa.cl"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Contraseña
            </label>
            <input
              type="password"
              required
              minLength={6}
              placeholder="Mínimo 6 caracteres"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-2.5 rounded-lg transition cursor-pointer"
          >
            {loading
              ? 'Procesando...'
              : authMode === 'login'
              ? 'Entrar a DStock'
              : 'Crear cuenta'}
          </button>
        </form>
      </div>
    </main>
  );
}