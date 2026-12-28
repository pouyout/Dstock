'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import PasswordChecklist, {
  getPasswordChecks,
  hasSequentialRun,
} from '@/components/PasswordChecklist';
import {
  Building2,
  UserCheck,
  Eye,
  EyeOff,
  MailCheck,
  ArrowLeft,
} from 'lucide-react';

type Mode = 'login' | 'signup';
type EntryType = 'admin' | 'user';

const ENTRY_TYPE_STORAGE_KEY = 'dstock_entry_type';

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
  if (clean.length < 7 || clean.length > 9) return false;
  const body = clean.slice(0, -1);
  const dv = clean.slice(-1);
  if (!/^\d+$/.test(body)) return false;

  let sum = 0;
  let multiplier = 2;
  for (let i = body.length - 1; i >= 0; i -= 1) {
    sum += Number(body[i]) * multiplier;
    multiplier = multiplier === 7 ? 2 : multiplier + 1;
  }
  const mod = 11 - (sum % 11);
  const expectedDv = mod === 11 ? '0' : mod === 10 ? 'K' : String(mod);
  return dv === expectedDv;
}

function validateStrongPassword(password: string): string | null {
  if (password.length < 8) {
    return 'La contraseña debe tener al menos 8 caracteres.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'La contraseña debe incluir al menos una letra mayúscula.';
  }
  if (!/\d/.test(password)) {
    return 'La contraseña debe incluir al menos un número.';
  }
  if (!/[!@?&$#*%=]/.test(password)) {
    return 'La contraseña debe incluir al menos un carácter especial (!, @, ?, &, $, #, *, %, =).';
  }
  if (hasSequentialRun(password, 4)) {
    return 'No uses 4+ letras o números seguidos (ej: abcd, 1234).';
  }
  return null;
}

function isAdminRole(role: string | null | undefined): boolean {
  const normalized = String(role || '').toLowerCase().trim();
  return (
    normalized === 'admin' ||
    normalized === 'owner' ||
    normalized === 'administrador'
  );
}

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>('login');
  const [entryType, setEntryType] = useState<EntryType>('admin');

  const [identifier, setIdentifier] = useState('');
  const [fullName, setFullName] = useState('');
  const [rut, setRut] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState('');
  const [resendingEmail, setResendingEmail] = useState(false);

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [resetSentMsg, setResetSentMsg] = useState('');

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(ENTRY_TYPE_STORAGE_KEY);
      if (saved === 'admin' || saved === 'user') {
        setEntryType(saved);
      }
    } catch {
      return;
    }
  }, []);

  function selectEntryType(next: EntryType) {
    setEntryType(next);
    setError('');
    setInfoMsg('');
    try {
      window.localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, next);
    } catch {
      return;
    }
  }

  async function resolveAuthEmail(rawIdentifier: string): Promise<string> {
    const trimmed = rawIdentifier.trim();
    if (!trimmed) return '';
    if (trimmed.includes('@')) {
      return trimmed.toLowerCase();
    }

    const clean = cleanRut(trimmed);
    const { data, error: rpcError } = await supabase.rpc('resolve_login_email', {
      p_identifier: clean,
    });

    if (!rpcError && typeof data === 'string' && data.trim()) {
      return data.trim().toLowerCase();
    }

    return `${clean.toLowerCase()}@rut.dstock.local`;
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setPendingConfirmationEmail('');

    const rawId = identifier.trim();
    if (!rawId || !password) {
      setError('Ingresa tu RUT o correo electrónico y tu contraseña.');
      return;
    }

    setLoading(true);

    try {
      const resolvedEmail = await resolveAuthEmail(rawId);
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: resolvedEmail,
        password,
      });

      if (signInError || !data.user) {
        if (signInError?.message?.toLowerCase().includes('email not confirmed')) {
          setPendingConfirmationEmail(resolvedEmail);
          setError('Tu correo aún no ha sido confirmado. Revisa tu bandeja o reenvía el enlace.');
        } else {
          setError('RUT/correo o contraseña incorrectos.');
        }
        setLoading(false);
        return;
      }

      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('role, organization_id')
        .eq('id', data.user.id)
        .maybeSingle();

      if (profileError) {
        await supabase.auth.signOut();
        setError(`No se pudo verificar el perfil: ${profileError.message}`);
        setLoading(false);
        return;
      }

      if (profileData?.organization_id) {
        const userIsAdmin = isAdminRole(profileData.role);

        if (entryType === 'admin' && !userIsAdmin) {
          await supabase.auth.signOut();
          setError(
            'Esta cuenta no tiene una cuenta de Administrador (está registrada como Operario). Selecciona "Operario (Equipo)" para ingresar.'
          );
          setLoading(false);
          return;
        }

        if (entryType === 'user' && userIsAdmin) {
          await supabase.auth.signOut();
          setError(
            'Esta cuenta no es de Operario (es de Administrador). Selecciona "Administrador (Empresa)" para ingresar.'
          );
          setLoading(false);
          return;
        }
      }

      try {
        window.localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, entryType);
      } catch {
        return;
      }

      window.location.href = '/';
    } catch {
      setError('Error inesperado al iniciar sesión.');
      setLoading(false);
    }
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setPendingConfirmationEmail('');

    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanRutValue = cleanRut(rut);

    if (!cleanName) {
      setError('El nombre completo es obligatorio.');
      return;
    }

    if (cleanRutValue && !isValidRut(cleanRutValue)) {
      setError('El RUT ingresado no es válido.');
      return;
    }

    const passwordError = validateStrongPassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    const authEmail = cleanEmail || `${cleanRutValue.toLowerCase()}@rut.dstock.local`;
    if (!authEmail.includes('@')) {
      setError('Ingresa un correo electrónico o un RUT válido.');
      return;
    }

    setLoading(true);

    try {
      const assignedRole = entryType === 'admin' ? 'admin' : 'operator';

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: authEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: cleanName,
            role: assignedRole,
            rut: cleanRutValue ? formatRut(cleanRutValue) : null,
            phone: phone.trim() || null,
            address: address.trim() || null,
            birth_date: birthDate.trim() || null,
          },
        },
      });

      if (signUpError) {
        const lower = signUpError.message.toLowerCase();
        if (lower.includes('already registered') || lower.includes('exists')) {
          setError('Ya existe una cuenta registrada con ese correo electrónico.');
        } else {
          setError(signUpError.message);
        }
        setLoading(false);
        return;
      }

      if (data.user && data.session) {
        await supabase.from('profiles').upsert(
          {
            id: data.user.id,
            full_name: cleanName,
            role: assignedRole,
            rut: cleanRutValue ? formatRut(cleanRutValue) : null,
            phone: phone.trim() || null,
            address: address.trim() || null,
            birth_date: birthDate.trim() || null,
          },
          { onConflict: 'id' }
        );

        try {
          window.localStorage.setItem(ENTRY_TYPE_STORAGE_KEY, entryType);
        } catch {
          return;
        }

        window.location.href = '/';
        return;
      }

      setPendingConfirmationEmail(authEmail);
      setInfoMsg(
        `Cuenta creada. Revisa ${authEmail} para confirmar tu correo y luego inicia sesión.`
      );
      setMode('login');
      setIdentifier(cleanEmail || formatRut(cleanRutValue));
      setPassword('');
      setConfirmPassword('');
    } catch {
      setError('No se pudo completar el registro.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendConfirmation() {
    if (!pendingConfirmationEmail) return;
    setResendingEmail(true);
    setError('');
    setInfoMsg('');

    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: pendingConfirmationEmail,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
      },
    });

    if (resendError) {
      setError(resendError.message);
    } else {
      setInfoMsg(`Correo de confirmación reenviado a ${pendingConfirmationEmail}.`);
    }
    setResendingEmail(false);
  }

  async function handleSendResetEmail(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setResetSentMsg('');

    const raw = resetIdentifier.trim();
    if (!raw) return;

    setSendingReset(true);
    const resolved = await resolveAuthEmail(raw);

    if (!resolved || resolved.endsWith('@rut.dstock.local')) {
      setError('Ingresa el correo electrónico asociado a tu cuenta para recuperar la clave.');
      setSendingReset(false);
      return;
    }

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(resolved, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (resetError) {
      setError(resetError.message);
    } else {
      setResetSentMsg(`Enviamos un enlace de recuperación a ${resolved}.`);
    }
    setSendingReset(false);
  }

  const passwordChecks = getPasswordChecks(password, confirmPassword);

  return (
    <main className="relative min-h-screen bg-[#0B1218] text-slate-100 flex items-center justify-center p-6 overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-35"
        style={{ backgroundImage: "url('/brand/dstock-login-bg.jpeg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-gradient-to-b from-[#0B1218]/65 via-[#0B1218]/78 to-[#0B1218]/92"
      />

      <div className="relative z-10 bg-slate-900/90 backdrop-blur-md border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-5 shadow-2xl">
        <div className="space-y-1 text-center">
          <img
            src="/brand/dstock-logo.png"
            alt="DStock"
            className="h-12 w-auto mx-auto object-contain mb-2"
          />
          <p className="text-sm text-slate-400">Control de inventario multi-bodega</p>
        </div>

        <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
              setInfoMsg('');
            }}
            className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              mode === 'login'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError('');
              setInfoMsg('');
            }}
            className={`py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              mode === 'signup'
                ? 'bg-emerald-500 text-slate-950'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Crear cuenta
          </button>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs text-slate-400">
            {mode === 'login' ? '¿Cómo quieres entrar?' : 'Tipo de cuenta'}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => selectEntryType('admin')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                entryType === 'admin'
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-4 h-4 shrink-0" />
              Administrador (Empresa)
            </button>
            <button
              type="button"
              onClick={() => selectEntryType('user')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                entryType === 'user'
                  ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              Operario (Equipo)
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-500/10 border border-red-500/30 text-red-400 text-sm p-3 rounded-lg">
            {error}
          </div>
        )}

        {infoMsg && (
          <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm p-3 rounded-lg">
            {infoMsg}
          </div>
        )}

        {pendingConfirmationEmail && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
              <MailCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{pendingConfirmationEmail}</span>
            </div>
            <button
              type="button"
              onClick={handleResendConfirmation}
              disabled={resendingEmail}
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {resendingEmail ? 'Enviando...' : 'Reenviar'}
            </button>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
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
                  title={showPassword ? 'Ocultar' : 'Mostrar'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setResetIdentifier(identifier);
                  setResetSentMsg('');
                  setError('');
                  setShowResetModal(true);
                }}
                className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
              >
                ¿Olvidaste tu contraseña? Recuperar
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-3 rounded-lg transition cursor-pointer"
            >
              {loading ? 'Ingresando...' : 'Entrar a DStock'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignup} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Nombre completo</label>
              <input
                type="text"
                required
                placeholder="Ej: Juan Pérez"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  RUT (opcional si usas correo)
                </label>
                <input
                  type="text"
                  placeholder="12.345.678-5"
                  value={rut}
                  onChange={(e) => setRut(formatRut(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">Correo electrónico</label>
                <input
                  type="email"
                  required={!cleanRut(rut)}
                  placeholder="correo@empresa.cl"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Teléfono (opcional)</label>
                <input
                  type="tel"
                  placeholder="+56 9 1234 5678"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Fecha nacimiento (opcional)
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Dirección (opcional)</label>
              <input
                type="text"
                placeholder="Calle, número, comuna"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Contraseña</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Mínimo 8 caracteres"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                  title={showPassword ? 'Ocultar' : 'Mostrar'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Confirmar contraseña</label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  placeholder="Repite la contraseña"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 pr-10 text-sm focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  className="text-slate-400 hover:text-slate-200 absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer"
                  title={showConfirmPassword ? 'Ocultar' : 'Mostrar'}
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <PasswordChecklist items={passwordChecks} />

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-3 rounded-lg transition cursor-pointer"
            >
              {loading ? 'Creando cuenta...' : 'Crear cuenta'}
            </button>
          </form>
        )}
      </div>

      {showResetModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Recuperar contraseña</h2>
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Volver
              </button>
            </div>

            {resetSentMsg && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-sm p-3 rounded-lg">
                {resetSentMsg}
              </div>
            )}

            <form onSubmit={handleSendResetEmail} className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">
                  Correo electrónico de tu cuenta
                </label>
                <input
                  type="email"
                  required
                  placeholder="correo@empresa.cl"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={sendingReset}
                className="w-full bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-2.5 rounded-lg transition cursor-pointer"
              >
                {sendingReset ? 'Enviando enlace...' : 'Enviar enlace de recuperación'}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}