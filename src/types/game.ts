export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type FormationId = '4-3-3' | '4-2-3-1' | '3-5-2' | '4-4-2' | '5-3-2';

export type PositionRole = 'GK' | 'LB' | 'CB' | 'RB' | 'CDM' | 'CM' | 'CAM' | 'LW' | 'RW' | 'ST';

export type CelebrationId =
  | 'fist_pump'
  | 'knee_slide'
  | 'corner_kick'
  | 'backflip'
  | 'samurai_salute'
  | 'airplane'
  | 'shush'
  | 'crown';

export type RarityTier =
  | 'REALITY'
  | 'GOAT'
  | 'BDOR'
  | 'LD'
  | 'AR'
  | 'PR'
  | 'GR'
  | 'UR'
  | 'SSR'
  | 'SR'
  | 'R'
  | 'N'
  | 'icon'
  | 'world_class'
  | 'pro'
  | 'rising';

export type CameraAngleId = 'broadcast' | 'action' | 'tactical' | 'sideline';

export type PassAssistMode = 'strong' | 'semi' | 'manual';

export type AutoSwitchMode = 'always' | 'air_loose' | 'manual';

export type MatchStartMode = 'full_match' | 'pk_shootout';

export type PenaltyTargetZone =
  | 'top_left'
  | 'top_center'
  | 'top_right'
  | 'bottom_left'
  | 'bottom_center'
  | 'bottom_right';

export interface Nation {
  code: string;
  nameJa: string;
  nameEn: string;
  confederation: string;
  primaryColor: string;
  secondaryColor: string;
  shortsColor: string;
  socksColor: string;
  gkColor: string;
  kitPattern: 'solid' | 'stripes' | 'sash' | 'hoops' | 'halves' | 'collar_trim';
  baseRating: number;
  attackRating: number;
  midfieldRating: number;
  defenseRating: number;
  starPlayerName: string;
  flagSpec: {
    type: 'circle' | 'tricolor_v' | 'tricolor_h' | 'bicolor_h' | 'cross' | 'nordic' | 'canton' | 'sash_diag' | 'brazil' | 'argentina' | 'korea' | 'morocco' | 'croatia' | 'spain' | 'portugal';
    colors: string[];
    accent?: string;
  };
}

export interface HostCountry {
  id: string;
  nameJa: string;
  stadiumNameJa: string;
  cityJa: string;
  timeOfDay: 'day' | 'sunset' | 'night';
  roofStyle: 'arch' | 'bowl' | 'modern_ring' | 'classic_open';
  seatPrimary: string;
  seatSecondary: string;
  trackColor: string;
  turfPattern: 'stripes' | 'checker' | 'rings';
  skyTint: string;
  fogTint: string;
  atmosphereNote: string;
}

export interface EraOption {
  id: string;
  year: number;
  titleJa: string;
  subtitleJa: string;
  ballId: string;
  rulesBadgeJa: string;
  teamCountLabel: string;
  ratingBoost: number;
  featuredNations: string[];
}

export interface PlayerCard {
  id: string;
  name: string;
  nationCode: string;
  position: PositionRole;
  ovr: number;
  pace: number;
  shooting: number;
  passing: number;
  dribbling: number;
  defending: number;
  physical: number;
  rarity: RarityTier;
  celebration: CelebrationId;
  shirtNumber: number;
  eraTag: string;
  skinTone: string;
  hairColor: string;
  hairStyle: 'short' | 'fade' | 'curly' | 'long' | 'bun';
  level: number;
}

export interface CelebrationItem {
  id: CelebrationId;
  nameJa: string;
  descriptionJa: string;
  isDefault: boolean;
  priceCoins: number;
  priceGems: number;
  rarity: RarityTier;
}

export interface MatchBallItem {
  id: string;
  nameJa: string;
  eraLabel: string;
  primaryColor: string;
  accentColor: string;
  pattern: 'classic_pentagon' | 'tango' | 'fevernova' | 'jabulani' | 'al_rihla' | 'gold_final';
  priceCoins: number;
  priceGems: number;
}

export interface FormationSlot {
  slotIndex: number;
  role: PositionRole;
  x: number; // 0..100 left to right
  y: number; // 0..100 top (opponent goal) to bottom (own goal)
}

export interface FormationPreset {
  id: FormationId;
  nameJa: string;
  styleJa: string;
  slots: FormationSlot[];
}

export interface MatchEvent {
  id: string;
  minute: number;
  addedTime?: number;
  type: 'goal' | 'yellow_card' | 'red_card' | 'offside' | 'penalty' | 'substitution' | 'kickoff' | 'halftime' | 'fulltime';
  team: 'home' | 'away';
  playerName: string;
  detailJa: string;
}

export interface MatchStats {
  homeScore: number;
  awayScore: number;
  homeShots: number;
  awayShots: number;
  homeShotsOnTarget: number;
  awayShotsOnTarget: number;
  homePossession: number;
  awayPossession: number;
  homeYellows: number;
  awayYellows: number;
  homeReds: number;
  awayReds: number;
  homeCorners: number;
  awayCorners: number;
  homeOffsides: number;
  awayOffsides: number;
  homeSubsUsed: number;
  awaySubsUsed: number;
  pkHome?: number;
  pkAway?: number;
}

export interface GroupStanding {
  nationCode: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface KnockoutTie {
  id: string;
  round: 'R16' | 'QF' | 'SF' | 'FINAL';
  homeCode: string | null;
  awayCode: string | null;
  homeScore?: number;
  awayScore?: number;
  pkHome?: number;
  pkAway?: number;
  winnerCode?: string | null;
}

export interface TournamentState {
  id: string;
  userNationCode: string;
  hostCountryId: string;
  eraId: string;
  difficulty: 'normal' | 'pro' | 'world_class';
  stage: 'group' | 'R16' | 'QF' | 'SF' | 'FINAL' | 'champion' | 'eliminated';
  groups: {
    name: string;
    teams: GroupStanding[];
    matchesPlayed: number;
  }[];
  knockout: KnockoutTie[];
  currentOpponentCode: string | null;
  currentTieId?: string;
}

export interface MissionItem {
  id: string;
  titleJa: string;
  descriptionJa: string;
  rewardCoins: number;
  rewardGems: number;
  target: number;
  metric: 'wins' | 'goalsFor' | 'titles' | 'playersOwned' | 'celebrationsOwned' | 'elo';
}

export interface ClubState {
  clubName: string;
  favoriteNation: string;
  coins: number;
  gems: number;
  formation: FormationId;
  graphicsQuality: GraphicsQuality;
  activeBallId: string;
  unlockedCelebrations: CelebrationId[];
  unlockedBalls: string[];
  ownedPlayers: PlayerCard[];
  lineupIds: string[];
  completedMissions: string[];
  elo: number;
  wins: number;
  draws: number;
  losses: number;
  titles: number;
  goalsFor: number;
}

export interface LeaderboardEntry {
  ownerId: string;
  clubName: string;
  nationCode: string;
  isPublic: boolean;
  elo: number;
  wins: number;
  draws: number;
  losses: number;
  titles: number;
  goalsFor: number;
  squadRating: number;
}
