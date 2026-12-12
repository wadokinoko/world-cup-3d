import { ERAS, NATIONS } from '../data/worldCupData';
import { GroupStanding, KnockoutTie, MatchStats, TournamentState } from '../types/game';

function sortStandings(teams: GroupStanding[]): GroupStanding[] {
  return [...teams].sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    const gdA = a.gf - a.ga;
    const gdB = b.gf - b.ga;
    if (gdB !== gdA) return gdB - gdA;
    return b.gf - a.gf;
  });
}

function simMatchScore(codeA: string, codeB: string, eraId: string, allowDraw = true): [number, number] {
  const nA = NATIONS.find((n) => n.code === codeA) || NATIONS[0];
  const nB = NATIONS.find((n) => n.code === codeB) || NATIONS[1];
  const era = ERAS.find((e) => e.id === eraId);
  const boostA = era?.featuredNations.includes(codeA) ? 3 : 0;
  const boostB = era?.featuredNations.includes(codeB) ? 3 : 0;

  const diff = (nA.baseRating + boostA - (nB.baseRating + boostB)) / 10;
  let gA = Math.max(0, Math.round(Math.random() * 2.4 + Math.max(-0.5, diff * 0.6)));
  let gB = Math.max(0, Math.round(Math.random() * 2.4 + Math.max(-0.5, -diff * 0.6)));
  if (!allowDraw && gA === gB) {
    if (Math.random() + diff * 0.1 >= 0.5) gA += 1;
    else gB += 1;
  }
  return [gA, gB];
}

export function createWorldCupTournament(
  userNationCode: string,
  hostCountryId: string,
  eraId: string,
  difficulty: 'normal' | 'pro' | 'world_class'
): TournamentState {
  const others = NATIONS.filter((n) => n.code !== userNationCode)
    .map((n) => n.code)
    .sort(() => Math.random() - 0.5);

  const pool16 = [userNationCode, ...others.slice(0, 15)];
  const groupNames = ['A', 'B', 'C', 'D'];
  const groups = groupNames.map((name, gi) => ({
    name,
    matchesPlayed: 0,
    teams: pool16.slice(gi * 4, gi * 4 + 4).map((code) => ({
      nationCode: code,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      pts: 0,
    })),
  }));

  // First opponent in Group A is index 1
  const firstOpponent = groups[0].teams[1].nationCode;

  return {
    id: `wc_${Date.now()}`,
    userNationCode,
    hostCountryId,
    eraId,
    difficulty,
    stage: 'group',
    groups,
    knockout: [],
    currentOpponentCode: firstOpponent,
  };
}

