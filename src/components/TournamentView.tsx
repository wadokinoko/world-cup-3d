import React, { useState } from 'react';
import { ArrowLeftRight, Calendar, Flag, Globe, MapPin, Navigation, Play, RotateCcw, Shield, Sparkles, Swords, Target, Trophy } from 'lucide-react';
import { ERAS, HOST_COUNTRIES, NATIONS } from '../data/worldCupData';
import { AutoSwitchMode, GraphicsQuality, PassAssistMode, TournamentState } from '../types/game';
import { NationFlag } from './NationFlag';

interface TournamentViewProps {
  selectedNationCode: string;
  selectedHostId: string;
  selectedEraId: string;
  difficulty: 'normal' | 'pro' | 'world_class';
  graphicsQuality: GraphicsQuality;
  passAssist: PassAssistMode;
  showPassLine: boolean;
  autoSwitch: AutoSwitchMode;
  tournament: TournamentState | null;
  onSelectNation: (code: string) => void;
  onSelectHost: (id: string) => void;
  onSelectEra: (id: string) => void;
  onSelectDifficulty: (d: 'normal' | 'pro' | 'world_class') => void;
  onSelectQuality: (q: GraphicsQuality) => void;
  onChangePassAssist: (mode: PassAssistMode) => void;
  onChangeShowPassLine: (show: boolean) => void;
  onChangeAutoSwitch: (mode: AutoSwitchMode) => void;
  onStartTournament: () => void;
  onResetTournament: () => void;
  onPlayTournamentMatch: () => void;
  onStartQuickMatch: (opponentCode: string) => void;
  onStartPkShootout: (opponentCode: string) => void;
}

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string; desc: string }[] = [
  { id: 'low', label: '軽度', desc: '軽量・高FPS優先' },
  { id: 'medium', label: '中度', desc: 'バランス標準' },
  { id: 'high', label: '高度', desc: '高精細影・大観衆' },
  { id: 'ultra', label: '最高度', desc: '最高画質・最大観衆' },
];

