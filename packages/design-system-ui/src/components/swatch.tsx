import type { CSSProperties } from 'react';

export function SplitSwatch ({ colors }: { colors: string[] }) {
  return (
    <span
      className="artis-ds-ui-split-swatch"
      style={{
        background: `conic-gradient(${colors[0]} 0 33%, ${colors[1]} 33% 66%, ${colors[2]} 66% 100%)`,
      }}
    />
  );
}

export function ColorSwatch ({ color, className }: {
  color: string;
  className?: string;
}) {
  return (
    <span
      className={className ?? 'artis-ds-ui-color-swatch'}
      style={{ '--artis-ds-ui-swatch-color': color } as CSSProperties}
    />
  );
}
