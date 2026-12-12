import React from 'react';
import { NATIONS } from '../data/worldCupData';

interface NationFlagProps {
  code: string;
  className?: string;
}

export const NationFlag: React.FC<NationFlagProps> = ({ code, className = 'w-7 h-5' }) => {
  const nation = NATIONS.find((n) => n.code === code) || NATIONS[0];
  const { type, colors } = nation.flagSpec;

  return (
    <svg
      viewBox="0 0 36 24"
      className={`rounded-[3px] shadow-sm ring-1 ring-white/20 shrink-0 ${className}`}
      aria-label={nation.nameJa}
    >
      {type === 'circle' && (
        <>
          <rect width="36" height="24" fill={colors[0]} />
          <circle cx="18" cy="12" r="6.5" fill={colors[1]} />
        </>
      )}
      {type === 'tricolor_v' && (
        <>
          <rect x="0" y="0" width="12" height="24" fill={colors[0]} />
          <rect x="12" y="0" width="12" height="24" fill={colors[1]} />
          <rect x="24" y="0" width="12" height="24" fill={colors[2]} />
        </>
      )}
      {type === 'tricolor_h' && (
        <>
          <rect x="0" y="0" width="36" height="8" fill={colors[0]} />
          <rect x="0" y="8" width="36" height="8" fill={colors[1]} />
          <rect x="0" y="16" width="36" height="8" fill={colors[2]} />
        </>
      )}
      {type === 'spain' && (
        <>
          <rect x="0" y="0" width="36" height="24" fill={colors[0]} />
          <rect x="0" y="6" width="36" height="12" fill={colors[1]} />
          <rect x="8" y="8.5" width="4" height="7" rx="1" fill={colors[0]} />
        </>
      )}
      {type === 'cross' && (
        <>
          <rect width="36" height="24" fill={colors[0]} />
          <rect x="15" y="0" width="6" height="24" fill={colors[1]} />
          <rect x="0" y="9" width="36" height="6" fill={colors[1]} />
        </>
      )}
      {type === 'brazil' && (
        <>
          <rect width="36" height="24" fill={colors[0]} />
          <polygon points="18,3 32,12 18,21 4,12" fill={colors[1]} />
          <circle cx="18" cy="12" r="4.8" fill={colors[2]} />
        </>
      )}
      {type === 'argentina' && (
        <>
          <rect x="0" y="0" width="36" height="8" fill={colors[0]} />
          <rect x="0" y="8" width="36" height="8" fill={colors[1]} />
          <rect x="0" y="16" width="36" height="8" fill={colors[0]} />
          <circle cx="18" cy="12" r="2.6" fill={colors[2]} />
        </>
      )}
      {type === 'portugal' && (
        <>
          <rect x="0" y="0" width="14" height="24" fill={colors[0]} />
          <rect x="14" y="0" width="22" height="24" fill={colors[1]} />
          <circle cx="14" cy="12" r="4.2" fill={colors[2]} />
        </>
      )}
      {type === 'croatia' && (
        <>
          <rect x="0" y="0" width="36" height="8" fill={colors[0]} />
          <rect x="0" y="8" width="36" height="8" fill={colors[1]} />
          <rect x="0" y="16" width="36" height="8" fill={colors[2]} />
          <rect x="14" y="6" width="8" height="10" fill="#ffffff" stroke="#b91c1c" strokeWidth="1" />
          <rect x="14" y="6" width="4" height="5" fill="#dc2626" />
          <rect x="18" y="11" width="4" height="5" fill="#dc2626" />
        </>
      )}
      {type === 'morocco' && (
        <>
          <rect width="36" height="24" fill={colors[0]} />
          <polygon
            points="18,6 19.8,11.2 25,11.2 20.8,14.2 22.3,19 18,16 13.7,19 15.2,14.2 11,11.2 16.2,11.2"
            fill="none"
            stroke={colors[1]}
            strokeWidth="1.4"
          />
        </>
      )}
      {type === 'korea' && (
        <>
          <rect width="36" height="24" fill={colors[0]} />
          <path d="M18,6 A6,6 0 0,1 18,18 A3,3 0 0,1 18,12 A3,3 0 0,0 18,6 Z" fill={colors[1]} />
          <path d="M18,18 A6,6 0 0,1 18,6 A3,3 0 0,1 18,12 A3,3 0 0,0 18,18 Z" fill={colors[2]} />
          <line x1="6" y1="6" x2="10" y2="4" stroke="#111827" strokeWidth="1.5" />
          <line x1="26" y1="4" x2="30" y2="6" stroke="#111827" strokeWidth="1.5" />
          <line x1="6" y1="18" x2="10" y2="20" stroke="#111827" strokeWidth="1.5" />
          <line x1="26" y1="20" x2="30" y2="18" stroke="#111827" strokeWidth="1.5" />
        </>
      )}
      {type === 'canton' && (
        <>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <rect key={i} x="0" y={i * 3.43} width="36" height="3.5" fill={i % 2 === 0 ? colors[0] : colors[1]} />
          ))}
          <rect x="0" y="0" width="16" height="13.5" fill={colors[2]} />
        </>
      )}
    </svg>
  );
};
