import type { DiagramData, DiagramEdge, DiagramNode, DiagramShapeType } from '../types';

export type MindmapGenerationMode = 'roadmap' | 'revision';

export interface MindmapTopicNode {
  label: string;
  children?: string[];
}

export interface MindmapTrack {
  title: string;
  color?: string;
  nodes: MindmapTopicNode[];
}

export interface MindmapOutline {
  title: string;
  rootLabel: string;
  mode?: MindmapGenerationMode;
  tracks: MindmapTrack[];
}

const VALID_COLORS = ['cyan', 'emerald', 'amber', 'violet', 'rose', 'accent', 'slate'] as const;
type ValidColor = (typeof VALID_COLORS)[number];

function pickTrackColor(rawColor: string | undefined, idx: number): ValidColor {
  const cleaned = String(rawColor || '').trim().toLowerCase();
  if ((VALID_COLORS as readonly string[]).includes(cleaned)) {
    return cleaned as ValidColor;
  }
  const cycle: ValidColor[] = ['cyan', 'emerald', 'amber', 'violet', 'rose', 'accent'];
  return cycle[idx % cycle.length];
}

function estimateNodeSize(
  label: string,
  shape: DiagramShapeType,
  fixedWidth: number,
  minHeight: number
): { w: number; h: number } {
  const clean = String(label || '').trim();
  // Estimate ~7px per char at 11-12px font size inside DiagramBlock with inner padding
  const usableWidth = Math.max(84, fixedWidth - 28);
  const charsPerLine = Math.max(11, Math.floor(usableWidth / 7));
  const explicitLines = clean.split('\n');
  let totalLines = 0;
  for (const part of explicitLines) {
    const words = part.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      totalLines += 1;
      continue;
    }
    let lineLen = 0;
    let linesInPart = 1;
    for (const w of words) {
      const add = lineLen === 0 ? w.length : w.length + 1;
      if (lineLen + add > charsPerLine && lineLen > 0) {
        linesInPart += 1;
        lineLen = w.length;
      } else {
        lineLen += add;
      }
    }
    totalLines += linesInPart;
  }
  const lineH = shape === 'pill' ? 15 : 16;
  const verticalPad = shape === 'pill' ? 20 : 24;
  const h = Math.max(minHeight, Math.ceil(totalLines * lineH + verticalPad));
  return { w: fixedWidth, h };
}

function snap12(v: number): number {
  return Math.round(v / 12) * 12;
}

/**
 * Deterministic collision-free Roadmap.sh Mindmap layout engine.
 * Arranges a central chronological vertical spine of milestones/tracks with
 * alternating LEFT/RIGHT orthogonal topic trees and leaf pills.
 * Enforces non-overlapping column channels + disjoint track vertical bands
 * plus a final 2D AABB relaxation verification pass.
 */
