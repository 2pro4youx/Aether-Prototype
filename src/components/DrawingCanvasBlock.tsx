import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  PenTool,
  Pencil,
  Highlighter,
  Eraser,
  Lasso,
  Type,
  Shapes,
  Hand,
  Sparkles,
  Undo2,
  Redo2,
  Trash2,
  Download,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Grid3X3,
  Minus,
  ArrowUpRight,
  Square,
  Circle,
  Triangle,
  Check,
  X,
  GripHorizontal,
} from 'lucide-react';
import {
  DrawingData,
  DrawingPenType,
  DrawingPaperTemplate,
  DrawingSurfaceTheme,
  DrawingShapeKind,
  DrawingPoint,
  DrawingStroke,
  DrawingShape,
  DrawingTextItem,
} from '../types';

export function createDefaultDrawingData(): DrawingData {
  return {
    title: 'Handwritten Sketch',
    height: 440,
    template: 'dots',
    surface: 'auto',
    strokes: [],
    shapes: [],
    texts: [],
  };
}

type ActiveTool =
  | 'fountain'
  | 'ballpoint'
  | 'pencil'
  | 'highlighter'
  | 'eraser'
  | 'lasso'
  | 'shape'
  | 'text'
  | 'laser'
  | 'pan';

type EraserMode = 'stroke' | 'area';

interface DrawingSnapshot {
  strokes: DrawingStroke[];
  shapes: DrawingShape[];
  texts: DrawingTextItem[];
}

interface LaserPoint {
  x: number;
  y: number;
  t: number;
}

interface DrawingCanvasBlockProps {
  blockId: string;
  data?: DrawingData;
  darkMode: boolean;
  accentColor: string;
  onChange: (next: DrawingData) => void;
}

const QUICK_PEN_COLORS = [
  '#e2e8f0',
  '#0f172a',
  '#38bdf8',
  '#fb7185',
  '#34d399',
  '#fbbf24',
  '#a78bfa',
  '#fb923c',
  '#22d3ee',
  '#f472b6',
  '#84cc16',
  '#94a3b8',
];

const QUICK_HIGHLIGHT_COLORS = [
  '#fde047',
  '#4ade80',
  '#38bdf8',
  '#f472b6',
  '#fb923c',
  '#c084fc',
  '#fb7185',
  '#a3e635',
  '#2dd4bf',
  '#818cf8',
  '#fbbf24',
  '#e879f9',
];

const SIZE_PRESETS_PEN = [2, 4, 8];
const SIZE_PRESETS_HL = [12, 20, 30];

const PAPER_TEMPLATES: Array<{ id: DrawingPaperTemplate; label: string }> = [
  { id: 'blank', label: 'Blank' },
  { id: 'dots', label: 'Dot Grid' },
  { id: 'grid', label: 'Square Grid' },
  { id: 'ruled', label: 'Ruled Lines' },
  { id: 'cornell', label: 'Cornell Notes' },
];

const SURFACE_THEMES: Array<{ id: DrawingSurfaceTheme; label: string; swatch: string }> = [
  { id: 'auto', label: 'Auto', swatch: 'linear-gradient(135deg,#0f172a 50%,#f8fafc 50%)' },
  { id: 'dark', label: 'Obsidian', swatch: '#0b1120' },
  { id: 'light', label: 'Paper White', swatch: '#ffffff' },
  { id: 'cream', label: 'Warm Cream', swatch: '#fbf6e9' },
];

const SHAPE_OPTIONS: Array<{ id: DrawingShapeKind; label: string }> = [
  { id: 'line', label: 'Line' },
  { id: 'arrow', label: 'Arrow' },
  { id: 'rect', label: 'Rectangle' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'triangle', label: 'Triangle' },
];

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function pointInPolygon(x: number, y: number, poly: DrawingPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegmentSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) ** 2 + (py - y1) ** 2;
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return (px - projX) ** 2 + (py - projY) ** 2;
}

function resolveSurfacePalette(surface: DrawingSurfaceTheme, darkMode: boolean) {
  const isDarkSurface = surface === 'dark' || (surface === 'auto' && darkMode);
  if (surface === 'cream') {
    return {
      isDark: false,
      bg: '#fbf6e9',
      grid: 'rgba(120, 96, 64, 0.16)',
      dot: 'rgba(120, 96, 64, 0.28)',
      margin: 'rgba(217, 119, 6, 0.35)',
      defaultInk: '#1e293b',
    };
  }
  if (!isDarkSurface) {
    return {
      isDark: false,
      bg: '#ffffff',
      grid: 'rgba(148, 163, 184, 0.24)',
      dot: 'rgba(100, 116, 139, 0.34)',
      margin: 'rgba(244, 63, 94, 0.32)',
      defaultInk: '#0f172a',
    };
  }
  return {
    isDark: true,
    bg: '#0b1120',
    grid: 'rgba(148, 163, 184, 0.12)',
    dot: 'rgba(148, 163, 184, 0.28)',
    margin: 'rgba(251, 113, 133, 0.28)',
    defaultInk: '#f1f5f9',
  };
}

interface StrokeBBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const strokeBBoxCache = new WeakMap<DrawingStroke, StrokeBBox>();

function getStrokeBBox(stroke: DrawingStroke): StrokeBBox {
  const cached = strokeBBoxCache.get(stroke);
  if (cached) return cached;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of stroke.points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  const pad = Math.max(8, stroke.size * 0.75);
  const box = {
    minX: minX - pad,
    minY: minY - pad,
    maxX: maxX + pad,
    maxY: maxY + pad,
  };
  strokeBBoxCache.set(stroke, box);
  return box;
}

const paperTileCache = new Map<string, HTMLCanvasElement>();

function getPaperTileCanvas(key: string, drawFn: (tctx: CanvasRenderingContext2D) => void, size: number): HTMLCanvasElement {
  const existing = paperTileCache.get(key);
  if (existing) return existing;
  if (paperTileCache.size > 24) {
    const firstKey = paperTileCache.keys().next().value;
    if (firstKey) paperTileCache.delete(firstKey);
  }
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;
  const tctx = tile.getContext('2d');
  if (tctx) drawFn(tctx);
  paperTileCache.set(key, tile);
  return tile;
}

