import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Workflow,
  MoveRight,
  Trash2,
  Copy,
  Undo2,
  Redo2,
  Download,
  Grid,
  Eraser,
  ArrowLeftRight,
  Minus,
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Pencil,
} from 'lucide-react';
import {
  DiagramData,
  DiagramNode,
  DiagramEdge,
  DiagramShapeType,
  DiagramPortSide,
} from '../types';

const FLOW_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const GRID_SIZE = 12;

export function createDefaultDiagramData(): DiagramData {
  return {
    title: 'Flow Diagram',
    height: 360,
    nodes: [
      {
        id: 'n-start',
        shape: 'pill',
        x: 64,
        y: 132,
        w: 124,
        h: 52,
        label: 'Start',
        color: 'accent',
      },
      {
        id: 'n-process',
        shape: 'rounded',
        x: 268,
        y: 126,
        w: 148,
        h: 64,
        label: 'Process',
        color: 'cyan',
      },
      {
        id: 'n-decision',
        shape: 'diamond',
        x: 496,
        y: 112,
        w: 132,
        h: 92,
        label: 'Valid?',
        color: 'amber',
      },
    ],
    edges: [
      {
        id: 'e-1',
        from: 'n-start',
        to: 'n-process',
        fromPort: 'right',
        toPort: 'left',
        arrowEnd: true,
        arrowStart: false,
        dashed: false,
      },
      {
        id: 'e-2',
        from: 'n-process',
        to: 'n-decision',
        fromPort: 'right',
        toPort: 'left',
        arrowEnd: true,
        arrowStart: false,
        dashed: false,
      },
    ],
  };
}

interface ColorToken {
  id: string;
  label: string;
  swatch: string;
  darkFill: string;
  darkStroke: string;
  darkText: string;
  lightFill: string;
  lightStroke: string;
  lightText: string;
}

const getColorPalette = (accentHex: string): ColorToken[] => [
  {
    id: 'accent',
    label: 'Theme',
    swatch: accentHex,
    darkFill: `${accentHex}24`,
    darkStroke: `${accentHex}cc`,
    darkText: '#f8fafc',
    lightFill: `${accentHex}1c`,
    lightStroke: accentHex,
    lightText: '#0f172a',
  },
  {
    id: 'cyan',
    label: 'Sky',
    swatch: '#38bdf8',
    darkFill: 'rgba(56, 189, 248, 0.16)',
    darkStroke: 'rgba(56, 189, 248, 0.85)',
    darkText: '#e0f2fe',
    lightFill: 'rgba(14, 165, 233, 0.12)',
    lightStroke: '#0284c7',
    lightText: '#0c4a6e',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    swatch: '#34d399',
    darkFill: 'rgba(52, 211, 153, 0.16)',
    darkStroke: 'rgba(52, 211, 153, 0.85)',
    darkText: '#d1fae5',
    lightFill: 'rgba(16, 185, 129, 0.12)',
    lightStroke: '#059669',
    lightText: '#064e3b',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatch: '#fbbf24',
    darkFill: 'rgba(251, 191, 36, 0.16)',
    darkStroke: 'rgba(251, 191, 36, 0.85)',
    darkText: '#fef3c7',
    lightFill: 'rgba(245, 158, 11, 0.13)',
    lightStroke: '#d97706',
    lightText: '#78350f',
  },
  {
    id: 'violet',
    label: 'Violet',
    swatch: '#a78bfa',
    darkFill: 'rgba(167, 139, 250, 0.16)',
    darkStroke: 'rgba(167, 139, 250, 0.85)',
    darkText: '#ede9fe',
    lightFill: 'rgba(139, 92, 246, 0.12)',
    lightStroke: '#7c3aed',
    lightText: '#4c1d95',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatch: '#fb7185',
    darkFill: 'rgba(251, 113, 133, 0.16)',
    darkStroke: 'rgba(251, 113, 133, 0.85)',
    darkText: '#ffe4e6',
    lightFill: 'rgba(244, 63, 94, 0.12)',
    lightStroke: '#e11d48',
    lightText: '#881337',
  },
  {
    id: 'slate',
    label: 'Glass',
    swatch: '#94a3b8',
    darkFill: 'rgba(148, 163, 184, 0.14)',
    darkStroke: 'rgba(148, 163, 184, 0.65)',
    darkText: '#e2e8f0',
    lightFill: 'rgba(100, 116, 139, 0.10)',
    lightStroke: '#64748b',
    lightText: '#1e293b',
  },
];

const SHAPE_DEFS: Array<{
  type: DiagramShapeType;
  label: string;
  defaultW: number;
  defaultH: number;
  defaultLabel: string;
}> = [
  { type: 'rect', label: 'Box', defaultW: 136, defaultH: 60, defaultLabel: 'Step' },
  { type: 'rounded', label: 'Card', defaultW: 144, defaultH: 62, defaultLabel: 'Module' },
  { type: 'diamond', label: 'Decision', defaultW: 128, defaultH: 88, defaultLabel: 'Check?' },
  { type: 'ellipse', label: 'Circle', defaultW: 120, defaultH: 68, defaultLabel: 'State' },
  { type: 'pill', label: 'Pill', defaultW: 128, defaultH: 48, defaultLabel: 'Endpoint' },
];

const renderShapeIcon = (type: DiagramShapeType) => {
  switch (type) {
    case 'rect':
      return (
        <svg viewBox="0 0 18 14" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="1.5" y="2" width="15" height="10" rx="1" />
        </svg>
      );
    case 'rounded':
      return (
        <svg viewBox="0 0 18 14" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="1.5" y="2" width="15" height="10" rx="3.5" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 18 16" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <polygon points="9,1.5 16.5,8 9,14.5 1.5,8" strokeLinejoin="round" />
        </svg>
      );
    case 'ellipse':
      return (
        <svg viewBox="0 0 18 14" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <ellipse cx="9" cy="7" rx="7.2" ry="5.2" />
        </svg>
      );
    case 'pill':
      return (
        <svg viewBox="0 0 18 14" className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="1.5" y="2.5" width="15" height="9" rx="4.5" />
        </svg>
      );
  }
};

function getPortPoint(node: DiagramNode, side: DiagramPortSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + node.w / 2, y: node.y };
    case 'right':
      return { x: node.x + node.w, y: node.y + node.h / 2 };
    case 'bottom':
      return { x: node.x + node.w / 2, y: node.y + node.h };
    case 'left':
      return { x: node.x, y: node.y + node.h / 2 };
  }
}

function chooseBestPorts(a: DiagramNode, b: DiagramNode): { fromPort: DiagramPortSide; toPort: DiagramPortSide } {
  const acx = a.x + a.w / 2;
  const acy = a.y + a.h / 2;
  const bcx = b.x + b.w / 2;
  const bcy = b.y + b.h / 2;
  const dx = bcx - acx;
  const dy = bcy - acy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { fromPort: 'right', toPort: 'left' }
      : { fromPort: 'left', toPort: 'right' };
  }
  return dy >= 0
    ? { fromPort: 'bottom', toPort: 'top' }
    : { fromPort: 'top', toPort: 'bottom' };
}

function getControlOffset(side: DiagramPortSide, dist: number): { dx: number; dy: number } {
  const d = Math.max(32, Math.min(110, dist * 0.42));
  switch (side) {
    case 'top':
      return { dx: 0, dy: -d };
    case 'right':
      return { dx: d, dy: 0 };
    case 'bottom':
      return { dx: 0, dy: d };
    case 'left':
      return { dx: -d, dy: 0 };
  }
}

function buildEdgePath(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  fromPort: DiagramPortSide,
  toPort: DiagramPortSide
) {
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const c1Off = getControlOffset(fromPort, dist);
  const c2Off = getControlOffset(toPort, dist);
  const c1 = { x: p1.x + c1Off.dx, y: p1.y + c1Off.dy };
  const c2 = { x: p2.x + c2Off.dx, y: p2.y + c2Off.dy };

  // Midpoint on cubic bezier at t = 0.5
  const midX = 0.125 * p1.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * p2.x;
  const midY = 0.125 * p1.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * p2.y;

  return {
    d: `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`,
    midX,
    midY,
  };
}

