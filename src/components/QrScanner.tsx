'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, SwitchCamera, X, Aperture, CheckCircle2 } from 'lucide-react';

interface QrScannerProps {
  onScanSuccess: (code: string) => void;
  onClose: () => void;
}

type FacingMode = 'environment' | 'user';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export default function QrScanner({ onScanSuccess, onClose }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lockedRef = useRef(false);

  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [statusMsg, setStatusMsg] = useState('Iniciando cámara trasera...');
  const [errorMsg, setErrorMsg] = useState('');
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [autoDetectEnabled, setAutoDetectEnabled] = useState(true);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  const emitCode = useCallback(
    (raw: string) => {
      const clean = raw.trim().toUpperCase();
      if (!clean || lockedRef.current) return;
      lockedRef.current = true;
      stopCamera();
      onScanSuccess(clean);
    },
    [onScanSuccess, stopCamera]
  );

  const startCamera = useCallback(
    async (mode: FacingMode) => {
      stopCamera();
      setErrorMsg('');
      setCapturedPreview(null);
      lockedRef.current = false;
      setStatusMsg(
        mode === 'environment'
          ? 'Cámara trasera activa · Buscando QR / código...'
          : 'Cámara frontal activa · Buscando QR / código...'
      );

      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMsg('Este navegador no soporta acceso a cámara.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch {
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          streamRef.current = fallbackStream;
          if (videoRef.current) {
            videoRef.current.srcObject = fallbackStream;
            await videoRef.current.play();
          }
        } catch {
          setErrorMsg(
            'No se pudo abrir la cámara. Revisa los permisos del navegador o usa captura manual.'
          );
        }
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    startCamera(facingMode);
    return () => stopCamera();
  }, [facingMode, startCamera, stopCamera]);

  useEffect(() => {
    if (!autoDetectEnabled) return;
    const DetectorCtor = typeof window !== 'undefined' ? window.BarcodeDetector : undefined;
    if (!DetectorCtor) {
      setStatusMsg('Auto-detección no soportada aquí: usa "Tomar foto" o ingresa el código.');
      return;
    }

    const detector = new DetectorCtor({
      formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e'],
    });

    let active = true;
    let lastTick = 0;

    const tick = async (now: number) => {
      if (!active || lockedRef.current) return;

      if (now - lastTick >= 220) {
        lastTick = now;
        const video = videoRef.current;
        if (video && video.readyState >= 2 && video.videoWidth > 0) {
          try {
            const codes = await detector.detect(video);
            const found = codes.find((c) => c.rawValue && c.rawValue.trim().length > 0);
            if (found?.rawValue) {
              emitCode(found.rawValue);
              return;
            }
          } catch {
            // Ignora frames transitorios mientras enfoca
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      active = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [autoDetectEnabled, emitCode]);

  async function handleCapturePhoto() {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
    setCapturedPreview(dataUrl);
    setAutoDetectEnabled(false);

    if (window.BarcodeDetector) {
      try {
        const detector = new window.BarcodeDetector({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e'],
        });
        const results = await detector.detect(canvas);
        const found = results.find((r) => r.rawValue && r.rawValue.trim().length > 0);
        if (found?.rawValue) {
          setManualCode(found.rawValue.trim().toUpperCase());
          setStatusMsg(`Código detectado en la foto: ${found.rawValue.trim().toUpperCase()}`);
          return;
        }
      } catch {
        // Pasa a confirmación manual
      }
    }

    setStatusMsg('Foto capturada. Escribe o confirma el código del SKU para aplicar.');
  }

  function handleSwitchCamera() {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Escáner QR / Código de barras
              </h3>
              <p className="text-xs text-slate-400">
                {facingMode === 'environment' ? 'Cámara trasera (por defecto)' : 'Cámara frontal (selfie)'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSwitchCamera}
              className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 cursor-pointer"
              title="Cambiar entre cámara trasera y frontal"
            >
              <SwitchCamera className="w-4 h-4 text-emerald-400" />
              {facingMode === 'environment' ? 'Frontal' : 'Trasera'}
            </button>

            <button
              type="button"
              onClick={() => {
                stopCamera();
                onClose();
              }}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer"
              title="Cerrar escáner"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div className="bg-red-500/10 border border-red-500/30 text-red-300 text-sm p-3 rounded-xl">
            {errorMsg}
          </div>
        ) : (
          <div className="relative rounded-xl overflow-hidden bg-black border border-slate-800 aspect-video flex items-center justify-center">
            {capturedPreview ? (
              <img
                src={capturedPreview}
                alt="Captura manual"
                className="w-full h-full object-contain"
              />
            ) : (
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />
            )}
            <canvas ref={canvasRef} className="hidden" />
          </div>
        )}

        <p className="text-xs text-slate-300">{statusMsg}</p>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCapturePhoto}
            className="flex items-center gap-2 text-xs font-semibold px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-slate-950 cursor-pointer"
          >
            <Aperture className="w-4 h-4" />
            Tomar foto (manual)
          </button>

          {capturedPreview && (
            <button
              type="button"
              onClick={() => {
                setAutoDetectEnabled(true);
                startCamera(facingMode);
              }}
              className="text-xs font-semibold px-3 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              Reintentar auto-escaneo
            </button>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (manualCode.trim()) emitCode(manualCode);
          }}
          className="flex gap-2 pt-1"
        >
          <input
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value.toUpperCase())}
            placeholder="Código detectado o manual (ej: DIR-6)"
            className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm font-mono uppercase focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={!manualCode.trim()}
            className="flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-slate-950 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            Usar código
          </button>
        </form>
      </div>
    </div>
  );
}