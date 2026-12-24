'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import {
  Building2,
  User,
  LogIn,
  UserPlus,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';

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

function isSyntheticRutEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith('@rut.dstock.local'));
}

function hasSequentialRun(value: string, minRun = 3): boolean {
  const s = value.toLowerCase();
  if (s.length < minRun) return false;

  let asc = 1;
  let desc = 1;

  for (let i = 1; i < s.length; i += 1) {
    const prev = s.charCodeAt(i - 1);
    const curr = s.charCodeAt(i);
    const bothAlpha = prev >= 97 && prev <= 122 && curr >= 97 && curr <= 122;
    const bothDigit = prev >= 48 && prev <= 57 && curr >= 48 && curr <= 57;

    if (bothAlpha || bothDigit) {
      if (curr - prev === 1) {
        asc += 1;
        desc = 1;
      } else if (prev - curr === 1) {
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

export function validateStrongPassword(password: string): string | null {
  if (password.length < 6) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra mayúscula.';
  }
  if (!/[a-z]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra minúscula.';
  }
  if (!/[!@?&$#*]/.test(password)) {
    return 'La contraseña debe incluir al menos uno de estos caracteres: ! @ ? & $ # *';
  }
  if (hasSequentialRun(password, 3)) {
    return 'No uses números o letras seguidos (ejemplo: 1234, 4321, abcd, dcba).';
  }
  return null;
}

export default function LoginPage() {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [entryType, setEntryType] = useState<EntryType>('company');
  const [fullName, setFullName] = useState('');
  const [rut, setRut] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function resolveLoginEmail(rawIdentifier: string): Promise<string> {
    const trimmed = rawIdentifier.trim();
    if (!trimmed) return '';

    const { data, error: rpcError } = await supabase.rpc('resolve_login_email', {
      p_identifier: trimmed,
    });

    if (!rpcError && typeof data === 'string' && data.trim()) {
      return data.trim().toLowerCase();
    }

    if (trimmed.includes('@')) return trimmed.toLowerCase();
    return `${cleanRut(trimmed).toLowerCase()}@rut.dstock.local`;
  }

  async function handleResetPassword() {
    setError('');
    setSuccessMsg('');

    const raw = identifier.trim() || email.trim();
    if (!raw) {
      setError('Ingresa tu correo electrónico o RUT para recuperar tu contraseña.');
      return;
    }

    setResetting(true);
    try {
      const resolvedEmail = await resolveLoginEmail(raw);
      if (!resolvedEmail || isSyntheticRutEmail(resolvedEmail)) {
        setError(
          'Esta cuenta no tiene un correo real registrado. Entra con tu RUT y cámbialo en Mi perfil.'
        );
        setResetting(false);
        return;
      }

      const redirectTo = `${window.location.origin}/reset-password`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(resolvedEmail, {
        redirectTo,
      });

      if (resetError) {
        setError(resetError.message);
      } else {
        setSuccessMsg('Se envió un enlace de recuperación a tu correo electrónico.');
      }
    } finally {
      setResetting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!password) {
      setError('La contraseña es obligatoria.');
      return;
    }

    setLoading(true);

    try {
      if (authMode === 'login') {
        const resolvedEmail = await resolveLoginEmail(identifier);
        if (!resolvedEmail) {
          setError('Ingresa tu RUT o correo electrónico.');
          setLoading(false);
          return;
        }

        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: resolvedEmail,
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

      if (!fullName.trim()) {
        setError('El nombre completo es obligatorio.');
        setLoading(false);
        return;
      }

      const passwordError = validateStrongPassword(password);
      if (passwordError) {
        setError(passwordError);
        setLoading(false);
        return;
      }

      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        setLoading(false);
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      const rawRut = rut.trim();
      let formattedRut: string | null = null;

      if (rawRut) {
        if (!isValidRut(rawRut)) {
          setError('El RUT ingresado no es válido (revisa el dígito verificador).');
          setLoading(false);
          return;
        }
        formattedRut = formatRut(rawRut);
      }

      if (!cleanEmail && !formattedRut) {
        setError('Ingresa al menos tu correo electrónico o tu RUT.');
        setLoading(false);
        return;
      }

      const authEmail =
        cleanEmail || `${cleanRut(formattedRut || '').toLowerCase()}@rut.dstock.local`;

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: authEmail,
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            rut: formattedRut,
            phone: phone.trim() || null,
            address: address.trim() || null,
            birth_date: birthDate.trim() || null,
            entry_type: entryType,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      const createdUserId = signUpData.user?.id;
      if (createdUserId && signUpData.session) {
        await supabase.rpc('update_own_profile', {
          p_full_name: fullName.trim(),
          p_phone: phone.trim() || null,
          p_address: address.trim() || null,
          p_birth_date: birthDate.trim() || null,
        });
        if (formattedRut) {
          await supabase.from('profiles').update({ rut: formattedRut }).eq('id', createdUserId);
        }
      }

      window.localStorage.setItem('dstock_entry_type', entryType);

      if (signUpData.session) {
        window.location.href = '/';
        return;
      }

      if (!cleanEmail && formattedRut) {
        const { error: autoLoginError } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });
        if (!autoLoginError) {
          window.location.href = '/';
          return;
        }
      }

      setSuccessMsg(
        cleanEmail
          ? 'Cuenta creada. Revisa tu correo para confirmar o inicia sesión si ya está activa.'
          : 'Cuenta creada. Ya puedes iniciar sesión con tu RUT y contraseña.'
      );
      setAuthMode('login');
      setIdentifier(cleanEmail || formattedRut || '');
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
          <p className="text-sm text-slate-400">Control de inventario multi-bodega</p>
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
            {authMode === 'login' ? '¿Cómo quieres entrar?' : '¿Cuál será tu función?'}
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
              <span>Administrador (Empresa)</span>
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
              <span>Operario (Equipo)</span>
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

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {authMode === 'login' ? (
            <>
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  RUT o Correo electrónico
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
                <label className="block text-xs text-slate-400 mb-1">Contraseña</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Tu contraseña"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleResetPassword}
                  className="text-xs text-sky-400 hover:text-sky-300 transition cursor-pointer disabled:opacity-50"
                >
                  {resetting ? 'Enviando enlace...' : '¿Olvidaste tu contraseña? Recuperar'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Nombre completo</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Juan Pérez"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">RUT (opcional)</label>
                <input
                  type="text"
                  placeholder="12.345.678-5"
                  value={rut}
                  onChange={(e) => setRut(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Correo electrónico</label>
                <input
                  type="email"
                  placeholder="correo@empresa.cl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Teléfono</label>
                  <input
                    type="tel"
                    placeholder="+56 9 1234 5678"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Fecha de nacimiento</label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Dirección</label>
                <input
                  type="text"
                  placeholder="Calle, número, comuna"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Crear contraseña</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Mayúscula, minúscula y !@?&$#*"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    title={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Mín. 6 caracteres, 1 mayúscula, 1 minúscula, 1 símbolo (!@?&$#*) y sin secuencias (1234, abcd).
                </p>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Confirmar contraseña</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    placeholder="Repite tu contraseña"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                    title={showConfirmPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </>
          )}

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