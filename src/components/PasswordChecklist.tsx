'use client';

import { Check, X } from 'lucide-react';

export interface ChecklistItem {
  label: string;
  ok: boolean;
}

export function hasSequentialRun(value: string, minRun = 4): boolean {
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

export function getPasswordChecks(password: string, confirmPassword: string): ChecklistItem[] {
  return [
    {
      label: 'Mínimo 8 caracteres',
      ok: password.length >= 8,
    },
    {
      label: 'Al menos una letra mayúscula',
      ok: /[A-Z]/.test(password),
    },
    {
      label: 'Al menos un número',
      ok: /\d/.test(password),
    },
    {
      label: 'Al menos un carácter especial (!, @, ?, &, $, #, *, %, =)',
      ok: /[!@?&$#*%=]/.test(password),
    },
    {
      label: 'Sin 4+ letras o números seguidos (ej: abcd, 1234)',
      ok: password.length > 0 && !hasSequentialRun(password, 4),
    },
    {
      label: 'Las contraseñas coinciden',
      ok: password.length > 0 && confirmPassword.length > 0 && password === confirmPassword,
    },
  ];
}

export default function PasswordChecklist({ items }: { items: ChecklistItem[] }) {
  return (
    <ul className="space-y-1.5 pt-1 text-xs">
      {items.map((item) => (
        <li
          key={item.label}
          className={`flex items-start gap-2 transition-colors ${
            item.ok ? 'text-emerald-400' : 'text-slate-400'
          }`}
        >
          {item.ok ? (
            <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <X className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
          )}
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}