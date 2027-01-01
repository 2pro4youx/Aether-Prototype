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
  ArrowRightLeft,
  Minus,
  Maximize2,
  Minimize2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Pencil,
  GitBranch,
  Scan,
  Spline,
  LayoutGrid,
  AlignStartVertical,
  AlignCenterVertical,
  AlignStartHorizontal,
} from 'lucide-react';
import {
  DiagramData,
  DiagramNode,
  DiagramEdge,
  DiagramShapeType,
  DiagramPortSide,
  DiagramEdgeRouteStyle,
} from '../types';

const FLOW_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const GRID_SIZE = 12;
const PORT_SITES: readonly number[] = [0.22, 0.5, 0.78];

function getColorLuminance(color: string): number {
  const clean = (color || '').trim();
  if (clean.startsWith('#')) {
    let hex = clean.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .slice(0, 3)
        .split('')
        .map((c) => c + c)
        .join('');
    } else if (hex.length >= 6) {
      hex = hex.slice(0, 6);
    } else {
      return 0.4;
    }
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    if ([r, g, b].every(Number.isFinite)) {
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    }
  }
  const rgbMatch = clean.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }
  return 0.4;
}

function getContrastTextColor(bgColor: string): string {
  return getColorLuminance(bgColor) > 0.56 ? '#090d16' : '#ffffff';
}

