import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AutoSwitchMode,
  CameraAngleId,
  CelebrationId,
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
import { createBallTexture } from '../utils/flagTextures';
import { soundEngine } from '../utils/soundEngine';
import { animatePlayerRig, createSmoothPlayerRig, PlayerRig } from './PlayerModel3D';
import { createStadium3D, GOAL_HEIGHT, GOAL_WIDTH, PITCH_LENGTH, PITCH_WIDTH, StadiumBundle } from './Stadium3D';

export type MatchPhase =
  | 'entrance'
  | 'kickoff'
  | 'playing'
  | 'celebration'
  | 'card_cutscene'
  | 'penalty_shootout'
  | 'halftime'
  | 'fulltime';

export interface MatchEngineConfig {
  homeNation: Nation;
  awayNation: Nation;
  host: HostCountry;
  homeSquad: PlayerCard[]; // 11 starters
  awaySquad: PlayerCard[]; // 11 starters
  homeFormation: FormationId;
  awayFormation: FormationId;
  ball: MatchBallItem;
  quality: GraphicsQuality;
  isKnockout: boolean;
  isFinal?: boolean;
  difficulty: 'normal' | 'pro' | 'world_class';
  isOnlineGuest?: boolean;
  startMode?: MatchStartMode;
  passAssist?: PassAssistMode;
  showPassLine?: boolean;
  autoSwitch?: AutoSwitchMode;
  onHudUpdate: (snapshot: MatchHudSnapshot) => void;
  onMatchFinish: (stats: MatchStats, events: MatchEvent[]) => void;
}

export interface MatchHudSnapshot {
  phase: MatchPhase;
  minute: number;
  addedTime: number;
  half: 1 | 2 | 3 | 4;
  stats: MatchStats;
  events: MatchEvent[];
  controlledPlayerName: string;
  controlledPlayerNumber: number;
  passCharge: number;
  shotCharge: number;
  passAssist: PassAssistMode;
  showPassLine: boolean;
  autoSwitch: AutoSwitchMode;
  feverGauge: number;
  feverActive: boolean;
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerTone: 'goal' | 'yellow' | 'red' | 'info' | 'pk';
  pkTurn?: 'user_kick' | 'user_save' | 'resolving';
  pkRound?: number;
  pkHomeHistory?: ('goal' | 'miss')[];
  pkAwayHistory?: ('goal' | 'miss')[];
  pkMode?: 'shootout' | 'in_match';
  pkKickerName?: string;
  pkKickerNumber?: number;
  pkKeeperName?: string;
  pkIsSuddenDeath?: boolean;
  autoPlay: boolean;
  attackDirection: 1 | -1;
  kickoffTeam?: 'home' | 'away';
}

interface SimActor {
  id: string;
  team: 'home' | 'away';
  slotIndex: number;
  slotDepthNorm: number; // +0.82 (GK) to -0.7 (ST)
  slotLatNorm: number;   // -0.8 (Left) to +0.8 (Right)
  card: PlayerCard;
  rig: PlayerRig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  homeX: number;
  homeZ: number;
  phase: number;
  kickTimer: number;
  tackleTimer: number;
  tackleCooldown: number;
  decisionTimer: number;
  diveTimer: number;
  diveDir: number;
  gkHoldTimer: number;
  carryTime: number;
  yellowCards: number;
  sentOff: boolean;
  celebration: CelebrationId;
}

// Preallocated math helpers for zero-GC loop
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function pointToSegmentDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const c1 = wx * vx + wz * vz;
  if (c1 <= 0) return Math.hypot(px - ax, pz - az);
  const c2 = vx * vx + vz * vz;
  if (c2 <= c1) return Math.hypot(px - bx, pz - bz);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), pz - (az + t * vz));
}

export class MatchEngine3D {
  private container: HTMLElement;
  private config: MatchEngineConfig;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private stadium!: StadiumBundle;
  private ballMesh!: THREE.Mesh;
  private ballShadow!: THREE.Mesh;
  private dirLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private pmremTex: THREE.Texture | null = null;

  private actors: SimActor[] = [];
  private refereeRig!: PlayerRig;
  private linesman1Rig!: PlayerRig;
  private linesman2Rig!: PlayerRig;

  // Ball state
  private ballPos = new THREE.Vector3(0, 0.22, 0);
  private ballVel = new THREE.Vector3(0, 0, 0);
  private lastTouchTeam: 'home' | 'away' = 'home';
  private lastTouchActor: SimActor | null = null;
  private lastPasserId: string | null = null;
  private ownerActor: SimActor | null = null;
  private pickupCooldown = 0;

  // Referee & Linesman state
  private refPos = new THREE.Vector3(0, 0, -8);
  private refFacing = 0;
  private cardTargetActor: SimActor | null = null;
  private activeCardIsRed = false;
  private linesmanFlagTimer = 0;

  // Match flow state
  private phase: MatchPhase = 'entrance';
  private phaseTimer = 0;
  private matchSeconds = 0;
  private half: 1 | 2 | 3 | 4 = 1;
  private addedTime = 2;
  private extraTimeTriggered = false;
  private lastScoreboardMinute = -1;

  private stats: MatchStats = {
    homeScore: 0,
    awayScore: 0,
    homeShots: 0,
    awayShots: 0,
    homeShotsOnTarget: 0,
    awayShotsOnTarget: 0,
    homePossession: 50,
    awayPossession: 50,
    homeYellows: 0,
    awayYellows: 0,
    homeReds: 0,
    awayReds: 0,
    homeCorners: 0,
    awayCorners: 0,
    homeOffsides: 0,
    awayOffsides: 0,
    homeSubsUsed: 0,
    awaySubsUsed: 0,
  };
  private homePossTicks = 1;
  private awayPossTicks = 1;
  private events: MatchEvent[] = [];

  // Controlled player & inputs
  private controlledIdx = 9;
  private keys: Record<string, boolean> = {};
  private virtualMove = { x: 0, y: 0 };
  private passCharge = 0;
  private chargingPass = false;
  private passAssist: PassAssistMode = 'semi';
  private showPassLine = true;
  private autoSwitch: AutoSwitchMode = 'always';
  private autoSwitchCooldown = 0;
  private shotCharge = 0;
  private chargingShot = false;
  private transitionTimer = 0;
  private transitionTeam: 'home' | 'away' | null = null;
  private lastPossessionTeam: 'home' | 'away' | null = null;
  private feverGauge = 0;
  private feverActive = false;
  private feverTimer = 0;
  private autoPlay = false;
  private cameraAngle: CameraAngleId = 'broadcast';
  private cameraPos = new THREE.Vector3(0, 26, 44);
  private cameraLook = new THREE.Vector3(0, 0, 0);

  // Pass Prediction & PK Aim 3D Visuals
  private readonly passArcSteps = 18;
  private passLine!: THREE.Line;
  private passLinePositions!: Float32Array;
  private passLineMat!: THREE.LineBasicMaterial;
  private passTargetRing!: THREE.Mesh;
  private passTargetMat!: THREE.MeshBasicMaterial;
  private pkAimRing!: THREE.Mesh;
  private pkAimMat!: THREE.MeshBasicMaterial;

  // Ceremony & Kickoff state
  private baseHomeAttackDir: 1 | -1 = 1;
  private firstHalfKickoffTeam: 'home' | 'away' = 'home';
  private coinTossWinner: 'home' | 'away' = 'home';
  private coinWinnerChoseKickoff = true;
  private ceremonyStageApplied = 0;
  private coinFlippedCueFired = false;
  private coinLandedCueFired = false;
  private photoFlashCount = 0;
  private huddleWhistleFired = false;
  private coinMesh!: THREE.Mesh;
  private photoFlashLight!: THREE.PointLight;
  private ceremonyDisposables: { dispose: () => void }[] = [];

  // Celebration / Banner / Corner flag wobble / Kickoff state
  private celebratingActor: SimActor | null = null;
  private celebratingMates: SimActor[] = [];
  private celebTarget = new THREE.Vector3();
  private celebSlideActive = false;
  private cornerWobbleIndex = -1;
  private cornerWobbleTimer = 0;
  private lastScoringTeam: 'home' | 'away' = 'home';
  private kickoffTeam: 'home' | 'away' = 'home';
  private aiKickoffDelay = 0;
  private bannerText: string | null = 'PRE-MATCH CEREMONY';
  private bannerSubtext: string | null = '選手入場・ハンドシェーク';
  private bannerTone: MatchHudSnapshot['bannerTone'] = 'info';
  private bannerTimer = 0;

  // PK Shootout & In-Match PK state
  private pkRound = 1;
  private pkTurn: 'user_kick' | 'user_save' | 'resolving' = 'user_kick';
  private pkHomeHistory: ('goal' | 'miss')[] = [];
  private pkAwayHistory: ('goal' | 'miss')[] = [];
  private pkTimer = 0;
  private pkTargetSpot: { x: number; y: number } | null = null;
  private pkKeeperDive: number = 0;
  private pkPreviewZone: PenaltyTargetZone = 'top_right';
  private isSingleMatchPk = false;
  private pendingInMatchPkTeam: 'home' | 'away' | null = null;
  private pkHomeKickerOrder = 0;
  private pkAwayKickerOrder = 0;
  private pkRunupTimer = 0;
  private pkBallLaunched = false;
  private pkResolved = false;
  private pkOutcomeDelay = 0;
  private pkPendingKickerTeam: 'home' | 'away' = 'home';
  private pkActiveKicker: SimActor | null = null;
  private pkActiveKeeper: SimActor | null = null;

  // Loop & lifecycle
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private hudThrottle = 0;
  private ambienceThrottle = 0;
  private netRippleTimer = 0;
  private confettiMesh: THREE.InstancedMesh | null = null;
  private confettiVel: Float32Array | null = null;

