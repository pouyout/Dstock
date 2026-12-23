'use client';

import { useState } from 'react';
import { ScanBarcode, Trash2, X } from 'lucide-react';

export type RfQuickMode = 'select' | 'entrada' | 'salida' | 'delete';

export interface RfProductTarget {
  id: string;
  sku: string;
  name: string;
}

interface RfScannerPanelProps {
  mode: RfQuickMode;
  onModeChange: (mode: RfQuickMode) => void;
  lastCode: string;
  pendingDeleteProduct: RfProductTarget | null;
  onCancelDelete: () => void;
  onConfirmDelete: (product: RfProductTarget) => Promise<void> | void;
  onOpenCameraScanner?: () => void;
}

export default function RfScannerPanel({
  mode,
  onModeChange,
  lastCode,
  pendingDeleteProduct,
  onCancelDelete,
  onConfirmDelete,
  onOpenCameraScanner,
}: RfScannerPanelProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleConfirm() {
    if (!pendingDeleteProduct || isDeleting) return;
    setIsDeleting(true);
    try {
      await onConfirmDelete(pendingDeleteProduct);
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/80 border border-slate-800 rounded-xl px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <ScanBarcode className="w-4 h-4 text-emerald-400" />
          <span className="font-semibold text-emerald-400">Pistola RF activa</span>

          <select
            value={mode}
            onChange={(e) => onModeChange(e.target.value as RfQuickMode)}
            aria-label="Modo de pistola RF"
            className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-slate-100 focus:outline-none focus:border-emerald-500"
          >
            <option value="select">Solo seleccionar / buscar</option>
            <option value="entrada">RF → ENTRADA (+1)</option>
            <option value="salida">RF → SALIDA FEFO (-1)</option>
            <option value="delete">RF → Confirmar borrar (Admin)</option>
          </select>

          {lastCode && (
            <span className="font-mono text-slate-400">Último: {lastCode}</span>
          )}
        </div>

        {onOpenCameraScanner && (
          <button
            type="button"
            onClick={onOpenCameraScanner}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold cursor-pointer"
          >
            Cámara QR / Barras
          </button>
        )}
      </div>

      {pendingDeleteProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-red-500/40 rounded-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-red-300">
                <Trash2 className="w-5 h-5 shrink-0" />
                <h3 className="text-base font-semibold">
                  Confirmar eliminación por RF
                </h3>
              </div>
              <button
                type="button"
                onClick={onCancelDelete}
                disabled={isDeleting}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-300">
              ¿Archivar/eliminar{' '}
              <strong className="font-mono text-white">
                {pendingDeleteProduct.sku}
              </strong>{' '}
              ({pendingDeleteProduct.name})?
            </p>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onCancelDelete}
                disabled={isDeleting}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={isDeleting}
                className="px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-600 disabled:opacity-50 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                {isDeleting ? 'Eliminando...' : 'Confirmar borrar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}