'use client';

import { ScanBarcode, ShieldCheck } from 'lucide-react';

interface RfDemoShowcaseProps {
  videoUrl?: string;
  posterUrl?: string;
  compact?: boolean;
}

export default function RfDemoShowcase({
  videoUrl = process.env.NEXT_PUBLIC_RF_DEMO_VIDEO_URL || '',
  posterUrl,
  compact = false,
}: RfDemoShowcaseProps) {
  return (
    <section className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <img
            src="/brand/dstock-logo.png"
            alt="DStock"
            className="h-9 w-auto rounded-lg object-contain"
          />
          <div>
            <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-1.5">
              <ScanBarcode className="w-4 h-4 text-emerald-400" />
              Operación con pistola RF / lector
            </h3>
            <p className="text-xs text-slate-400">
              Escanea, valida y controla tu bodega sin errores.
            </p>
          </div>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
          <ShieldCheck className="w-3.5 h-3.5" />
          PWA lista
        </span>
      </div>

      <div className={`bg-slate-950 ${compact ? 'p-3' : 'p-4'}`}>
        {videoUrl ? (
          <video
            src={videoUrl}
            poster={posterUrl}
            controls
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            className="w-full max-h-[420px] object-cover rounded-xl border border-slate-800"
          />
        ) : (
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-center text-xs text-slate-400">
            Configura <code className="text-emerald-400">NEXT_PUBLIC_RF_DEMO_VIDEO_URL</code> para mostrar el video demostrativo.
          </div>
        )}
      </div>
    </section>
  );
}