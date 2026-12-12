import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Flame,
  LogOut,
  Play,
  Shield,
  Sliders,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  AutoSwitchMode,
  CameraAngleId,
  FormationId,
  GraphicsQuality,
  HostCountry,
  MatchBallItem,
  MatchEvent,
  MatchStartMode,
  MatchStats,
  Nation,
  PassAssistMode,
  PenaltyTargetZone,
  PlayerCard,
} from '../types/game';
import { FORMATIONS } from '../data/worldCupData';
import { MatchEngine3D, MatchHudSnapshot } from '../engine/MatchEngine3D';
import { soundEngine } from '../utils/soundEngine';
import { NationFlag } from './NationFlag';

interface MatchViewport3DProps {
  homeNation: Nation;
  awayNation: Nation;
  host: HostCountry;
  homeSquad: PlayerCard[];
  benchPlayers: PlayerCard[];
  awaySquad: PlayerCard[];
  homeFormation: FormationId;
  awayFormation: FormationId;
  ball: MatchBallItem;
  quality: GraphicsQuality;
  isKnockout: boolean;
  isFinal?: boolean;
  difficulty: 'normal' | 'pro' | 'world_class';
  eraLabel: string;
  startMode?: MatchStartMode;
  passAssist?: PassAssistMode;
  showPassLine?: boolean;
  autoSwitch?: AutoSwitchMode;
  onPassAssistChange?: (mode: PassAssistMode) => void;
  onShowPassLineChange?: (show: boolean) => void;
  onAutoSwitchChange?: (mode: AutoSwitchMode) => void;
  onQualityChange: (q: GraphicsQuality) => void;
  onMatchComplete: (stats: MatchStats, events: MatchEvent[]) => void;
  onExitMatch: () => void;
}

const QUALITY_LABELS: Record<GraphicsQuality, string> = {
  low: '軽度',
  medium: '中度',
  high: '高度',
  ultra: '最高度',
};

