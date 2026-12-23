'use client';

import { useEffect, useRef } from 'react';

interface UseRfScannerOptions {
  enabled?: boolean;
  maxKeyIntervalMs?: number;
  minLength?: number;
  onScan: (code: string) => void;
}

/**
 * Detecta ráfagas rápidas de teclas terminadas en Enter (pistolas RF / USB / BT en modo HID)
 * sin interferir cuando el usuario escribe normal en inputs de texto o notas.
 */
export function useRfScanner({
  enabled = true,
  maxKeyIntervalMs = 55,
  minLength = 3,
  onScan,
}: UseRfScannerOptions) {
  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef<number>(0);
  const onScanRef = useRef(onScan);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const isEditable =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        target?.isContentEditable;

      // Si el foco está en un campo de texto normal (ej. nota o detalle),
      // solo interceptamos si la ráfaga es de pistola y no escritura manual.
      const now = performance.now();
      const elapsed = now - lastKeyTimeRef.current;

      if (e.key === 'Enter') {
        const candidate = bufferRef.current.trim().toUpperCase();
        bufferRef.current = '';
        lastKeyTimeRef.current = 0;

        if (candidate.length >= minLength && elapsed <= maxKeyIntervalMs * 4) {
          if (isEditable && target instanceof HTMLInputElement && target.type !== 'number') {
            e.preventDefault();
          }
          onScanRef.current(candidate);
        }
        return;
      }

      if (e.key.length !== 1) return;

      if (lastKeyTimeRef.current === 0 || elapsed <= maxKeyIntervalMs) {
        bufferRef.current += e.key;
      } else {
        // Reinicia buffer si fue tecleo humano lento
        bufferRef.current = e.key;
      }
      lastKeyTimeRef.current = now;
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, maxKeyIntervalMs, minLength]);
}