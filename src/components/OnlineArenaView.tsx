import React, { useEffect, useRef, useState } from 'react';
import { Award, Check, Crown, Globe, LogIn, RefreshCw, Swords, Trophy, Users, Wifi, Zap } from 'lucide-react';
import { User } from 'firebase/auth';
import { MISSIONS, NATIONS } from '../data/worldCupData';
import { ClubState, LeaderboardEntry } from '../types/game';
import { fetchGlobalLeaderboard, signInWithGoogle, syncLeaderboardEntry } from '../services/firebaseService';
import { NationFlag } from './NationFlag';

interface LobbyRoom {
  id: string;
  code: string;
  hostName: string;
  hostNation: string;
  hostElo: number;
  hostCountryId: string;
  eraId: string;
}

interface OnlineArenaViewProps {
  user: User | null;
  club: ClubState;
  squadRating: number;
  selectedHostId: string;
  selectedEraId: string;
  onStartOnlineMatch: (opponentNation: string, opponentName: string, roomCode: string) => void;
  onClaimMission: (missionId: string) => void;
  onUpdateClubName: (name: string) => void;
}

function resolveWebSocketUrl(): string {
  const configured = import.meta.env.VITE_WS_URL?.trim();
  if (configured) {
    let url = configured;
    if (url.startsWith('https://')) {
      url = 'wss://' + url.slice('https://'.length);
    } else if (url.startsWith('http://')) {
      url = 'ws://' + url.slice('http://'.length);
    } else if (!url.startsWith('ws://') && !url.startsWith('wss://')) {
      const protocol = window.location.protocol === 'https:' ? 'wss://' : 'ws://';
      url = protocol + url;
    }
    try {
      const parsed = new URL(url);
      if (!parsed.pathname || parsed.pathname === '/') {
        parsed.pathname = '/ws';
      }
      return parsed.toString();
    } catch {
      return url.endsWith('/ws') ? url : `${url.replace(/\/+$/, '')}/ws`;
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export const OnlineArenaView: React.FC<OnlineArenaViewProps> = ({
  user,
  club,
  squadRating,
  selectedHostId,
  selectedEraId,
  onStartOnlineMatch,
  onClaimMission,
  onUpdateClubName,
}) => {
  const wsRef = useRef<WebSocket | null>(null);
  const clubMetaRef = useRef({
    clubName: club.clubName,
    nationCode: club.favoriteNation,
    elo: club.elo,
    squadRating,
  });
  clubMetaRef.current = {
    clubName: club.clubName,
    nationCode: club.favoriteNation,
    elo: club.elo,
    squadRating,
  };

  const [wsConnected, setWsConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(1);
  const [openRooms, setOpenRooms] = useState<LobbyRoom[]>([]);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [roomError, setRoomError] = useState<string | null>(null);

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [syncingBoard, setSyncingBoard] = useState(false);
  const [editingName, setEditingName] = useState(club.clubName);

  // Connect to WebSocket PvP Matchmaking Server (local, Render fullstack, or Vercel + VITE_WS_URL on Render)
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      const ws = new WebSocket(resolveWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setWsConnected(true);
        ws.send(
          JSON.stringify({
            type: 'register',
            ...clubMetaRef.current,
          })
        );
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'pong') return;
          if (msg.type === 'welcome' || msg.type === 'lobby_update') {
            setOnlineCount(msg.onlineCount || 1);
            setOpenRooms(msg.openRooms || []);
          } else if (msg.type === 'room_created') {
            setActiveRoomCode(msg.room.code);
            setRoomError(null);
          } else if (msg.type === 'room_error') {
            setRoomError(msg.message);
          } else if (msg.type === 'match_ready') {
            const isHost = msg.role === 'home';
            const oppNation = isHost ? msg.room.guestNation || 'BRA' : msg.room.hostNation || 'FRA';
            const oppName = isHost ? msg.room.guestName || 'Online Rival' : msg.room.hostName || 'Online Host';
            setActiveRoomCode(null);
            onStartOnlineMatch(oppNation, oppName, msg.room.code);
          }
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!disposed) {
          attempt += 1;
          const delay = Math.min(10000, 2000 + attempt * 1000);
          reconnectTimer = window.setTimeout(connect, delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, []);

  const loadLeaderboard = async () => {
    if (!user) return;
    setLoadingBoard(true);
    try {
      const list = await fetchGlobalLeaderboard();
      setLeaderboard(list);
    } finally {
      setLoadingBoard(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadLeaderboard();
    }
  }, [user]);

  const handleSyncRanking = async () => {
    if (!user) return;
    setSyncingBoard(true);
    try {
      await syncLeaderboardEntry(user.uid, club, squadRating);
      await loadLeaderboard();
    } finally {
      setSyncingBoard(false);
    }
  };

  const handleCreateRoom = () => {
    setRoomError(null);
    wsRef.current?.send(
      JSON.stringify({
        type: 'create_room',
        nationCode: club.favoriteNation,
        hostCountryId: selectedHostId,
        eraId: selectedEraId,
      })
    );
  };

  const handleJoinRoom = (codeOrId: string, isId = false) => {
    setRoomError(null);
    wsRef.current?.send(
      JSON.stringify({
        type: 'join_room',
        code: isId ? undefined : codeOrId,
        roomId: isId ? codeOrId : undefined,
        nationCode: club.favoriteNation,
      })
    );
  };

  const handleQuickMatch = () => {
    setRoomError(null);
    wsRef.current?.send(
      JSON.stringify({
        type: 'quick_match',
        nationCode: club.favoriteNation,
        hostCountryId: selectedHostId,
        eraId: selectedEraId,
      })
    );
  };

  const handleLeaveRoom = () => {
    wsRef.current?.send(JSON.stringify({ type: 'leave_room' }));
    setActiveRoomCode(null);
  };

  const getMissionValue = (metric: (typeof MISSIONS)[number]['metric']) => {
    if (metric === 'wins') return club.wins;
    if (metric === 'goalsFor') return club.goalsFor;
    if (metric === 'titles') return club.titles;
    if (metric === 'playersOwned') return club.ownedPlayers.length;
    if (metric === 'celebrationsOwned') return club.unlockedCelebrations.length;
    return club.elo;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Real-Time Online PvP Matchmaking (5 cols) */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <Swords className="w-5 h-5 text-amber-400" />
                <span>オンライン対戦アリーナ</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                リアルタイムWebSocketルームで他プレイヤーと対人戦
              </p>
            </div>
            <div className="text-right text-xs font-mono-num">
              <div className={`font-bold flex items-center gap-1 ${wsConnected ? 'text-emerald-400' : 'text-slate-400'}`}>
                <Wifi className="w-3.5 h-3.5" />
                <span>{wsConnected ? `接続中 (${onlineCount}人)` : '再接続中'}</span>
              </div>
              <div className="text-amber-400 font-bold">ELO {club.elo}</div>
            </div>
          </div>

          {roomError && (
            <div className="bg-rose-950/80 border border-rose-500/50 text-rose-200 px-3 py-2 rounded-lg text-xs">
              {roomError}
            </div>
          )}

          {activeRoomCode ? (
            <div className="bg-slate-950 border border-amber-500/60 rounded-xl p-5 text-center space-y-3">
              <div className="text-xs text-amber-400 font-semibold">対戦相手を待機中...</div>
              <div className="font-mono-num text-3xl font-black tracking-widest text-white">
                {activeRoomCode}
              </div>
              <p className="text-xs text-slate-400">
                この6桁のルームコードをフレンドに共有するか、別ウィンドウから参加できます。
              </p>
              <button
                onClick={handleLeaveRoom}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
              >
                待機をキャンセル
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleQuickMatch}
                  className="py-3 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs transition-colors"
                >
                  クイックマッチ参加
                </button>
                <button
                  onClick={handleCreateRoom}
                  className="py-3 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-colors"
                >
                  対戦ルームを作成
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="ルームコード (例: AB12CD)"
                  maxLength={8}
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono-num text-white focus:outline-none focus:border-amber-400"
                />
                <button
                  onClick={() => handleJoinRoom(joinCodeInput)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
                >
                  参加
                </button>
              </div>
            </div>
          )}

          {/* Open Rooms List */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-400">公開中の対戦ルーム ({openRooms.length})</div>
            {openRooms.length === 0 ? (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-xs text-slate-500 text-center">
                現在待機中の公開ルームはありません。ルームを作成するか、下のランクマッチAI模擬戦もお試しいただけます。
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {openRooms.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <NationFlag code={r.hostNation} className="w-6 h-4" />
                      <div>
                        <div className="text-xs font-bold text-white">{r.hostName}</div>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          ELO {r.hostElo} · {r.code}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => handleJoinRoom(r.id, true)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
                    >
                      対戦する
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={() => {
                const rival = NATIONS[Math.floor(Math.random() * NATIONS.length)];
                onStartOnlineMatch(rival.code, `${rival.nameJa} ランク選抜`, 'RANKED');
              }}
              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 transition-colors"
            >
              オンライン・ランク戦（ELOレート変動マッチ）へ即時出撃
            </button>
          </div>
        </div>

        {/* Right: Global World Rankings Leaderboard (7 cols) */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl font-bold text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-sky-400" />
                <span>オンライン世界ランキング</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Firebase Firestore リアルタイム世界順位表 (ELOレーティング順)
              </p>
            </div>

            {user ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleSyncRanking}
                  disabled={syncingBoard}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors"
                >
                  <Crown className="w-3.5 h-3.5" />
                  <span>{syncingBoard ? '登録中...' : '自分の記録を登録'}</span>
                </button>
                <button
                  onClick={loadLeaderboard}
                  disabled={loadingBoard}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200"
                  aria-label="Refresh Leaderboard"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingBoard ? 'animate-spin' : ''}`} />
                </button>
              </div>
            ) : (
              <button
                onClick={() => signInWithGoogle()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition-colors"
              >
                <LogIn className="w-4 h-4" />
                <span>Googleログインで世界ランキング参加</span>
              </button>
            )}
          </div>

          {/* Club Name Editor */}
          <div className="flex flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-3">
            <span className="text-xs text-slate-400">クラブ名:</span>
            <input
              value={editingName}
              onChange={(e) => setEditingName(e.target.value)}
              maxLength={40}
              className="flex-1 min-w-[160px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
            />
            <button
              onClick={() => onUpdateClubName(editingName.trim() || 'World Cup FC')}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
            >
              クラブ名を保存
            </button>
          </div>

          {!user ? (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center space-y-3">
              <Trophy className="w-10 h-10 text-amber-400 mx-auto" />
              <div className="text-sm font-bold text-white">世界ランキング閲覧・参加にはログインが必要です</div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Googleアカウントでログインすると、獲得選手・ゴールパフォーマンス・コイン/ジェムのクラウド保存と世界ランキングへの登録が有効になります。
              </p>
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-8 text-center text-xs text-slate-400">
              まだ登録されているランキングデータがありません。「自分の記録を登録」を押して最初のチャンピオンになりましょう！
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono-num">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-800">
                    <th className="text-left py-2">順位</th>
                    <th className="text-left py-2">クラブ / 代表</th>
                    <th className="text-center py-2">戦績</th>
                    <th className="text-center py-2">W杯優勝</th>
                    <th className="text-center py-2">OVR</th>
                    <th className="text-right py-2">ELO</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.map((entry, idx) => {
                    const isSelf = entry.ownerId === user.uid;
                    return (
                      <tr
                        key={entry.ownerId}
                        className={`border-b border-slate-800/60 ${
                          isSelf ? 'bg-amber-500/10 text-amber-300 font-bold' : 'text-slate-200'
                        }`}
                      >
                        <td className="py-2.5 font-bold">#{idx + 1}</td>
                        <td className="py-2.5 flex items-center gap-2 font-sans">
                          <NationFlag code={entry.nationCode} className="w-5 h-3.5" />
                          <span className="truncate max-w-[160px]">{entry.clubName}</span>
                        </td>
                        <td className="text-center">
                          {entry.wins}W-{entry.draws}D-{entry.losses}L
                        </td>
                        <td className="text-center text-amber-400">{entry.titles}</td>
                        <td className="text-center">{entry.squadRating}</td>
                        <td className="text-right font-extrabold text-white">{entry.elo}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Missions & Challenges Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-400" />
            <span>ワールドカップ・ミッション報酬</span>
          </h3>
          <span className="text-xs text-slate-400">目標達成でガチャ用コイン・ジェムを獲得</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {MISSIONS.map((m) => {
            const val = getMissionValue(m.metric);
            const reached = val >= m.target;
            const claimed = club.completedMissions.includes(m.id);
            return (
              <div
                key={m.id}
                className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="text-xs font-bold text-white">{m.titleJa}</div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-snug">{m.descriptionJa}</div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[11px] font-mono-num text-slate-300">
                    <span>
                      {Math.min(val, m.target)}/{m.target}
                    </span>
                    <span className="text-amber-400">
                      +{m.rewardCoins}C / +{m.rewardGems}G
                    </span>
                  </div>
                  <button
                    disabled={!reached || claimed}
                    onClick={() => onClaimMission(m.id)}
                    className={`w-full py-1.5 rounded-lg text-xs font-bold transition-colors ${
                      claimed
                        ? 'bg-slate-900 text-emerald-400 border border-slate-800'
                        : reached
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-slate-900 text-slate-500 border border-slate-800'
                    }`}
                  >
                    {claimed ? '受取済' : reached ? '報酬を受け取る' : '未達成'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