  constructor(container: HTMLElement, config: MatchEngineConfig) {
    this.container = container;
    this.config = config;
    if (config.passAssist) this.passAssist = config.passAssist;
    if (config.showPassLine !== undefined) this.showPassLine = config.showPassLine;
    if (config.autoSwitch) this.autoSwitch = config.autoSwitch;

    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && config.quality !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    this.applyRendererQuality(config.quality);

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(config.host.skyTint);
    this.scene.fog = new THREE.FogExp2(config.host.fogTint, 0.003);

    this.camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 1280) / (container.clientHeight || 720),
      0.5,
      440
    );
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremTex;
    pmremGenerator.dispose();

    this.setupLighting();
    this.buildWorld();
    this.bindInput();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Pre-decide fair FIFA coin toss result (end choice & kickoff possession)
    this.coinTossWinner = Math.random() < 0.5 ? 'home' : 'away';
    this.coinWinnerChoseKickoff = Math.random() < 0.5;
    if (this.coinWinnerChoseKickoff) {
      this.firstHalfKickoffTeam = this.coinTossWinner;
      this.baseHomeAttackDir = Math.random() < 0.5 ? 1 : -1;
    } else {
      this.firstHalfKickoffTeam = this.coinTossWinner === 'home' ? 'away' : 'home';
      this.baseHomeAttackDir = this.coinTossWinner === 'home' ? 1 : -1;
    }

    if (config.isFinal) {
      this.bannerText = 'FIFA WORLD CUP FINAL';
      this.bannerSubtext = '決勝戦 — 選手入場・ハンドシェーク';
    }

    this.events.push({
      id: 'ev_intro',
      minute: 0,
      type: 'kickoff',
      team: 'home',
      playerName: config.homeNation.nameJa,
      detailJa:
        config.startMode === 'pk_shootout'
          ? `${config.host.stadiumNameJa}にてPK戦チャレンジ開始`
          : `${config.host.stadiumNameJa}にて試合前セレモニー開始`,
    });

    if (config.startMode === 'pk_shootout') {
      this.stadium.ceremonyFlagGroup.visible = false;
      this.stadium.trophyGroup.visible = false;
      this.startPenaltyShootout(false);
    }

    this.emitHud();
    soundEngine.startStadiumAmbience();
    this.clock.start();
    this.tick();
  }

  private applyRendererQuality(q: GraphicsQuality) {
    const dprMap: Record<GraphicsQuality, number> = {
      low: 0.75,
      medium: 1.0,
      high: Math.min(window.devicePixelRatio || 1, 1.5),
      ultra: Math.min(window.devicePixelRatio || 1, 2.0),
    };
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : dprMap[q]);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.dirLight) {
      const mapSize = q === 'ultra' ? 2048 : q === 'high' ? 1536 : 1024;
      this.dirLight.castShadow = !this.isSoftwareGl && q !== 'low';
      if (this.dirLight.shadow.mapSize.width !== mapSize) {
        this.dirLight.shadow.mapSize.set(mapSize, mapSize);
        this.dirLight.shadow.map?.dispose();
        this.dirLight.shadow.map = null;
      }
    }
  }

  public setQuality(q: GraphicsQuality) {
    if (this.config.quality === q) return;
    this.config.quality = q;
    this.applyRendererQuality(q);
    this.rebuildVisualEntities();
  }

  private rebuildVisualEntities() {
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    if (this.stadium) {
      this.scene.remove(this.stadium.group);
      this.stadium.dispose();
    }
    this.stadium = createStadium3D(
      this.config.host,
      this.config.homeNation,
      this.config.awayNation,
      this.config.quality,
      aniso
    );
    this.stadium.ceremonyFlagGroup.visible = this.phase === 'entrance';
    this.stadium.trophyGroup.visible = Boolean(this.config.isFinal) && (this.phase === 'entrance' || this.phase === 'fulltime');
    this.stadium.updateScoreboard(this.stats.homeScore, this.stats.awayScore, this.getDisplayMinute());
    this.scene.add(this.stadium.group);

    this.actors.forEach((a) => {
      this.scene.remove(a.rig.root);
      a.rig.dispose();
      const newRig = createSmoothPlayerRig({
        nation: a.team === 'home' ? this.config.homeNation : this.config.awayNation,
        player: a.card,
        roleType: a.slotIndex === 0 ? 'gk' : 'player',
        quality: this.config.quality,
        anisotropy: aniso,
      });
      newRig.root.position.set(a.x, 0, a.z);
      newRig.root.visible = !a.sentOff;
      a.rig = newRig;
      this.scene.add(newRig.root);
    });
  }

  private setupLighting() {
    const isDay = this.config.host.timeOfDay === 'day';
    const isSunset = this.config.host.timeOfDay === 'sunset';

    this.hemiLight = new THREE.HemisphereLight(
      isDay ? 0xdbeafe : isSunset ? 0xfdba74 : 0x93c5fd,
      0x14532d,
      isDay ? 0.95 : 0.78
    );
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(
      isSunset ? 0xffedd5 : 0xfffbeb,
      isDay ? 1.9 : 1.78
    );
    this.dirLight.position.set(38, 62, 34);
    this.dirLight.castShadow = !this.isSoftwareGl && this.config.quality !== 'low';
    this.dirLight.shadow.mapSize.set(1536, 1536);
    this.dirLight.shadow.camera.left = -56;
    this.dirLight.shadow.camera.right = 56;
    this.dirLight.shadow.camera.top = 42;
    this.dirLight.shadow.camera.bottom = -42;
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 160;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.02;
    this.scene.add(this.dirLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
    rimLight.position.set(-40, 42, -36);
    this.scene.add(rimLight);
  }

  private buildWorld() {
    const aniso = this.renderer.capabilities.getMaxAnisotropy();

    this.stadium = createStadium3D(
      this.config.host,
      this.config.homeNation,
      this.config.awayNation,
      this.config.quality,
      aniso
    );
    this.stadium.trophyGroup.visible = Boolean(this.config.isFinal);
    this.scene.add(this.stadium.group);

    // Ball
    const ballTex = createBallTexture(this.config.ball, aniso);
    const ballGeo = new THREE.SphereGeometry(0.22, 24, 20);
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballTex,
      roughness: 0.35,
      metalness: 0.08,
    });
    this.ballMesh = new THREE.Mesh(ballGeo, ballMat);
    this.ballMesh.castShadow = true;
    this.ballMesh.position.copy(this.ballPos);
    this.scene.add(this.ballMesh);

    const bShadowGeo = new THREE.CircleGeometry(0.25, 16);
    bShadowGeo.rotateX(-Math.PI / 2);
    const bShadowMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    this.ballShadow = new THREE.Mesh(bShadowGeo, bShadowMat);
    this.ballShadow.position.set(0, 0.015, 0);
    this.scene.add(this.ballShadow);

    this.actors = [];
    const buildSide = (team: 'home' | 'away', squad: PlayerCard[], nation: Nation, formId: FormationId) => {
      const form = FORMATIONS[formId];
      form.slots.forEach((slot, idx) => {
        const card = squad[idx] || squad[squad.length - 1];
        const rig = createSmoothPlayerRig({
          nation,
          player: card,
          roleType: slot.role === 'GK' ? 'gk' : 'player',
          quality: this.config.quality,
          anisotropy: aniso,
        });

        const depth = (slot.y - 50) / 50;
        const lat = (slot.x - 50) / 50;
        const hx = team === 'home' ? -depth * (PITCH_LENGTH * 0.44) : depth * (PITCH_LENGTH * 0.44);
        const hz = team === 'home' ? lat * (PITCH_WIDTH * 0.44) : -lat * (PITCH_WIDTH * 0.44);

        // Starting alignment for Stage 1 Handshake Parade
        const startX = team === 'home' ? -3.6 - idx * 1.15 : 0.8 + idx * 1.15;
        const startZ = team === 'home' ? -7.0 : -8.4;
        rig.root.position.set(startX, 0, startZ);
        rig.root.rotation.y = team === 'home' ? Math.PI / 2 : 0;
        this.scene.add(rig.root);

        this.actors.push({
          id: `${team}_${idx}`,
          team,
          slotIndex: idx,
          slotDepthNorm: depth,
          slotLatNorm: lat,
          card,
          rig,
          x: startX,
          z: startZ,
          vx: 0,
          vz: 0,
          facing: 0,
          homeX: hx,
          homeZ: hz,
          phase: Math.random() * Math.PI * 2,
          kickTimer: 0,
          tackleTimer: 0,
          tackleCooldown: 0,
          decisionTimer: Math.random() * 0.35,
          diveTimer: 0,
          diveDir: 1,
          gkHoldTimer: 0,
          carryTime: 0,
          yellowCards: 0,
          sentOff: false,
          celebration: card.celebration || 'fist_pump',
        });
      });
    };

    buildSide('home', this.config.homeSquad, this.config.homeNation, this.config.homeFormation);
    buildSide('away', this.config.awaySquad, this.config.awayNation, this.config.awayFormation);

    // Referee & 2 Linesmen
    this.refereeRig = createSmoothPlayerRig({
      roleType: 'referee',
      quality: this.config.quality,
      anisotropy: aniso,
    });
    this.refereeRig.root.position.set(0, 0, -33);
    this.scene.add(this.refereeRig.root);

    this.linesman1Rig = createSmoothPlayerRig({
      roleType: 'linesman',
      quality: this.config.quality,
      anisotropy: aniso,
    });
    this.linesman1Rig.root.position.set(-18, 0, -(PITCH_WIDTH / 2 + 1.2));
    this.scene.add(this.linesman1Rig.root);

    this.linesman2Rig = createSmoothPlayerRig({
      roleType: 'linesman',
      quality: this.config.quality,
      anisotropy: aniso,
    });
    this.linesman2Rig.root.position.set(18, 0, PITCH_WIDTH / 2 + 1.2);
    this.scene.add(this.linesman2Rig.root);

    this.refPos.set(-1.5, 0, -8.4);
    this.refFacing = 0;
    this.refereeRig.root.position.copy(this.refPos);
    this.linesman1Rig.root.position.set(-2.6, 0, -8.4);
    this.linesman1Rig.root.rotation.y = 0;
    this.linesman2Rig.root.position.set(-0.4, 0, -8.4);
    this.linesman2Rig.root.rotation.y = 0;

    // Coin-toss 3D Gold Coin & Photographer Flash Strobe Light
    const coinGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.022, 20);
    const coinMat = new THREE.MeshPhysicalMaterial({
      color: 0xfacc15,
      metalness: 0.95,
      roughness: 0.14,
      clearcoat: 0.9,
    });
    this.coinMesh = new THREE.Mesh(coinGeo, coinMat);
    this.coinMesh.visible = false;
    this.scene.add(this.coinMesh);
    this.ceremonyDisposables.push(coinGeo, coinMat);

    this.photoFlashLight = new THREE.PointLight(0xffffff, 0, 28);
    this.photoFlashLight.position.set(-8.5, 2.4, 1.5);
    this.scene.add(this.photoFlashLight);

    // Celebration confetti pool
    const confGeo = new THREE.PlaneGeometry(0.18, 0.12);
    const confMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.confettiMesh = new THREE.InstancedMesh(confGeo, confMat, 140);
    this.confettiMesh.visible = false;
    this.confettiMesh.frustumCulled = false;
    this.confettiVel = new Float32Array(140 * 3);
    const c1 = new THREE.Color(this.config.homeNation.primaryColor);
    const c2 = new THREE.Color('#facc15');
    const c3 = new THREE.Color('#ffffff');
    for (let i = 0; i < 140; i++) {
      this.confettiMesh.setColorAt(i, i % 3 === 0 ? c1 : i % 3 === 1 ? c2 : c3);
    }
    if (this.confettiMesh.instanceColor) this.confettiMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.confettiMesh);

    // 3D Pass Trajectory Prediction Line & Ground Landing Reticle
    this.passLinePositions = new Float32Array(this.passArcSteps * 3);
    const passGeo = new THREE.BufferGeometry();
    passGeo.setAttribute('position', new THREE.BufferAttribute(this.passLinePositions, 3));
    this.passLineMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.passLine = new THREE.Line(passGeo, this.passLineMat);
    this.passLine.visible = false;
    this.passLine.frustumCulled = false;
    this.passLine.renderOrder = 3;
    this.scene.add(this.passLine);

    const ringGeo = new THREE.RingGeometry(0.48, 0.74, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.passTargetMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.passTargetRing = new THREE.Mesh(ringGeo, this.passTargetMat);
    this.passTargetRing.visible = false;
    this.passTargetRing.renderOrder = 3;
    this.scene.add(this.passTargetRing);

    // 3D PK Goal Aim Ring
    const pkAimGeo = new THREE.RingGeometry(0.28, 0.42, 24);
    pkAimGeo.rotateY(Math.PI / 2);
    this.pkAimMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.pkAimRing = new THREE.Mesh(pkAimGeo, this.pkAimMat);
    this.pkAimRing.visible = false;
    this.pkAimRing.renderOrder = 4;
    this.scene.add(this.pkAimRing);

    this.ceremonyDisposables.push(
      confGeo,
      confMat,
      passGeo,
      this.passLineMat,
      ringGeo,
      this.passTargetMat,
      pkAimGeo,
      this.pkAimMat
    );
  }

  private handlePointerUnlock = () => {
    if (!this.disposed) {
      soundEngine.startStadiumAmbience();
    }
  };

  private bindInput() {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointerdown', this.handlePointerUnlock, { once: true });
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    soundEngine.startStadiumAmbience();
    this.keys[e.code] = true;
    if (this.phase === 'kickoff') {
      if (this.kickoffTeam === 'home' && !this.autoPlay) {
        if (e.code === 'Space' || e.code === 'KeyK' || e.code === 'KeyU' || e.code === 'KeyI' || e.code === 'KeyJ' || e.code === 'Enter') {
          e.preventDefault();
          this.executeKickoff();
        }
      }
      return;
    }
    if (this.phase === 'penalty_shootout' && this.pkTurn !== 'resolving') {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        e.preventDefault();
        this.submitPenaltyZone('bottom_left');
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        e.preventDefault();
        this.submitPenaltyZone('bottom_right');
      } else if (e.code === 'KeyW' || e.code === 'ArrowUp' || e.code === 'Space') {
        e.preventDefault();
        this.submitPenaltyZone('top_center');
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        e.preventDefault();
        this.submitPenaltyZone('bottom_center');
      }
      return;
    }
    if (this.phase === 'playing') {
      if (e.code === 'Space' || e.code === 'KeyK') {
        e.preventDefault();
        if (!e.repeat && !this.chargingPass) {
          this.chargingPass = true;
          this.passCharge = 0;
        }
      } else if (e.code === 'KeyU' || e.code === 'KeyI') {
        e.preventDefault();
        this.triggerPass(true, 0.72);
      } else if (e.code === 'KeyJ' || e.code === 'Enter') {
        if (!e.repeat) {
          this.chargingShot = true;
        }
      } else if (e.code === 'KeyQ') {
        this.switchControlledPlayer();
      } else if (e.code === 'KeyE') {
        this.triggerSkillMove();
      } else if (e.code === 'KeyL' || e.code === 'ShiftLeft') {
        if (this.ownerActor?.team !== 'home') {
          this.triggerTackle();
        }
      } else if (e.code === 'KeyF') {
        this.activateFever();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
    if ((e.code === 'Space' || e.code === 'KeyK') && this.chargingPass) {
      this.chargingPass = false;
      if (this.phase === 'playing') {
        this.triggerPass(false, Math.max(0.28, this.passCharge));
      }
      this.passCharge = 0;
    }
    if ((e.code === 'KeyJ' || e.code === 'Enter') && this.chargingShot) {
      this.chargingShot = false;
      if (this.phase === 'playing') {
        this.triggerShoot(Math.max(0.35, this.shotCharge));
      }
      this.shotCharge = 0;
    }
  };

  // Public UI controls
  public setVirtualMove(x: number, y: number) {
    this.virtualMove.x = x;
    this.virtualMove.y = y;
  }

  public uiStartPassCharge() {
    soundEngine.startStadiumAmbience();
    if (this.phase === 'kickoff') {
      if (this.kickoffTeam === 'home' && !this.autoPlay) this.executeKickoff();
      return;
    }
    if (this.phase === 'playing') {
      this.chargingPass = true;
      this.passCharge = 0;
    }
  }

  public uiReleasePassCharge() {
    if (!this.chargingPass) return;
    this.chargingPass = false;
    if (this.phase === 'playing') {
      this.triggerPass(false, Math.max(0.28, this.passCharge));
    }
    this.passCharge = 0;
  }

  public uiPass(through = false) {
    if (this.phase === 'kickoff') {
      if (this.kickoffTeam === 'home' && !this.autoPlay) this.executeKickoff();
      return;
    }
    if (this.phase === 'playing') this.triggerPass(through, through ? 0.72 : 0.48);
  }

  public uiShoot(power = 0.78) {
    if (this.phase === 'kickoff') {
      if (this.kickoffTeam === 'home' && !this.autoPlay) this.executeKickoff();
      return;
    }
    if (this.phase === 'playing') this.triggerShoot(power);
  }

  public uiTackleOrSprint() {
    if (this.phase !== 'playing') return;
    if (this.ownerActor?.team === 'home') {
      this.triggerSkillMove();
    } else {
      this.triggerTackle();
    }
  }

  public uiSwitchPlayer() {
    if (this.phase === 'playing') this.switchControlledPlayer();
  }

  public skipEntrance() {
    soundEngine.startStadiumAmbience();
    if (this.phase !== 'entrance') return;
    if (this.coinMesh) this.coinMesh.visible = false;
    if (this.photoFlashLight) this.photoFlashLight.intensity = 0;
    this.startKickoff(1);
  }

  public toggleAutoPlay() {
    this.autoPlay = !this.autoPlay;
    this.emitHud();
  }

  public setAutoSwitchMode(mode: AutoSwitchMode) {
    this.autoSwitch = mode;
    this.emitHud();
  }

  public setCameraAngle(angle: CameraAngleId) {
    this.cameraAngle = angle;
  }

  public activateFever() {
    if (this.feverGauge >= 100 && !this.feverActive) {
      this.feverActive = true;
      this.feverGauge = 0;
      this.feverTimer = 10;
      this.showBanner('TACTICAL FEVER 発動！', 'パス精度＆シュート威力ブースト', 'info', 2.4);
      soundEngine.playCrowdRoar(1.2);
    }
  }

  public makeSubstitution(starterSlotIdx: number, benchCard: PlayerCard): boolean {
    if (this.stats.homeSubsUsed >= 5) return false;
    const actor = this.actors.find((a) => a.team === 'home' && a.slotIndex === starterSlotIdx && !a.sentOff);
    if (!actor) return false;
    actor.card = benchCard;
    actor.celebration = benchCard.celebration || 'fist_pump';
    this.stats.homeSubsUsed += 1;

    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    this.scene.remove(actor.rig.root);
    actor.rig.dispose();
    actor.rig = createSmoothPlayerRig({
      nation: this.config.homeNation,
      player: benchCard,
      roleType: actor.slotIndex === 0 ? 'gk' : 'player',
      quality: this.config.quality,
      anisotropy: aniso,
    });
    actor.rig.root.position.set(actor.x, 0, actor.z);
    this.scene.add(actor.rig.root);

    this.events.unshift({
      id: `sub_${Date.now()}`,
      minute: this.getDisplayMinute(),
      type: 'substitution',
      team: 'home',
      playerName: benchCard.name,
      detailJa: `選手交代: IN ${benchCard.name} (#${benchCard.shirtNumber})`,
    });
    this.showBanner('選手交代', `${benchCard.name} がピッチへ`, 'info', 2.2);
    this.emitHud();
    return true;
  }

  public setFormation(formId: FormationId) {
    this.config.homeFormation = formId;
    const form = FORMATIONS[formId];
    const dir = this.getAttackDirection('home');
    this.actors
      .filter((a) => a.team === 'home')
      .forEach((a) => {
        const slot = form.slots[a.slotIndex];
        if (!slot) return;
        const depth = (slot.y - 50) / 50;
        const lat = (slot.x - 50) / 50;
        a.slotDepthNorm = depth;
        a.slotLatNorm = lat;
        a.homeX = -dir * depth * (PITCH_LENGTH * 0.44);
        a.homeZ = dir * lat * (PITCH_WIDTH * 0.44);
      });
  }

  public setPassAssist(mode: PassAssistMode) {
    this.passAssist = mode;
    const labels: Record<PassAssistMode, string> = {
      strong: '強 (オート補正)',
      semi: '標準 (セミ補正)',
      manual: 'なし (マニュアル)',
    };
    this.showBanner('パス補正変更', labels[mode], 'info', 1.6);
    this.emitHud();
  }

  public setShowPassLine(show: boolean) {
    this.showPassLine = show;
    if (!show) {
      this.passLine.visible = false;
      this.passTargetRing.visible = false;
    }
    this.emitHud();
  }

  public previewPenaltyZone(zone: PenaltyTargetZone) {
    this.pkPreviewZone = zone;
  }

  public submitPenaltyZone(zone: PenaltyTargetZone) {
    if (this.phase !== 'penalty_shootout' || this.pkTurn === 'resolving') return;
    const zoneCoords: Record<PenaltyTargetZone, { x: number; y: number }> = {
      top_left: { x: -2.65, y: 1.92 },
      top_center: { x: 0, y: 1.92 },
      top_right: { x: 2.65, y: 1.92 },
      bottom_left: { x: -2.65, y: 0.45 },
      bottom_center: { x: 0, y: 0.42 },
      bottom_right: { x: 2.65, y: 0.45 },
    };
    const spot = zoneCoords[zone];
    this.pkPreviewZone = zone;
    if (this.pkTurn === 'user_kick') {
      this.pkTargetSpot = spot;
      const aiChoices = [-2.55, 0, 2.55];
      // Higher difficulty reads center/repeated corners slightly better
      if (this.config.difficulty === 'world_class' && Math.random() < 0.25) {
        this.pkKeeperDive = spot.x;
      } else {
        this.pkKeeperDive = aiChoices[Math.floor(Math.random() * aiChoices.length)];
      }
      this.launchPenaltyShot('home');
    } else if (this.pkTurn === 'user_save') {
      this.pkKeeperDive = spot.x;
      const aiZones: PenaltyTargetZone[] = ['top_left', 'top_center', 'top_right', 'bottom_left', 'bottom_center', 'bottom_right'];
      const aiPick = aiZones[Math.floor(Math.random() * aiZones.length)];
      this.pkTargetSpot = zoneCoords[aiPick];
      this.launchPenaltyShot('away');
    }
  }

  public submitPenaltyAction(choice: 'left' | 'center' | 'right') {
    const mapZone: Record<'left' | 'center' | 'right', PenaltyTargetZone> = {
      left: 'bottom_left',
      center: 'bottom_center',
      right: 'bottom_right',
    };
    this.submitPenaltyZone(mapZone[choice]);
  }

  private getAttackDirection(team: 'home' | 'away'): 1 | -1 {
    const flipped = this.half === 2 || this.half === 4;
    const homeDir: 1 | -1 = flipped
      ? this.baseHomeAttackDir === 1
        ? -1
        : 1
      : this.baseHomeAttackDir;
    return team === 'home' ? homeDir : homeDir === 1 ? -1 : 1;
  }

  private getDisplayMinute(): number {
    if (this.half <= 2) return Math.min(90, Math.floor(this.matchSeconds / 2));
    if (this.half === 3) return Math.min(105, 90 + Math.floor((this.matchSeconds - 180) / 2));
    return Math.min(120, 105 + Math.floor((this.matchSeconds - 210) / 2));
  }

  private showBanner(text: string, sub: string, tone: MatchHudSnapshot['bannerTone'], duration = 2.6) {
    this.bannerText = text;
    this.bannerSubtext = sub;
    this.bannerTone = tone;
    this.bannerTimer = duration;
  }

  private startKickoff(halfNum: 1 | 2 | 3 | 4) {
    this.half = halfNum;
    this.stadium.ceremonyFlagGroup.visible = false;
    this.stadium.trophyGroup.visible = false;
    if (this.coinMesh) this.coinMesh.visible = false;
    if (this.photoFlashLight) this.photoFlashLight.intensity = 0;
    // FIFA Law 8: Coin toss kickoff team starts 1st half & ET1; opponent starts 2nd half & ET2
    const kickerTeam: 'home' | 'away' =
      halfNum === 1 || halfNum === 3
        ? this.firstHalfKickoffTeam
        : this.firstHalfKickoffTeam === 'home'
        ? 'away'
        : 'home';
    const label = halfNum === 1 ? '前半キックオフ' : halfNum === 2 ? '後半キックオフ' : `延長${halfNum === 3 ? '前半' : '後半'}キックオフ`;
    this.enterKickoffState(kickerTeam, label);
  }

  private enterKickoffState(kickingTeam: 'home' | 'away', label = 'KICK OFF') {
    this.kickoffTeam = kickingTeam;
    this.phase = 'kickoff';
    this.aiKickoffDelay = kickingTeam === 'away' || this.autoPlay ? 1.25 : 0;
    this.resetPositionsForKickoff(kickingTeam);
    this.stadium.updateScoreboard(this.stats.homeScore, this.stats.awayScore, this.getDisplayMinute());

    if (kickingTeam === 'home' && !this.autoPlay) {
      this.showBanner(label, 'パス (Space / K) でキックオフ！（開始まで移動不可）', 'info', 99);
    } else {
      const teamLabel = kickingTeam === 'home' ? this.config.homeNation.nameJa : this.config.awayNation.nameJa;
      this.showBanner(label, `${teamLabel} キックオフ準備中`, 'info', 1.4);
    }
    this.emitHud();
  }

  private executeKickoff() {
    if (this.phase !== 'kickoff') return;
    this.phase = 'playing';
    soundEngine.playWhistle('short');

    const kicker =
      this.actors.find((a) => a.team === this.kickoffTeam && a.slotIndex === 9 && !a.sentOff) ||
      this.actors.find((a) => a.team === this.kickoffTeam && !a.sentOff && a.slotIndex > 0);
    const supporter =
      this.actors.find((a) => a.team === this.kickoffTeam && a.id !== kicker?.id && !a.sentOff && a.slotIndex >= 5) ||
      this.actors.find((a) => a.team === this.kickoffTeam && a.id !== kicker?.id && !a.sentOff && a.slotIndex > 0);

    if (kicker && supporter) {
      const dx = supporter.x - this.ballPos.x;
      const dz = supporter.z - this.ballPos.z;
      const dist = Math.hypot(dx, dz) || 1;
      const spd = Math.min(13.5, Math.max(9.5, dist * 0.85));
      this.ownerActor = null;
      this.lastPasserId = kicker.id;
      this.pickupCooldown = 0.18;
      this.ballVel.set((dx / dist) * spd, 0.4, (dz / dist) * spd);
      kicker.kickTimer = 0.36;
      kicker.facing = Math.atan2(dx, dz);
      this.lastTouchTeam = this.kickoffTeam;
      this.lastTouchActor = kicker;
      if (this.kickoffTeam === 'home' && supporter.slotIndex > 0) {
        this.controlledIdx = supporter.slotIndex;
      }
      soundEngine.playKick(0.55);
    }
    soundEngine.playCrowdRoar(1.3, 'cheer');
    this.showBanner('PLAY ON', `${this.config.homeNation.nameJa} vs ${this.config.awayNation.nameJa}`, 'info', 1.4);
    this.emitHud();
  }

  private resetPositionsForKickoff(kickingTeam: 'home' | 'away') {
    this.ballPos.set(0, 0.22, 0);
    this.ballVel.set(0, 0, 0);
    this.ballMesh.position.copy(this.ballPos);
    this.ballShadow.position.set(0, 0.015, 0);
    this.ownerActor = null;
    this.lastPasserId = null;
    this.pickupCooldown = 0;
    this.chargingPass = false;
    this.passCharge = 0;
    this.chargingShot = false;
    this.shotCharge = 0;
    this.transitionTimer = 0;
    this.transitionTeam = null;
    this.lastPossessionTeam = null;

    const homeDir = this.getAttackDirection('home');
    const awayDir = this.getAttackDirection('away');
    const hForm = FORMATIONS[this.config.homeFormation];
    const aForm = FORMATIONS[this.config.awayFormation];

    this.actors.forEach((a) => {
      if (a.sentOff) return;
      const form = a.team === 'home' ? hForm : aForm;
      const dir = a.team === 'home' ? homeDir : awayDir;
      const slot = form.slots[a.slotIndex];
      const depth = (slot.y - 50) / 50;
      const lat = (slot.x - 50) / 50;

      a.slotDepthNorm = depth;
      a.slotLatNorm = lat;
      a.homeX = -dir * depth * (PITCH_LENGTH * 0.44);
      a.homeZ = dir * lat * (PITCH_WIDTH * 0.44);

      // Strictly position every player inside their OWN half!
      a.x = a.homeX * 0.78;
      if (dir === 1 && a.x > -2.2) a.x = -2.8 - (a.slotIndex % 3) * 2.2;
      if (dir === -1 && a.x < 2.2) a.x = 2.8 + (a.slotIndex % 3) * 2.2;
      a.z = a.homeZ * 0.85;

      // FIFA Law 8: Defending (non-kicking) team must stay outside 9.15m Center Circle!
      if (a.team !== kickingTeam) {
        const distCenter = Math.hypot(a.x, a.z);
        if (distCenter < 9.8) {
          a.x = -dir * Math.max(9.8, Math.abs(a.x) + 4.5);
        }
      }

      a.vx = 0;
      a.vz = 0;
      a.diveTimer = 0;
      a.gkHoldTimer = 0;
      a.carryTime = 0;
      a.tackleTimer = 0;
      a.tackleCooldown = 0;
      a.kickTimer = 0;
      a.decisionTimer = 0.25 + Math.random() * 0.25;
      a.facing = Math.atan2(-a.x, -a.z);
      a.rig.root.position.set(a.x, 0, a.z);
      a.rig.root.rotation.y = a.facing;
      animatePlayerRig(a.rig, 'idle', a.slotIndex, 0);
    });

    const kicker =
      this.actors.find((a) => a.team === kickingTeam && a.slotIndex === 9 && !a.sentOff) ||
      this.actors.find((a) => a.team === kickingTeam && !a.sentOff && a.slotIndex > 0);
    const supporter =
      this.actors.find((a) => a.team === kickingTeam && a.id !== kicker?.id && !a.sentOff && a.slotIndex >= 5) ||
      this.actors.find((a) => a.team === kickingTeam && a.id !== kicker?.id && !a.sentOff && a.slotIndex > 0);

    const kDir = this.getAttackDirection(kickingTeam);
    if (kicker) {
      kicker.x = -kDir * 0.65;
      kicker.z = 0;
      kicker.facing = kDir === 1 ? Math.PI / 2 : -Math.PI / 2;
      kicker.rig.root.position.set(kicker.x, 0, kicker.z);
      kicker.rig.root.rotation.y = kicker.facing;
      if (kickingTeam === 'home') {
        this.controlledIdx = kicker.slotIndex;
      }
    }
    if (supporter) {
      supporter.x = -kDir * 4.0;
      supporter.z = 4.4;
      supporter.facing = Math.atan2(-supporter.x, -supporter.z);
      supporter.rig.root.position.set(supporter.x, 0, supporter.z);
      supporter.rig.root.rotation.y = supporter.facing;
    }

    this.refPos.set(0, 0, -10.5);
    this.refFacing = 0;
    this.refereeRig.root.position.copy(this.refPos);
    this.refereeRig.root.rotation.y = this.refFacing;
    this.linesman1Rig.root.position.set(-18, 0, -(PITCH_WIDTH / 2 + 1.2));
    this.linesman1Rig.root.rotation.y = 0;
    this.linesman2Rig.root.position.set(18, 0, PITCH_WIDTH / 2 + 1.2);
    this.linesman2Rig.root.rotation.y = Math.PI;
  }

  private getControlledActor(): SimActor {
    const found = this.actors.find((a) => a.team === 'home' && a.slotIndex === this.controlledIdx && !a.sentOff);
    if (found) return found;
    const fallback = this.actors.find((a) => a.team === 'home' && !a.sentOff && a.slotIndex > 0) || this.actors[0];
    this.controlledIdx = fallback.slotIndex;
    return fallback;
  }

  private switchControlledPlayer() {
    const homeGoalX = -this.getAttackDirection('home') * (PITCH_LENGTH / 2);
    let best: SimActor | null = null;
    let bestScore = Infinity;
    for (const a of this.actors) {
      if (a.team !== 'home' || a.sentOff || a.slotIndex === 0 || a.slotIndex === this.controlledIdx) continue;
      const distBall = Math.hypot(a.x - this.ballPos.x, a.z - this.ballPos.z);
      const onGoalSide = Math.abs(a.x - homeGoalX) < Math.abs(this.ballPos.x - homeGoalX) ? -2.4 : 0;
      const score = distBall + onGoalSide;
      if (score < bestScore) {
        bestScore = score;
        best = a;
      }
    }
    if (best) {
      this.controlledIdx = best.slotIndex;
      this.autoSwitchCooldown = 0.45;
      soundEngine.playUiClick();
    }
  }

  private evaluateAutoSwitch(controlled: SimActor): SimActor {
    if (this.autoPlay || this.autoSwitch === 'manual' || this.autoSwitchCooldown > 0) {
      return controlled;
    }
    if (this.ownerActor?.team === 'home') {
      return controlled;
    }
    if (this.autoSwitch === 'air_loose' && this.ownerActor !== null) {
      return controlled;
    }

    const homeDir = this.getAttackDirection('home');
    const homeGoalX = -homeDir * (PITCH_LENGTH / 2);
    const predX = THREE.MathUtils.clamp(this.ballPos.x + this.ballVel.x * 0.25, -PITCH_LENGTH / 2, PITCH_LENGTH / 2);
    const predZ = THREE.MathUtils.clamp(this.ballPos.z + this.ballVel.z * 0.25, -PITCH_WIDTH / 2, PITCH_WIDTH / 2);

    if (controlled.tackleTimer > 0) return controlled;
    const ctrlDist = Math.hypot(controlled.x - predX, controlled.z - predZ);
    if (ctrlDist < 3.2) return controlled;

    const scoreActor = (a: SimActor): number => {
      const dist = Math.hypot(a.x - predX, a.z - predZ);
      const goalSide = Math.abs(a.x - homeGoalX) < Math.abs(predX - homeGoalX) ? -1.8 : 0;
      const behindBallPenalty = (predX - a.x) * homeDir < -2.4 ? 2.4 : 0;
      return dist + goalSide + behindBallPenalty;
    };

    const currentScore = scoreActor(controlled);
    let best: SimActor | null = null;
    let bestScore = Infinity;
    for (const a of this.actors) {
      if (a.team !== 'home' || a.sentOff || a.slotIndex === 0 || a.id === controlled.id) continue;
      const sc = scoreActor(a);
      if (sc < bestScore) {
        bestScore = sc;
        best = a;
      }
    }

    if (best && bestScore + 2.3 < currentScore) {
      this.controlledIdx = best.slotIndex;
      this.autoSwitchCooldown = 0.42;
      return best;
    }
    return controlled;
  }

  private computePassSolution(
    actor: SimActor,
    through: boolean,
    power: number
  ): {
    bestMate: SimActor | null;
    tx: number;
    tz: number;
    speed: number;
    loftY: number;
    laneDanger: boolean;
    assisted: boolean;
  } {
    const inputX =
      (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) -
      (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) +
      this.virtualMove.x;
    const inputZ =
      (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) -
      (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) +
      this.virtualMove.y;

    const aimX = Math.abs(inputX) > 0.1 || Math.abs(inputZ) > 0.1 ? inputX : Math.sin(actor.facing);
    const aimZ = Math.abs(inputX) > 0.1 || Math.abs(inputZ) > 0.1 ? inputZ : Math.cos(actor.facing);
    const aimLen = Math.hypot(aimX, aimZ) || 1;
    const nx = aimX / aimLen;
    const nz = aimZ / aimLen;

    const dir = this.getAttackDirection('home');
    const offsideLim = this.getOffsideLineCoord(actor.team);
    const idealDist = through ? 18 + power * 24 : 8 + power * 36;
    const minDot = this.passAssist === 'strong' ? -0.35 : this.passAssist === 'semi' ? 0.05 : 0.88;

    let bestMate: SimActor | null = null;
    let bestScore = -Infinity;

    for (const mate of this.actors) {
      if (mate.team !== actor.team || mate.id === actor.id || mate.sentOff) continue;
      const dx = mate.x - actor.x;
      const dz = mate.z - actor.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.5 || dist > 62) continue;

      const dot = (dx / dist) * nx + (dz / dist) * nz;
      if (dot < minDot) continue;
      if (this.passAssist === 'manual' && Math.abs(dist - idealDist) > 13) continue;

      const distFit = 1 - Math.min(1, Math.abs(dist - idealDist) / 34);

      // Lane safety check (used for strong assist & visual warning)
      let minLaneOpp = Infinity;
      for (const opp of this.actors) {
        if (opp.team === actor.team || opp.sentOff) continue;
        const ld = pointToSegmentDist(opp.x, opp.z, actor.x, actor.z, mate.x, mate.z);
        if (ld < minLaneOpp) minLaneOpp = ld;
      }

      const recCoord = dir === 1 ? mate.x : -mate.x;
      const isOffside = recCoord > offsideLim + 0.5 && recCoord > this.ballPos.x * dir && recCoord > 0.5;

      let score = dot * 2.5 + distFit * 1.0;
      if (this.passAssist === 'strong') {
        const laneBonus = minLaneOpp >= 2.2 ? 1.15 : minLaneOpp >= 1.3 ? 0.45 : -0.6;
        score = dot * 2.0 + distFit * 1.15 + laneBonus + (isOffside ? -2.2 : 0);
      }

      if (score > bestScore) {
        bestScore = score;
        bestMate = mate;
      }
    }

    const fallbackRange = 10 + power * 26;
    let tx = actor.x + nx * fallbackRange;
    let tz = actor.z + nz * fallbackRange;

    if (bestMate) {
      const targetDist = Math.hypot(bestMate.x - actor.x, bestMate.z - actor.z);
      const estSpeed = THREE.MathUtils.clamp(targetDist * 0.58 + 7.2 + power * 10.8 + (through ? 2.6 : 0), 13.5, 33.5);
      const leadTime = this.passAssist === 'manual' ? 0.25 : Math.min(0.84, targetDist / estSpeed);

      tx = bestMate.x + bestMate.vx * leadTime + (through ? dir * (3.5 + power * 3.5) : 0);
      tz = bestMate.z + bestMate.vz * leadTime;

      // Strong Pass Assist: subtly deflect pass angle away from blocking defender in the lane
      if (this.passAssist === 'strong') {
        let closestOpp: SimActor | null = null;
        let closestLaneD = Infinity;
        for (const opp of this.actors) {
          if (opp.team === actor.team || opp.sentOff) continue;
          const ld = pointToSegmentDist(opp.x, opp.z, this.ballPos.x, this.ballPos.z, tx, tz);
          if (ld < closestLaneD) {
            closestLaneD = ld;
            closestOpp = opp;
          }
        }
        if (closestOpp && closestLaneD < 2.15) {
          const pdx = tx - this.ballPos.x;
          const pdz = tz - this.ballPos.z;
          const plen = Math.hypot(pdx, pdz) || 1;
          // Perpendicular unit vector away from the defender
          const perpX = -pdz / plen;
          const perpZ = pdx / plen;
          const sideSign = (closestOpp.x - this.ballPos.x) * perpX + (closestOpp.z - this.ballPos.z) * perpZ >= 0 ? -1 : 1;
          tx += perpX * sideSign * 1.75;
          tz += perpZ * sideSign * 1.75;
        }
      }
    }

    tx = THREE.MathUtils.clamp(tx, -PITCH_LENGTH * 0.48, PITCH_LENGTH * 0.48);
    tz = THREE.MathUtils.clamp(tz, -PITCH_WIDTH * 0.48, PITCH_WIDTH * 0.48);

    const dx = tx - this.ballPos.x;
    const dz = tz - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const speed = THREE.MathUtils.clamp(dist * 0.58 + 7.2 + power * 10.8 + (through ? 2.6 : 0), 13.5, 33.5);
    const loftY = through ? 1.8 + power * 2.2 : dist > 20 || power > 0.68 ? 0.95 + power * 2.1 : 0.45;

    let laneDanger = false;
    for (const opp of this.actors) {
      if (opp.team === actor.team || opp.sentOff) continue;
      if (pointToSegmentDist(opp.x, opp.z, this.ballPos.x, this.ballPos.z, tx, tz) < 1.65) {
        laneDanger = true;
        break;
      }
    }

    return {
      bestMate,
      tx,
      tz,
      speed,
      loftY,
      laneDanger,
      assisted: Boolean(bestMate),
    };
  }

  private updatePassPredictionVisual() {
    if (!this.showPassLine || this.phase !== 'playing' || this.autoPlay) {
      this.passLine.visible = false;
      this.passTargetRing.visible = false;
      return;
    }

    const actor = this.ownerActor?.team === 'home' ? this.ownerActor : this.getControlledActor();
    if (!actor || actor.sentOff || (this.ownerActor !== actor && Math.hypot(actor.x - this.ballPos.x, actor.z - this.ballPos.z) > 2.9)) {
      this.passLine.visible = false;
      this.passTargetRing.visible = false;
      return;
    }

    const previewPower = this.chargingPass ? Math.max(0.28, this.passCharge) : 0.46;
    const sol = this.computePassSolution(actor, false, previewPower);

    const dx = sol.tx - this.ballPos.x;
    const dz = sol.tz - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const vx = (dx / dist) * sol.speed;
    const vz = (dz / dist) * sol.speed;
    const estFlight = Math.min(1.65, dist / Math.max(10, sol.speed * 0.78));
    const stepDt = estFlight / (this.passArcSteps - 1);

    let sx = this.ballPos.x;
    let sy = Math.max(0.16, this.ballPos.y);
    let sz = this.ballPos.z;
    let svx = vx;
    let svy = sol.loftY;
    let svz = vz;

    for (let i = 0; i < this.passArcSteps; i++) {
      const idx = i * 3;
      this.passLinePositions[idx] = sx;
      this.passLinePositions[idx + 1] = Math.max(0.08, sy);
      this.passLinePositions[idx + 2] = sz;

      sx += svx * stepDt;
      sz += svz * stepDt;
      if (sy > 0.22 || svy > 0) {
        svy -= 13.5 * stepDt;
      }
      sy += svy * stepDt;
      if (sy <= 0.22) {
        sy = 0.22;
        svy = Math.abs(svy) > 1.2 ? -svy * 0.52 : 0;
        svx *= Math.pow(0.58, stepDt);
        svz *= Math.pow(0.58, stepDt);
      } else {
        svx *= Math.pow(0.86, stepDt);
        svz *= Math.pow(0.86, stepDt);
      }
    }

    const posAttr = this.passLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    posAttr.needsUpdate = true;

    const colorHex = sol.laneDanger ? 0xfbbf24 : sol.assisted ? 0x34d399 : 0x38bdf8;
    this.passLineMat.color.setHex(colorHex);
    this.passTargetMat.color.setHex(colorHex);

    this.passLine.visible = true;
    this.passTargetRing.position.set(sol.tx, 0.04, sol.tz);
    const ringScale = 0.9 + previewPower * 0.35;
    this.passTargetRing.scale.setScalar(ringScale);
    this.passTargetRing.visible = true;
  }

  private triggerPass(through: boolean, power = 0.45) {
    const actor = this.ownerActor?.team === 'home' ? this.ownerActor : this.getControlledActor();
    if (!actor || actor.sentOff) return;
    if (Math.hypot(actor.x - this.ballPos.x, actor.z - this.ballPos.z) > 2.8 && this.ownerActor !== actor) return;

    const sol = this.computePassSolution(actor, through, power);
    if (sol.bestMate) {
      if (this.checkOffside(actor, sol.bestMate)) {
        return;
      }
      if (sol.bestMate.slotIndex > 0 && this.autoSwitch !== 'manual') {
        this.controlledIdx = sol.bestMate.slotIndex;
        this.autoSwitchCooldown = 0.45;
      }
    }

    const dx = sol.tx - this.ballPos.x;
    const dz = sol.tz - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;

    this.ownerActor = null;
    this.lastPasserId = actor.id;
    this.pickupCooldown = 0.18;
    this.ballVel.set((dx / dist) * sol.speed, sol.loftY, (dz / dist) * sol.speed);
    actor.kickTimer = 0.36;
    actor.carryTime = 0;
    actor.facing = Math.atan2(dx, dz);
    this.lastTouchTeam = actor.team;
    this.lastTouchActor = actor;
    this.feverGauge = Math.min(100, this.feverGauge + 9);
    soundEngine.playKick(0.4 + power * 0.45);
  }

  private checkOffside(passer: SimActor, receiver: SimActor): boolean {
    const dir = this.getAttackDirection(passer.team);
    if (dir === 1 && receiver.x <= 0.5) return false;
    if (dir === -1 && receiver.x >= -0.5) return false;
    if (dir === 1 && receiver.x <= this.ballPos.x + 0.5) return false;
    if (dir === -1 && receiver.x >= this.ballPos.x - 0.5) return false;

    const secondLastDef = this.getOffsideLineCoord(passer.team);
    const recCoord = dir === 1 ? receiver.x : -receiver.x;

    if (recCoord > secondLastDef + 0.85) {
      this.linesmanFlagTimer = 2.4;
      soundEngine.playWhistle('short');
      if (passer.team === 'home') this.stats.homeOffsides += 1;
      else this.stats.awayOffsides += 1;

      this.events.unshift({
        id: `off_${Date.now()}`,
        minute: this.getDisplayMinute(),
        type: 'offside',
        team: passer.team,
        playerName: receiver.card.name,
        detailJa: `オフサイド判定 (${receiver.card.name})`,
      });
      this.showBanner('オフサイド', `${receiver.card.name} — VAR確認完了 / 間接FK`, 'info', 2.2);

      this.ownerActor = null;
      this.ballVel.set(-dir * 10, 2.2, (Math.random() - 0.5) * 6);
      this.pickupCooldown = 0.45;
      return true;
    }
    return false;
  }

  private getOffsideLineCoord(attackingTeam: 'home' | 'away'): number {
    const dir = this.getAttackDirection(attackingTeam);
    const opp = this.actors.filter((a) => a.team !== attackingTeam && !a.sentOff);
    const sorted = opp
      .map((a) => (dir === 1 ? a.x : -a.x))
      .sort((a, b) => b - a);
    return sorted[1] ?? 48;
  }

  private triggerShoot(power: number) {
    const actor = this.ownerActor?.team === 'home' ? this.ownerActor : this.getControlledActor();
    if (!actor || actor.sentOff) return;
    if (Math.hypot(actor.x - this.ballPos.x, actor.z - this.ballPos.z) > 2.6 && this.ownerActor !== actor) return;

    const dir = this.getAttackDirection('home');
    const targetGoalX = dir * (PITCH_LENGTH / 2);
    const inputZ = (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) + this.virtualMove.y;
    const targetZ = inputZ * (GOAL_WIDTH * 0.42) + (Math.random() - 0.5) * 0.8;

    const dx = targetGoalX - this.ballPos.x;
    const dz = targetZ - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const boost = this.feverActive ? 1.16 : 1.0;
    const shootSkill = 0.9 + (actor.card.shooting / 100) * 0.24;
    const speed = (17.5 + power * 8.5) * shootSkill * boost;

    this.ownerActor = null;
    this.lastPasserId = actor.id;
    this.pickupCooldown = 0.34;
    this.ballVel.set((dx / dist) * speed, 2.6 + power * 3.6, (dz / dist) * speed);
    actor.kickTimer = 0.38;
    actor.facing = Math.atan2(dx, dz);
    this.lastTouchTeam = 'home';
    this.lastTouchActor = actor;
    this.stats.homeShots += 1;
    if (Math.abs(targetZ) < GOAL_WIDTH / 2) this.stats.homeShotsOnTarget += 1;
    soundEngine.playKick(0.95);
    soundEngine.playShotExcitement();
  }

  private triggerSkillMove() {
    const actor = this.getControlledActor();
    if (!actor || actor.sentOff) return;
    const fx = Math.sin(actor.facing);
    const fz = Math.cos(actor.facing);
    actor.vx = fx * 8.6;
    actor.vz = fz * 8.6;
    this.feverGauge = Math.min(100, this.feverGauge + 12);
    soundEngine.playUiClick();
  }

  private triggerTackle() {
    const actor = this.getControlledActor();
    if (!actor || actor.sentOff || actor.tackleTimer > 0) return;
    actor.tackleTimer = 0.52;
    const dx = this.ballPos.x - actor.x;
    const dz = this.ballPos.z - actor.z;
    const len = Math.hypot(dx, dz) || 1;
    actor.vx = (dx / len) * 9.2;
    actor.vz = (dz / len) * 9.2;
    actor.facing = Math.atan2(dx, dz);

    if (this.ownerActor && this.ownerActor.team !== actor.team) {
      const dist = Math.hypot(this.ownerActor.x - actor.x, this.ownerActor.z - actor.z);
      if (dist < 2.1) {
        const foulRoll = Math.random();
        if (foulRoll < 0.22) {
          this.triggerFoulAndCard(actor, this.ownerActor);
        } else {
          this.ownerActor = actor;
          this.feverGauge = Math.min(100, this.feverGauge + 14);
          soundEngine.playKick(0.45);
        }
      }
    }
  }

  private triggerFoulAndCard(offender: SimActor, victim: SimActor) {
    const dir = this.getAttackDirection(victim.team);
    const inPenaltyBox =
      (dir === 1 && victim.x > PITCH_LENGTH / 2 - 15.5 && Math.abs(victim.z) < 18.4) ||
      (dir === -1 && victim.x < -(PITCH_LENGTH / 2 - 15.5) && Math.abs(victim.z) < 18.4);

    offender.yellowCards += 1;
    const isDirectRed = Math.random() < 0.14;
    const isRed = isDirectRed || offender.yellowCards >= 2;

    if (offender.team === 'home') {
      if (isRed) this.stats.homeReds += 1;
      else this.stats.homeYellows += 1;
    } else {
      if (isRed) this.stats.awayReds += 1;
      else this.stats.awayYellows += 1;
    }

    if (isRed) {
      offender.sentOff = true;
    }

    this.cardTargetActor = offender;
    this.activeCardIsRed = isRed;
    this.phase = 'card_cutscene';
    this.phaseTimer = 3.2;
    this.chargingPass = false;
    this.passCharge = 0;
    this.chargingShot = false;
    this.shotCharge = 0;

    if (this.refereeRig.cardMesh) {
      const mat = this.refereeRig.cardMesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(isRed ? 0xef4444 : 0xfacc15);
      mat.emissive.setHex(isRed ? 0xb91c1c : 0xca8a04);
      this.refereeRig.cardMesh.visible = true;
    }

    this.refPos.set(offender.x + 1.8, 0, offender.z + 1.8);
    this.refFacing = Math.atan2(offender.x - this.refPos.x, offender.z - this.refPos.z);

    soundEngine.playCardAlert(isRed);
    const cardLabel = isRed ? 'レッドカード（退場）' : 'イエローカード（警告）';
    this.events.unshift({
      id: `card_${Date.now()}`,
      minute: this.getDisplayMinute(),
      type: isRed ? 'red_card' : 'yellow_card',
      team: offender.team,
      playerName: offender.card.name,
      detailJa: `${cardLabel}: ${offender.card.name}${inPenaltyBox ? ' / PK献上' : ''}`,
    });
    this.showBanner(
      cardLabel,
      `${offender.card.name} (#${offender.card.shirtNumber})${inPenaltyBox ? ' · ペナルティキック！' : ''}`,
      isRed ? 'red' : 'yellow',
      3.1
    );

    this.ownerActor = null;
    if (inPenaltyBox) {
      const pkSpotX = dir === 1 ? PITCH_LENGTH / 2 - 10.5 : -(PITCH_LENGTH / 2 - 10.5);
      this.ballPos.set(pkSpotX, 0.22, 0);
      this.ballVel.set(0, 0, 0);
      this.pendingInMatchPkTeam = victim.team;
      this.events.unshift({
        id: `pk_award_${Date.now()}`,
        minute: this.getDisplayMinute(),
        type: 'penalty',
        team: victim.team,
        playerName: victim.card.name,
        detailJa: `ペナルティエリア内のファウルによりPK判定`,
      });
    } else {
      this.pendingInMatchPkTeam = null;
      this.ballPos.set(victim.x, 0.22, victim.z);
      this.ballVel.set(dir * 9.5, 2.0, 0);
    }
    this.emitHud();
  }

  private triggerGoal(scoringTeam: 'home' | 'away') {
    if (this.phase !== 'playing' && this.phase !== 'penalty_shootout') return;
    this.lastScoringTeam = scoringTeam;
    this.chargingPass = false;
    this.passCharge = 0;
    this.chargingShot = false;
    this.shotCharge = 0;

    if (scoringTeam === 'home') {
      this.stats.homeScore += 1;
      this.feverGauge = Math.min(100, this.feverGauge + 30);
    } else {
      this.stats.awayScore += 1;
    }

    const scorer =
      (this.lastTouchTeam === scoringTeam && this.lastTouchActor) ||
      this.actors.find((a) => a.team === scoringTeam && !a.sentOff && a.slotIndex >= 8) ||
      this.actors.find((a) => a.team === scoringTeam && !a.sentOff) ||
      this.actors[0];

    this.celebratingActor = scorer;
    scorer.phase = 0;
    this.celebSlideActive = false;

    this.celebratingMates = this.actors
      .filter((a) => a.team === scoringTeam && a.id !== scorer.id && !a.sentOff && a.slotIndex > 0)
      .sort((a, b) => Math.hypot(a.x - scorer.x, a.z - scorer.z) - Math.hypot(b.x - scorer.x, b.z - scorer.z))
      .slice(0, 2);

    const dir = this.getAttackDirection(scoringTeam);
    const goalSideX = dir * (PITCH_LENGTH / 2);
    if (scorer.celebration === 'corner_kick') {
      const zSign = scorer.z >= 0 ? 1 : -1;
      const cornerIdx = (dir === 1 ? 2 : 0) + (zSign > 0 ? 1 : 0);
      this.cornerWobbleIndex = cornerIdx;
      this.celebTarget.set(goalSideX - dir * 1.45, 0, zSign * (PITCH_WIDTH / 2 - 1.45));
    } else {
      const zOut = scorer.z >= 0 ? 1 : -1;
      this.celebTarget.set(
        THREE.MathUtils.clamp(scorer.x - dir * 4, -PITCH_LENGTH * 0.44, PITCH_LENGTH * 0.44),
        0,
        THREE.MathUtils.clamp(scorer.z + zOut * 10, -PITCH_WIDTH * 0.46, PITCH_WIDTH * 0.46)
      );
    }

    this.phase = 'celebration';
    this.phaseTimer = 4.2;
    this.netRippleTimer = 1.6;
    this.stadium.updateScoreboard(this.stats.homeScore, this.stats.awayScore, this.getDisplayMinute(), 'GOAL!!');
    soundEngine.playGoalFanfare();

    if (this.confettiMesh && this.confettiVel) {
      this.confettiMesh.visible = true;
      for (let i = 0; i < 140; i++) {
        this.confettiVel[i * 3] = (Math.random() - 0.5) * 10;
        this.confettiVel[i * 3 + 1] = 4.2 + Math.random() * 6.5;
        this.confettiVel[i * 3 + 2] = (Math.random() - 0.5) * 10;
        _dummy.position.set(scorer.x, 1.4, scorer.z);
        _dummy.rotation.set(Math.random() * 3, Math.random() * 3, 0);
        _dummy.scale.setScalar(1);
        _dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    }

    const teamName = scoringTeam === 'home' ? this.config.homeNation.nameJa : this.config.awayNation.nameJa;
    this.events.unshift({
      id: `goal_${Date.now()}`,
      minute: this.getDisplayMinute(),
      type: 'goal',
      team: scoringTeam,
      playerName: scorer.card.name,
      detailJa: `GOAL! ${scorer.card.name} (${teamName})`,
    });

    this.showBanner('GOAL!!', `${scorer.card.name} · ${teamName}`, 'goal', 4.0);
    this.emitHud();
  }

  private getOrderedKickers(team: 'home' | 'away'): SimActor[] {
    return this.actors
      .filter((a) => a.team === team && !a.sentOff && a.slotIndex > 0)
      .sort((a, b) => b.card.shooting - a.card.shooting);
  }

  private setupPenaltyActors(kickerTeam: 'home' | 'away') {
    const spotX = PITCH_LENGTH / 2 - 10.5;
    this.ballPos.set(spotX, 0.22, 0);
    this.ballVel.set(0, 0, 0);
    this.ballMesh.position.copy(this.ballPos);
    this.ballShadow.position.set(spotX, 0.015, 0);
    this.ownerActor = null;
    this.passLine.visible = false;
    this.passTargetRing.visible = false;

    const kickers = this.getOrderedKickers(kickerTeam);
    const orderIdx = kickerTeam === 'home' ? this.pkHomeKickerOrder : this.pkAwayKickerOrder;
    const kicker = kickers[orderIdx % Math.max(1, kickers.length)] || this.actors[0];
    const keeperTeam: 'home' | 'away' = kickerTeam === 'home' ? 'away' : 'home';
    const keeper =
      this.actors.find((a) => a.team === keeperTeam && a.slotIndex === 0) ||
      this.actors.find((a) => a.team === keeperTeam)!;

    this.pkActiveKicker = kicker;
    this.pkActiveKeeper = keeper;

    // Position all non-active players neatly in the center circle watching
    let spectatorIdx = 0;
    this.actors.forEach((a) => {
      if (a.sentOff) return;
      a.vx = 0;
      a.vz = 0;
      a.kickTimer = 0;
      a.diveTimer = 0;
      a.rig.selectionRing.visible = false;

      if (a.id === kicker.id) {
        a.x = spotX - 3.6;
        a.z = -0.35;
        a.facing = Math.PI / 2;
      } else if (a.id === keeper.id) {
        a.x = PITCH_LENGTH / 2 - 0.65;
        a.z = 0;
        a.facing = -Math.PI / 2;
      } else {
        const sideZ = a.team === 'home' ? -2.0 - (spectatorIdx % 5) * 2.1 : 2.0 + (spectatorIdx % 5) * 2.1;
        a.x = -1.5 - Math.floor(spectatorIdx / 5) * 1.6;
        a.z = sideZ;
        a.facing = Math.PI / 2;
        spectatorIdx += 1;
      }
      a.rig.root.position.set(a.x, 0, a.z);
      a.rig.root.rotation.y = a.facing;
      animatePlayerRig(a.rig, 'idle', a.slotIndex, 0);
    });

    this.refPos.set(spotX - 1.5, 0, -6.8);
    this.refFacing = 0;
    this.refereeRig.root.position.copy(this.refPos);
    this.refereeRig.root.rotation.y = this.refFacing;
    animatePlayerRig(this.refereeRig, 'idle', 0, 0);
  }

  private startPenaltyShootout(singleInMatch = false, singleTeam: 'home' | 'away' = 'home') {
    this.phase = 'penalty_shootout';
    this.isSingleMatchPk = singleInMatch;
    this.pkRound = 1;
    this.pkBallLaunched = false;
    this.pkResolved = false;
    this.pkOutcomeDelay = 0;
    this.pkRunupTimer = 0;
    this.chargingPass = false;
    this.passCharge = 0;
    this.chargingShot = false;
    this.shotCharge = 0;

    if (singleInMatch) {
      this.pkTurn = singleTeam === 'home' ? 'user_kick' : 'user_save';
      this.setupPenaltyActors(singleTeam);
      this.showBanner('ペナルティキック！', '狙うコースを選んでPKを決めろ / 止めろ！', 'pk', 2.6);
    } else {
      this.pkHomeKickerOrder = 0;
      this.pkAwayKickerOrder = 0;
      this.pkTurn = 'user_kick';
      this.pkHomeHistory = [];
      this.pkAwayHistory = [];
      this.stats.pkHome = 0;
      this.stats.pkAway = 0;
      this.stadium.updateScoreboard(this.stats.homeScore, this.stats.awayScore, this.getDisplayMinute(), 'PENALTIES');
      this.setupPenaltyActors('home');
      this.showBanner('ワールドカップ PK戦', 'ゴールコースを選んでシュート / セーブせよ！', 'pk', 3.0);
    }
    this.emitHud();
  }

  private launchPenaltyShot(kickerTeam: 'home' | 'away') {
    this.pkTurn = 'resolving';
    this.pkPendingKickerTeam = kickerTeam;
    this.pkRunupTimer = 0.56;
    this.pkTimer = 1.85;
    this.pkBallLaunched = false;
    this.pkResolved = false;
    this.pkOutcomeDelay = 0;
    soundEngine.playWhistle('short');
    this.emitHud();
  }

  private resolvePenaltyOutcome() {
    if (this.pkResolved) return;
    this.pkResolved = true;
    const kickerTeam = this.pkPendingKickerTeam;
    const spotX = PITCH_LENGTH / 2 - 10.5;
    const tz = this.pkTargetSpot?.x ?? 0;
    const ty = this.pkTargetSpot?.y ?? 1.4;
    const lateralGap = Math.abs(tz - this.pkKeeperDive);
    const saveReach = ty > 1.7 ? 0.96 : 1.24;
    const saved = lateralGap < saveReach;

    if (saved) {
      soundEngine.playCrowdRoar(1.4, 'cheer');
      if (kickerTeam === 'home') {
        soundEngine.playNearMiss();
      }
      this.ballVel.set(-7.5, 2.2, Math.sign(tz || 1) * 4.5);
      this.showBanner('ナイスセーブ！', `${this.pkActiveKeeper?.card.name || 'GK'} がコースを読み切った！`, 'info', 1.4);

      if (this.isSingleMatchPk) {
        this.pkOutcomeDelay = 0.95;
        return;
      }
      if (kickerTeam === 'home') this.pkHomeHistory.push('miss');
      else this.pkAwayHistory.push('miss');
    } else {
      soundEngine.playGoalFanfare();
      this.netRippleTimer = 1.0;

      if (this.isSingleMatchPk) {
        this.lastTouchTeam = kickerTeam;
        this.lastTouchActor = this.pkActiveKicker;
        this.isSingleMatchPk = false;
        this.triggerGoal(kickerTeam);
        return;
      }

      if (kickerTeam === 'home') {
        this.pkHomeHistory.push('goal');
        this.stats.pkHome = (this.stats.pkHome || 0) + 1;
      } else {
        this.pkAwayHistory.push('goal');
        this.stats.pkAway = (this.stats.pkAway || 0) + 1;
      }
      this.showBanner('PK GOAL!', `${this.pkActiveKicker?.card.name || ''} (${kickerTeam === 'home' ? this.config.homeNation.nameJa : this.config.awayNation.nameJa})`, 'goal', 1.4);
    }

    if (kickerTeam === 'home') this.pkHomeKickerOrder += 1;
    else this.pkAwayKickerOrder += 1;

    this.pkOutcomeDelay = 0.95;
    void spotX;
  }

  private advancePenaltyTurnAfterDelay() {
    if (this.isSingleMatchPk) {
      // Single in-match PK was saved -> GK resumes live play
      this.isSingleMatchPk = false;
      this.phase = 'playing';
      const gk = this.pkActiveKeeper;
      if (gk) {
        this.ownerActor = gk;
        gk.gkHoldTimer = 0.85;
        this.lastTouchTeam = gk.team;
        this.lastTouchActor = gk;
      }
      this.emitHud();
      return;
    }

    const hLen = this.pkHomeHistory.length;
    const aLen = this.pkAwayHistory.length;
    const hScore = this.stats.pkHome || 0;
    const aScore = this.stats.pkAway || 0;

    if (hLen === aLen && hLen >= 5 && hScore !== aScore) {
      this.finishMatch();
      return;
    }
    if (hLen <= 5 && aLen <= 5) {
      const hRem = 5 - hLen;
      const aRem = 5 - aLen;
      if (hScore > aScore + aRem || aScore > hScore + hRem) {
        this.finishMatch();
        return;
      }
    }

    if (this.pkPendingKickerTeam === 'home') {
      this.pkTurn = 'user_save';
      this.setupPenaltyActors('away');
    } else {
      this.pkRound += 1;
      this.pkTurn = 'user_kick';
      this.setupPenaltyActors('home');
      if (this.pkRound > 5) {
        this.showBanner('サドンデス突入！', '決着がつくまで1本勝負！', 'pk', 2.0);
      }
    }
    this.emitHud();
  }

  private finishMatch() {
    this.phase = 'fulltime';
    this.chargingPass = false;
    this.passCharge = 0;
    this.chargingShot = false;
    this.shotCharge = 0;
    if (this.config.isFinal) {
      this.stadium.trophyGroup.visible = true;
    }
    this.stadium.updateScoreboard(this.stats.homeScore, this.stats.awayScore, this.getDisplayMinute(), 'FULL TIME');
    soundEngine.playWhistle('long');
    this.events.unshift({
      id: `ft_${Date.now()}`,
      minute: this.getDisplayMinute(),
      type: 'fulltime',
      team: 'home',
      playerName: '試合終了',
      detailJa: `試合終了: ${this.stats.homeScore} - ${this.stats.awayScore}`,
    });
    this.showBanner('試合終了 (FULL TIME)', `${this.config.homeNation.nameJa} ${this.stats.homeScore} - ${this.stats.awayScore} ${this.config.awayNation.nameJa}`, 'info', 8);
    this.emitHud();
    this.config.onMatchFinish({ ...this.stats }, [...this.events]);
  }

  private tick = () => {
    if (this.disposed) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    this.updateEnvironmentAnimations(dt, elapsed);
    this.updatePhaseLogic(dt, elapsed);
    this.updatePassPredictionVisual();
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.1) {
      this.hudThrottle = 0;
      this.emitHud();
    }

    this.ambienceThrottle += dt;
    if (this.ambienceThrottle >= 0.25) {
      this.ambienceThrottle = 0;
      this.updateStadiumAudioIntensity();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private updateStadiumAudioIntensity() {
    let intensity = 0.45;
    if (this.phase === 'celebration') {
      intensity = 1.15;
    } else if (this.phase === 'penalty_shootout') {
      intensity = 0.95;
    } else if (this.phase === 'card_cutscene') {
      intensity = 0.85;
    } else if (this.phase === 'playing') {
      const boxProximity = Math.max(0, (Math.abs(this.ballPos.x) - 18) / (PITCH_LENGTH / 2 - 18));
      intensity = 0.5 + boxProximity * 0.48 + (this.feverActive ? 0.2 : 0);
    }
    soundEngine.setAmbienceIntensity(intensity);
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateEnvironmentAnimations(dt: number, elapsed: number) {
    this.stadium.adTexture.offset.x = (elapsed * 0.04) % 1;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) {
        this.bannerText = null;
        this.bannerSubtext = null;
      }
    }

    if (this.cornerWobbleTimer > 0) {
      this.cornerWobbleTimer -= dt;
    }
    this.stadium.cornerFlags.forEach((flag, idx) => {
      flag.rotation.y = Math.sin(elapsed * 4.5 + idx) * 0.28;
    });
    this.stadium.cornerFlagGroups.forEach((fg, idx) => {
      if (idx === this.cornerWobbleIndex && this.cornerWobbleTimer > 0) {
        fg.rotation.z = Math.sin(elapsed * 26) * 0.48 * (this.cornerWobbleTimer / 1.1);
        fg.rotation.x = Math.cos(elapsed * 22) * 0.28 * (this.cornerWobbleTimer / 1.1);
      } else {
        fg.rotation.z *= 0.85;
        fg.rotation.x *= 0.85;
      }
    });

    this.stadium.giantFlags.forEach((flag, idx) => {
      flag.rotation.z = Math.sin(elapsed * 1.9 + idx) * 0.035;
    });

    if (this.netRippleTimer > 0) {
      this.netRippleTimer -= dt;
      this.stadium.goalNets.forEach((net) => {
        net.scale.z = 1 + Math.sin(elapsed * 22) * 0.08 * (this.netRippleTimer / 1.6);
      });
    }

    if (this.stadium.trophyGroup.visible) {
      this.stadium.trophyGroup.rotation.y = elapsed * 0.6;
    }

    const isCeleb = this.phase === 'celebration';
    const excitement = isCeleb ? 0.44 : 0.11;
    const speed = isCeleb ? 9.5 : 3.2;
    const specCount = this.stadium.spectatorCount;
    const stride = Math.max(1, Math.floor(specCount / 300));
    const offset = Math.floor(elapsed * 12) % stride;
    const data = this.stadium.spectatorBaseData;

    for (let i = offset; i < specCount; i += stride) {
      const b = i * 5;
      const bx = data[b];
      const by = data[b + 1];
      const bz = data[b + 2];
      const bsc = data[b + 3];
      const ph = data[b + 4];
      const bounce = Math.abs(Math.sin(elapsed * speed + ph)) * excitement;

      _dummy.position.set(bx, by + bounce, bz);
      _dummy.lookAt(0, by, 0);
      _dummy.scale.setScalar(bsc);
      _dummy.updateMatrix();
      this.stadium.spectatorTorsoMesh.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(bx, by + bounce + 0.42 * bsc, bz);
      _dummy.lookAt(0, by + 0.42 * bsc, 0);
      _dummy.updateMatrix();
      this.stadium.spectatorHeadMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.stadium.spectatorTorsoMesh.instanceMatrix.needsUpdate = true;
    this.stadium.spectatorHeadMesh.instanceMatrix.needsUpdate = true;

    const scCount = this.stadium.scarfCount;
    const scStride = Math.max(1, Math.floor(scCount / 140));
    const scOffset = Math.floor(elapsed * 14) % scStride;
    for (let s = scOffset; s < scCount; s += scStride) {
      const i = this.stadium.scarfIndices[s];
      const b = i * 5;
      const bx = data[b];
      const by = data[b + 1];
      const bz = data[b + 2];
      const bsc = data[b + 3];
      const ph = data[b + 4];
      const wave = Math.sin(elapsed * (isCeleb ? 11 : 4.5) + ph);
      _dummy.position.set(bx, by + (isCeleb ? 0.92 : 0.72) * bsc + Math.abs(wave) * 0.18, bz);
      _dummy.lookAt(0, by + 0.72 * bsc, 0);
      _dummy.rotateZ(wave * 0.35);
      _dummy.scale.setScalar(bsc);
      _dummy.updateMatrix();
      this.stadium.spectatorScarfMesh.setMatrixAt(s, _dummy.matrix);
    }
    this.stadium.spectatorScarfMesh.instanceMatrix.needsUpdate = true;

    if (this.confettiMesh && this.confettiMesh.visible && this.confettiVel) {
      for (let i = 0; i < 140; i++) {
        this.confettiMesh.getMatrixAt(i, _dummy.matrix);
        _dummy.matrix.decompose(_vec3A, _dummy.quaternion, _vec3B);
        _vec3A.x += this.confettiVel[i * 3] * dt;
        _vec3A.y += this.confettiVel[i * 3 + 1] * dt;
        _vec3A.z += this.confettiVel[i * 3 + 2] * dt;
        this.confettiVel[i * 3 + 1] -= 9.8 * dt;
        if (_vec3A.y < 0.05) {
          _vec3A.y = 0.05;
          this.confettiVel[i * 3] *= 0.8;
          this.confettiVel[i * 3 + 2] *= 0.8;
        }
        _dummy.position.copy(_vec3A);
        _dummy.rotation.x += dt * 4;
        _dummy.rotation.y += dt * 5;
        _dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updatePhaseLogic(dt: number, elapsed: number) {
    if (this.phase === 'entrance') {
      this.updateEntranceCeremony(dt, elapsed);
      return;
    }

    if (this.phase === 'celebration') {
      this.phaseTimer -= dt;
      if (this.celebratingActor) {
        const a = this.celebratingActor;
        a.phase += dt;
        const t = a.phase;

        if (a.celebration === 'corner_kick') {
          if (t < 1.2) {
            const dx = this.celebTarget.x - a.x;
            const dz = this.celebTarget.z - a.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.25) {
              const spd = Math.min(7.5, d * 2.0 + 3.2);
              a.x += (dx / d) * spd * dt;
              a.z += (dz / d) * spd * dt;
              a.facing = Math.atan2(dx, dz);
            }
          } else {
            const cx = a.x >= 0 ? PITCH_LENGTH / 2 : -PITCH_LENGTH / 2;
            const cz = a.z >= 0 ? PITCH_WIDTH / 2 : -PITCH_WIDTH / 2;
            a.facing = Math.atan2(cx - a.x, cz - a.z);
            if (this.cornerWobbleTimer <= 0 && t < 1.38) {
              this.cornerWobbleTimer = 1.1;
              soundEngine.playKick(0.8);
            }
          }
        } else if (a.celebration === 'knee_slide') {
          const dx = this.celebTarget.x - a.x;
          const dz = this.celebTarget.z - a.z;
          const d = Math.hypot(dx, dz) || 1;
          if (t < 0.65) {
            a.vx = (dx / d) * 7.2;
            a.vz = (dz / d) * 7.2;
            a.facing = Math.atan2(a.vx, a.vz);
          } else {
            if (!this.celebSlideActive) {
              this.celebSlideActive = true;
              a.vx *= 1.18;
              a.vz *= 1.18;
            }
            a.vx *= Math.pow(0.28, dt);
            a.vz *= Math.pow(0.28, dt);
          }
          a.x = THREE.MathUtils.clamp(a.x + a.vx * dt, -PITCH_LENGTH / 2, PITCH_LENGTH / 2);
          a.z = THREE.MathUtils.clamp(a.z + a.vz * dt, -PITCH_WIDTH / 2, PITCH_WIDTH / 2);
        } else if (a.celebration === 'airplane') {
          const dx = this.celebTarget.x - a.x;
          const dz = this.celebTarget.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d > 1.0) {
            a.x += (dx / d) * 5.8 * dt;
            a.z += (dz / d) * 5.8 * dt;
            a.facing = Math.atan2(dx, dz);
          }
        }

        a.rig.root.position.set(a.x, 0, a.z);
        a.rig.root.rotation.y = a.facing;
        animatePlayerRig(a.rig, 'celebrate', a.phase, 1, a.celebration);

        this.celebratingMates.forEach((mate, idx) => {
          const offsetAngle = idx === 0 ? 1.1 : -1.1;
          const tx = a.x + Math.cos(offsetAngle) * 2.1;
          const tz = a.z + Math.sin(offsetAngle) * 2.1;
          const mdx = tx - mate.x;
          const mdz = tz - mate.z;
          const md = Math.hypot(mdx, mdz);
          if (md > 0.45) {
            mate.x += (mdx / md) * 5.8 * dt;
            mate.z += (mdz / md) * 5.8 * dt;
            mate.facing = Math.atan2(mdx, mdz);
            mate.phase += dt * 9;
            animatePlayerRig(mate.rig, 'run', mate.phase, 0.85);
          } else {
            mate.facing = Math.atan2(a.x - mate.x, a.z - mate.z);
            mate.phase += dt;
            animatePlayerRig(mate.rig, 'celebrate', mate.phase, 1, 'fist_pump');
          }
          mate.rig.root.position.set(mate.x, 0, mate.z);
          mate.rig.root.rotation.y = mate.facing;
        });
      }

      if (this.phaseTimer <= 0) {
        if (this.confettiMesh) this.confettiMesh.visible = false;
        this.celebratingMates = [];
        const concedingTeam: 'home' | 'away' = this.lastScoringTeam === 'home' ? 'away' : 'home';
        this.enterKickoffState(concedingTeam, 'キックオフ再開');
      }
      return;
    }

    if (this.phase === 'kickoff') {
      // Strictly lock all 22 players and clock during FIFA kickoff pose!
      const controlled = this.getControlledActor();
      this.actors.forEach((a) => {
        if (a.sentOff) return;
        a.rig.selectionRing.visible = a.id === controlled.id && !this.autoPlay;
        animatePlayerRig(a.rig, 'idle', elapsed + a.slotIndex, 0);
      });
      animatePlayerRig(this.refereeRig, 'idle', elapsed, 0);
      animatePlayerRig(this.linesman1Rig, 'idle', elapsed, 0);
      animatePlayerRig(this.linesman2Rig, 'idle', elapsed, 0);

      if (this.kickoffTeam === 'away' || this.autoPlay) {
        this.aiKickoffDelay -= dt;
        if (this.aiKickoffDelay <= 0) {
          this.executeKickoff();
        }
      }
      return;
    }

    if (this.phase === 'card_cutscene') {
      this.phaseTimer -= dt;
      animatePlayerRig(this.refereeRig, 'card_show', elapsed, 0);
      this.refereeRig.root.position.copy(this.refPos);
      this.refereeRig.root.rotation.y = this.refFacing;
      if (this.cardTargetActor) {
        animatePlayerRig(this.cardTargetActor.rig, 'idle', elapsed, 0);
      }
      if (this.phaseTimer <= 0) {
        if (this.refereeRig.cardMesh) this.refereeRig.cardMesh.visible = false;
        if (this.cardTargetActor?.sentOff) {
          this.cardTargetActor.rig.root.visible = false;
        }
        this.cardTargetActor = null;
        if (this.pendingInMatchPkTeam) {
          const pkTeam = this.pendingInMatchPkTeam;
          this.pendingInMatchPkTeam = null;
          this.startPenaltyShootout(true, pkTeam);
        } else {
          this.phase = 'playing';
        }
      }
      return;
    }

    if (this.phase === 'penalty_shootout') {
      const spotX = PITCH_LENGTH / 2 - 10.5;
      const goalX = PITCH_LENGTH / 2;
      const kicker = this.pkActiveKicker;
      const gk = this.pkActiveKeeper;

      // Update 3D aim reticle on goal line when user is kicking
      if (this.pkTurn === 'user_kick') {
        const previewCoords: Record<PenaltyTargetZone, { x: number; y: number }> = {
          top_left: { x: -2.65, y: 1.92 },
          top_center: { x: 0, y: 1.92 },
          top_right: { x: 2.65, y: 1.92 },
          bottom_left: { x: -2.65, y: 0.45 },
          bottom_center: { x: 0, y: 0.42 },
          bottom_right: { x: 2.65, y: 0.45 },
        };
        const p = previewCoords[this.pkPreviewZone];
        this.pkAimRing.position.set(goalX - 0.15, p.y, p.x);
        this.pkAimRing.visible = true;
      } else {
        this.pkAimRing.visible = false;
      }

      if (this.pkTurn === 'resolving') {
        if (!this.pkBallLaunched) {
          this.pkRunupTimer -= dt;
          if (kicker) {
            const runU = THREE.MathUtils.clamp(1 - this.pkRunupTimer / 0.56, 0, 1);
            kicker.x = THREE.MathUtils.lerp(spotX - 3.6, spotX - 0.55, runU);
            kicker.z = THREE.MathUtils.lerp(-0.35, -0.05, runU);
            kicker.phase += dt * 11;
            kicker.rig.root.position.set(kicker.x, 0, kicker.z);
            kicker.rig.root.rotation.y = Math.PI / 2;
            animatePlayerRig(kicker.rig, 'run', kicker.phase, 0.9);
          }
          if (this.pkRunupTimer <= 0) {
            this.pkBallLaunched = true;
            const tx = goalX;
            const tz = this.pkTargetSpot?.x ?? 0;
            const ty = this.pkTargetSpot?.y ?? 1.4;
            const dx = tx - spotX;
            const dist = Math.hypot(dx, tz) || 1;
            const speed = 23.5;
            const flightT = dist / speed;
            const vy = (ty - 0.22 + 0.5 * 9.8 * flightT * flightT) / flightT;
            this.ballPos.set(spotX, 0.22, 0);
            this.ballVel.set((dx / dist) * speed, vy, (tz / dist) * speed);
            if (kicker) kicker.kickTimer = 0.38;
            soundEngine.playKick(1.0);
          }
        } else {
          if (kicker) {
            if (kicker.kickTimer > 0) {
              kicker.kickTimer -= dt;
              animatePlayerRig(kicker.rig, 'kick', 1 - kicker.kickTimer / 0.38, 1);
            } else {
              animatePlayerRig(kicker.rig, 'idle', elapsed, 0);
            }
          }

          this.ballPos.addScaledVector(this.ballVel, dt);
          this.ballVel.y -= 9.8 * dt;
          if (this.ballPos.y < 0.22) {
            this.ballPos.y = 0.22;
            this.ballVel.y = Math.abs(this.ballVel.y) > 1.2 ? -this.ballVel.y * 0.45 : 0;
            this.ballVel.x *= Math.pow(0.65, dt);
            this.ballVel.z *= Math.pow(0.65, dt);
          }
          this.ballMesh.position.copy(this.ballPos);
          this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);

          this.pkTimer -= dt;
          if (!this.pkResolved && (this.ballPos.x >= goalX - 0.45 || this.pkTimer <= 0)) {
            this.resolvePenaltyOutcome();
          }
          if (this.pkResolved && this.pkOutcomeDelay > 0) {
            this.pkOutcomeDelay -= dt;
            if (this.pkOutcomeDelay <= 0) {
              this.advancePenaltyTurnAfterDelay();
            }
          }
        }
      } else {
        if (kicker) {
          animatePlayerRig(kicker.rig, 'idle', elapsed, 0);
        }
      }

      if (gk) {
        gk.x = PITCH_LENGTH / 2 - 0.65;
        const shouldDive = this.pkTurn === 'resolving' && this.pkBallLaunched;
        gk.z = shouldDive ? THREE.MathUtils.damp(gk.z, this.pkKeeperDive, 7.2, dt) : 0;
        gk.facing = -Math.PI / 2;
        gk.rig.root.position.set(gk.x, 0, gk.z);
        gk.rig.root.rotation.y = gk.facing;
        const pkDiveDir = -Math.sign(this.pkKeeperDive || 1);
        animatePlayerRig(gk.rig, shouldDive ? 'gk_dive' : 'idle', elapsed, 0, 'fist_pump', pkDiveDir);
      }
      return;
    }

    if (this.phase === 'halftime') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.startKickoff(2);
      }
      return;
    }

    if (this.phase === 'fulltime') {
      this.actors.forEach((a) => {
        if (!a.sentOff) animatePlayerRig(a.rig, 'idle', elapsed + a.slotIndex, 0);
      });
      return;
    }

    // PLAYING PHASE!
    this.updateMatchClock(dt);
    this.updatePlayingActors(dt, elapsed);
    this.updateBallPhysics(dt);
    this.updateOfficials(dt, elapsed);
  }

  private updateMatchClock(dt: number) {
    this.matchSeconds += dt;

    const currentMin = this.getDisplayMinute();
    if (currentMin !== this.lastScoreboardMinute) {
      this.lastScoreboardMinute = currentMin;
      this.stadium.updateScoreboard(this.stats.homeScore, this.stats.awayScore, currentMin);
    }

    if (this.chargingPass) {
      this.passCharge = Math.min(1, this.passCharge + dt * 1.48);
    }
    if (this.chargingShot) {
      this.shotCharge = Math.min(1, this.shotCharge + dt * 1.45);
    }
    if (this.transitionTimer > 0) {
      this.transitionTimer = Math.max(0, this.transitionTimer - dt);
    }
    if (this.feverActive) {
      this.feverTimer -= dt;
      if (this.feverTimer <= 0) {
        this.feverActive = false;
      }
    }

    if (this.ownerActor?.team === 'home') this.homePossTicks += 1;
    else if (this.ownerActor?.team === 'away') this.awayPossTicks += 1;
    const totalP = this.homePossTicks + this.awayPossTicks;
    this.stats.homePossession = Math.round((this.homePossTicks / totalP) * 100);
    this.stats.awayPossession = 100 - this.stats.homePossession;

    if (this.half === 1 && this.matchSeconds >= 90 + this.addedTime * 1.2) {
      this.phase = 'halftime';
      this.phaseTimer = 3.0;
      this.chargingPass = false;
      this.passCharge = 0;
      this.chargingShot = false;
      this.shotCharge = 0;
      this.stadium.updateScoreboard(this.stats.homeScore, this.stats.awayScore, 45, 'HALF TIME');
      soundEngine.playWhistle('double');
      this.events.unshift({
        id: `ht_${Date.now()}`,
        minute: 45,
        type: 'halftime',
        team: 'home',
        playerName: '前半終了',
        detailJa: `前半終了: ${this.stats.homeScore} - ${this.stats.awayScore}`,
      });
      this.showBanner('前半終了 (HALF TIME)', 'エンド交代を行います', 'info', 2.9);
      return;
    }

    if (this.half === 2 && this.matchSeconds >= 180 + this.addedTime * 1.2) {
      if (this.config.isKnockout && this.stats.homeScore === this.stats.awayScore && !this.extraTimeTriggered) {
        this.extraTimeTriggered = true;
        this.matchSeconds = 180;
        soundEngine.playWhistle('double');
        this.startKickoff(3);
        return;
      }
      this.finishMatch();
      return;
    }

    if (this.half === 3 && this.matchSeconds >= 210) {
      this.startKickoff(4);
      return;
    }

    if (this.half === 4 && this.matchSeconds >= 240) {
      if (this.stats.homeScore === this.stats.awayScore) {
        soundEngine.playWhistle('double');
        this.startPenaltyShootout();
      } else {
        this.finishMatch();
      }
    }
  }

  private getTeamDefenseState(
    team: 'home' | 'away',
    excludeId?: string
  ): {
    primary: string | null;
    cover: string | null;
    keyManMarkerId: string | null;
    keyMan: SimActor | null;
    isHighPress: boolean;
  } {
    let best1Id: string | null = null;
    let best1D = Infinity;
    let best2Id: string | null = null;
    let best2D = Infinity;

    for (const a of this.actors) {
      if (a.team !== team || a.sentOff || a.slotIndex === 0 || a.id === excludeId) continue;
      const d = Math.hypot(a.x - this.ballPos.x, a.z - this.ballPos.z);
      if (d < best1D) {
        best2D = best1D;
        best2Id = best1Id;
        best1D = d;
        best1Id = a.id;
      } else if (d < best2D) {
        best2D = d;
        best2Id = a.id;
      }
    }

    // Identify opponent's highest-threat forward / playmaker for Key-Man Care
    let keyMan: SimActor | null = null;
    let bestThreat = -Infinity;
    for (const opp of this.actors) {
      if (opp.team === team || opp.sentOff || opp.slotIndex === 0) continue;
      const threat =
        opp.card.pace * 0.52 +
        opp.card.shooting * 0.42 +
        opp.card.passing * 0.25 +
        (opp.slotDepthNorm <= 0.05 ? 12 : 0) +
        (this.ownerActor?.id === opp.id ? -18 : 0);
      if (threat > bestThreat) {
        bestThreat = threat;
        keyMan = opp;
      }
    }

    let keyManMarkerId: string | null = null;
    if (keyMan) {
      let bestMarkD = Infinity;
      for (const a of this.actors) {
        if (
          a.team !== team ||
          a.sentOff ||
          a.slotIndex === 0 ||
          a.id === excludeId ||
          a.id === best1Id ||
          a.id === best2Id
        ) {
          continue;
        }
        // Prefer defenders & defensive midfielders to mark the danger man
        const roleBias = a.slotDepthNorm > 0 ? 0 : 6.0;
        const d = Math.hypot(a.x - keyMan.x, a.z - keyMan.z) + roleBias;
        if (d < bestMarkD) {
          bestMarkD = d;
          keyManMarkerId = a.id;
        }
      }
    }

    const dir = this.getAttackDirection(team);
    const scoreDiff = team === 'home' ? this.stats.homeScore - this.stats.awayScore : this.stats.awayScore - this.stats.homeScore;
    const isCounterPress = this.transitionTimer > 1.0 && this.transitionTeam !== team;
    const ballInOppBuildUp = this.ballPos.x * dir > 3.5;
    const lateChase = scoreDiff < 0 && this.getDisplayMinute() > 65;
    const isHighPress = (ballInOppBuildUp && (scoreDiff <= 0 || isCounterPress)) || lateChase;

    return { primary: best1Id, cover: best2Id, keyManMarkerId, keyMan, isHighPress };
  }

  private getTeamLayoffSupportId(team: 'home' | 'away', carrier: SimActor | null): string | null {
    if (!carrier || carrier.team !== team) return null;
    let bestId: string | null = null;
    let bestDist = Infinity;
    for (const a of this.actors) {
      if (a.team !== team || a.sentOff || a.slotIndex === 0 || a.id === carrier.id) continue;
      if (a.slotDepthNorm < -0.45 || a.slotDepthNorm > 0.45) continue;
      const d = Math.hypot(a.x - carrier.x, a.z - carrier.z);
      if (d < 20 && d < bestDist) {
        bestDist = d;
        bestId = a.id;
      }
    }
    return bestId;
  }

  private updatePlayingActors(dt: number, elapsed: number) {
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;
    if (this.autoSwitchCooldown > 0) this.autoSwitchCooldown -= dt;

    // Track possession turnovers for Counter-Attack & Counter-Press windows + Carrier hold duration
    const curPossTeam = this.ownerActor?.team ?? null;
    if (curPossTeam && curPossTeam !== this.lastPossessionTeam) {
      this.lastPossessionTeam = curPossTeam;
      this.transitionTeam = curPossTeam;
      this.transitionTimer = 3.2;
    }
    for (const actor of this.actors) {
      if (this.ownerActor === actor) {
        actor.carryTime += dt;
      } else {
        actor.carryTime = 0;
      }
    }

    const controlled = this.evaluateAutoSwitch(this.getControlledActor());
    const diffMult = this.config.difficulty === 'world_class' ? 1.05 : this.config.difficulty === 'pro' ? 0.98 : 0.9;
    const homeOffsideLim = this.getOffsideLineCoord('home');
    const awayOffsideLim = this.getOffsideLineCoord('away');

    // Compute tactical defense assignments (Press, Cover, Key-Man Care, High Press vs Retreat)
    const homeDef = this.getTeamDefenseState('home', this.autoPlay ? undefined : controlled.id);
    const awayDef = this.getTeamDefenseState('away');
    const homeLayoffId = this.getTeamLayoffSupportId('home', this.ownerActor?.team === 'home' ? this.ownerActor : null);
    const awayLayoffId = this.getTeamLayoffSupportId('away', this.ownerActor?.team === 'away' ? this.ownerActor : null);

    for (const a of this.actors) {
      if (a.sentOff) continue;

      a.rig.selectionRing.visible = a.id === controlled.id && !this.autoPlay;
      if (a.kickTimer > 0) a.kickTimer -= dt;
      if (a.tackleTimer > 0) a.tackleTimer -= dt;
      if (a.tackleCooldown > 0) a.tackleCooldown -= dt;
      if (a.decisionTimer > 0) a.decisionTimer -= dt;
      if (a.diveTimer > 0) a.diveTimer -= dt;
      if (a.gkHoldTimer > 0) a.gkHoldTimer -= dt;

      // Grounded, realistic FIFA-paced running speeds (slower & much easier to read/control!)
      const maxSpeed =
        (4.6 + (a.card.pace / 100) * 2.15) *
        (a.team === 'away' ? diffMult : this.feverActive ? 1.12 : 1.0);
      let targetVx = 0;
      let targetVz = 0;

      if (a.tackleTimer > 0) {
        a.vx *= 0.92;
        a.vz *= 0.92;
      } else if (a.slotIndex === 0) {
        // GOALKEEPER AI: Angle narrowing + Predictive Shot Diving + Safe Build-up Distribution
        const dir = this.getAttackDirection(a.team);
        const ownGoalX = -dir * (PITCH_LENGTH / 2);
        const gkRating = 0.86 + (a.card.defending / 100) * 0.34;
        const ballDistToGoal = Math.hypot(this.ballPos.x - ownGoalX, this.ballPos.z);

        if (this.ownerActor === a) {
          a.facing = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
          if (a.gkHoldTimer <= 0) {
            this.aiPass(a);
          }
        } else {
          const ballMovingTowardGoal = dir === 1 ? this.ballVel.x < -8.5 : this.ballVel.x > 8.5;
          let shotPredicted = false;

          if (!this.ownerActor && ballMovingTowardGoal && this.pickupCooldown <= 0) {
            const timeToGoal = (ownGoalX - this.ballPos.x) / this.ballVel.x;
            if (timeToGoal > 0.04 && timeToGoal < 0.85) {
              const predZ = this.ballPos.z + this.ballVel.z * timeToGoal;
              const predY = Math.max(0.22, this.ballPos.y + this.ballVel.y * timeToGoal - 0.5 * 13.5 * timeToGoal * timeToGoal);

              if (Math.abs(predZ) < GOAL_WIDTH * 0.68 && predY < GOAL_HEIGHT + 0.65) {
                shotPredicted = true;
                const dzDive = predZ - a.z;
                if (a.diveTimer <= 0 && Math.abs(dzDive) > 0.72) {
                  a.diveTimer = 0.58;
                  a.diveDir = dir * (dzDive >= 0 ? 1 : -1);
                }
                const diveSpeed = (6.6 + gkRating * 1.8) * (a.diveTimer > 0 ? 1.15 : 1.0);
                targetVx = THREE.MathUtils.clamp((ownGoalX + dir * 1.4 - a.x) * 3.5, -3.5, 3.5);
                targetVz = THREE.MathUtils.clamp(dzDive * 5.2, -diveSpeed, diveSpeed);
              }
            }
          }

          if (!shotPredicted && a.diveTimer <= 0) {
            const advance = THREE.MathUtils.clamp(7.5 - ballDistToGoal * 0.12, 1.35, 5.2);
            const targetGkX = ownGoalX + dir * advance;
            const zScale = THREE.MathUtils.clamp(0.45 - ballDistToGoal * 0.002, 0.25, 0.45);
            const targetGkZ = THREE.MathUtils.clamp(this.ballPos.z * zScale, -GOAL_WIDTH * 0.43, GOAL_WIDTH * 0.43);

            const dx = targetGkX - a.x;
            const dz = targetGkZ - a.z;
            const d = Math.hypot(dx, dz);
            if (d > 0.22) {
              const gkMoveMax = maxSpeed * 0.88 * gkRating;
              targetVx = (dx / d) * Math.min(gkMoveMax, d * 4.2);
              targetVz = (dz / d) * Math.min(gkMoveMax, d * 4.2);
            }
          }
        }
      } else if (a.id === controlled.id && !this.autoPlay) {
        // User Input Movement
        const ix = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0) + this.virtualMove.x;
        const iz = (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0) - (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) + this.virtualMove.y;
        const len = Math.hypot(ix, iz);
        const sprinting = this.keys['ShiftLeft'] || this.keys['KeyL'];
        const spd = maxSpeed * (sprinting ? 1.18 : 1.0);
        if (len > 0.05) {
          targetVx = (ix / len) * spd;
          targetVz = (iz / len) * spd;
        }
      } else {
        // COHESIVE TACTICAL AI (CPU & Teammates)
        const dir = this.getAttackDirection(a.team);
        const ballOwnerTeam = this.ownerActor?.team;

        if (this.ownerActor === a) {
          // AI BALL CARRIER: Build-up circulation, Wall Layoffs, Counter vs Possession & Shooting
          const goalX = dir * (PITCH_LENGTH / 2);
          const distGoal = Math.hypot(goalX - a.x, -a.z);

          let nearestDefDist = Infinity;
          let nearestDefZ = 0;
          let oppAhead = false;
          let laneBlocked = false;
          for (const opp of this.actors) {
            if (opp.team === a.team || opp.sentOff) continue;
            const od = Math.hypot(opp.x - a.x, opp.z - a.z);
            if (od < nearestDefDist) {
              nearestDefDist = od;
              nearestDefZ = opp.z;
            }
            if (opp.slotIndex > 0 && od < 6.2 && (opp.x - a.x) * dir > -0.5) {
              oppAhead = true;
            }
            if (opp.slotIndex > 0 && pointToSegmentDist(opp.x, opp.z, a.x, a.z, goalX, 0) < 2.2 && (opp.x - a.x) * dir > 0) {
              laneBlocked = true;
            }
          }

          if (a.decisionTimer <= 0) {
            a.decisionTimer = 0.24 + Math.random() * 0.2;

            const isCounter = this.transitionTimer > 0 && this.transitionTeam === a.team;
            const carryLimit = a.slotDepthNorm > 0.2 ? 0.85 : a.slotDepthNorm > -0.35 ? 1.25 : 1.55;
            const goodAngle = Math.abs(a.z) < 15.5 || distGoal < 13.5;

            if (distGoal < 20.5 && goodAngle && (!laneBlocked || distGoal < 12.5)) {
              // 1. Viable Shot Check
              this.aiShoot(a, goalX);
            } else if (isCounter) {
              // 2. Counter-Attack: quick vertical through-ball into space!
              const counterPick = this.findBestPassTarget(a, 'counter');
              if (counterPick && counterPick.score > 0.42) {
                this.aiPassTo(a, counterPick.mate, true, 0.72);
              } else {
                const possPick = this.findBestPassTarget(a, 'possession');
                if (possPick && (a.carryTime > carryLimit * 0.85 || nearestDefDist < 5.0 || possPick.score > 0.58)) {
                  const pDist = Math.hypot(possPick.mate.x - a.x, possPick.mate.z - a.z);
                  this.aiPassTo(a, possPick.mate, false, THREE.MathUtils.clamp(0.38 + pDist / 48, 0.42, 0.86));
                }
              }
            } else if (oppAhead || nearestDefDist < 4.5) {
              // 3. Wall Layoff: drop the ball off to facing support instead of forcing into traffic
              const layoffPick = this.findBestPassTarget(a, 'layoff');
              if (layoffPick && layoffPick.score > 0.36) {
                this.aiPassTo(a, layoffPick.mate, false, 0.44);
              } else {
                const possPick = this.findBestPassTarget(a, 'possession');
                if (possPick) {
                  const pDist = Math.hypot(possPick.mate.x - a.x, possPick.mate.z - a.z);
                  this.aiPassTo(a, possPick.mate, false, THREE.MathUtils.clamp(0.4 + pDist / 48, 0.44, 0.86));
                }
              }
            } else {
              // 4. Possession Circulation & Build-up / Wing Switch (never over-dribble!)
              const possPick = this.findBestPassTarget(a, 'possession');
              if (possPick && (a.carryTime > carryLimit || nearestDefDist < 5.4 || possPick.score > 0.56)) {
                const pDist = Math.hypot(possPick.mate.x - a.x, possPick.mate.z - a.z);
                const forwardSwitch = (possPick.mate.x - a.x) * dir > 8 && possPick.score > 0.86;
                this.aiPassTo(
                  a,
                  possPick.mate,
                  forwardSwitch,
                  THREE.MathUtils.clamp(0.38 + pDist / 48, 0.42, 0.88)
                );
              }
            }
          }

          // If still owning ball after decision, dribble into clear space away from nearest defender
          if (this.ownerActor === a) {
            const dxGoal = goalX - a.x;
            const dzGoal = THREE.MathUtils.clamp(-a.z * 0.45, -14, 14);
            let avoidZ = 0;
            if (nearestDefDist < 6.5) {
              avoidZ = (a.z >= nearestDefZ ? 1 : -1) * 6.0;
            }
            const steerX = dxGoal;
            const steerZ = dzGoal + avoidZ + Math.sin(elapsed * 1.1 + a.slotIndex) * 1.8;
            const sd = Math.hypot(steerX, steerZ) || 1;
            targetVx = (steerX / sd) * maxSpeed * 0.88;
            targetVz = (steerZ / sd) * maxSpeed * 0.88;
          }
        } else {
          // OFF-BALL MOVEMENT (Teammates & CPU)
          const defInfo = a.team === 'home' ? homeDef : awayDef;
          const attackLayoffId = a.team === 'home' ? homeLayoffId : awayLayoffId;
          const distBall = Math.hypot(this.ballPos.x - a.x, this.ballPos.z - a.z);
          const ballRatio = THREE.MathUtils.clamp((this.ballPos.x * dir) / (PITCH_LENGTH * 0.5), -1, 1);

          // Compact team-shape base anchor relative to formation slot & horizontal/vertical slide
          const baseDepth = -dir * a.slotDepthNorm * 22;
          const pressShift = ballOwnerTeam && ballOwnerTeam !== a.team && defInfo.isHighPress ? dir * 7.5 : 0;
          const blockCenter = ballRatio * 18 + (ballOwnerTeam === a.team ? dir * 4.5 : -dir * 4.5) + pressShift;
          let anchorX = blockCenter + baseDepth;
          // Slide laterally with the ball when defending vs stay balanced in attack
          const lateralCompress = ballOwnerTeam === a.team ? 1.0 : 0.72;
          const lateralSlide = ballOwnerTeam === a.team ? this.ballPos.z * 0.24 : this.ballPos.z * 0.56;
          let anchorZ = dir * a.slotLatNorm * (PITCH_WIDTH * 0.4) * lateralCompress + lateralSlide;

          if (ballOwnerTeam === a.team && this.ownerActor) {
            // ATTACKING OFF-BALL PLAY: Build-up width, Layoff triangle, Angle Creation, Onside runs
            const carrier = this.ownerActor;
            const offsideLim = a.team === 'home' ? homeOffsideLim : awayOffsideLim;
            const deepBuildUp = carrier.x * dir < -10;
            const isStriker = a.slotIndex === 9 || a.slotDepthNorm < -0.52;
            const isWinger = a.slotIndex >= 7 && Math.abs(a.slotLatNorm) > 0.4;
            const isFullback = a.slotDepthNorm > 0.15 && Math.abs(a.slotLatNorm) >= 0.45;
            const isCenterBack = a.slotDepthNorm > 0.3 && Math.abs(a.slotLatNorm) < 0.45;

            if (a.id === attackLayoffId) {
              // Dedicated Layoff Support (~6.8m behind & diagonal from ball carrier, facing goal)
              anchorX = THREE.MathUtils.clamp(carrier.x - dir * 6.8, -PITCH_LENGTH * 0.4, PITCH_LENGTH * 0.38);
              anchorZ = THREE.MathUtils.clamp(carrier.z + (carrier.z > 0 ? -6.4 : 6.4), -PITCH_WIDTH * 0.42, PITCH_WIDTH * 0.42);
            } else if (isStriker) {
              // Lead the line 10-16m ahead of ball, strictly onside
              const targetCoord = Math.min(this.ballPos.x * dir + 13.5, offsideLim - 1.8, PITCH_LENGTH * 0.44);
              anchorX = dir * Math.max(targetCoord, this.ballPos.x * dir + 5.0);
              anchorZ = THREE.MathUtils.clamp(a.slotLatNorm * dir * 12 - carrier.z * 0.25, -14, 14);
            } else if (isWinger) {
              // Stretch opponent backline wide along touchlines
              const wingProgress = Math.min(this.ballPos.x * dir + 11.5, offsideLim - 1.8, PITCH_LENGTH * 0.42);
              anchorX = dir * wingProgress;
              anchorZ = Math.sign(a.slotLatNorm * dir || 1) * 21.5;
            } else if (deepBuildUp && isCenterBack) {
              // CBs split wide during build-up to invite press & open passing channels
              anchorX = dir * Math.max(-PITCH_LENGTH * 0.4, carrier.x * dir - 5.5);
              anchorZ = Math.sign(a.slotLatNorm * dir || (a.slotIndex % 2 === 0 ? 1 : -1)) * 11.2;
            } else if (isFullback) {
              // Fullbacks push high and wide as safe release outlets
              anchorX = THREE.MathUtils.clamp(carrier.x + dir * (deepBuildUp ? 7.5 : 3.5), -PITCH_LENGTH * 0.35, PITCH_LENGTH * 0.32);
              anchorZ = Math.sign(a.slotLatNorm * dir || 1) * 21.2;
            } else if (a.slotDepthNorm >= -0.4 && a.slotDepthNorm <= 0.3) {
              // Midfield triangle support
              const sideBias = a.slotLatNorm >= 0 ? 1 : -1;
              anchorX = THREE.MathUtils.clamp(carrier.x + dir * (a.slotIndex % 2 === 0 ? 6.5 : -5.5), -PITCH_LENGTH * 0.38, PITCH_LENGTH * 0.38);
              anchorZ = THREE.MathUtils.clamp(carrier.z + sideBias * dir * 11.5, -PITCH_WIDTH * 0.42, PITCH_WIDTH * 0.42);
            } else {
              anchorX = Math.min(anchorX * dir, this.ballPos.x * dir - 7.5) * dir;
            }

            // Angle Creation (角度づくり): step out of any opponent's shadow blocking the pass lane!
            for (const opp of this.actors) {
              if (opp.team === a.team || opp.sentOff || opp.slotIndex === 0) continue;
              if (pointToSegmentDist(opp.x, opp.z, carrier.x, carrier.z, anchorX, anchorZ) < 2.3) {
                anchorZ += opp.z <= anchorZ ? 4.6 : -4.6;
                break;
              }
            }
          } else if (!this.ownerActor && defInfo.primary === a.id && distBall < 18) {
            // Chase loose ball cleanly (1 player per team!)
            anchorX = this.ballPos.x + this.ballVel.x * 0.25;
            anchorZ = this.ballPos.z + this.ballVel.z * 0.25;
          } else if (ballOwnerTeam && ballOwnerTeam !== a.team && defInfo.primary === a.id) {
            // Primary presser closes down goal-side of the ball carrier
            const carrier = this.ownerActor!;
            anchorX = carrier.x - dir * 0.9;
            anchorZ = carrier.z * 0.96;

            if (a.team === 'away' && a.tackleCooldown <= 0 && distBall < 1.45 && Math.random() < 0.08 * diffMult) {
              a.tackleCooldown = 1.65;
              if (Math.random() < 0.14) {
                this.triggerFoulAndCard(a, carrier);
              } else {
                this.ownerActor = a;
                a.decisionTimer = 0.28;
                soundEngine.playKick(0.4);
              }
            }
          } else if (ballOwnerTeam && ballOwnerTeam !== a.team && defInfo.cover === a.id) {
            // Cover defender holds shadow 6.5m behind ball to cut through-balls
            anchorX = this.ballPos.x - dir * 6.5;
            anchorZ = this.ballPos.z * 0.72;
          } else if (ballOwnerTeam && ballOwnerTeam !== a.team && defInfo.keyManMarkerId === a.id && defInfo.keyMan) {
            // Key-Man Care: track the opponent's top striker/playmaker goal-side
            anchorX = defInfo.keyMan.x - dir * 2.2;
            anchorZ = defInfo.keyMan.z * 0.94;
          } else {
            // High Press vs Retreat compact block maintenance
            const ballCoord = this.ballPos.x * dir;
            if (!defInfo.isHighPress) {
              // Retreat mode: drop compact defensive & midfield banks strictly behind the ball
              const maxLine = ballCoord - (a.slotDepthNorm > 0.15 ? 7.5 : 3.5);
              anchorX = dir * Math.min(anchorX * dir, maxLine);
            } else if (a.slotDepthNorm > 0.22) {
              // High Press mode: backline pushes up cleanly to squeeze midfield space without breaking
              anchorX = dir * Math.min(anchorX * dir, ballCoord - 4.0);
            }
          }

          anchorX = THREE.MathUtils.clamp(anchorX, -PITCH_LENGTH * 0.46, PITCH_LENGTH * 0.46);
          anchorZ = THREE.MathUtils.clamp(anchorZ, -PITCH_WIDTH * 0.46, PITCH_WIDTH * 0.46);

          const dx = anchorX - a.x;
          const dz = anchorZ - a.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.65) {
            const paceFactor = defInfo.primary === a.id ? 0.96 : 0.86;
            targetVx = (dx / d) * Math.min(maxSpeed * paceFactor, d * 2.4);
            targetVz = (dz / d) * Math.min(maxSpeed * paceFactor, d * 2.4);
          }
        }

        // Teammate anti-clustering separation force so players maintain realistic spacing!
        for (const other of this.actors) {
          if (other.id === a.id || other.sentOff || other.slotIndex === 0) continue;
          const minSep = other.team === a.team ? 3.2 : 1.5;
          const sdx = a.x - other.x;
          const sdz = a.z - other.z;
          const sd = Math.hypot(sdx, sdz);
          if (sd > 0.01 && sd < minSep) {
            const push = ((minSep - sd) / minSep) * 2.6;
            targetVx += (sdx / sd) * push;
            targetVz += (sdz / sd) * push;
          }
        }
      }

      if (a.tackleTimer <= 0) {
        a.vx = THREE.MathUtils.damp(a.vx, targetVx, 12.5, dt);
        a.vz = THREE.MathUtils.damp(a.vz, targetVz, 12.5, dt);
      }

      a.x = THREE.MathUtils.clamp(a.x + a.vx * dt, -PITCH_LENGTH / 2 - 1.5, PITCH_LENGTH / 2 + 1.5);
      a.z = THREE.MathUtils.clamp(a.z + a.vz * dt, -PITCH_WIDTH / 2 - 1.5, PITCH_WIDTH / 2 + 1.5);

      const speed = Math.hypot(a.vx, a.vz);
      if (a.slotIndex === 0) {
        const targetFacing = Math.atan2(this.ballPos.x - a.x, this.ballPos.z - a.z);
        let diff = targetFacing - a.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.facing += diff * Math.min(1, dt * 10);
      } else if (speed > 0.3) {
        const targetFacing = Math.atan2(a.vx, a.vz);
        let diff = targetFacing - a.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        a.facing += diff * Math.min(1, dt * 11);
      }

      // Ball pickup & GK Shot Save Resolution
      const dxBall = this.ballPos.x - a.x;
      const dzBall = this.ballPos.z - a.z;
      const distToBall = Math.hypot(dxBall, dzBall);
      const gkCatchRadius = a.slotIndex === 0 ? (a.diveTimer > 0 ? 1.85 : 1.35) : 1.08;
      const gkHeightLimit = a.slotIndex === 0 ? 2.35 : 1.65;
      const passerLocked = this.lastPasserId === a.id && this.pickupCooldown > 0;

      if (this.pickupCooldown <= 0 && !passerLocked && !this.ownerActor && distToBall < gkCatchRadius && this.ballPos.y < gkHeightLimit) {
        const ballSpeed = this.ballVel.length();
        if (a.slotIndex === 0 && ballSpeed > 9.5) {
          const dir = this.getAttackDirection(a.team);
          if (a.diveTimer <= 0) {
            a.diveTimer = 0.5;
            a.diveDir = dir * (dzBall >= 0 ? 1 : -1);
          }
          soundEngine.playCrowdRoar(1.4, 'cheer');
          if (ballSpeed > 15.5 || distToBall > 1.05) {
            this.pickupCooldown = 0.28;
            this.ballVel.set(dir * (6.2 + Math.random() * 2.5), 3.0, Math.sign(a.z || 1) * (5.2 + Math.random() * 2.5));
            this.lastTouchTeam = a.team;
            this.lastTouchActor = a;
            this.showBanner('ファインセーブ！', `${a.card.name} がゴールを守った！`, 'info', 1.4);
          } else {
            this.ownerActor = a;
            a.gkHoldTimer = 0.9;
            this.lastTouchTeam = a.team;
            this.lastTouchActor = a;
            this.showBanner('キャッチ！', `${a.card.name} がボールを確保`, 'info', 1.2);
          }
        } else {
          this.ownerActor = a;
          a.decisionTimer = 0.24;
          this.lastTouchTeam = a.team;
          this.lastTouchActor = a;
          if (a.team === 'home' && a.slotIndex > 0) {
            this.controlledIdx = a.slotIndex;
          }
        }
      }

      // Carry ball smoothly at feet
      if (this.ownerActor === a) {
        const fx = Math.sin(a.facing);
        const fz = Math.cos(a.facing);
        if (a.slotIndex === 0) {
          this.ballPos.set(a.x + fx * 0.45, 0.95, a.z + fz * 0.45);
        } else {
          const carryOffset = 0.52 + Math.min(0.14, speed * 0.018);
          this.ballPos.set(a.x + fx * carryOffset, 0.22, a.z + fz * carryOffset);
        }
        this.ballVel.set(a.vx, 0, a.vz);
      }

      // Animate rig synced accurately to ground speed
      a.rig.root.position.set(a.x, 0, a.z);
      a.rig.root.rotation.y = a.facing;

      if (a.diveTimer > 0) {
        animatePlayerRig(a.rig, 'gk_dive', 0.5, 1, 'fist_pump', a.diveDir);
      } else if (a.tackleTimer > 0) {
        animatePlayerRig(a.rig, 'tackle', 0.5, 1);
      } else if (a.kickTimer > 0) {
        animatePlayerRig(a.rig, 'kick', 1 - a.kickTimer / 0.38, 1);
      } else if (speed > 0.35) {
        a.phase += dt * (2.6 + speed * 1.15);
        animatePlayerRig(a.rig, 'run', a.phase, Math.min(1, speed / maxSpeed));
      } else {
        animatePlayerRig(a.rig, 'idle', elapsed + a.slotIndex, 0);
      }
    }
  }

  private findBestPassTarget(
    actor: SimActor,
    mode: 'possession' | 'layoff' | 'counter' = 'possession'
  ): { mate: SimActor; score: number } | null {
    const dir = this.getAttackDirection(actor.team);
    const offsideLim = this.getOffsideLineCoord(actor.team);
    let bestMate: SimActor | null = null;
    let bestScore = -Infinity;

    // Nearest opponent to the current ball carrier (determines whether GK recycle is smart)
    let minActorOpp = Infinity;
    for (const opp of this.actors) {
      if (opp.team === actor.team || opp.sentOff) continue;
      const od = Math.hypot(opp.x - actor.x, opp.z - actor.z);
      if (od < minActorOpp) minActorOpp = od;
    }

    const allowGkRecycle = mode === 'possession' && actor.slotIndex !== 0 && actor.x * dir < -4 && minActorOpp < 6.5;

    for (const mate of this.actors) {
      if (mate.team !== actor.team || mate.id === actor.id || mate.sentOff) continue;
      if (mate.slotIndex === 0 && !allowGkRecycle) continue;

      const dist = Math.hypot(mate.x - actor.x, mate.z - actor.z);
      if (dist < 4.2 || dist > 40) continue;

      const gainMeters = (mate.x - actor.x) * dir;
      if (mode === 'layoff' && (gainMeters > 4.5 || dist > 18)) continue;
      if (mode === 'counter' && gainMeters < 5.0) continue;

      // Never pass into offside!
      const recCoord = dir === 1 ? mate.x : -mate.x;
      if (recCoord > offsideLim - 1.2 && recCoord > this.ballPos.x * dir && recCoord > 0.5) continue;

      // Check pass lane safety & openness around receiver
      let minLaneOpp = Infinity;
      let minRecOpp = Infinity;
      for (const opp of this.actors) {
        if (opp.team === actor.team || opp.sentOff) continue;
        const laneD = pointToSegmentDist(opp.x, opp.z, actor.x, actor.z, mate.x, mate.z);
        if (laneD < minLaneOpp) minLaneOpp = laneD;
        const recD = Math.hypot(opp.x - mate.x, opp.z - mate.z);
        if (recD < minRecOpp) minRecOpp = recD;
      }

      if (minLaneOpp < 1.55) continue; // Heavily intercepted lane!

      const openness = Math.min(1, minRecOpp / 7.5);
      const laneClear = Math.min(1, minLaneOpp / 5.0);
      const switchBonus = Math.abs(mate.z - actor.z) > 12 && openness > 0.65 ? 0.22 : 0;

      let score = 0;
      if (mode === 'layoff') {
        const backwardSupportFit = gainMeters <= 0 ? 0.28 : 0.1;
        score = openness * 0.45 + laneClear * 0.35 + backwardSupportFit;
      } else if (mode === 'counter') {
        const depthBonus = THREE.MathUtils.clamp(gainMeters / 28, 0, 1);
        score = depthBonus * 0.55 + openness * 0.3 + laneClear * 0.22;
      } else {
        const forwardGain = gainMeters / 28; // -1..+1
        const safeGkBonus = mate.slotIndex === 0 ? 0.24 : 0;
        score = forwardGain * 0.38 + openness * 0.38 + laneClear * 0.25 + switchBonus + safeGkBonus;
      }

      if (score > bestScore) {
        bestScore = score;
        bestMate = mate;
      }
    }

    return bestMate ? { mate: bestMate, score: bestScore } : null;
  }

  private aiPass(actor: SimActor) {
    const best = this.findBestPassTarget(actor, 'possession');
    if (best) {
      const dist = Math.hypot(best.mate.x - actor.x, best.mate.z - actor.z);
      this.aiPassTo(actor, best.mate, false, THREE.MathUtils.clamp(0.4 + dist / 48, 0.42, 0.85));
      return;
    }
    const mates = this.actors.filter((m) => m.team === actor.team && m.id !== actor.id && !m.sentOff && m.slotIndex > 0);
    const pick = mates[Math.floor(Math.random() * mates.length)];
    if (pick) this.aiPassTo(actor, pick, false, 0.55);
  }

  private aiPassTo(actor: SimActor, pick: SimActor, isThrough: boolean, passPower = 0.52) {
    const dir = this.getAttackDirection(actor.team);
    const rawDist = Math.hypot(pick.x - actor.x, pick.z - actor.z) || 1;
    const estSpeed = THREE.MathUtils.clamp(rawDist * 0.58 + 7.2 + passPower * 9.5 + (isThrough ? 2.2 : 0), 13.0, 32.0);
    const leadTime = Math.min(0.75, rawDist / estSpeed);

    const tx = pick.x + pick.vx * leadTime + (isThrough ? dir * 3.8 : 0);
    const tz = pick.z + pick.vz * leadTime;
    const dx = tx - this.ballPos.x;
    const dz = tz - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const spd = THREE.MathUtils.clamp(dist * 0.58 + 7.2 + passPower * 9.5 + (isThrough ? 2.2 : 0), 13.0, 32.0);
    const loftY = actor.slotIndex === 0 ? 1.85 : isThrough ? 1.65 : dist > 20 ? 1.1 + passPower * 1.8 : 0.48;

    this.ownerActor = null;
    this.lastPasserId = actor.id;
    this.pickupCooldown = 0.2;
    this.ballVel.set((dx / dist) * spd, loftY, (dz / dist) * spd);
    actor.kickTimer = 0.36;
    actor.carryTime = 0;
    actor.facing = Math.atan2(dx, dz);
    this.lastTouchTeam = actor.team;
    this.lastTouchActor = actor;
    soundEngine.playKick(0.42 + passPower * 0.35);
  }

  private aiShoot(actor: SimActor, goalX: number) {
    const oppGk = this.actors.find((g) => g.team !== actor.team && g.slotIndex === 0);
    // Aim toward the open corner away from the goalkeeper!
    const aimCornerZ = oppGk ? (oppGk.z > 0 ? -GOAL_WIDTH * 0.34 : GOAL_WIDTH * 0.34) : (Math.random() - 0.5) * GOAL_WIDTH * 0.75;
    const targetZ = aimCornerZ + (Math.random() - 0.5) * 0.75;
    const dx = goalX - this.ballPos.x;
    const dz = targetZ - this.ballPos.z;
    const dist = Math.hypot(dx, dz) || 1;
    const spd = 18.5 + (actor.card.shooting / 100) * 6.5;

    this.ownerActor = null;
    this.lastPasserId = actor.id;
    this.pickupCooldown = 0.34;
    this.ballVel.set((dx / dist) * spd, 2.5 + Math.random() * 2.2, (dz / dist) * spd);
    actor.kickTimer = 0.38;
    actor.facing = Math.atan2(dx, dz);
    this.lastTouchTeam = actor.team;
    this.lastTouchActor = actor;
    if (actor.team === 'home') {
      this.stats.homeShots += 1;
      this.stats.homeShotsOnTarget += 1;
    } else {
      this.stats.awayShots += 1;
      this.stats.awayShotsOnTarget += 1;
    }
    soundEngine.playKick(0.9);
    soundEngine.playShotExcitement();
  }

  private updateBallPhysics(dt: number) {
    if (!this.ownerActor) {
      this.ballPos.addScaledVector(this.ballVel, dt);

      if (this.ballPos.y > 0.22 || this.ballVel.y > 0) {
        this.ballVel.y -= 13.5 * dt;
      }

      if (this.ballPos.y <= 0.22) {
        this.ballPos.y = 0.22;
        if (Math.abs(this.ballVel.y) > 1.2) {
          this.ballVel.y = -this.ballVel.y * 0.52;
        } else {
          this.ballVel.y = 0;
        }
        this.ballVel.x *= Math.pow(0.58, dt);
        this.ballVel.z *= Math.pow(0.58, dt);
      } else {
        this.ballVel.x *= Math.pow(0.86, dt);
        this.ballVel.z *= Math.pow(0.86, dt);
      }

      this.ballMesh.rotation.z -= this.ballVel.x * dt * 2.4;
      this.ballMesh.rotation.x += this.ballVel.z * dt * 2.4;

      const halfL = PITCH_LENGTH / 2;
      const halfW = PITCH_WIDTH / 2;
      const inGoalMouthZ = Math.abs(this.ballPos.z) < GOAL_WIDTH / 2 - 0.15;

      if (Math.abs(Math.abs(this.ballPos.x) - halfL) < 0.45 && Math.abs(Math.abs(this.ballPos.z) - GOAL_WIDTH / 2) < 0.35 && this.ballPos.y <= GOAL_HEIGHT + 0.2) {
        this.ballVel.x = -this.ballVel.x * 0.7;
        soundEngine.playPostClang();
      }

      if (this.ballPos.x > halfL) {
        if (inGoalMouthZ && this.ballPos.y <= GOAL_HEIGHT) {
          const homeAttacksRight = this.getAttackDirection('home') === 1;
          this.triggerGoal(homeAttacksRight ? 'home' : 'away');
          return;
        } else {
          this.handleEndlineOut(1);
        }
      } else if (this.ballPos.x < -halfL) {
        if (inGoalMouthZ && this.ballPos.y <= GOAL_HEIGHT) {
          const homeAttacksLeft = this.getAttackDirection('home') === -1;
          this.triggerGoal(homeAttacksLeft ? 'home' : 'away');
          return;
        } else {
          this.handleEndlineOut(-1);
        }
      }

      if (Math.abs(this.ballPos.z) > halfW) {
        this.ballPos.z = Math.sign(this.ballPos.z) * (halfW - 1.2);
        this.ballPos.y = 0.22;
        const receiverTeam = this.lastTouchTeam === 'home' ? 'away' : 'home';
        const thrower = this.actors.find((a) => a.team === receiverTeam && !a.sentOff && a.slotIndex > 0);
        if (thrower) {
          thrower.x = this.ballPos.x;
          thrower.z = Math.sign(this.ballPos.z) * (halfW - 0.6);
          this.ownerActor = thrower;
          thrower.decisionTimer = 0.35;
          this.showBanner('スローイン', `${receiverTeam === 'home' ? this.config.homeNation.nameJa : this.config.awayNation.nameJa} ボール`, 'info', 1.6);
        } else {
          this.ballVel.set(0, 0, -Math.sign(this.ballPos.z) * 8);
        }
      }
    }

    this.ballMesh.position.copy(this.ballPos);
    this.ballShadow.position.set(this.ballPos.x, 0.015, this.ballPos.z);
    const scaleS = Math.max(0.4, 1 - (this.ballPos.y - 0.22) * 0.12);
    this.ballShadow.scale.setScalar(scaleS);
  }

  private handleEndlineOut(side: 1 | -1) {
    const halfL = PITCH_LENGTH / 2;
    const shotSpeed = this.ballVel.length();
    const closeToGoal = Math.abs(this.ballPos.z) < GOAL_WIDTH * 1.45;
    const defendingTeam: 'home' | 'away' =
      (side === 1 && this.getAttackDirection('home') === 1) || (side === -1 && this.getAttackDirection('home') === -1)
        ? 'away'
        : 'home';

    if (this.lastTouchTeam === defendingTeam) {
      const attackingTeam = defendingTeam === 'home' ? 'away' : 'home';
      if (attackingTeam === 'home') this.stats.homeCorners += 1;
      else this.stats.awayCorners += 1;
      const cz = this.ballPos.z >= 0 ? PITCH_WIDTH / 2 - 1.5 : -(PITCH_WIDTH / 2 - 1.5);
      this.ballPos.set(side * (halfL - 1.5), 0.25, cz);
      this.ballVel.set(-side * 7.2, 5.2, -Math.sign(cz) * 11.5);
      this.pickupCooldown = 0.45;
      this.showBanner('コーナーキック', `${attackingTeam === 'home' ? this.config.homeNation.nameJa : this.config.awayNation.nameJa}`, 'info', 1.8);
      soundEngine.playWhistle('short');
      soundEngine.playCrowdRoar(1.4, 'cheer');
    } else {
      if (closeToGoal && shotSpeed > 10.5) {
        soundEngine.playNearMiss();
      }
      const gk = this.actors.find((a) => a.team === defendingTeam && a.slotIndex === 0);
      this.ballPos.set(side * (halfL - 5.5), 0.25, 0);
      this.ballVel.set(-side * 16.5, 4.8, (Math.random() - 0.5) * 6);
      this.pickupCooldown = 0.4;
      if (gk) gk.kickTimer = 0.36;
      soundEngine.playKick(0.8);
    }
  }

  private updateOfficials(dt: number, elapsed: number) {
    const targetRx = THREE.MathUtils.clamp(this.ballPos.x * 0.82 - 4, -PITCH_LENGTH * 0.42, PITCH_LENGTH * 0.42);
    const targetRz = THREE.MathUtils.clamp(this.ballPos.z * 0.72 - 8, -PITCH_WIDTH * 0.42, PITCH_WIDTH * 0.42);
    const dx = targetRx - this.refPos.x;
    const dz = targetRz - this.refPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.8) {
      const spd = Math.min(5.2, dist * 1.1);
      this.refPos.x += (dx / dist) * spd * dt;
      this.refPos.z += (dz / dist) * spd * dt;
      this.refFacing = Math.atan2(dx, dz);
      animatePlayerRig(this.refereeRig, 'run', elapsed * 6.5, spd / 5.2);
    } else {
      this.refFacing = Math.atan2(this.ballPos.x - this.refPos.x, this.ballPos.z - this.refPos.z);
      animatePlayerRig(this.refereeRig, 'idle', elapsed, 0);
    }
    this.refereeRig.root.position.copy(this.refPos);
    this.refereeRig.root.rotation.y = this.refFacing;

    if (this.linesmanFlagTimer > 0) this.linesmanFlagTimer -= dt;
    [this.linesman1Rig, this.linesman2Rig].forEach((lm, idx) => {
      const targetX = THREE.MathUtils.clamp(this.ballPos.x, -PITCH_LENGTH * 0.45, PITCH_LENGTH * 0.45);
      const curX = lm.root.position.x;
      const diff = targetX - curX;
      lm.root.position.x = THREE.MathUtils.damp(curX, targetX, 3.2, dt);
      lm.root.rotation.y = idx === 0 ? 0 : Math.PI;
      if (this.linesmanFlagTimer > 0) {
        animatePlayerRig(lm, 'card_show', elapsed, 0);
      } else if (Math.abs(diff) > 0.6) {
        animatePlayerRig(lm, 'run', elapsed * 5.2, 0.55);
      } else {
        animatePlayerRig(lm, 'idle', elapsed, 0);
      }
    });
  }

  private updateEntranceCeremony(dt: number, elapsed: number) {
    this.phaseTimer += dt;
    const t = this.phaseTimer;
    if (this.photoFlashLight) {
      this.photoFlashLight.intensity = Math.max(0, this.photoFlashLight.intensity - dt * 60);
    }

    // Helper for smooth step movement toward a ceremony mark
    const moveActorTo = (
      a: SimActor,
      tx: number,
      tz: number,
      speed: number,
      targetFacing: number,
      arrivedState: Parameters<typeof animatePlayerRig>[1]
    ) => {
      const dx = tx - a.x;
      const dz = tz - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.18) {
        const step = Math.min(dist, speed * dt);
        a.x += (dx / dist) * step;
        a.z += (dz / dist) * step;
        a.facing = Math.atan2(dx, dz);
        a.phase += dt * Math.max(4.5, speed * 1.45);
        animatePlayerRig(a.rig, 'run', a.phase, Math.min(0.75, speed / 7));
      } else {
        a.facing = targetFacing;
        animatePlayerRig(a.rig, arrivedState, elapsed + a.slotIndex * 0.4, 0);
      }
      a.rig.root.position.set(a.x, 0, a.z);
      a.rig.root.rotation.y = a.facing;
    };

    // STAGE 1 (0 - 5.2s): Handshake procession past Referee Crew & Opposing Team
    if (t < 5.2) {
      if (this.ceremonyStageApplied < 1) {
        this.ceremonyStageApplied = 1;
        this.showBanner('1/4 握手（ハンドシェーク）', '審判団・相手選手と順番に握手を交わします', 'info', 5.0);
        soundEngine.playCrowdRoar(1.5, 'cheer');
      }

      const paradeProgress = Math.min(1, t / 4.85);
      const homeXs: number[] = [];
      this.actors.forEach((a) => {
        if (a.team === 'home') {
          const targetX = -3.6 - a.slotIndex * 1.15 + paradeProgress * 18.2;
          const clampedX = Math.min(13.8 - a.slotIndex * 0.28, targetX);
          const dx = clampedX - a.x;
          a.x = clampedX;
          a.z = -7.0;
          const inLine = a.x >= -2.95 && a.x <= 12.65;
          if (inLine) {
            homeXs.push(a.x);
            a.facing = Math.PI * 0.85;
            animatePlayerRig(a.rig, 'handshake', elapsed + a.slotIndex * 0.6, 0);
          } else {
            a.facing = Math.PI / 2;
            a.phase += dt * Math.max(4.0, Math.abs(dx / Math.max(0.016, dt)) * 1.6);
            animatePlayerRig(a.rig, 'run', a.phase, 0.45);
          }
          a.rig.root.position.set(a.x, 0, a.z);
          a.rig.root.rotation.y = a.facing;
        } else {
          a.x = 0.8 + a.slotIndex * 1.15;
          a.z = -8.4;
          a.facing = 0;
          const shakingNow = homeXs.some((hx) => Math.abs(hx - a.x) < 0.95);
          animatePlayerRig(a.rig, shakingNow ? 'handshake' : 'idle', elapsed + a.slotIndex * 0.5, 0);
          a.rig.root.position.set(a.x, 0, a.z);
          a.rig.root.rotation.y = a.facing;
        }
      });

      const refPositions: [PlayerRig, number][] = [
        [this.linesman1Rig, -2.6],
        [this.refereeRig, -1.5],
        [this.linesman2Rig, -0.4],
      ];
      refPositions.forEach(([rig, ox], idx) => {
        rig.root.position.set(ox, 0, -8.4);
        rig.root.rotation.y = 0;
        const shakingNow = homeXs.some((hx) => Math.abs(hx - ox) < 1.0);
        animatePlayerRig(rig, shakingNow ? 'handshake' : 'idle', elapsed + idx, 0);
      });
      this.refPos.set(-1.5, 0, -8.4);
      return;
    }

    // STAGE 2 (5.2 - 9.0s): Starting XI Team Group Photos (Back row standing, Front row kneeling)
    if (t < 9.0) {
      if (this.ceremonyStageApplied < 2) {
        this.ceremonyStageApplied = 2;
        this.showBanner('2/4 先発メンバー集合写真', `${this.config.homeNation.nameJa} · ${this.config.awayNation.nameJa} 記念撮影`, 'info', 3.7);
      }

      if (t >= 6.85 && this.photoFlashCount === 0) {
        this.photoFlashCount = 1;
        this.photoFlashLight.position.set(-8.5, 2.2, 1.2);
        this.photoFlashLight.intensity = 22;
        soundEngine.playCameraShutter();
      } else if (t >= 7.75 && this.photoFlashCount === 1) {
        this.photoFlashCount = 2;
        this.photoFlashLight.position.set(8.5, 2.2, 1.2);
        this.photoFlashLight.intensity = 22;
        soundEngine.playCameraShutter();
      }

      this.actors.forEach((a) => {
        const baseX = a.team === 'home' ? -8.5 : 8.5;
        const isBackRow = a.slotIndex < 5;
        const tx = isBackRow ? baseX - 2.0 + a.slotIndex * 1.0 : baseX - 2.5 + (a.slotIndex - 5) * 1.0;
        const tz = isBackRow ? -6.5 : -5.4;
        moveActorTo(a, tx, tz, 6.2, 0, isBackRow ? 'stand_photo' : 'kneel_photo');
      });

      this.refPos.set(0, 0, -9.2);
      this.refereeRig.root.position.copy(this.refPos);
      this.refereeRig.root.rotation.y = 0;
      animatePlayerRig(this.refereeRig, 'idle', elapsed, 0);
      this.linesman1Rig.root.position.set(-1.4, 0, -9.4);
      this.linesman2Rig.root.position.set(1.4, 0, -9.4);
      animatePlayerRig(this.linesman1Rig, 'idle', elapsed, 0);
      animatePlayerRig(this.linesman2Rig, 'idle', elapsed, 0);
      return;
    }

    // STAGE 3 (9.0 - 13.6s): Center-Circle Coin Toss (Decides Attack End & Kickoff Possession)
    if (t < 13.6) {
      if (this.ceremonyStageApplied < 3) {
        this.ceremonyStageApplied = 3;
        this.showBanner('3/4 コイントス', '主審と両キャプテンがセンターサークルで陣地・先攻を決定', 'info', 2.9);
      }

      const homeCap =
        this.actors.find((a) => a.team === 'home' && a.slotIndex === 9) ||
        this.actors.find((a) => a.team === 'home' && a.slotIndex > 0)!;
      const awayCap =
        this.actors.find((a) => a.team === 'away' && a.slotIndex === 9) ||
        this.actors.find((a) => a.team === 'away' && a.slotIndex > 0)!;

      const homeDir = this.getAttackDirection('home');
      this.actors.forEach((a) => {
        if (a.id === homeCap.id) {
          const capFacing = t >= 12.1 ? Math.PI / 2 : Math.atan2(1.25, -1.25);
          moveActorTo(a, -1.25, 0.45, 6.8, capFacing, t >= 12.1 ? 'handshake' : 'idle');
        } else if (a.id === awayCap.id) {
          const capFacing = t >= 12.1 ? -Math.PI / 2 : Math.atan2(-1.25, -1.25);
          moveActorTo(a, 1.25, 0.45, 6.8, capFacing, t >= 12.1 ? 'handshake' : 'idle');
        } else {
          // Non-captains jog gently toward their team huddle half
          const huddleCenterX = a.team === 'home' ? -homeDir * 14 : homeDir * 14;
          const ang = (a.slotIndex / 11) * Math.PI * 2;
          const tx = huddleCenterX + Math.cos(ang) * 2.35;
          const tz = Math.sin(ang) * 2.35;
          moveActorTo(a, tx, tz, 5.4, Math.atan2(huddleCenterX - tx, -tz), 'idle');
        }
      });

      this.refPos.set(0, 0, -0.85);
      this.refFacing = 0;
      this.refereeRig.root.position.copy(this.refPos);
      this.refereeRig.root.rotation.y = this.refFacing;
      const isTossingArm = t >= 10.25 && t <= 11.1;
      animatePlayerRig(this.refereeRig, isTossingArm ? 'coin_toss' : 'idle', elapsed, 0);

      // 3D Gold Coin arc & spin
      if (this.coinMesh) {
        this.coinMesh.visible = t >= 9.35 && t <= 13.45;
        if (t < 10.35) {
          this.coinMesh.position.set(0.26, 1.24, -0.52);
          this.coinMesh.rotation.set(0, elapsed * 2, 0);
        } else if (t < 11.85) {
          if (!this.coinFlippedCueFired) {
            this.coinFlippedCueFired = true;
            soundEngine.playCoinFlip();
          }
          const u = (t - 10.35) / 1.5;
          this.coinMesh.position.set(0.18 * (1 - u), 1.24 + Math.sin(u * Math.PI) * 2.35, -0.35 + u * 0.25);
          this.coinMesh.rotation.x += dt * 30;
          this.coinMesh.rotation.z += dt * 12;
        } else {
          if (!this.coinLandedCueFired) {
            this.coinLandedCueFired = true;
            soundEngine.playCoinFlip();
            soundEngine.playCrowdRoar(1.2, 'cheer');
            const winName = this.coinTossWinner === 'home' ? this.config.homeNation.nameJa : this.config.awayNation.nameJa;
            const kickName = this.firstHalfKickoffTeam === 'home' ? this.config.homeNation.nameJa : this.config.awayNation.nameJa;
            const endNote = this.baseHomeAttackDir === 1 ? `${this.config.homeNation.code} →方向` : `← ${this.config.homeNation.code}方向`;
            this.showBanner('コイントス結果確定', `${winName} 勝利 · 先攻: ${kickName} (${endNote})`, 'info', 2.4);
            this.events.unshift({
              id: `coin_${Date.now()}`,
              minute: 0,
              type: 'kickoff',
              team: this.coinTossWinner,
              playerName: winName,
              detailJa: `コイントス: ${winName} が勝利 (先攻: ${kickName})`,
            });
          }
          this.coinMesh.position.set(0.12, 1.24, -0.15);
          this.coinMesh.rotation.set(0, 0, 0);
        }
      }
      return;
    }

    // STAGE 4 (13.6 - 17.6s): Team Huddles in Respective Halves -> Whistle & Kickoff!
    if (this.coinMesh) this.coinMesh.visible = false;
    if (this.ceremonyStageApplied < 4) {
      this.ceremonyStageApplied = 4;
      this.showBanner('4/4 円陣・キックオフ準備', '両チーム自陣で円陣を組み、試合開始を待ちます', 'info', 2.3);
      soundEngine.playCrowdRoar(1.8, 'cheer');
    }

    const homeDir = this.getAttackDirection('home');
    if (t < 15.95) {
      this.actors.forEach((a) => {
        const cx = a.team === 'home' ? -homeDir * 14 : homeDir * 14;
        const ang = (a.slotIndex / 11) * Math.PI * 2;
        const tx = cx + Math.cos(ang) * 2.25;
        const tz = Math.sin(ang) * 2.25;
        const inwardFacing = Math.atan2(cx - tx, -tz);
        moveActorTo(a, tx, tz, 6.8, inwardFacing, 'huddle');
      });
      this.refPos.set(0, 0, -9.5);
      this.refereeRig.root.position.copy(this.refPos);
      this.refereeRig.root.rotation.y = 0;
      animatePlayerRig(this.refereeRig, 'idle', elapsed, 0);
    } else {
      if (!this.huddleWhistleFired) {
        this.huddleWhistleFired = true;
        soundEngine.playWhistle('short');
        this.showBanner('キックオフ配置へ', '主審の笛で間もなく前半キックオフ！', 'info', 1.6);
      }
      this.actors.forEach((a) => {
        const dir = this.getAttackDirection(a.team);
        let kx = -dir * a.slotDepthNorm * (PITCH_LENGTH * 0.34);
        if (dir === 1 && kx > -2.5) kx = -3.0 - (a.slotIndex % 3) * 2.0;
        if (dir === -1 && kx < 2.5) kx = 3.0 + (a.slotIndex % 3) * 2.0;
        const kz = dir * a.slotLatNorm * (PITCH_WIDTH * 0.36);
        moveActorTo(a, kx, kz, 7.6, Math.atan2(-kx, -kz), 'idle');
      });
    }

    if (t >= 17.6) {
      this.startKickoff(1);
    }
  }

  private updateCamera(dt: number) {
    if (this.phase === 'entrance') {
      const t = this.phaseTimer;
      const homeDir = this.getAttackDirection('home');
      if (t < 5.2) {
        const pan = Math.min(1, t / 4.85);
        _vec3A.set(-2.5 + pan * 12.2, 2.35, -1.9);
        _vec3B.set(-1.8 + pan * 11.8, 1.2, -7.8);
      } else if (t < 9.0) {
        if (t < 7.6) {
          _vec3A.set(-8.5, 1.9, 1.9);
          _vec3B.set(-8.5, 0.95, -5.9);
        } else {
          _vec3A.set(0, 3.2, 6.8);
          _vec3B.set(0, 0.9, -5.8);
        }
      } else if (t < 13.6) {
        _vec3A.set(0, 2.25, 4.3);
        _vec3B.set(0, 1.35, -0.1);
      } else if (t < 15.8) {
        _vec3A.set(-homeDir * 14 + homeDir * 2.2, 4.2, 7.2);
        _vec3B.set(-homeDir * 14, 1.0, 0);
      } else {
        _vec3A.set(0, 16.5, 25.5);
        _vec3B.set(0, 0.5, 0);
      }
    } else if (this.phase === 'kickoff') {
      _vec3A.set(0, 19, 29);
      _vec3B.set(0, 0.5, 0);
    } else if (this.phase === 'celebration' && this.celebratingActor) {
      const a = this.celebratingActor;
      const fx = Math.sin(a.facing);
      const fz = Math.cos(a.facing);
      if (a.celebration === 'corner_kick') {
        _vec3A.set(a.x - fx * 3.8 + 2.4, 2.2, a.z - fz * 3.8 + 2.4);
      } else {
        _vec3A.set(a.x + fx * 4.8 + 2.0, 2.1, a.z + fz * 4.8 + 2.0);
      }
      _vec3B.set(a.x, 1.15, a.z);
    } else if (this.phase === 'card_cutscene') {
      _vec3A.set(this.refPos.x + 3.2, 2.2, this.refPos.z + 3.8);
      _vec3B.set(this.refPos.x, 1.45, this.refPos.z);
    } else if (this.phase === 'penalty_shootout') {
      _vec3A.set(PITCH_LENGTH / 2 - 19.5, 3.6, 0);
      _vec3B.set(PITCH_LENGTH / 2, 1.35, 0);
    } else {
      this.pkAimRing.visible = false;
      const bx = this.ballPos.x;
      const bz = this.ballPos.z;
      if (this.cameraAngle === 'broadcast') {
        _vec3A.set(bx * 0.72, 25, 37 + bz * 0.38);
        _vec3B.set(bx * 0.85, 0.6, bz * 0.65);
      } else if (this.cameraAngle === 'action') {
        const dir = this.getAttackDirection('home');
        _vec3A.set(bx - dir * 16, 11.5, bz * 0.7 + 12);
        _vec3B.set(bx + dir * 6, 0.8, bz * 0.8);
      } else if (this.cameraAngle === 'tactical') {
        _vec3A.set(bx * 0.3, 44, 42);
        _vec3B.set(bx * 0.4, 0, 0);
      } else {
        _vec3A.set(bx * 0.85, 5.5, 29);
        _vec3B.set(bx, 1.1, bz * 0.7);
      }
    }

    this.cameraPos.lerp(_vec3A, 1 - Math.exp(-5.5 * dt));
    this.cameraLook.lerp(_vec3B, 1 - Math.exp(-6.8 * dt));
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);
  }

  private emitHud() {
    const controlled = this.getControlledActor();
    this.config.onHudUpdate({
      phase: this.phase,
      minute: this.getDisplayMinute(),
      addedTime: this.addedTime,
      half: this.half,
      stats: { ...this.stats },
      events: this.events.slice(0, 12),
      controlledPlayerName: controlled.card.name,
      controlledPlayerNumber: controlled.card.shirtNumber,
      passCharge: this.passCharge,
      shotCharge: this.shotCharge,
      passAssist: this.passAssist,
      showPassLine: this.showPassLine,
      autoSwitch: this.autoSwitch,
      feverGauge: this.feverGauge,
      feverActive: this.feverActive,
      bannerText: this.bannerText,
      bannerSubtext: this.bannerSubtext,
      bannerTone: this.bannerTone,
      pkTurn: this.pkTurn,
      pkRound: this.pkRound,
      pkHomeHistory: [...this.pkHomeHistory],
      pkAwayHistory: [...this.pkAwayHistory],
      pkMode: this.isSingleMatchPk ? 'in_match' : 'shootout',
      pkKickerName: this.pkActiveKicker?.card.name,
      pkKickerNumber: this.pkActiveKicker?.card.shirtNumber,
      pkKeeperName: this.pkActiveKeeper?.card.name,
      pkIsSuddenDeath: !this.isSingleMatchPk && this.pkRound > 5,
      autoPlay: this.autoPlay,
      attackDirection: this.getAttackDirection('home'),
      kickoffTeam: this.kickoffTeam,
    });
  }

  public dispose() {
    this.disposed = true;
    soundEngine.stopStadiumAmbience();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointerdown', this.handlePointerUnlock);

    this.actors.forEach((a) => a.rig.dispose());
    this.refereeRig.dispose();
    this.linesman1Rig.dispose();
    this.linesman2Rig.dispose();
    this.stadium.dispose();
    this.ceremonyDisposables.forEach((d) => d.dispose());
    this.pmremTex?.dispose();
    this.renderer.dispose();
  }
}