export interface DiagramBlockProps {
  blockId: string;
  data?: DiagramData;
  darkMode: boolean;
  accentColor: string;
  onChange: (next: DiagramData) => void;
}

export const DiagramBlock: React.FC<DiagramBlockProps> = React.memo(({
  blockId,
  data,
  darkMode,
  accentColor,
  onChange,
}) => {
  const safeData: DiagramData = useMemo(
    () =>
      data && Array.isArray(data.nodes) && Array.isArray(data.edges)
        ? data
        : createDefaultDiagramData(),
    [data]
  );

  const palette = useMemo(() => getColorPalette(accentColor), [accentColor]);
  const getToken = useCallback(
    (colorId?: string) => palette.find((c) => c.id === colorId) || palette[0],
    [palette]
  );

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [arrowMode, setArrowMode] = useState(false);
  const [arrowFromId, setArrowFromId] = useState<string | null>(null);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [historyPast, setHistoryPast] = useState<DiagramData[]>([]);
  const [historyFuture, setHistoryFuture] = useState<DiagramData[]>([]);
  const [draftData, setDraftData] = useState<DiagramData | null>(null);
  const [draftHeight, setDraftHeight] = useState<number | null>(null);

  // Active drag state for moving, resizing, or drawing a live connector
  const [dragConnect, setDragConnect] = useState<{
    fromNodeId: string;
    fromPort: DiagramPortSide;
    x: number;
    y: number;
    hoverTargetId: string | null;
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const gridLayerRef = useRef<HTMLDivElement>(null);
  const worldLayerRef = useRef<HTMLDivElement>(null);
  const rightPanDragRef = useRef<{
    pointerId: number;
    requireRmb: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const lastNodeTapRef = useRef<{ nodeId: string; ts: number; x: number; y: number } | null>(null);
  const rightPanActiveRef = useRef(false);
  const setRightPanActive = useCallback((active: boolean) => {
    rightPanActiveRef.current = active;
    const el = canvasRef.current;
    if (!el) return;
    if (active) {
      el.dataset.panning = 'true';
      el.style.cursor = 'grabbing';
    } else {
      delete el.dataset.panning;
      el.style.cursor = '';
    }
  }, []);
  const panRef = useRef(pan);
  if (!rightPanDragRef.current) {
    panRef.current = pan;
  }
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRafRef = useRef<number | null>(null);
  const draftRafRef = useRef<number | null>(null);
  const pendingDraftRef = useRef<DiagramData | null>(null);
  const connectRafRef = useRef<number | null>(null);
  const pendingConnectRef = useRef<{
    fromNodeId: string;
    fromPort: DiagramPortSide;
    x: number;
    y: number;
    hoverTargetId: string | null;
  } | null>(null);
  const heightRafRef = useRef<number | null>(null);
  const pendingHeightRef = useRef<number | null>(null);

  const activeData = draftData || safeData;
  const dataRef = useRef<DiagramData>(activeData);
  dataRef.current = activeData;

  const nodeMap = useMemo(() => {
    const map = new Map<string, DiagramNode>();
    for (const n of activeData.nodes) {
      map.set(n.id, n);
    }
    return map;
  }, [activeData.nodes]);

  const applyLivePanTransform = useCallback((next: { x: number; y: number }, nextZoom?: number) => {
    panRef.current = next;
    const z = nextZoom ?? zoomRef.current;
    const rx = Math.round(next.x);
    const ry = Math.round(next.y);
    if (worldLayerRef.current) {
      worldLayerRef.current.style.transform = `translate3d(${rx}px, ${ry}px, 0) scale(${z})`;
    }
    if (gridLayerRef.current) {
      const step = 18 * z;
      const modX = ((rx % step) + step) % step;
      const modY = ((ry % step) + step) % step;
      gridLayerRef.current.style.backgroundSize = `${step}px ${step}px`;
      gridLayerRef.current.style.transform = `translate3d(${modX}px, ${modY}px, 0)`;
    }
  }, []);

  const applyZoom = useCallback(
    (nextZoom: number, focalClient?: { x: number; y: number }) => {
      const clamped = Math.max(0.5, Math.min(3, Math.round(nextZoom * 100) / 100));
      const prevZ = zoomRef.current;
      if (clamped === prevZ) return;
      const rect = canvasRef.current?.getBoundingClientRect();
      const cx = focalClient && rect ? focalClient.x - rect.left : (rect?.width || 720) / 2;
      const cy = focalClient && rect ? focalClient.y - rect.top : (rect?.height || 360) / 2;
      const ratio = clamped / prevZ;
      const nextPan = {
        x: cx - (cx - panRef.current.x) * ratio,
        y: cy - (cy - panRef.current.y) * ratio,
      };
      zoomRef.current = clamped;
      applyLivePanTransform(nextPan, clamped);
      setPan(nextPan);
      setZoom(clamped);
    },
    [applyLivePanTransform]
  );

  useEffect(() => {
    applyLivePanTransform(pan, zoom);
  }, [pan, zoom, applyLivePanTransform, isFullscreen]);

  useEffect(() => {
    return () => {
      if (panRafRef.current !== null) cancelAnimationFrame(panRafRef.current);
      if (draftRafRef.current !== null) cancelAnimationFrame(draftRafRef.current);
      if (connectRafRef.current !== null) cancelAnimationFrame(connectRafRef.current);
      if (heightRafRef.current !== null) cancelAnimationFrame(heightRafRef.current);
    };
  }, []);

  const snap = useCallback(
    (v: number) => (snapToGrid ? Math.round(v / GRID_SIZE) * GRID_SIZE : Math.round(v)),
    [snapToGrid]
  );

  const commitChange = useCallback(
    (next: DiagramData, recordUndo = true) => {
      if (recordUndo) {
        setHistoryPast((prev) => [...prev.slice(-24), dataRef.current]);
        setHistoryFuture([]);
      }
      onChange(next);
    },
    [onChange]
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setHistoryFuture((f) => [dataRef.current, ...f.slice(0, 24)]);
      onChange(previous);
      return prev.slice(0, -1);
    });
  }, [onChange]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setHistoryPast((p) => [...p.slice(-24), dataRef.current]);
      onChange(next);
      return prev.slice(1);
    });
  }, [onChange]);

  // Add a new shape neatly placed into open space on the canvas
  const handleAddShape = useCallback(
    (shape: DiagramShapeType) => {
      const def = SHAPE_DEFS.find((s) => s.type === shape) || SHAPE_DEFS[0];
      const z = zoomRef.current || 1;
      const canvasW = (canvasRef.current?.clientWidth || 720) / z;
      const canvasH = (canvasRef.current?.clientHeight || safeData.height || 360) / z;
      const count = safeData.nodes.length;

      let x = -panRef.current.x / z + 56 + ((count * 44) % Math.max(180, canvasW - def.defaultW - 96));
      let y = -panRef.current.y / z + 52 + ((count * 36) % Math.max(120, canvasH - def.defaultH - 96));
      x = snap(x);
      y = snap(y);

      const colorCycle = ['accent', 'cyan', 'emerald', 'amber', 'violet', 'rose'];
      const newNode: DiagramNode = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        shape,
        x,
        y,
        w: def.defaultW,
        h: def.defaultH,
        label: def.defaultLabel,
        color: colorCycle[count % colorCycle.length],
      };

      commitChange({
        ...safeData,
        nodes: [...safeData.nodes, newNode],
      });
      setSelectedNodeId(newNode.id);
      setSelectedEdgeId(null);
      setArrowMode(false);
      setArrowFromId(null);
    },
    [safeData, snap, commitChange]
  );

  const connectNodes = useCallback(
    (fromId: string, toId: string, fromPort?: DiagramPortSide, toPort?: DiagramPortSide) => {
      if (fromId === toId) return;
      const exists = safeData.edges.some((e) => e.from === fromId && e.to === toId);
      if (exists) return;

      const fromNode = safeData.nodes.find((n) => n.id === fromId);
      const toNode = safeData.nodes.find((n) => n.id === toId);
      if (!fromNode || !toNode) return;

      const best = chooseBestPorts(fromNode, toNode);
      const newEdge: DiagramEdge = {
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        from: fromId,
        to: toId,
        fromPort: fromPort || best.fromPort,
        toPort: toPort || best.toPort,
        arrowEnd: true,
        arrowStart: false,
        dashed: false,
      };
      commitChange({
        ...safeData,
        edges: [...safeData.edges, newEdge],
      });
      setSelectedEdgeId(newEdge.id);
      setSelectedNodeId(null);
    },
    [safeData, commitChange]
  );

  // Move node pointer drag
  const handleNodePointerDown = (e: React.PointerEvent, node: DiagramNode) => {
    // Let right mouse button bubble up to the canvas pan explorer
    if (e.button === 2) return;
    if (editingNodeId === node.id) return;
    e.stopPropagation();

    if (arrowMode) {
      if (!arrowFromId) {
        setArrowFromId(node.id);
        setSelectedNodeId(node.id);
        setSelectedEdgeId(null);
      } else if (arrowFromId !== node.id) {
        connectNodes(arrowFromId, node.id);
        setArrowFromId(null);
        setArrowMode(false);
      } else {
        setArrowFromId(null);
      }
      return;
    }

    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = node.x;
    const startY = node.y;
    const initialSnapshot = dataRef.current;
    let moved = false;
    let latestData: DiagramData | null = null;

    const handleMove = (ev: PointerEvent) => {
      const z = zoomRef.current || 1;
      const dx = (ev.clientX - startClientX) / z;
      const dy = (ev.clientY - startClientY) / z;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;

      const nextX = snap(Math.max(-4000, Math.min(4000, startX + dx)));
      const nextY = snap(Math.max(-4000, Math.min(4000, startY + dy)));

      latestData = {
        ...dataRef.current,
        nodes: dataRef.current.nodes.map((n) =>
          n.id === node.id ? { ...n, x: nextX, y: nextY } : n
        ),
      };
      pendingDraftRef.current = latestData;
      if (draftRafRef.current === null) {
        draftRafRef.current = requestAnimationFrame(() => {
          draftRafRef.current = null;
          if (pendingDraftRef.current) {
            setDraftData(pendingDraftRef.current);
          }
        });
      }
    };

    const handleUp = (upEv: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (draftRafRef.current !== null) {
        cancelAnimationFrame(draftRafRef.current);
        draftRafRef.current = null;
      }
      const committed = pendingDraftRef.current || latestData;
      pendingDraftRef.current = null;
      setDraftData(null);
      if (moved && committed) {
        setHistoryPast((prev) => [...prev.slice(-24), initialSnapshot]);
        setHistoryFuture([]);
        onChange(committed);
      } else if (!moved && e.pointerType !== 'mouse') {
        const now = Date.now();
        const prevTap = lastNodeTapRef.current;
        if (
          prevTap &&
          prevTap.nodeId === node.id &&
          now - prevTap.ts < 360 &&
          Math.hypot(upEv.clientX - prevTap.x, upEv.clientY - prevTap.y) < 28
        ) {
          lastNodeTapRef.current = null;
          setSelectedNodeId(node.id);
          setEditingNodeId(node.id);
        } else {
          lastNodeTapRef.current = { nodeId: node.id, ts: now, x: upEv.clientX, y: upEv.clientY };
        }
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // Resize node corner handle drag
  const handleResizeNodeDown = (e: React.PointerEvent, node: DiagramNode) => {
    if (e.button === 2) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = node.w;
    const startH = node.h;
    const initialSnapshot = dataRef.current;
    let changed = false;
    let latestData: DiagramData | null = null;

    const handleMove = (ev: PointerEvent) => {
      const z = zoomRef.current || 1;
      const dx = (ev.clientX - startX) / z;
      const dy = (ev.clientY - startY) / z;
      const nextW = snap(Math.max(76, Math.min(340, startW + dx)));
      const nextH = snap(Math.max(40, Math.min(200, startH + dy)));
      changed = true;
      latestData = {
        ...dataRef.current,
        nodes: dataRef.current.nodes.map((n) =>
          n.id === node.id ? { ...n, w: nextW, h: nextH } : n
        ),
      };
      pendingDraftRef.current = latestData;
      if (draftRafRef.current === null) {
        draftRafRef.current = requestAnimationFrame(() => {
          draftRafRef.current = null;
          if (pendingDraftRef.current) {
            setDraftData(pendingDraftRef.current);
          }
        });
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (draftRafRef.current !== null) {
        cancelAnimationFrame(draftRafRef.current);
        draftRafRef.current = null;
      }
      const committed = pendingDraftRef.current || latestData;
      pendingDraftRef.current = null;
      setDraftData(null);
      if (changed && committed) {
        setHistoryPast((prev) => [...prev.slice(-24), initialSnapshot]);
        setHistoryFuture([]);
        onChange(committed);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // Drag-from-port connector creation
  const handlePortPointerDown = (
    e: React.PointerEvent,
    node: DiagramNode,
    side: DiagramPortSide
  ) => {
    if (e.button === 2) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const startPt = getPortPoint(node, side);
    setDragConnect({
      fromNodeId: node.id,
      fromPort: side,
      x: startPt.x,
      y: startPt.y,
      hoverTargetId: null,
    });

    const handleMove = (ev: PointerEvent) => {
      const r = canvasRef.current?.getBoundingClientRect();
      if (!r) return;
      const z = zoomRef.current || 1;
      const px = (ev.clientX - r.left - panRef.current.x) / z;
      const py = (ev.clientY - r.top - panRef.current.y) / z;

      // Hit-test target node under cursor (with 10px magnetic padding)
      const target = dataRef.current.nodes.find(
        (n) =>
          n.id !== node.id &&
          px >= n.x - 10 &&
          px <= n.x + n.w + 10 &&
          py >= n.y - 10 &&
          py <= n.y + n.h + 10
      );

      pendingConnectRef.current = {
        fromNodeId: node.id,
        fromPort: side,
        x: px,
        y: py,
        hoverTargetId: target ? target.id : null,
      };
      if (connectRafRef.current === null) {
        connectRafRef.current = requestAnimationFrame(() => {
          connectRafRef.current = null;
          if (pendingConnectRef.current) {
            setDragConnect(pendingConnectRef.current);
          }
        });
      }
    };

    const handleUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (connectRafRef.current !== null) {
        cancelAnimationFrame(connectRafRef.current);
        connectRafRef.current = null;
      }
      pendingConnectRef.current = null;

      const r = canvasRef.current?.getBoundingClientRect();
      if (r) {
        const z = zoomRef.current || 1;
        const px = (ev.clientX - r.left - panRef.current.x) / z;
        const py = (ev.clientY - r.top - panRef.current.y) / z;
        const target = dataRef.current.nodes.find(
          (n) =>
            n.id !== node.id &&
            px >= n.x - 12 &&
            px <= n.x + n.w + 12 &&
            py >= n.y - 12 &&
            py <= n.y + n.h + 12
        );
        if (target) {
          // Pick closest port on target
          const sides: DiagramPortSide[] = ['top', 'right', 'bottom', 'left'];
          let bestSide: DiagramPortSide = 'left';
          let bestDist = Infinity;
          for (const s of sides) {
            const pt = getPortPoint(target, s);
            const d = Math.hypot(pt.x - px, pt.y - py);
            if (d < bestDist) {
              bestDist = d;
              bestSide = s;
            }
          }
          connectNodes(node.id, target.id, side, bestSide);
        }
      }
      setDragConnect(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  // Resize canvas height drag handle
  const handleCanvasHeightDrag = (e: React.PointerEvent) => {
    if (e.button === 2) return;
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startH = dataRef.current.height || 360;
    let latestH = startH;

    const handleMove = (ev: PointerEvent) => {
      latestH = Math.max(240, Math.min(680, Math.round(startH + (ev.clientY - startY))));
      pendingHeightRef.current = latestH;
      if (heightRafRef.current === null) {
        heightRafRef.current = requestAnimationFrame(() => {
          heightRafRef.current = null;
          if (pendingHeightRef.current !== null) {
            setDraftHeight(pendingHeightRef.current);
          }
        });
      }
    };
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (heightRafRef.current !== null) {
        cancelAnimationFrame(heightRafRef.current);
        heightRafRef.current = null;
      }
      const committedH = pendingHeightRef.current ?? latestH;
      pendingHeightRef.current = null;
      setDraftHeight(null);
      if (committedH !== startH) {
        onChange({ ...dataRef.current, height: committedH });
      }
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const handleDeleteSelected = useCallback(() => {
    if (selectedNodeId) {
      commitChange({
        ...safeData,
        nodes: safeData.nodes.filter((n) => n.id !== selectedNodeId),
        edges: safeData.edges.filter(
          (e) => e.from !== selectedNodeId && e.to !== selectedNodeId
        ),
      });
      setSelectedNodeId(null);
      setEditingNodeId(null);
    } else if (selectedEdgeId) {
      commitChange({
        ...safeData,
        edges: safeData.edges.filter((e) => e.id !== selectedEdgeId),
      });
      setSelectedEdgeId(null);
    }
  }, [selectedNodeId, selectedEdgeId, safeData, commitChange]);

  const handleDuplicateSelectedNode = useCallback(() => {
    if (!selectedNodeId) return;
    const src = safeData.nodes.find((n) => n.id === selectedNodeId);
    if (!src) return;
    const copy: DiagramNode = {
      ...src,
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      x: snap(src.x + 28),
      y: snap(src.y + 28),
    };
    commitChange({
      ...safeData,
      nodes: [...safeData.nodes, copy],
    });
    setSelectedNodeId(copy.id);
  }, [selectedNodeId, safeData, snap, commitChange]);

  const handleExportSvg = useCallback(() => {
    const w = canvasRef.current?.clientWidth || 780;
    const h = safeData.height || 360;
    const bg = darkMode ? '#0b1020' : '#ffffff';
    const edgeColor = darkMode ? '#cbd5e1' : '#475569';

    const escapeXml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const edgesMarkup = safeData.edges
      .map((edge) => {
        const a = safeData.nodes.find((n) => n.id === edge.from);
        const b = safeData.nodes.find((n) => n.id === edge.to);
        if (!a || !b) return '';
        const best = chooseBestPorts(a, b);
        const fp = edge.fromPort || best.fromPort;
        const tp = edge.toPort || best.toPort;
        const { d, midX, midY } = buildEdgePath(getPortPoint(a, fp), getPortPoint(b, tp), fp, tp);
        const dashAttr = edge.dashed ? 'stroke-dasharray="6 4"' : '';
        const endMarker = edge.arrowEnd !== false ? 'marker-end="url(#exp-arrow-end)"' : '';
        const startMarker = edge.arrowStart ? 'marker-start="url(#exp-arrow-start)"' : '';
        const lbl = edge.label
          ? `<text x="${midX}" y="${midY - 6}" text-anchor="middle" fill="${edgeColor}" font-family="system-ui,sans-serif" font-size="11" font-weight="600">${escapeXml(edge.label)}</text>`
          : '';
        return `<path d="${d}" fill="none" stroke="${edgeColor}" stroke-width="2" ${dashAttr} ${endMarker} ${startMarker} />${lbl}`;
      })
      .join('');

    const nodesMarkup = safeData.nodes
      .map((n) => {
        const tok = getToken(n.color);
        const fill = darkMode ? tok.darkFill : tok.lightFill;
        const stroke = darkMode ? tok.darkStroke : tok.lightStroke;
        const textCol = darkMode ? tok.darkText : tok.lightText;
        let shapeEl = '';
        if (n.shape === 'rect') {
          shapeEl = `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="1.8" />`;
        } else if (n.shape === 'rounded') {
          shapeEl = `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="14" fill="${fill}" stroke="${stroke}" stroke-width="1.8" />`;
        } else if (n.shape === 'pill') {
          shapeEl = `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="${n.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.8" />`;
        } else if (n.shape === 'ellipse') {
          shapeEl = `<ellipse cx="${n.x + n.w / 2}" cy="${n.y + n.h / 2}" rx="${n.w / 2}" ry="${n.h / 2}" fill="${fill}" stroke="${stroke}" stroke-width="1.8" />`;
        } else if (n.shape === 'diamond') {
          const pts = `${n.x + n.w / 2},${n.y} ${n.x + n.w},${n.y + n.h / 2} ${n.x + n.w / 2},${n.y + n.h} ${n.x},${n.y + n.h / 2}`;
          shapeEl = `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round" />`;
        }
        return `${shapeEl}<text x="${n.x + n.w / 2}" y="${n.y + n.h / 2 + 4}" text-anchor="middle" fill="${textCol}" font-family="system-ui,sans-serif" font-size="13" font-weight="600">${escapeXml(n.label)}</text>`;
      })
      .join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><marker id="exp-arrow-end" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${edgeColor}" /></marker><marker id="exp-arrow-start" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 10 1.5 L 1 5 L 10 8.5 z" fill="${edgeColor}" /></marker></defs><rect width="100%" height="100%" rx="16" fill="${bg}" />${edgesMarkup}${nodesMarkup}</svg>`;

    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(safeData.title || 'diagram').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }, [safeData, darkMode, getToken]);

  // Keyboard shortcuts while canvas has focus
  const handleCanvasKeyDown = (e: React.KeyboardEvent) => {
    if (editingNodeId) return;
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedNodeId || selectedEdgeId) {
        e.preventDefault();
        handleDeleteSelected();
      }
      return;
    }
    if (e.key === 'Enter' && selectedNodeId) {
      e.preventDefault();
      setEditingNodeId(selectedNodeId);
      return;
    }
    if (e.key === 'Escape') {
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setArrowMode(false);
      setArrowFromId(null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
    }
  };

  // Reset arrow source if node gets deleted externally
  useEffect(() => {
    if (arrowFromId && !safeData.nodes.some((n) => n.id === arrowFromId)) {
      setArrowFromId(null);
    }
  }, [arrowFromId, safeData.nodes]);

  // Fullscreen Escape shortcut and body scroll lock
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingNodeId) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen, editingNodeId]);

  const selectedNode = useMemo(
    () => activeData.nodes.find((n) => n.id === selectedNodeId) || null,
    [activeData.nodes, selectedNodeId]
  );
  const selectedEdge = useMemo(
    () => activeData.edges.find((e) => e.id === selectedEdgeId) || null,
    [activeData.edges, selectedEdgeId]
  );

  const markerIdBase = `diag-mk-${blockId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const canvasHeight = draftHeight ?? activeData.height ?? 360;

  // Live preview path while dragging from a port
  const dragPreview = useMemo(() => {
    if (!dragConnect) return null;
    const fromNode = nodeMap.get(dragConnect.fromNodeId);
    if (!fromNode) return null;
    const p1 = getPortPoint(fromNode, dragConnect.fromPort);
    const dx = dragConnect.x - p1.x;
    const dy = dragConnect.y - p1.y;
    const inferredTo: DiagramPortSide =
      Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom';
    return buildEdgePath(p1, { x: dragConnect.x, y: dragConnect.y }, dragConnect.fromPort, inferredTo);
  }, [dragConnect, nodeMap]);

  const defaultEdgeStroke = darkMode ? 'rgba(203, 213, 225, 0.72)' : 'rgba(51, 65, 85, 0.75)';

  const diagramCard = (
    <div
      data-diagram-block={blockId}
      data-lenis-prevent={isFullscreen ? 'true' : undefined}
      data-lenis-prevent-touch={isFullscreen ? 'true' : undefined}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`border relative flex flex-col overflow-hidden select-none ${
        isFullscreen ? 'rounded-2xl w-full h-full' : 'rounded-2xl'
      } ${
        darkMode
          ? 'bg-slate-950 border-white/12 shadow-xl shadow-black/40'
          : 'bg-white border-slate-200/90 shadow-lg shadow-slate-200/50'
      }`}
      style={{
        contain: isFullscreen ? 'strict' : 'layout style paint',
        boxShadow: darkMode
          ? `inset 0 0 2px 1px rgba(255,255,255,0.14), 0 12px 30px -10px rgba(0,0,0,0.5)`
          : `inset 0 0 2px 1px rgba(255,255,255,0.7), 0 10px 26px -10px rgba(15,23,42,0.10)`,
      }}
    >
      {/* Top Toolbar: Title + 5 Shapes + Arrow Tool + Utility Actions */}
      <div
        className={`px-2.5 sm:px-3 py-2 border-b flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 transition-colors ${
          darkMode
            ? 'bg-slate-900/60 border-white/8 text-slate-200'
            : 'bg-slate-50/90 border-slate-200/80 text-slate-700'
        }`}
      >
        {/* Left: Editable Diagram Title */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 font-mono">
          <Workflow className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
          <input
            type="text"
            value={safeData.title ?? 'Flow Diagram'}
            onChange={(e) => onChange({ ...safeData, title: e.target.value })}
            placeholder="Flow Diagram"
            title="Click to edit diagram name"
            className="font-mono font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none focus:ring-1 focus:ring-slate-400 rounded px-1 -ml-1 transition hover:opacity-90 min-w-0 flex-1 max-w-[140px] sm:max-w-[190px] truncate placeholder:opacity-50"
            style={{ color: accentColor }}
          />
          <span
            className={`hidden md:inline text-[11px] font-mono tabular-nums shrink-0 ${
              darkMode ? 'text-slate-500' : 'text-slate-400'
            }`}
          >
            {safeData.nodes.length} · {safeData.edges.length}
          </span>
        </div>

        {/* Center: 5 Core Shapes + Arrow Connect Tool */}
        <div
          data-lenis-prevent-horizontal
          className="order-3 sm:order-none w-full sm:w-auto flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full pb-0.5 sm:pb-0"
        >
          {SHAPE_DEFS.map((s) => (
            <button
              key={s.type}
              type="button"
              onClick={() => handleAddShape(s.type)}
              className={`min-h-[30px] sm:min-h-0 px-2.5 sm:px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 ${
                darkMode
                  ? 'bg-white/[0.04] hover:bg-white/[0.11] border-white/10 hover:border-white/22 text-slate-200 hover:text-white'
                  : 'bg-white hover:bg-slate-100 border-slate-200 hover:border-slate-300 text-slate-700 hover:text-slate-950'
              }`}
              title={`Add ${s.label} shape`}
            >
              <span style={{ color: accentColor }}>{renderShapeIcon(s.type)}</span>
              <span className="hidden sm:inline">{s.label}</span>
            </button>
          ))}

          <div className={`w-px h-4 mx-0.5 shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`} />

          <button
            type="button"
            onClick={() => {
              setArrowMode((m) => !m);
              setArrowFromId(null);
            }}
            className={`min-h-[30px] sm:min-h-0 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 ${
              arrowMode
                ? 'text-white shadow-sm'
                : darkMode
                ? 'bg-white/[0.04] hover:bg-white/[0.11] border-white/10 hover:border-white/22 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
            }`}
            style={
              arrowMode
                ? {
                    backgroundColor: accentColor,
                    borderColor: accentColor,
                    boxShadow: `0 0 12px ${accentColor}55`,
                  }
                : undefined
            }
            title="Connect two shapes with an arrow (or drag directly from any shape's edge dot)"
          >
            <MoveRight className="w-3.5 h-3.5 shrink-0" />
            <span>Arrow</span>
          </button>
        </div>

        {/* Right: Zoom Slider, Undo, Redo, Grid Snap, Export SVG, Clear */}
        <div
          data-lenis-prevent-horizontal
          className="flex items-center gap-0.5 sm:gap-1 shrink-0 max-w-full overflow-x-auto no-scrollbar"
        >
          <div
            className={`flex items-center gap-0.5 sm:gap-1 rounded-lg border px-1 sm:px-1.5 py-0.5 text-[11px] font-mono mr-0.5 shrink-0 ${
              darkMode ? 'border-white/10 bg-slate-950/60 text-slate-200' : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            <button
              type="button"
              onClick={() => applyZoom(zoomRef.current - 0.15)}
              className="p-0.5 rounded hover:bg-white/10 transition cursor-pointer shrink-0"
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
              aria-label="Diagram zoom level"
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
              className="p-0.5 rounded hover:bg-white/10 transition cursor-pointer shrink-0"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleUndo}
            disabled={historyPast.length === 0}
            className={`p-1 rounded-lg transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
              darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
            }`}
            title="Undo (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={historyFuture.length === 0}
            className={`p-1 rounded-lg transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
              darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
            }`}
            title="Redo (Ctrl+Shift+Z)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSnapToGrid((s) => !s)}
            className={`p-1 rounded-lg transition cursor-pointer ${
              snapToGrid
                ? darkMode
                  ? 'bg-white/10 text-white'
                  : 'bg-slate-200/80 text-slate-900'
                : darkMode
                ? 'text-slate-500 hover:bg-white/10 hover:text-slate-200'
                : 'text-slate-400 hover:bg-black/5 hover:text-slate-700'
            }`}
            title={snapToGrid ? 'Snap to grid: On' : 'Snap to grid: Off'}
          >
            <Grid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className={`p-1 rounded-lg transition cursor-pointer ${
              darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
            }`}
            title="Download diagram as SVG"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (safeData.nodes.length === 0 && safeData.edges.length === 0) return;
              commitChange({ ...safeData, nodes: [], edges: [] });
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
            }}
            className={`p-1 rounded-lg transition cursor-pointer ${
              darkMode
                ? 'hover:bg-rose-500/20 text-slate-400 hover:text-rose-300'
                : 'hover:bg-rose-50 text-slate-500 hover:text-rose-600'
            }`}
            title="Clear canvas"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <div className={`w-px h-4 mx-0.5 shrink-0 ${darkMode ? 'bg-white/10' : 'bg-slate-200'}`} />
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer ${
              isFullscreen
                ? 'text-white shadow-sm'
                : darkMode
                ? 'hover:bg-white/10 text-slate-200'
                : 'hover:bg-black/5 text-slate-700'
            }`}
            style={
              isFullscreen
                ? {
                    backgroundColor: accentColor,
                    boxShadow: `0 0 12px ${accentColor}45`,
                  }
                : undefined
            }
            title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Open diagram in fullscreen studio'}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exit</span>
              </>
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive Dot-Grid Canvas (Hold Right Mouse Button & move to explore/pan) */}
      <div
        ref={canvasRef}
        data-lenis-prevent={isFullscreen ? true : undefined}
        data-lenis-prevent-touch="true"
        tabIndex={0}
        onKeyDown={handleCanvasKeyDown}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey && !isFullscreen) return;
          e.preventDefault();
          const factor = e.deltaY < 0 ? 1.1 : 0.91;
          applyZoom(zoomRef.current * factor, { x: e.clientX, y: e.clientY });
        }}
        onPointerDown={(e) => {
          const isTouchBgPan =
            e.pointerType !== 'mouse' && e.button === 0 && !arrowMode;
          if (e.button === 2 || isTouchBgPan) {
            if (e.button === 2) {
              e.preventDefault();
            }
            e.stopPropagation();
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            if (isTouchBgPan) {
              setSelectedNodeId(null);
              setSelectedEdgeId(null);
              setEditingNodeId(null);
            }
            setRightPanActive(true);
            rightPanDragRef.current = {
              pointerId: e.pointerId,
              requireRmb: e.button === 2,
              startX: e.clientX,
              startY: e.clientY,
              origPanX: panRef.current.x,
              origPanY: panRef.current.y,
            };
            return;
          }
          setSelectedNodeId(null);
          setSelectedEdgeId(null);
          setEditingNodeId(null);
          if (arrowMode) setArrowFromId(null);
        }}
        onPointerMove={(e) => {
          if (!rightPanDragRef.current && (e.buttons & 2) !== 0) {
            setRightPanActive(true);
            rightPanDragRef.current = {
              pointerId: e.pointerId,
              requireRmb: true,
              startX: e.clientX,
              startY: e.clientY,
              origPanX: panRef.current.x,
              origPanY: panRef.current.y,
            };
            return;
          }
          if (rightPanDragRef.current) {
            if (
              rightPanDragRef.current.requireRmb &&
              (e.buttons & 2) === 0
            ) {
              rightPanDragRef.current = null;
              setRightPanActive(false);
              setPan(panRef.current);
              return;
            }
            if (rightPanDragRef.current.pointerId !== e.pointerId) return;
            const nextPan = {
              x: rightPanDragRef.current.origPanX + (e.clientX - rightPanDragRef.current.startX),
              y: rightPanDragRef.current.origPanY + (e.clientY - rightPanDragRef.current.startY),
            };
            panRef.current = nextPan;
            if (panRafRef.current === null) {
              panRafRef.current = requestAnimationFrame(() => {
                panRafRef.current = null;
                applyLivePanTransform(panRef.current);
              });
            }
          }
        }}
        onPointerUp={(e) => {
          if (rightPanDragRef.current && rightPanDragRef.current.pointerId === e.pointerId) {
            try {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            } catch {
              // ignore
            }
            if (panRafRef.current !== null) {
              cancelAnimationFrame(panRafRef.current);
              panRafRef.current = null;
              applyLivePanTransform(panRef.current);
            }
            rightPanDragRef.current = null;
            setRightPanActive(false);
            setPan(panRef.current);
          }
        }}
        onPointerCancel={(e) => {
          if (rightPanDragRef.current && rightPanDragRef.current.pointerId === e.pointerId) {
            if (panRafRef.current !== null) {
              cancelAnimationFrame(panRafRef.current);
              panRafRef.current = null;
              applyLivePanTransform(panRef.current);
            }
            rightPanDragRef.current = null;
            setRightPanActive(false);
            setPan(panRef.current);
          }
        }}
        onPointerLeave={(e) => {
          if (rightPanDragRef.current && !e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            if (panRafRef.current !== null) {
              cancelAnimationFrame(panRafRef.current);
              panRafRef.current = null;
              applyLivePanTransform(panRef.current);
            }
            rightPanDragRef.current = null;
            setRightPanActive(false);
            setPan(panRef.current);
          }
        }}
        className={`group/canvas relative w-full overflow-hidden outline-none touch-none ${
          !isFullscreen ? 'max-h-[58dvh] sm:max-h-none' : ''
        } ${
          arrowMode ? 'cursor-crosshair' : 'cursor-default'
        }`}
        style={{
          height: isFullscreen ? 'calc(100vh - 96px)' : `${canvasHeight}px`,
          flex: isFullscreen ? '1 1 auto' : undefined,
          backgroundColor: darkMode ? '#070b16' : '#f8fafc',
          contain: 'layout style paint',
        }}
      >
        {/* GPU-composited tiling dot-grid layer (shifts via translate3d during pan, zero backgroundPosition repaints) */}
        {snapToGrid && (
          <div
            ref={gridLayerRef}
            aria-hidden="true"
            className="absolute -inset-[72px] pointer-events-none"
            style={{
              backgroundImage: darkMode
                ? 'radial-gradient(rgba(148, 163, 184, 0.18) 1px, transparent 1px)'
                : 'radial-gradient(rgba(100, 116, 139, 0.22) 1px, transparent 1px)',
              backgroundSize: `${18 * zoom}px ${18 * zoom}px`,
              transform: `translate3d(${((Math.round(pan.x) % (18 * zoom)) + (18 * zoom)) % (18 * zoom)}px, ${((Math.round(pan.y) % (18 * zoom)) + (18 * zoom)) % (18 * zoom)}px, 0)`,
              willChange: 'transform',
              backfaceVisibility: 'hidden',
            }}
          />
        )}

        {/* Arrow Mode Subtle Inline Guidance */}
        <AnimatePresence>
          {arrowMode && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: FLOW_EASE }}
              className={`absolute top-2.5 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full text-[11px] font-medium border pointer-events-none whitespace-nowrap ${
                darkMode
                  ? 'bg-slate-900/95 border-white/15 text-slate-200 shadow-lg'
                  : 'bg-white/95 border-slate-200 text-slate-700 shadow-md'
              }`}
            >
              {arrowFromId
                ? 'Click a target shape to connect arrow'
                : 'Click source shape, then target shape'}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Empty State */}
        {activeData.nodes.length === 0 && (
          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-6">
            <Workflow
              className="w-7 h-7 mb-2 opacity-40"
              style={{ color: accentColor }}
            />
            <p className={`text-xs font-medium ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
              Click any shape above to place it on the canvas, then drag from its edge dots to draw arrows.
            </p>
          </div>
        )}

        {/* World Pan Container (Moves SVG edges and Diagram nodes together smoothly on GPU) */}
        <div
          ref={worldLayerRef}
          className="absolute left-0 top-0 pointer-events-none group-data-[panning=true]/canvas:[&_*]:!pointer-events-none"
          style={{
            width: 1,
            height: 1,
            transformOrigin: '0 0',
            transform: `translate3d(${Math.round(pan.x)}px, ${Math.round(pan.y)}px, 0) scale(${zoom})`,
            willChange: 'transform',
            backfaceVisibility: 'hidden',
          }}
        >
        {/* SVG Layer: Curved Arrows + Live Connector Preview */}
        <svg width="1" height="1" className="absolute left-0 top-0 pointer-events-none z-10 overflow-visible">
          <defs>
            <marker
              id={`${markerIdBase}-end`}
              viewBox="0 0 10 10"
              refX="8.2"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.4 L 9.2 5 L 0 8.6 z" fill={defaultEdgeStroke} />
            </marker>
            <marker
              id={`${markerIdBase}-end-active`}
              viewBox="0 0 10 10"
              refX="8.2"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.4 L 9.2 5 L 0 8.6 z" fill={accentColor} />
            </marker>
            <marker
              id={`${markerIdBase}-start`}
              viewBox="0 0 10 10"
              refX="1.8"
              refY="5"
              markerWidth="6.5"
              markerHeight="6.5"
              orient="auto"
            >
              <path d="M 10 1.4 L 0.8 5 L 10 8.6 z" fill={defaultEdgeStroke} />
            </marker>
            <marker
              id={`${markerIdBase}-start-active`}
              viewBox="0 0 10 10"
              refX="1.8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path d="M 10 1.4 L 0.8 5 L 10 8.6 z" fill={accentColor} />
            </marker>
          </defs>

          {activeData.edges.map((edge) => {
            const fromNode = nodeMap.get(edge.from);
            const toNode = nodeMap.get(edge.to);
            if (!fromNode || !toNode) return null;

            const best = chooseBestPorts(fromNode, toNode);
            const fp = edge.fromPort || best.fromPort;
            const tp = edge.toPort || best.toPort;
            const { d, midX, midY } = buildEdgePath(
              getPortPoint(fromNode, fp),
              getPortPoint(toNode, tp),
              fp,
              tp
            );
            const isSelected = selectedEdgeId === edge.id;
            const isHovered = hoveredEdgeId === edge.id;
            const active = isSelected || isHovered;
            const strokeColor = active ? accentColor : defaultEdgeStroke;

            return (
              <g key={edge.id}>
                {/* Wide transparent hit area so clicking arrows is effortless */}
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  className="pointer-events-auto cursor-pointer"
                  onMouseEnter={() => {
                    if (!rightPanActiveRef.current) setHoveredEdgeId(edge.id);
                  }}
                  onMouseLeave={() => {
                    if (!rightPanActiveRef.current) setHoveredEdgeId(null);
                  }}
                  onPointerDown={(ev) => {
                    if (ev.button === 2) return;
                    ev.stopPropagation();
                    setSelectedEdgeId(edge.id);
                    setSelectedNodeId(null);
                    setEditingNodeId(null);
                  }}
                />
                {/* Soft glow when selected */}
                {isSelected && (
                  <path
                    d={d}
                    fill="none"
                    stroke={accentColor}
                    strokeOpacity={0.28}
                    strokeWidth={7}
                    strokeLinecap="round"
                  />
                )}
                {/* Crisp Bezier connector */}
                <path
                  d={d}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={active ? 2.4 : 1.9}
                  strokeDasharray={edge.dashed ? '6 4' : undefined}
                  strokeLinecap="round"
                  markerEnd={
                    edge.arrowEnd !== false
                      ? `url(#${markerIdBase}-end${active ? '-active' : ''})`
                      : undefined
                  }
                  markerStart={
                    edge.arrowStart
                      ? `url(#${markerIdBase}-start${active ? '-active' : ''})`
                      : undefined
                  }
                />
                {/* Optional Edge Label */}
                {edge.label && (
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-Math.max(20, edge.label.length * 3.8 + 10)}
                      y={-11}
                      width={Math.max(40, edge.label.length * 7.6 + 20)}
                      height={20}
                      rx={6}
                      fill={darkMode ? 'rgba(11, 16, 32, 0.92)' : 'rgba(255, 255, 255, 0.95)'}
                      stroke={active ? accentColor : darkMode ? 'rgba(255,255,255,0.14)' : 'rgba(148,163,184,0.4)'}
                      strokeWidth={1}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      y={-1}
                      fill={darkMode ? '#e2e8f0' : '#1e293b'}
                      fontSize="11"
                      fontWeight="600"
                      className="select-none"
                    >
                      {edge.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Live Drag Connector Preview */}
          {dragPreview && (
            <path
              d={dragPreview.d}
              fill="none"
              stroke={accentColor}
              strokeWidth={2.2}
              strokeDasharray="5 4"
              strokeLinecap="round"
              markerEnd={`url(#${markerIdBase}-end-active)`}
            />
          )}
        </svg>

        {/* Nodes Layer */}
        {activeData.nodes.map((node) => {
          const tok = getToken(node.color);
          const isSelected = selectedNodeId === node.id;
          const isHovered = hoveredNodeId === node.id;
          const isEditing = editingNodeId === node.id;
          const isArrowSource = arrowFromId === node.id;
          const isDropTarget = dragConnect?.hoverTargetId === node.id;
          const showPorts = (isHovered || isSelected || Boolean(dragConnect)) && !isEditing;

          const fill = darkMode ? tok.darkFill : tok.lightFill;
          const stroke = isSelected || isArrowSource || isDropTarget ? accentColor : darkMode ? tok.darkStroke : tok.lightStroke;
          const textColor = darkMode ? tok.darkText : tok.lightText;
          const nodeRadius =
            node.shape === 'rect'
              ? 5
              : node.shape === 'rounded'
              ? 14
              : node.shape === 'pill'
              ? node.h / 2
              : node.shape === 'ellipse'
              ? '50%'
              : undefined;

          return (
            <div
              key={node.id}
              onMouseEnter={() => {
                if (!rightPanActiveRef.current) setHoveredNodeId(node.id);
              }}
              onMouseLeave={() => {
                if (!rightPanActiveRef.current) setHoveredNodeId(null);
              }}
              onPointerDown={(e) => handleNodePointerDown(e, node)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setSelectedNodeId(node.id);
                setEditingNodeId(node.id);
              }}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
                width: node.w,
                height: node.h,
                zIndex: isSelected || isEditing ? 25 : isHovered ? 22 : 20,
                borderRadius: nodeRadius,
                boxShadow:
                  nodeRadius !== undefined
                    ? isSelected || isDropTarget
                      ? `0 0 12px ${accentColor}55`
                      : darkMode
                      ? '0 6px 14px rgba(0,0,0,0.42)'
                      : '0 4px 10px rgba(15,23,42,0.08)'
                    : undefined,
              }}
              className={`group/node pointer-events-auto ${arrowMode ? 'cursor-crosshair' : isEditing ? 'cursor-text' : 'cursor-grab active:cursor-grabbing'}`}
            >
              {/* Vector Shape Backdrop */}
              <svg
                width={node.w}
                height={node.h}
                viewBox={`0 0 ${node.w} ${node.h}`}
                className="absolute inset-0 overflow-visible pointer-events-none"
              >
                  {node.shape === 'rect' && (
                    <rect
                      x={1}
                      y={1}
                      width={Math.max(2, node.w - 2)}
                      height={Math.max(2, node.h - 2)}
                      rx={5}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isDropTarget ? 2.2 : 1.6}
                    />
                  )}
                  {node.shape === 'rounded' && (
                    <rect
                      x={1}
                      y={1}
                      width={Math.max(2, node.w - 2)}
                      height={Math.max(2, node.h - 2)}
                      rx={14}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isDropTarget ? 2.2 : 1.6}
                    />
                  )}
                  {node.shape === 'pill' && (
                    <rect
                      x={1}
                      y={1}
                      width={Math.max(2, node.w - 2)}
                      height={Math.max(2, node.h - 2)}
                      rx={(node.h - 2) / 2}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isDropTarget ? 2.2 : 1.6}
                    />
                  )}
                  {node.shape === 'ellipse' && (
                    <ellipse
                      cx={node.w / 2}
                      cy={node.h / 2}
                      rx={Math.max(2, node.w / 2 - 1)}
                      ry={Math.max(2, node.h / 2 - 1)}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isDropTarget ? 2.2 : 1.6}
                    />
                  )}
                  {node.shape === 'diamond' && (
                    <polygon
                      points={`${node.w / 2},1.5 ${node.w - 1.5},${node.h / 2} ${node.w / 2},${node.h - 1.5} 1.5,${node.h / 2}`}
                      fill={fill}
                      stroke={stroke}
                      strokeWidth={isSelected || isDropTarget ? 2.2 : 1.6}
                      strokeLinejoin="round"
                    />
                  )}
                </svg>

                {/* Centered Label / Inline Editor */}
                <div
                  className="relative z-10 w-full h-full flex items-center justify-center px-3 text-center"
                  style={{ color: textColor }}
                >
                  {isEditing ? (
                    <input
                      type="text"
                      autoFocus
                      value={node.label}
                      onPointerDown={(e) => e.stopPropagation()}
                      onChange={(e) =>
                        onChange({
                          ...safeData,
                          nodes: safeData.nodes.map((n) =>
                            n.id === node.id ? { ...n, label: e.target.value } : n
                          ),
                        })
                      }
                      onBlur={() => setEditingNodeId(null)}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          setEditingNodeId(null);
                        }
                      }}
                      className="w-full bg-transparent text-center text-xs font-semibold focus:outline-none border-b border-current/40 pb-0.5"
                    />
                  ) : (
                    <span className="text-xs font-semibold leading-tight break-words line-clamp-3 pointer-events-none">
                      {node.label || 'Label'}
                    </span>
                  )}
                </div>

                {/* 4 Magnetic Connection Ports (mounted only while hovered, selected, or connecting to keep pan DOM lean) */}
                {(showPorts || isArrowSource) && (['top', 'right', 'bottom', 'left'] as DiagramPortSide[]).map((side) => {
                  const posClass =
                    side === 'top'
                      ? 'left-1/2 -top-2 sm:-top-1.5 -translate-x-1/2'
                      : side === 'right'
                      ? '-right-2 sm:-right-1.5 top-1/2 -translate-y-1/2'
                      : side === 'bottom'
                      ? 'left-1/2 -bottom-2 sm:-bottom-1.5 -translate-x-1/2'
                      : '-left-2 sm:-left-1.5 top-1/2 -translate-y-1/2';

                  return (
                    <button
                      key={side}
                      type="button"
                      onPointerDown={(e) => handlePortPointerDown(e, node, side)}
                      title="Drag to connect arrow"
                      className={`absolute ${posClass} w-4 h-4 sm:w-3 sm:h-3 rounded-full border-2 z-30 cursor-crosshair touch-none transition-transform duration-150 hover:scale-125`}
                      style={{
                        backgroundColor: darkMode ? '#0f172a' : '#ffffff',
                        borderColor: accentColor,
                        boxShadow: `0 0 8px ${accentColor}75`,
                      }}
                    />
                  );
                })}

                {/* Corner Resize Handle when Selected */}
                {isSelected && !isEditing && (
                  <div
                    onPointerDown={(e) => handleResizeNodeDown(e, node)}
                    title="Drag to resize shape"
                    className="absolute -right-2 -bottom-2 sm:-right-1.5 sm:-bottom-1.5 w-4 h-4 sm:w-3.5 sm:h-3.5 rounded-sm border cursor-nwse-resize touch-none z-30 transition-transform hover:scale-125"
                    style={{
                      backgroundColor: accentColor,
                      borderColor: darkMode ? '#0f172a' : '#ffffff',
                      boxShadow: `0 0 8px ${accentColor}80`,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Reset Pan & Zoom View Button when explored away from origin */}
        {(pan.x !== 0 || pan.y !== 0 || zoom !== 1) && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              setPan({ x: 0, y: 0 });
              setZoom(1);
            }}
            className={`absolute top-2.5 left-2.5 z-30 px-2.5 py-1 rounded-xl border text-[11px] font-medium flex items-center gap-1.5 shadow-md transition cursor-pointer ${
              darkMode
                ? 'bg-slate-900/95 border-white/15 text-slate-200 hover:bg-slate-800'
                : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
            title="Reset diagram view & zoom to center"
          >
            <RotateCcw className="w-3 h-3" style={{ color: accentColor }} />
            <span>Reset View</span>
          </button>
        )}

        {/* Contextual Floating Inspector Bar (for Selected Shape or Selected Arrow) */}
        <AnimatePresence>
          {(selectedNode || selectedEdge) && (
            <motion.div
              key={selectedNode ? `insp-node-${selectedNode.id}` : `insp-edge-${selectedEdge?.id}`}
              initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: 8, filter: 'blur(3px)' }}
              transition={{ duration: 0.26, ease: FLOW_EASE }}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute bottom-2.5 left-1/2 -translate-x-1/2 z-40 max-w-[95%]"
            >
              <div
                className={`rounded-2xl border px-2.5 py-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar shadow-xl ${
                  darkMode
                    ? 'border-white/15 bg-slate-900/95 text-slate-200'
                    : 'border-slate-200/95 bg-white/95 text-slate-700'
                }`}
              >
                {selectedNode && (
                  <>
                    {/* Color Swatches */}
                    <div className="flex items-center gap-1 shrink-0">
                      {palette.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            commitChange({
                              ...safeData,
                              nodes: safeData.nodes.map((n) =>
                                n.id === selectedNode.id ? { ...n, color: c.id } : n
                              ),
                            })
                          }
                          title={c.label}
                          className={`w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-115 ${
                            selectedNode.color === c.id ? 'ring-2 ring-offset-1 ring-white/80 scale-110' : ''
                          }`}
                          style={{
                            backgroundColor: c.swatch,
                            ['--tw-ring-offset-color' as string]: darkMode ? '#0f172a' : '#ffffff',
                          }}
                        />
                      ))}
                    </div>

                    <div className={`w-px h-4 shrink-0 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />

                    {/* Shape Switcher */}
                    <div className="flex items-center gap-0.5 shrink-0">
                      {SHAPE_DEFS.map((s) => (
                        <button
                          key={s.type}
                          type="button"
                          onClick={() =>
                            commitChange({
                              ...safeData,
                              nodes: safeData.nodes.map((n) =>
                                n.id === selectedNode.id ? { ...n, shape: s.type } : n
                              ),
                            })
                          }
                          title={`Switch to ${s.label}`}
                          className={`p-1 rounded-lg transition cursor-pointer ${
                            selectedNode.shape === s.type
                              ? 'text-white'
                              : darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-black/5'
                          }`}
                          style={
                            selectedNode.shape === s.type
                              ? { backgroundColor: `${accentColor}cc` }
                              : undefined
                          }
                        >
                          {renderShapeIcon(s.type)}
                        </button>
                      ))}
                    </div>

                    <div className={`w-px h-4 shrink-0 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />

                    <button
                      type="button"
                      onClick={() => setEditingNodeId(selectedNode.id)}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Edit label"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicateSelectedNode}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Duplicate shape"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="p-1 rounded-lg transition cursor-pointer shrink-0 text-rose-400 hover:bg-rose-500/20"
                      title="Delete shape (Del)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {selectedEdge && (
                  <>
                    <input
                      type="text"
                      value={selectedEdge.label || ''}
                      onChange={(e) =>
                        onChange({
                          ...safeData,
                          edges: safeData.edges.map((ed) =>
                            ed.id === selectedEdge.id ? { ...ed, label: e.target.value } : ed
                          ),
                        })
                      }
                      placeholder="Arrow label..."
                      className={`w-28 bg-transparent text-xs px-1.5 py-0.5 rounded border focus:outline-none ${
                        darkMode
                          ? 'border-white/15 text-slate-100 placeholder:text-slate-500 focus:border-white/35'
                          : 'border-slate-300 text-slate-800 placeholder:text-slate-400 focus:border-slate-500'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        commitChange({
                          ...safeData,
                          edges: safeData.edges.map((ed) =>
                            ed.id === selectedEdge.id ? { ...ed, dashed: !ed.dashed } : ed
                          ),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer shrink-0 whitespace-nowrap ${
                        selectedEdge.dashed
                          ? darkMode
                            ? 'bg-white/15 border-white/25 text-white'
                            : 'bg-slate-200 border-slate-300 text-slate-900'
                          : darkMode
                          ? 'border-white/10 text-slate-300 hover:bg-white/10'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                      title="Toggle dashed arrow"
                    >
                      {selectedEdge.dashed ? 'Dashed' : 'Solid'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitChange({
                          ...safeData,
                          edges: safeData.edges.map((ed) => {
                            if (ed.id !== selectedEdge.id) return ed;
                            // Cycle: -> (end), <-> (both), — (none)
                            if (ed.arrowEnd !== false && !ed.arrowStart) {
                              return { ...ed, arrowEnd: true, arrowStart: true };
                            }
                            if (ed.arrowEnd !== false && ed.arrowStart) {
                              return { ...ed, arrowEnd: false, arrowStart: false };
                            }
                            return { ...ed, arrowEnd: true, arrowStart: false };
                          }),
                        })
                      }
                      className={`p-1 rounded-lg border transition cursor-pointer shrink-0 ${
                        darkMode
                          ? 'border-white/10 text-slate-200 hover:bg-white/10'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Cycle arrow style (single / bidirectional / plain line)"
                    >
                      {selectedEdge.arrowStart && selectedEdge.arrowEnd !== false ? (
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                      ) : selectedEdge.arrowEnd === false ? (
                        <Minus className="w-3.5 h-3.5" />
                      ) : (
                        <MoveRight className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="p-1 rounded-lg transition cursor-pointer shrink-0 text-rose-400 hover:bg-rose-500/20"
                      title="Delete arrow (Del)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Subtle Bottom Canvas Resize Grip (hidden in fullscreen) */}
      {!isFullscreen && (
        <div
          onPointerDown={handleCanvasHeightDrag}
          title="Drag to resize diagram height"
          className={`h-2.5 w-full flex items-center justify-center cursor-ns-resize border-t transition-colors ${
            darkMode
              ? 'bg-slate-900/40 border-white/5 hover:bg-white/5'
              : 'bg-slate-50/70 border-slate-200/70 hover:bg-slate-100'
          }`}
        >
          <div
            className={`w-10 h-1 rounded-full ${
              darkMode ? 'bg-white/15' : 'bg-slate-300'
            }`}
          />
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
          Editing "{activeData.title || 'Flow Diagram'}" in Fullscreen Studio…
        </div>
      ) : (
        diagramCard
      )}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isFullscreen && (
              <motion.div
                key={`diagram-fs-backdrop-${blockId}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{ duration: 0.22, ease: FLOW_EASE }}
                className={`fixed inset-0 z-[240] p-3 sm:p-5 flex flex-col ${
                  darkMode ? 'bg-slate-950' : 'bg-slate-900/85'
                }`}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <motion.div
                  key={`diagram-fs-panel-${blockId}`}
                  initial={{ opacity: 0, scale: 0.94, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 10 }}
                  transition={{ duration: 0.26, ease: FLOW_EASE }}
                  className="w-full h-full flex flex-col"
                >
                  {diagramCard}
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
});

DiagramBlock.displayName = 'DiagramBlock';
