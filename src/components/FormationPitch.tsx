import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, Award, Check, Lock, Sparkles, Shield, Swords, Users } from 'lucide-react';
import { CELEBRATIONS, FORMATIONS } from '../data/worldCupData';
import { CelebrationId, ClubState, FormationId, PlayerCard, PositionRole } from '../types/game';
import { LuxuryPlayerCard } from './LuxuryPlayerCard';

interface FormationPitchProps {
  club: ClubState;
  onChangeFormation: (f: FormationId) => void;
  onSwapLineup: (slotIndex: number, playerId: string) => void;
  onAssignCelebration: (playerId: string, celebrationId: CelebrationId) => void;
}

function isPositionMatch(slotRole: PositionRole, playerRole: PositionRole): boolean {
  if (slotRole === playerRole) return true;
  if (slotRole === 'CM' && (playerRole === 'CDM' || playerRole === 'CAM')) return true;
  if ((slotRole === 'CDM' || slotRole === 'CAM') && playerRole === 'CM') return true;
  if ((slotRole === 'LW' || slotRole === 'RW') && (playerRole === 'ST' || playerRole === 'CAM')) return true;
  if ((slotRole === 'LB' || slotRole === 'RB') && playerRole === 'CB') return true;
  return false;
}

export const FormationPitch: React.FC<FormationPitchProps> = ({
  club,
  onChangeFormation,
  onSwapLineup,
  onAssignCelebration,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [celebrationTargetId, setCelebrationTargetId] = useState<string | null>(null);

  const preset = FORMATIONS[club.formation];

  const starters = useMemo(() => {
    return preset.slots.map((slot, idx) => {
      const pid = club.lineupIds[idx];
      const player = club.ownedPlayers.find((p) => p.id === pid) || club.ownedPlayers[idx] || club.ownedPlayers[0];
      return { slot, player };
    });
  }, [club.lineupIds, club.ownedPlayers, preset.slots]);

  const starterIdSet = new Set(starters.map((s) => s.player?.id));
  const benchPlayers = useMemo(
    () => club.ownedPlayers.filter((p) => !starterIdSet.has(p.id)).sort((a, b) => b.ovr - a.ovr),
    [club.ownedPlayers, club.lineupIds]
  );

  const teamRatings = useMemo(() => {
    const valid = starters.map((s) => s.player).filter(Boolean);
    const avg = (arr: number[]) => (arr.length ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : 75);
    const ovr = avg(valid.map((p) => p.ovr));
    const atk = avg(valid.slice(7).map((p) => p.ovr));
    const mid = avg(valid.slice(5, 8).map((p) => p.ovr));
    const def = avg(valid.slice(0, 5).map((p) => p.ovr));
    return { ovr, atk, mid, def };
  }, [starters]);

  const selectedPlayer = selectedSlot !== null ? starters[selectedSlot]?.player : null;
  const celebrationTarget = club.ownedPlayers.find((p) => p.id === celebrationTargetId) || selectedPlayer || null;

  const handleSlotClick = (slotIdx: number) => {
    if (selectedSlot === null) {
      setSelectedSlot(slotIdx);
      return;
    }
    if (selectedSlot === slotIdx) {
      setSelectedSlot(null);
      return;
    }
    // Swap two starter slots directly
    const targetPlayer = starters[slotIdx]?.player;
    if (targetPlayer) {
      onSwapLineup(selectedSlot, targetPlayer.id);
    }
    setSelectedSlot(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Tactical Pitch Canvas (7 cols) */}
      <div className="lg:col-span-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">チーム編成 & ポジション配置</h2>
            <p className="text-xs text-slate-400 mt-0.5">{preset.styleJa}</p>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {(Object.keys(FORMATIONS) as FormationId[]).map((fid) => (
              <button
                key={fid}
                onClick={() => {
                  onChangeFormation(fid);
                  setSelectedSlot(null);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                  club.formation === fid
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {fid}
              </button>
            ))}
          </div>
        </div>

        {/* Team Rating Strip */}
        <div className="grid grid-cols-4 gap-3">
          {[
            { label: '総合評価', val: teamRatings.ovr, icon: Award, color: 'text-amber-400' },
            { label: '攻撃 ATK', val: teamRatings.atk, icon: Swords, color: 'text-rose-400' },
            { label: '中盤 MID', val: teamRatings.mid, icon: Sparkles, color: 'text-sky-400' },
            { label: '守備 DEF', val: teamRatings.def, icon: Shield, color: 'text-emerald-400' },
          ].map((stat) => (
            <div key={stat.label} className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
              <div>
                <div className="text-[11px] text-slate-400">{stat.label}</div>
                <div className={`font-mono-num text-2xl font-extrabold ${stat.color}`}>{stat.val}</div>
              </div>
              <stat.icon className={`w-5 h-5 ${stat.color} opacity-80`} />
            </div>
          ))}
        </div>

        {/* Interactive Pitch Surface */}
        <div className="relative w-full aspect-[4/4.6] sm:aspect-[4/4.2] rounded-2xl overflow-hidden border-2 border-emerald-700/70 bg-gradient-to-b from-[#175e2b] via-[#1d7536] to-[#175e2b] shadow-2xl">
          {/* Pitch SVG Markings */}
          <svg viewBox="0 0 100 115" className="absolute inset-0 w-full h-full pointer-events-none opacity-45">
            <rect x="4" y="4" width="92" height="107" fill="none" stroke="#ffffff" strokeWidth="0.6" />
            <line x1="4" y1="57.5" x2="96" y2="57.5" stroke="#ffffff" strokeWidth="0.6" />
            <circle cx="50" cy="57.5" r="11" fill="none" stroke="#ffffff" strokeWidth="0.6" />
            <circle cx="50" cy="57.5" r="0.9" fill="#ffffff" />
            {/* Opponent Box (Top) */}
            <rect x="24" y="4" width="52" height="17" fill="none" stroke="#ffffff" strokeWidth="0.6" />
            <rect x="36" y="4" width="28" height="6.5" fill="none" stroke="#ffffff" strokeWidth="0.6" />
            {/* Own Box (Bottom) */}
            <rect x="24" y="94" width="52" height="17" fill="none" stroke="#ffffff" strokeWidth="0.6" />
            <rect x="36" y="104.5" width="28" height="6.5" fill="none" stroke="#ffffff" strokeWidth="0.6" />
          </svg>

          {/* 11 Position Nodes */}
          {starters.map(({ slot, player }) => {
            if (!player) return null;
            const isSel = selectedSlot === slot.slotIndex;
            const fit = isPositionMatch(slot.role, player.position);
            const celebName = CELEBRATIONS.find((c) => c.id === player.celebration)?.nameJa || 'ガッツポーズ';
            return (
              <LuxuryPlayerCard
                key={slot.slotIndex}
                player={player}
                variant="pitch"
                selected={isSel}
                slotRole={slot.role}
                slotRoleFit={fit}
                subtitle={celebName}
                onClick={() => handleSlotClick(slot.slotIndex)}
                style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2"
              />
            );
          })}
        </div>

        <p className="text-xs text-slate-400">
          操作ヒント：ピッチ上の選手をクリックして選択し、別のスタメンまたは右の控え選手をクリックするとポジションを入れ替えできます。
        </p>
      </div>

      {/* Right: Selected Player Inspector, Celebration Picker & Bench Roster (5 cols) */}
      <div className="lg:col-span-5 space-y-4">
        {/* Goal Celebration Assignment Card */}
        {celebrationTarget && (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <LuxuryPlayerCard player={celebrationTarget} variant="gacha" showStats highlight />

            <div>
              <div className="text-xs font-semibold text-slate-300 mb-2">
                選手固有のゴールパフォーマンスを選択
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                {CELEBRATIONS.map((c) => {
                  const unlocked = club.unlockedCelebrations.includes(c.id);
                  const active = celebrationTarget.celebration === c.id;
                  return (
                    <button
                      key={c.id}
                      disabled={!unlocked}
                      onClick={() => onAssignCelebration(celebrationTarget.id, c.id)}
                      className={`flex items-center justify-between px-2.5 py-2 rounded-lg text-xs border text-left transition-colors ${
                        active
                          ? 'bg-amber-500 border-amber-400 text-slate-950 font-bold'
                          : unlocked
                          ? 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-600'
                          : 'bg-slate-950/50 border-slate-800/60 text-slate-500 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <span className="truncate">{c.nameJa}</span>
                      {active ? (
                        <Check className="w-3.5 h-3.5 shrink-0 ml-1" />
                      ) : !unlocked ? (
                        <Lock className="w-3 h-3 shrink-0 ml-1" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Bench & Owned Squad List */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-400" />
              <span>控え・保有選手 ({benchPlayers.length}名)</span>
            </h3>
            {selectedSlot !== null && (
              <span className="text-xs text-amber-400 font-semibold">
                入替先: {preset.slots[selectedSlot].role} を選択中
              </span>
            )}
          </div>

          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {benchPlayers.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2"
              >
                <LuxuryPlayerCard
                  player={p}
                  variant="compact"
                  subtitle={CELEBRATIONS.find((c) => c.id === p.celebration)?.nameJa}
                  className="flex-1 min-w-0"
                />

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => setCelebrationTargetId(p.id)}
                    className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold text-slate-200 transition-colors"
                  >
                    演出
                  </button>
                  {selectedSlot !== null && (
                    <button
                      onClick={() => {
                        onSwapLineup(selectedSlot, p.id);
                        setSelectedSlot(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold transition-colors"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>入替</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
