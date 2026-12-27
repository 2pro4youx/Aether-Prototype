import React from 'react';
import { Mic } from 'lucide-react';
import { motion } from 'motion/react';

interface VoiceMicWaveformButtonProps {
  darkMode: boolean;
  shape?: 'pill' | 'rounded';
  size?: 'xs' | 'sm';
  className?: string;
}

const WAVEFORM_BARS = [
  { keyframes: [0.35, 0.85, 0.4, 0.95, 0.35], duration: 2.4, delay: 0 },
  { keyframes: [0.6, 1, 0.35, 0.8, 0.6], duration: 2.9, delay: 0.35 },
  { keyframes: [0.4, 0.9, 0.55, 1, 0.4], duration: 2.6, delay: 0.7 },
  { keyframes: [0.3, 0.75, 0.45, 0.88, 0.3], duration: 3.1, delay: 0.2 },
];

export const VoiceMicWaveformButton: React.FC<VoiceMicWaveformButtonProps> = ({
  darkMode,
  shape = 'pill',
  size = 'xs',
  className = '',
}) => {
  const shapeClass = shape === 'pill' ? 'rounded-full' : 'rounded-lg';
  const sizeClass = size === 'sm' ? 'h-7 px-2 gap-1' : 'h-6 px-1.5 gap-1';

  return (
    <button
      type="button"
      disabled
      aria-disabled="true"
      title="Voice input coming soon"
      aria-label="Voice input coming soon (disabled)"
      className={`inline-flex items-center justify-center border shrink-0 select-none cursor-not-allowed transition-colors ${shapeClass} ${sizeClass} ${
        darkMode
          ? 'bg-white/[0.04] border-white/10 text-slate-500 opacity-60'
          : 'bg-slate-200/60 border-slate-300/75 text-slate-400 opacity-65'
      } ${className}`}
    >
      <Mic className="w-3 h-3 shrink-0" />
      <span className="inline-flex items-center gap-[1.5px] h-2.5" aria-hidden="true">
        {WAVEFORM_BARS.map((bar, index) => (
          <motion.span
            key={index}
            className="w-[1.5px] h-full rounded-full bg-current origin-center"
            animate={{ scaleY: bar.keyframes }}
            transition={{
              duration: bar.duration,
              delay: bar.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}
      </span>
    </button>
  );
};
