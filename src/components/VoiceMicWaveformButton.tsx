import React from 'react';

interface VoiceMicWaveformButtonProps {
  darkMode: boolean;
  shape?: 'pill' | 'rounded';
  size?: 'xs' | 'sm';
  className?: string;
}

const WAVEFORM_BARS = [
  { duration: '2.4s', delay: '0s', restScale: 0.42 },
  { duration: '2.9s', delay: '-0.7s', restScale: 0.86 },
  { duration: '2.6s', delay: '-1.3s', restScale: 0.62 },
  { duration: '3.1s', delay: '-0.4s', restScale: 0.48 },
];

export const VoiceMicWaveformButton: React.FC<VoiceMicWaveformButtonProps> = React.memo(({
  darkMode,
  shape = 'pill',
  size = 'xs',
  className = '',
}) => {
  const shapeClass = shape === 'pill' ? 'rounded-full' : 'rounded-lg md:rounded-xl';
  const sizeClass = size === 'sm' ? 'w-7 h-7' : 'w-6 h-6';

  return (
    <button
      type="button"
      disabled
      aria-disabled="true"
      title="Voice input coming soon"
      aria-label="Voice input coming soon (disabled)"
      className={`voice-mic-trigger inline-flex items-center justify-center border shrink-0 select-none cursor-not-allowed transition-colors ${shapeClass} ${sizeClass} ${
        darkMode
          ? 'bg-white/[0.04] border-white/10 text-slate-500 opacity-60'
          : 'bg-slate-200/60 border-slate-300/75 text-slate-400 opacity-65'
      } ${className}`}
    >
      <span className="inline-flex items-center justify-center gap-[1.5px] h-2.5" aria-hidden="true">
        {WAVEFORM_BARS.map((bar, index) => (
          <span
            key={index}
            className="voice-waveform-bar w-[1.5px] h-full rounded-full bg-current"
            style={
              {
                '--wave-dur': bar.duration,
                '--wave-delay': bar.delay,
                '--wave-rest': String(bar.restScale),
              } as React.CSSProperties
            }
          />
        ))}
      </span>
    </button>
  );
});