function drawPaperTemplate(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  template: DrawingPaperTemplate,
  palette: ReturnType<typeof resolveSurfacePalette>,
  pan: { x: number; y: number },
  zoom: number
) {
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, height);
  if (template === 'blank') return;

  const spacing = 28 * zoom;
  if (spacing < 6) return;

  const offsetX = ((pan.x % spacing) + spacing) % spacing;
  const offsetY = ((pan.y % spacing) + spacing) % spacing;

  ctx.save();
  if (template === 'dots') {
    const tileSize = 56;
    const tile = getPaperTileCanvas(
      `dots|${palette.dot}`,
      (tctx) => {
        tctx.fillStyle = palette.dot;
        tctx.beginPath();
        tctx.arc(28, 28, 2.6, 0, Math.PI * 2);
        tctx.fill();
      },
      tileSize
    );
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern && typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
      const scale = spacing / tileSize;
      pattern.setTransform(
        new DOMMatrix().translate(offsetX - spacing / 2, offsetY - spacing / 2).scale(scale)
      );
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (template === 'grid') {
    const tileSize = 28;
    const tile = getPaperTileCanvas(
      `grid|${palette.grid}`,
      (tctx) => {
        tctx.strokeStyle = palette.grid;
        tctx.lineWidth = 1;
        tctx.beginPath();
        tctx.moveTo(0.5, 0);
        tctx.lineTo(0.5, tileSize);
        tctx.moveTo(0, 0.5);
        tctx.lineTo(tileSize, 0.5);
        tctx.stroke();
      },
      tileSize
    );
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern && typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
      pattern.setTransform(new DOMMatrix().translate(offsetX, offsetY).scale(zoom));
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (template === 'ruled') {
    const lineStep = 32 * zoom;
    const y0 = ((pan.y % lineStep) + lineStep) % lineStep;
    const tileSize = 32;
    const tile = getPaperTileCanvas(
      `ruled|${palette.grid}`,
      (tctx) => {
        tctx.strokeStyle = palette.grid;
        tctx.lineWidth = 1;
        tctx.beginPath();
        tctx.moveTo(0, 0.5);
        tctx.lineTo(tileSize, 0.5);
        tctx.stroke();
      },
      tileSize
    );
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern && typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
      pattern.setTransform(new DOMMatrix().translate(0, y0).scale(1, zoom));
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, width, height);
    }
    const marginX = 68 * zoom + pan.x;
    if (marginX > 0 && marginX < width) {
      ctx.strokeStyle = palette.margin;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(marginX, 0);
      ctx.lineTo(marginX, height);
      ctx.stroke();
    }
  } else if (template === 'cornell') {
    const lineStep = 30 * zoom;
    const y0 = ((pan.y % lineStep) + lineStep) % lineStep;
    const headerY = 64 * zoom + pan.y;
    const cueX = 180 * zoom + pan.x;
    const tileSize = 30;
    const tile = getPaperTileCanvas(
      `cornell|${palette.grid}`,
      (tctx) => {
        tctx.strokeStyle = palette.grid;
        tctx.lineWidth = 1;
        tctx.beginPath();
        tctx.moveTo(0, 0.5);
        tctx.lineTo(tileSize, 0.5);
        tctx.stroke();
      },
      tileSize
    );
    const pattern = ctx.createPattern(tile, 'repeat');
    if (pattern && typeof DOMMatrix !== 'undefined' && typeof pattern.setTransform === 'function') {
      const startY = Math.max(0, headerY);
      if (startY < height) {
        pattern.setTransform(new DOMMatrix().translate(0, y0).scale(1, zoom));
        ctx.fillStyle = pattern;
        ctx.fillRect(0, startY, width, height - startY);
      }
    }
    ctx.strokeStyle = palette.margin;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (headerY > 0 && headerY < height) {
      ctx.moveTo(0, headerY);
      ctx.lineTo(width, headerY);
    }
    if (cueX > 0 && cueX < width) {
      ctx.moveTo(cueX, Math.max(0, headerY));
      ctx.lineTo(cueX, height);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function renderStroke(
  ctx: CanvasRenderingContext2D,
  stroke: DrawingStroke,
  isDarkSurface: boolean,
  selected: boolean
) {
  const pts = stroke.points;
  if (!pts || pts.length === 0) return;

  ctx.save();
  ctx.lineCap = stroke.pen === 'highlighter' ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;

  const baseAlpha =
    stroke.opacity !== undefined
      ? stroke.opacity
      : stroke.pen === 'highlighter'
      ? isDarkSurface
        ? 0.36
        : 0.42
      : stroke.pen === 'pencil'
      ? 0.72
      : 1;
  ctx.globalAlpha = baseAlpha;

  if (stroke.pen === 'highlighter') {
    ctx.globalCompositeOperation = isDarkSurface ? 'screen' : 'multiply';
  }

  if (pts.length === 1) {
    const p = pts[0].p ?? 0.65;
    const singleRadius = Math.max(0.75, (stroke.size * (0.55 + p * 0.65)) / 2);
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, singleRadius, 0, Math.PI * 2);
    ctx.fill();
  } else if (stroke.pen === 'fountain' || stroke.pen === 'ballpoint' || stroke.pen === 'pencil') {
    const hasPressureVariation = pts.some(
      (pt) => typeof pt.p === 'number' && Math.abs(pt.p - 0.65) > 0.03
    );

    if (stroke.pen === 'fountain' || hasPressureVariation) {
      let batchLw = -1;
      let batchAlpha = -1;
      let pathOpen = false;
      for (let i = 1; i < pts.length; i++) {
        const p0 = pts[i - 1];
        const p1 = pts[i];
        const prevMidX = i === 1 ? p0.x : (pts[i - 2].x + p0.x) / 2;
        const prevMidY = i === 1 ? p0.y : (pts[i - 2].y + p0.y) / 2;
        const midX = (p0.x + p1.x) / 2;
        const midY = (p0.y + p1.y) / 2;
        const pressure = Math.max(0.05, Math.min(1.5, ((p0.p ?? 0.65) + (p1.p ?? 0.65)) / 2));

        let rawLw: number;
        let rawAlpha = baseAlpha;
        if (stroke.pen === 'fountain') {
          rawLw = Math.max(0.7, stroke.size * (0.34 + pressure * 1.12));
        } else if (stroke.pen === 'pencil') {
          rawLw = Math.max(0.75, stroke.size * (0.52 + pressure * 0.78));
          rawAlpha = Math.max(0.18, Math.min(1, baseAlpha * (0.48 + pressure * 0.68)));
        } else {
          // Ballpoint with subtle realistic stylus nib flex
          rawLw = Math.max(0.8, stroke.size * (0.68 + pressure * 0.56));
        }

        const qLw = Math.round(rawLw * 4) / 4;
        const qAlpha = Math.round(rawAlpha * 40) / 40;
        if (!pathOpen || qLw !== batchLw || qAlpha !== batchAlpha) {
          if (pathOpen) ctx.stroke();
          batchLw = qLw;
          batchAlpha = qAlpha;
          ctx.lineWidth = qLw;
          ctx.globalAlpha = qAlpha;
          ctx.beginPath();
          ctx.moveTo(prevMidX, prevMidY);
          pathOpen = true;
        }
        ctx.quadraticCurveTo(p0.x, p0.y, midX, midY);
      }
      if (pathOpen) ctx.stroke();
    } else {
      // Smooth constant-width quadratic-bezier midpoint interpolation
      ctx.lineWidth = stroke.size;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    }
  } else {
    // Highlighter: smooth quadratic-bezier midpoint interpolation
    ctx.lineWidth = stroke.size;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }

  if (selected) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    const pad = Math.max(6, stroke.size * 0.6);
    ctx.strokeRect(minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2);
  }
  ctx.restore();
}

function renderShape(
  ctx: CanvasRenderingContext2D,
  shape: DrawingShape,
  selected: boolean
) {
  ctx.save();
  ctx.strokeStyle = shape.color;
  ctx.lineWidth = shape.size;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = shape.opacity ?? 1;

  const { x1, y1, x2, y2 } = shape;
  ctx.beginPath();
  if (shape.kind === 'line' || shape.kind === 'arrow') {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (shape.kind === 'arrow') {
      const angle = Math.atan2(y2 - y1, x2 - x1);
      const headLen = Math.max(11, shape.size * 4.2);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.stroke();
    }
  } else if (shape.kind === 'rect') {
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    if (shape.fill) {
      ctx.fillStyle = shape.fill;
      ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.strokeRect(rx, ry, rw, rh);
  } else if (shape.kind === 'ellipse') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.abs(x2 - x1) / 2;
    const ry = Math.abs(y2 - y1) / 2;
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, Math.PI * 2);
    if (shape.fill) {
      ctx.fillStyle = shape.fill;
      ctx.fill();
    }
    ctx.stroke();
  } else if (shape.kind === 'triangle') {
    const topX = (x1 + x2) / 2;
    const topY = Math.min(y1, y2);
    const botY = Math.max(y1, y2);
    ctx.moveTo(topX, topY);
    ctx.lineTo(Math.max(x1, x2), botY);
    ctx.lineTo(Math.min(x1, x2), botY);
    ctx.closePath();
    if (shape.fill) {
      ctx.fillStyle = shape.fill;
      ctx.fill();
    }
    ctx.stroke();
  }

  if (selected) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    const minX = Math.min(x1, x2) - 8;
    const minY = Math.min(y1, y2) - 8;
    const w = Math.abs(x2 - x1) + 16;
    const h = Math.abs(y2 - y1) + 16;
    ctx.strokeRect(minX, minY, w, h);
  }
  ctx.restore();
}

