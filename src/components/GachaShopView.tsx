import React, { useState } from 'react';
import { Check, Coins, Crown, Gem, ShoppingBag, Sparkles, Star, Zap } from 'lucide-react';
import { CELEBRATIONS, GACHA_POOL, MATCH_BALLS, RARITY_META, normalizeRarity } from '../data/worldCupData';
import { CelebrationId, ClubState, PlayerCard } from '../types/game';
import { soundEngine } from '../utils/soundEngine';
import { LuxuryPlayerCard } from './LuxuryPlayerCard';

interface GachaShopViewProps {
  club: ClubState;
  onPullGacha: (banner: 'standard' | 'legends', count: 1 | 10) => {
    pulledPlayers: PlayerCard[];
    bonusCelebration: CelebrationId | null;
    error?: string;
  };
  onBuyCelebration: (id: CelebrationId, currency: 'coins' | 'gems') => void;
  onBuyBall: (ballId: string, currency: 'coins' | 'gems') => void;
  onEquipBall: (ballId: string) => void;
  onTrainPlayer: (playerId: string) => void;
}

export const GachaShopView: React.FC<GachaShopViewProps> = ({
  club,
  onPullGacha,
  onBuyCelebration,
  onBuyBall,
  onEquipBall,
  onTrainPlayer,
}) => {
  const [subTab, setSubTab] = useState<'gacha' | 'shop_celebrations' | 'shop_balls' | 'training'>('gacha');
  const [pullResult, setPullResult] = useState<{
    pulledPlayers: PlayerCard[];
    bonusCelebration: CelebrationId | null;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handlePull = (banner: 'standard' | 'legends', count: 1 | 10) => {
    const res = onPullGacha(banner, count);
    if (res.error) {
      setNotice(res.error);
      return;
    }
    soundEngine.playGoalFanfare();
    setNotice(null);
    setPullResult({ pulledPlayers: res.pulledPlayers, bonusCelebration: res.bonusCelebration });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      {/* Header & Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">スカウトガチャ & クラブショップ</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            伝説のワールドカップ選手を獲得し、ゴールパフォーマンスや公式マッチボールを購入できます
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
          {[
            { id: 'gacha', label: '選手ガチャ', icon: Sparkles },
            { id: 'shop_celebrations', label: 'ゴールパフォーマンス', icon: Crown },
            { id: 'shop_balls', label: '公式試合球', icon: ShoppingBag },
            { id: 'training', label: '選手強化', icon: Zap },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                subTab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              <t.icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="bg-rose-950/90 border border-rose-500/60 text-rose-200 px-4 py-3 rounded-xl text-xs font-semibold">
          {notice}
        </div>
      )}

      {/* GACHA TAB */}
      {subTab === 'gacha' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Standard Scout */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold text-sky-400">コインスカウト</div>
                <h3 className="font-display text-2xl font-extrabold text-white mt-0.5">
                  ワールドカップ代表スカウト
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  現役スターから若手有望株まで幅広く獲得。重複時は自動でOVRが+1強化されます。
                </p>
              </div>
              <Coins className="w-7 h-7 text-amber-400 shrink-0" />
            </div>

            <div className="text-xs text-slate-300 bg-slate-950 rounded-xl p-3 border border-slate-800 flex flex-wrap gap-x-3 gap-y-1 font-mono-num">
              <span className="text-cyan-300 font-bold">REALITY: 0.5%</span>
              <span>·</span>
              <span className="text-amber-300 font-bold">GOAT: 1%</span>
              <span>·</span>
              <span className="text-yellow-300">BDOR: 1.5%</span>
              <span>·</span>
              <span className="text-pink-300">LD: 2%</span>
              <span>·</span>
              <span className="text-emerald-300">AR: 3%</span>
              <span>·</span>
              <span className="text-indigo-200">PR: 4%</span>
              <span>·</span>
              <span>GR〜N: 88% (10連でSSR以上1枠確定)</span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => handlePull('standard', 1)}
                className="py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-sm transition-colors"
              >
                1回スカウト (500 コイン)
              </button>
              <button
                onClick={() => handlePull('standard', 10)}
                className="py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm transition-colors"
              >
                10連スカウト (4,500 コイン)
              </button>
            </div>
          </div>

          {/* Legends Icon Scout */}
          <div className="bg-gradient-to-br from-slate-900 via-[#151c31] to-amber-950/30 border border-amber-500/40 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-semibold text-amber-400">レジェンドプレミアム</div>
                <h3 className="font-display text-2xl font-extrabold text-white mt-0.5">
                  歴代レジェンド・REALITY &amp; GOAT ガチャ
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  REALITY・GOAT・バロンドール・ダイアモンドなど全上位レアリティが超高確率で排出！SSR以上確定！
                </p>
              </div>
              <Gem className="w-7 h-7 text-sky-400 shrink-0" />
            </div>

            <div className="text-xs text-amber-200 bg-slate-950/80 rounded-xl p-3 border border-amber-500/30 flex flex-wrap gap-x-3 gap-y-1 font-mono-num">
              <span className="text-cyan-300 font-bold">REALITY: 2.5%</span>
              <span>·</span>
              <span className="text-amber-300 font-bold">GOAT: 5.5%</span>
              <span>·</span>
              <span className="text-yellow-300">BDOR: 7%</span>
              <span>·</span>
              <span className="text-pink-300">LD: 9%</span>
              <span>·</span>
              <span className="text-emerald-300">AR/PR/GR: 36%</span>
              <span>·</span>
              <span>UR/SSR: 40% (10連でAR以上確定)</span>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => handlePull('legends', 1)}
                className="py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm transition-colors"
              >
                1回引く (10 ジェム)
              </button>
              <button
                onClick={() => handlePull('legends', 10)}
                className="py-3 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-500 hover:from-amber-300 hover:to-yellow-400 text-slate-950 font-extrabold text-sm transition-colors"
              >
                10連プレミアム (90 ジェム)
              </button>
            </div>
          </div>

          {/* Featured Pool Showcase */}
          <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400" />
                <span>ピックアップ豪華カード＆全12レアリティ一覧</span>
              </h4>
              <div className="flex flex-wrap gap-2 text-[10px] font-mono-num text-slate-400">
                <span>REALITY</span>
                <span>/</span>
                <span>GOAT</span>
                <span>/</span>
                <span>BDOR</span>
                <span>/</span>
                <span>LD</span>
                <span>/</span>
                <span>AR</span>
                <span>/</span>
                <span>PR</span>
                <span>/</span>
                <span>GR</span>
                <span>/</span>
                <span>UR</span>
                <span>/</span>
                <span>SSR</span>
                <span>/</span>
                <span>SR</span>
                <span>/</span>
                <span>R</span>
                <span>/</span>
                <span>N</span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
              {GACHA_POOL.slice(0, 24).map((p, i) => (
                <LuxuryPlayerCard
                  key={i}
                  player={p}
                  variant="gacha"
                  highlight={RARITY_META[normalizeRarity(p.rarity)].rank >= 8}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CELEBRATIONS SHOP */}
      {subTab === 'shop_celebrations' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {CELEBRATIONS.map((c) => {
            const owned = club.unlockedCelebrations.includes(c.id);
            return (
              <div
                key={c.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold ${RARITY_META[normalizeRarity(c.rarity)].textColor}`}>
                      {c.isDefault ? '初期解放' : RARITY_META[normalizeRarity(c.rarity)].labelJa}
                    </span>
                    {owned && (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                        <Check className="w-3.5 h-3.5" /> 所持済
                      </span>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-white">{c.nameJa}</h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{c.descriptionJa}</p>
                </div>

                {owned ? (
                  <div className="text-center py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-emerald-400 font-semibold">
                    チーム編成画面で選手に装備可能
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => {
                        soundEngine.playUiClick();
                        onBuyCelebration(c.id, 'coins');
                      }}
                      className="py-2 px-2 rounded-lg bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-xs font-bold text-white transition-colors font-mono-num"
                    >
                      {c.priceCoins} コイン
                    </button>
                    <button
                      onClick={() => {
                        soundEngine.playUiClick();
                        onBuyCelebration(c.id, 'gems');
                      }}
                      className="py-2 px-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white transition-colors font-mono-num"
                    >
                      {c.priceGems} ジェム
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* MATCH BALLS SHOP */}
      {subTab === 'shop_balls' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {MATCH_BALLS.map((b) => {
            const owned = club.unlockedBalls.includes(b.id);
            const equipped = club.activeBallId === b.id;
            return (
              <div
                key={b.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-sky-400 font-semibold">{b.eraLabel}</div>
                    <h3 className="text-lg font-bold text-white mt-0.5">{b.nameJa}</h3>
                  </div>
                  <div
                    className="w-11 h-11 rounded-full border-2 border-white/20 shrink-0 shadow-inner"
                    style={{
                      background: `radial-gradient(circle at 35% 35%, ${b.primaryColor}, ${b.accentColor})`,
                    }}
                  />
                </div>

                {owned ? (
                  <button
                    onClick={() => {
                      soundEngine.playUiClick();
                      onEquipBall(b.id);
                    }}
                    className={`w-full py-2.5 rounded-xl text-xs font-bold transition-colors ${
                      equipped
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 hover:bg-slate-700 text-white'
                    }`}
                  >
                    {equipped ? '試合球として装備中' : 'このボールを装備する'}
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => onBuyBall(b.id, 'coins')}
                      className="py-2.5 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-xs font-bold text-white transition-colors font-mono-num"
                    >
                      {b.priceCoins} コイン
                    </button>
                    <button
                      onClick={() => onBuyBall(b.id, 'gems')}
                      className="py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white transition-colors font-mono-num"
                    >
                      {b.priceGems} ジェム
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* PLAYER TRAINING */}
      {subTab === 'training' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-white">スペシャル・フィジカル＆テクニック強化</h3>
              <p className="text-xs text-slate-400">600コインで選手のOVRと全能力を+1トレーニング強化できます（上限OVR 99）</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[500px] overflow-y-auto pr-1">
            {club.ownedPlayers.slice(0, 40).map((p) => (
              <div key={p.id} className="flex items-center gap-2">
                <LuxuryPlayerCard player={p} variant="compact" className="flex-1 min-w-0" />
                <button
                  disabled={p.ovr >= 99 || club.coins < 600}
                  onClick={() => {
                    soundEngine.playUiClick();
                    onTrainPlayer(p.id);
                  }}
                  className="px-3 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  +1強化 (600)
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Gacha Pull Reveal Modal */}
      {pullResult && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 flex items-center justify-center p-4">
          <div className="max-w-5xl w-full bg-slate-900 border border-amber-500/50 rounded-2xl p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400">
                <Sparkles className="w-6 h-6" />
                <h3 className="font-display text-2xl font-extrabold">スカウト獲得結果</h3>
              </div>
              <button
                onClick={() => setPullResult(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
              >
                閉じる
              </button>
            </div>

            {pullResult.bonusCelebration && (
              <div className="bg-amber-950/70 border border-amber-400/50 rounded-xl px-4 py-3 text-xs text-amber-200 font-bold">
                ボーナス解放：ゴールパフォーマンス「
                {CELEBRATIONS.find((c) => c.id === pullResult.bonusCelebration)?.nameJa}」を獲得しました！
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4 pt-1">
              {[...pullResult.pulledPlayers]
                .sort((a, b) => RARITY_META[normalizeRarity(b.rarity)].rank - RARITY_META[normalizeRarity(a.rarity)].rank)
                .map((p, idx) => (
                  <LuxuryPlayerCard
                    key={`${p.id}_${idx}`}
                    player={p}
                    variant="gacha"
                    showStats
                    highlight={RARITY_META[normalizeRarity(p.rarity)].rank >= 7}
                  />
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
