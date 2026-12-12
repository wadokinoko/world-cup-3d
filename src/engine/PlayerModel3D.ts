import * as THREE from 'three';
import { CelebrationId, GraphicsQuality, Nation, PlayerCard } from '../types/game';
import { createJerseyTexture } from '../utils/flagTextures';

export interface PlayerRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  upperBodyPivot: THREE.Group;
  torso: THREE.Mesh;
  headPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightKneePivot: THREE.Group;
  selectionRing: THREE.Mesh;
  cardMesh?: THREE.Mesh;
  flagMesh?: THREE.Mesh;
  dispose: () => void;
}

const QUALITY_SEGMENTS: Record<GraphicsQuality, number> = {
  low: 14,
  medium: 20,
  high: 28,
  ultra: 36,
};

const geoCache = new Map<string, THREE.BufferGeometry>();

function cachedLathe(key: string, pts: THREE.Vector2[], seg: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const fullKey = `${key}_${seg}`;
  const hit = geoCache.get(fullKey);
  if (hit) return hit;
  const geo = new THREE.LatheGeometry(pts, seg);
  if (sx !== 1 || sy !== 1 || sz !== 1) geo.scale(sx, sy, sz);
  geo.computeVertexNormals();
  geoCache.set(fullKey, geo);
  return geo;
}

const contactShadowTex = (() => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.24)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();

function getAthleticTorsoGeo(seg: number) {
  return cachedLathe(
    'torso_ef',
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.15, 0.015),
      new THREE.Vector2(0.146, 0.13),
      new THREE.Vector2(0.168, 0.26),
      new THREE.Vector2(0.212, 0.4),
      new THREE.Vector2(0.228, 0.5),
      new THREE.Vector2(0.185, 0.57),
      new THREE.Vector2(0.088, 0.595),
      new THREE.Vector2(0.01, 0.605),
    ],
    seg,
    1.1,
    1.0,
    0.68
  );
}

function getPelvisGeo(seg: number) {
  return cachedLathe(
    'pelvis_ef',
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.164, 0.015),
      new THREE.Vector2(0.172, 0.085),
      new THREE.Vector2(0.158, 0.16),
      new THREE.Vector2(0.01, 0.17),
    ],
    seg,
    1.07,
    1.0,
    0.72
  );
}

function getShortsSleeveGeo(seg: number) {
  return cachedLathe(
    'shorts_sleeve_ef',
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.106, 0.01),
      new THREE.Vector2(0.104, 0.1),
      new THREE.Vector2(0.095, 0.215),
      new THREE.Vector2(0.01, 0.225),
    ],
    Math.max(12, Math.floor(seg * 0.7))
  );
}

function getSculptedThighGeo(seg: number) {
  return cachedLathe(
    'thigh_ef',
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.056, 0.015), // just above knee
      new THREE.Vector2(0.068, 0.12),  // lower quad
      new THREE.Vector2(0.082, 0.25),  // quad sweep
      new THREE.Vector2(0.085, 0.34),  // upper thigh
      new THREE.Vector2(0.01, 0.36),
    ],
    Math.max(12, Math.floor(seg * 0.65))
  );
}

function getSculptedCalfGeo(seg: number) {
  return cachedLathe(
    'calf_ef',
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.036, 0.015), // slim ankle
      new THREE.Vector2(0.044, 0.1),   // achilles
      new THREE.Vector2(0.066, 0.22),  // gastrocnemius calf peak + shin guard
      new THREE.Vector2(0.062, 0.31),  // sock top
      new THREE.Vector2(0.054, 0.35),  // below knee
      new THREE.Vector2(0.01, 0.36),
    ],
    Math.max(12, Math.floor(seg * 0.65))
  );
}

function getSculptedUpperArmGeo(seg: number) {
  return cachedLathe(
    'uarm_ef',
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.044, 0.015),
      new THREE.Vector2(0.054, 0.1),
      new THREE.Vector2(0.058, 0.19),
      new THREE.Vector2(0.01, 0.215),
    ],
    Math.max(10, Math.floor(seg * 0.6))
  );
}

function getSculptedForearmGeo(seg: number) {
  return cachedLathe(
    'farm_ef',
    [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.029, 0.015), // slim wrist
      new THREE.Vector2(0.039, 0.11),  // mid forearm
      new THREE.Vector2(0.046, 0.2),   // upper forearm near elbow
      new THREE.Vector2(0.01, 0.22),
    ],
    Math.max(10, Math.floor(seg * 0.6))
  );
}

