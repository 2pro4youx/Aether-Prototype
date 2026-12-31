import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { ColorPalette } from '../types';
import { useLowEndMode } from '../utils/lowEndMode';

export const NEW_YEAR_CELEBRATION_DURATION_MS = 15_000;

/** Returns true strictly throughout local calendar January 1 (00:00:00.000 -> 23:59:59.999). */
export function isJanFirstNewYear(now: Date = new Date()): boolean {
  return now.getMonth() === 0 && now.getDate() === 1;
}

/** Computes milliseconds until the next local midnight (+25ms buffer cleanly past 00:00:00). */
export function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    25
  );
  return Math.max(250, nextMidnight.getTime() - now.getTime());
}

type CelebrationAct = 'approach' | 'totality' | 'celebration' | 'dissolve';

interface NewYearEclipseCelebrationProps {
  isOpen: boolean;
  year: number;
  activePalette: ColorPalette;
  onComplete: () => void;
}

interface StarParticle {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  twinkleSpeed: number;
  phase: number;
  tint: string;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  prevX: number;
  prevY: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  drag: number;
  gravity: number;
  twinkle: boolean;
  hasTrail: boolean;
}

interface ShockRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

const ECLIPSE_GOLD_PALETTE = [
  '#fef9c3', // incandescent ivory gold
  '#fde047', // radiant solar gold
  '#facc15', // new-year moon gold
  '#fbbf24', // molten amber
  '#fb923c', // coronal orange
  '#ffffff', // diamond flare white
];

