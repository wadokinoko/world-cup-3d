import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Coins, Gem, Globe, LogIn, LogOut, Shield, ShoppingBag, Trophy, Users } from 'lucide-react';
import {
  CELEBRATIONS,
  createInitialClubState,
  ERAS,
  GACHA_POOL,
  HOST_COUNTRIES,
  MATCH_BALLS,
  MISSIONS,
  NATIONS,
  buildNationDefaultSquad,
} from './data/worldCupData';
import {
  auth,
  loadClubProfile,
  saveClubProfile,
  signInWithGoogle,
  consumeGoogleRedirectResult,
  signOutUser,
  syncLeaderboardEntry,
  testFirestoreConnection,
} from './services/firebaseService';
import {
  AutoSwitchMode,
  CelebrationId,
  ClubState,
  FormationId,
  GraphicsQuality,
  MatchEvent,
  MatchStartMode,
  MatchStats,
  PassAssistMode,
  PlayerCard,
  TournamentState,
} from './types/game';
import { advanceTournamentAfterMatch, createWorldCupTournament } from './utils/tournamentLogic';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TournamentView } from './components/TournamentView';
import { FormationPitch } from './components/FormationPitch';
import { GachaShopView } from './components/GachaShopView';
import { OnlineArenaView } from './components/OnlineArenaView';
import { MatchViewport3D } from './components/MatchViewport3D';
import { NationFlag } from './components/NationFlag';

const STORAGE_KEY = 'wc3d_club_state_v1';
const PASS_ASSIST_STORAGE_KEY = 'wc3d_pass_assist_v1';
const PASS_LINE_STORAGE_KEY = 'wc3d_show_pass_line_v1';
const AUTO_SWITCH_STORAGE_KEY = 'wc3d_auto_switch_v1';

