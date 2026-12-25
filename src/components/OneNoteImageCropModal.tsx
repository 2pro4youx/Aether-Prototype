import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Crop, RotateCcw, RotateCw, X } from 'lucide-react';

interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type DragHandle =
  | 'move'
  | 'nw'
  | 'ne'
  | 'sw'
  | 'se'
  | 'n'
  | 's'
  | 'e'
  | 'w';

type AspectPreset = 'free' | '1:1' | '4:3' | '16:9' | '3:4';

interface OneNoteImageCropModalProps {
  isOpen: boolean;
  imageUrl: string;
  darkMode: boolean;
  accentColor: string;
  onClose: () => void;
  onApplyCrop: (croppedDataUrl: string) => void;
}

const ASPECT_PRESETS: Array<{ id: AspectPreset; label: string; ratio: number | null }> = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
];

const MIN_NORM = 0.04;

export const OneNoteImageCropModal: React.FC<OneNoteImageCropModalProps> = ({
  isOpen,
  imageUrl,
  darkMode,
  accentColor,
  onClose,
  onApplyCrop,
}) => {
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cropError, setCropError] = useState<string | null>(null);
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [aspectPreset, setAspectPreset] = useState<AspectPreset>('free');
  const [crop, setCrop] = useState<CropRect>({ x: 0.06, y: 0.06, width: 0.88, height: 0.88 });
  const [isApplying, setIsApplying] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cropRef = useRef(crop);
  cropRef.current = crop;

  const orientedWidth = naturalSize
    ? rotation === 90 || rotation === 270
      ? naturalSize.height
      : naturalSize.width
    : 0;
  const orientedHeight = naturalSize
    ? rotation === 90 || rotation === 270
      ? naturalSize.width
      : naturalSize.height
    : 0;

  useEffect(() => {
    if (!isOpen || !imageUrl) {
      setSourceImg(null);
      setNaturalSize(null);
      setLoadError(null);
      setCropError(null);
      return;
    }

    let cancelled = false;
    setLoadError(null);
    setCropError(null);
    setRotation(0);
    setAspectPreset('free');
    setCrop({ x: 0, y: 0, width: 1, height: 1 });

    const isInlineOrBlob = /^(?:data:|blob:)/i.test(imageUrl.trim());
    const loadImage = (useAnonymousCors: boolean) => {
      const img = new Image();
      if (useAnonymousCors && !isInlineOrBlob) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (cancelled) return;
        setSourceImg(img);
        setNaturalSize({
          width: img.naturalWidth || img.width || 1,
          height: img.naturalHeight || img.height || 1,
        });
      };
      img.onerror = () => {
        if (cancelled) return;
        if (useAnonymousCors && !isInlineOrBlob) {
          loadImage(false);
          return;
        }
        setLoadError('Unable to load image into the crop editor.');
      };
      img.src = imageUrl;
    };

    loadImage(true);
    return () => {
      cancelled = true;
    };
  }, [isOpen, imageUrl]);

  // Draw oriented image preview onto canvas so rotation always matches crop math cleanly
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!isOpen || !canvas || !sourceImg || !orientedWidth || !orientedHeight) return;

    const maxPreviewSide = 1100;
    const scale = Math.min(1, maxPreviewSide / Math.max(orientedWidth, orientedHeight));
    const drawW = Math.max(1, Math.round(orientedWidth * scale));
    const drawH = Math.max(1, Math.round(orientedHeight * scale));
    canvas.width = drawW;
    canvas.height = drawH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, drawW, drawH);
    ctx.save();
    ctx.translate(drawW / 2, drawH / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    const rw = rotation === 90 || rotation === 270 ? drawH : drawW;
    const rh = rotation === 90 || rotation === 270 ? drawW : drawH;
    ctx.drawImage(sourceImg, -rw / 2, -rh / 2, rw, rh);
    ctx.restore();
  }, [isOpen, sourceImg, rotation, orientedWidth, orientedHeight]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const applyAspectPreset = useCallback(
    (preset: AspectPreset) => {
      setAspectPreset(preset);
      const spec = ASPECT_PRESETS.find((p) => p.id === preset);
      if (!spec?.ratio || !orientedWidth || !orientedHeight) return;

      const targetRatio = spec.ratio; // pixel width / pixel height
      const prev = cropRef.current;
      const centerX = prev.x + prev.width / 2;
      const centerY = prev.y + prev.height / 2;
      const imgAspect = orientedWidth / orientedHeight;
      // normalizedWidth / normalizedHeight = targetRatio / imgAspect
      const normRatio = targetRatio / imgAspect;

      let nextW = prev.width;
      let nextH = nextW / normRatio;
      if (nextH > 1) {
        nextH = 1;
        nextW = nextH * normRatio;
      }
      if (nextW > 1) {
        nextW = 1;
        nextH = nextW / normRatio;
      }
      nextW = Math.max(MIN_NORM, Math.min(1, nextW));
      nextH = Math.max(MIN_NORM, Math.min(1, nextH));
      const nextX = Math.max(0, Math.min(1 - nextW, centerX - nextW / 2));
      const nextY = Math.max(0, Math.min(1 - nextH, centerY - nextH / 2));
      setCrop({ x: nextX, y: nextY, width: nextW, height: nextH });
    },
    [orientedWidth, orientedHeight]
  );

  const startDrag = useCallback(
    (handle: DragHandle, e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const startX = e.clientX;
      const startY = e.clientY;
      const initial = { ...cropRef.current };
      const spec = ASPECT_PRESETS.find((p) => p.id === aspectPreset);
      const lockedNormRatio =
        spec?.ratio && orientedWidth && orientedHeight
          ? spec.ratio / (orientedWidth / orientedHeight)
          : null;

      let rafId: number | null = null;

      const computeNextCrop = (clientX: number, clientY: number): CropRect => {
        const dx = (clientX - startX) / rect.width;
        const dy = (clientY - startY) / rect.height;

        if (handle === 'move') {
          return {
            x: Math.max(0, Math.min(1 - initial.width, initial.x + dx)),
            y: Math.max(0, Math.min(1 - initial.height, initial.y + dy)),
            width: initial.width,
            height: initial.height,
          };
        }

        let left = initial.x;
        let top = initial.y;
        let right = initial.x + initial.width;
        let bottom = initial.y + initial.height;

        if (handle.includes('w')) left = Math.max(0, Math.min(right - MIN_NORM, initial.x + dx));
        if (handle.includes('e')) right = Math.min(1, Math.max(left + MIN_NORM, initial.x + initial.width + dx));
        if (handle.includes('n')) top = Math.max(0, Math.min(bottom - MIN_NORM, initial.y + dy));
        if (handle.includes('s')) bottom = Math.min(1, Math.max(top + MIN_NORM, initial.y + initial.height + dy));

        let w = right - left;
        let h = bottom - top;

        if (lockedNormRatio) {
          if (handle === 'n' || handle === 's') {
            w = h * lockedNormRatio;
            if (left + w > 1) {
              w = 1 - left;
              h = w / lockedNormRatio;
            }
          } else {
            h = w / lockedNormRatio;
            if (handle.includes('n')) {
              top = bottom - h;
              if (top < 0) {
                top = 0;
                h = bottom;
                w = h * lockedNormRatio;
                if (handle.includes('w')) left = right - w;
              }
            } else if (top + h > 1) {
              h = 1 - top;
              w = h * lockedNormRatio;
              if (handle.includes('w')) left = right - w;
            }
          }
          w = Math.max(MIN_NORM, Math.min(1 - left, w));
          h = Math.max(MIN_NORM, Math.min(1 - top, h));
        }

        return { x: left, y: top, width: w, height: h };
      };

      const onPointerMove = (moveEv: PointerEvent) => {
        const next = computeNextCrop(moveEv.clientX, moveEv.clientY);
        if (rafId !== null) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => setCrop(next));
      };

      const onPointerUp = () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    },
    [aspectPreset, orientedWidth, orientedHeight]
  );

  const handleApply = useCallback(() => {
    if (!sourceImg || !orientedWidth || !orientedHeight) return;
    setCropError(null);
    setIsApplying(true);
    try {
      // 1. Render full oriented image first
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = orientedWidth;
      fullCanvas.height = orientedHeight;
      const fullCtx = fullCanvas.getContext('2d');
      if (!fullCtx) {
        setCropError('Canvas rendering context unavailable.');
        setIsApplying(false);
        return;
      }
      fullCtx.save();
      fullCtx.translate(orientedWidth / 2, orientedHeight / 2);
      fullCtx.rotate((rotation * Math.PI) / 180);
      const rw = rotation === 90 || rotation === 270 ? orientedHeight : orientedWidth;
      const rh = rotation === 90 || rotation === 270 ? orientedWidth : orientedHeight;
      fullCtx.drawImage(sourceImg, -rw / 2, -rh / 2, rw, rh);
      fullCtx.restore();

      // 2. Slice cropped region at full native resolution
      const sx = Math.max(0, Math.round(crop.x * orientedWidth));
      const sy = Math.max(0, Math.round(crop.y * orientedHeight));
      const sw = Math.max(1, Math.min(orientedWidth - sx, Math.round(crop.width * orientedWidth)));
      const sh = Math.max(1, Math.min(orientedHeight - sy, Math.round(crop.height * orientedHeight)));

      const outCanvas = document.createElement('canvas');
      outCanvas.width = sw;
      outCanvas.height = sh;
      const outCtx = outCanvas.getContext('2d');
      if (!outCtx) {
        setCropError('Canvas crop export failed.');
        setIsApplying(false);
        return;
      }
      outCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

      let exported = outCanvas.toDataURL('image/png');
      if (exported.length > 1_800_000) {
        const webpExported = outCanvas.toDataURL('image/webp', 0.92);
        if (webpExported.startsWith('data:image/webp') && webpExported.length < exported.length) {
          exported = webpExported;
        }
      }

      onApplyCrop(exported);
      onClose();
    } catch {
      setCropError(
        'This external image URL blocks pixel cropping via browser CORS. Upload or paste the image directly to crop it.'
      );
    } finally {
      setIsApplying(false);
    }
  }, [sourceImg, orientedWidth, orientedHeight, rotation, crop, onApplyCrop, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const pixelW = orientedWidth ? Math.max(1, Math.round(crop.width * orientedWidth)) : 0;
  const pixelH = orientedHeight ? Math.max(1, Math.round(crop.height * orientedHeight)) : 0;

  return createPortal(
    <div
      className="fixed inset-0 z-[500] flex items-center justify-center p-3 sm:p-6 bg-slate-950/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Crop Image"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full max-w-4xl rounded-3xl border shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] ${
          darkMode
            ? 'bg-slate-950/95 border-white/15 text-slate-100'
            : 'bg-white/95 border-slate-200 text-slate-900'
        }`}
      >
        {/* Header */}
        <div
          className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 ${
            darkMode ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center border"
              style={{
                backgroundColor: `${accentColor}1c`,
                borderColor: `${accentColor}48`,
                color: accentColor,
              }}
            >
              <Crop className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold leading-tight">Crop &amp; Frame Image</h3>
              <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                Drag corners or edges to crop precisely{pixelW > 0 ? ` · ${pixelW} × ${pixelH} px` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-xl transition cursor-pointer ${
              darkMode
                ? 'text-slate-400 hover:text-white hover:bg-white/10'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Close cropper"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Aspect + Rotate Bar */}
        <div
          className={`px-5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
            darkMode ? 'border-white/10 bg-white/[0.02]' : 'border-slate-200 bg-slate-50/80'
          }`}
        >
          <div className="flex items-center flex-wrap gap-1.5">
            <span className={`text-[11px] font-semibold mr-1 ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Aspect:
            </span>
            {ASPECT_PRESETS.map((preset) => {
              const active = aspectPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyAspectPreset(preset.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] border transition cursor-pointer ${
                    active
                      ? 'text-white shadow-sm'
                      : darkMode
                      ? 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                  style={
                    active
                      ? { backgroundColor: accentColor, borderColor: accentColor }
                      : undefined
                  }
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270);
                setCrop({ x: 0, y: 0, width: 1, height: 1 });
              }}
              className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] border flex items-center gap-1.5 transition cursor-pointer ${
                darkMode
                  ? 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
              title="Rotate 90° clockwise"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Rotate 90°</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setRotation(0);
                setAspectPreset('free');
                setCrop({ x: 0, y: 0, width: 1, height: 1 });
                setCropError(null);
              }}
              className={`px-2.5 py-1 rounded-lg font-semibold text-[11px] border flex items-center gap-1.5 transition cursor-pointer ${
                darkMode
                  ? 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* Crop Canvas Stage */}
        <div
          className={`flex-1 min-h-[280px] p-4 sm:p-6 flex items-center justify-center overflow-hidden select-none ${
            darkMode ? 'bg-slate-900/70' : 'bg-slate-100/90'
          }`}
        >
          {loadError ? (
            <div className="text-center text-xs text-rose-400 max-w-sm">{loadError}</div>
          ) : !naturalSize ? (
            <div className="text-xs text-slate-400">Loading image...</div>
          ) : (
            <div
              ref={stageRef}
              className="relative inline-flex items-center justify-center max-w-full max-h-[58dvh] shadow-xl rounded-lg overflow-hidden"
              style={{
                aspectRatio: `${orientedWidth} / ${orientedHeight}`,
              }}
            >
              <canvas
                ref={previewCanvasRef}
                className="block max-w-full max-h-[58dvh] w-auto h-auto pointer-events-none"
              />

              {/* Outside Crop Dimming Scrim (4 regions around crop box) */}
              <div
                className="absolute inset-x-0 top-0 bg-slate-950/60 pointer-events-none"
                style={{ height: `${crop.y * 100}%` }}
              />
              <div
                className="absolute inset-x-0 bottom-0 bg-slate-950/60 pointer-events-none"
                style={{ height: `${Math.max(0, 1 - (crop.y + crop.height)) * 100}%` }}
              />
              <div
                className="absolute left-0 bg-slate-950/60 pointer-events-none"
                style={{
                  top: `${crop.y * 100}%`,
                  height: `${crop.height * 100}%`,
                  width: `${crop.x * 100}%`,
                }}
              />
              <div
                className="absolute right-0 bg-slate-950/60 pointer-events-none"
                style={{
                  top: `${crop.y * 100}%`,
                  height: `${crop.height * 100}%`,
                  width: `${Math.max(0, 1 - (crop.x + crop.width)) * 100}%`,
                }}
              />

              {/* Active Crop Box */}
              <div
                onPointerDown={(e) => startDrag('move', e)}
                className="absolute border-2 cursor-move touch-none"
                style={{
                  left: `${crop.x * 100}%`,
                  top: `${crop.y * 100}%`,
                  width: `${crop.width * 100}%`,
                  height: `${crop.height * 100}%`,
                  borderColor: '#ffffff',
                  boxShadow: `0 0 0 1px rgba(15,23,42,0.45), inset 0 0 0 1px ${accentColor}`,
                }}
              >
                {/* Rule-of-Thirds Guides */}
                <div className="absolute inset-y-0 left-1/3 w-px bg-white/30 pointer-events-none" />
                <div className="absolute inset-y-0 left-2/3 w-px bg-white/30 pointer-events-none" />
                <div className="absolute inset-x-0 top-1/3 h-px bg-white/30 pointer-events-none" />
                <div className="absolute inset-x-0 top-2/3 h-px bg-white/30 pointer-events-none" />

                {/* 4 Corner Handles */}
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                  <div
                    key={corner}
                    onPointerDown={(e) => startDrag(corner, e)}
                    className={`absolute w-3.5 h-3.5 rounded-full bg-white border-2 shadow-md touch-none ${
                      corner === 'nw'
                        ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                        : corner === 'ne'
                        ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                        : corner === 'sw'
                        ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                        : '-bottom-1.5 -right-1.5 cursor-nwse-resize'
                    }`}
                    style={{ borderColor: accentColor }}
                  />
                ))}

                {/* 4 Edge Handles */}
                <div
                  onPointerDown={(e) => startDrag('n', e)}
                  className="absolute -top-1 left-1/2 -translate-x-1/2 w-8 h-2 rounded-full bg-white/95 shadow cursor-ns-resize touch-none"
                />
                <div
                  onPointerDown={(e) => startDrag('s', e)}
                  className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-8 h-2 rounded-full bg-white/95 shadow cursor-ns-resize touch-none"
                />
                <div
                  onPointerDown={(e) => startDrag('w', e)}
                  className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-8 rounded-full bg-white/95 shadow cursor-ew-resize touch-none"
                />
                <div
                  onPointerDown={(e) => startDrag('e', e)}
                  className="absolute -right-1 top-1/2 -translate-y-1/2 w-2 h-8 rounded-full bg-white/95 shadow cursor-ew-resize touch-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer / Error + Actions */}
        <div
          className={`px-5 py-3.5 border-t flex flex-wrap items-center justify-between gap-3 ${
            darkMode ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <div className="text-[11px] text-rose-400 flex-1 min-w-[200px]">
            {cropError || ''}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className={`px-4 py-2 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                darkMode
                  ? 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                  : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!naturalSize || isApplying}
              onClick={handleApply}
              className="px-4 py-2 rounded-xl text-xs font-bold text-white flex items-center gap-1.5 shadow-lg transition hover:opacity-95 active:scale-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: accentColor }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isApplying ? 'Applying...' : 'Apply Crop'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