export const NewYearEclipseCelebration: React.FC<NewYearEclipseCelebrationProps> = ({
  isOpen,
  year,
  activePalette,
  onComplete,
}) => {
  const [lowEndMode] = useLowEndMode();
  const [act, setAct] = useState<CelebrationAct>('approach');
  const [isSkipping, setIsSkipping] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const fireworksColors = useMemo(
    () => [
      ...ECLIPSE_GOLD_PALETTE,
      activePalette.primary || '#f59e0b',
      activePalette.accent || '#fde047',
    ],
    [activePalette.primary, activePalette.accent]
  );

  const handleDismiss = useCallback(() => {
    if (completedRef.current || isSkipping) return;
    setIsSkipping(true);
    window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    }, 340);
  }, [isSkipping]);

  // Escape key dismissal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleDismiss]);

  // 15-second master timeline stage progression + hard 15s completion
  useEffect(() => {
    if (!isOpen) {
      completedRef.current = false;
      setAct('approach');
      setIsSkipping(false);
      return;
    }

    completedRef.current = false;
    setAct('approach');
    setIsSkipping(false);

    const tTotality = window.setTimeout(() => setAct('totality'), 2500);
    const tCelebration = window.setTimeout(() => setAct('celebration'), 4600);
    const tDissolve = window.setTimeout(() => setAct('dissolve'), 13_400);
    const tFinish = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    }, NEW_YEAR_CELEBRATION_DURATION_MS);

    return () => {
      window.clearTimeout(tTotality);
      window.clearTimeout(tCelebration);
      window.clearTimeout(tDissolve);
      window.clearTimeout(tFinish);
    };
  }, [isOpen]);

  // Full-viewport 60fps Canvas cosmic starfield + diamond corona burst + multi-wave fireworks
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = lowEndMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = lowEndMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const starCount = lowEndMode ? 44 : 115;
    const stars: StarParticle[] = Array.from({ length: starCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.65 + Math.random() * 1.65,
      baseAlpha: 0.25 + Math.random() * 0.6,
      twinkleSpeed: 1.2 + Math.random() * 2.4,
      phase: (i * 1.73) % (Math.PI * 2),
      tint: i % 5 === 0 ? '#fde047' : i % 7 === 0 ? '#fed7aa' : '#f8fafc',
    }));

    const sparks: SparkParticle[] = [];
    const shockRings: ShockRing[] = [];
    const maxSparks = lowEndMode ? 190 : 480;

    const getEclipseCenter = () => ({
      cx: width * 0.5,
      cy: height * (width < 640 ? 0.36 : 0.39),
    });

    const spawnBurst = (
      bx: number,
      by: number,
      count: number,
      speedMin: number,
      speedMax: number,
      ringBias = false,
      paletteOverride?: string[]
    ) => {
      const palette = paletteOverride || fireworksColors;
      const room = Math.max(0, maxSparks - sparks.length);
      const actual = Math.min(count, room);
      for (let i = 0; i < actual; i++) {
        const angle = ringBias
          ? (i / actual) * Math.PI * 2 + (Math.random() - 0.5) * 0.14
          : Math.random() * Math.PI * 2;
        const speed = speedMin + Math.random() * (speedMax - speedMin);
        const color = palette[i % palette.length];
        sparks.push({
          x: bx,
          y: by,
          prevX: bx,
          prevY: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 0,
          maxLife: 1.15 + Math.random() * 1.35,
          size: 1.3 + Math.random() * 2.1,
          color,
          drag: 0.968 - Math.random() * 0.012,
          gravity: ringBias ? 18 : 68 + Math.random() * 44,
          twinkle: Math.random() > 0.42,
          hasTrail: !lowEndMode || i % 2 === 0,
        });
      }
    };

    const spawnTotalityCoronaEmbers = () => {
      const { cx, cy } = getEclipseCenter();
      shockRings.push(
        {
          x: cx,
          y: cy,
          radius: 44,
          maxRadius: Math.max(width, height) * 0.56,
          life: 0,
          maxLife: 1.55,
          color: '#fde047',
          lineWidth: 2.2,
        },
        {
          x: cx,
          y: cy,
          radius: 42,
          maxRadius: Math.max(width, height) * 0.42,
          life: 0,
          maxLife: 1.15,
          color: '#ffffff',
          lineWidth: 1.6,
        }
      );
      spawnBurst(cx, cy, lowEndMode ? 48 : 96, 130, 410, true, [
        '#ffffff',
        '#fef9c3',
        '#fde047',
        '#facc15',
      ]);
    };

    // Scheduled celestial firework cues inside the 15s show
    const burstSchedule: Array<{
      atMs: number;
      fired: boolean;
      kind: 'totality' | 'salvo';
      nx: number;
      ny: number;
      scale: number;
    }> = [
      { atMs: 2580, fired: false, kind: 'totality', nx: 0.5, ny: 0.39, scale: 1.1 },
      { atMs: 3250, fired: false, kind: 'salvo', nx: 0.24, ny: 0.28, scale: 0.92 },
      { atMs: 3750, fired: false, kind: 'salvo', nx: 0.77, ny: 0.27, scale: 0.95 },
      { atMs: 4720, fired: false, kind: 'salvo', nx: 0.5, ny: 0.22, scale: 1.15 },
      { atMs: 5650, fired: false, kind: 'salvo', nx: 0.18, ny: 0.46, scale: 0.88 },
      { atMs: 6350, fired: false, kind: 'salvo', nx: 0.83, ny: 0.44, scale: 0.9 },
      { atMs: 7450, fired: false, kind: 'salvo', nx: 0.33, ny: 0.22, scale: 1.02 },
      { atMs: 8250, fired: false, kind: 'salvo', nx: 0.68, ny: 0.24, scale: 1.04 },
      { atMs: 9350, fired: false, kind: 'salvo', nx: 0.22, ny: 0.34, scale: 0.95 },
      { atMs: 10150, fired: false, kind: 'salvo', nx: 0.79, ny: 0.33, scale: 0.95 },
      { atMs: 11100, fired: false, kind: 'salvo', nx: 0.5, ny: 0.24, scale: 1.18 },
    ];

    const startTime = performance.now();
    let lastTime = startTime;

    const frame = (now: number) => {
      const elapsedMs = now - startTime;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Fire scheduled waves
      for (let i = 0; i < burstSchedule.length; i++) {
        const cue = burstSchedule[i];
        if (!cue.fired && elapsedMs >= cue.atMs) {
          cue.fired = true;
          if (cue.kind === 'totality') {
            spawnTotalityCoronaEmbers();
          } else {
            const bx = width * cue.nx;
            const by = height * cue.ny;
            const count = Math.round((lowEndMode ? 28 : 58) * cue.scale);
            spawnBurst(bx, by, count, 70, 265 * cue.scale, i % 3 === 1);
            shockRings.push({
              x: bx,
              y: by,
              radius: 8,
              maxRadius: 96 * cue.scale,
              life: 0,
              maxLife: 0.75,
              color: fireworksColors[i % fireworksColors.length],
              lineWidth: 1.2,
            });
          }
        }
      }

      // Gentle ambient golden stardust drift rising softly after totality lock
      if (elapsedMs >= 2600 && elapsedMs < 12600 && sparks.length < maxSparks) {
        const rate = lowEndMode ? 0.22 : 0.55;
        if (Math.random() < rate) {
          const { cx, cy } = getEclipseCenter();
          const theta = Math.random() * Math.PI * 2;
          const r = 46 + Math.random() * 24;
          const px = cx + Math.cos(theta) * r;
          const py = cy + Math.sin(theta) * r;
          sparks.push({
            x: px,
            y: py,
            prevX: px,
            prevY: py,
            vx: Math.cos(theta) * (18 + Math.random() * 44),
            vy: Math.sin(theta) * (18 + Math.random() * 44) - 18,
            life: 0,
            maxLife: 1.3 + Math.random() * 1.1,
            size: 1.1 + Math.random() * 1.5,
            color: fireworksColors[Math.floor(Math.random() * fireworksColors.length)],
            drag: 0.985,
            gravity: -10,
            twinkle: true,
            hasTrail: false,
          });
        }
      }

      ctx.clearRect(0, 0, width, height);

      // Fade master canvas gently at start and dissolve
      const globalOpacity =
        elapsedMs < 400
          ? elapsedMs / 400
          : elapsedMs > 13_400
          ? Math.max(0, 1 - (elapsedMs - 13_400) / 1600)
          : 1;

      if (globalOpacity > 0.005) {
        ctx.save();
        ctx.globalAlpha = globalOpacity;

        // 1. Twinkling celestial starfield
        const timeSec = elapsedMs / 1000;
        for (let i = 0; i < stars.length; i++) {
          const s = stars[i];
          const twinkle =
            0.55 + 0.45 * Math.sin(timeSec * s.twinkleSpeed + s.phase);
          ctx.globalAlpha = globalOpacity * s.baseAlpha * twinkle;
          ctx.fillStyle = s.tint;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // 2. Concentric coronal shockwave rings
        for (let i = shockRings.length - 1; i >= 0; i--) {
          const ring = shockRings[i];
          ring.life += dt;
          if (ring.life >= ring.maxLife) {
            shockRings.splice(i, 1);
            continue;
          }
          const t = ring.life / ring.maxLife;
          const eased = 1 - Math.pow(1 - t, 3);
          const currentR = ring.radius + (ring.maxRadius - ring.radius) * eased;
          ctx.globalAlpha = globalOpacity * (1 - t) * 0.52;
          ctx.strokeStyle = ring.color;
          ctx.lineWidth = ring.lineWidth * (1 - t * 0.6);
          ctx.beginPath();
          ctx.arc(ring.x, ring.y, currentR, 0, Math.PI * 2);
          ctx.stroke();
        }

        // 3. Firework & coronal spark embers
        const frameScale = dt * 60;
        for (let i = sparks.length - 1; i >= 0; i--) {
          const p = sparks[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            sparks.splice(i, 1);
            continue;
          }

          p.prevX = p.x;
          p.prevY = p.y;
          const dragPow = Math.pow(p.drag, frameScale);
          p.vx *= dragPow;
          p.vy = p.vy * dragPow + p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;

          const t = p.life / p.maxLife;
          const fade = t < 0.14 ? t / 0.14 : Math.pow(1 - (t - 0.14) / 0.86, 1.55);
          const flicker = p.twinkle
            ? 0.62 + 0.38 * Math.sin(timeSec * 18 + i * 2.1)
            : 1;
          const alpha = globalOpacity * fade * flicker;
          if (alpha <= 0.01) continue;

          if (p.hasTrail) {
            ctx.globalAlpha = alpha * 0.45;
            ctx.strokeStyle = p.color;
            ctx.lineWidth = p.size * 0.85;
            ctx.beginPath();
            ctx.moveTo(p.prevX, p.prevY);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
          }

          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - t * 0.35), 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }

      if (elapsedMs < NEW_YEAR_CELEBRATION_DURATION_MS + 100) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [isOpen, lowEndMode, fireworksColors]);

  if (typeof document === 'undefined') return null;

  const prevYear = year - 1;
  const isTotalityOrLater = act !== 'approach';
  const isCelebrating = act === 'celebration' || act === 'dissolve';

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="aether-new-year-eclipse-celebration"
          role="dialog"
          aria-modal="true"
          aria-label={`Happy New Year ${year} Eclipse Celebration`}
          initial={{ opacity: 0 }}
          animate={{
            opacity: isSkipping || act === 'dissolve' ? 0 : 1,
            scale: isSkipping || act === 'dissolve' ? 1.025 : 1,
            transition: {
              duration: isSkipping ? 0.34 : act === 'dissolve' ? 1.55 : 0.48,
              ease: [0.22, 1, 0.36, 1],
            },
          }}
          exit={{
            opacity: 0,
            transition: { duration: 0.38, ease: [0.22, 1, 0.36, 1] },
          }}
          style={{ willChange: 'opacity, transform' }}
          className="fixed inset-0 z-[9995] select-none overflow-hidden flex flex-col items-center justify-center bg-[#03050b] text-slate-50"
        >
          {/* Ambient Zenith Gold Nebula Wash */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse 74% 56% at 50% 38%, rgba(250, 204, 21, 0.16) 0%, rgba(245, 158, 11, 0.06) 40%, rgba(3, 5, 11, 0.98) 82%)',
            }}
          />

          {/* Subtle Astrolabe Horizon Coordinate Lines */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none opacity-[0.14]"
            style={{
              backgroundImage:
                'radial-gradient(rgba(253, 224, 71, 0.25) 1px, transparent 1px)',
              backgroundSize: '34px 34px',
              maskImage:
                'radial-gradient(circle at 50% 42%, black 22%, transparent 74%)',
            }}
          />

          {/* Full-Viewport 60fps Starfield + Corona Fireworks Canvas */}
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="absolute inset-0 w-full h-full pointer-events-none"
          />

          {/* Central Eclipse Syzygy -> Golden New Year Moon Crown */}
          <div className="relative z-10 flex flex-col items-center justify-center px-6 w-full max-w-3xl -mt-6 sm:-mt-8">
            <div className="relative w-56 h-56 sm:w-68 sm:h-68 flex items-center justify-center">
              {/* Expansive Coronal Bloom behind Disc */}
              <motion.div
                aria-hidden="true"
                animate={
                  act === 'approach'
                    ? { scale: 0.78, opacity: 0.28 }
                    : act === 'totality'
                    ? { scale: 1.48, opacity: 0.95 }
                    : { scale: [1.18, 1.32, 1.18], opacity: [0.68, 0.84, 0.68] }
                }
                transition={
                  isCelebrating
                    ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }
                    : { duration: 1.1, ease: [0.22, 1, 0.36, 1] }
                }
                className="absolute w-64 h-64 sm:w-80 sm:h-80 rounded-full pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle, rgba(254, 240, 138, 0.65) 0%, rgba(250, 204, 21, 0.28) 38%, rgba(245, 158, 11, 0.08) 60%, transparent 75%)',
                }}
              />

              {/* Outer Precision Astronomical Meridian Ring */}
              <motion.svg
                viewBox="0 0 260 260"
                aria-hidden="true"
                className="absolute inset-0 w-full h-full pointer-events-none"
                initial={{ opacity: 0, scale: 0.82, rotate: -45 }}
                animate={{
                  opacity: isCelebrating ? 0.72 : 0.92,
                  scale: act === 'totality' ? 1.07 : 1,
                  rotate: 360,
                }}
                transition={{
                  opacity: { duration: 0.8 },
                  scale: { duration: 0.9, ease: [0.22, 1, 0.36, 1] },
                  rotate: { duration: 42, repeat: Infinity, ease: 'linear' },
                }}
              >
                <circle
                  cx="130"
                  cy="130"
                  r="122"
                  fill="none"
                  stroke="#fde047"
                  strokeOpacity="0.22"
                  strokeWidth="1"
                  strokeDasharray="2 7"
                />
                <circle
                  cx="130"
                  cy="130"
                  r="106"
                  fill="none"
                  stroke="#facc15"
                  strokeOpacity="0.46"
                  strokeWidth="1.25"
                  strokeDasharray="56 128 18 128"
                  strokeLinecap="round"
                />
              </motion.svg>

              {/* Counter-Rotating Inner Syzygy Arc */}
              <motion.svg
                viewBox="0 0 260 260"
                aria-hidden="true"
                className="absolute inset-0 w-full h-full pointer-events-none"
                initial={{ opacity: 0, rotate: 30 }}
                animate={{ opacity: 0.85, rotate: -360 }}
                transition={{
                  opacity: { duration: 0.8 },
                  rotate: { duration: 28, repeat: Infinity, ease: 'linear' },
                }}
              >
                <circle
                  cx="130"
                  cy="130"
                  r="88"
                  fill="none"
                  stroke="#fef9c3"
                  strokeOpacity="0.34"
                  strokeWidth="1"
                  strokeDasharray="28 64"
                  strokeLinecap="round"
                />
              </motion.svg>

              {/* Totality Radial Shockwave Rim */}
              <AnimatePresence>
                {act === 'totality' && (
                  <motion.div
                    key="totality-shock-rim"
                    aria-hidden="true"
                    initial={{ scale: 0.82, opacity: 0.95 }}
                    animate={{ scale: 2.35, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 1.45, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute w-36 h-36 rounded-full pointer-events-none border-2 border-yellow-200"
                    style={{
                      boxShadow: '0 0 36px rgba(250, 204, 21, 0.85)',
                    }}
                  />
                )}
              </AnimatePresence>

              {/* Solar Disc + Advancing Lunar Umbra -> Illuminated Golden New Year Moon */}
              <motion.div
                animate={
                  act === 'totality'
                    ? {
                        scale: 1.09,
                        boxShadow:
                          '0 0 58px 12px rgba(250, 204, 21, 0.78), 0 0 120px 28px rgba(254, 240, 138, 0.42)',
                      }
                    : isCelebrating
                    ? {
                        scale: 1.04,
                        boxShadow:
                          '0 0 46px 8px rgba(250, 204, 21, 0.62), 0 0 100px 20px rgba(254, 240, 138, 0.3)',
                      }
                    : {
                        scale: 1,
                        boxShadow: '0 0 28px 4px rgba(250, 204, 21, 0.4)',
                      }
                }
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full flex items-center justify-center overflow-visible"
                style={{
                  background:
                    'radial-gradient(circle at 36% 32%, #ffffff 0%, #fef08a 42%, #facc15 84%, #eab308 100%)',
                }}
              >
                {/* Golden New Year Full Moon Surface Mare Craters (emerges cleanly out of eclipse totality) */}
                <motion.svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  animate={{ opacity: isCelebrating ? 0.92 : 0.08 }}
                  transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <circle cx="9.2" cy="9.6" r="1.8" fill="#ca8a04" fillOpacity="0.24" />
                  <circle cx="14.5" cy="13.6" r="2.2" fill="#ca8a04" fillOpacity="0.2" />
                  <circle cx="13.4" cy="8.4" r="1.15" fill="#ca8a04" fillOpacity="0.18" />
                </motion.svg>

                {/* Approaching Dark Lunar Umbra Disc (converges 0->2.5s, holds totality 2.5->4.6s, illuminates gold at 4.6s+) */}
                <motion.div
                  aria-hidden="true"
                  initial={{ x: -64, y: 20, opacity: 0.96, scale: 0.97 }}
                  animate={
                    act === 'approach'
                      ? { x: 0, y: 0, opacity: 0.98, scale: 0.985 }
                      : act === 'totality'
                      ? { x: 0, y: 0, opacity: 0.97, scale: 0.99 }
                      : { x: 0, y: 0, opacity: 0, scale: 1.03 }
                  }
                  transition={{
                    duration: act === 'approach' ? 2.45 : 1.15,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute inset-[2px] rounded-full pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(circle at 38% 36%, #141926 0%, #05070e 72%, #020307 100%)',
                    boxShadow: 'inset 0 0 14px rgba(250, 204, 21, 0.42)',
                  }}
                />

                {/* Blinding Diamond-Ring Totality Star Flare on Upper-Right Limb */}
                <motion.div
                  aria-hidden="true"
                  initial={{ opacity: 0, scale: 0.25, rotate: 0 }}
                  animate={
                    act === 'totality'
                      ? { opacity: [0, 1, 0.92], scale: [0.35, 1.55, 1.2], rotate: 45 }
                      : isCelebrating
                      ? { opacity: 0, scale: 1.9, rotate: 90 }
                      : { opacity: 0, scale: 0.25, rotate: 0 }
                  }
                  transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute -top-2.5 right-2.5 w-8 h-8 pointer-events-none flex items-center justify-center"
                >
                  <span
                    className="absolute w-7 h-7 rounded-full"
                    style={{
                      background:
                        'radial-gradient(circle, #ffffff 0%, #fef08a 42%, transparent 74%)',
                      boxShadow: '0 0 28px 10px rgba(255, 255, 255, 0.85)',
                    }}
                  />
                  <span className="absolute w-14 h-[1.5px] bg-gradient-to-r from-transparent via-white to-transparent opacity-90" />
                  <span className="absolute h-14 w-[1.5px] bg-gradient-to-b from-transparent via-white to-transparent opacity-90" />
                </motion.div>
              </motion.div>
            </div>

            {/* Dynamic Astronomical Telemetry -> Grand New Year Celebration Typography */}
            <div className="relative mt-6 sm:mt-7 text-center min-h-[156px] sm:min-h-[180px] flex flex-col items-center justify-start">
              <AnimatePresence mode="wait">
                {!isCelebrating ? (
                  <motion.div
                    key="pre-totality-readout"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10, transition: { duration: 0.35 } }}
                    className="flex flex-col items-center gap-2.5"
                  >
                    <p className="font-mono text-[11px] sm:text-xs uppercase tracking-[0.34em] text-yellow-300/90">
                      {!isTotalityOrLater
                        ? `${prevYear} · Final Orbital Transit`
                        : '00:00:00 · Midnight Totality'}
                    </p>
                    <h1 className="font-serif italic text-3xl sm:text-5xl text-white/95 tracking-tight">
                      {!isTotalityOrLater
                        ? 'Aligning the New Year Eclipse'
                        : 'Solar Corona Unlocked'}
                    </h1>
                  </motion.div>
                ) : (
                  <motion.div
                    key="new-year-grand-reveal"
                    initial={{ opacity: 0, y: 18, scale: 0.96 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      scale: 1,
                      transition: { duration: 0.85, ease: [0.22, 1, 0.36, 1] },
                    }}
                    className="flex flex-col items-center"
                  >
                    {/* Minimal Architectural Hairline Kicker */}
                    <div className="flex items-center gap-3 mb-2.5">
                      <span className="h-[1px] w-7 sm:w-12 bg-gradient-to-r from-transparent to-yellow-300/70" />
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] sm:text-xs uppercase tracking-[0.32em] text-yellow-200/95">
                        <Sparkles className="w-3.5 h-3.5 text-yellow-300" />
                        January 1 · Golden Eclipse
                      </span>
                      <span className="h-[1px] w-7 sm:w-12 bg-gradient-to-l from-transparent to-yellow-300/70" />
                    </div>

                    <p className="font-serif italic text-3xl sm:text-5xl text-amber-50/95 tracking-tight leading-none">
                      Happy New Year
                    </p>

                    <motion.h1
                      initial={{ opacity: 0, letterSpacing: '0.18em', y: 8 }}
                      animate={{
                        opacity: 1,
                        letterSpacing: '0.06em',
                        y: 0,
                        transition: {
                          delay: 0.14,
                          duration: 0.9,
                          ease: [0.22, 1, 0.36, 1],
                        },
                      }}
                      className="mt-1 sm:mt-2 text-6xl sm:text-8xl font-extrabold leading-none tabular-nums bg-clip-text text-transparent"
                      style={{
                        backgroundImage:
                          'linear-gradient(135deg, #ffffff 0%, #fef08a 38%, #facc15 68%, #f59e0b 100%)',
                        filter: lowEndMode
                          ? undefined
                          : 'drop-shadow(0 8px 28px rgba(250, 204, 21, 0.35))',
                      }}
                    >
                      {year}
                    </motion.h1>

                    <motion.p
                      initial={{ opacity: 0, y: 6 }}
                      animate={{
                        opacity: 0.84,
                        y: 0,
                        transition: { delay: 0.35, duration: 0.7 },
                      }}
                      className="mt-3 text-xs sm:text-sm font-medium text-slate-300 tracking-wide max-w-md"
                    >
                      A new orbit around the sun begins inside Aether.
                    </motion.p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Subtle Dismiss Control */}
          <button
            type="button"
            onClick={handleDismiss}
            className="fixed bottom-6 right-6 z-20 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-yellow-300/25 bg-white/[0.05] hover:bg-white/[0.11] text-[11px] font-mono uppercase tracking-wider text-yellow-100/80 hover:text-white transition cursor-pointer"
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5 opacity-80" />
          </button>

          {/* 15-Second Smooth GPU Progress Hairline */}
          <div
            aria-hidden="true"
            className="fixed bottom-0 inset-x-0 h-[2px] bg-white/5 overflow-hidden pointer-events-none"
          >
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{
                duration: NEW_YEAR_CELEBRATION_DURATION_MS / 1000,
                ease: 'linear',
              }}
              style={{
                transformOrigin: 'left center',
                background:
                  'linear-gradient(90deg, rgba(250, 204, 21, 0.5), #fef08a, #f59e0b)',
              }}
              className="w-full h-full"
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