function getSculptedHeadGeo(seg: number) {
  return cachedLathe(
    'head_ef',
    [
      new THREE.Vector2(0.005, -0.145), // chin
      new THREE.Vector2(0.065, -0.12),  // jawline
      new THREE.Vector2(0.106, -0.05),  // cheekbones
      new THREE.Vector2(0.122, 0.02),   // temples
      new THREE.Vector2(0.118, 0.095),  // forehead/crown
      new THREE.Vector2(0.075, 0.14),
      new THREE.Vector2(0.005, 0.155),
    ],
    seg,
    0.94,
    1.0,
    1.04
  );
}

export interface CreateHumanOptions {
  nation?: Nation;
  player?: PlayerCard;
  roleType: 'player' | 'gk' | 'referee' | 'linesman';
  quality: GraphicsQuality;
  anisotropy: number;
}

export function createSmoothPlayerRig(opts: CreateHumanOptions): PlayerRig {
  const seg = QUALITY_SEGMENTS[opts.quality];
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const upperBodyPivot = new THREE.Group();
  upperBodyPivot.position.set(0, 0.91, 0);
  bodyPivot.add(upperBodyPivot);

  const disposables: { dispose: () => void }[] = [];

  // Ground contact shadow
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex || undefined,
    color: 0x000000,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const shadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  root.add(shadowMesh);
  disposables.push(shadowMat, shadowGeo);

  // Active player selection ring
  const ringGeo = new THREE.RingGeometry(0.45, 0.6, Math.max(22, seg));
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const selectionRing = new THREE.Mesh(ringGeo, ringMat);
  selectionRing.rotation.x = -Math.PI / 2;
  selectionRing.position.y = 0.025;
  selectionRing.visible = false;
  root.add(selectionRing);
  disposables.push(ringGeo, ringMat);

  const isRef = opts.roleType === 'referee' || opts.roleType === 'linesman';
  const isGK = opts.roleType === 'gk';
  const skinColor = opts.player?.skinTone || '#e5b895';
  const shirtNumber = opts.player?.shirtNumber || 10;

  let jerseyMat: THREE.MeshStandardMaterial;
  let shortsColor = '#0f172a';
  let socksColor = '#0f172a';
  let sleeveColor = '#1e293b';
  let trimColor = '#f8fafc';

  if (isRef) {
    jerseyMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.62,
      metalness: 0.05,
    });
    shortsColor = '#0f172a';
    socksColor = '#0f172a';
    sleeveColor = '#eab308';
    trimColor = '#0f172a';
  } else if (opts.nation) {
    const tex = createJerseyTexture(opts.nation, shirtNumber, isGK, opts.anisotropy);
    disposables.push(tex);
    jerseyMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.64,
      metalness: 0.04,
    });
    shortsColor = isGK ? '#0f172a' : opts.nation.shortsColor;
    socksColor = isGK ? opts.nation.gkColor : opts.nation.socksColor;
    sleeveColor = isGK ? opts.nation.gkColor : opts.nation.primaryColor;
    trimColor = isGK ? '#facc15' : opts.nation.secondaryColor;
  } else {
    jerseyMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.65 });
  }

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.44, metalness: 0.02 });
  const shortsMat = new THREE.MeshStandardMaterial({ color: shortsColor, roughness: 0.66, metalness: 0.04 });
  const socksMat = new THREE.MeshStandardMaterial({ color: socksColor, roughness: 0.7, metalness: 0.02 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: sleeveColor, roughness: 0.64, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.45, metalness: 0.1 });
  const tapeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.8 });
  const cleatMat = new THREE.MeshStandardMaterial({
    color: isRef ? '#0f172a' : isGK ? '#facc15' : '#0f172a',
    roughness: 0.25,
    metalness: 0.28,
  });
  const cleatAccentMat = new THREE.MeshStandardMaterial({
    color: isRef ? '#94a3b8' : trimColor,
    roughness: 0.24,
    metalness: 0.4,
  });
  const soleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.3, metalness: 0.45 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42, metalness: 0.06 });
  disposables.push(
    jerseyMat,
    skinMat,
    shortsMat,
    socksMat,
    sleeveMat,
    trimMat,
    tapeMat,
    cleatMat,
    cleatAccentMat,
    soleMat,
    gloveMat
  );

  // 1. Torso, Collar Trim & Pelvis/Shorts Waistband
  const torso = new THREE.Mesh(getAthleticTorsoGeo(seg), jerseyMat);
  torso.position.y = 0.02;
  torso.castShadow = true;
  upperBodyPivot.add(torso);

  const collarGeo = new THREE.TorusGeometry(0.084, 0.017, 8, Math.max(14, seg));
  collarGeo.rotateX(Math.PI / 2);
  collarGeo.scale(1.06, 1.0, 0.92);
  const collar = new THREE.Mesh(collarGeo, trimMat);
  collar.position.set(0, 0.59, 0.01);
  upperBodyPivot.add(collar);

  const pelvis = new THREE.Mesh(getPelvisGeo(seg), shortsMat);
  pelvis.position.y = 0.77;
  pelvis.castShadow = true;
  bodyPivot.add(pelvis);

  const waistbandGeo = new THREE.TorusGeometry(0.158, 0.018, 8, Math.max(14, seg));
  waistbandGeo.rotateX(Math.PI / 2);
  waistbandGeo.scale(1.06, 1.0, 0.72);
  const waistband = new THREE.Mesh(waistbandGeo, trimMat);
  waistband.position.y = 0.925;
  bodyPivot.add(waistband);
  disposables.push(collarGeo, waistbandGeo);

  // 2. Clean Smooth Sculpted Head & Neck (No facial details or hair)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.61, 0);
  upperBodyPivot.add(headPivot);

  const neckGeo = new THREE.CylinderGeometry(0.054, 0.066, 0.1, Math.max(10, Math.floor(seg * 0.75)));
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.y = 0.035;
  headPivot.add(neck);

  const head = new THREE.Mesh(getSculptedHeadGeo(seg), skinMat);
  head.position.y = 0.18;
  head.castShadow = true;
  headPivot.add(head);

  disposables.push(neckGeo);

  // 3. Sculpted Articulated Arms, Sleeve Cuffs, Wrist Tape & Hand/Glove with Thumb
  const shoulderGeo = new THREE.SphereGeometry(0.068, Math.max(10, Math.floor(seg * 0.6)), 10);
  const upperArmGeo = getSculptedUpperArmGeo(seg);
  const cuffGeo = new THREE.TorusGeometry(0.046, 0.01, 6, 12);
  cuffGeo.rotateX(Math.PI / 2);
  const elbowJointGeo = new THREE.SphereGeometry(0.044, 10, 8);
  const forearmGeo = getSculptedForearmGeo(seg);
  const wristTapeGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.035, 10);
  const handPalmGeo = new THREE.CapsuleGeometry(isGK ? 0.042 : 0.03, isGK ? 0.055 : 0.045, 6, 10);
  const thumbGeo = new THREE.CapsuleGeometry(0.013, 0.025, 4, 6);
  const armbandGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.048, 14);
  disposables.push(shoulderGeo, elbowJointGeo, cuffGeo, wristTapeGeo, handPalmGeo, thumbGeo, armbandGeo);

  const isCaptain = !isRef && shirtNumber === 10;

  const buildArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group } => {
    const shoulderPivot = new THREE.Group();
    shoulderPivot.position.set(side * 0.258, 0.515, 0);

    const shoulder = new THREE.Mesh(shoulderGeo, sleeveMat);
    shoulderPivot.add(shoulder);

    const upper = new THREE.Mesh(upperArmGeo, sleeveMat);
    upper.position.set(0, -0.215, 0);
    upper.castShadow = true;
    shoulderPivot.add(upper);

    const cuff = new THREE.Mesh(cuffGeo, trimMat);
    cuff.position.set(0, -0.2, 0);
    shoulderPivot.add(cuff);

    if (isCaptain && side === -1) {
      const band = new THREE.Mesh(armbandGeo, trimMat);
      band.position.set(0, -0.125, 0);
      shoulderPivot.add(band);
    }

    const elbowPivot = new THREE.Group();
    elbowPivot.position.set(0, -0.22, 0);
    shoulderPivot.add(elbowPivot);

    const elbowJoint = new THREE.Mesh(elbowJointGeo, isGK ? sleeveMat : skinMat);
    elbowPivot.add(elbowJoint);

    const forearm = new THREE.Mesh(forearmGeo, isGK ? sleeveMat : skinMat);
    forearm.position.set(0, -0.215, 0);
    forearm.castShadow = true;
    elbowPivot.add(forearm);

    const wristTape = new THREE.Mesh(wristTapeGeo, tapeMat);
    wristTape.position.set(0, -0.205, 0);
    elbowPivot.add(wristTape);

    const hand = new THREE.Mesh(handPalmGeo, isGK ? gloveMat : skinMat);
    hand.position.set(0, -0.245, 0.008);
    hand.scale.set(0.72, 1.0, 1.15);
    elbowPivot.add(hand);

    const thumb = new THREE.Mesh(thumbGeo, isGK ? gloveMat : skinMat);
    thumb.position.set(-side * 0.022, -0.235, 0.036);
    thumb.rotation.x = 0.5;
    elbowPivot.add(thumb);

    upperBodyPivot.add(shoulderPivot);
    return { shoulder: shoulderPivot, elbow: elbowPivot };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Referee 3D Card attached to right hand
  let cardMesh: THREE.Mesh | undefined;
  if (opts.roleType === 'referee') {
    const cardGeo = new THREE.BoxGeometry(0.11, 0.16, 0.015);
    const cardMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.5,
      roughness: 0.25,
    });
    cardMesh = new THREE.Mesh(cardGeo, cardMat);
    cardMesh.position.set(0, -0.32, 0.03);
    cardMesh.visible = false;
    rightArm.elbow.add(cardMesh);
    disposables.push(cardGeo, cardMat);
  }

  // Linesman flag attached to right hand
  let flagMesh: THREE.Mesh | undefined;
  if (opts.roleType === 'linesman') {
    const poleGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.45, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(0, -0.24, 0.22);
    pole.rotation.x = Math.PI / 2;
    rightArm.elbow.add(pole);

    const clothGeo = new THREE.PlaneGeometry(0.24, 0.18);
    const clothMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.25,
      side: THREE.DoubleSide,
      roughness: 0.6,
    });
    flagMesh = new THREE.Mesh(clothGeo, clothMat);
    flagMesh.position.set(0, -0.24, 0.36);
    flagMesh.rotation.y = Math.PI / 2;
    rightArm.elbow.add(flagMesh);
    disposables.push(poleGeo, poleMat, clothGeo, clothMat);
  }

  // 4. Sculpted Legs: Tailored Shorts Sleeves, Quadricep Thighs, Defined Calves, Ankle Tape & Aero Boots!
  const shortsSleeveGeo = getShortsSleeveGeo(seg);
  const thighGeo = getSculptedThighGeo(seg);
  const kneeCapGeo = new THREE.SphereGeometry(0.056, 10, 8);
  const sockBandGeo = new THREE.TorusGeometry(0.055, 0.012, 6, 14);
  sockBandGeo.rotateX(Math.PI / 2);
  const calfGeo = getSculptedCalfGeo(seg);
  const ankleTapeGeo = new THREE.CylinderGeometry(0.04, 0.042, 0.032, 12);
  const shoeGeo = new THREE.CapsuleGeometry(0.054, 0.135, 6, Math.max(10, Math.floor(seg * 0.65)));
  shoeGeo.rotateX(Math.PI / 2);
  shoeGeo.scale(0.9, 0.68, 1.0);
  const soleGeo = new THREE.CapsuleGeometry(0.055, 0.138, 4, 10);
  soleGeo.rotateX(Math.PI / 2);
  soleGeo.scale(0.92, 0.24, 1.0);
  const shoeStripeGeo = new THREE.TorusGeometry(0.053, 0.008, 6, 12);
  shoeStripeGeo.scale(0.94, 0.72, 1.0);
  disposables.push(kneeCapGeo, sockBandGeo, ankleTapeGeo, shoeGeo, soleGeo, shoeStripeGeo);

  const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.112, 0.82, 0);

    const shortsSleeve = new THREE.Mesh(shortsSleeveGeo, shortsMat);
    shortsSleeve.position.set(0, -0.21, 0);
    shortsSleeve.castShadow = true;
    hipPivot.add(shortsSleeve);

    const thigh = new THREE.Mesh(thighGeo, skinMat);
    thigh.position.set(0, -0.37, 0);
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.38, 0);
    hipPivot.add(kneePivot);

    const kneeCap = new THREE.Mesh(kneeCapGeo, skinMat);
    kneePivot.add(kneeCap);

    const sockBand = new THREE.Mesh(sockBandGeo, trimMat);
    sockBand.position.set(0, -0.05, 0);
    kneePivot.add(sockBand);

    const calf = new THREE.Mesh(calfGeo, socksMat);
    calf.position.set(0, -0.37, 0);
    calf.castShadow = true;
    kneePivot.add(calf);

    const ankleTape = new THREE.Mesh(ankleTapeGeo, tapeMat);
    ankleTape.position.set(0, -0.365, 0);
    kneePivot.add(ankleTape);

    const cleat = new THREE.Mesh(shoeGeo, cleatMat);
    cleat.position.set(0, -0.398, 0.048);
    cleat.castShadow = true;
    kneePivot.add(cleat);

    const sole = new THREE.Mesh(soleGeo, soleMat);
    sole.position.set(0, -0.425, 0.048);
    kneePivot.add(sole);

    const cleatStripe = new THREE.Mesh(shoeStripeGeo, cleatAccentMat);
    cleatStripe.position.set(0, -0.394, 0.04);
    kneePivot.add(cleatStripe);

    bodyPivot.add(hipPivot);
    return { hip: hipPivot, knee: kneePivot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  return {
    root,
    bodyPivot,
    upperBodyPivot,
    torso,
    headPivot,
    leftArmPivot: leftArm.shoulder,
    rightArmPivot: rightArm.shoulder,
    leftElbowPivot: leftArm.elbow,
    rightElbowPivot: rightArm.elbow,
    leftLegPivot: leftLeg.hip,
    rightLegPivot: rightLeg.hip,
    leftKneePivot: leftLeg.knee,
    rightKneePivot: rightLeg.knee,
    selectionRing,
    cardMesh,
    flagMesh,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export function animatePlayerRig(
  rig: PlayerRig,
  state:
    | 'idle'
    | 'run'
    | 'kick'
    | 'tackle'
    | 'gk_dive'
    | 'card_show'
    | 'celebrate'
    | 'handshake'
    | 'stand_photo'
    | 'kneel_photo'
    | 'huddle'
    | 'coin_toss',
  phase: number,
  speedRatio: number,
  celebrationId: CelebrationId = 'fist_pump',
  diveDir = 1
) {
  // NOTE ON ARM KINEMATICS (Three.js 'XYZ' Euler order: M = Rx * Ry * Rz):
  // Local arm vector hangs along -Y. Rz(rz) applies FIRST: x' = +sin(rz).
  // Therefore, to abduct OUTWARD away from torso:
  //   Left Arm  (side = -1): rotation.z MUST be NEGATIVE (< 0)
  //   Right Arm (side = +1): rotation.z MUST be POSITIVE (> 0)
  rig.bodyPivot.position.set(0, 0, 0);
  rig.bodyPivot.rotation.set(0, 0, 0);
  rig.upperBodyPivot.rotation.set(0, 0, 0);
  rig.headPivot.rotation.set(0, 0, 0);
  rig.leftArmPivot.rotation.set(0, 0, 0);
  rig.rightArmPivot.rotation.set(0, 0, 0);
  rig.leftElbowPivot.rotation.set(0, 0, 0);
  rig.rightElbowPivot.rotation.set(0, 0, 0);
  rig.leftLegPivot.rotation.set(0, 0, 0);
  rig.rightLegPivot.rotation.set(0, 0, 0);
  rig.leftKneePivot.rotation.set(0, 0, 0);
  rig.rightKneePivot.rotation.set(0, 0, 0);

  if (state === 'idle') {
    const breath = Math.sin(phase * 2.2) * 0.015;
    rig.bodyPivot.position.y = breath;
    rig.leftArmPivot.rotation.z = -0.11 - breath * 0.35;
    rig.rightArmPivot.rotation.z = 0.11 + breath * 0.35;
    rig.leftElbowPivot.rotation.x = -0.22;
    rig.rightElbowPivot.rotation.x = -0.22;
    return;
  }

  if (state === 'handshake') {
    const shake = Math.sin(phase * 10) * 0.14;
    rig.rightArmPivot.rotation.x = -1.12 + shake;
    rig.rightArmPivot.rotation.z = 0.08;
    rig.rightElbowPivot.rotation.x = -0.32;
    rig.leftArmPivot.rotation.z = -0.12;
    rig.leftElbowPivot.rotation.x = -0.22;
    rig.upperBodyPivot.rotation.x = 0.06;
    rig.headPivot.rotation.x = 0.08 + Math.sin(phase * 5) * 0.05;
    return;
  }

  if (state === 'stand_photo') {
    rig.leftArmPivot.rotation.z = -0.68;
    rig.rightArmPivot.rotation.z = 0.68;
    rig.leftArmPivot.rotation.x = -0.15;
    rig.rightArmPivot.rotation.x = -0.15;
    rig.leftElbowPivot.rotation.x = -0.24;
    rig.rightElbowPivot.rotation.x = -0.24;
    rig.upperBodyPivot.rotation.x = -0.04;
    return;
  }

  if (state === 'kneel_photo') {
    rig.bodyPivot.position.y = -0.32;
    rig.leftLegPivot.rotation.x = -0.62;
    rig.leftKneePivot.rotation.x = 1.52;
    rig.rightLegPivot.rotation.x = 0.25;
    rig.rightKneePivot.rotation.x = 1.62;
    rig.leftArmPivot.rotation.z = -0.28;
    rig.rightArmPivot.rotation.z = 0.28;
    rig.leftArmPivot.rotation.x = -0.45;
    rig.rightArmPivot.rotation.x = -0.45;
    rig.leftElbowPivot.rotation.x = -0.82;
    rig.rightElbowPivot.rotation.x = -0.82;
    rig.headPivot.rotation.x = -0.08;
    return;
  }

  if (state === 'huddle') {
    const pulse = Math.sin(phase * 4.5);
    rig.bodyPivot.position.y = Math.abs(pulse) * 0.035;
    rig.upperBodyPivot.rotation.x = 0.2 + pulse * 0.04;
    rig.leftArmPivot.rotation.z = -1.16;
    rig.rightArmPivot.rotation.z = 1.16;
    rig.leftArmPivot.rotation.x = -0.32;
    rig.rightArmPivot.rotation.x = -0.32;
    rig.leftElbowPivot.rotation.x = -0.35;
    rig.rightElbowPivot.rotation.x = -0.35;
    rig.headPivot.rotation.x = 0.16;
    return;
  }

  if (state === 'coin_toss') {
    const flick = Math.sin(phase * 6) * 0.22;
    rig.rightArmPivot.rotation.x = -1.42 + flick;
    rig.rightArmPivot.rotation.z = 0.12;
    rig.rightElbowPivot.rotation.x = -0.58;
    rig.leftArmPivot.rotation.z = -0.14;
    rig.headPivot.rotation.x = -0.24;
    return;
  }

  if (state === 'run') {
    const sr = Math.min(1, speedRatio);
    const amp = 0.42 + sr * 0.54;
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    rig.leftLegPivot.rotation.x = s * amp;
    rig.rightLegPivot.rotation.x = -s * amp;
    rig.leftKneePivot.rotation.x = s > 0 ? s * 0.92 * sr : Math.max(0.06, -c * 0.3);
    rig.rightKneePivot.rotation.x = -s > 0 ? -s * 0.92 * sr : Math.max(0.06, c * 0.3);

    rig.leftArmPivot.rotation.x = -s * amp * 0.85;
    rig.rightArmPivot.rotation.x = s * amp * 0.85;
    rig.leftArmPivot.rotation.z = -0.15;
    rig.rightArmPivot.rotation.z = 0.15;
    rig.leftElbowPivot.rotation.x = -0.82 - s * 0.22;
    rig.rightElbowPivot.rotation.x = -0.82 + s * 0.22;

    rig.upperBodyPivot.rotation.y = s * 0.12 * sr;
    rig.upperBodyPivot.rotation.x = 0.14 * sr;
    rig.bodyPivot.position.y = Math.abs(c) * 0.065 * sr;
    return;
  }

  if (state === 'kick') {
    const p = Math.min(1, phase);
    const swing = Math.sin(p * Math.PI);
    rig.rightLegPivot.rotation.x = p < 0.4 ? 0.55 * (p / 0.4) : -swing * 1.25;
    rig.rightKneePivot.rotation.x = p < 0.4 ? 1.15 * (p / 0.4) : 0.15;
    rig.leftLegPivot.rotation.x = swing * 0.25;
    rig.leftKneePivot.rotation.x = 0.25;
    rig.leftArmPivot.rotation.x = -swing * 0.55;
    rig.leftArmPivot.rotation.z = -0.45;
    rig.rightArmPivot.rotation.z = 0.38;
    rig.leftElbowPivot.rotation.x = -0.6;
    rig.rightElbowPivot.rotation.x = -0.6;
    rig.upperBodyPivot.rotation.y = -swing * 0.28;
    rig.upperBodyPivot.rotation.x = -0.14 * swing;
    return;
  }

  if (state === 'tackle') {
    rig.bodyPivot.position.y = -0.46;
    rig.bodyPivot.rotation.x = -0.92;
    rig.rightLegPivot.rotation.x = -0.45;
    rig.rightKneePivot.rotation.x = 0.08;
    rig.leftLegPivot.rotation.x = 0.4;
    rig.leftKneePivot.rotation.x = 1.35;
    rig.leftArmPivot.rotation.z = -0.65;
    rig.rightArmPivot.rotation.z = 0.65;
    return;
  }

  if (state === 'gk_dive') {
    rig.bodyPivot.position.y = 0.65;
    rig.bodyPivot.rotation.z = diveDir * Math.PI * 0.45;
    rig.leftArmPivot.rotation.x = -Math.PI * 0.88;
    rig.rightArmPivot.rotation.x = -Math.PI * 0.88;
    rig.leftArmPivot.rotation.z = -0.16;
    rig.rightArmPivot.rotation.z = 0.16;
    rig.leftKneePivot.rotation.x = 0.25;
    rig.rightKneePivot.rotation.x = 0.42;
    return;
  }

  if (state === 'card_show') {
    rig.rightArmPivot.rotation.x = -Math.PI * 0.94;
    rig.rightArmPivot.rotation.z = 0.12;
    rig.rightElbowPivot.rotation.x = -0.06;
    rig.leftArmPivot.rotation.z = -0.18;
    rig.leftElbowPivot.rotation.x = -0.35;
    rig.headPivot.rotation.x = -0.1;
    return;
  }

  // GOAL CELEBRATIONS (All outward rz signs verified!)
  const t = phase;
  switch (celebrationId) {
    case 'fist_pump': {
      const cycle = Math.abs(Math.sin(t * 4.4));
      rig.bodyPivot.position.y = cycle * 0.42;
      rig.leftArmPivot.rotation.x = -2.45 + Math.sin(t * 9.5) * 0.3;
      rig.rightArmPivot.rotation.x = -2.45 - Math.sin(t * 9.5) * 0.3;
      rig.leftArmPivot.rotation.z = -0.36;
      rig.rightArmPivot.rotation.z = 0.36;
      rig.leftElbowPivot.rotation.x = -0.45;
      rig.rightElbowPivot.rotation.x = -0.45;
      rig.leftKneePivot.rotation.x = cycle * 0.65;
      rig.rightKneePivot.rotation.x = cycle * 0.65;
      rig.headPivot.rotation.x = -0.26;
      break;
    }
    case 'knee_slide': {
      if (t < 0.65) {
        const p = t * 13;
        const s = Math.sin(p);
        rig.leftLegPivot.rotation.x = s * 0.95;
        rig.rightLegPivot.rotation.x = -s * 0.95;
        rig.leftKneePivot.rotation.x = s > 0 ? 0.9 : 0.15;
        rig.rightKneePivot.rotation.x = -s > 0 ? 0.9 : 0.15;
        rig.leftArmPivot.rotation.x = -s * 0.8;
        rig.rightArmPivot.rotation.x = s * 0.8;
        rig.leftArmPivot.rotation.z = -0.18;
        rig.rightArmPivot.rotation.z = 0.18;
        rig.upperBodyPivot.rotation.x = 0.16;
      } else {
        rig.bodyPivot.position.y = -0.38;
        rig.bodyPivot.rotation.x = -0.22;
        rig.leftLegPivot.rotation.x = -0.35;
        rig.rightLegPivot.rotation.x = -0.35;
        rig.leftKneePivot.rotation.x = 1.85;
        rig.rightKneePivot.rotation.x = 1.85;
        // Arms flung wide outward to the crowd!
        rig.leftArmPivot.rotation.z = -1.35;
        rig.rightArmPivot.rotation.z = 1.35;
        rig.leftArmPivot.rotation.x = -0.18;
        rig.rightArmPivot.rotation.x = -0.18;
        rig.leftElbowPivot.rotation.x = -0.22;
        rig.rightElbowPivot.rotation.x = -0.22;
        rig.headPivot.rotation.x = -0.35;
      }
      break;
    }
    case 'corner_kick': {
      if (t < 1.2) {
        const p = t * 13;
        const s = Math.sin(p);
        rig.leftLegPivot.rotation.x = s * 0.9;
        rig.rightLegPivot.rotation.x = -s * 0.9;
        rig.leftKneePivot.rotation.x = s > 0 ? 0.85 : 0.2;
        rig.rightKneePivot.rotation.x = -s > 0 ? 0.85 : 0.2;
        rig.leftArmPivot.rotation.x = -s * 0.75;
        rig.rightArmPivot.rotation.x = s * 0.75;
        rig.leftArmPivot.rotation.z = -0.18;
        rig.rightArmPivot.rotation.z = 0.18;
      } else {
        const kt = t - 1.2;
        const kick = Math.max(0, Math.sin(Math.min(Math.PI, kt * 4.5)));
        rig.bodyPivot.position.y = kick * 0.48;
        rig.bodyPivot.rotation.y = kick * 0.55;
        rig.bodyPivot.rotation.z = -kick * 0.28;
        rig.rightLegPivot.rotation.x = -kick * 1.45;
        rig.rightLegPivot.rotation.z = kick * 0.55;
        rig.leftKneePivot.rotation.x = kick * 0.65;
        rig.leftArmPivot.rotation.z = -1.1;
        rig.rightArmPivot.rotation.z = 1.1;
      }
      break;
    }
    case 'backflip': {
      const flipProgress = Math.min(1, Math.max(0, (t - 0.35) * 0.95));
      if (t < 0.35) {
        rig.bodyPivot.position.y = -0.18;
        rig.leftKneePivot.rotation.x = 0.85;
        rig.rightKneePivot.rotation.x = 0.85;
        rig.leftArmPivot.rotation.x = 0.6;
        rig.rightArmPivot.rotation.x = 0.6;
        rig.leftArmPivot.rotation.z = -0.2;
        rig.rightArmPivot.rotation.z = 0.2;
      } else if (flipProgress < 1) {
        const arc = Math.sin(flipProgress * Math.PI);
        rig.bodyPivot.position.y = arc * 1.35;
        rig.bodyPivot.rotation.x = -flipProgress * Math.PI * 2;
        rig.leftLegPivot.rotation.x = -0.65;
        rig.rightLegPivot.rotation.x = -0.65;
        rig.leftKneePivot.rotation.x = 1.45;
        rig.rightKneePivot.rotation.x = 1.45;
        rig.leftArmPivot.rotation.z = -0.7;
        rig.rightArmPivot.rotation.z = 0.7;
      } else {
        rig.leftArmPivot.rotation.x = -2.4;
        rig.rightArmPivot.rotation.x = -2.4;
        rig.leftArmPivot.rotation.z = -0.35;
        rig.rightArmPivot.rotation.z = 0.35;
      }
      break;
    }
    case 'samurai_salute': {
      const bow = t < 1.2 ? Math.sin((t / 1.2) * Math.PI) * 0.42 : 0;
      rig.upperBodyPivot.rotation.x = bow;
      rig.rightArmPivot.rotation.x = -1.35;
      rig.rightArmPivot.rotation.z = 0.14;
      rig.rightElbowPivot.rotation.x = -1.15;
      rig.leftArmPivot.rotation.z = -0.16;
      break;
    }
    case 'airplane': {
      // Wide winged arms spread outward!
      rig.leftArmPivot.rotation.z = -1.48;
      rig.rightArmPivot.rotation.z = 1.48;
      rig.upperBodyPivot.rotation.z = Math.sin(t * 3.8) * 0.28;
      rig.upperBodyPivot.rotation.x = 0.18;
      const run = Math.sin(t * 10) * 0.78;
      rig.leftLegPivot.rotation.x = run;
      rig.rightLegPivot.rotation.x = -run;
      rig.leftKneePivot.rotation.x = run > 0 ? 0.65 : 0.15;
      rig.rightKneePivot.rotation.x = -run > 0 ? 0.65 : 0.15;
      break;
    }
    case 'shush': {
      rig.rightArmPivot.rotation.x = -1.35;
      rig.rightArmPivot.rotation.z = -0.12;
      rig.rightElbowPivot.rotation.x = -1.45;
      rig.leftArmPivot.rotation.z = -0.2;
      const jog = Math.sin(t * 7.5) * 0.5;
      rig.leftLegPivot.rotation.x = jog;
      rig.rightLegPivot.rotation.x = -jog;
      rig.leftKneePivot.rotation.x = 0.35;
      rig.rightKneePivot.rotation.x = 0.35;
      break;
    }
    case 'crown': {
      rig.bodyPivot.position.y = -0.32;
      rig.leftLegPivot.rotation.x = -0.5;
      rig.leftKneePivot.rotation.x = 1.45;
      rig.rightLegPivot.rotation.x = 0.25;
      rig.rightKneePivot.rotation.x = 1.5;
      rig.leftArmPivot.rotation.x = -2.2;
      rig.rightArmPivot.rotation.x = -2.2;
      rig.leftElbowPivot.rotation.x = -0.55;
      rig.rightElbowPivot.rotation.x = -0.55;
      rig.leftArmPivot.rotation.z = -0.32;
      rig.rightArmPivot.rotation.z = 0.32;
      rig.headPivot.rotation.x = -0.3;
      break;
    }
  }
}