function renderTextItem(
  ctx: CanvasRenderingContext2D,
  item: DrawingTextItem,
  selected: boolean
) {
  if (!item.text) return;
  ctx.save();
  ctx.font = `600 ${item.fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = item.color;
  ctx.textBaseline = 'top';
  const lines = item.text.split('\n');
  const lineH = item.fontSize * 1.32;
  let maxW = 24;
  lines.forEach((line, idx) => {
    ctx.fillText(line, item.x, item.y + idx * lineH);
    const w = ctx.measureText(line).width;
    if (w > maxW) maxW = w;
  });
  if (selected) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(item.x - 6, item.y - 4, maxW + 12, lines.length * lineH + 8);
  }
  ctx.restore();
}

export const DrawingCanvasBlock: React.FC<DrawingCanvasBlockProps> = React.memo(({
  blockId,
  data,
  darkMode,
  accentColor,
  onChange,
}) => {
  const safeData = useMemo<DrawingData>(
    () => ({
      title: data?.title ?? 'Handwritten Sketch',
      height: data?.height ?? 440,
      template: data?.template ?? 'dots',
      surface: data?.surface ?? 'auto',
      strokes: Array.isArray(data?.strokes) ? data.strokes : [],
      shapes: Array.isArray(data?.shapes) ? data.shapes : [],
      texts: Array.isArray(data?.texts) ? data.texts : [],
    }),
    [data]
  );

  const surfacePalette = useMemo(
    () => resolveSurfacePalette(safeData.surface || 'auto', darkMode),
    [safeData.surface, darkMode]
  );

  // Studio UI states
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tool, setTool] = useState<ActiveTool>('fountain');
  const [eraserMode, setEraserMode] = useState<EraserMode>('stroke');
  const [shapeKind, setShapeKind] = useState<DrawingShapeKind>('arrow');
  const [penColor, setPenColor] = useState<string>(surfacePalette.defaultInk);
  const [hlColor, setHlColor] = useState<string>('#fde047');
  const [penSize, setPenSize] = useState<number>(3);
  const [hlSize, setHlSize] = useState<number>(18);
  const [strokeOpacity, setStrokeOpacity] = useState<number>(1);
  const [pressureEnabled, setPressureEnabled] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem('aether_drawing_pressure_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.enabled === 'boolean') return parsed.enabled;
      }
    } catch {
      // ignore
    }
    return true;
  });
  const [pressureSensitivity, setPressureSensitivity] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('aether_drawing_pressure_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.sensitivity === 'number') {
          return Math.max(0.2, Math.min(2.0, parsed.sensitivity));
        }
      }
    } catch {
      // ignore
    }
    return 1.0;
  });
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [openPopover, setOpenPopover] = useState<'style' | 'shape' | 'paper' | 'eraser' | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(
        'aether_drawing_pressure_v1',
        JSON.stringify({ enabled: pressureEnabled, sensitivity: pressureSensitivity })
      );
    } catch {
      // ignore
    }
  }, [pressureEnabled, pressureSensitivity]);

  // Selection state (lasso)
  const [selectedIds, setSelectedIds] = useState<{
    strokes: string[];
    shapes: string[];
    texts: string[];
  }>({ strokes: [], shapes: [], texts: [] });

  // Active text editing overlay on canvas
  const [draftText, setDraftText] = useState<{
    worldX: number;
    worldY: number;
    value: string;
    editingId?: string;
  } | null>(null);

  // Undo / Redo stacks
  const [undoStack, setUndoStack] = useState<DrawingSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<DrawingSnapshot[]>([]);

  // Mutable live refs for 60fps pointer drawing
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const stageSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCacheRef = useRef<{
    key: string;
    strokes: DrawingStroke[];
    shapes: DrawingShape[];
    texts: DrawingTextItem[];
    originPanX: number;
    originPanY: number;
    padX: number;
    padY: number;
    rectW: number;
    rectH: number;
    inkDpr: number;
  } | null>(null);
  const redrawRafRef = useRef<number | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origPanX: number; origPanY: number } | null>(null);
  const isRightPanActiveRef = useRef(false);
  const setRightPanActive = useCallback((active: boolean) => {
    isRightPanActiveRef.current = active;
    if (canvasRef.current) {
      canvasRef.current.style.cursor = active ? 'grabbing' : '';
    }
  }, []);
  const panRef = useRef(pan);
  if (!panDragRef.current) {
    panRef.current = pan;
  }
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const heightRef = useRef<number | null>(null);
  const activeStrokeRef = useRef<DrawingStroke | null>(null);
  const activeShapeRef = useRef<DrawingShape | null>(null);
  const lassoPolyRef = useRef<DrawingPoint[] | null>(null);
  const lassoDragStartRef = useRef<{ x: number; y: number } | null>(null);
  const lassoDragDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const isErasingRef = useRef(false);
  const eraseChangedRef = useRef(false);
  const eraseSnapshotPushedRef = useRef(false);
  const laserPointsRef = useRef<LaserPoint[]>([]);
  const laserRafRef = useRef<number | null>(null);
  const lastPointTimeRef = useRef<number>(0);

  // Keep latest data in ref for pointer handlers
  const dataRef = useRef(safeData);
  if (!isErasingRef.current) {
    dataRef.current = safeData;
  }

  const activeColor = tool === 'highlighter' ? hlColor : penColor;
  const activeSize = tool === 'highlighter' ? hlSize : penSize;

  // Sync default ink color automatically when surface polarity flips and user hasn't picked a chromatic color
  useEffect(() => {
    setPenColor((prev) => {
      if (prev === '#f1f5f9' || prev === '#e2e8f0' || prev === '#0f172a' || prev === '#1e293b') {
        return surfacePalette.defaultInk;
      }
      return prev;
    });
  }, [surfacePalette.defaultInk]);

  const pushSnapshot = useCallback((src: DrawingData) => {
    setUndoStack((prev) => [
      ...prev.slice(-24),
      {
        strokes: src.strokes,
        shapes: src.shapes || [],
        texts: src.texts || [],
      },
    ]);
    setRedoStack([]);
  }, []);

  const commitData = useCallback(
    (patch: Partial<DrawingData>, recordUndo = true) => {
      const cur = dataRef.current;
      if (recordUndo) {
        pushSnapshot(cur);
      }
      onChange({ ...cur, ...patch });
    },
    [onChange, pushSnapshot]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      const cur = dataRef.current;
      setRedoStack((r) => [
        ...r.slice(-24),
        { strokes: cur.strokes, shapes: cur.shapes || [], texts: cur.texts || [] },
      ]);
      onChange({ ...cur, strokes: last.strokes, shapes: last.shapes, texts: last.texts });
      setSelectedIds({ strokes: [], shapes: [], texts: [] });
      return prev.slice(0, -1);
    });
  }, [onChange]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const cur = dataRef.current;
      setUndoStack((u) => [
        ...u.slice(-24),
        { strokes: cur.strokes, shapes: cur.shapes || [], texts: cur.texts || [] },
      ]);
      onChange({ ...cur, strokes: next.strokes, shapes: next.shapes, texts: next.texts });
      setSelectedIds({ strokes: [], shapes: [], texts: [] });
      return prev.slice(0, -1);
    });
  }, [onChange]);

  const deleteSelection = useCallback(() => {
    const hasAny =
      selectedIds.strokes.length > 0 ||
      selectedIds.shapes.length > 0 ||
      selectedIds.texts.length > 0;
    if (!hasAny) return;
    const cur = dataRef.current;
    const sSet = new Set(selectedIds.strokes);
    const shSet = new Set(selectedIds.shapes);
    const tSet = new Set(selectedIds.texts);
    commitData({
      strokes: cur.strokes.filter((s) => !sSet.has(s.id)),
      shapes: (cur.shapes || []).filter((s) => !shSet.has(s.id)),
      texts: (cur.texts || []).filter((t) => !tSet.has(t.id)),
    });
    setSelectedIds({ strokes: [], shapes: [], texts: [] });
  }, [selectedIds, commitData]);

  // Keyboard shortcuts inside fullscreen or when canvas is active
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        if (draftText) {
          setDraftText(null);
          return;
        }
        if (openPopover) {
          setOpenPopover(null);
          return;
        }
        if (isFullscreen) {
          e.preventDefault();
          e.stopPropagation();
          setIsFullscreen(false);
        }
        return;
      }

      if (isTyping) return;

      if (e.code === 'Space' && isFullscreen) {
        e.preventDefault();
        setSpacePressed(true);
      }

      if ((e.ctrlKey || e.metaKey) && isFullscreen) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        }
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && (selectedIds.strokes.length || selectedIds.shapes.length || selectedIds.texts.length)) {
        e.preventDefault();
        deleteSelection();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isFullscreen, draftText, openPopover, handleUndo, handleRedo, deleteSelection, selectedIds]);

  // Lock body scroll in fullscreen
  useEffect(() => {
    if (!isFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isFullscreen]);

  // Release canvas GPU backing store immediately on unmount
  useEffect(() => {
    return () => {
      if (redrawRafRef.current !== null) {
        cancelAnimationFrame(redrawRafRef.current);
        redrawRafRef.current = null;
      }
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      const sCanvas = staticCanvasRef.current;
      if (sCanvas) {
        sCanvas.width = 0;
        sCanvas.height = 0;
      }
      staticCacheRef.current = null;
    };
  }, []);

  // Main render function (blits overscanned offscreen ink buffer in 1 GPU draw call during live pan/strokes/shapes)
  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let rectW = stageSizeRef.current.width;
    let rectH = stageSizeRef.current.height;
    if (rectW < 2 || rectH < 2) {
      const rect = stage.getBoundingClientRect();
      rectW = rect.width;
      rectH = rect.height;
      if (rectW < 2 || rectH < 2) return;
      stageSizeRef.current = { width: rectW, height: rectH };
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const targetW = Math.round(rectW * dpr);
    const targetH = Math.round(rectH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const curPan = panRef.current;
    const curZoom = zoomRef.current;
    const curData = dataRef.current;
    const strokes = curData.strokes;
    const shapes = curData.shapes || [];
    const texts = curData.texts || [];
    const selS = new Set(selectedIds.strokes);
    const selSh = new Set(selectedIds.shapes);
    const selT = new Set(selectedIds.texts);
    const dragDelta = lassoDragDeltaRef.current;
    const isMovingSelection = Boolean(lassoDragStartRef.current) && (dragDelta.dx !== 0 || dragDelta.dy !== 0);

    // Overscan transparent ink layer so right-click pan shifts pre-rendered strokes/shapes/texts via a single GPU blit
    const MAX_TEX_DIM = 4096;
    const MIN_OVERSCAN = 240;
    const inkDpr = Math.min(
      dpr,
      MAX_TEX_DIM / (rectW + MIN_OVERSCAN * 2),
      MAX_TEX_DIM / (rectH + MIN_OVERSCAN * 2)
    );
    const padX = Math.max(MIN_OVERSCAN, Math.min(480, Math.floor((MAX_TEX_DIM / inkDpr - rectW) / 2)));
    const padY = Math.max(MIN_OVERSCAN, Math.min(420, Math.floor((MAX_TEX_DIM / inkDpr - rectH) / 2)));
    const inkW = Math.round((rectW + padX * 2) * inkDpr);
    const inkH = Math.round((rectH + padY * 2) * inkDpr);

    if (!staticCanvasRef.current) {
      staticCanvasRef.current = document.createElement('canvas');
    }
    const staticCanvas = staticCanvasRef.current;
    const cacheKey = `${rectW}|${rectH}|${inkW}|${inkH}|${inkDpr}|${curZoom}|${surfacePalette.isDark}|${isMovingSelection ? 1 : 0}|${selectedIds.strokes.join(',')}|${selectedIds.shapes.join(',')}|${selectedIds.texts.join(',')}`;

    const cache = staticCacheRef.current;
    const shiftX = cache ? curPan.x - cache.originPanX : Infinity;
    const shiftY = cache ? curPan.y - cache.originPanY : Infinity;
    const cacheValid =
      cache !== null &&
      cache.key === cacheKey &&
      cache.strokes === strokes &&
      cache.shapes === shapes &&
      cache.texts === texts &&
      staticCanvas.width === inkW &&
      staticCanvas.height === inkH &&
      Math.abs(shiftX) <= cache.padX - 2 &&
      Math.abs(shiftY) <= cache.padY - 2;

    if (!cacheValid) {
      if (staticCanvas.width !== inkW || staticCanvas.height !== inkH) {
        staticCanvas.width = inkW;
        staticCanvas.height = inkH;
      }
      const sctx = staticCanvas.getContext('2d');
      if (sctx) {
        const vMinX = (-curPan.x - padX) / curZoom - 64;
        const vMinY = (-curPan.y - padY) / curZoom - 64;
        const vMaxX = (rectW - curPan.x + padX) / curZoom + 64;
        const vMaxY = (rectH - curPan.y + padY) / curZoom + 64;

        sctx.save();
        sctx.setTransform(1, 0, 0, 1, 0, 0);
        sctx.clearRect(0, 0, inkW, inkH);
        sctx.setTransform(inkDpr, 0, 0, inkDpr, 0, 0);
        sctx.translate(curPan.x + padX, curPan.y + padY);
        sctx.scale(curZoom, curZoom);

        for (const s of strokes) {
          if (s.pen !== 'highlighter') continue;
          const isSel = selS.has(s.id);
          if (isMovingSelection && isSel) continue;
          const box = getStrokeBBox(s);
          if (box.maxX < vMinX || box.minX > vMaxX || box.maxY < vMinY || box.minY > vMaxY) continue;
          renderStroke(sctx, s, surfacePalette.isDark, isSel);
        }

        for (const s of strokes) {
          if (s.pen === 'highlighter') continue;
          const isSel = selS.has(s.id);
          if (isMovingSelection && isSel) continue;
          const box = getStrokeBBox(s);
          if (box.maxX < vMinX || box.minX > vMaxX || box.maxY < vMinY || box.minY > vMaxY) continue;
          renderStroke(sctx, s, surfacePalette.isDark, isSel);
        }

        for (const sh of shapes) {
          const isSel = selSh.has(sh.id);
          if (isMovingSelection && isSel) continue;
          const minX = Math.min(sh.x1, sh.x2) - sh.size - 12;
          const maxX = Math.max(sh.x1, sh.x2) + sh.size + 12;
          const minY = Math.min(sh.y1, sh.y2) - sh.size - 12;
          const maxY = Math.max(sh.y1, sh.y2) + sh.size + 12;
          if (maxX < vMinX || minX > vMaxX || maxY < vMinY || minY > vMaxY) continue;
          renderShape(sctx, sh, isSel);
        }

        for (const t of texts) {
          const isSel = selT.has(t.id);
          if (isMovingSelection && isSel) continue;
          const estW = Math.max(120, t.text.length * t.fontSize * 0.75);
          const estH = t.fontSize * 2.5;
          if (t.x + estW < vMinX || t.x > vMaxX || t.y + estH < vMinY || t.y > vMaxY) continue;
          renderTextItem(sctx, t, isSel);
        }

        sctx.restore();

        staticCacheRef.current = {
          key: cacheKey,
          strokes,
          shapes,
          texts,
          originPanX: curPan.x,
          originPanY: curPan.y,
          padX,
          padY,
          rectW,
          rectH,
          inkDpr,
        };
      }
    }

    const activeCache = staticCacheRef.current;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Fast cached-tile paper template background
    drawPaperTemplate(
      ctx,
      rectW,
      rectH,
      curData.template || 'dots',
      surfacePalette,
      curPan,
      curZoom
    );

    // 2. Single GPU viewport crop blit of pre-rendered ink layer
    if (activeCache) {
      const curShiftX = curPan.x - activeCache.originPanX;
      const curShiftY = curPan.y - activeCache.originPanY;
      const sx = (activeCache.padX - curShiftX) * activeCache.inkDpr;
      const sy = (activeCache.padY - curShiftY) * activeCache.inkDpr;
      const sw = rectW * activeCache.inkDpr;
      const sh = rectH * activeCache.inkDpr;
      ctx.drawImage(staticCanvas, sx, sy, sw, sh, 0, 0, rectW, rectH);
    }

    // 2. Dynamic overlay layer (active stroke/shape, dragged selection, lasso, laser)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(curPan.x, curPan.y);
    ctx.scale(curZoom, curZoom);

    if (isMovingSelection) {
      ctx.save();
      ctx.translate(dragDelta.dx, dragDelta.dy);
      for (const s of strokes) {
        if (s.pen === 'highlighter' && selS.has(s.id)) {
          renderStroke(ctx, s, surfacePalette.isDark, true);
        }
      }
      for (const s of strokes) {
        if (s.pen !== 'highlighter' && selS.has(s.id)) {
          renderStroke(ctx, s, surfacePalette.isDark, true);
        }
      }
      for (const sh of shapes) {
        if (selSh.has(sh.id)) {
          renderShape(ctx, sh, true);
        }
      }
      for (const t of texts) {
        if (selT.has(t.id)) {
          renderTextItem(ctx, t, true);
        }
      }
      ctx.restore();
    }

    if (activeStrokeRef.current) {
      renderStroke(ctx, activeStrokeRef.current, surfacePalette.isDark, false);
    }

    if (activeShapeRef.current) {
      renderShape(ctx, activeShapeRef.current, false);
    }

    // Lasso polygon
    if (lassoPolyRef.current && lassoPolyRef.current.length > 1) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
      ctx.lineWidth = 1.5 / curZoom;
      ctx.setLineDash([5 / curZoom, 4 / curZoom]);
      ctx.beginPath();
      ctx.moveTo(lassoPolyRef.current[0].x, lassoPolyRef.current[0].y);
      for (let i = 1; i < lassoPolyRef.current.length; i++) {
        ctx.lineTo(lassoPolyRef.current[i].x, lassoPolyRef.current[i].y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Laser pointer fading trail
    const now = performance.now();
    const aliveLaser = laserPointsRef.current.filter((p) => now - p.t < 900);
    laserPointsRef.current = aliveLaser;
    if (aliveLaser.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < aliveLaser.length; i++) {
        const p0 = aliveLaser[i - 1];
        const p1 = aliveLaser[i];
        const age = (now - p1.t) / 900;
        const alpha = Math.max(0, 1 - age);
        ctx.strokeStyle = `rgba(244, 63, 94, ${alpha})`;
        ctx.lineWidth = (5 * alpha + 1.2) / curZoom;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }, [surfacePalette, selectedIds]);

  const scheduleRedraw = useCallback(() => {
    if (redrawRafRef.current !== null) return;
    redrawRafRef.current = requestAnimationFrame(() => {
      redrawRafRef.current = null;
      redraw();
    });
  }, [redraw]);

  // Redraw when data, viewport, pan, zoom, or fullscreen changes
  useEffect(() => {
    const stage = stageRef.current;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      stageSizeRef.current = { width: rect.width, height: rect.height };
    }
    redraw();
  }, [safeData, pan, zoom, redraw, isFullscreen]);

  // Observe container resize & keep stageSizeRef synced without triggering getBoundingClientRect inside pan rAF
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) {
        stageSizeRef.current = {
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        };
      }
      scheduleRedraw();
    });
    ro.observe(stage);
    return () => ro.disconnect();
  }, [scheduleRedraw, isFullscreen]);

  // Laser animation loop
  const kickLaserLoop = useCallback(() => {
    if (laserRafRef.current !== null) return;
    const tick = () => {
      redraw();
      if (laserPointsRef.current.length > 0) {
        laserRafRef.current = requestAnimationFrame(tick);
      } else {
        laserRafRef.current = null;
      }
    };
    laserRafRef.current = requestAnimationFrame(tick);
  }, [redraw]);

  useEffect(() => {
    return () => {
      if (laserRafRef.current !== null) cancelAnimationFrame(laserRafRef.current);
    };
  }, []);

  const toWorldPoint = useCallback(
    (clientX: number, clientY: number, pressure = 0.6): DrawingPoint => {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0, p: pressure };
      const curPan = panRef.current;
      const curZoom = zoomRef.current;
      return {
        x: (clientX - rect.left - curPan.x) / curZoom,
        y: (clientY - rect.top - curPan.y) / curZoom,
        p: pressure,
      };
    },
    []
  );

  // Erase hit-test helper (stroke eraser vs area/precision eraser)
  const applyEraseAt = useCallback(
    (wx: number, wy: number) => {
      const radius = Math.max(10, penSize * 2.8) / zoom;
      const rSq = radius * radius;
      const cur = dataRef.current;
      let changed = false;

      let nextStrokes = cur.strokes;
      if (eraserMode === 'stroke') {
        const filtered = cur.strokes.filter((s) => {
          const pts = s.points;
          if (pts.length === 1) {
            return (pts[0].x - wx) ** 2 + (pts[0].y - wy) ** 2 > (radius + s.size / 2) ** 2;
          }
          for (let i = 1; i < pts.length; i++) {
            const dSq = distToSegmentSq(wx, wy, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
            if (dSq <= (radius + s.size * 0.5) ** 2) return false;
          }
          return true;
        });
        if (filtered.length !== cur.strokes.length) {
          nextStrokes = filtered;
          changed = true;
        }
      } else {
        // Area / precision eraser: splits strokes into surviving sub-segments
        const rebuilt: DrawingStroke[] = [];
        for (const s of cur.strokes) {
          let seg: DrawingPoint[] = [];
          let hit = false;
          for (const pt of s.points) {
            if ((pt.x - wx) ** 2 + (pt.y - wy) ** 2 <= (radius + s.size * 0.4) ** 2) {
              hit = true;
              if (seg.length > 1) {
                rebuilt.push({ ...s, id: uid('st'), points: seg });
              }
              seg = [];
            } else {
              seg.push(pt);
            }
          }
          if (hit) {
            changed = true;
            if (seg.length > 1) {
              rebuilt.push({ ...s, id: uid('st'), points: seg });
            }
          } else {
            rebuilt.push(s);
          }
        }
        if (changed) nextStrokes = rebuilt;
      }

      const nextShapes = (cur.shapes || []).filter((sh) => {
        const minX = Math.min(sh.x1, sh.x2) - radius;
        const maxX = Math.max(sh.x1, sh.x2) + radius;
        const minY = Math.min(sh.y1, sh.y2) - radius;
        const maxY = Math.max(sh.y1, sh.y2) + radius;
        if (wx < minX || wx > maxX || wy < minY || wy > maxY) return true;
        if (sh.kind === 'line' || sh.kind === 'arrow') {
          return distToSegmentSq(wx, wy, sh.x1, sh.y1, sh.x2, sh.y2) > rSq;
        }
        return false;
      });
      if (nextShapes.length !== (cur.shapes || []).length) changed = true;

      const nextTexts = (cur.texts || []).filter((t) => {
        const hit =
          wx >= t.x - radius &&
          wx <= t.x + Math.max(48, t.text.length * t.fontSize * 0.62) + radius &&
          wy >= t.y - radius &&
          wy <= t.y + t.fontSize * 1.6 + radius;
        return !hit;
      });
      if (nextTexts.length !== (cur.texts || []).length) changed = true;

      if (changed) {
        if (!eraseSnapshotPushedRef.current) {
          pushSnapshot(cur);
          eraseSnapshotPushedRef.current = true;
        }
        eraseChangedRef.current = true;
        const updated: DrawingData = {
          ...cur,
          strokes: nextStrokes,
          shapes: nextShapes,
          texts: nextTexts,
        };
        dataRef.current = updated;
        scheduleRedraw();
      }
    },
    [eraserMode, penSize, pushSnapshot, scheduleRedraw, zoom]
  );

  // Check if point hits currently selected bounding box (for dragging lassoed objects)
  const hitsSelectionBounds = useCallback(
    (wx: number, wy: number): boolean => {
      const selS = new Set(selectedIds.strokes);
      const selSh = new Set(selectedIds.shapes);
      const selT = new Set(selectedIds.texts);
      if (selS.size === 0 && selSh.size === 0 && selT.size === 0) return false;
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const s of dataRef.current.strokes) {
        if (!selS.has(s.id)) continue;
        for (const p of s.points) {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        }
      }
      for (const sh of dataRef.current.shapes || []) {
        if (!selSh.has(sh.id)) continue;
        minX = Math.min(minX, sh.x1, sh.x2);
        minY = Math.min(minY, sh.y1, sh.y2);
        maxX = Math.max(maxX, sh.x1, sh.x2);
        maxY = Math.max(maxY, sh.y1, sh.y2);
      }
      for (const t of dataRef.current.texts || []) {
        if (!selT.has(t.id)) continue;
        minX = Math.min(minX, t.x);
        minY = Math.min(minY, t.y);
        maxX = Math.max(maxX, t.x + Math.max(60, t.text.length * t.fontSize * 0.6));
        maxY = Math.max(maxY, t.y + t.fontSize * 1.5);
      }
      return wx >= minX - 16 && wx <= maxX + 16 && wy >= minY - 16 && wy <= maxY + 16;
    },
    [selectedIds]
  );

  const computeStylusPressure = useCallback(
    (
      rawPressure: number,
      pointerType: string,
      penKind: DrawingPenType,
      prevPressure?: number,
      distPx = 0,
      dtMs = 16
    ): number => {
      if (!pressureEnabled) return 0.65;
      // Real hardware stylus pressure (Apple Pencil, Wacom, Surface Pen, S-Pen)
      if (pointerType === 'pen') {
        const baseP = rawPressure > 0 ? Math.max(0.02, Math.min(1, rawPressure)) : 0.5;
        // Sensitivity maps 0.2..2.0 onto curve gain + dynamic range around neutral 0.5
        const gamma = 1 / Math.max(0.45, Math.min(2.1, pressureSensitivity));
        const curved = Math.pow(baseP, gamma);
        const target = Math.max(0.08, Math.min(1.45, curved * (0.72 + pressureSensitivity * 0.34)));
        return prevPressure !== undefined ? prevPressure * 0.35 + target * 0.65 : target;
      }
      // Mouse / trackpad velocity-assisted calligraphy for fountain pen
      if (penKind === 'fountain') {
        const speed = distPx / Math.max(4, dtMs);
        const range = 0.34 * pressureSensitivity;
        const velPressure = Math.max(0.22, Math.min(1.15, 0.96 - speed * range));
        return prevPressure !== undefined ? prevPressure * 0.55 + velPressure * 0.45 : velPressure;
      }
      return 0.65;
    },
    [pressureEnabled, pressureSensitivity]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setOpenPopover(null);
    setConfirmClear(false);

    // Right mouse button hold = instant canvas explore/pan mode
    if (e.button === 2) {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setRightPanActive(true);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
      };
      return;
    }

    // Stylus barrel / tail eraser automatically activates erasing
    const isStylusTailEraser = e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);
    const effectiveTool: ActiveTool =
      isStylusTailEraser
        ? 'eraser'
        : spacePressed || e.button === 1
        ? 'pan'
        : tool;

    // If text editor is open and user clicks outside, commit it first
    if (draftText) {
      commitDraftText();
      if (effectiveTool !== 'text') return;
    }

    e.currentTarget.setPointerCapture(e.pointerId);

    if (effectiveTool === 'pan') {
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
      };
      return;
    }

    const initialPenKind: DrawingPenType =
      effectiveTool === 'fountain' ||
      effectiveTool === 'ballpoint' ||
      effectiveTool === 'pencil' ||
      effectiveTool === 'highlighter'
        ? effectiveTool
        : 'fountain';
    const initialPressure = computeStylusPressure(
      e.pressure,
      e.pointerType,
      initialPenKind
    );
    const pt = toWorldPoint(e.clientX, e.clientY, initialPressure);

    if (effectiveTool === 'text') {
      // Check if clicking an existing text annotation to edit
      const existing = (dataRef.current.texts || []).find(
        (t) =>
          pt.x >= t.x - 6 &&
          pt.x <= t.x + Math.max(80, t.text.length * t.fontSize * 0.62) + 8 &&
          pt.y >= t.y - 6 &&
          pt.y <= t.y + t.fontSize * 1.8 + 6
      );
      if (existing) {
        setDraftText({
          worldX: existing.x,
          worldY: existing.y,
          value: existing.text,
          editingId: existing.id,
        });
      } else {
        setDraftText({ worldX: pt.x, worldY: pt.y, value: '' });
      }
      return;
    }

    if (effectiveTool === 'laser') {
      laserPointsRef.current.push({ x: pt.x, y: pt.y, t: performance.now() });
      kickLaserLoop();
      return;
    }

    if (effectiveTool === 'eraser') {
      isErasingRef.current = true;
      eraseChangedRef.current = false;
      eraseSnapshotPushedRef.current = false;
      applyEraseAt(pt.x, pt.y);
      return;
    }

    if (effectiveTool === 'lasso') {
      if (hitsSelectionBounds(pt.x, pt.y)) {
        lassoDragStartRef.current = { x: pt.x, y: pt.y };
        lassoDragDeltaRef.current = { dx: 0, dy: 0 };
      } else {
        setSelectedIds({ strokes: [], shapes: [], texts: [] });
        lassoPolyRef.current = [pt];
      }
      redraw();
      return;
    }

    if (effectiveTool === 'shape') {
      activeShapeRef.current = {
        id: uid('sh'),
        kind: shapeKind,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color: penColor,
        size: penSize,
        opacity: strokeOpacity,
      };
      redraw();
      return;
    }

    // Pen / Highlighter strokes
    const penKind = effectiveTool as DrawingPenType;
    lastPointTimeRef.current = performance.now();
    activeStrokeRef.current = {
      id: uid('st'),
      pen: penKind,
      color: activeColor,
      size: activeSize,
      opacity:
        penKind === 'highlighter'
          ? surfacePalette.isDark
            ? 0.36
            : 0.42
          : penKind === 'pencil'
          ? Math.min(0.78, strokeOpacity)
          : strokeOpacity,
      points: [pt],
    };
    redraw();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    // Allow hovering into canvas while already holding right mouse button to seamlessly pan/explore
    if (!panDragRef.current && (e.buttons & 2) !== 0 && !activeStrokeRef.current && !activeShapeRef.current) {
      setRightPanActive(true);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origPanX: panRef.current.x,
        origPanY: panRef.current.y,
      };
      return;
    }

    if (panDragRef.current) {
      if (isRightPanActiveRef.current && (e.buttons & 2) === 0) {
        panDragRef.current = null;
        setRightPanActive(false);
        setPan(panRef.current);
        return;
      }
      const dx = e.clientX - panDragRef.current.startX;
      const dy = e.clientY - panDragRef.current.startY;
      panRef.current = {
        x: panDragRef.current.origPanX + dx,
        y: panDragRef.current.origPanY + dy,
      };
      scheduleRedraw();
      return;
    }

    if (tool === 'laser' && e.buttons > 0) {
      const pt = toWorldPoint(e.clientX, e.clientY);
      laserPointsRef.current.push({ x: pt.x, y: pt.y, t: performance.now() });
      kickLaserLoop();
      return;
    }

    if (isErasingRef.current) {
      const pt = toWorldPoint(e.clientX, e.clientY);
      applyEraseAt(pt.x, pt.y);
      return;
    }

    if (lassoDragStartRef.current) {
      const pt = toWorldPoint(e.clientX, e.clientY);
      lassoDragDeltaRef.current = {
        dx: pt.x - lassoDragStartRef.current.x,
        dy: pt.y - lassoDragStartRef.current.y,
      };
      scheduleRedraw();
      return;
    }

    if (lassoPolyRef.current) {
      const pt = toWorldPoint(e.clientX, e.clientY);
      const last = lassoPolyRef.current[lassoPolyRef.current.length - 1];
      if ((pt.x - last.x) ** 2 + (pt.y - last.y) ** 2 >= 9) {
        lassoPolyRef.current.push(pt);
        scheduleRedraw();
      }
      return;
    }

    if (activeShapeRef.current) {
      const pt = toWorldPoint(e.clientX, e.clientY);
      let x2 = pt.x;
      let y2 = pt.y;
      if (e.shiftKey) {
        const dx = x2 - activeShapeRef.current.x1;
        const dy = y2 - activeShapeRef.current.y1;
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        x2 = activeShapeRef.current.x1 + Math.sign(dx || 1) * side;
        y2 = activeShapeRef.current.y1 + Math.sign(dy || 1) * side;
      }
      activeShapeRef.current = { ...activeShapeRef.current, x2, y2 };
      scheduleRedraw();
      return;
    }

    if (activeStrokeRef.current) {
      const nativeEv = e.nativeEvent as PointerEvent;
      const samples =
        typeof nativeEv.getCoalescedEvents === 'function'
          ? nativeEv.getCoalescedEvents()
          : [nativeEv];
      const eventsToProcess = samples.length > 0 ? samples : [nativeEv];
      const pts = activeStrokeRef.current.points;
      let appended = false;

      for (const sample of eventsToProcess) {
        const now = sample.timeStamp || performance.now();
        const last = pts[pts.length - 1];
        const rawPt = toWorldPoint(sample.clientX, sample.clientY, sample.pressure);
        const dist = Math.hypot(rawPt.x - last.x, rawPt.y - last.y);
        if (dist < (sample.pointerType === 'pen' ? 0.75 : 1.2)) continue;
        const dt = Math.max(2, now - lastPointTimeRef.current);
        const pressure = computeStylusPressure(
          sample.pressure,
          sample.pointerType,
          activeStrokeRef.current.pen,
          last.p,
          dist,
          dt
        );
        lastPointTimeRef.current = now;
        pts.push({ x: rawPt.x, y: rawPt.y, p: pressure });
        appended = true;
      }
      if (appended) {
        scheduleRedraw();
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }

    if (panDragRef.current) {
      panDragRef.current = null;
      setRightPanActive(false);
      setPan(panRef.current);
      return;
    }

    if (isErasingRef.current) {
      const hadErase = eraseChangedRef.current;
      isErasingRef.current = false;
      eraseChangedRef.current = false;
      eraseSnapshotPushedRef.current = false;
      if (hadErase) {
        onChange(dataRef.current);
      }
      return;
    }

    if (lassoDragStartRef.current) {
      const { dx, dy } = lassoDragDeltaRef.current;
      lassoDragStartRef.current = null;
      lassoDragDeltaRef.current = { dx: 0, dy: 0 };
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        const selS = new Set(selectedIds.strokes);
        const selSh = new Set(selectedIds.shapes);
        const selT = new Set(selectedIds.texts);
        const cur = dataRef.current;
        commitData({
          strokes: cur.strokes.map((s) =>
            selS.has(s.id)
              ? { ...s, points: s.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) }
              : s
          ),
          shapes: (cur.shapes || []).map((sh) =>
            selSh.has(sh.id)
              ? { ...sh, x1: sh.x1 + dx, y1: sh.y1 + dy, x2: sh.x2 + dx, y2: sh.y2 + dy }
              : sh
          ),
          texts: (cur.texts || []).map((t) =>
            selT.has(t.id) ? { ...t, x: t.x + dx, y: t.y + dy } : t
          ),
        });
      }
      redraw();
      return;
    }

    if (lassoPolyRef.current) {
      const poly = lassoPolyRef.current;
      lassoPolyRef.current = null;
      if (poly.length > 3) {
        const cur = dataRef.current;
        const strokesHit = cur.strokes
          .filter((s) => s.points.some((p) => pointInPolygon(p.x, p.y, poly)))
          .map((s) => s.id);
        const shapesHit = (cur.shapes || [])
          .filter((sh) =>
            pointInPolygon((sh.x1 + sh.x2) / 2, (sh.y1 + sh.y2) / 2, poly) ||
            pointInPolygon(sh.x1, sh.y1, poly) ||
            pointInPolygon(sh.x2, sh.y2, poly)
          )
          .map((sh) => sh.id);
        const textsHit = (cur.texts || [])
          .filter((t) => pointInPolygon(t.x + 12, t.y + 8, poly))
          .map((t) => t.id);
        setSelectedIds({ strokes: strokesHit, shapes: shapesHit, texts: textsHit });
      }
      redraw();
      return;
    }

    if (activeShapeRef.current) {
      const finished = activeShapeRef.current;
      activeShapeRef.current = null;
      if (Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) > 3) {
        const cur = dataRef.current;
        commitData({ shapes: [...(cur.shapes || []), finished] });
      }
      redraw();
      return;
    }

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      const cur = dataRef.current;
      commitData({ strokes: [...cur.strokes, finished] });
      redraw();
    }
  };

  const commitDraftText = useCallback(() => {
    if (!draftText) return;
    const trimmed = draftText.value.trim();
    const cur = dataRef.current;
    if (draftText.editingId) {
      if (!trimmed) {
        commitData({ texts: (cur.texts || []).filter((t) => t.id !== draftText.editingId) });
      } else {
        commitData({
          texts: (cur.texts || []).map((t) =>
            t.id === draftText.editingId ? { ...t, text: trimmed, color: penColor } : t
          ),
        });
      }
    } else if (trimmed) {
      const item: DrawingTextItem = {
        id: uid('tx'),
        x: draftText.worldX,
        y: draftText.worldY,
        text: trimmed,
        color: penColor,
        fontSize: Math.max(15, penSize * 4 + 8),
      };
      commitData({ texts: [...(cur.texts || []), item] });
    }
    setDraftText(null);
  }, [commitData, draftText, penColor, penSize]);

  const applyZoom = useCallback((nextZoom: number, focalClient?: { x: number; y: number }) => {
    const clamped = Math.max(0.5, Math.min(3, Math.round(nextZoom * 100) / 100));
    const prevZ = zoomRef.current;
    if (clamped === prevZ) return;
    const rect = stageRef.current?.getBoundingClientRect();
    const cx = focalClient && rect ? focalClient.x - rect.left : (stageSizeRef.current.width || rect?.width || 720) / 2;
    const cy = focalClient && rect ? focalClient.y - rect.top : (stageSizeRef.current.height || rect?.height || 440) / 2;
    const ratio = clamped / prevZ;
    const nextPan = {
      x: cx - (cx - panRef.current.x) * ratio,
      y: cy - (cy - panRef.current.y) * ratio,
    };
    panRef.current = nextPan;
    zoomRef.current = clamped;
    setPan(nextPan);
    setZoom(clamped);
  }, []);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey && !isFullscreen) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    applyZoom(zoomRef.current * factor, { x: e.clientX, y: e.clientY });
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    const safeTitle = (safeData.title || 'sketch').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();
    link.download = `${safeTitle}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const handleClearCanvas = () => {
    commitData({ strokes: [], shapes: [], texts: [] });
    setSelectedIds({ strokes: [], shapes: [], texts: [] });
    setConfirmClear(false);
  };

  // Embedded bottom vertical resize handle
  const startVerticalResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    e.preventDefault();
    const startY = e.clientY;
    const startH = safeData.height || 440;
    heightRef.current = startH;
    const onMove = (ev: PointerEvent) => {
      const nextH = Math.round(Math.max(260, Math.min(920, startH + (ev.clientY - startY))));
      heightRef.current = nextH;
      if (stageRef.current) {
        stageRef.current.style.height = `${nextH}px`;
      }
      scheduleRedraw();
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      const finalH = heightRef.current;
      heightRef.current = null;
      if (finalH !== null && finalH !== startH) {
        onChange({ ...dataRef.current, height: finalH });
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const hasSelection =
    selectedIds.strokes.length > 0 ||
    selectedIds.shapes.length > 0 ||
    selectedIds.texts.length > 0;

  const isPenOrHl =
    tool === 'fountain' || tool === 'ballpoint' || tool === 'pencil' || tool === 'highlighter';

  const cursorClass =
    spacePressed || tool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : tool === 'text'
      ? 'cursor-text'
      : tool === 'eraser'
      ? 'cursor-cell'
      : 'cursor-crosshair';

  const toolbarChrome = darkMode
    ? 'bg-slate-900/95 border-white/12 text-slate-200'
    : 'bg-white/95 border-slate-200/90 text-slate-800';

  const toolBtnCls = (active: boolean) =>
    `h-8 px-2 rounded-lg flex items-center justify-center gap-1.5 text-xs font-medium transition select-none shrink-0 ${
      active
        ? 'text-white shadow-sm'
        : darkMode
        ? 'text-slate-300 hover:bg-white/10 hover:text-white'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
    }`;

  const renderStudio = (fullscreen: boolean) => (
    <div
      className={
        fullscreen
          ? `w-full h-full flex flex-col rounded-2xl border overflow-hidden ${darkMode ? 'border-white/12 bg-slate-950 text-slate-100 shadow-2xl' : 'border-slate-200/90 bg-slate-100 text-slate-900 shadow-2xl'}`
          : `relative rounded-2xl border overflow-hidden transition-shadow ${
              darkMode
                ? 'border-white/12 bg-slate-950 shadow-lg shadow-black/30'
                : 'border-slate-200/90 bg-white shadow-sm'
            }`
      }
      style={fullscreen ? { contain: 'strict' } : { contain: 'layout style paint' }}
      data-drawing-block={blockId}
      data-lenis-prevent={fullscreen ? 'true' : undefined}
      data-lenis-prevent-touch={fullscreen ? 'true' : undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {/* Top Notewise Studio Header & Tool Dock */}
      <div
        className={`flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 border-b ${
          darkMode ? 'border-white/10 bg-slate-900' : 'border-slate-200 bg-slate-50'
        }`}
      >
        {/* Title & Undo/Redo */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 sm:flex-initial font-mono">
          <PenTool className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
          <input
            type="text"
            value={safeData.title || ''}
            onChange={(e) => onChange({ ...safeData, title: e.target.value })}
            placeholder="Handwritten Sketch"
            title="Click to edit sketch name"
            className="font-mono font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none focus:ring-1 focus:ring-slate-400 rounded px-1 -ml-1 transition hover:opacity-90 min-w-0 flex-1 max-w-[135px] sm:flex-none sm:w-44 truncate placeholder:opacity-50"
            style={{ color: accentColor }}
          />
          <div className={`h-4 w-px shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-30 transition"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-30 transition"
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Center Notewise Tool Strip */}
        <div
          data-lenis-prevent-horizontal
          className={`order-3 lg:order-none w-full lg:w-auto flex items-center gap-0.5 p-1 rounded-xl border overflow-x-auto no-scrollbar max-w-full ${toolbarChrome}`}
        >
          <button
            type="button"
            onClick={() => {
              setTool('fountain');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'fountain')}
            style={tool === 'fountain' ? { backgroundColor: accentColor } : undefined}
            title="Fountain Pen (pressure & velocity sensitive)"
          >
            <PenTool className="w-3.5 h-3.5" />
            {fullscreen && <span>Fountain</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('ballpoint');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'ballpoint')}
            style={tool === 'ballpoint' ? { backgroundColor: accentColor } : undefined}
            title="Ballpoint Pen (smooth constant width)"
          >
            <Pencil className="w-3.5 h-3.5" />
            {fullscreen && <span>Ballpoint</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('pencil');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'pencil')}
            style={tool === 'pencil' ? { backgroundColor: accentColor } : undefined}
            title="Graphite Pencil"
          >
            <span className="text-[11px] font-bold leading-none">2B</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('highlighter');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'highlighter')}
            style={tool === 'highlighter' ? { backgroundColor: accentColor } : undefined}
            title="Translucent Highlighter"
          >
            <Highlighter className="w-3.5 h-3.5" />
            {fullscreen && <span>Highlight</span>}
          </button>

          <button
            type="button"
            onClick={() => {
              if (tool === 'eraser') {
                setOpenPopover((p) => (p === 'eraser' ? null : 'eraser'));
              } else {
                setTool('eraser');
                setOpenPopover('eraser');
              }
            }}
            className={toolBtnCls(tool === 'eraser')}
            style={tool === 'eraser' ? { backgroundColor: accentColor } : undefined}
            title={`Eraser (${eraserMode === 'stroke' ? 'Whole Stroke' : 'Precision Area'})`}
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          <div className={`h-4 w-px mx-0.5 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />

          <button
            type="button"
            onClick={() => {
              setTool('lasso');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'lasso')}
            style={tool === 'lasso' ? { backgroundColor: accentColor } : undefined}
            title="Lasso Select (circle strokes to move or delete)"
          >
            <Lasso className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('shape');
              setOpenPopover((p) => (p === 'shape' ? null : 'shape'));
            }}
            className={toolBtnCls(tool === 'shape')}
            style={tool === 'shape' ? { backgroundColor: accentColor } : undefined}
            title="Geometric Shapes (hold Shift for equal sides)"
          >
            <Shapes className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('text');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'text')}
            style={tool === 'text' ? { backgroundColor: accentColor } : undefined}
            title="Text Box (click canvas to type)"
          >
            <Type className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('laser');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'laser')}
            style={tool === 'laser' ? { backgroundColor: '#e11d48' } : undefined}
            title="Laser Pointer (fading presentation trail)"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setTool('pan');
              setOpenPopover(null);
            }}
            className={toolBtnCls(tool === 'pan')}
            style={tool === 'pan' ? { backgroundColor: accentColor } : undefined}
            title="Hand Pan Tool (or hold Space)"
          >
            <Hand className="w-3.5 h-3.5" />
          </button>

          <div className={`h-4 w-px mx-0.5 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />

          {/* Quick Color + Stroke Width Trigger */}
          <button
            type="button"
            onClick={() => setOpenPopover((p) => (p === 'style' ? null : 'style'))}
            className={`h-8 px-2 rounded-lg flex items-center gap-1.5 text-xs font-mono transition ${
              openPopover === 'style'
                ? darkMode
                  ? 'bg-white/15 text-white'
                  : 'bg-slate-200 text-slate-900'
                : darkMode
                ? 'hover:bg-white/10 text-slate-300'
                : 'hover:bg-slate-100 text-slate-700'
            }`}
            title="Ink Color, Thickness & Opacity"
          >
            <span
              className="w-4 h-4 rounded-full border border-white/40 shadow-xs shrink-0"
              style={{ backgroundColor: activeColor }}
            />
            <span className="text-[11px]">{activeSize}px</span>
          </button>

          {/* Paper Template & Surface Trigger */}
          <button
            type="button"
            onClick={() => setOpenPopover((p) => (p === 'paper' ? null : 'paper'))}
            className={toolBtnCls(openPopover === 'paper')}
            style={openPopover === 'paper' ? { backgroundColor: accentColor } : undefined}
            title="Paper Template & Surface Theme"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Controls: Zoom Slider, Export, Clear, Fullscreen */}
        <div
          data-lenis-prevent-horizontal
          className="flex items-center gap-1 sm:gap-1.5 shrink-0 max-w-full overflow-x-auto no-scrollbar"
        >
          <div
            className={`flex items-center gap-0.5 sm:gap-1 rounded-lg border px-1 sm:px-1.5 py-0.5 text-[11px] font-mono shrink-0 ${
              darkMode ? 'border-white/10 bg-slate-950/60' : 'border-slate-200 bg-white'
            }`}
          >
            <button
              type="button"
              onClick={() => applyZoom(zoomRef.current - 0.15)}
              className="p-1 rounded hover:bg-white/10 transition cursor-pointer shrink-0"
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <input
              type="range"
              min={0.5}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => applyZoom(Number(e.target.value))}
              onPointerDown={(e) => e.stopPropagation()}
              className="hidden sm:block w-16 md:w-20 h-1 cursor-pointer rounded-full"
              style={{ accentColor }}
              title={`Zoom: ${Math.round(zoom * 100)}%`}
              aria-label="Drawing zoom level"
            />
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="px-1 min-w-[34px] text-center hover:underline cursor-pointer tabular-nums shrink-0"
              title="Reset Zoom & Pan"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => applyZoom(zoomRef.current + 0.15)}
              className="p-1 rounded hover:bg-white/10 transition cursor-pointer shrink-0"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportPng}
            className={`p-1.5 rounded-lg border transition ${
              darkMode
                ? 'border-white/10 hover:bg-white/10 text-slate-300'
                : 'border-slate-200 hover:bg-slate-100 text-slate-600'
            }`}
            title="Export Canvas as PNG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          {confirmClear ? (
            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs">
              <button
                type="button"
                onClick={handleClearCanvas}
                className="text-rose-400 font-semibold hover:underline px-1"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-slate-400 hover:text-white"
                title="Cancel"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className={`p-1.5 rounded-lg border transition ${
                darkMode
                  ? 'border-white/10 hover:bg-rose-500/15 hover:text-rose-400 text-slate-300'
                  : 'border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-600'
              }`}
              title="Clear Canvas"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setOpenPopover(null);
              setIsFullscreen((v) => !v);
            }}
            className="h-8 px-2.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 text-white transition shadow-xs"
            style={{ backgroundColor: accentColor }}
            title={fullscreen ? 'Exit Full Screen (Esc)' : 'Open Full-Screen Drawing Studio'}
          >
            {fullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Done</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Full Screen</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Inline Floating Popovers (Anchored cleanly inside studio container) */}
      {openPopover && (
        <div
          data-lenis-prevent
          className={`px-3 py-2.5 border-b flex flex-wrap items-center gap-3 sm:gap-4 text-xs max-h-[42dvh] sm:max-h-none overflow-y-auto ${
            darkMode ? 'border-white/10 bg-slate-900/95 text-slate-200' : 'border-slate-200 bg-white text-slate-800'
          }`}
        >
          {openPopover === 'style' && (
            <>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-mono opacity-60 mr-1">Color</span>
                {(tool === 'highlighter' ? QUICK_HIGHLIGHT_COLORS : QUICK_PEN_COLORS).map((c) => {
                  const selected = activeColor.toLowerCase() === c.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => (tool === 'highlighter' ? setHlColor(c) : setPenColor(c))}
                      className={`w-5 h-5 rounded-full border transition-transform ${
                        selected ? 'scale-115 ring-2 ring-sky-400 border-white' : 'border-white/25 hover:scale-110'
                      }`}
                      style={{ backgroundColor: c }}
                      title={c}
                    />
                  );
                })}
                <input
                  type="color"
                  value={activeColor}
                  onChange={(e) =>
                    tool === 'highlighter' ? setHlColor(e.target.value) : setPenColor(e.target.value)
                  }
                  className="w-6 h-6 rounded cursor-pointer bg-transparent border-0"
                  title="Custom color"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono opacity-60">Size</span>
                {(tool === 'highlighter' ? SIZE_PRESETS_HL : SIZE_PRESETS_PEN).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => (tool === 'highlighter' ? setHlSize(sz) : setPenSize(sz))}
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-mono transition ${
                      activeSize === sz
                        ? 'border-sky-400 bg-sky-500/20 text-sky-300 font-semibold'
                        : darkMode
                        ? 'border-white/10 hover:bg-white/10'
                        : 'border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
                <input
                  type="range"
                  min={tool === 'highlighter' ? 8 : 1}
                  max={tool === 'highlighter' ? 44 : 22}
                  value={activeSize}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (tool === 'highlighter') setHlSize(val);
                    else setPenSize(val);
                  }}
                  className="w-24 accent-sky-400"
                />
              </div>

              {isPenOrHl && tool !== 'highlighter' && (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono opacity-60">Opacity</span>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      value={Math.round(strokeOpacity * 100)}
                      onChange={(e) => setStrokeOpacity(Number(e.target.value) / 100)}
                      className="w-20 accent-sky-400"
                    />
                    <span className="font-mono text-[11px] w-8">{Math.round(strokeOpacity * 100)}%</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPressureEnabled((v) => !v)}
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                        pressureEnabled
                          ? 'border-sky-400 bg-sky-500/20 text-sky-300 font-semibold'
                          : darkMode
                          ? 'border-white/10 text-slate-400 hover:bg-white/10'
                          : 'border-slate-200 text-slate-500 hover:bg-slate-100'
                      }`}
                      title="Enable stylus & nib pressure sensitivity"
                    >
                      Stylus Pressure: {pressureEnabled ? 'On' : 'Off'}
                    </button>
                    {pressureEnabled && (
                      <>
                        <span className="text-[11px] font-mono opacity-60">Sensitivity</span>
                        <input
                          type="range"
                          min={20}
                          max={200}
                          step={5}
                          value={Math.round(pressureSensitivity * 100)}
                          onChange={(e) => setPressureSensitivity(Number(e.target.value) / 100)}
                          className="w-20 accent-sky-400"
                          title="Adjust stylus pressure sensitivity curve"
                        />
                        <span className="font-mono text-[11px] w-9">
                          {Math.round(pressureSensitivity * 100)}%
                        </span>
                      </>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {openPopover === 'shape' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-mono opacity-60 mr-1">Shape</span>
              {SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setShapeKind(opt.id);
                    setTool('shape');
                    setOpenPopover(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 text-xs transition ${
                    shapeKind === opt.id
                      ? 'border-sky-400 bg-sky-500/20 text-sky-300 font-semibold'
                      : darkMode
                      ? 'border-white/10 hover:bg-white/10'
                      : 'border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {opt.id === 'line' && <Minus className="w-3.5 h-3.5" />}
                  {opt.id === 'arrow' && <ArrowUpRight className="w-3.5 h-3.5" />}
                  {opt.id === 'rect' && <Square className="w-3.5 h-3.5" />}
                  {opt.id === 'ellipse' && <Circle className="w-3.5 h-3.5" />}
                  {opt.id === 'triangle' && <Triangle className="w-3.5 h-3.5" />}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          )}

          {openPopover === 'eraser' && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono opacity-60">Eraser Mode</span>
              <button
                type="button"
                onClick={() => setEraserMode('stroke')}
                className={`px-2.5 py-1 rounded-lg border text-xs transition ${
                  eraserMode === 'stroke'
                    ? 'border-sky-400 bg-sky-500/20 text-sky-300 font-semibold'
                    : darkMode
                    ? 'border-white/10 hover:bg-white/10'
                    : 'border-slate-200 hover:bg-slate-100'
                }`}
              >
                Stroke Eraser (Instant)
              </button>
              <button
                type="button"
                onClick={() => setEraserMode('area')}
                className={`px-2.5 py-1 rounded-lg border text-xs transition ${
                  eraserMode === 'area'
                    ? 'border-sky-400 bg-sky-500/20 text-sky-300 font-semibold'
                    : darkMode
                    ? 'border-white/10 hover:bg-white/10'
                    : 'border-slate-200 hover:bg-slate-100'
                }`}
              >
                Precision Area Eraser
              </button>
            </div>
          )}

          {openPopover === 'paper' && (
            <>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-mono opacity-60 mr-1">Template</span>
                {PAPER_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => onChange({ ...safeData, template: tpl.id })}
                    className={`px-2.5 py-1 rounded-lg border text-xs transition ${
                      (safeData.template || 'dots') === tpl.id
                        ? 'border-sky-400 bg-sky-500/20 text-sky-300 font-semibold'
                        : darkMode
                        ? 'border-white/10 hover:bg-white/10'
                        : 'border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-mono opacity-60 mr-1">Surface</span>
                {SURFACE_THEMES.map((sf) => (
                  <button
                    key={sf.id}
                    type="button"
                    onClick={() => onChange({ ...safeData, surface: sf.id })}
                    className={`px-2 py-1 rounded-lg border flex items-center gap-1.5 text-xs transition ${
                      (safeData.surface || 'auto') === sf.id
                        ? 'border-sky-400 bg-sky-500/20 text-sky-300 font-semibold'
                        : darkMode
                        ? 'border-white/10 hover:bg-white/10'
                        : 'border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-400/50"
                      style={{ background: sf.swatch }}
                    />
                    <span>{sf.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Interactive Canvas Stage */}
      <div
        ref={stageRef}
        onWheel={handleWheel}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className={`relative w-full overflow-hidden touch-none select-none ${
          fullscreen ? 'flex-1 min-h-0' : 'max-h-[58dvh] sm:max-h-none'
        }`}
        style={fullscreen ? undefined : { height: `${safeData.height || 440}px` }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={(e) => {
            if (panDragRef.current && !e.currentTarget.hasPointerCapture?.(e.pointerId)) {
              panDragRef.current = null;
              setRightPanActive(false);
              setPan(panRef.current);
            }
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          className={`block w-full h-full touch-none ${cursorClass}`}
        />

        {/* Selection Action Bar (when Lasso has selected items) */}
        {hasSelection && (
          <div
            className={`absolute top-2.5 sm:top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-xl border shadow-xl text-[11px] sm:text-xs max-w-[calc(100%-1.5rem)] whitespace-nowrap overflow-x-auto no-scrollbar ${
              darkMode
                ? 'bg-slate-900 border-sky-400/40 text-slate-100'
                : 'bg-white border-sky-500/40 text-slate-900'
            }`}
          >
            <span className="font-medium text-sky-400">
              {selectedIds.strokes.length + selectedIds.shapes.length + selectedIds.texts.length}{' '}
              selected — drag to move
            </span>
            <button
              type="button"
              onClick={deleteSelection}
              className="px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-400 hover:bg-rose-500/30 font-semibold flex items-center gap-1 shrink-0"
            >
              <Trash2 className="w-3 h-3" />
              Delete
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds({ strokes: [], shapes: [], texts: [] })}
              className="p-0.5 rounded hover:bg-white/10 shrink-0"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Inline Floating Text Box Input */}
        {draftText && (
          <div
            className="absolute z-30 flex items-start gap-1 max-w-[calc(100%-1rem)]"
            style={{
              left: `${Math.max(8, Math.min((stageRef.current?.clientWidth || 320) - 184, draftText.worldX * zoom + pan.x))}px`,
              top: `${Math.max(8, Math.min((stageRef.current?.clientHeight || 260) - 48, draftText.worldY * zoom + pan.y))}px`,
            }}
          >
            <textarea
              autoFocus
              rows={1}
              value={draftText.value}
              onChange={(e) => setDraftText({ ...draftText, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  commitDraftText();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setDraftText(null);
                }
              }}
              placeholder="Type label..."
              className="min-w-[120px] max-w-[calc(100vw-6rem)] px-2 py-1 rounded-lg border border-sky-400 bg-slate-950/90 text-white text-sm font-semibold outline-none shadow-lg resize-none"
              style={{ color: penColor }}
            />
            <button
              type="button"
              onClick={commitDraftText}
              className="p-1.5 rounded-lg bg-emerald-500 text-white hover:bg-emerald-400 shadow shrink-0"
              title="Confirm text"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Quick Floating Color Dots in Bottom-Left (Notewise signature fast ink switch) */}
        <div
          className={`absolute bottom-3 left-3 z-10 flex items-center gap-1.5 px-2 py-1.5 rounded-xl border shadow-md ${
            darkMode ? 'bg-slate-900/95 border-white/12' : 'bg-white/95 border-slate-200/90'
          }`}
        >
          {(tool === 'highlighter'
            ? QUICK_HIGHLIGHT_COLORS.slice(0, 4)
            : [surfacePalette.defaultInk, '#38bdf8', '#fb7185', '#34d399', '#fbbf24']
          ).map((swatch) => {
            const isActive = activeColor.toLowerCase() === swatch.toLowerCase();
            return (
              <button
                key={swatch}
                type="button"
                onClick={() => (tool === 'highlighter' ? setHlColor(swatch) : setPenColor(swatch))}
                className={`w-4 h-4 rounded-full border transition-transform ${
                  isActive ? 'scale-120 ring-2 ring-sky-400 border-white' : 'border-slate-400/50 hover:scale-110'
                }`}
                style={{ backgroundColor: swatch }}
                title={`Switch ink to ${swatch}`}
              />
            );
          })}
          {(pan.x !== 0 || pan.y !== 0 || zoom !== 1) && (
            <button
              type="button"
              onClick={() => {
                setPan({ x: 0, y: 0 });
                setZoom(1);
              }}
              className="ml-1 p-1 rounded-md hover:bg-white/10 text-slate-400 hover:text-sky-400 transition"
              title="Reset view"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Bottom Height Drag Handle (Embedded mode only) */}
      {!fullscreen && (
        <div
          onPointerDown={startVerticalResize}
          className={`h-4 flex items-center justify-center cursor-ns-resize select-none border-t transition ${
            darkMode
              ? 'border-white/10 bg-slate-900/60 hover:bg-slate-800/80 text-slate-500'
              : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-400'
          }`}
          title="Drag vertically to resize canvas height"
        >
          <GripHorizontal className="w-4 h-3" />
        </div>
      )}
    </div>
  );

  return (
    <>
      {isFullscreen ? (
        <div
          className={`rounded-2xl border border-dashed px-4 py-8 text-center text-xs font-medium ${
            darkMode
              ? 'border-white/15 bg-slate-900/40 text-slate-400'
              : 'border-slate-300 bg-slate-50/80 text-slate-500'
          }`}
        >
          Editing "{safeData.title || 'Handwritten Sketch'}" in Full-Screen Studio…
        </div>
      ) : (
        renderStudio(false)
      )}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isFullscreen && (
              <motion.div
                key={`drawing-fs-backdrop-${blockId}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className={`fixed inset-0 z-[260] p-2 sm:p-4 flex flex-col ${
                  darkMode ? 'bg-slate-950' : 'bg-slate-900/85'
                }`}
              >
                <motion.div
                  key={`drawing-fs-panel-${blockId}`}
                  initial={{ opacity: 0, scale: 0.94, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 10 }}
                  transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                  className="w-full h-full flex flex-col"
                >
                  {renderStudio(true)}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
});

DrawingCanvasBlock.displayName = 'DrawingCanvasBlock';
