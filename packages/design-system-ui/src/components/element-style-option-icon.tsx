import type { ReactNode } from 'react';

/** Small, finite CSS choices share the same 24px drawing grid. */
export function ElementStyleOptionIcon ({ property, value }: { property: string; value: string }) {
  let drawing: ReactNode;

  if (property === 'border-style' || property === 'outline-style') {
    drawing = value === 'none' || value === 'hidden'
      ? <><path d="M4 12h16" opacity=".3" /><path d="m5 5 14 14" /></>
      : value === 'double'
        ? <path d="M4 9h16M4 15h16" />
        : <path d="M4 12h16" strokeDasharray={value === 'dashed' ? '4 3' : value === 'dotted' ? '.1 4' : undefined} />;
  } else if (property === 'text-align') {
    const start = value === 'center' ? 7 : value === 'right' ? 10 : 4;

    drawing = <path d={`M4 5h16M${start} 10h${value === 'justify' ? 16 : 10}M4 15h16M${start} 20h${value === 'justify' ? 16 : 10}`} />;
  } else if (property === 'flex-direction') {
    drawing = <g transform={value.startsWith('column') ? 'rotate(90 12 12)' : undefined}>
      <rect x="3" y="4" width="5" height="7" rx="1" /><rect x="12" y="4" width="5" height="7" rx="1" />
      <path d={value.endsWith('reverse') ? 'M20 18H4m4-4-4 4 4 4' : 'M4 18h16m-4-4 4 4-4 4'} />
    </g>;
  } else if (property === 'flex-wrap') {
    drawing = <g transform={value === 'wrap-reverse' ? 'translate(0 24) scale(1 -1)' : undefined}>
      <rect x="3" y="4" width="5" height="5" rx="1" /><rect x="11" y="4" width="5" height="5" rx="1" />
      {value === 'nowrap' ? <path d="M3 17h18m-4-4 4 4-4 4" /> : <><path d="M20 5v8H5m3-3-3 3 3 3" /><rect x="3" y="18" width="5" height="3" rx=".5" /></>}
    </g>;
  } else if (property === 'justify-content' || property === 'align-items') {
    if (value === 'normal') {
      drawing = <><path d="M7 5H3v4M3 5l4 4M5 14a7 7 0 1 0 6-9" /></>;
    } else if (property === 'justify-content') {
      const positions = value === 'center' ? [7, 11, 15] : value === 'flex-end' ? [12, 16, 20] : value === 'space-between' ? [3, 11, 20] : value === 'space-around' ? [4, 11, 18] : value === 'space-evenly' ? [5, 11, 17] : [2, 6, 10];

      drawing = <><path d="M2 3v18M22 3v18" opacity=".45" />{positions.map(x => <rect key={x} x={x} y="7" width="2" height="10" rx=".5" />)}</>;
    } else {
      const heights = value === 'stretch' ? [16, 16, 16] : [8, 14, 10];

      drawing = <><path d={value === 'baseline' ? 'M2 17h20' : 'M2 3h20M2 21h20'} opacity=".45" />{heights.map((height, index) => <rect key={index} x={4 + index * 6} y={value === 'center' ? (24 - height) / 2 : value === 'flex-end' || value === 'baseline' ? (value === 'baseline' ? 17 : 21) - height : 3} width="3" height={height} rx=".5" />)}</>;
    }
  } else if (property === 'display') {
    drawing = value === 'none' ? <><rect x="4" y="5" width="16" height="14" rx="1" opacity=".4" /><path d="m3 3 18 18" /></> : <>
      <rect x="3" y="4" width="18" height="16" rx="1.5" strokeDasharray={value.startsWith('inline') ? '2 2' : undefined} />
      {value.includes('grid') ? <path d="M12 4v16M3 12h18" /> : value.includes('flex') ? <path d="M9 7v10M15 7v10" /> : value === 'inline' ? <path d="M7 9h10M7 15h6" /> : <path d="M7 9h10M7 15h10" />}
    </>;
  } else if (property === 'position') {
    drawing = <>
      <rect x="5" y="5" width="14" height="14" rx="1" opacity=".35" />
      {value === 'static' ? <path d="M8 9h8M8 15h8" /> : value === 'relative' ? <><rect x="9" y="9" width="11" height="11" rx="1" /><path d="M4 12H1M12 4V1" /></> : value === 'absolute' ? <><path d="M12 1v6m0 10v6M1 12h6m10 0h6" /><rect x="9" y="9" width="6" height="6" rx="1" /></> : value === 'fixed' ? <><path d="M3 4h18M9 4v5l-3 4h12l-3-4V4M12 13v8" /></> : <><path d="M3 4h18" /><rect x="8" y="6" width="8" height="7" rx="1" /><path d="M12 16v5m-3-3 3 3 3-3" /></>}
    </>;
  } else if (property === 'grid-template-columns') {
    const count = Number(/^repeat\((\d+)/.exec(value)?.[1]) || 1;

    drawing = <><rect x="2.5" y="4.5" width="19" height="15" rx="1" />{Array.from({ length: count - 1 }, (_, index) => <path key={index} d={`M${2.5 + (index + 1) * 19 / count} 4.5v15`} />)}</>;
  } else if (property === 'font-weight') {
    drawing = <text x="12" y="18" textAnchor="middle" fontSize="18" fontFamily="sans-serif" fontWeight={value} fill="currentColor" stroke="none">A</text>;
  } else if (property === 'box-shadow') {
    const offset = value === 'none' ? 0 : value.includes('20px') ? 4 : value.includes('10px') ? 3 : 2;

    drawing = <>{offset ? <rect x={5 + offset} y={4 + offset} width="13" height="13" rx="2" fill="currentColor" stroke="none" opacity=".25" /> : null}<rect x="4" y="3" width="13" height="13" rx="2" />{!offset ? <path d="m3 3 18 18" /> : null}</>;
  } else if (property === 'object-position') {
    const [x, y] = value === 'top' ? [12, 6] : value === 'bottom' ? [12, 18] : value === 'left' ? [6, 12] : value === 'right' ? [18, 12] : [12, 12];

    drawing = <><rect x="3" y="3" width="18" height="18" rx="1.5" opacity=".45" /><circle cx={x} cy={y} r="2" fill="currentColor" /></>;
  } else if (property === 'aspect-ratio') {
    const width = value === '1 / 1' ? 14 : value === '3 / 2' ? 18 : 20;
    const height = value === '16 / 9' ? 11 : value === '1 / 1' ? 14 : 13;

    drawing = <><rect x={(24 - width) / 2} y={(24 - height) / 2} width={width} height={height} rx="1.5" />{value === 'auto' ? <path d="m7 9-3 3 3 3m10-6 3 3-3 3" /> : null}</>;
  } else if (property === 'object-fit') {
    drawing = <><rect x="3" y="3" width="18" height="18" rx="1.5" opacity=".4" /><rect x={value === 'cover' || value === 'fill' ? 4 : 6} y={value === 'contain' || value === 'scale-down' ? 8 : 5} width={value === 'cover' || value === 'fill' ? 16 : 12} height={value === 'contain' || value === 'scale-down' ? 8 : 14} rx="1" /><path d="m8 14 3-3 5 5" /></>;
  } else if (property === 'overflow') {
    drawing = <><rect x="4" y="4" width="16" height="16" rx="1" opacity=".4" />{value === 'hidden' ? <path d="m7 7 10 10M17 7 7 17" /> : value === 'visible' ? <><path d="M1 12h22m-3-3 3 3-3 3M4 9l-3 3 3 3" /></> : <path d="M12 2v20m-3-3 3 3 3-3M9 5l3-3 3 3" />}</>;
  } else {
    return null;
  }

  return <svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{drawing}</svg>;
}
