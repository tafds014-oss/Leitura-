import React, { useEffect, useRef, useState } from 'react';

interface ColorSpectrumPickerProps {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
  compact?: boolean;
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) / 255 || 0;
  const g = parseInt(full.slice(2, 4), 16) / 255 || 0;
  const b = parseInt(full.slice(4, 6), 16) / 255 || 0;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0,
    g = 0,
    b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export const ColorSpectrumPicker: React.FC<ColorSpectrumPickerProps> = ({
  value,
  onChange,
  label,
  compact = false
}) => {
  const initial = hexToHsv(value || '#f43f5e');
  const [hsv, setHsv] = useState(initial);
  const [open, setOpen] = useState(!compact);
  const [hexInput, setHexInput] = useState(value || '#f43f5e');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      setHexInput(value);
      setHsv(hexToHsv(value));
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = `hsl(${hsv.h}, 100%, 50%)`;
    ctx.fillRect(0, 0, w, h);

    const whiteGrad = ctx.createLinearGradient(0, 0, w, 0);
    whiteGrad.addColorStop(0, 'rgba(255,255,255,1)');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, w, h);

    const blackGrad = ctx.createLinearGradient(0, 0, 0, h);
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, w, h);
  }, [hsv.h, open]);

  const updateFromPointer = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
    const s = x / rect.width;
    const v = 1 - y / rect.height;
    const next = { ...hsv, s, v };
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexInput(hex);
    onChange(hex);
  };

  const handleHueChange = (newH: number) => {
    const next = { ...hsv, h: newH };
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v);
    setHexInput(hex);
    onChange(hex);
  };

  return (
    <div className="relative">
      {label && (
        <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{label}</span>
          <span className="font-mono text-[11px] text-slate-400">{hexInput.toUpperCase()}</span>
        </div>
      )}

      {compact && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <span className="flex items-center gap-2">
            <span
              className="h-5 w-5 rounded-md border border-black/15 shadow-inner"
              style={{ backgroundColor: value }}
            />
            <span className="font-mono">{hexInput.toUpperCase()}</span>
          </span>
          <span
            className="h-3 w-12 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
            }}
          />
        </button>
      )}

      {open && (
        <div
          className={`${
            compact
              ? 'mt-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-900'
              : 'rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900'
          }`}
        >
          <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
            <canvas
              ref={canvasRef}
              width={240}
              height={130}
              className="block h-32 w-full cursor-crosshair touch-none"
              onPointerDown={(e) => {
                draggingRef.current = true;
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                updateFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (draggingRef.current) updateFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
            />
            <div
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{
                left: `${hsv.s * 100}%`,
                top: `${(1 - hsv.v) * 100}%`,
                backgroundColor: hexInput
              }}
            />
          </div>

          <div className="mt-2.5 flex items-center gap-2.5">
            <input
              type="range"
              min={0}
              max={359}
              value={hsv.h}
              onChange={(e) => handleHueChange(Number(e.target.value))}
              aria-label="Espectro de cor"
              className="h-3.5 flex-1 cursor-pointer appearance-none rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
              }}
            />
            <input
              type="text"
              value={hexInput}
              onChange={(e) => {
                const v = e.target.value;
                setHexInput(v);
                if (/^#[0-9a-fA-F]{6}$/.test(v)) {
                  setHsv(hexToHsv(v));
                  onChange(v);
                }
              }}
              maxLength={7}
              className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};