export const MatchViewport3D: React.FC<MatchViewport3DProps> = ({
  homeNation,
  awayNation,
  host,
  homeSquad,
  benchPlayers,
  awaySquad,
  homeFormation,
  awayFormation,
  ball,
  quality,
  isKnockout,
  isFinal = false,
  difficulty,
  eraLabel,
  startMode = 'full_match',
  passAssist = 'semi',
  showPassLine = true,
  autoSwitch = 'always',
  onPassAssistChange,
  onShowPassLineChange,
  onAutoSwitchChange,
  onQualityChange,
  onMatchComplete,
  onExitMatch,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MatchEngine3D | null>(null);

  const [hud, setHud] = useState<MatchHudSnapshot | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState(soundEngine.muted);
  const [cameraAngle, setCameraAngle] = useState<CameraAngleId>('broadcast');
  const [activeFormation, setActiveFormation] = useState<FormationId>(homeFormation);
  const [showTacticsModal, setShowTacticsModal] = useState(false);
  const [selectedSubSlot, setSelectedSubSlot] = useState<number>(9);
  const [usedBenchIds, setUsedBenchIds] = useState<string[]>([]);
  const [finalStats, setFinalStats] = useState<{ stats: MatchStats; events: MatchEvent[] } | null>(null);

  const onCompleteRef = useRef(onMatchComplete);
  onCompleteRef.current = onMatchComplete;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new MatchEngine3D(container, {
      homeNation,
      awayNation,
      host,
      homeSquad,
      awaySquad,
      homeFormation,
      awayFormation,
      ball,
      quality,
      isKnockout,
      isFinal,
      difficulty,
      startMode,
      passAssist,
      showPassLine,
      autoSwitch,
      onHudUpdate: (snap) => setHud(snap),
      onMatchFinish: (stats, events) => {
        setFinalStats({ stats, events });
        onCompleteRef.current(stats, events);
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setQuality(quality);
  }, [quality]);

  useEffect(() => {
    engineRef.current?.setPassAssist(passAssist);
  }, [passAssist]);

  useEffect(() => {
    engineRef.current?.setShowPassLine(showPassLine);
  }, [showPassLine]);

  useEffect(() => {
    engineRef.current?.setAutoSwitchMode(autoSwitch);
  }, [autoSwitch]);

  const handleToggleMute = () => {
    soundEngine.muted = !muted;
    setMuted(soundEngine.muted);
    if (!soundEngine.muted) {
      soundEngine.startStadiumAmbience();
    }
  };

  const handleCameraChange = (ang: CameraAngleId) => {
    setCameraAngle(ang);
    engineRef.current?.setCameraAngle(ang);
  };

  const handleFormationChange = (f: FormationId) => {
    setActiveFormation(f);
    engineRef.current?.setFormation(f);
  };

  const handleSubstitute = (benchCard: PlayerCard) => {
    if (usedBenchIds.includes(benchCard.id)) return;
    const ok = engineRef.current?.makeSubstitution(selectedSubSlot, benchCard);
    if (ok) {
      setUsedBenchIds((prev) => [...prev, benchCard.id]);
    }
  };

  const handlePadDirection = (dx: number, dz: number) => {
    engineRef.current?.setVirtualMove(dx, dz);
  };

  const bannerColors =
    hud?.bannerTone === 'goal'
      ? 'bg-emerald-950/95 border-emerald-400 text-emerald-100'
      : hud?.bannerTone === 'red'
      ? 'bg-red-950/95 border-red-500 text-red-100'
      : hud?.bannerTone === 'yellow'
      ? 'bg-amber-950/95 border-amber-400 text-amber-100'
      : 'bg-slate-950/95 border-sky-400/60 text-slate-100';

  return (
    <div className="relative w-full h-screen bg-[#070b14] overflow-hidden select-none">
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top Broadcast Scoreboard Bar */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-start justify-between gap-3 z-20">
        <div className="pointer-events-auto flex items-center gap-3 bg-slate-950/90 border border-slate-700/80 rounded-xl px-4 py-2 shadow-xl">
          <div className="flex items-center gap-2">
            <NationFlag code={homeNation.code} className="w-8 h-5" />
            <span className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap">
              {homeNation.code}
            </span>
          </div>

          <div className="flex items-center gap-2 px-3 py-1 bg-slate-900 rounded-lg border border-slate-700 font-mono-num text-xl font-bold text-amber-400">
            <span>{hud?.stats.homeScore ?? 0}</span>
            <span className="text-slate-500 text-sm">-</span>
            <span>{hud?.stats.awayScore ?? 0}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-bold tracking-wide text-white whitespace-nowrap">
              {awayNation.code}
            </span>
            <NationFlag code={awayNation.code} className="w-8 h-5" />
          </div>

          <div className="h-6 w-px bg-slate-700 mx-1" />

          <div className="flex items-center gap-2 text-xs font-mono-num text-slate-200 whitespace-nowrap">
            <span className="font-bold text-emerald-400">
              {hud?.half === 3 || hud?.half === 4 ? 'ET ' : ''}
              {hud?.minute ?? 0}&apos;
            </span>
            {(hud?.minute ?? 0) >= 44 && (
              <span className="text-amber-400 font-semibold">+{hud?.addedTime ?? 2}&apos;</span>
            )}
            <span className="text-slate-400">·</span>
            <span className="text-slate-300">
              {hud?.attackDirection === 1 ? '攻撃方向 →' : '← 攻撃方向'}
            </span>
          </div>
        </div>

        {/* Right Top Compact Match Controls */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="hidden md:flex items-center gap-2 bg-slate-950/90 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-300 whitespace-nowrap">
            <span>{host.stadiumNameJa}</span>
            <span className="text-slate-600">·</span>
            <span>{eraLabel}</span>
          </div>

          {hud?.phase === 'entrance' && (
            <button
              onClick={() => engineRef.current?.skipEntrance()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>キックオフへ</span>
            </button>
          )}

          <button
            onClick={() => setShowTacticsModal((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap"
          >
            <Users className="w-3.5 h-3.5 text-sky-400" />
            <span>交代 / 戦術</span>
          </button>

          <button
            onClick={handleToggleMute}
            aria-label="Toggle Sound"
            className="p-2 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-700 text-slate-200 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>

          <button
            onClick={onExitMatch}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-950/90 hover:bg-rose-950 border border-slate-700 hover:border-rose-700 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>退出</span>
          </button>
        </div>
      </div>

      {/* Active Player & Cards Strip (Top Left below scoreboard) */}
      {hud && hud.phase !== 'entrance' && (
        <div className="pointer-events-none absolute top-[68px] left-3 flex items-center gap-3 bg-slate-950/85 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 z-20">
          <span className="font-mono-num font-bold text-amber-400">#{hud.controlledPlayerNumber}</span>
          <span className="font-semibold">{hud.controlledPlayerName}</span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-400">
            警告: {homeNation.code} {hud.stats.homeYellows}Y/{hud.stats.homeReds}R · {awayNation.code} {hud.stats.awayYellows}Y/{hud.stats.awayReds}R
          </span>
        </div>
      )}

      {/* Match Broadcast Event Banner */}
      {hud?.bannerText && (
        <div className="pointer-events-none absolute top-24 left-1/2 -translate-x-1/2 z-30">
          <div className={`px-6 py-3 rounded-xl border-2 shadow-2xl text-center min-w-[300px] ${bannerColors}`}>
            <div className="font-display text-2xl font-extrabold tracking-wider uppercase">
              {hud.bannerText}
            </div>
            {hud.bannerSubtext && (
              <div className="text-xs font-medium opacity-90 mt-0.5">{hud.bannerSubtext}</div>
            )}
          </div>
        </div>
      )}

      {/* Penalty Shootout & In-Match PK Interactive Docked Overlay (Bottom-center so 3D goal & kicker remain clear) */}
      {hud?.phase === 'penalty_shootout' && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[92vw] max-w-md bg-slate-950/95 border border-amber-500/70 rounded-2xl p-4 shadow-2xl">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
              {hud.pkMode === 'in_match'
                ? 'ペナルティキック (PK)'
                : hud.pkIsSuddenDeath
                ? `PK戦 サドンデス · Round ${hud.pkRound}`
                : `ワールドカップ PK戦 · Round ${hud.pkRound}`}
            </span>
            {hud.pkMode !== 'in_match' && (
              <span className="font-mono-num text-sm font-bold text-white">
                {homeNation.code} {hud.stats.pkHome ?? 0} - {hud.stats.pkAway ?? 0} {awayNation.code}
              </span>
            )}
          </div>

          {hud.pkMode !== 'in_match' && (
            <div className="grid grid-cols-2 gap-2 mb-3 text-xs">
              <div className="bg-slate-900 rounded-lg p-2 flex items-center gap-1.5">
                <span className="font-bold text-slate-300 w-9">{homeNation.code}</span>
                <div className="flex gap-1 flex-wrap">
                  {(hud.pkHomeHistory || []).map((r, i) => (
                    <span
                      key={i}
                      className={`w-3 h-3 rounded-full ${r === 'goal' ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    />
                  ))}
                </div>
              </div>
              <div className="bg-slate-900 rounded-lg p-2 flex items-center gap-1.5">
                <span className="font-bold text-slate-300 w-9">{awayNation.code}</span>
                <div className="flex gap-1 flex-wrap">
                  {(hud.pkAwayHistory || []).map((r, i) => (
                    <span
                      key={i}
                      className={`w-3 h-3 rounded-full ${r === 'goal' ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {(hud.pkKickerName || hud.pkKeeperName) && (
            <div className="flex items-center justify-between text-[11px] text-slate-300 bg-slate-900/80 rounded-lg px-3 py-1.5 mb-2.5 border border-slate-800">
              <span>
                キッカー:{' '}
                <strong className="text-white">
                  {hud.pkKickerNumber ? `#${hud.pkKickerNumber} ` : ''}
                  {hud.pkKickerName}
                </strong>
              </span>
              <span>
                GK: <strong className="text-sky-300">{hud.pkKeeperName}</strong>
              </span>
            </div>
          )}

          {hud.pkTurn === 'resolving' ? (
            <div className="text-center py-3 text-sm font-bold text-amber-300">キッカー助走・シュート判定中...</div>
          ) : hud.pkTurn === 'user_kick' ? (
            <div>
              <p className="text-xs font-bold text-center text-white mb-2">
                狙うゴールコースを選択（A / W / S / D でも選択可）
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'top_left', label: '左上' },
                    { id: 'top_center', label: '中央上' },
                    { id: 'top_right', label: '右上' },
                    { id: 'bottom_left', label: '左下' },
                    { id: 'bottom_center', label: '中央下' },
                    { id: 'bottom_right', label: '右下' },
                  ] as { id: PenaltyTargetZone; label: string }[]
                ).map((z) => (
                  <button
                    key={z.id}
                    onMouseEnter={() => engineRef.current?.previewPenaltyZone(z.id)}
                    onFocus={() => engineRef.current?.previewPenaltyZone(z.id)}
                    onClick={() => engineRef.current?.submitPenaltyZone(z.id)}
                    className="py-2.5 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 font-bold text-xs transition-colors border border-slate-700"
                  >
                    {z.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div>
              <p className="text-xs font-bold text-center text-white mb-2">
                GK操作：セーブする飛び込み方向を選択
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => engineRef.current?.submitPenaltyZone('bottom_left')}
                  className="py-3 rounded-xl bg-slate-800 hover:bg-sky-500 hover:text-slate-950 font-bold text-xs transition-colors border border-slate-700"
                >
                  左へ飛ぶ (A)
                </button>
                <button
                  onClick={() => engineRef.current?.submitPenaltyZone('bottom_center')}
                  className="py-3 rounded-xl bg-slate-800 hover:bg-sky-500 hover:text-slate-950 font-bold text-xs transition-colors border border-slate-700"
                >
                  中央ステイ (W/S)
                </button>
                <button
                  onClick={() => engineRef.current?.submitPenaltyZone('bottom_right')}
                  className="py-3 rounded-xl bg-slate-800 hover:bg-sky-500 hover:text-slate-950 font-bold text-xs transition-colors border border-slate-700"
                >
                  右へ飛ぶ (D)
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Substitutions & Live Tactics Modal */}
      {showTacticsModal && (
        <div className="absolute top-16 right-4 z-40 w-80 max-h-[75vh] overflow-y-auto bg-slate-950/95 border border-slate-700 rounded-2xl p-4 shadow-2xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-400" />
              <span>試合中戦術・選手交代 ({hud?.stats.homeSubsUsed ?? 0}/5)</span>
            </h3>
            <button
              onClick={() => setShowTacticsModal(false)}
              className="text-xs text-slate-400 hover:text-white"
            >
              閉じる
            </button>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5">フォーメーション変更</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(FORMATIONS) as FormationId[]).map((fid) => (
                <button
                  key={fid}
                  onClick={() => handleFormationChange(fid)}
                  className={`py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    activeFormation === fid
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {fid}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5">1. 交代アウトするスタメンを選択</div>
            <div className="grid grid-cols-2 gap-1 max-h-36 overflow-y-auto">
              {homeSquad.slice(0, 11).map((p, idx) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedSubSlot(idx)}
                  className={`px-2 py-1.5 rounded-lg text-left text-xs truncate transition-colors ${
                    selectedSubSlot === idx
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  #{p.shirtNumber} {p.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5">2. 投入するベンチ選手をクリック</div>
            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {benchPlayers.length === 0 ? (
                <div className="text-xs text-slate-500">ベンチ選手は登録されていません</div>
              ) : (
                benchPlayers.map((bp) => {
                  const used = usedBenchIds.includes(bp.id);
                  return (
                    <button
                      key={bp.id}
                      disabled={used || (hud?.stats.homeSubsUsed ?? 0) >= 5}
                      onClick={() => handleSubstitute(bp)}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-xs transition-colors"
                    >
                      <span className="font-medium text-slate-100 truncate">
                        [{bp.position}] {bp.name}
                      </span>
                      <span className="font-mono-num font-bold text-amber-400 ml-2">OVR {bp.ovr}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fulltime Summary Overlay */}
      {finalStats && (
        <div className="absolute inset-0 z-40 bg-slate-950/85 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-slate-900 border border-slate-700 rounded-2xl p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-center gap-2 text-amber-400">
              <Trophy className="w-6 h-6" />
              <h2 className="font-display text-2xl font-extrabold tracking-wide">FULL TIME RESULT</h2>
            </div>

            <div className="flex items-center justify-around bg-slate-950 rounded-xl py-4 px-3 border border-slate-800">
              <div className="flex flex-col items-center gap-2">
                <NationFlag code={homeNation.code} className="w-12 h-8" />
                <span className="font-bold text-sm text-white">{homeNation.nameJa}</span>
              </div>
              <div className="text-center">
                <div className="font-mono-num text-4xl font-black text-amber-400">
                  {finalStats.stats.homeScore} - {finalStats.stats.awayScore}
                </div>
                {finalStats.stats.pkHome !== undefined && (
                  <div className="text-xs font-mono-num text-slate-300 mt-1">
                    (PK {finalStats.stats.pkHome} - {finalStats.stats.pkAway})
                  </div>
                )}
              </div>
              <div className="flex flex-col items-center gap-2">
                <NationFlag code={awayNation.code} className="w-12 h-8" />
                <span className="font-bold text-sm text-white">{awayNation.nameJa}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs bg-slate-950/70 rounded-xl p-3 border border-slate-800 font-mono-num">
              <div>
                <div className="text-slate-400 mb-1">支配率</div>
                <div className="font-bold text-white">
                  {finalStats.stats.homePossession}% / {finalStats.stats.awayPossession}%
                </div>
              </div>
              <div>
                <div className="text-slate-400 mb-1">シュート</div>
                <div className="font-bold text-white">
                  {finalStats.stats.homeShots} / {finalStats.stats.awayShots}
                </div>
              </div>
              <div>
                <div className="text-slate-400 mb-1">警告 (Y/R)</div>
                <div className="font-bold text-white">
                  {finalStats.stats.homeYellows}/{finalStats.stats.homeReds} · {finalStats.stats.awayYellows}/{finalStats.stats.awayReds}
                </div>
              </div>
            </div>

            <button
              onClick={onExitMatch}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-colors"
            >
              トーナメント / ホームへ戻る
            </button>
          </div>
        </div>
      )}

      {/* Touch / Mouse On-Screen Action Pad (Bottom Left & Bottom Right above dock) */}
      {!dockCollapsed && (hud?.phase === 'playing' || hud?.phase === 'kickoff') && !hud.autoPlay && (
        <>
          {/* Virtual D-Pad Bottom Left (Locked during Kickoff!) */}
          <div className={`absolute bottom-24 left-5 z-20 grid grid-cols-3 gap-1 w-28 h-28 ${hud.phase === 'kickoff' ? 'opacity-35 pointer-events-none' : 'opacity-85'}`}>
            <div />
            <button
              onPointerDown={() => handlePadDirection(0, -1)}
              onPointerUp={() => handlePadDirection(0, 0)}
              onPointerLeave={() => handlePadDirection(0, 0)}
              className="bg-slate-900/90 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-bold text-white"
            >
              W
            </button>
            <div />
            <button
              onPointerDown={() => handlePadDirection(-1, 0)}
              onPointerUp={() => handlePadDirection(0, 0)}
              onPointerLeave={() => handlePadDirection(0, 0)}
              className="bg-slate-900/90 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-bold text-white"
            >
              A
            </button>
            <div className="bg-slate-950/60 rounded-lg border border-slate-800" />
            <button
              onPointerDown={() => handlePadDirection(1, 0)}
              onPointerUp={() => handlePadDirection(0, 0)}
              onPointerLeave={() => handlePadDirection(0, 0)}
              className="bg-slate-900/90 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-bold text-white"
            >
              D
            </button>
            <div />
            <button
              onPointerDown={() => handlePadDirection(0, 1)}
              onPointerUp={() => handlePadDirection(0, 0)}
              onPointerLeave={() => handlePadDirection(0, 0)}
              className="bg-slate-900/90 hover:bg-slate-700 border border-slate-700 rounded-lg text-xs font-bold text-white"
            >
              S
            </button>
            <div />
          </div>

          {/* Action Buttons Bottom Right */}
          <div className="absolute bottom-24 right-5 z-20 flex items-end gap-2">
            {hud.phase === 'kickoff' ? (
              hud.kickoffTeam === 'home' ? (
                <button
                  onClick={() => engineRef.current?.uiPass(false)}
                  className="px-5 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold shadow-xl animate-pulse"
                >
                  キックオフ (Space / K)
                </button>
              ) : (
                <div className="px-4 py-2.5 rounded-xl bg-slate-900/90 border border-slate-700 text-xs font-semibold text-slate-300">
                  相手チーム キックオフ待機中...
                </div>
              )
            ) : (
              <>
                <button
                  onClick={() => engineRef.current?.uiSwitchPlayer()}
                  className="px-3 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200"
                >
                  選手切替 (Q)
                </button>
                <button
                  onClick={() => engineRef.current?.uiTackleOrSprint()}
                  className="px-3.5 py-2.5 rounded-xl bg-sky-600/90 hover:bg-sky-500 text-xs font-bold text-white"
                >
                  タックル / 技 (L/E)
                </button>
                <button
                  onPointerDown={() => engineRef.current?.uiStartPassCharge()}
                  onPointerUp={() => engineRef.current?.uiReleasePassCharge()}
                  onPointerLeave={() => engineRef.current?.uiReleasePassCharge()}
                  className="px-4 py-3 rounded-xl bg-emerald-600/95 hover:bg-emerald-500 text-xs font-bold text-white"
                >
                  パス (Space / K)
                </button>
                <button
                  onClick={() => engineRef.current?.uiShoot(0.82)}
                  className="px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-extrabold shadow-lg"
                >
                  シュート (J)
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[95vw]">
        <button
          onClick={() => setDockCollapsed((c) => !c)}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-slate-950/90 border border-b-0 border-slate-700 text-[11px] font-semibold text-slate-300 hover:text-white"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'コントロールを表示' : 'コントロールを隠す'}</span>
        </button>

        {!dockCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-2 bg-slate-950/95 border border-slate-700 rounded-xl px-4 py-2 shadow-2xl">
            {/* Pass Charge, Shot Charge & Fever */}
            <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
              <div className="w-20">
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>パス力</span>
                  <span className="font-mono-num">{Math.round((hud?.passCharge ?? 0) * 100)}%</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all"
                    style={{ width: `${(hud?.passCharge ?? 0) * 100}%` }}
                  />
                </div>
              </div>

              <div className="w-20">
                <div className="flex justify-between text-[10px] text-slate-400 mb-0.5">
                  <span>シュート力</span>
                  <span className="font-mono-num">{Math.round((hud?.shotCharge ?? 0) * 100)}%</span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{ width: `${(hud?.shotCharge ?? 0) * 100}%` }}
                  />
                </div>
              </div>

              <button
                onClick={() => engineRef.current?.activateFever()}
                disabled={(hud?.feverGauge ?? 0) < 100 && !hud?.feverActive}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
                  hud?.feverActive
                    ? 'bg-orange-500 text-slate-950'
                    : (hud?.feverGauge ?? 0) >= 100
                    ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                    : 'bg-slate-900 text-slate-400 border border-slate-800'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>FEVER {Math.round(hud?.feverGauge ?? 0)}%</span>
              </button>
            </div>

            {/* Camera Angle Selector */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-800">
              <Camera className="w-3.5 h-3.5 text-slate-400 mr-1" />
              {(
                [
                  { id: 'broadcast', label: '中継' },
                  { id: 'action', label: 'アクション' },
                  { id: 'tactical', label: '俯瞰' },
                  { id: 'sideline', label: 'ピッチ脇' },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  onClick={() => handleCameraChange(c.id)}
                  className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    cameraAngle === c.id
                      ? 'bg-sky-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>

            {/* Pass Prediction Line & Pass Assist Mode */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-800">
              <button
                onClick={() => {
                  const next = !(hud?.showPassLine ?? showPassLine);
                  onShowPassLineChange?.(next);
                  engineRef.current?.setShowPassLine(next);
                }}
                className={`px-2 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                  (hud?.showPassLine ?? showPassLine)
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-900 text-slate-400 hover:bg-slate-800'
                }`}
              >
                予測線
              </button>
              <span className="text-[10px] text-slate-400 ml-1 hidden sm:inline">補正:</span>
              {(
                [
                  { id: 'strong', label: '強' },
                  { id: 'semi', label: '標準' },
                  { id: 'manual', label: 'なし' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    onPassAssistChange?.(m.id);
                    engineRef.current?.setPassAssist(m.id);
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                    (hud?.passAssist ?? passAssist) === m.id
                      ? 'bg-emerald-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Auto Player Switch Mode */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-800">
              <span className="text-[10px] text-slate-400 hidden sm:inline">自動切替:</span>
              {(
                [
                  { id: 'always', label: '自動' },
                  { id: 'air_loose', label: 'ルーズ' },
                  { id: 'manual', label: '手動' },
                ] as const
              ).map((sw) => (
                <button
                  key={sw.id}
                  onClick={() => {
                    onAutoSwitchChange?.(sw.id);
                    engineRef.current?.setAutoSwitchMode(sw.id);
                  }}
                  className={`px-2 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors ${
                    (hud?.autoSwitch ?? autoSwitch) === sw.id
                      ? 'bg-cyan-400 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {sw.label}
                </button>
              ))}
            </div>

            {/* Graphics Quality Selector (軽度 / 中度 / 高度 / 最高度) */}
            <div className="flex items-center gap-1 pr-2 border-r border-slate-800">
              <Sparkles className="w-3.5 h-3.5 text-amber-400 mr-1" />
              {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                <button
                  key={q}
                  onClick={() => onQualityChange(q)}
                  className={`px-2 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    quality === q
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {QUALITY_LABELS[q]}
                </button>
              ))}
            </div>

            {/* AI Auto-Play Toggle */}
            <button
              onClick={() => engineRef.current?.toggleAutoPlay()}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                hud?.autoPlay
                  ? 'bg-emerald-500 text-slate-950 font-bold'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>{hud?.autoPlay ? 'AI監督モード ON' : '手動操作中'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
