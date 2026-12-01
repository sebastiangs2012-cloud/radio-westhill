import { useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { clampKnobValue, valueToKnobAngle } from '../utils/jukeboxLogic';

interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  accentColor?: 'amber' | 'teal' | 'magenta';
  onChange: (nextValue: number) => void;
}

export function RotaryKnob({
  label,
  value,
  min,
  max,
  step = 5,
  unit = '',
  accentColor = 'amber',
  onChange,
}: RotaryKnobProps) {
  const dragStartRef = useRef<{ y: number; startValue: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const angle = valueToKnobAngle(value, min, max);
  const ratio = max > min ? (clampKnobValue(value, min, max) - min) / (max - min) : 0;

  const accentHex =
    accentColor === 'teal' ? '#2CE6C8' : accentColor === 'magenta' ? '#FF2E7E' : '#FF9E2C';

  const commit = (raw: number) => {
    const stepped = Math.round(raw / step) * step;
    onChange(clampKnobValue(stepped, min, max));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = { y: e.clientY, startValue: value };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const deltaY = dragStartRef.current.y - e.clientY;
    const range = max - min;
    const deltaVal = (deltaY / 110) * range;
    commit(dragStartRef.current.startValue + deltaVal);
  };

  const handlePointerUp = () => {
    dragStartRef.current = null;
    setIsDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
      e.preventDefault();
      commit(value + step);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
      e.preventDefault();
      commit(value - step);
    } else if (e.key === 'Home') {
      e.preventDefault();
      commit(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      commit(max);
    }
  };

  const formattedVal = `${value > 0 && min < 0 ? '+' : ''}${value}${unit}`;

  return (
    <div className="flex flex-col items-center gap-2 select-none rounded-xl border border-white/6 bg-[#0E0B12] p-2.5">
      <span className="text-xs font-medium tracking-wide text-[#BFB5C4] whitespace-nowrap">
        {label}
      </span>

      {/* Interactive rotary dial */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={formattedVal}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
        className={`relative h-16 w-16 cursor-ns-resize rounded-full flex items-center justify-center touch-none ${
          isDragging ? 'scale-[1.03]' : ''
        } transition-transform`}
        title={`Arrastra arriba o abajo para ajustar ${label}`}
      >
        {/* SVG calibration ring */}
        <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full pointer-events-none">
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="3"
            strokeDasharray="160 220"
            strokeDashoffset="-28"
            transform="rotate(135 40 40)"
            strokeLinecap="round"
          />
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            stroke={accentHex}
            strokeWidth="3"
            strokeDasharray={`${Math.max(2, ratio * 160)} 220`}
            transform="rotate(135 40 40)"
            strokeLinecap="round"
          />
        </svg>

        {/* Physical brushed metal knob cap */}
        <div
          className="relative h-12 w-12 rounded-full border border-white/20 shadow-lg"
          style={{
            background:
              'radial-gradient(circle at 35% 30%, #4a4254 0%, #231e29 62%, #131017 100%)',
            transform: `rotate(${angle}deg)`,
          }}
        >
          <span
            className="absolute left-1/2 top-1.5 h-3 w-1 -translate-x-1/2 rounded-full"
            style={{
              backgroundColor: accentHex,
              boxShadow: `0 0 6px ${accentHex}`,
            }}
          />
        </div>
      </div>

      {/* Step buttons & digital readout arranged cleanly below knob to prevent any overlap */}
      <div className="flex w-full items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => commit(value - step)}
          aria-label={`Disminuir ${label}`}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/10 bg-[#1B1620] text-[#BFB5C4] hover:text-white hover:border-white/25 transition-colors shrink-0"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <span className="font-mono text-xs font-semibold tabular-nums text-[#F5EFE6] whitespace-nowrap">
          {formattedVal}
        </span>

        <button
          type="button"
          onClick={() => commit(value + step)}
          aria-label={`Aumentar ${label}`}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/10 bg-[#1B1620] text-[#BFB5C4] hover:text-white hover:border-white/25 transition-colors shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
