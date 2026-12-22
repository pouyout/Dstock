'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { QrCode, Building2, KeyRound, UserPlus, LogIn } from 'lucide-react';

export default function LoginPage() {
  const [isRegister, setIsRegister] = useState(false);
  const [registerMode, setRegisterMode] = useState<'company' | 'invite'>('company');

  const [companyName, setCompanyName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setLoading(true);

    try {
      if (!isRegister) {
        // INICIAR SESIÓN
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (signInError) {
          setError(signInError.message);
          return;
        }

        window.location.href = '/';
        return;
      }

      // REGISTRARSE
      if (registerMode === 'invite' && !inviteCode.trim()) {
        setError('Ingresa el código de invitación.');
        return;
      }

      if (registerMode === 'company' && !companyName.trim()) {
        setError('Ingresa el nombre de tu empresa o negocio.');
        return;
      }

      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            company_name: registerMode === 'company' ? companyName.trim() : null,
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      // Si el usuario tiene sesión inmediata (correo auto-confirmado)
      if (signUpData.session) {
        if (registerMode === 'invite') {
          const { data: rpcData, error: rpcError } = await supabase.rpc(
            'redeem_team_invite',
            {
              invite_code: inviteCode.trim().toUpperCase(),
            }
          );

          if (rpcError || !rpcData?.ok) {
            setError(
              rpcError?.message ||
                rpcData?.error ||
                'Cuenta creada, pero el código es inválido o está vencido.'
            );
            return;
          }
        }

        window.location.href = '/';
        return;
      }

      // Si Supabase requiere confirmación por correo
      setSuccessMsg(
        registerMode === 'invite'
          ? 'Cuenta creada. Revisa tu correo para confirmarla y luego ingresa tu código DST-XXXX.'
          : 'Cuenta creada. Revisa tu correo para confirmarla e iniciar sesión.'
      );
      setIsRegister(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error inesperado.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-6 space-y-6">
        {/* Cabecera */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-emerald-500/15 text-emerald-400">
            <QrCode className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight">DStock</h1>
          <p className="text-sm text-slate-400">
            {isRegister
              ? registerMode === 'company'
                ? 'Crea la cuenta de tu empresa'
                : 'Únete a una empresa con tu código'
              : 'Inicia sesión en tu inventario'}
          </p>
        </div>

        {/* Selector Crear empresa vs Unirme con código (solo en registro) */}
        {isRegister && (
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 border border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setRegisterMode('company');
                setError('');
              }}
              className={`flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-lg transition cursor-pointer ${
                registerMode === 'company'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Crear empresa
            </button>

            <button
              type="button"
              onClick={() => {
                setRegisterMode('invite');
                setError('');
              }}
              className={`flex items-center justify-center gap-1.5 text-xs font-semibold py-2 rounded-lg transition cursor-pointer ${
                registerMode === 'invite'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Unirme con código
            </button>
          </div>
        )}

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
          {isRegister && registerMode === 'company' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Nombre de tu empresa o negocio
              </label>
              <input
                type="text"
                required
                placeholder="Ej: Reyoo travel"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {isRegister && registerMode === 'invite' && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Código de invitación
              </label>
              <input
                type="text"
                required
                placeholder="Ej: DST-IHKE"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-sm font-mono tracking-widest uppercase focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          {isRegister && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Tu nombre completo
              </label>
              <input
                type="text"
                required
                placeholder="Ej: Angélica Pérez"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Correo electrónico
            </label>
            <input
              type="email"
              required
              placeholder="correo@ejemplo.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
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
              placeholder="••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-semibold text-sm px-4 py-2.5 rounded-lg transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {isRegister ? (
              <>
                <UserPlus className="w-4 h-4" />
                {loading
                  ? 'Creando cuenta...'
                  : registerMode === 'company'
                  ? 'Crear empresa y entrar'
                  : 'Unirme y entrar'}
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                {loading ? 'Entrando...' : 'Iniciar sesión'}
              </>
            )}
          </button>
        </form>

        <div className="border-t border-slate-800 pt-4 text-center text-sm text-slate-400">
          {isRegister ? (
            <>
              ¿Ya tienes cuenta?{' '}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(false);
                  setError('');
                  setSuccessMsg('');
                }}
                className="text-emerald-400 hover:underline font-semibold cursor-pointer"
              >
                Inicia sesión
              </button>
            </>
          ) : (
            <>
              ¿No tienes cuenta?{' '}
              <button
                type="button"
                onClick={() => {
                  setIsRegister(true);
                  setError('');
                  setSuccessMsg('');
                }}
                className="text-emerald-400 hover:underline font-semibold cursor-pointer"
              >
                Regístrate aquí
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}