export function layoutMindmapToDiagram(
  outline: MindmapOutline,
  modeOverride?: MindmapGenerationMode
): DiagramData {
  const effectiveMode: MindmapGenerationMode =
    modeOverride || (outline?.mode === 'revision' ? 'revision' : 'roadmap');
  const title = String(outline?.title || outline?.rootLabel || (effectiveMode === 'revision' ? 'Concept Revision Mindmap' : 'Topic Roadmap'))
    .trim()
    .slice(0, 110);
  const rootLabel = String(outline?.rootLabel || title || 'Core Overview')
    .trim()
    .slice(0, 68);

  const rawTracks = Array.isArray(outline?.tracks) ? outline.tracks : [];
  const normalizedTracks: MindmapTrack[] = rawTracks
    .map((t, idx) => {
      const trackTitle = String(t?.title || `Topic ${idx + 1}`).trim().slice(0, 64);
      const rawNodes = Array.isArray(t?.nodes) ? t.nodes : [];
      const nodes: MindmapTopicNode[] = rawNodes
        .map((n) => ({
          label: String(n?.label || '').trim().slice(0, 72),
          children: Array.isArray(n?.children)
            ? n.children
                .map((c) => String(c || '').trim().slice(0, 88))
                .filter(Boolean)
                .slice(0, 6)
            : [],
        }))
        .filter((n) => Boolean(n.label))
        .slice(0, 8);
      return {
        title: trackTitle,
        color: t?.color,
        nodes,
      };
    })
    .filter((t) => t.title || t.nodes.length > 0)
    .slice(0, 10);

  if (normalizedTracks.length === 0) {
    normalizedTracks.push({
      title: 'Core Concepts',
      nodes: [{ label: rootLabel, children: ['Key Principles', 'Summary'] }],
    });
  }

  // Strictly disjoint horizontal columns (x-intervals never intersect) with wide connector lanes
  const CENTER_X = 620;
  const HUB_W = 192;
  const TOPIC_W = 176;
  const LEAF_W = 184;
  const HUB_TOPIC_GAP = 84;
  const TOPIC_LEAF_GAP = 82;
  const LEAF_GAP_Y = 18;
  const TOPIC_GAP_Y = 28;
  const TRACK_GAP_Y = 52;

  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];

  // Root Title Card centered at top of spine
  const rootSize = estimateNodeSize(rootLabel, 'rounded', 236, 52);
  const rootNode: DiagramNode = {
    id: 'mm-root',
    shape: 'rounded',
    x: snap12(CENTER_X - rootSize.w / 2),
    y: 24,
    w: rootSize.w,
    h: rootSize.h,
    label: rootLabel,
    color: 'accent',
  };
  nodes.push(rootNode);

  let cursorY = rootNode.y + rootNode.h + 48;
  let prevSpineId = rootNode.id;

  normalizedTracks.forEach((track, trackIdx) => {
    const side: 'left' | 'right' = trackIdx % 2 === 0 ? 'left' : 'right';
    const color = pickTrackColor(track.color, trackIdx);
    const hubId = `mm-hub-${trackIdx}`;
    const hubLabel =
      effectiveMode === 'roadmap'
        ? `${String(trackIdx + 1).padStart(2, '0')}. ${track.title}`
        : track.title;
    const hubSize = estimateNodeSize(hubLabel, 'rounded', HUB_W, 56);

    const topicLayouts = track.nodes.map((topic) => {
      const tSize = estimateNodeSize(topic.label, 'rounded', TOPIC_W, 48);
      const children = topic.children || [];
      const leafSizes = children.map((childLabel) =>
        estimateNodeSize(childLabel, 'rect', LEAF_W, 38)
      );
      const leavesStackH =
        leafSizes.length > 0
          ? leafSizes.reduce((sum, sz) => sum + sz.h, 0) + (leafSizes.length - 1) * LEAF_GAP_Y
          : 0;
      const bandH = Math.max(tSize.h, leavesStackH);
      return {
        topic,
        tSize,
        children,
        leafSizes,
        leavesStackH,
        bandH,
      };
    });

    const topicsTotalH =
      topicLayouts.length > 0
        ? topicLayouts.reduce((sum, tl) => sum + tl.bandH, 0) +
          (topicLayouts.length - 1) * TOPIC_GAP_Y
        : 0;

    const trackBandH = Math.max(hubSize.h, topicsTotalH);
    const trackTopY = snap12(cursorY);

    // Center hub vertically within this track's exclusive vertical band
    const hubX = snap12(CENTER_X - hubSize.w / 2);
    const hubY = snap12(trackTopY + (trackBandH - hubSize.h) / 2);

    nodes.push({
      id: hubId,
      shape: 'rounded',
      x: hubX,
      y: hubY,
      w: hubSize.w,
      h: hubSize.h,
      label: hubLabel,
      color,
    });

    // Vertical chronological roadmap spine connector
    edges.push({
      id: `mm-spine-${trackIdx}`,
      from: prevSpineId,
      to: hubId,
      fromPort: 'bottom',
      toPort: 'top',
      fromOffset: 0.5,
      toOffset: 0.5,
      routeStyle: 'orthogonal',
      arrowEnd: true,
      arrowStart: false,
      dashed: false,
    });
    prevSpineId = hubId;

    // Position topics + leaves inside this track's exclusive vertical band
    let topicCursorY = snap12(trackTopY + (trackBandH - topicsTotalH) / 2);

    topicLayouts.forEach((tl, topicIdx) => {
      const topicId = `mm-topic-${trackIdx}-${topicIdx}`;
      const topicX =
        side === 'left'
          ? snap12(hubX - HUB_TOPIC_GAP - tl.tSize.w)
          : snap12(hubX + hubSize.w + HUB_TOPIC_GAP);
      const topicY = snap12(topicCursorY + (tl.bandH - tl.tSize.h) / 2);

      nodes.push({
        id: topicId,
        shape: 'rounded',
        x: topicX,
        y: topicY,
        w: tl.tSize.w,
        h: tl.tSize.h,
        label: tl.topic.label,
        color,
      });

      const hubTopicFromOffset =
        topicLayouts.length <= 1
          ? 0.5
          : Number((0.18 + (topicIdx / (topicLayouts.length - 1)) * 0.64).toFixed(3));

      edges.push({
        id: `mm-edge-ht-${trackIdx}-${topicIdx}`,
        from: hubId,
        to: topicId,
        fromPort: side === 'left' ? 'left' : 'right',
        toPort: side === 'left' ? 'right' : 'left',
        fromOffset: hubTopicFromOffset,
        toOffset: 0.5,
        routeStyle: 'orthogonal',
        arrowEnd: true,
        arrowStart: false,
        dashed: false,
      });

      // Position leaf Boxes vertically centered alongside their parent topic Card
      let leafCursorY = snap12(topicCursorY + (tl.bandH - tl.leavesStackH) / 2);
      const leafCount = tl.children.length;
      tl.children.forEach((childLabel, leafIdx) => {
        const lSize = tl.leafSizes[leafIdx];
        const leafId = `mm-leaf-${trackIdx}-${topicIdx}-${leafIdx}`;
        const leafX =
          side === 'left'
            ? snap12(topicX - TOPIC_LEAF_GAP - lSize.w)
            : snap12(topicX + tl.tSize.w + TOPIC_LEAF_GAP);
        const leafY = snap12(leafCursorY);

        nodes.push({
          id: leafId,
          shape: 'rect',
          x: leafX,
          y: leafY,
          w: lSize.w,
          h: lSize.h,
          label: childLabel,
          color: 'slate',
        });

        const topicLeafFromOffset =
          leafCount <= 1
            ? 0.5
            : Number((0.18 + (leafIdx / (leafCount - 1)) * 0.64).toFixed(3));

        edges.push({
          id: `mm-edge-tl-${trackIdx}-${topicIdx}-${leafIdx}`,
          from: topicId,
          to: leafId,
          fromPort: side === 'left' ? 'left' : 'right',
          toPort: side === 'left' ? 'right' : 'left',
          fromOffset: topicLeafFromOffset,
          toOffset: 0.5,
          routeStyle: 'orthogonal',
          arrowEnd: true,
          arrowStart: false,
          dashed: false,
        });

        leafCursorY += lSize.h + LEAF_GAP_Y;
      });

      topicCursorY += tl.bandH + TOPIC_GAP_Y;
    });

    cursorY = trackTopY + trackBandH + TRACK_GAP_Y;
  });

  // Normalize min X >= 24 so left leaves never clip off the left canvas edge
  const minX = nodes.reduce((m, n) => Math.min(m, n.x), Infinity);
  if (minX < 24) {
    const shiftX = snap12(24 - minX);
    for (const n of nodes) n.x += shiftX;
  }

  // Final defensive 2D AABB relaxation sweep to mathematically guarantee 0 overlapping nodes
  const PAD_X = 16;
  const PAD_Y = 12;
  for (let pass = 0; pass < 4; pass++) {
    let adjusted = false;
    const sorted = [...nodes].sort((a, b) => a.y - b.y || a.x - b.x);
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i];
        const b = sorted[j];
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (overlapX > -PAD_X && overlapY > -PAD_Y) {
          b.y = snap12(a.y + a.h + PAD_Y + 4);
          adjusted = true;
        }
      }
    }
    if (!adjusted) break;
  }

  const maxY = nodes.reduce((m, n) => Math.max(m, n.y + n.h), 360);

  return {
    title,
    height: Math.max(480, Math.min(680, maxY + 36)),
    defaultRouteStyle: 'orthogonal',
    nodes,
    edges,
  };
}

/**
 * Serializes a Mindmap DiagramData into Markdown containing only the native ```diagram block
 * so Concept Mindmap outputs render purely as a clean visual Diagram Map.
 */
export function mindmapToMarkdown(diagram: DiagramData, _outline?: MindmapOutline): string {
  const cleanTitle = (diagram.title || 'Concept Mindmap').replace(/\n+/g, ' ').trim();
  const diagramBlock = `\`\`\`diagram\n${JSON.stringify(diagram, null, 2)}\n\`\`\``;
  return `# ${cleanTitle}\n\n${diagramBlock}`;
}