export const TournamentView: React.FC<TournamentViewProps> = ({
  selectedNationCode,
  selectedHostId,
  selectedEraId,
  difficulty,
  graphicsQuality,
  passAssist,
  showPassLine,
  autoSwitch,
  tournament,
  onSelectNation,
  onSelectHost,
  onSelectEra,
  onSelectDifficulty,
  onSelectQuality,
  onChangePassAssist,
  onChangeShowPassLine,
  onChangeAutoSwitch,
  onStartTournament,
  onResetTournament,
  onPlayTournamentMatch,
  onStartQuickMatch,
  onStartPkShootout,
}) => {
  const [quickOpponent, setQuickOpponent] = useState<string>(
    selectedNationCode === 'BRA' ? 'ARG' : 'BRA'
  );

  const userNation = NATIONS.find((n) => n.code === selectedNationCode) || NATIONS[0];
  const host = HOST_COUNTRIES.find((h) => h.id === selectedHostId) || HOST_COUNTRIES[0];
  const era = ERAS.find((e) => e.id === selectedEraId) || ERAS[4];

  if (tournament) {
    const oppNation = NATIONS.find((n) => n.code === tournament.currentOpponentCode);
    const tHost = HOST_COUNTRIES.find((h) => h.id === tournament.hostCountryId) || host;
    const tEra = ERAS.find((e) => e.id === tournament.eraId) || era;
    const stageLabel: Record<TournamentState['stage'], string> = {
      group: 'グループステージ',
      R16: 'ラウンド16（ベスト16）',
      QF: '準々決勝 (Quarter-Final)',
      SF: '準決勝 (Semi-Final)',
      FINAL: 'ワールドカップ決勝 (FINAL)',
      champion: '世界王者・優勝！',
      eliminated: '大会敗退',
    };

    return (
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        {/* Active Tournament Header */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <NationFlag code={tournament.userNationCode} className="w-14 h-9" />
            <div>
              <div className="text-xs text-amber-400 font-bold">
                {tEra.titleJa} · {tHost.nameJa}
              </div>
              <h2 className="font-display text-3xl font-extrabold text-white mt-0.5">
                {stageLabel[tournament.stage]}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {tournament.stage !== 'champion' && tournament.stage !== 'eliminated' && oppNation && (
              <button
                onClick={onPlayTournamentMatch}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-colors shadow-lg"
              >
                <Play className="w-4 h-4" />
                <span>次戦キックオフ (vs {oppNation.nameJa})</span>
              </button>
            )}
            <button
              onClick={onResetTournament}
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>大会をやり直す</span>
            </button>
          </div>
        </div>

        {/* Champion or Eliminated Banner */}
        {tournament.stage === 'champion' && (
          <div className="bg-gradient-to-r from-amber-500/20 via-yellow-500/15 to-amber-500/20 border border-amber-400 rounded-2xl p-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Trophy className="w-12 h-12 text-amber-400 shrink-0" />
              <div>
                <h3 className="font-display text-3xl font-black text-amber-300">
                  WORLD CUP CHAMPIONS!
                </h3>
                <p className="text-sm text-slate-200 mt-1">
                  おめでとうございます！{tHost.stadiumNameJa}で世界王者に輝きました！
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Group Stage Standings (4 Groups A-D) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tournament.groups.map((grp) => (
            <div key={grp.name} className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">グループ {grp.name}</h3>
                <span className="text-xs text-slate-400 font-mono-num">
                  消化 {grp.matchesPlayed}/3 節 · 上位2位が決勝T進出
                </span>
              </div>
              <table className="w-full text-xs font-mono-num">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="text-left py-1.5 font-medium">国</th>
                    <th className="text-center py-1.5">試</th>
                    <th className="text-center py-1.5">勝</th>
                    <th className="text-center py-1.5">分</th>
                    <th className="text-center py-1.5">負</th>
                    <th className="text-center py-1.5">差</th>
                    <th className="text-right py-1.5">勝点</th>
                  </tr>
                </thead>
                <tbody>
                  {grp.teams.map((row, idx) => {
                    const n = NATIONS.find((x) => x.code === row.nationCode);
                    const isUser = row.nationCode === tournament.userNationCode;
                    return (
                      <tr
                        key={row.nationCode}
                        className={`border-b border-slate-800/60 last:border-0 ${
                          isUser ? 'bg-amber-500/10 text-amber-300 font-bold' : 'text-slate-200'
                        }`}
                      >
                        <td className="py-2 flex items-center gap-2">
                          <span className={`w-4 text-center ${idx < 2 ? 'text-emerald-400' : 'text-slate-500'}`}>
                            {idx + 1}
                          </span>
                          <NationFlag code={row.nationCode} className="w-5 h-3.5" />
                          <span className="font-sans truncate">{n?.nameJa}</span>
                        </td>
                        <td className="text-center">{row.played}</td>
                        <td className="text-center">{row.won}</td>
                        <td className="text-center">{row.drawn}</td>
                        <td className="text-center">{row.lost}</td>
                        <td className="text-center">{row.gf - row.ga >= 0 ? `+${row.gf - row.ga}` : row.gf - row.ga}</td>
                        <td className="text-right font-bold text-white">{row.pts}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>

        {/* Knockout Bracket Tree */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>ノックアウトステージ・トーナメント表</span>
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {(['R16', 'QF', 'SF', 'FINAL'] as const).map((round) => {
              const ties = tournament.knockout.filter((k) => k.round === round);
              const roundTitle =
                round === 'R16' ? 'ベスト16' : round === 'QF' ? '準々決勝' : round === 'SF' ? '準決勝' : '決勝戦';
              return (
                <div key={round} className="space-y-2.5">
                  <div className="text-xs font-bold text-sky-400 uppercase tracking-wider">{roundTitle}</div>
                  {ties.length === 0 ? (
                    <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 text-xs text-slate-500">
                      グループステージ終了後に決定
                    </div>
                  ) : (
                    ties.map((tie) => (
                      <div
                        key={tie.id}
                        className={`bg-slate-950 border rounded-xl p-3 space-y-1.5 text-xs ${
                          tie.id === tournament.currentTieId ? 'border-amber-400' : 'border-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            {tie.homeCode ? <NationFlag code={tie.homeCode} className="w-4 h-3" /> : null}
                            <span className="font-semibold text-white">
                              {NATIONS.find((n) => n.code === tie.homeCode)?.nameJa || '未定'}
                            </span>
                          </div>
                          <span className="font-mono-num font-bold text-amber-400">
                            {tie.homeScore ?? '-'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            {tie.awayCode ? <NationFlag code={tie.awayCode} className="w-4 h-3" /> : null}
                            <span className="font-semibold text-white">
                              {NATIONS.find((n) => n.code === tie.awayCode)?.nameJa || '未定'}
                            </span>
                          </div>
                          <span className="font-mono-num font-bold text-amber-400">
                            {tie.awayScore ?? '-'}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Hero Launch Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-amber-400">FIFA公式ルール準拠 · 3Dワールドカップ</div>
            <h1 className="font-display text-4xl sm:text-5xl font-black text-white tracking-tight leading-none">
              世界の頂点を掴み取れ
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              出場国・開催国スタジアム・大会年代を自由に設定し、選手入場セレモニーからイエロー/レッドカードの審判判定、固有ゴールパフォーマンスまで完全3Dで体験できます。
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950 rounded-xl p-4 border border-slate-800">
            <div className="flex items-center gap-3">
              <NationFlag code={userNation.code} className="w-11 h-7" />
              <div>
                <div className="text-[11px] text-slate-400">出場国</div>
                <div className="text-sm font-bold text-white">{userNation.nameJa} (OVR {userNation.baseRating})</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <MapPin className="w-6 h-6 text-sky-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">開催国・会場</div>
                <div className="text-sm font-bold text-white truncate">{host.nameJa}</div>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Calendar className="w-6 h-6 text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[11px] text-slate-400">年代・ルール</div>
                <div className="text-sm font-bold text-white truncate">{era.titleJa}</div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={onStartTournament}
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-colors shadow-lg"
            >
              <Trophy className="w-4 h-4" />
              <span>ワールドカップ本大会を開幕</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
              <span className="text-xs text-slate-400 whitespace-nowrap">対戦相手:</span>
              <select
                value={quickOpponent}
                onChange={(e) => setQuickOpponent(e.target.value)}
                className="bg-transparent text-xs font-bold text-white focus:outline-none"
              >
                {NATIONS.filter((n) => n.code !== selectedNationCode).map((n) => (
                  <option key={n.code} value={n.code} className="bg-slate-900">
                    {n.nameJa} (OVR {n.baseRating})
                  </option>
                ))}
              </select>
              <button
                onClick={() => onStartQuickMatch(quickOpponent)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs transition-colors whitespace-nowrap"
              >
                <Swords className="w-3.5 h-3.5" />
                <span>今すぐ3D親善試合</span>
              </button>
              <button
                onClick={() => onStartPkShootout(quickOpponent)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors whitespace-nowrap"
              >
                <Target className="w-3.5 h-3.5" />
                <span>PK戦に挑戦</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Difficulty & 3D Graphics Quality Card */}
        <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>3Dグラフィック品質設定</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {QUALITY_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  onClick={() => onSelectQuality(q.id)}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    graphicsQuality === q.id
                      ? 'bg-amber-500 border-amber-400 text-slate-950'
                      : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-extrabold">{q.label}</div>
                  <div className={`text-[10px] mt-0.5 ${graphicsQuality === q.id ? 'text-slate-900' : 'text-slate-400'}`}>
                    {q.desc}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-sky-400" />
              <span>AI難易度</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'normal', label: 'ノーマル' },
                  { id: 'pro', label: 'プロ' },
                  { id: 'world_class', label: '世界王者' },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  onClick={() => onSelectDifficulty(d.id)}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                    difficulty === d.id
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-1 border-t border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <Navigation className="w-4 h-4 text-emerald-400" />
                <span>パス予測線 &amp; パス補正</span>
              </div>
              <button
                onClick={() => onChangeShowPassLine(!showPassLine)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold border transition-colors ${
                  showPassLine
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                予測線: {showPassLine ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'strong', label: '強 (自動)' },
                  { id: 'semi', label: '標準' },
                  { id: 'manual', label: 'なし' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => onChangePassAssist(m.id)}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                    passAssist === m.id
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-1 border-t border-slate-800">
            <div className="text-sm font-bold text-white flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
              <span>選手自動切り替え</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'always', label: '自動' },
                  { id: 'air_loose', label: 'ルーズ時' },
                  { id: 'manual', label: '手動のみ' },
                ] as const
              ).map((sw) => (
                <button
                  key={sw.id}
                  onClick={() => onChangeAutoSwitch(sw.id)}
                  className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                    autoSwitch === sw.id
                      ? 'bg-cyan-400 text-slate-950'
                      : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {sw.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 1. Participating Nation Selection (16 Countries) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Flag className="w-4 h-4 text-amber-400" />
            <span>1. 出場国を選択</span>
          </h2>
          <span className="text-xs text-slate-400">全16代表国 · 選択すると初期スカッド＆ユニフォームに反映</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {NATIONS.map((n) => {
            const active = selectedNationCode === n.code;
            return (
              <button
                key={n.code}
                onClick={() => onSelectNation(n.code)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  active
                    ? 'bg-amber-500/15 border-amber-400 ring-1 ring-amber-400'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <NationFlag code={n.code} className="w-7 h-5" />
                  <span className="font-mono-num text-xs font-bold text-amber-400">{n.baseRating}</span>
                </div>
                <div className="text-xs font-bold text-white truncate">{n.nameJa}</div>
                <div className="text-[10px] text-slate-400 truncate">{n.confederation}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Host Country & Stadium + 3. Era Selection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Globe className="w-4 h-4 text-sky-400" />
            <span>2. 開催国・スタジアムを選択</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {HOST_COUNTRIES.map((h) => {
              const active = selectedHostId === h.id;
              return (
                <button
                  key={h.id}
                  onClick={() => onSelectHost(h.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-sky-500/15 border-sky-400'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold text-white">
                    <span>{h.nameJa}</span>
                    <span className="text-[10px] text-sky-400 uppercase">{h.timeOfDay}</span>
                  </div>
                  <div className="text-xs text-slate-300 font-medium mt-1">{h.stadiumNameJa}</div>
                  <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{h.atmosphereNote}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Calendar className="w-4 h-4 text-emerald-400" />
            <span>3. 大会年代を選択</span>
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ERAS.map((e) => {
              const active = selectedEraId === e.id;
              return (
                <button
                  key={e.id}
                  onClick={() => onSelectEra(e.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    active
                      ? 'bg-emerald-500/15 border-emerald-400'
                      : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-white">{e.titleJa}</span>
                    <span className="font-mono-num text-[10px] text-emerald-400">{e.teamCountLabel}</span>
                  </div>
                  <div className="text-xs text-slate-300 mt-1">{e.subtitleJa}</div>
                  <div className="text-[11px] text-slate-400 mt-1">{e.rulesBadgeJa}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