function getDefaultClubState(): ClubState {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.ownedPlayers) && parsed.ownedPlayers.length >= 11) {
          return parsed;
        }
      }
    } catch {
      // ignore storage error
    }
  }
  const init = createInitialClubState();
  return {
    clubName: 'ジャパン・ドリームFC',
    favoriteNation: 'JPN',
    coins: 5500,
    gems: 45,
    formation: '4-3-3',
    graphicsQuality: 'high',
    activeBallId: 'ball_al_rihla',
    unlockedCelebrations: ['fist_pump', 'knee_slide', 'corner_kick'],
    unlockedBalls: ['ball_classic', 'ball_al_rihla'],
    ownedPlayers: init.ownedPlayers,
    lineupIds: init.lineupIds,
    completedMissions: [],
    elo: 1200,
    wins: 0,
    draws: 0,
    losses: 0,
    titles: 0,
    goalsFor: 0,
  };
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [club, setClub] = useState<ClubState>(getDefaultClubState);

  const [activeTab, setActiveTab] = useState<'tournament' | 'formation' | 'gacha' | 'online'>('tournament');
  const [selectedHostId, setSelectedHostId] = useState<string>('jp_kr');
  const [selectedEraId, setSelectedEraId] = useState<string>('2022');
  const [difficulty, setDifficulty] = useState<'normal' | 'pro' | 'world_class'>('pro');
  const [passAssist, setPassAssist] = useState<PassAssistMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(PASS_ASSIST_STORAGE_KEY);
      if (saved === 'strong' || saved === 'semi' || saved === 'manual') return saved;
    }
    return 'semi';
  });
  const [showPassLine, setShowPassLine] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(PASS_LINE_STORAGE_KEY);
      if (saved === 'false') return false;
    }
    return true;
  });
  const [autoSwitch, setAutoSwitch] = useState<AutoSwitchMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(AUTO_SWITCH_STORAGE_KEY);
      if (saved === 'always' || saved === 'air_loose' || saved === 'manual') return saved;
    }
    return 'always';
  });
  const [tournament, setTournament] = useState<TournamentState | null>(null);

  const [activeMatch, setActiveMatch] = useState<{
    mode: 'tournament' | 'quick' | 'online';
    opponentCode: string;
    isKnockout: boolean;
    isFinal?: boolean;
    opponentLabel?: string;
    startMode?: MatchStartMode;
  } | null>(null);

  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  };

  // Startup connection validation & Auth Gate
  useEffect(() => {
    testFirestoreConnection();
    consumeGoogleRedirectResult().catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error);
      console.error('Google sign-in redirect failed:', error);
      setToastMsg(`Googleログインに失敗しました: ${detail}`);
    });
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          const remote = await loadClubProfile(u.uid);
          if (remote) {
            setClub(remote);
          } else {
            await saveClubProfile(u.uid, club);
          }
        } catch {
          // Handled cleanly by ErrorBoundary or local fallback
        }
      }
    });
    return unsub;
  }, []);

  // Save to localStorage + debounced Firestore sync when club updates
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(club));
    } catch {
      // ignore quota
    }
    if (!authReady || !user) return;
    const timer = setTimeout(() => {
      saveClubProfile(user.uid, club).catch(() => {});
    }, 1200);
    return () => clearTimeout(timer);
  }, [club, user, authReady]);

  useEffect(() => {
    try {
      localStorage.setItem(PASS_ASSIST_STORAGE_KEY, passAssist);
    } catch {
      // ignore storage error
    }
  }, [passAssist]);

  useEffect(() => {
    try {
      localStorage.setItem(PASS_LINE_STORAGE_KEY, String(showPassLine));
    } catch {
      // ignore storage error
    }
  }, [showPassLine]);

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_SWITCH_STORAGE_KEY, autoSwitch);
    } catch {
      // ignore storage error
    }
  }, [autoSwitch]);

  const starters = useMemo(() => {
    return club.lineupIds
      .map((id) => club.ownedPlayers.find((p) => p.id === id))
      .filter((p): p is PlayerCard => Boolean(p));
  }, [club.lineupIds, club.ownedPlayers]);

  const benchPlayers = useMemo(() => {
    const starterSet = new Set(club.lineupIds);
    return club.ownedPlayers.filter((p) => !starterSet.has(p.id));
  }, [club.lineupIds, club.ownedPlayers]);

  const squadRating = useMemo(() => {
    const list = starters.length ? starters : club.ownedPlayers.slice(0, 11);
    return Math.round(list.reduce((s, p) => s + p.ovr, 0) / Math.max(1, list.length));
  }, [starters, club.ownedPlayers]);

  const handleSelectNation = (code: string) => {
    const newNationSquad = buildNationDefaultSquad(code, selectedEraId);
    setClub((prev) => {
      // Merge any gacha superstars into ownedPlayers while updating starters to chosen nation
      const existingNonStarter = prev.ownedPlayers.filter(
        (p) => !p.id.includes('_starter_')
      );
      const merged = [...newNationSquad, ...existingNonStarter].slice(0, 80);
      return {
        ...prev,
        favoriteNation: code,
        ownedPlayers: merged,
        lineupIds: newNationSquad.map((p) => p.id),
      };
    });
    showToast(`${NATIONS.find((n) => n.code === code)?.nameJa} 代表を編成しました`);
  };

  const handleSelectEra = (eraId: string) => {
    setSelectedEraId(eraId);
    const era = ERAS.find((e) => e.id === eraId);
    if (era) {
      setClub((prev) => ({
        ...prev,
        activeBallId: prev.unlockedBalls.includes(era.ballId) ? era.ballId : prev.activeBallId,
      }));
    }
  };

  const handleChangeFormation = (f: FormationId) => {
    setClub((prev) => ({ ...prev, formation: f }));
  };

  const handleSwapLineup = (slotIndex: number, playerId: string) => {
    setClub((prev) => {
      const nextLineup = [...prev.lineupIds];
      const existingIdx = nextLineup.indexOf(playerId);
      const displacedId = nextLineup[slotIndex];
      if (existingIdx >= 0) {
        nextLineup[existingIdx] = displacedId;
      }
      nextLineup[slotIndex] = playerId;
      return { ...prev, lineupIds: nextLineup };
    });
  };

  const handleAssignCelebration = (playerId: string, celebrationId: CelebrationId) => {
    setClub((prev) => ({
      ...prev,
      ownedPlayers: prev.ownedPlayers.map((p) =>
        p.id === playerId ? { ...p, celebration: celebrationId } : p
      ),
    }));
    showToast('ゴールパフォーマンスを設定しました');
  };

  const handlePullGacha = (banner: 'standard' | 'legends', count: 1 | 10) => {
    const costCoins = banner === 'standard' ? (count === 10 ? 4500 : 500) : 0;
    const costGems = banner === 'legends' ? (count === 10 ? 90 : 10) : 0;

    if (club.coins < costCoins) {
      return { pulledPlayers: [], bonusCelebration: null, error: 'コインが不足しています。試合やミッションで獲得してください。' };
    }
    if (club.gems < costGems) {
      return { pulledPlayers: [], bonusCelebration: null, error: 'ジェムが不足しています。大会優勝やミッションで獲得できます。' };
    }

    const poolBy = (r: string) => GACHA_POOL.filter((p) => p.rarity === r);

    const pickPoolForLegends = (roll: number, isGuaranteedSlot: boolean) => {
      const r = isGuaranteedSlot ? roll * 0.34 : roll;
      if (r < 0.025) return poolBy('REALITY');
      if (r < 0.08) return poolBy('GOAT');
      if (r < 0.15) return poolBy('BDOR');
      if (r < 0.24) return poolBy('LD');
      if (r < 0.34) return poolBy('AR');
      if (r < 0.46) return poolBy('PR');
      if (r < 0.60) return poolBy('GR');
      if (r < 0.78) return poolBy('UR');
      return poolBy('SSR');
    };

    const pickPoolForStandard = (roll: number, isGuaranteedSlot: boolean) => {
      const r = isGuaranteedSlot ? roll * 0.40 : roll;
      if (r < 0.005) return poolBy('REALITY');
      if (r < 0.015) return poolBy('GOAT');
      if (r < 0.030) return poolBy('BDOR');
      if (r < 0.050) return poolBy('LD');
      if (r < 0.080) return poolBy('AR');
      if (r < 0.120) return poolBy('PR');
      if (r < 0.170) return poolBy('GR');
      if (r < 0.250) return poolBy('UR');
      if (r < 0.400) return poolBy('SSR');
      if (r < 0.640) return poolBy('SR');
      if (r < 0.860) return poolBy('R');
      return poolBy('N');
    };

    const pulledPlayers: PlayerCard[] = [];
    for (let i = 0; i < count; i++) {
      const roll = Math.random();
      const guaranteed = count === 10 && i === 9;
      const pool =
        banner === 'legends' ? pickPoolForLegends(roll, guaranteed) : pickPoolForStandard(roll, guaranteed);
      const safePool = pool.length ? pool : GACHA_POOL;
      const tmpl = safePool[Math.floor(Math.random() * safePool.length)] || GACHA_POOL[0];
      pulledPlayers.push({
        ...tmpl,
        id: `gacha_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
        celebration: club.unlockedCelebrations[Math.floor(Math.random() * club.unlockedCelebrations.length)] || 'fist_pump',
        level: 1,
      });
    }

    // Bonus chance to unlock a locked goal celebration!
    let bonusCelebration: CelebrationId | null = null;
    const lockedCelebs = CELEBRATIONS.filter((c) => !club.unlockedCelebrations.includes(c.id));
    if (lockedCelebs.length > 0 && (banner === 'legends' || Math.random() < 0.35)) {
      bonusCelebration = lockedCelebs[Math.floor(Math.random() * lockedCelebs.length)].id;
    }

    setClub((prev) => {
      const updatedOwned = [...prev.ownedPlayers];
      pulledPlayers.forEach((np) => {
        const dup = updatedOwned.find((o) => o.name === np.name);
        if (dup) {
          dup.level += 1;
          dup.ovr = Math.min(99, dup.ovr + 1);
          dup.shooting = Math.min(99, dup.shooting + 1);
          dup.pace = Math.min(99, dup.pace + 1);
        } else if (updatedOwned.length < 80) {
          updatedOwned.push(np);
        }
      });
      return {
        ...prev,
        coins: prev.coins - costCoins,
        gems: prev.gems - costGems,
        ownedPlayers: updatedOwned,
        unlockedCelebrations: bonusCelebration
          ? [...prev.unlockedCelebrations, bonusCelebration]
          : prev.unlockedCelebrations,
      };
    });

    return { pulledPlayers, bonusCelebration };
  };

  const handleBuyCelebration = (id: CelebrationId, currency: 'coins' | 'gems') => {
    const item = CELEBRATIONS.find((c) => c.id === id);
    if (!item || club.unlockedCelebrations.includes(id)) return;
    if (currency === 'coins' && club.coins < item.priceCoins) {
      showToast('コインが不足しています');
      return;
    }
    if (currency === 'gems' && club.gems < item.priceGems) {
      showToast('ジェムが不足しています');
      return;
    }
    setClub((prev) => ({
      ...prev,
      coins: prev.coins - (currency === 'coins' ? item.priceCoins : 0),
      gems: prev.gems - (currency === 'gems' ? item.priceGems : 0),
      unlockedCelebrations: [...prev.unlockedCelebrations, id],
    }));
    showToast(`「${item.nameJa}」を購入しました！`);
  };

  const handleBuyBall = (ballId: string, currency: 'coins' | 'gems') => {
    const item = MATCH_BALLS.find((b) => b.id === ballId);
    if (!item || club.unlockedBalls.includes(ballId)) return;
    if (currency === 'coins' && club.coins < item.priceCoins) {
      showToast('コインが不足しています');
      return;
    }
    if (currency === 'gems' && club.gems < item.priceGems) {
      showToast('ジェムが不足しています');
      return;
    }
    setClub((prev) => ({
      ...prev,
      coins: prev.coins - (currency === 'coins' ? item.priceCoins : 0),
      gems: prev.gems - (currency === 'gems' ? item.priceGems : 0),
      unlockedBalls: [...prev.unlockedBalls, ballId],
      activeBallId: ballId,
    }));
    showToast(`試合球「${item.nameJa}」を購入＆装備しました！`);
  };

  const handleTrainPlayer = (playerId: string) => {
    if (club.coins < 600) {
      showToast('コインが不足しています');
      return;
    }
    setClub((prev) => ({
      ...prev,
      coins: prev.coins - 600,
      ownedPlayers: prev.ownedPlayers.map((p) =>
        p.id === playerId && p.ovr < 99
          ? {
              ...p,
              level: p.level + 1,
              ovr: Math.min(99, p.ovr + 1),
              pace: Math.min(99, p.pace + 1),
              shooting: Math.min(99, p.shooting + 1),
              passing: Math.min(99, p.passing + 1),
              dribbling: Math.min(99, p.dribbling + 1),
            }
          : p
      ),
    }));
  };

  const handleClaimMission = (missionId: string) => {
    const m = MISSIONS.find((x) => x.id === missionId);
    if (!m || club.completedMissions.includes(missionId)) return;
    setClub((prev) => ({
      ...prev,
      coins: prev.coins + m.rewardCoins,
      gems: prev.gems + m.rewardGems,
      completedMissions: [...prev.completedMissions, missionId],
    }));
    showToast(`ミッション達成報酬: +${m.rewardCoins}コイン / +${m.rewardGems}ジェム`);
  };

  const handleMatchComplete = (stats: MatchStats, _events: MatchEvent[]) => {
    const userWon =
      stats.homeScore > stats.awayScore ||
      (stats.homeScore === stats.awayScore && (stats.pkHome ?? 0) > (stats.pkAway ?? 0));
    const isDraw = stats.homeScore === stats.awayScore && stats.pkHome === undefined;

    let nextTournamentState = tournament;
    let wonTitle = false;
    if (activeMatch?.mode === 'tournament' && tournament) {
      nextTournamentState = advanceTournamentAfterMatch(tournament, stats);
      setTournament(nextTournamentState);
      if (nextTournamentState.stage === 'champion') {
        wonTitle = true;
      }
    }

    const coinReward = (userWon ? 900 : isDraw ? 450 : 250) + stats.homeScore * 120 + (wonTitle ? 3500 : 0);
    const gemReward = (userWon ? 4 : 1) + (wonTitle ? 25 : 0);
    const eloDelta = userWon ? 24 : isDraw ? 4 : -14;

    setClub((prev) => {
      const updated: ClubState = {
        ...prev,
        coins: prev.coins + coinReward,
        gems: prev.gems + gemReward,
        wins: prev.wins + (userWon ? 1 : 0),
        draws: prev.draws + (isDraw ? 1 : 0),
        losses: prev.losses + (!userWon && !isDraw ? 1 : 0),
        titles: prev.titles + (wonTitle ? 1 : 0),
        goalsFor: prev.goalsFor + stats.homeScore,
        elo: Math.max(800, prev.elo + eloDelta),
      };
      if (user) {
        syncLeaderboardEntry(user.uid, updated, squadRating).catch(() => {});
      }
      return updated;
    });

    showToast(`試合報酬: +${coinReward}コイン / +${gemReward}ジェム`);
  };

  // Render full-viewport 3D Match when active
  if (activeMatch) {
    const homeNation = NATIONS.find((n) => n.code === club.favoriteNation) || NATIONS[0];
    const awayNation = NATIONS.find((n) => n.code === activeMatch.opponentCode) || NATIONS[1];
    const host = HOST_COUNTRIES.find((h) => h.id === (tournament?.hostCountryId || selectedHostId)) || HOST_COUNTRIES[0];
    const era = ERAS.find((e) => e.id === (tournament?.eraId || selectedEraId)) || ERAS[4];
    const ball = MATCH_BALLS.find((b) => b.id === club.activeBallId) || MATCH_BALLS[0];
    const awaySquad = buildNationDefaultSquad(awayNation.code, era.id);

    return (
      <ErrorBoundary>
        <MatchViewport3D
          homeNation={homeNation}
          awayNation={awayNation}
          host={host}
          homeSquad={starters.length >= 11 ? starters : buildNationDefaultSquad(homeNation.code, era.id)}
          benchPlayers={benchPlayers}
          awaySquad={awaySquad}
          homeFormation={club.formation}
          awayFormation="4-3-3"
          ball={ball}
          quality={club.graphicsQuality}
          isKnockout={activeMatch.isKnockout}
          isFinal={Boolean(activeMatch.isFinal)}
          difficulty={difficulty}
          eraLabel={era.titleJa}
          startMode={activeMatch.startMode}
          passAssist={passAssist}
          showPassLine={showPassLine}
          autoSwitch={autoSwitch}
          onPassAssistChange={setPassAssist}
          onShowPassLineChange={setShowPassLine}
          onAutoSwitchChange={setAutoSwitch}
          onQualityChange={(q: GraphicsQuality) => setClub((p) => ({ ...p, graphicsQuality: q }))}
          onMatchComplete={handleMatchComplete}
          onExitMatch={() => setActiveMatch(null)}
        />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col">
        {/* Clean 3-Zone Top Bar */}
        <header className="sticky top-0 z-30 bg-[#090d16]/95 border-b border-slate-800 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            onClick={() => setActiveTab('tournament')}
            className="font-display text-xl sm:text-2xl font-black tracking-tight text-white whitespace-nowrap shrink-0"
          >
            WORLD CUP 3D
          </button>

          {/* Zone 2: Clean Single-line Nav Links */}
          <nav className="flex items-center gap-3 sm:gap-6 overflow-x-auto">
            {[
              { id: 'tournament', label: '大会・試合', icon: Trophy },
              { id: 'formation', label: 'チーム編成', icon: Users },
              { id: 'gacha', label: 'ガチャ・ショップ', icon: ShoppingBag },
              { id: 'online', label: 'オンライン・順位', icon: Globe },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id as typeof activeTab)}
                className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-amber-400 text-amber-400'
                    : 'border-transparent text-slate-300 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Zone 3: Currencies & Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:flex items-center gap-3 text-xs font-mono-num font-bold text-slate-200">
              <span className="inline-flex items-center gap-1 text-amber-400">
                <Coins className="w-3.5 h-3.5" />
                {club.coins.toLocaleString()}
              </span>
              <span className="text-slate-600">/</span>
              <span className="inline-flex items-center gap-1 text-sky-400">
                <Gem className="w-3.5 h-3.5" />
                {club.gems.toLocaleString()}
              </span>
            </div>

            {user ? (
              <button
                onClick={() => signOutUser()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
              >
                <NationFlag code={club.favoriteNation} className="w-4 h-3" />
                <span className="max-w-[90px] truncate">{club.clubName}</span>
                <LogOut className="w-3.5 h-3.5 text-slate-400" />
              </button>
            ) : (
              <button
                onClick={() => signInWithGoogle().catch((error: unknown) => {
                  const detail = error instanceof Error ? error.message : String(error);
                  console.error('Google sign-in start failed:', error);
                  showToast(`Googleログインを開始できませんでした: ${detail}`);
                })}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>ログイン</span>
              </button>
            )}
          </div>
        </header>

        {/* Notification Toast */}
        {toastMsg && (
          <div className="fixed bottom-5 right-5 z-50 bg-slate-900 border border-amber-400 text-amber-200 px-4 py-2.5 rounded-xl text-xs font-bold shadow-2xl">
            {toastMsg}
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 pb-12">
          {activeTab === 'tournament' && (
            <TournamentView
              selectedNationCode={club.favoriteNation}
              selectedHostId={selectedHostId}
              selectedEraId={selectedEraId}
              difficulty={difficulty}
              graphicsQuality={club.graphicsQuality}
              passAssist={passAssist}
              showPassLine={showPassLine}
              autoSwitch={autoSwitch}
              tournament={tournament}
              onSelectNation={handleSelectNation}
              onSelectHost={setSelectedHostId}
              onSelectEra={handleSelectEra}
              onSelectDifficulty={setDifficulty}
              onSelectQuality={(q) => setClub((p) => ({ ...p, graphicsQuality: q }))}
              onChangePassAssist={setPassAssist}
              onChangeShowPassLine={setShowPassLine}
              onChangeAutoSwitch={setAutoSwitch}
              onStartTournament={() =>
                setTournament(
                  createWorldCupTournament(club.favoriteNation, selectedHostId, selectedEraId, difficulty)
                )
              }
              onResetTournament={() => setTournament(null)}
              onPlayTournamentMatch={() => {
                if (!tournament?.currentOpponentCode) return;
                setActiveMatch({
                  mode: 'tournament',
                  opponentCode: tournament.currentOpponentCode,
                  isKnockout: tournament.stage !== 'group',
                  isFinal: tournament.stage === 'FINAL',
                  startMode: 'full_match',
                });
              }}
              onStartQuickMatch={(oppCode) =>
                setActiveMatch({
                  mode: 'quick',
                  opponentCode: oppCode,
                  isKnockout: true,
                  isFinal: false,
                  startMode: 'full_match',
                })
              }
              onStartPkShootout={(oppCode) =>
                setActiveMatch({
                  mode: 'quick',
                  opponentCode: oppCode,
                  isKnockout: true,
                  isFinal: false,
                  startMode: 'pk_shootout',
                })
              }
            />
          )}

          {activeTab === 'formation' && (
            <FormationPitch
              club={club}
              onChangeFormation={handleChangeFormation}
              onSwapLineup={handleSwapLineup}
              onAssignCelebration={handleAssignCelebration}
            />
          )}

          {activeTab === 'gacha' && (
            <GachaShopView
              club={club}
              onPullGacha={handlePullGacha}
              onBuyCelebration={handleBuyCelebration}
              onBuyBall={handleBuyBall}
              onEquipBall={(ballId) => setClub((p) => ({ ...p, activeBallId: ballId }))}
              onTrainPlayer={handleTrainPlayer}
            />
          )}

          {activeTab === 'online' && (
            <OnlineArenaView
              user={user}
              club={club}
              squadRating={squadRating}
              selectedHostId={selectedHostId}
              selectedEraId={selectedEraId}
              onStartOnlineMatch={(oppCode, oppLabel) =>
                setActiveMatch({
                  mode: 'online',
                  opponentCode: oppCode,
                  opponentLabel: oppLabel,
                  isKnockout: true,
                })
              }
              onClaimMission={handleClaimMission}
              onUpdateClubName={(name) => {
                setClub((p) => ({ ...p, clubName: name }));
                showToast('クラブ名を更新しました');
              }}
            />
          )}
        </main>
      </div>
    </ErrorBoundary>
  );
}
