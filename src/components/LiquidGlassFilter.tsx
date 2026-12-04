import React from 'react';

/**
 * Liquid Glass SVG Filter (No-op for iGPU performance)
 * Heavy multi-stage SVG feDisplacementMap + feGaussianBlur filters force CPU-bound
 * readbacks on integrated GPUs (e.g. Intel UHD i3-1115G4). Modern GPU-composited
 * CSS specular glass surfaces render the same frosted refraction cleanly at 60–120 FPS.
 */
export const LiquidGlassSvgFilter: React.FC = () => null;
