'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { Eye, EyeOff, Check, X, LogIn, UserPlus } from 'lucide-react';

function normalizeRut(raw: string): string {
  return raw.replace(/[^0-9kK]/g, '').toUpperCase();
}

function formatRut(raw: string): string {
  const clean = normalizeRut(raw);
  if (clean.length < 2) return clean;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  const bodyFormatted = body.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${bodyFormatted}-${dv}`;
}

function isValidChileanRut(raw: string): boolean {
  const clean = normalizeRut(raw);
  if (!/^[0-9]{7,8}[0-9K]$/.test(clean)) return false;

  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);

  let sum = 0;
  let multiplier = 2;

  for (let i = body.length - 1; i >= 0; i--) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }

  const remainder = 11 - (sum % 11);
  const expectedDv =
    remainder === 11 ? '0' : remainder === 10 ? 'K' : String(remainder);

  return dv === expectedDv;
}

function isEmailLike(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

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
  const [rut, setRut] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const hasFullName = fullName.trim().length >= 2;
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

  const canSubmitRegister =
    hasFullName && isValidChileanRut(rut) && isEmailLike(email) && isPasswordValid;

  function validateBeforeRegister(): boolean {
    if (!hasFullName) {
      setError('Ingresa tu nombre completo.');
      return false;
    }
    if (!isValidChileanRut(rut)) {
      setError('El RUT ingresado no es válido (verifica el dígito verificador).');
      return false;
    }
    if (!isEmailLike(email)) {
      setError('Ingresa un correo electrónico válido.');
      return false;
    }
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

  async function resolveLoginEmail(rawIdentifier: string): Promise<string | null> {
    const trimmed = rawIdentifier.trim();
    if (isEmailLike(trimmed)) {
      return trimmed.toLowerCase();
    }

    if (!isValidChileanRut(trimmed)) {
      setError('Ingresa un correo válido o un RUT chileno válido (ej: 12.345.678-5).');
      return null;
    }

    const cleanRut = normalizeRut(trimmed);
    const { data, error: rpcError } = await supabase.rpc('get_email_by_rut', {
      p_rut: cleanRut,
    });

    if (rpcError || !data) {
      setError('No encontramos una cuenta asociada a ese RUT.');
      return null;
    }

    return String(data).trim().toLowerCase();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (mode === 'register') {
      if (!validateBeforeRegister()) return;

      const cleanFullName = fullName.trim();
      const cleanEmail = email.trim().toLowerCase();
      const formattedRut = formatRut(rut);
      const normalizedRut = normalizeRut(rut);

      setLoading(true);
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanFullName,
            rut: normalizedRut,
            rut_formatted: formattedRut,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        setLoading(false);
        return;
      }

      if (data.user) {
        await supabase
          .from('profiles')
          .update({ rut: normalizedRut, full_name: cleanFullName })
          .eq('id', data.user.id);
      }

      if (data.session) {
        window.location.href = '/';
        return;
      }

      setSuccessMsg(
        'Cuenta creada. Si tu proyecto exige confirmación de correo, revisa tu bandeja de entrada.'
      );
      setLoading(false);
      return;
    }

    setLoading(true);
    const resolvedEmail = await resolveLoginEmail(identifier);
    if (!resolvedEmail) {
      setLoading(false);
      return;
    }

    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });

    if (signInError) {
      setError(signInError.message);
      setLoading(false);
      return;
    }

    window.location.href = '/';
  }

  const identifierHasAt = identifier.includes('@');
  const identifierLooksInvalidRut =
    identifier.trim().length > 0 &&
    !identifierHasAt &&
    normalizeRut(identifier).length >= 7 &&
    !isValidChileanRut(identifier);

  const registerRutInvalid =
    rut.trim().length >= 7 && !isValidChileanRut(rut);

  return (
    <main className="relative min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6 overflow-hidden">
      <img
        src="/brand/login-bg-rf.jpeg"
        alt=""
        aria-hidden="true"
        className="fixed inset-0 w-full h-full object-cover object-top z-0 pointer-events-none"
      />

      <div
        className="fixed inset-0 bg-slate-950/75 backdrop-blur-[2px] z-10 pointer-events-none"
        aria-hidden="true"
      />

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
              ? 'Inicia sesión con tu RUT o correo electrónico'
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
          {mode === 'login' ? (
            <div className="space-y-1">
              <label className="block text-xs text-slate-300">
                RUT o correo electrónico
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                placeholder="12.345.678-5 o tu@correo.com"
                value={identifier}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val.includes('@') && /^[0-9kK.\-\s]+$/.test(val)) {
                    setIdentifier(formatRut(val));
                  } else {
                    setIdentifier(val);
                  }
                }}
                className={`w-full bg-slate-950/80 border rounded-lg px-3 py-2.5 text-sm focus:outline-none ${
                  identifierLooksInvalidRut
                    ? 'border-red-500/70 focus:border-red-500'
                    : 'border-slate-700 focus:border-emerald-500'
                }`}
              />
              {identifierLooksInvalidRut && (
                <p className="text-xs text-red-400">
                  RUT no válido: revisa el número o dígito verificador.
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <label className="block text-xs text-slate-300">
                  Nombre completo
                </label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Ej: Juan Pérez"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-700 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs text-slate-300">RUT</label>
                <input
                  type="text"
                  required
                  placeholder="12.345.678-5"
                  value={rut}
                  onChange={(e) => setRut(formatRut(e.target.value))}
                  className={`w-full bg-slate-950/80 border rounded-lg px-3 py-2.5 text-sm focus:outline-none ${
                    registerRutInvalid
                      ? 'border-red-500/70 focus:border-red-500'
                      : 'border-slate-700 focus:border-emerald-500'
                  }`}
                />
                {registerRutInvalid && (
                  <p className="text-xs text-red-400">
                    El RUT no es válido según módulo 11.
                  </p>
                )}
              </div>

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
            </>
          )}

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
                  { ok: hasFullName, label: 'Nombre completo ingresado' },
                  { ok: isValidChileanRut(rut), label: 'RUT chileno válido' },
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
            disabled={loading || (mode === 'register' && !canSubmitRegister)}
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