export function createDefaultDiagramData(): DiagramData {
  return {
    title: 'Flow Diagram',
    height: 360,
    defaultRouteStyle: 'orthogonal',
    nodes: [
      {
        id: 'n-start',
        shape: 'rounded',
        x: 56,
        y: 132,
        w: 136,
        h: 58,
        label: 'Input Card',
        color: 'accent',
      },
      {
        id: 'n-process',
        shape: 'rect',
        x: 276,
        y: 131,
        w: 148,
        h: 60,
        label: 'Process Box',
        color: 'cyan',
      },
      {
        id: 'n-decision',
        shape: 'rounded',
        x: 508,
        y: 132,
        w: 136,
        h: 58,
        label: 'Output Card',
        color: 'emerald',
      },
    ],
    edges: [
      {
        id: 'e-1',
        from: 'n-start',
        to: 'n-process',
        fromPort: 'right',
        toPort: 'left',
        fromOffset: 0.5,
        toOffset: 0.5,
        routeStyle: 'orthogonal',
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
        fromOffset: 0.5,
        toOffset: 0.5,
        routeStyle: 'orthogonal',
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
  { type: 'rounded', label: 'Card', defaultW: 144, defaultH: 60, defaultLabel: 'Card' },
  { type: 'rect', label: 'Box', defaultW: 138, defaultH: 56, defaultLabel: 'Box' },
  { type: 'diamond', label: 'Decision', defaultW: 128, defaultH: 88, defaultLabel: 'Check?' },
  { type: 'ellipse', label: 'Circle', defaultW: 120, defaultH: 68, defaultLabel: 'State' },
  { type: 'pill', label: 'Pill', defaultW: 128, defaultH: 48, defaultLabel: 'Tag' },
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

function clampOffset(offset?: number): number {
  if (typeof offset !== 'number' || !Number.isFinite(offset)) return 0.5;
  return Math.max(0.12, Math.min(0.88, offset));
}

function getPortPoint(
  node: DiagramNode,
  side: DiagramPortSide,
  offset = 0.5
): { x: number; y: number } {
  const t = clampOffset(offset);
  if (node.shape === 'diamond') {
    const dev = Math.abs(t - 0.5);
    switch (side) {
      case 'top':
        return { x: node.x + node.w * t, y: node.y + node.h * dev };
      case 'bottom':
        return { x: node.x + node.w * t, y: node.y + node.h - node.h * dev };
      case 'left':
        return { x: node.x + node.w * dev, y: node.y + node.h * t };
      case 'right':
        return { x: node.x + node.w - node.w * dev, y: node.y + node.h * t };
    }
  }
  if (node.shape === 'ellipse') {
    const cx = node.x + node.w / 2;
    const cy = node.y + node.h / 2;
    const rx = node.w / 2;
    const ry = node.h / 2;
    const spread = (t - 0.5) * 1.05;
    switch (side) {
      case 'top':
        return { x: cx + rx * Math.sin(spread), y: cy - ry * Math.cos(spread) };
      case 'bottom':
        return { x: cx + rx * Math.sin(spread), y: cy + ry * Math.cos(spread) };
      case 'left':
        return { x: cx - rx * Math.cos(spread), y: cy + ry * Math.sin(spread) };
      case 'right':
        return { x: cx + rx * Math.cos(spread), y: cy + ry * Math.sin(spread) };
    }
  }
  switch (side) {
    case 'top':
      return { x: node.x + node.w * t, y: node.y };
    case 'right':
      return { x: node.x + node.w, y: node.y + node.h * t };
    case 'bottom':
      return { x: node.x + node.w * t, y: node.y + node.h };
    case 'left':
      return { x: node.x, y: node.y + node.h * t };
  }
}

function chooseBestPorts(
  a: DiagramNode,
  b: DiagramNode
): { fromPort: DiagramPortSide; toPort: DiagramPortSide } {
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

interface ResolvedEdgeSpec {
  fp: DiagramPortSide;
  tp: DiagramPortSide;
  fromOffset: number;
  toOffset: number;
  laneShift: number;
}

/**
 * Resolves exact port offsets and non-crossing channel lanes for every edge.
 * Edges sharing a node side automatically sort monotonically by target position
 * and step into distinct parallel lanes so links never overlap or cross.
 */
function resolveAllEdgePorts(
  edges: DiagramEdge[],
  nodeMap: Map<string, DiagramNode>
): Map<string, ResolvedEdgeSpec> {
  const resolved = new Map<string, ResolvedEdgeSpec>();
  type PortRef = {
    edgeId: string;
    role: 'from' | 'to';
    nodeId: string;
    side: DiagramPortSide;
    explicitOffset?: number;
    otherCenter: number;
    primaryGap: number;
  };
  const sideGroups = new Map<string, PortRef[]>();

  for (const edge of edges) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;
    const best = chooseBestPorts(a, b);
    const fp = edge.fromPort || best.fromPort;
    const tp = edge.toPort || best.toPort;
    const fromOff = clampOffset(edge.fromOffset);
    const toOff = clampOffset(edge.toOffset);

    resolved.set(edge.id, {
      fp,
      tp,
      fromOffset: fromOff,
      toOffset: toOff,
      laneShift: 0,
    });

    const aOtherAxis = fp === 'left' || fp === 'right' ? b.y + b.h / 2 : b.x + b.w / 2;
    const bOtherAxis = tp === 'left' || tp === 'right' ? a.y + a.h / 2 : a.x + a.w / 2;
    const primaryGapFrom =
      fp === 'left' || fp === 'right'
        ? Math.abs(b.x + b.w / 2 - (a.x + a.w / 2)) - (a.w + b.w) / 2
        : Math.abs(b.y + b.h / 2 - (a.y + a.h / 2)) - (a.h + b.h) / 2;

    const kFrom = `${edge.from}:${fp}`;
    const listFrom = sideGroups.get(kFrom) || [];
    listFrom.push({
      edgeId: edge.id,
      role: 'from',
      nodeId: edge.from,
      side: fp,
      explicitOffset: edge.fromOffset,
      otherCenter: aOtherAxis,
      primaryGap: Math.max(24, primaryGapFrom),
    });
    sideGroups.set(kFrom, listFrom);

    const kTo = `${edge.to}:${tp}`;
    const listTo = sideGroups.get(kTo) || [];
    listTo.push({
      edgeId: edge.id,
      role: 'to',
      nodeId: edge.to,
      side: tp,
      explicitOffset: edge.toOffset,
      otherCenter: bOtherAxis,
      primaryGap: Math.max(24, primaryGapFrom),
    });
    sideGroups.set(kTo, listTo);
  }

  for (const [, refs] of sideGroups) {
    if (refs.length <= 1) continue;

    refs.sort((x, y) => x.otherCenter - y.otherCenter);

    // Distribute overlapping bucket offsets evenly along the side
    const bucketMap = new Map<number, PortRef[]>();
    for (const r of refs) {
      const bucket = Math.round(clampOffset(r.explicitOffset) * 20);
      const bList = bucketMap.get(bucket) || [];
      bList.push(r);
      bucketMap.set(bucket, bList);
    }

    for (const [, bList] of bucketMap) {
      if (bList.length <= 1) continue;
      const n = bList.length;
      const spreadSpan = Math.min(0.68, 0.24 + (n - 2) * 0.14);
      const centerOff = clampOffset(bList[0].explicitOffset);
      const minStart = Math.max(0.14, centerOff - spreadSpan / 2);
      const maxEnd = Math.min(0.86, minStart + spreadSpan);
      bList.forEach((item, idx) => {
        const distributed =
          n === 1 ? centerOff : minStart + (idx / (n - 1)) * (maxEnd - minStart);
        const entry = resolved.get(item.edgeId);
        if (!entry) return;
        if (item.role === 'from') {
          entry.fromOffset = distributed;
        } else {
          entry.toOffset = distributed;
        }
      });
    }

    // Assign crossing-free parallel lane shifts for outgoing fan-outs:
    // Furthest upper & lower branches turn closest to the source block;
    // inner branches step progressively further outward toward targets.
    const fromRefs = refs.filter((r) => r.role === 'from');
    if (fromRefs.length > 1) {
      const srcNode = nodeMap.get(fromRefs[0].nodeId);
      if (srcNode) {
        const side = fromRefs[0].side;
        const minGap = Math.min(...fromRefs.map((r) => r.primaryGap));
        const laneStep = Math.min(10, Math.max(5.5, (minGap - 22) / Math.max(2, fromRefs.length)));

        const negBranches: Array<{ edgeId: string; dist: number }> = [];
        const posBranches: Array<{ edgeId: string; dist: number }> = [];

        for (const r of fromRefs) {
          const entry = resolved.get(r.edgeId);
          if (!entry) continue;
          const pt = getPortPoint(srcNode, side, entry.fromOffset);
          const portCoord = side === 'left' || side === 'right' ? pt.y : pt.x;
          const delta = r.otherCenter - portCoord;
          if (delta < -2) {
            negBranches.push({ edgeId: r.edgeId, dist: Math.abs(delta) });
          } else if (delta > 2) {
            posBranches.push({ edgeId: r.edgeId, dist: Math.abs(delta) });
          }
        }

        const assignBranchLanes = (list: Array<{ edgeId: string; dist: number }>) => {
          if (list.length === 0) return;
          // Largest deviation from port axis gets the innermost turn (earliest along outgoing normal)
          list.sort((a, b) => b.dist - a.dist);
          const midRank = (list.length - 1) / 2;
          list.forEach((item, rank) => {
            const entry = resolved.get(item.edgeId);
            if (entry) {
              entry.laneShift = (rank - midRank) * laneStep;
            }
          });
        };

        assignBranchLanes(negBranches);
        assignBranchLanes(posBranches);
      }
    }
  }

  return resolved;
}

function getSideNormal(side: DiagramPortSide): { nx: number; ny: number } {
  switch (side) {
    case 'top':
      return { nx: 0, ny: -1 };
    case 'right':
      return { nx: 1, ny: 0 };
    case 'bottom':
      return { nx: 0, ny: 1 };
    case 'left':
      return { nx: -1, ny: 0 };
  }
}

function roundedPolylineSvgPath(
  rawPoints: Array<{ x: number; y: number }>,
  radius = 8
): { d: string; midX: number; midY: number } {
  // Collapse consecutive near-duplicate points
  const pts: Array<{ x: number; y: number }> = [];
  for (const p of rawPoints) {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.75) {
      pts.push(p);
    }
  }
  if (pts.length < 2) {
    const p = pts[0] || { x: 0, y: 0 };
    return { d: `M ${p.x} ${p.y}`, midX: p.x, midY: p.y };
  }
  if (pts.length === 2) {
    return {
      d: `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}`,
      midX: (pts[0].x + pts[1].x) / 2,
      midY: (pts[0].y + pts[1].y) / 2,
    };
  }

  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    if (len1 < 1 || len2 < 1) continue;
    const r = Math.min(radius, len1 * 0.45, len2 * 0.45);
    const pBefore = {
      x: curr.x - (v1x / len1) * r,
      y: curr.y - (v1y / len1) * r,
    };
    const pAfter = {
      x: curr.x + (v2x / len2) * r,
      y: curr.y + (v2y / len2) * r,
    };
    d += ` L ${pBefore.x.toFixed(1)} ${pBefore.y.toFixed(1)} Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)}, ${pAfter.x.toFixed(1)} ${pAfter.y.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;

  // Approximate visual midpoint by total segment length
  const segLens: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segLens.push(l);
    totalLen += l;
  }
  let target = totalLen / 2;
  let midX = (pts[0].x + last.x) / 2;
  let midY = (pts[0].y + last.y) / 2;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const ratio = segLens[i] > 0 ? target / segLens[i] : 0.5;
      midX = pts[i].x + (pts[i + 1].x - pts[i].x) * ratio;
      midY = pts[i].y + (pts[i + 1].y - pts[i].y) * ratio;
      break;
    }
    target -= segLens[i];
  }

  return { d, midX, midY };
}

function getControlOffset(
  side: DiagramPortSide,
  dx: number,
  dy: number,
  opposingForward: boolean
): { dx: number; dy: number } {
  const dist = Math.hypot(dx, dy);
  const d = opposingForward
    ? side === 'left' || side === 'right'
      ? Math.max(16, Math.min(92, Math.abs(dx) * 0.46))
      : Math.max(16, Math.min(92, Math.abs(dy) * 0.46))
    : Math.max(26, Math.min(100, dist * 0.38));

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
  toPort: DiagramPortSide,
  routeStyle: DiagramEdgeRouteStyle = 'orthogonal',
  laneShift = 0
) {
  const n1 = getSideNormal(fromPort);
  const n2 = getSideNormal(toPort);
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const fromH = fromPort === 'left' || fromPort === 'right';
  const toH = toPort === 'left' || toPort === 'right';

  if (routeStyle === 'orthogonal') {
    const stub = 18;
    const s1 = { x: p1.x + n1.nx * stub, y: p1.y + n1.ny * stub };
    const s2 = { x: p2.x + n2.nx * stub, y: p2.y + n2.ny * stub };

    const pts: Array<{ x: number; y: number }> = [p1];

    if (fromH && toH) {
      if (fromPort !== toPort && n1.nx * dx > 8) {
        // Clean opposing horizontal channel (e.g., right -> left or left -> right)
        if (Math.abs(dy) < 2) {
          pts.push(p2);
        } else {
          // Positive laneShift shifts outward along n1.nx (closer to target);
          // Negative laneShift shifts inward (closer to source)
          const midX = p1.x + dx * 0.5 + n1.nx * laneShift;
          const clampedMid =
            n1.nx > 0
              ? Math.max(p1.x + 12, Math.min(p2.x - 14, midX))
              : Math.min(p1.x - 12, Math.max(p2.x + 14, midX));
          pts.push({ x: clampedMid, y: p1.y }, { x: clampedMid, y: p2.y }, p2);
        }
      } else if (fromPort === toPort) {
        const outerX =
          fromPort === 'right'
            ? Math.max(s1.x, s2.x) + Math.abs(laneShift) + 8
            : Math.min(s1.x, s2.x) - Math.abs(laneShift) - 8;
        pts.push({ x: outerX, y: p1.y }, { x: outerX, y: p2.y }, p2);
      } else {
        const midY = (p1.y + p2.y) / 2 + (Math.abs(dy) < 40 ? 48 : 0);
        pts.push(s1, { x: s1.x, y: midY }, { x: s2.x, y: midY }, s2, p2);
      }
    } else if (!fromH && !toH) {
      if (fromPort !== toPort && n1.ny * dy > 8) {
        // Clean opposing vertical channel (e.g., bottom -> top or top -> bottom)
        if (Math.abs(dx) < 2) {
          pts.push(p2);
        } else {
          const midY = p1.y + dy * 0.5 + n1.ny * laneShift;
          const clampedMid =
            n1.ny > 0
              ? Math.max(p1.y + 12, Math.min(p2.y - 14, midY))
              : Math.min(p1.y - 12, Math.max(p2.y + 14, midY));
          pts.push({ x: p1.x, y: clampedMid }, { x: p2.x, y: clampedMid }, p2);
        }
      } else if (fromPort === toPort) {
        const outerY =
          fromPort === 'bottom'
            ? Math.max(s1.y, s2.y) + Math.abs(laneShift) + 8
            : Math.min(s1.y, s2.y) - Math.abs(laneShift) - 8;
        pts.push({ x: p1.x, y: outerY }, { x: p2.x, y: outerY }, p2);
      } else {
        const midX = (p1.x + p2.x) / 2 + (Math.abs(dx) < 40 ? 48 : 0);
        pts.push(s1, { x: midX, y: s1.y }, { x: midX, y: s2.y }, s2, p2);
      }
    } else if (fromH && !toH) {
      const forwardX = n1.nx * dx > 8;
      const forwardY = n2.ny * dy < -8;
      if (forwardX && forwardY) {
        pts.push({ x: p2.x, y: p1.y }, p2);
      } else {
        pts.push(s1, { x: s1.x, y: s2.y }, s2, p2);
      }
    } else {
      const forwardY = n1.ny * dy > 8;
      const forwardX = n2.nx * dx < -8;
      if (forwardY && forwardX) {
        pts.push({ x: p1.x, y: p2.y }, p2);
      } else {
        pts.push(s1, { x: s2.x, y: s1.y }, s2, p2);
      }
    }

    return roundedPolylineSvgPath(pts, 10);
  }

  const opposingForward =
    (fromH && toH && fromPort !== toPort && n1.nx * dx > 8) ||
    (!fromH && !toH && fromPort !== toPort && n1.ny * dy > 8);

  const c1Off = getControlOffset(fromPort, dx, dy, opposingForward);
  const c2Off = getControlOffset(toPort, dx, dy, opposingForward);
  const c1 = { x: p1.x + c1Off.dx, y: p1.y + c1Off.dy };
  const c2 = { x: p2.x + c2Off.dx, y: p2.y + c2Off.dy };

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
  fillContainer?: boolean;
}

export const DiagramBlock: React.FC<DiagramBlockProps> = React.memo(({
  blockId,
  data,
  darkMode,
  accentColor,
  onChange,
  fillContainer = false,
}) => {
  const safeData: DiagramData = useMemo(
    () =>
      data && Array.isArray(data.nodes) && Array.isArray(data.edges)
        ? data
        : createDefaultDiagramData(),
    [data]
  );

  const contrastOnAccent = useMemo(() => getContrastTextColor(accentColor), [accentColor]);
  const isHighLumAccent = useMemo(() => getColorLuminance(accentColor) > 0.56, [accentColor]);
  const palette = useMemo(() => getColorPalette(accentColor), [accentColor]);
  const getToken = useCallback(
    (colorId?: string) => palette.find((c) => c.id === colorId) || palette[0],
    [palette]
  );

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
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

  // Marquee selection box in world coordinates (when hold-dragging left click on empty canvas)
  const [marqueeBox, setMarqueeBox] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Active drag-from-port connector preview (multi-site aware)
  const [dragConnect, setDragConnect] = useState<{
    fromNodeId: string;
    fromPort: DiagramPortSide;
    fromOffset: number;
    x: number;
    y: number;
    hoverTargetId: string | null;
    hoverTargetPort: DiagramPortSide | null;
    hoverTargetOffset: number;
  } | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const gridLayerRef = useRef<HTMLDivElement>(null);
  const worldLayerRef = useRef<HTMLDivElement>(null);
  const hasAutoFittedRef = useRef<string | null>(null);
  const rightPanDragRef = useRef<{
    pointerId: number;
    requireRmb: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const marqueeDragRef = useRef<{
    pointerId: number;
    startWorldX: number;
    startWorldY: number;
    additive: boolean;
    initialSelection: string[];
    moved: boolean;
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
  const pendingConnectRef = useRef<typeof dragConnect>(null);
  const heightRafRef = useRef<number | null>(null);
  const pendingHeightRef = useRef<number | null>(null);

  const activeData = draftData || safeData;
  const dataRef = useRef<DiagramData>(activeData);
  dataRef.current = activeData;
  const selectedIdsRef = useRef<string[]>(selectedNodeIds);
  selectedIdsRef.current = selectedNodeIds;

  const selectedIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const primarySelectedNodeId = selectedNodeIds.length === 1 ? selectedNodeIds[0] : null;
  const diagramRouteStyle: DiagramEdgeRouteStyle = activeData.defaultRouteStyle || 'orthogonal';

  const nodeMap = useMemo(() => {
    const map = new Map<string, DiagramNode>();
    for (const n of activeData.nodes) {
      map.set(n.id, n);
    }
    return map;
  }, [activeData.nodes]);

  const resolvedEdges = useMemo(
    () => resolveAllEdgePorts(activeData.edges, nodeMap),
    [activeData.edges, nodeMap]
  );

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
      const clamped = Math.max(0.35, Math.min(3, Math.round(nextZoom * 100) / 100));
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

  // Fit entire diagram / mindmap nicely inside the viewport
  const fitViewToCanvas = useCallback(
    (maxZoomCap = 1.05) => {
      const nodes = dataRef.current.nodes;
      const el = canvasRef.current;
      if (!el || nodes.length === 0) return;
      const vw = el.clientWidth;
      const vh = el.clientHeight;
      if (vw < 80 || vh < 80) return;

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const n of nodes) {
        if (n.x < minX) minX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.x + n.w > maxX) maxX = n.x + n.w;
        if (n.y + n.h > maxY) maxY = n.y + n.h;
      }

      const contentW = Math.max(120, maxX - minX);
      const contentH = Math.max(80, maxY - minY);
      const pad = 32;
      const fitZoom = Math.max(
        0.38,
        Math.min(
          maxZoomCap,
          Math.floor(
            Math.min((vw - pad * 2) / contentW, (vh - pad * 2) / contentH) * 100
          ) / 100
        )
      );

      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const nextPan = {
        x: Math.round(vw / 2 - cx * fitZoom),
        y: Math.round(vh / 2 - cy * fitZoom),
      };

      zoomRef.current = fitZoom;
      applyLivePanTransform(nextPan, fitZoom);
      setZoom(fitZoom);
      setPan(nextPan);
    },
    [applyLivePanTransform]
  );

  // Automatically frame generated mindmaps or wide diagrams once on initial mount
  useEffect(() => {
    if (hasAutoFittedRef.current === blockId) return;
    if (safeData.nodes.length >= 5) {
      const raf = requestAnimationFrame(() => {
        const el = canvasRef.current;
        if (!el || el.clientWidth < 120) return;
        const maxRight = safeData.nodes.reduce((m, n) => Math.max(m, n.x + n.w), 0);
        const maxBottom = safeData.nodes.reduce((m, n) => Math.max(m, n.y + n.h), 0);
        if (maxRight > el.clientWidth - 20 || maxBottom > el.clientHeight - 20) {
          fitViewToCanvas(1);
        }
        hasAutoFittedRef.current = blockId;
      });
      return () => cancelAnimationFrame(raf);
    }
    hasAutoFittedRef.current = blockId;
  }, [blockId, safeData.nodes, fitViewToCanvas]);

  useEffect(() => {
    applyLivePanTransform(pan, zoom);
  }, [pan, zoom, applyLivePanTransform, isFullscreen, fillContainer]);

  // Native non-passive wheel listener so scroll-to-zoom works smoothly in both fullscreen and embedded views without browser/Lenis scroll interference
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const handleNativeWheel = (e: WheelEvent) => {
      const hasFocus =
        document.activeElement === el ||
        (document.activeElement instanceof Node && el.contains(document.activeElement));
      const shouldZoom =
        isFullscreen || fillContainer || e.ctrlKey || e.metaKey || hasFocus;
      if (!shouldZoom) return;
      e.preventDefault();
      e.stopPropagation();
      const clampedDelta = Math.max(-120, Math.min(120, e.deltaY));
      if (Math.abs(clampedDelta) < 0.01) return;
      const factor = Math.exp(-clampedDelta * 0.0018);
      applyZoom(zoomRef.current * factor, { x: e.clientX, y: e.clientY });
    };
    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleNativeWheel);
    };
  }, [isFullscreen, fillContainer, applyZoom]);

  const activePanCleanupRef = useRef<(() => void) | null>(null);
  const activeMarqueeCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (panRafRef.current !== null) cancelAnimationFrame(panRafRef.current);
      if (draftRafRef.current !== null) cancelAnimationFrame(draftRafRef.current);
      if (connectRafRef.current !== null) cancelAnimationFrame(connectRafRef.current);
      if (heightRafRef.current !== null) cancelAnimationFrame(heightRafRef.current);
      activePanCleanupRef.current?.();
      activeMarqueeCleanupRef.current?.();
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
      setSelectedNodeIds([newNode.id]);
      setSelectedEdgeId(null);
      setArrowMode(false);
      setArrowFromId(null);
    },
    [safeData, snap, commitChange]
  );

  const connectNodes = useCallback(
    (
      fromId: string,
      toId: string,
      fromPort?: DiagramPortSide,
      toPort?: DiagramPortSide,
      fromOffset?: number,
      toOffset?: number
    ) => {
      if (fromId === toId) return;

      const fromNode = safeData.nodes.find((n) => n.id === fromId);
      const toNode = safeData.nodes.find((n) => n.id === toId);
      if (!fromNode || !toNode) return;

      const best = chooseBestPorts(fromNode, toNode);
      const resolvedFp = fromPort || best.fromPort;
      const resolvedTp = toPort || best.toPort;
      const resolvedFromOff = clampOffset(fromOffset);
      const resolvedToOff = clampOffset(toOffset);

      // Avoid exact duplicate edge between the same sites
      const duplicate = safeData.edges.some(
        (e) =>
          e.from === fromId &&
          e.to === toId &&
          (e.fromPort || best.fromPort) === resolvedFp &&
          (e.toPort || best.toPort) === resolvedTp &&
          Math.abs(clampOffset(e.fromOffset) - resolvedFromOff) < 0.05 &&
          Math.abs(clampOffset(e.toOffset) - resolvedToOff) < 0.05
      );
      if (duplicate) return;

      const newEdge: DiagramEdge = {
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        from: fromId,
        to: toId,
        fromPort: resolvedFp,
        toPort: resolvedTp,
        fromOffset: resolvedFromOff,
        toOffset: resolvedToOff,
        routeStyle: safeData.defaultRouteStyle || 'orthogonal',
        arrowEnd: true,
        arrowStart: false,
        dashed: false,
      };
      commitChange({
        ...safeData,
        edges: [...safeData.edges, newEdge],
      });
      setSelectedEdgeId(newEdge.id);
      setSelectedNodeIds([]);
    },
    [safeData, commitChange]
  );

  // Add connected child branch node cleanly adjacent to selected parent node
  const handleAddBranchNode = useCallback(
    (parentId?: string) => {
      const targetParentId = parentId || primarySelectedNodeId;
      if (!targetParentId) return;
      const parent = safeData.nodes.find((n) => n.id === targetParentId);
      if (!parent) return;

      const siblingEdges = safeData.edges.filter((e) => e.from === parent.id);
      const siblingCount = siblingEdges.length;

      // Determine dominant direction based on existing incoming edge or center balance
      const incoming = safeData.edges.find((e) => e.to === parent.id);
      const incomingSource = incoming ? safeData.nodes.find((n) => n.id === incoming.from) : null;
      const placeLeft =
        incomingSource && parent.x + parent.w / 2 < incomingSource.x + incomingSource.w / 2;

      const childW = 144;
      const childH = 46;
      const gapX = 76;
      const yOffset = (siblingCount === 0 ? 0 : siblingCount % 2 === 1 ? Math.ceil(siblingCount / 2) : -siblingCount / 2) * 62;

      let childX = snap(placeLeft ? parent.x - gapX - childW : parent.x + parent.w + gapX);
      let childY = snap(parent.y + (parent.h - childH) / 2 + yOffset);

      // Push down if colliding with any existing node
      for (let guard = 0; guard < 10; guard++) {
        const overlaps = safeData.nodes.some(
          (n) =>
            childX < n.x + n.w + 14 &&
            childX + childW + 14 > n.x &&
            childY < n.y + n.h + 14 &&
            childY + childH + 14 > n.y
        );
        if (!overlaps) break;
        childY = snap(childY + 58);
      }

      const newNodeId = `n-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      const newNode: DiagramNode = {
        id: newNodeId,
        shape: parent.shape === 'rounded' ? 'rect' : 'rounded',
        x: childX,
        y: childY,
        w: childW,
        h: childH,
        label: 'Subtopic',
        color: parent.color === 'accent' ? 'cyan' : parent.color,
      };

      const fromPort: DiagramPortSide = placeLeft ? 'left' : 'right';
      const toPort: DiagramPortSide = placeLeft ? 'right' : 'left';
      const newEdge: DiagramEdge = {
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        from: parent.id,
        to: newNodeId,
        fromPort,
        toPort,
        fromOffset: PORT_SITES[siblingCount % PORT_SITES.length],
        toOffset: 0.5,
        routeStyle: safeData.defaultRouteStyle || 'orthogonal',
        arrowEnd: true,
        arrowStart: false,
        dashed: false,
      };

      commitChange({
        ...safeData,
        nodes: [...safeData.nodes, newNode],
        edges: [...safeData.edges, newEdge],
      });
      setSelectedNodeIds([newNodeId]);
      setSelectedEdgeId(null);
      setEditingNodeId(newNodeId);
    },
    [primarySelectedNodeId, safeData, snap, commitChange]
  );

  // Toggle diagram default connector style and update uncustomized edges
  const handleToggleRouteStyle = useCallback(() => {
    const nextStyle: DiagramEdgeRouteStyle =
      diagramRouteStyle === 'orthogonal' ? 'bezier' : 'orthogonal';
    commitChange({
      ...safeData,
      defaultRouteStyle: nextStyle,
      edges: safeData.edges.map((ed) => ({ ...ed, routeStyle: nextStyle })),
    });
  }, [diagramRouteStyle, safeData, commitChange]);

  // Tidy layered tree / mindmap auto-layout (resolves overlaps & neatly arranges levels)
  const handleTidyLayout = useCallback(() => {
    if (safeData.nodes.length === 0) return;
    const inDeg = new Map<string, number>();
    const outAdj = new Map<string, string[]>();
    for (const n of safeData.nodes) {
      inDeg.set(n.id, 0);
      outAdj.set(n.id, []);
    }
    for (const e of safeData.edges) {
      if (outAdj.has(e.from) && inDeg.has(e.to)) {
        outAdj.get(e.from)!.push(e.to);
        inDeg.set(e.to, (inDeg.get(e.to) || 0) + 1);
      }
    }

    // BFS topological layering
    const layerOf = new Map<string, number>();
    const queue = safeData.nodes.filter((n) => (inDeg.get(n.id) || 0) === 0).map((n) => n.id);
    if (queue.length === 0) queue.push(safeData.nodes[0].id);
    for (const id of queue) layerOf.set(id, 0);

    let head = 0;
    while (head < queue.length) {
      const curr = queue[head++];
      const lvl = layerOf.get(curr) || 0;
      for (const nxt of outAdj.get(curr) || []) {
        if (!layerOf.has(nxt)) {
          layerOf.set(nxt, lvl + 1);
          queue.push(nxt);
        }
      }
    }
    for (const n of safeData.nodes) {
      if (!layerOf.has(n.id)) layerOf.set(n.id, 0);
    }

    const columns = new Map<number, DiagramNode[]>();
    for (const n of safeData.nodes) {
      const col = layerOf.get(n.id) || 0;
      const list = columns.get(col) || [];
      list.push(n);
      columns.set(col, list);
    }

    const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);
    const colX = new Map<number, number>();
    let curX = 36;
    for (const c of sortedCols) {
      const group = columns.get(c)!;
      group.sort((a, b) => a.y - b.y || a.x - b.x);
      colX.set(c, curX);
      const maxW = group.reduce((m, n) => Math.max(m, n.w), 120);
      curX += maxW + 64;
    }

    const maxColH = Math.max(
      ...sortedCols.map((c) => {
        const g = columns.get(c)!;
        return g.reduce((sum, n) => sum + n.h, 0) + Math.max(0, g.length - 1) * 24;
      }),
      180
    );

    const posMap = new Map<string, { x: number; y: number }>();
    for (const c of sortedCols) {
      const group = columns.get(c)!;
      const totalH = group.reduce((sum, n) => sum + n.h, 0) + Math.max(0, group.length - 1) * 24;
      let y = Math.max(24, snap(24 + (maxColH - totalH) / 2));
      const x = snap(colX.get(c) || 36);
      for (const n of group) {
        posMap.set(n.id, { x, y });
        y = snap(y + n.h + 24);
      }
    }

    const laidOutNodes = safeData.nodes.map((n) => {
      const p = posMap.get(n.id);
      return p ? { ...n, x: p.x, y: p.y } : n;
    });

    const nodeLookup = new Map(laidOutNodes.map((n) => [n.id, n]));
    const updatedEdges = safeData.edges.map((ed) => {
      const a = nodeLookup.get(ed.from);
      const b = nodeLookup.get(ed.to);
      if (!a || !b) return ed;
      const best = chooseBestPorts(a, b);
      return {
        ...ed,
        fromPort: best.fromPort,
        toPort: best.toPort,
        fromOffset: 0.5,
        toOffset: 0.5,
        routeStyle: diagramRouteStyle,
      };
    });

    commitChange({
      ...safeData,
      nodes: laidOutNodes,
      edges: updatedEdges,
    });
    requestAnimationFrame(() => fitViewToCanvas(1));
  }, [safeData, snap, diagramRouteStyle, commitChange, fitViewToCanvas]);

  // Multi-node alignment helpers
  const handleAlignSelected = useCallback(
    (mode: 'left' | 'centerX' | 'top' | 'distributeY') => {
      if (selectedNodeIds.length < 2) return;
      const selectedNodes = safeData.nodes.filter((n) => selectedIdSet.has(n.id));
      if (selectedNodes.length < 2) return;

      const updatedPos = new Map<string, { x: number; y: number }>();
      if (mode === 'left') {
        const minX = Math.min(...selectedNodes.map((n) => n.x));
        selectedNodes.forEach((n) => updatedPos.set(n.id, { x: snap(minX), y: n.y }));
      } else if (mode === 'centerX') {
        const avgCx =
          selectedNodes.reduce((s, n) => s + n.x + n.w / 2, 0) / selectedNodes.length;
        selectedNodes.forEach((n) =>
          updatedPos.set(n.id, { x: snap(avgCx - n.w / 2), y: n.y })
        );
      } else if (mode === 'top') {
        const minY = Math.min(...selectedNodes.map((n) => n.y));
        selectedNodes.forEach((n) => updatedPos.set(n.id, { x: n.x, y: snap(minY) }));
      } else if (mode === 'distributeY' && selectedNodes.length >= 3) {
        const sorted = [...selectedNodes].sort((a, b) => a.y - b.y);
        const firstY = sorted[0].y;
        const lastBottom = sorted[sorted.length - 1].y + sorted[sorted.length - 1].h;
        const totalNodesH = sorted.reduce((s, n) => s + n.h, 0);
        const gap = Math.max(12, (lastBottom - firstY - totalNodesH) / (sorted.length - 1));
        let cursor = firstY;
        sorted.forEach((n) => {
          updatedPos.set(n.id, { x: n.x, y: snap(cursor) });
          cursor += n.h + gap;
        });
      }

      if (updatedPos.size === 0) return;
      commitChange({
        ...safeData,
        nodes: safeData.nodes.map((n) => {
          const p = updatedPos.get(n.id);
          return p ? { ...n, x: p.x, y: p.y } : n;
        }),
      });
    },
    [selectedNodeIds.length, safeData, selectedIdSet, snap, commitChange]
  );

  // Move single node OR all selected nodes together smoothly
  const handleNodePointerDown = (e: React.PointerEvent, node: DiagramNode) => {
    if (e.button === 2) return;
    if (editingNodeId === node.id) return;
    e.stopPropagation();

    if (arrowMode) {
      if (!arrowFromId) {
        setArrowFromId(node.id);
        setSelectedNodeIds([node.id]);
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

    const isToggleMod = e.shiftKey || e.ctrlKey || e.metaKey;
    let dragGroupIds: string[];

    if (isToggleMod) {
      const nextIds = selectedIdSet.has(node.id)
        ? selectedNodeIds.filter((id) => id !== node.id)
        : [...selectedNodeIds, node.id];
      setSelectedNodeIds(nextIds);
      setSelectedEdgeId(null);
      if (!nextIds.includes(node.id)) return;
      dragGroupIds = nextIds;
    } else if (selectedIdSet.has(node.id) && selectedNodeIds.length > 1) {
      dragGroupIds = selectedNodeIds;
      setSelectedEdgeId(null);
    } else {
      dragGroupIds = [node.id];
      setSelectedNodeIds([node.id]);
      setSelectedEdgeId(null);
    }

    const dragSet = new Set(dragGroupIds);
    const startPositions = new Map<string, { x: number; y: number }>();
    for (const n of dataRef.current.nodes) {
      if (dragSet.has(n.id)) {
        startPositions.set(n.id, { x: n.x, y: n.y });
      }
    }

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initialSnapshot = dataRef.current;
    let moved = false;
    let latestData: DiagramData | null = null;

    const handleMove = (ev: PointerEvent) => {
      const z = zoomRef.current || 1;
      const dx = (ev.clientX - startClientX) / z;
      const dy = (ev.clientY - startClientY) / z;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;

      latestData = {
        ...dataRef.current,
        nodes: dataRef.current.nodes.map((n) => {
          const orig = startPositions.get(n.id);
          if (!orig) return n;
          return {
            ...n,
            x: snap(Math.max(-4000, Math.min(4000, orig.x + dx))),
            y: snap(Math.max(-4000, Math.min(4000, orig.y + dy))),
          };
        }),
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
      } else if (!moved && !isToggleMod && e.pointerType === 'mouse' && selectedNodeIds.length > 1) {
        // Clicking one node inside a multi-selection without dragging focuses that single node
        setSelectedNodeIds([node.id]);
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
          setSelectedNodeIds([node.id]);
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
      const nextW = snap(Math.max(76, Math.min(360, startW + dx)));
      const nextH = snap(Math.max(36, Math.min(220, startH + dy)));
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

  // Drag-from-specific-site connector creation
  const findNearestTargetSite = useCallback(
    (
      target: DiagramNode,
      px: number,
      py: number
    ): { side: DiagramPortSide; offset: number; pt: { x: number; y: number } } => {
      const sides: DiagramPortSide[] = ['top', 'right', 'bottom', 'left'];
      let bestSide: DiagramPortSide = 'left';
      let bestOffset = 0.5;
      let bestPt = getPortPoint(target, 'left', 0.5);
      let bestDist = Infinity;

      for (const s of sides) {
        const len = s === 'top' || s === 'bottom' ? target.w : target.h;
        const candidates = len >= 42 ? PORT_SITES : [0.5];
        for (const off of candidates) {
          const pt = getPortPoint(target, s, off);
          const d = Math.hypot(pt.x - px, pt.y - py);
          if (d < bestDist) {
            bestDist = d;
            bestSide = s;
            bestOffset = off;
            bestPt = pt;
          }
        }
      }
      return { side: bestSide, offset: bestOffset, pt: bestPt };
    },
    []
  );

  const handlePortPointerDown = (
    e: React.PointerEvent,
    node: DiagramNode,
    side: DiagramPortSide,
    offset: number
  ) => {
    if (e.button === 2) return;
    e.stopPropagation();
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const startPt = getPortPoint(node, side, offset);
    setDragConnect({
      fromNodeId: node.id,
      fromPort: side,
      fromOffset: offset,
      x: startPt.x,
      y: startPt.y,
      hoverTargetId: null,
      hoverTargetPort: null,
      hoverTargetOffset: 0.5,
    });

    const handleMove = (ev: PointerEvent) => {
      const r = canvasRef.current?.getBoundingClientRect();
      if (!r) return;
      const z = zoomRef.current || 1;
      const px = (ev.clientX - r.left - panRef.current.x) / z;
      const py = (ev.clientY - r.top - panRef.current.y) / z;

      const target = dataRef.current.nodes.find(
        (n) =>
          n.id !== node.id &&
          px >= n.x - 14 &&
          px <= n.x + n.w + 14 &&
          py >= n.y - 14 &&
          py <= n.y + n.h + 14
      );

      if (target) {
        const snapSite = findNearestTargetSite(target, px, py);
        pendingConnectRef.current = {
          fromNodeId: node.id,
          fromPort: side,
          fromOffset: offset,
          x: snapSite.pt.x,
          y: snapSite.pt.y,
          hoverTargetId: target.id,
          hoverTargetPort: snapSite.side,
          hoverTargetOffset: snapSite.offset,
        };
      } else {
        pendingConnectRef.current = {
          fromNodeId: node.id,
          fromPort: side,
          fromOffset: offset,
          x: px,
          y: py,
          hoverTargetId: null,
          hoverTargetPort: null,
          hoverTargetOffset: 0.5,
        };
      }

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
            px >= n.x - 16 &&
            px <= n.x + n.w + 16 &&
            py >= n.y - 16 &&
            py <= n.y + n.h + 16
        );
        if (target) {
          const snapSite = findNearestTargetSite(target, px, py);
          connectNodes(node.id, target.id, side, snapSite.side, offset, snapSite.offset);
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
    if (selectedNodeIds.length > 0) {
      const delSet = new Set(selectedNodeIds);
      commitChange({
        ...safeData,
        nodes: safeData.nodes.filter((n) => !delSet.has(n.id)),
        edges: safeData.edges.filter((e) => !delSet.has(e.from) && !delSet.has(e.to)),
      });
      setSelectedNodeIds([]);
      setEditingNodeId(null);
    } else if (selectedEdgeId) {
      commitChange({
        ...safeData,
        edges: safeData.edges.filter((e) => e.id !== selectedEdgeId),
      });
      setSelectedEdgeId(null);
    }
  }, [selectedNodeIds, selectedEdgeId, safeData, commitChange]);

  const handleDuplicateSelectedNodes = useCallback(() => {
    if (selectedNodeIds.length === 0) return;
    const selSet = new Set(selectedNodeIds);
    const idCloneMap = new Map<string, string>();
    const clones: DiagramNode[] = [];

    for (const src of safeData.nodes) {
      if (!selSet.has(src.id)) continue;
      const newId = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      idCloneMap.set(src.id, newId);
      clones.push({
        ...src,
        id: newId,
        x: snap(src.x + 28),
        y: snap(src.y + 28),
      });
    }

    if (clones.length === 0) return;
    const clonedEdges: DiagramEdge[] = [];
    for (const ed of safeData.edges) {
      const nf = idCloneMap.get(ed.from);
      const nt = idCloneMap.get(ed.to);
      if (nf && nt) {
        clonedEdges.push({
          ...ed,
          id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          from: nf,
          to: nt,
        });
      }
    }

    commitChange({
      ...safeData,
      nodes: [...safeData.nodes, ...clones],
      edges: [...safeData.edges, ...clonedEdges],
    });
    setSelectedNodeIds(clones.map((c) => c.id));
  }, [selectedNodeIds, safeData, snap, commitChange]);

  const handleExportSvg = useCallback(() => {
    let minX = 0;
    let minY = 0;
    let maxX = canvasRef.current?.clientWidth || 780;
    let maxY = safeData.height || 360;
    if (safeData.nodes.length > 0) {
      minX = Math.min(...safeData.nodes.map((n) => n.x)) - 32;
      minY = Math.min(...safeData.nodes.map((n) => n.y)) - 32;
      maxX = Math.max(...safeData.nodes.map((n) => n.x + n.w)) + 32;
      maxY = Math.max(...safeData.nodes.map((n) => n.y + n.h)) + 32;
    }
    const w = Math.max(320, Math.round(maxX - minX));
    const h = Math.max(240, Math.round(maxY - minY));
    const bg = darkMode ? '#070b16' : '#ffffff';
    const edgeColor = darkMode ? '#cbd5e1' : '#475569';

    const escapeXml = (s: string) =>
      s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const mapNodes = new Map(safeData.nodes.map((n) => [n.id, n]));
    const resolvedExport = resolveAllEdgePorts(safeData.edges, mapNodes);

    const edgesMarkup = safeData.edges
      .map((edge) => {
        const a = mapNodes.get(edge.from);
        const b = mapNodes.get(edge.to);
        if (!a || !b) return '';
        const spec = resolvedExport.get(edge.id);
        const best = chooseBestPorts(a, b);
        const fp = spec?.fp || edge.fromPort || best.fromPort;
        const tp = spec?.tp || edge.toPort || best.toPort;
        const p1 = getPortPoint(a, fp, spec?.fromOffset ?? edge.fromOffset ?? 0.5);
        const p2 = getPortPoint(b, tp, spec?.toOffset ?? edge.toOffset ?? 0.5);
        const style = edge.routeStyle || safeData.defaultRouteStyle || 'orthogonal';
        const { d, midX, midY } = buildEdgePath(p1, p2, fp, tp, style, spec?.laneShift || 0);
        const branchColorId =
          b.color && b.color !== 'slate' ? b.color : a.color && a.color !== 'slate' ? a.color : undefined;
        const tok = branchColorId ? getToken(branchColorId) : undefined;
        const strokeCol = tok ? (darkMode ? tok.darkStroke : tok.lightStroke) : edgeColor;
        const dashAttr = edge.dashed ? 'stroke-dasharray="6 4"' : '';
        const endMarker = edge.arrowEnd !== false ? 'marker-end="url(#exp-arrow-end)"' : '';
        const startMarker = edge.arrowStart ? 'marker-start="url(#exp-arrow-start)"' : '';
        const lbl = edge.label
          ? `<text x="${midX}" y="${midY - 6}" text-anchor="middle" fill="${strokeCol}" font-family="system-ui,sans-serif" font-size="11" font-weight="600">${escapeXml(edge.label)}</text>`
          : '';
        return `<path d="${d}" fill="none" stroke="${bg}" stroke-width="6" stroke-opacity="0.92" stroke-linecap="round" /><path d="${d}" fill="none" stroke="${strokeCol}" stroke-width="2.1" stroke-linecap="round" ${dashAttr} ${endMarker} ${startMarker} /><circle cx="${p1.x}" cy="${p1.y}" r="2.6" fill="${strokeCol}" />${lbl}`;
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

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${minX} ${minY} ${w} ${h}"><defs><marker id="exp-arrow-end" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="${edgeColor}" /></marker><marker id="exp-arrow-start" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 10 1.5 L 1 5 L 10 8.5 z" fill="${edgeColor}" /></marker></defs><rect x="${minX}" y="${minY}" width="${w}" height="${h}" rx="16" fill="${bg}" />${edgesMarkup}${nodesMarkup}</svg>`;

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
      if (selectedNodeIds.length > 0 || selectedEdgeId) {
        e.preventDefault();
        handleDeleteSelected();
      }
      return;
    }
    if (e.key === 'Enter' && primarySelectedNodeId) {
      e.preventDefault();
      setEditingNodeId(primarySelectedNodeId);
      return;
    }
    if (e.key === 'Tab' && primarySelectedNodeId) {
      e.preventDefault();
      handleAddBranchNode(primarySelectedNodeId);
      return;
    }
    if (e.key === 'Escape') {
      setSelectedNodeIds([]);
      setSelectedEdgeId(null);
      setArrowMode(false);
      setArrowFromId(null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setSelectedNodeIds(safeData.nodes.map((n) => n.id));
      setSelectedEdgeId(null);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      if (selectedNodeIds.length > 0) {
        e.preventDefault();
        handleDuplicateSelectedNodes();
      }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) handleRedo();
      else handleUndo();
      return;
    }
    if (
      selectedNodeIds.length > 0 &&
      (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')
    ) {
      e.preventDefault();
      const step = e.shiftKey ? 2 : GRID_SIZE;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      commitChange({
        ...safeData,
        nodes: safeData.nodes.map((n) =>
          selectedIdSet.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n
        ),
      });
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
    () => (primarySelectedNodeId ? activeData.nodes.find((n) => n.id === primarySelectedNodeId) || null : null),
    [activeData.nodes, primarySelectedNodeId]
  );
  const selectedEdge = useMemo(
    () => (selectedEdgeId ? activeData.edges.find((e) => e.id === selectedEdgeId) || null : null),
    [activeData.edges, selectedEdgeId]
  );

  const markerIdBase = `diag-mk-${blockId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const canvasHeight = draftHeight ?? activeData.height ?? 360;
  const canvasBg = darkMode ? '#070b16' : '#f8fafc';

  // Live preview path while dragging from a specific site
  const dragPreview = useMemo(() => {
    if (!dragConnect) return null;
    const fromNode = nodeMap.get(dragConnect.fromNodeId);
    if (!fromNode) return null;
    const p1 = getPortPoint(fromNode, dragConnect.fromPort, dragConnect.fromOffset);
    const dx = dragConnect.x - p1.x;
    const dy = dragConnect.y - p1.y;
    const inferredTo: DiagramPortSide =
      dragConnect.hoverTargetPort ||
      (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom');
    return buildEdgePath(
      p1,
      { x: dragConnect.x, y: dragConnect.y },
      dragConnect.fromPort,
      inferredTo,
      diagramRouteStyle
    );
  }, [dragConnect, nodeMap, diagramRouteStyle]);

  const defaultEdgeStroke = darkMode ? 'rgba(203, 213, 225, 0.78)' : 'rgba(51, 65, 85, 0.8)';

  const diagramCard = (
    <div
      data-diagram-block={blockId}
      data-lenis-prevent="true"
      data-lenis-prevent-touch="true"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`border relative flex flex-col overflow-hidden select-none ${
        isFullscreen || fillContainer ? 'rounded-2xl w-full h-full flex-1 min-h-0' : 'rounded-2xl'
      } ${
        darkMode
          ? 'bg-slate-950 border-white/15 shadow-xl shadow-black/50'
          : 'bg-white border-slate-200/90 shadow-lg shadow-slate-200/50'
      }`}
      style={{
        contain: isFullscreen ? 'strict' : 'layout style paint',
        boxShadow: darkMode
          ? `inset 0 0 2px 1px rgba(255,255,255,0.14), 0 12px 30px -10px rgba(0,0,0,0.55)`
          : `inset 0 0 2px 1px rgba(255,255,255,0.7), 0 10px 26px -10px rgba(15,23,42,0.10)`,
      }}
    >
      {/* Top Toolbar: Left Title | Center Interactive Tools (inline on desktop, clean Row 2 below header on narrow/mobile so Exit always stays pinned top-right) | Right Utility & Fullscreen/Exit */}
      <div
        className={`px-2.5 sm:px-3 py-2 border-b flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 transition-colors ${
          darkMode
            ? 'bg-slate-900/75 border-white/10 text-slate-200'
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
            className="font-mono font-semibold uppercase tracking-wider text-[11px] bg-transparent focus:outline-none focus:ring-1 focus:ring-slate-400 rounded px-1 -ml-1 transition hover:opacity-90 min-w-0 flex-1 max-w-[130px] sm:max-w-[170px] truncate placeholder:opacity-50"
            style={{ color: accentColor }}
          />
          <span
            className={`hidden md:inline text-[11px] font-mono tabular-nums shrink-0 ${
              darkMode ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {safeData.nodes.length} · {safeData.edges.length}
          </span>
        </div>

        {/* Center: Core Shapes + Arrow + Connector Route / Tidy / Fit (drops cleanly to Row 2 below top bar on <lg so Exit never sits between buttons) */}
        <div
          data-lenis-prevent-horizontal
          className={`order-last lg:order-none w-full lg:w-auto pt-1.5 lg:pt-0 border-t lg:border-t-0 flex items-center gap-1 overflow-x-auto no-scrollbar max-w-full shrink-0 ${
            darkMode ? 'border-white/8' : 'border-slate-200/70'
          }`}
        >
          {SHAPE_DEFS.map((s) => (
            <button
              key={s.type}
              type="button"
              onClick={() => handleAddShape(s.type)}
              className={`min-h-[30px] sm:min-h-0 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 ${
                darkMode
                  ? 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 hover:border-white/25 text-slate-200 hover:text-white'
                  : 'bg-white hover:bg-slate-100 border-slate-200 hover:border-slate-300 text-slate-700 hover:text-slate-950'
              }`}
              title={`Add ${s.label} shape`}
            >
              <span style={{ color: accentColor }}>{renderShapeIcon(s.type)}</span>
              <span className="hidden 2xl:inline">{s.label}</span>
            </button>
          ))}

          <div className={`w-px h-4 mx-0.5 shrink-0 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />

          <button
            type="button"
            onClick={() => {
              setArrowMode((m) => !m);
              setArrowFromId(null);
            }}
            className={`min-h-[30px] sm:min-h-0 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 ${
              arrowMode
                ? 'shadow-sm'
                : darkMode
                ? 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 hover:border-white/25 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
            }`}
            style={
              arrowMode
                ? {
                    backgroundColor: accentColor,
                    borderColor: isHighLumAccent ? 'rgba(9,13,22,0.28)' : accentColor,
                    color: contrastOnAccent,
                    boxShadow: `0 0 12px ${accentColor}55`,
                  }
                : undefined
            }
            title="Connect two shapes with an arrow (or drag from any block's edge site dots)"
          >
            <MoveRight className="w-3.5 h-3.5 shrink-0" />
            <span>Arrow</span>
          </button>

          <button
            type="button"
            onClick={handleToggleRouteStyle}
            className={`min-h-[30px] sm:min-h-0 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-all duration-200 ${
              darkMode
                ? 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
            }`}
            title={`Connector routing: ${diagramRouteStyle === 'orthogonal' ? 'Elbow / Subway' : 'Curved Bezier'} (Click to switch)`}
          >
            <Spline className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
            <span className="hidden xl:inline">
              {diagramRouteStyle === 'orthogonal' ? 'Elbow' : 'Curved'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleTidyLayout}
            className={`min-h-[30px] sm:min-h-0 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-all duration-200 ${
              darkMode
                ? 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
            }`}
            title="Auto-tidy diagram hierarchy & eliminate overlaps"
          >
            <LayoutGrid className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
            <span className="hidden 2xl:inline">Tidy</span>
          </button>

          <button
            type="button"
            onClick={() => fitViewToCanvas(1.05)}
            className={`min-h-[30px] sm:min-h-0 px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer transition-all duration-200 ${
              darkMode
                ? 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-slate-200'
                : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
            }`}
            title="Fit entire diagram / mindmap to viewport"
          >
            <Scan className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
            <span className="hidden 2xl:inline">Fit</span>
          </button>
        </div>

        {/* Right: Zoom Slider, Undo(1), Redo(2), Grid Snap(3), Export SVG(4), Clear(5), Fullscreen/Exit(6) — always pinned far top-right */}
        <div
          data-lenis-prevent-horizontal
          className="flex items-center gap-0.5 sm:gap-1 shrink-0 max-w-full overflow-x-auto no-scrollbar"
        >
          <div
            className={`flex items-center gap-0.5 sm:gap-1 rounded-lg border px-1 sm:px-1.5 py-0.5 text-[11px] font-mono mr-0.5 shrink-0 ${
              darkMode ? 'border-white/15 bg-slate-950/70 text-slate-200' : 'border-slate-200 bg-white text-slate-700'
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
              min={0.35}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => applyZoom(Number(e.target.value))}
              onPointerDown={(e) => e.stopPropagation()}
              className="hidden sm:block w-12 md:w-14 h-1 cursor-pointer rounded-full"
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
                  ? 'bg-white/12 text-white'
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
              setSelectedNodeIds([]);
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
          <div className={`w-px h-4 mx-0.5 shrink-0 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className={`p-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition cursor-pointer shrink-0 ${
              isFullscreen
                ? 'px-2 shadow-sm'
                : darkMode
                ? 'bg-white/[0.08] border-white/20 text-slate-100 hover:bg-white/[0.16] hover:text-white'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100 hover:text-slate-950'
            }`}
            style={
              isFullscreen
                ? {
                    backgroundColor: accentColor,
                    color: contrastOnAccent,
                    borderColor: isHighLumAccent
                      ? 'rgba(9, 13, 22, 0.35)'
                      : 'rgba(255, 255, 255, 0.35)',
                    boxShadow: `0 0 12px ${accentColor}45`,
                  }
                : undefined
            }
            title={isFullscreen ? 'Exit fullscreen (Esc)' : 'Open diagram in fullscreen studio'}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                <span>Exit</span>
              </>
            ) : (
              <Maximize2 className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive Dot-Grid Canvas: Left-click hold-drag selects nodes; Right-click drag (or 1-finger touch) pans */}
      <div
        ref={canvasRef}
        data-lenis-prevent="true"
        data-lenis-prevent-wheel="true"
        data-lenis-prevent-touch="true"
        tabIndex={0}
        onKeyDown={handleCanvasKeyDown}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onPointerDown={(e) => {
          const isTouchBgPan =
            e.pointerType !== 'mouse' && e.button === 0 && !arrowMode;
          if (e.button === 2 || e.button === 1 || e.altKey || isTouchBgPan) {
            if (e.button === 2) {
              e.preventDefault();
            }
            e.stopPropagation();
            e.currentTarget.focus({ preventScroll: true });
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            if (isTouchBgPan) {
              setSelectedNodeIds([]);
              setSelectedEdgeId(null);
              setEditingNodeId(null);
            }
            activePanCleanupRef.current?.();
            setRightPanActive(true);
            const dragState = {
              pointerId: e.pointerId,
              requireRmb: e.button === 2,
              startX: e.clientX,
              startY: e.clientY,
              origPanX: panRef.current.x,
              origPanY: panRef.current.y,
            };
            rightPanDragRef.current = dragState;

            const blockContextDuringPan = (ev: MouseEvent) => {
              ev.preventDefault();
              ev.stopPropagation();
            };

            const onWinMove = (ev: PointerEvent) => {
              if (!rightPanDragRef.current) return;
              if (rightPanDragRef.current.requireRmb && (ev.buttons & 2) === 0) {
                finishPan(ev.pointerId);
                return;
              }
              if (ev.pointerId !== dragState.pointerId) return;
              const nextPan = {
                x: dragState.origPanX + (ev.clientX - dragState.startX),
                y: dragState.origPanY + (ev.clientY - dragState.startY),
              };
              panRef.current = nextPan;
              if (panRafRef.current === null) {
                panRafRef.current = requestAnimationFrame(() => {
                  panRafRef.current = null;
                  applyLivePanTransform(panRef.current);
                });
              }
            };

            const finishPan = (evPointerId?: number) => {
              if (evPointerId !== undefined && evPointerId !== dragState.pointerId) return;
              cleanupPanListeners();
              if (panRafRef.current !== null) {
                cancelAnimationFrame(panRafRef.current);
                panRafRef.current = null;
                applyLivePanTransform(panRef.current);
              }
              try {
                if (canvasRef.current?.hasPointerCapture?.(dragState.pointerId)) {
                  canvasRef.current.releasePointerCapture(dragState.pointerId);
                }
              } catch {
                // ignore
              }
              rightPanDragRef.current = null;
              setRightPanActive(false);
              setPan(panRef.current);
            };

            const onWinUp = (ev: PointerEvent) => finishPan(ev.pointerId);

            const cleanupPanListeners = () => {
              window.removeEventListener('pointermove', onWinMove);
              window.removeEventListener('pointerup', onWinUp);
              window.removeEventListener('pointercancel', onWinUp);
              window.setTimeout(() => {
                window.removeEventListener('contextmenu', blockContextDuringPan, true);
              }, 60);
              if (activePanCleanupRef.current === cleanupPanListeners) {
                activePanCleanupRef.current = null;
              }
            };

            activePanCleanupRef.current = cleanupPanListeners;
            window.addEventListener('pointermove', onWinMove);
            window.addEventListener('pointerup', onWinUp);
            window.addEventListener('pointercancel', onWinUp);
            if (e.button === 2) {
              window.addEventListener('contextmenu', blockContextDuringPan, true);
            }
            return;
          }

          if (e.button !== 0) return;

          e.currentTarget.focus({ preventScroll: true });
          setSelectedEdgeId(null);
          setEditingNodeId(null);
          if (arrowMode) {
            setArrowFromId(null);
            setSelectedNodeIds([]);
            return;
          }

          // Left-click hold-drag on empty canvas initiates marquee rectangular multi-selection
          const rect = e.currentTarget.getBoundingClientRect();
          const z = zoomRef.current || 1;
          const wx = (e.clientX - rect.left - panRef.current.x) / z;
          const wy = (e.clientY - rect.top - panRef.current.y) / z;

          const baseSel = e.shiftKey ? [...selectedIdsRef.current] : [];
          if (!e.shiftKey) {
            setSelectedNodeIds([]);
          }

          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }

          activeMarqueeCleanupRef.current?.();
          const mState = {
            pointerId: e.pointerId,
            startWorldX: wx,
            startWorldY: wy,
            additive: e.shiftKey,
            initialSelection: baseSel,
            moved: false,
          };
          marqueeDragRef.current = mState;

          const onMarqueeMove = (ev: PointerEvent) => {
            if (!marqueeDragRef.current || ev.pointerId !== mState.pointerId) return;
            const el = canvasRef.current;
            if (!el) return;
            const r = el.getBoundingClientRect();
            const curZ = zoomRef.current || 1;
            const curWx = (ev.clientX - r.left - panRef.current.x) / curZ;
            const curWy = (ev.clientY - r.top - panRef.current.y) / curZ;
            if (!mState.moved && Math.hypot(curWx - mState.startWorldX, curWy - mState.startWorldY) * curZ < 4) {
              return;
            }
            mState.moved = true;
            const minX = Math.min(mState.startWorldX, curWx);
            const maxX = Math.max(mState.startWorldX, curWx);
            const minY = Math.min(mState.startWorldY, curWy);
            const maxY = Math.max(mState.startWorldY, curWy);
            setMarqueeBox({ x1: minX, y1: minY, x2: maxX, y2: maxY });

            const hitIds = dataRef.current.nodes
              .filter(
                (n) => n.x + n.w >= minX && n.x <= maxX && n.y + n.h >= minY && n.y <= maxY
              )
              .map((n) => n.id);
            const combined = mState.additive
              ? Array.from(new Set([...mState.initialSelection, ...hitIds]))
              : hitIds;
            setSelectedNodeIds(combined);
          };

          const cleanupMarquee = () => {
            window.removeEventListener('pointermove', onMarqueeMove);
            window.removeEventListener('pointerup', onMarqueeUp);
            window.removeEventListener('pointercancel', onMarqueeUp);
            if (activeMarqueeCleanupRef.current === cleanupMarquee) {
              activeMarqueeCleanupRef.current = null;
            }
          };

          const onMarqueeUp = (ev: PointerEvent) => {
            if (ev.pointerId !== mState.pointerId) return;
            cleanupMarquee();
            try {
              if (canvasRef.current?.hasPointerCapture?.(mState.pointerId)) {
                canvasRef.current.releasePointerCapture(mState.pointerId);
              }
            } catch {
              // ignore
            }
            marqueeDragRef.current = null;
            setMarqueeBox(null);
          };

          activeMarqueeCleanupRef.current = cleanupMarquee;
          window.addEventListener('pointermove', onMarqueeMove);
          window.addEventListener('pointerup', onMarqueeUp);
          window.addEventListener('pointercancel', onMarqueeUp);
        }}
        className={`group/canvas relative w-full overflow-hidden outline-none touch-none ${
          !isFullscreen && !fillContainer ? 'max-h-[58dvh] sm:max-h-none' : ''
        } ${
          arrowMode ? 'cursor-crosshair' : 'cursor-default'
        }`}
        style={{
          height: isFullscreen || fillContainer ? undefined : `${canvasHeight}px`,
          flex: isFullscreen || fillContainer ? '1 1 auto' : undefined,
          backgroundColor: canvasBg,
          contain: 'layout style paint',
        }}
      >
        {/* GPU-composited tiling dot-grid layer */}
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
              Place shapes above, drag from any block's 12 edge site dots to connect, or hold-drag left click to multi-select.
            </p>
          </div>
        )}

        {/* World Pan Container */}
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
          {/* SVG Layer: Color-Coded Distributed Connectors + Halo Crossings + Port Anchors */}
          <svg width="1" height="1" className="absolute left-0 top-0 pointer-events-none z-10 overflow-visible">
            <defs>
              {palette.map((tok) => {
                const col = darkMode ? tok.darkStroke : tok.lightStroke;
                return (
                  <React.Fragment key={tok.id}>
                    <marker
                      id={`${markerIdBase}-end-${tok.id}`}
                      viewBox="0 0 10 10"
                      refX="8.4"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1.4 L 9.2 5 L 0 8.6 z" fill={col} />
                    </marker>
                    <marker
                      id={`${markerIdBase}-start-${tok.id}`}
                      viewBox="0 0 10 10"
                      refX="1.6"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto"
                    >
                      <path d="M 10 1.4 L 0.8 5 L 10 8.6 z" fill={col} />
                    </marker>
                  </React.Fragment>
                );
              })}
              <marker
                id={`${markerIdBase}-end`}
                viewBox="0 0 10 10"
                refX="8.4"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.4 L 9.2 5 L 0 8.6 z" fill={defaultEdgeStroke} />
              </marker>
              <marker
                id={`${markerIdBase}-end-active`}
                viewBox="0 0 10 10"
                refX="8.4"
                refY="5"
                markerWidth="6.8"
                markerHeight="6.8"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.4 L 9.2 5 L 0 8.6 z" fill={accentColor} />
              </marker>
              <marker
                id={`${markerIdBase}-start`}
                viewBox="0 0 10 10"
                refX="1.6"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M 10 1.4 L 0.8 5 L 10 8.6 z" fill={defaultEdgeStroke} />
              </marker>
              <marker
                id={`${markerIdBase}-start-active`}
                viewBox="0 0 10 10"
                refX="1.6"
                refY="5"
                markerWidth="6.8"
                markerHeight="6.8"
                orient="auto"
              >
                <path d="M 10 1.4 L 0.8 5 L 10 8.6 z" fill={accentColor} />
              </marker>
            </defs>

            {activeData.edges.map((edge) => {
              const fromNode = nodeMap.get(edge.from);
              const toNode = nodeMap.get(edge.to);
              if (!fromNode || !toNode) return null;

              const spec = resolvedEdges.get(edge.id);
              const best = chooseBestPorts(fromNode, toNode);
              const fp = spec?.fp || edge.fromPort || best.fromPort;
              const tp = spec?.tp || edge.toPort || best.toPort;
              const p1 = getPortPoint(fromNode, fp, spec?.fromOffset ?? edge.fromOffset ?? 0.5);
              const p2 = getPortPoint(toNode, tp, spec?.toOffset ?? edge.toOffset ?? 0.5);
              const style = edge.routeStyle || diagramRouteStyle;
              const { d, midX, midY } = buildEdgePath(
                p1,
                p2,
                fp,
                tp,
                style,
                spec?.laneShift || 0
              );

              // Match each link's visual identity cleanly to its branch/track color
              const branchColorId =
                toNode.color && toNode.color !== 'slate'
                  ? toNode.color
                  : fromNode.color && fromNode.color !== 'slate'
                  ? fromNode.color
                  : undefined;
              const branchToken = branchColorId ? getToken(branchColorId) : undefined;
              const baseStrokeColor = branchToken
                ? darkMode
                  ? branchToken.darkStroke
                  : branchToken.lightStroke
                : defaultEdgeStroke;

              const isSelected = selectedEdgeId === edge.id;
              const isHovered = hoveredEdgeId === edge.id;
              const touchesSelectedNode =
                selectedIdSet.has(edge.from) || selectedIdSet.has(edge.to);
              const active = isSelected || isHovered || touchesSelectedNode;
              const strokeColor = isSelected || isHovered ? accentColor : baseStrokeColor;
              const markerSuffix =
                isSelected || isHovered
                  ? '-active'
                  : branchToken
                  ? `-${branchToken.id}`
                  : '';

              return (
                <g key={edge.id}>
                  {/* Wide transparent hit area so clicking connectors is effortless */}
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
                      setSelectedNodeIds([]);
                      setEditingNodeId(null);
                    }}
                  />
                  {/* Canvas-matched under-stroke halo keeps crossings razor-sharp */}
                  <path
                    d={d}
                    fill="none"
                    stroke={canvasBg}
                    strokeOpacity={0.94}
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                  {/* Soft glow when selected */}
                  {isSelected && (
                    <path
                      d={d}
                      fill="none"
                      stroke={accentColor}
                      strokeOpacity={0.3}
                      strokeWidth={8}
                      strokeLinecap="round"
                    />
                  )}
                  {/* Primary Distinct Connector Path */}
                  <path
                    d={d}
                    fill="none"
                    stroke={strokeColor}
                    strokeOpacity={active ? 1 : 0.88}
                    strokeWidth={active ? 2.7 : 2.15}
                    strokeDasharray={edge.dashed ? '6 4' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    markerEnd={
                      edge.arrowEnd !== false
                        ? `url(#${markerIdBase}-end${markerSuffix})`
                        : undefined
                    }
                    markerStart={
                      edge.arrowStart
                        ? `url(#${markerIdBase}-start${markerSuffix})`
                        : undefined
                    }
                  />
                  {/* Crisp endpoint anchor dot at source port for instant traceability */}
                  <circle
                    cx={p1.x}
                    cy={p1.y}
                    r={active ? 3.2 : 2.6}
                    fill={strokeColor}
                  />
                  {edge.arrowEnd === false && (
                    <circle
                      cx={p2.x}
                      cy={p2.y}
                      r={active ? 3.2 : 2.6}
                      fill={strokeColor}
                    />
                  )}
                  {/* Optional Edge Label */}
                  {edge.label && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      <rect
                        x={-Math.max(20, edge.label.length * 3.8 + 10)}
                        y={-11}
                        width={Math.max(40, edge.label.length * 7.6 + 20)}
                        height={20}
                        rx={6}
                        fill={darkMode ? 'rgba(11, 16, 32, 0.94)' : 'rgba(255, 255, 255, 0.96)'}
                        stroke={active ? accentColor : darkMode ? 'rgba(255,255,255,0.16)' : 'rgba(148,163,184,0.45)'}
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
                strokeWidth={2.3}
                strokeDasharray="5 4"
                strokeLinecap="round"
                markerEnd={`url(#${markerIdBase}-end-active)`}
              />
            )}
          </svg>

          {/* Nodes Layer */}
          {activeData.nodes.map((node) => {
            const tok = getToken(node.color);
            const isSelected = selectedIdSet.has(node.id);
            const isSingleSelected = isSelected && selectedNodeIds.length === 1;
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
                  setSelectedNodeIds([node.id]);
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

                {/* Multiple Connection Sites Along All 4 Block Sides (3 sites per side) */}
                {(showPorts || isArrowSource) &&
                  (['top', 'right', 'bottom', 'left'] as DiagramPortSide[]).flatMap((side) => {
                    const edgeLen = side === 'top' || side === 'bottom' ? node.w : node.h;
                    const sites = edgeLen >= 42 ? PORT_SITES : [0.5];
                    return sites.map((off) => {
                      const pt = getPortPoint(node, side, off);
                      const localX = pt.x - node.x;
                      const localY = pt.y - node.y;
                      const isSnappedSite =
                        isDropTarget &&
                        dragConnect?.hoverTargetPort === side &&
                        Math.abs((dragConnect?.hoverTargetOffset ?? 0.5) - off) < 0.05;

                      return (
                        <button
                          key={`${side}-${off}`}
                          type="button"
                          onPointerDown={(e) => handlePortPointerDown(e, node, side, off)}
                          title="Drag from this connection site to link to any block site"
                          className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 z-30 cursor-crosshair touch-none transition-transform duration-150 hover:scale-135 ${
                            isSnappedSite ? 'w-3.5 h-3.5 scale-125' : 'w-2.5 h-2.5 sm:w-2.5 sm:h-2.5'
                          }`}
                          style={{
                            left: localX,
                            top: localY,
                            backgroundColor: isSnappedSite
                              ? accentColor
                              : darkMode
                              ? '#0f172a'
                              : '#ffffff',
                            borderColor: accentColor,
                            boxShadow: isSnappedSite
                              ? `0 0 12px ${accentColor}`
                              : `0 0 6px ${accentColor}70`,
                          }}
                        />
                      );
                    });
                  })}

                {/* Corner Resize Handle when single node selected */}
                {isSingleSelected && !isEditing && (
                  <div
                    onPointerDown={(e) => handleResizeNodeDown(e, node)}
                    title="Drag to resize shape"
                    className="absolute -right-2 -bottom-2 sm:-right-1.5 sm:-bottom-1.5 w-4 h-4 sm:w-3.5 sm:h-3.5 rounded-sm border cursor-nwse-resize touch-none z-30 transition-transform hover:scale-125"
                    style={{
                      backgroundColor: accentColor,
                      borderColor: isHighLumAccent ? '#090d16' : '#ffffff',
                      boxShadow: `0 0 8px ${accentColor}80`,
                    }}
                  />
                )}
              </div>
            );
          })}

          {/* Rectangular Marquee Selection Box (in World Space) */}
          {marqueeBox && (
            <div
              aria-hidden="true"
              className="absolute pointer-events-none z-40 rounded-md"
              style={{
                left: marqueeBox.x1,
                top: marqueeBox.y1,
                width: Math.max(1, marqueeBox.x2 - marqueeBox.x1),
                height: Math.max(1, marqueeBox.y2 - marqueeBox.y1),
                border: `1.5px solid ${accentColor}`,
                backgroundColor: `${accentColor}1c`,
                boxShadow: `inset 0 0 0 1px ${accentColor}30`,
              }}
            />
          )}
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
            title="Reset diagram view & zoom to 100%"
          >
            <RotateCcw className="w-3 h-3" style={{ color: accentColor }} />
            <span>Reset View</span>
          </button>
        )}

        {/* Contextual Floating Inspector Bar (Single Node, Multi-Selection Group, or Edge) */}
        <AnimatePresence>
          {(selectedNode || selectedNodeIds.length > 1 || selectedEdge) && (
            <motion.div
              key={
                selectedNodeIds.length > 1
                  ? 'insp-multi-nodes'
                  : selectedNode
                  ? `insp-node-${selectedNode.id}`
                  : `insp-edge-${selectedEdge?.id}`
              }
              initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: 8, filter: 'blur(3px)' }}
              transition={{ duration: 0.24, ease: FLOW_EASE }}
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
                {/* Single Node Inspector */}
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
                              ? 'shadow-xs'
                              : darkMode
                              ? 'text-slate-400 hover:text-white hover:bg-white/10'
                              : 'text-slate-500 hover:text-slate-900 hover:bg-black/5'
                          }`}
                          style={
                            selectedNode.shape === s.type
                              ? { backgroundColor: accentColor, color: contrastOnAccent }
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
                      onClick={() => handleAddBranchNode(selectedNode.id)}
                      className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer shrink-0 ${
                        darkMode
                          ? 'bg-white/[0.06] hover:bg-white/12 border-white/15 text-slate-100'
                          : 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-800'
                      }`}
                      title="Add connected mindmap child branch (Tab)"
                    >
                      <GitBranch className="w-3 h-3" style={{ color: accentColor }} />
                      <span>+ Branch</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditingNodeId(selectedNode.id)}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Edit label (Enter)"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDuplicateSelectedNodes}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Duplicate shape (Ctrl+D)"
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

                {/* Multi-Selection Group Inspector */}
                {!selectedNode && selectedNodeIds.length > 1 && (
                  <>
                    <span
                      className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-lg border shrink-0 ${
                        darkMode
                          ? 'bg-white/10 border-white/15 text-slate-100'
                          : 'bg-slate-100 border-slate-300 text-slate-800'
                      }`}
                    >
                      {selectedNodeIds.length} selected
                    </span>

                    {/* Batch Recolor Swatches */}
                    <div className="flex items-center gap-1 shrink-0">
                      {palette.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            commitChange({
                              ...safeData,
                              nodes: safeData.nodes.map((n) =>
                                selectedIdSet.has(n.id) ? { ...n, color: c.id } : n
                              ),
                            })
                          }
                          title={`Recolor ${selectedNodeIds.length} selected to ${c.label}`}
                          className="w-3.5 h-3.5 rounded-full cursor-pointer transition-transform hover:scale-115"
                          style={{ backgroundColor: c.swatch }}
                        />
                      ))}
                    </div>

                    <div className={`w-px h-4 shrink-0 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />

                    {/* Align & Distribute */}
                    <button
                      type="button"
                      onClick={() => handleAlignSelected('left')}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Align Left"
                    >
                      <AlignStartVertical className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAlignSelected('centerX')}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Align Center Horizontal"
                    >
                      <AlignCenterVertical className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAlignSelected('top')}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Align Top"
                    >
                      <AlignStartHorizontal className="w-3.5 h-3.5" />
                    </button>
                    {selectedNodeIds.length >= 3 && (
                      <button
                        type="button"
                        onClick={() => handleAlignSelected('distributeY')}
                        className={`px-1.5 py-0.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                          darkMode
                            ? 'border-white/12 text-slate-300 hover:bg-white/10'
                            : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                        title="Distribute evenly vertically"
                      >
                        Space Y
                      </button>
                    )}

                    <div className={`w-px h-4 shrink-0 ${darkMode ? 'bg-white/12' : 'bg-slate-200'}`} />

                    <button
                      type="button"
                      onClick={handleDuplicateSelectedNodes}
                      className={`p-1 rounded-lg transition cursor-pointer shrink-0 ${
                        darkMode ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-black/5 text-slate-600'
                      }`}
                      title="Duplicate selected group (Ctrl+D)"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteSelected}
                      className="p-1 rounded-lg transition cursor-pointer shrink-0 text-rose-400 hover:bg-rose-500/20"
                      title="Delete selected group (Del)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}

                {/* Edge Inspector */}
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
                      placeholder="Connector label..."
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
                          edges: safeData.edges.map((ed) => {
                            if (ed.id !== selectedEdge.id) return ed;
                            const cur = ed.routeStyle || diagramRouteStyle;
                            return { ...ed, routeStyle: cur === 'orthogonal' ? 'bezier' : 'orthogonal' };
                          }),
                        })
                      }
                      className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer shrink-0 whitespace-nowrap ${
                        darkMode
                          ? 'border-white/15 text-slate-200 hover:bg-white/10'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Toggle connector routing (Elbow vs Curved)"
                    >
                      {(selectedEdge.routeStyle || diagramRouteStyle) === 'orthogonal' ? 'Elbow' : 'Curved'}
                    </button>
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
                      title="Toggle dashed connector"
                    >
                      {selectedEdge.dashed ? 'Dashed' : 'Solid'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitChange({
                          ...safeData,
                          edges: safeData.edges.map((ed) =>
                            ed.id === selectedEdge.id
                              ? {
                                  ...ed,
                                  from: ed.to,
                                  to: ed.from,
                                  fromPort: ed.toPort,
                                  toPort: ed.fromPort,
                                  fromOffset: ed.toOffset,
                                  toOffset: ed.fromOffset,
                                }
                              : ed
                          ),
                        })
                      }
                      className={`p-1 rounded-lg border transition cursor-pointer shrink-0 ${
                        darkMode
                          ? 'border-white/10 text-slate-200 hover:bg-white/10'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                      title="Flip connector direction"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitChange({
                          ...safeData,
                          edges: safeData.edges.map((ed) => {
                            if (ed.id !== selectedEdge.id) return ed;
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
                      title="Delete connector (Del)"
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

      {/* Subtle Bottom Canvas Resize Grip (hidden in fullscreen or fillContainer mode) */}
      {!isFullscreen && !fillContainer && (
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