export function advanceTournamentAfterMatch(
  t: TournamentState,
  stats: MatchStats
): TournamentState {
  const next: TournamentState = JSON.parse(JSON.stringify(t));
  const userWon =
    stats.homeScore > stats.awayScore ||
    (stats.homeScore === stats.awayScore && (stats.pkHome ?? 0) > (stats.pkAway ?? 0));

  if (next.stage === 'group') {
    const grpA = next.groups[0];
    const matchday = grpA.matchesPlayed; // 0, 1, 2
    const oppCode = next.currentOpponentCode!;
    const userRow = grpA.teams.find((x) => x.nationCode === next.userNationCode)!;
    const oppRow = grpA.teams.find((x) => x.nationCode === oppCode)!;

    // Record user match
    userRow.played += 1;
    oppRow.played += 1;
    userRow.gf += stats.homeScore;
    userRow.ga += stats.awayScore;
    oppRow.gf += stats.awayScore;
    oppRow.ga += stats.homeScore;
    if (stats.homeScore > stats.awayScore) {
      userRow.won += 1;
      userRow.pts += 3;
      oppRow.lost += 1;
    } else if (stats.homeScore < stats.awayScore) {
      oppRow.won += 1;
      oppRow.pts += 3;
      userRow.lost += 1;
    } else {
      userRow.drawn += 1;
      oppRow.drawn += 1;
      userRow.pts += 1;
      oppRow.pts += 1;
    }

    // Simulate remaining Group A pairing & other 3 groups for this matchday
    const pairIndices: [number, number][][] = [
      [[0, 1], [2, 3]],
      [[0, 2], [1, 3]],
      [[0, 3], [1, 2]],
    ];
    const pairs = pairIndices[matchday] || pairIndices[0];

    // Group A second match (pairs[1])
    const a2a = grpA.teams[pairs[1][0]];
    const a2b = grpA.teams[pairs[1][1]];
    const [s1, s2] = simMatchScore(a2a.nationCode, a2b.nationCode, next.eraId, true);
    a2a.played += 1;
    a2b.played += 1;
    a2a.gf += s1;
    a2a.ga += s2;
    a2b.gf += s2;
    a2b.ga += s1;
    if (s1 > s2) {
      a2a.won += 1;
      a2a.pts += 3;
      a2b.lost += 1;
    } else if (s2 > s1) {
      a2b.won += 1;
      a2b.pts += 3;
      a2a.lost += 1;
    } else {
      a2a.drawn += 1;
      a2b.drawn += 1;
      a2a.pts += 1;
      a2b.pts += 1;
    }
    grpA.matchesPlayed += 1;

    // Groups B-D
    for (let gi = 1; gi < next.groups.length; gi++) {
      const g = next.groups[gi];
      pairs.forEach(([i1, i2]) => {
        const t1 = g.teams[i1];
        const t2 = g.teams[i2];
        const [g1, g2] = simMatchScore(t1.nationCode, t2.nationCode, next.eraId, true);
        t1.played += 1;
        t2.played += 1;
        t1.gf += g1;
        t1.ga += g2;
        t2.gf += g2;
        t2.ga += g1;
        if (g1 > g2) {
          t1.won += 1;
          t1.pts += 3;
          t2.lost += 1;
        } else if (g2 > g1) {
          t2.won += 1;
          t2.pts += 3;
          t1.lost += 1;
        } else {
          t1.drawn += 1;
          t2.drawn += 1;
          t1.pts += 1;
          t2.pts += 1;
        }
      });
      g.matchesPlayed += 1;
    }

    if (grpA.matchesPlayed < 3) {
      // Find next Group A opponent (pairs[0][1] in original order before sorting)
      const nextOppIdx = grpA.matchesPlayed === 1 ? 2 : 3;
      next.currentOpponentCode = grpA.teams[nextOppIdx].nationCode;
      return next;
    }

    // Group stage finished -> sort all groups
    next.groups.forEach((g) => {
      g.teams = sortStandings(g.teams);
    });

    const userRank = next.groups[0].teams.findIndex((x) => x.nationCode === next.userNationCode);
    if (userRank > 1) {
      next.stage = 'eliminated';
      next.currentOpponentCode = null;
      return next;
    }

    // Build Quarter-Finals (8 qualified teams from 4 groups: A1vB2, C1vD2, B1vA2, D1vC2)
    // And display R16 as QF entry
    const [A, B, C, D] = next.groups;
    const qfTies: KnockoutTie[] = [
      { id: 'QF_1', round: 'QF', homeCode: A.teams[0].nationCode, awayCode: B.teams[1].nationCode },
      { id: 'QF_2', round: 'QF', homeCode: C.teams[0].nationCode, awayCode: D.teams[1].nationCode },
      { id: 'QF_3', round: 'QF', homeCode: B.teams[0].nationCode, awayCode: A.teams[1].nationCode },
      { id: 'QF_4', round: 'QF', homeCode: D.teams[0].nationCode, awayCode: C.teams[1].nationCode },
    ];
    next.knockout = qfTies;
    next.stage = 'QF';
    const userTie = qfTies.find(
      (k) => k.homeCode === next.userNationCode || k.awayCode === next.userNationCode
    )!;
    next.currentTieId = userTie.id;
    next.currentOpponentCode =
      userTie.homeCode === next.userNationCode ? userTie.awayCode : userTie.homeCode;
    return next;
  }

  // Knockout Stage progression (QF -> SF -> FINAL -> champion)
  const currentTie = next.knockout.find((k) => k.id === next.currentTieId);
  if (currentTie) {
    const isUserHome = currentTie.homeCode === next.userNationCode;
    currentTie.homeScore = isUserHome ? stats.homeScore : stats.awayScore;
    currentTie.awayScore = isUserHome ? stats.awayScore : stats.homeScore;
    currentTie.winnerCode = userWon ? next.userNationCode : next.currentOpponentCode;
  }

  // Simulate parallel ties in current round
  const currentRound = next.stage;
  next.knockout
    .filter((k) => k.round === currentRound && !k.winnerCode)
    .forEach((tie) => {
      const [s1, s2] = simMatchScore(tie.homeCode || 'BRA', tie.awayCode || 'GER', next.eraId, false);
      tie.homeScore = s1;
      tie.awayScore = s2;
      tie.winnerCode = s1 >= s2 ? tie.homeCode : tie.awayCode;
    });

  if (!userWon) {
    next.stage = 'eliminated';
    next.currentOpponentCode = null;
    return next;
  }

  if (currentRound === 'QF') {
    const qfs = next.knockout.filter((k) => k.round === 'QF');
    const sfTies: KnockoutTie[] = [
      { id: 'SF_1', round: 'SF', homeCode: qfs[0].winnerCode || null, awayCode: qfs[1].winnerCode || null },
      { id: 'SF_2', round: 'SF', homeCode: qfs[2].winnerCode || null, awayCode: qfs[3].winnerCode || null },
    ];
    next.knockout.push(...sfTies);
    next.stage = 'SF';
    const uTie = sfTies.find((k) => k.homeCode === next.userNationCode || k.awayCode === next.userNationCode)!;
    next.currentTieId = uTie.id;
    next.currentOpponentCode = uTie.homeCode === next.userNationCode ? uTie.awayCode : uTie.homeCode;
  } else if (currentRound === 'SF') {
    const sfs = next.knockout.filter((k) => k.round === 'SF');
    const finalTie: KnockoutTie = {
      id: 'FINAL_1',
      round: 'FINAL',
      homeCode: sfs[0].winnerCode || null,
      awayCode: sfs[1].winnerCode || null,
    };
    next.knockout.push(finalTie);
    next.stage = 'FINAL';
    next.currentTieId = finalTie.id;
    next.currentOpponentCode =
      finalTie.homeCode === next.userNationCode ? finalTie.awayCode : finalTie.homeCode;
  } else if (currentRound === 'FINAL') {
    next.stage = 'champion';
    next.currentOpponentCode = null;
  }

  return next;
}
