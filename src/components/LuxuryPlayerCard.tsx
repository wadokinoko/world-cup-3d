import React from 'react';
import {
  Award,
  Crown,
  Flame,
  Gem,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import { CanonicalRarity, RARITY_META, normalizeRarity } from '../data/worldCupData';
import { PlayerCard } from '../types/game';
import { NationFlag } from './NationFlag';

interface LuxuryPlayerCardProps {
  player: Omit<PlayerCard, 'id' | 'celebration' | 'level'> & Partial<Pick<PlayerCard, 'id' | 'celebration' | 'level'>>;
  variant?: 'gacha' | 'pitch' | 'compact';
  selected?: boolean;
  highlight?: boolean;
  showStats?: boolean;
  slotRole?: string;
  slotRoleFit?: boolean;
  subtitle?: string;
  onClick?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export function RarityCrestIcon({ rarity, className = 'w-3.5 h-3.5' }: { rarity: CanonicalRarity; className?: string }) {
  switch (rarity) {
    case 'REALITY':
      return <Sparkles className={className} />;
    case 'GOAT':
      return <Crown className={className} />;
    case 'BDOR':
      return <Award className={className} />;
    case 'LD':
      return <Gem className={className} />;
    case 'AR':
      return <Zap className={className} />;
    case 'PR':
      return <Star className={className} />;
    case 'GR':
      return <Trophy className={className} />;
    case 'UR':
      return <Flame className={className} />;
    case 'SSR':
      return <Star className={className} />;
    case 'SR':
      return <Sparkles className={className} />;
    case 'R':
      return <Shield className={className} />;
    default:
      return <Shield className={className} />;
  }
}

export const LuxuryPlayerCard: React.FC<LuxuryPlayerCardProps> = ({
  player,
  variant = 'gacha',
  selected = false,
  highlight = false,
  showStats = false,
  slotRole,
  slotRoleFit = true,
  subtitle,
  onClick,
  className = '',
  style,
}) => {
  const canonical = normalizeRarity(player.rarity);
  const meta = RARITY_META[canonical];
  const hasTopRibbon = canonical === 'REALITY' || canonical === 'GOAT';

  if (variant === 'pitch') {
    const Wrapper = onClick ? 'button' : 'div';
    return (
      <Wrapper
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        data-r={canonical}
        style={style}
        className={`pc ${selected ? 'sel ring-4 ring-amber-400 scale-105 z-20' : 'hover:scale-105 z-10'} ${
          highlight ? 'hi' : ''
        } w-[82px] sm:w-[96px] px-1.5 py-1.5 ${hasTopRibbon ? 'pt-4' : ''} ${className}`}
      >
        {canonical === 'REALITY' && <span className="realb">REALITY</span>}
        {canonical === 'GOAT' && <span className="goatb">G.O.A.T.</span>}
        {meta.cornerBadge && !hasTopRibbon && (
          <span className={`cpvb ${meta.cornerClass || ''}`}>{meta.cornerBadge}</span>
        )}

        <div className="flex items-center justify-between text-[10px] font-mono-num font-bold">
          <span className={slotRoleFit ? 'text-emerald-400' : 'text-amber-400'}>
            {slotRole || player.position}
          </span>
          <i className="inline-flex items-center gap-0.5 text-[11px]">
            <RarityCrestIcon rarity={canonical} className="w-2.5 h-2.5" />
            <span>{player.ovr}</span>
          </i>
        </div>

        <div className="flex items-center justify-center gap-1 my-0.5">
          <NationFlag code={player.nationCode} className="w-4 h-3 shrink-0" />
          <b className="text-[11px] font-bold truncate text-white">{player.name.split(' ')[0]}</b>
        </div>

        <small className="block text-[9px] text-center truncate">{subtitle || meta.label}</small>
      </Wrapper>
    );
  }

  if (variant === 'compact') {
    const Wrapper = onClick ? 'button' : 'div';
    return (
      <Wrapper
        type={onClick ? 'button' : undefined}
        onClick={onClick}
        data-r={canonical}
        style={style}
        className={`pc ${selected ? 'sel' : ''} ${highlight ? 'hi' : ''} px-3 py-2 ${
          hasTopRibbon ? 'pt-5' : ''
        } ${className}`}
      >
        {canonical === 'REALITY' && <span className="realb">REALITY</span>}
        {canonical === 'GOAT' && <span className="goatb">G.O.A.T.</span>}
        {meta.cornerBadge && !hasTopRibbon && (
          <span className={`cpvb ${meta.cornerClass || ''}`}>{meta.cornerBadge}</span>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <NationFlag code={player.nationCode} className="w-6 h-4 shrink-0" />
            <div className="min-w-0">
              <b className="block text-xs font-extrabold truncate text-white">{player.name}</b>
              <small className="block text-[10px] font-mono-num truncate">
                {player.position} · OVR {player.ovr} · {meta.label}
                {subtitle ? ` · ${subtitle}` : ''}
              </small>
            </div>
          </div>
          <i className={`inline-flex items-center gap-1 text-xs font-mono-num shrink-0 ${meta.textColor}`}>
            <RarityCrestIcon rarity={canonical} className="w-3.5 h-3.5" />
            <span>{meta.label}</span>
          </i>
        </div>
      </Wrapper>
    );
  }

  // Default 'gacha' luxury card
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      data-r={canonical}
      style={style}
      className={`pc ${selected ? 'sel' : ''} ${highlight ? 'hi' : ''} p-3 ${
        hasTopRibbon ? 'pt-6' : ''
      } flex flex-col justify-between gap-2 ${className}`}
    >
      {canonical === 'REALITY' && <span className="realb">REALITY</span>}
      {canonical === 'GOAT' && <span className="goatb">G.O.A.T.</span>}
      {meta.cornerBadge && !hasTopRibbon && (
        <span className={`cpvb ${meta.cornerClass || ''}`}>{meta.cornerBadge}</span>
      )}

      <div className="flex items-start justify-between gap-1.5 relative z-10">
        <div>
          <div className="text-[11px] font-mono-num font-bold text-slate-300 leading-none">
            {player.position}
          </div>
          <div className="font-display text-2xl font-black text-white leading-tight font-mono-num mt-0.5">
            {player.ovr}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <NationFlag code={player.nationCode} className="w-6 h-4" />
          <i className={`inline-flex items-center gap-1 text-[10px] font-bold tracking-wide ${meta.textColor}`}>
            <RarityCrestIcon rarity={canonical} className="w-3 h-3 shrink-0" />
            <span>{meta.label}</span>
          </i>
        </div>
      </div>

      <div className="relative z-10 space-y-0.5">
        <b className="block text-xs font-extrabold text-white truncate">{player.name}</b>
        <small className="block text-[10px] truncate">
          #{player.shirtNumber} · {player.eraTag}
          {player.level && player.level > 1 ? ` · Lv.${player.level}` : ''}
        </small>
      </div>

      {showStats && (
        <div className="relative z-10 grid grid-cols-3 gap-1 pt-1.5 border-t border-white/10 text-[10px] font-mono-num">
          <div className="flex justify-between px-1 bg-black/25 rounded">
            <span className="text-slate-400">PAC</span>
            <span className="font-bold text-white">{player.pace}</span>
          </div>
          <div className="flex justify-between px-1 bg-black/25 rounded">
            <span className="text-slate-400">SHO</span>
            <span className="font-bold text-white">{player.shooting}</span>
          </div>
          <div className="flex justify-between px-1 bg-black/25 rounded">
            <span className="text-slate-400">PAS</span>
            <span className="font-bold text-white">{player.passing}</span>
          </div>
          <div className="flex justify-between px-1 bg-black/25 rounded">
            <span className="text-slate-400">DRI</span>
            <span className="font-bold text-white">{player.dribbling}</span>
          </div>
          <div className="flex justify-between px-1 bg-black/25 rounded">
            <span className="text-slate-400">DEF</span>
            <span className="font-bold text-white">{player.defending}</span>
          </div>
          <div className="flex justify-between px-1 bg-black/25 rounded">
            <span className="text-slate-400">PHY</span>
            <span className="font-bold text-white">{player.physical}</span>
          </div>
        </div>
      )}
    </Wrapper>
  );
};
