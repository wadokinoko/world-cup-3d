import * as THREE from 'three';
import { GraphicsQuality, HostCountry, Nation } from '../types/game';
import { createAdBoardTexture, createFlagTexture, createTurfTexture } from '../utils/flagTextures';

export const PITCH_LENGTH = 96; // X: -48 to +48
export const PITCH_WIDTH = 62;  // Z: -31 to +31
export const GOAL_WIDTH = 7.4;  // Z: -3.7 to +3.7
export const GOAL_HEIGHT = 2.6;

export interface StadiumBundle {
  group: THREE.Group;
  adTexture: THREE.CanvasTexture;
  cornerFlags: THREE.Mesh[];
  cornerFlagGroups: THREE.Group[];
  giantFlags: THREE.Mesh[];
  goalNets: THREE.Mesh[];
  spectatorTorsoMesh: THREE.InstancedMesh;
  spectatorHeadMesh: THREE.InstancedMesh;
  spectatorScarfMesh: THREE.InstancedMesh;
  spectatorBaseData: Float32Array; // stride 5: x, y, z, scale, phaseOffset
  spectatorCount: number;
  scarfCount: number;
  scarfIndices: Uint16Array;
  ceremonyFlagGroup: THREE.Group;
  trophyGroup: THREE.Group;
  updateScoreboard: (homeScore: number, awayScore: number, minute: number, extraLabel?: string) => void;
  dispose: () => void;
}

const SPECTATOR_COUNTS: Record<GraphicsQuality, number> = {
  low: 720,
  medium: 1650,
  high: 3200,
  ultra: 5200,
};

const AISLE_COUNT = 16;

function isNearAisle(angle: number): boolean {
  const step = (Math.PI * 2) / AISLE_COUNT;
  const mod = ((angle % step) + step) % step;
  const dist = Math.min(mod, step - mod);
  return dist < 0.042;
}

export function createStadium3D(
  host: HostCountry,
  homeNation: Nation,
  awayNation: Nation,
  quality: GraphicsQuality,
  anisotropy: number
): StadiumBundle {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];

  // 1. Extended outer stadium ground plane
  const outerGroundGeo = new THREE.CircleGeometry(240, 48);
  const outerGroundMat = new THREE.MeshStandardMaterial({
    color: host.timeOfDay === 'day' ? '#2c4c2f' : '#0b1220',
    roughness: 0.95,
    metalness: 0.02,
  });
  const outerGround = new THREE.Mesh(outerGroundGeo, outerGroundMat);
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.06;
  outerGround.receiveShadow = true;
  group.add(outerGround);
  disposables.push(outerGroundGeo, outerGroundMat);

  // 2. Athletics track / pitch apron around turf
  const apronGeo = new THREE.PlaneGeometry(PITCH_LENGTH + 24, PITCH_WIDTH + 22);
  const apronMat = new THREE.MeshStandardMaterial({
    color: host.trackColor,
    roughness: 0.85,
    metalness: 0.05,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  group.add(apron);
  disposables.push(apronGeo, apronMat);

  // 3. Lush Pitch Turf with FIFA Markings
  const turfTex = createTurfTexture(host.turfPattern, anisotropy);
  const turfGeo = new THREE.PlaneGeometry(PITCH_LENGTH + 7.6, PITCH_WIDTH + 5.6);
  const turfMat = new THREE.MeshStandardMaterial({
    map: turfTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const turf = new THREE.Mesh(turfGeo, turfMat);
  turf.rotation.x = -Math.PI / 2;
  turf.position.y = 0;
  turf.receiveShadow = true;
  group.add(turf);
  disposables.push(turfTex, turfGeo, turfMat);

  // 4. LED Perimeter Advertising Boards
  const adTexture = createAdBoardTexture(host, homeNation, awayNation, anisotropy);
  const adMat = new THREE.MeshStandardMaterial({
    map: adTexture,
    emissive: 0xffffff,
    emissiveMap: adTexture,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  disposables.push(adTexture, adMat);

  const sideAdGeo = new THREE.BoxGeometry(PITCH_LENGTH + 4, 1.05, 0.35);
  const northAd = new THREE.Mesh(sideAdGeo, adMat);
  northAd.position.set(0, 0.52, -(PITCH_WIDTH / 2 + 3.8));
  const southAd = new THREE.Mesh(sideAdGeo, adMat);
  southAd.position.set(0, 0.52, PITCH_WIDTH / 2 + 3.8);
  group.add(northAd, southAd);
  disposables.push(sideAdGeo);

  const endAdGeo = new THREE.BoxGeometry(0.35, 1.05, PITCH_WIDTH + 4);
  const westAd = new THREE.Mesh(endAdGeo, adMat);
  westAd.position.set(-(PITCH_LENGTH / 2 + 4.4), 0.52, 0);
  const eastAd = new THREE.Mesh(endAdGeo, adMat);
  eastAd.position.set(PITCH_LENGTH / 2 + 4.4, 0.52, 0);
  group.add(westAd, eastAd);
  disposables.push(endAdGeo);

  // 5. Smooth Cylindrical Goal Frames & Rippling Nets (East & West)
  const goalNets: THREE.Mesh[] = [];
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.5 });
  const netMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    transparent: true,
    opacity: 0.42,
    wireframe: true,
    side: THREE.DoubleSide,
  });
  disposables.push(postMat, netMat);

  [-1, 1].forEach((side) => {
    const goalGroup = new THREE.Group();
    const gx = side * (PITCH_LENGTH / 2);
    goalGroup.position.set(gx, 0, 0);
    if (side === 1) goalGroup.rotation.y = Math.PI;

    const postGeo = new THREE.CylinderGeometry(0.08, 0.08, GOAL_HEIGHT, 16);
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(0, GOAL_HEIGHT / 2, -GOAL_WIDTH / 2);
    leftPost.castShadow = true;
    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(0, GOAL_HEIGHT / 2, GOAL_WIDTH / 2);
    rightPost.castShadow = true;

    const barGeo = new THREE.CylinderGeometry(0.08, 0.08, GOAL_WIDTH, 16);
    const crossbar = new THREE.Mesh(barGeo, postMat);
    crossbar.rotation.x = Math.PI / 2;
    crossbar.position.set(0, GOAL_HEIGHT, 0);
    crossbar.castShadow = true;

    const elbowGeo = new THREE.SphereGeometry(0.085, 14, 12);
    const elbowL = new THREE.Mesh(elbowGeo, postMat);
    elbowL.position.set(0, GOAL_HEIGHT, -GOAL_WIDTH / 2);
    const elbowR = new THREE.Mesh(elbowGeo, postMat);
    elbowR.position.set(0, GOAL_HEIGHT, GOAL_WIDTH / 2);

    [-GOAL_WIDTH / 2, GOAL_WIDTH / 2].forEach((zPos) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, GOAL_HEIGHT, zPos),
        new THREE.Vector3(-1.4, GOAL_HEIGHT * 0.92, zPos),
        new THREE.Vector3(-2.1, 0.05, zPos),
      ]);
      const stanchionGeo = new THREE.TubeGeometry(curve, 16, 0.045, 10, false);
      const stanchion = new THREE.Mesh(stanchionGeo, postMat);
      goalGroup.add(stanchion);
      disposables.push(stanchionGeo);
    });

    const backNetGeo = new THREE.PlaneGeometry(GOAL_WIDTH, GOAL_HEIGHT, 16, 8);
    const backNet = new THREE.Mesh(backNetGeo, netMat);
    backNet.position.set(-1.95, GOAL_HEIGHT / 2, 0);
    backNet.rotation.y = Math.PI / 2;
    goalNets.push(backNet);

    const roofNetGeo = new THREE.PlaneGeometry(2.0, GOAL_WIDTH, 6, 12);
    const roofNet = new THREE.Mesh(roofNetGeo, netMat);
    roofNet.rotation.x = Math.PI / 2;
    roofNet.position.set(-1.0, GOAL_HEIGHT, 0);

    const sideNetGeo = new THREE.PlaneGeometry(2.0, GOAL_HEIGHT, 6, 8);
    const sideNetL = new THREE.Mesh(sideNetGeo, netMat);
    sideNetL.position.set(-1.0, GOAL_HEIGHT / 2, -GOAL_WIDTH / 2);
    const sideNetR = new THREE.Mesh(sideNetGeo, netMat);
    sideNetR.position.set(-1.0, GOAL_HEIGHT / 2, GOAL_WIDTH / 2);

    goalGroup.add(leftPost, rightPost, crossbar, elbowL, elbowR, backNet, roofNet, sideNetL, sideNetR);
    group.add(goalGroup);
    disposables.push(postGeo, barGeo, elbowGeo, backNetGeo, roofNetGeo, sideNetGeo);
  });

  // 6. Waving Corner Flags (4 corners, wrapped in pivot group for kick wobble!)
  const cornerFlags: THREE.Mesh[] = [];
  const cornerFlagGroups: THREE.Group[] = [];
  const cornerPoleGeo = new THREE.CylinderGeometry(0.03, 0.03, 1.55, 10);
  const cornerPoleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const homeFlagTex = createFlagTexture(homeNation, anisotropy);
  const awayFlagTex = createFlagTexture(awayNation, anisotropy);
  disposables.push(cornerPoleGeo, cornerPoleMat, homeFlagTex, awayFlagTex);

  const cornerPositions: [number, number, boolean][] = [
    [-PITCH_LENGTH / 2, -PITCH_WIDTH / 2, true],
    [-PITCH_LENGTH / 2, PITCH_WIDTH / 2, true],
    [PITCH_LENGTH / 2, -PITCH_WIDTH / 2, false],
    [PITCH_LENGTH / 2, PITCH_WIDTH / 2, false],
  ];

  cornerPositions.forEach(([cx, cz, isHome]) => {
    const cfGroup = new THREE.Group();
    cfGroup.position.set(cx, 0, cz);

    const pole = new THREE.Mesh(cornerPoleGeo, cornerPoleMat);
    pole.position.set(0, 0.775, 0);
    cfGroup.add(pole);

    const cFlagGeo = new THREE.PlaneGeometry(0.68, 0.44, 8, 4);
    const cFlagMat = new THREE.MeshStandardMaterial({
      map: isHome ? homeFlagTex : awayFlagTex,
      side: THREE.DoubleSide,
      roughness: 0.65,
    });
    const cFlag = new THREE.Mesh(cFlagGeo, cFlagMat);
    cFlag.position.set(isHome ? 0.34 : -0.34, 1.28, 0);
    cfGroup.add(cFlag);

    group.add(cfGroup);
    cornerFlags.push(cFlag);
    cornerFlagGroups.push(cfGroup);
    disposables.push(cFlagGeo, cFlagMat);
  });

  // 7. Detailed Stepped Oval Multi-Tiered Stadium Stands, Aisles & Safety Railings
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.85, metalness: 0.06 });
  const darkConcreteMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.9, metalness: 0.05 });
  const seatPrimaryMat = new THREE.MeshStandardMaterial({ color: host.seatPrimary, roughness: 0.68, metalness: 0.1 });
  const seatSecondaryMat = new THREE.MeshStandardMaterial({ color: host.seatSecondary, roughness: 0.68, metalness: 0.1 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.35, metalness: 0.6 });
  disposables.push(concreteMat, darkConcreteMat, seatPrimaryMat, seatSecondaryMat, railMat);

  const LOWER_STEPS = 12;
  const LOWER_R0 = 43.5;
  const LOWER_DR = 1.18;
  const LOWER_Y0 = 0.75;
  const LOWER_DY = 0.56;

  const lowerPts: THREE.Vector2[] = [new THREE.Vector2(LOWER_R0, 0)];
  for (let s = 0; s < LOWER_STEPS; s++) {
    const r = LOWER_R0 + s * LOWER_DR;
    const y = LOWER_Y0 + s * LOWER_DY;
    lowerPts.push(new THREE.Vector2(r, y));
    lowerPts.push(new THREE.Vector2(r + LOWER_DR, y));
  }
  const lowerMaxR = LOWER_R0 + LOWER_STEPS * LOWER_DR;
  const lowerMaxY = LOWER_Y0 + (LOWER_STEPS - 1) * LOWER_DY;
  lowerPts.push(new THREE.Vector2(lowerMaxR + 1.8, lowerMaxY)); // Concourse walkway
  lowerPts.push(new THREE.Vector2(lowerMaxR + 1.8, 0));

  const lowerBowlGeo = new THREE.LatheGeometry(lowerPts, 72);
  lowerBowlGeo.scale(1.38, 1.0, 0.96);
  const lowerBowl = new THREE.Mesh(lowerBowlGeo, seatPrimaryMat);
  lowerBowl.receiveShadow = true;
  group.add(lowerBowl);

  // Upper Tier Stepped Risers
  const UPPER_STEPS = 14;
  const UPPER_R0 = 56.5;
  const UPPER_DR = 1.08;
  const UPPER_Y0 = 8.4;
  const UPPER_DY = 0.72;

  const upperPts: THREE.Vector2[] = [
    new THREE.Vector2(UPPER_R0 - 0.6, 7.6),
    new THREE.Vector2(UPPER_R0, 7.6),
  ];
  for (let s = 0; s < UPPER_STEPS; s++) {
    const r = UPPER_R0 + s * UPPER_DR;
    const y = UPPER_Y0 + s * UPPER_DY;
    upperPts.push(new THREE.Vector2(r, y));
    upperPts.push(new THREE.Vector2(r + UPPER_DR, y));
  }
  const upperMaxR = UPPER_R0 + UPPER_STEPS * UPPER_DR;
  const upperMaxY = UPPER_Y0 + (UPPER_STEPS - 1) * UPPER_DY;
  upperPts.push(new THREE.Vector2(upperMaxR + 1.4, upperMaxY));
  upperPts.push(new THREE.Vector2(upperMaxR + 1.4, 7.4));

  const upperBowlGeo = new THREE.LatheGeometry(upperPts, 72);
  upperBowlGeo.scale(1.38, 1.0, 0.96);
  const upperBowl = new THREE.Mesh(upperBowlGeo, seatSecondaryMat);
  upperBowl.receiveShadow = true;
  group.add(upperBowl);

  // Front pitch-side retaining wall & metallic handrail rings
  const frontWallGeo = new THREE.CylinderGeometry(LOWER_R0, LOWER_R0, 0.85, 72, 1, true);
  frontWallGeo.scale(1.38, 1.0, 0.96);
  const frontWall = new THREE.Mesh(frontWallGeo, darkConcreteMat);
  frontWall.position.y = 0.42;
  group.add(frontWall);

  const lowerRailGeo = new THREE.TorusGeometry(LOWER_R0 - 0.05, 0.09, 8, 72);
  lowerRailGeo.rotateX(Math.PI / 2);
  lowerRailGeo.scale(1.38, 1.0, 0.96);
  const lowerRail = new THREE.Mesh(lowerRailGeo, railMat);
  lowerRail.position.y = 1.15;
  group.add(lowerRail);

  const upperRailGeo = new THREE.TorusGeometry(UPPER_R0 - 0.25, 0.11, 8, 72);
  upperRailGeo.rotateX(Math.PI / 2);
  upperRailGeo.scale(1.38, 1.0, 0.96);
  const upperRail = new THREE.Mesh(upperRailGeo, railMat);
  upperRail.position.y = 8.75;
  group.add(upperRail);

  // Concourse Fascia Band (accent stripe separating lower and upper tiers)
  const fasciaGeo = new THREE.CylinderGeometry(UPPER_R0 - 0.4, UPPER_R0 - 0.4, 1.35, 72, 1, true);
  fasciaGeo.scale(1.38, 1.0, 0.96);
  const fasciaMat = new THREE.MeshStandardMaterial({
    color: host.seatSecondary,
    emissive: host.seatSecondary,
    emissiveIntensity: 0.28,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
  fascia.position.y = 7.75;
  group.add(fascia);

  const exteriorWallGeo = new THREE.CylinderGeometry(upperMaxR + 2.2, upperMaxR + 3.4, upperMaxY + 1.5, 64, 1, true);
  exteriorWallGeo.scale(1.38, 1.0, 0.96);
  const exteriorWall = new THREE.Mesh(exteriorWallGeo, darkConcreteMat);
  exteriorWall.position.y = (upperMaxY + 1.5) / 2;
  group.add(exteriorWall);
  disposables.push(lowerBowlGeo, upperBowlGeo, frontWallGeo, lowerRailGeo, upperRailGeo, fasciaGeo, fasciaMat, exteriorWallGeo);

  // Radial Concrete Stair Aisles (separating seating blocks)
  const aisleBlockGeo = new THREE.BoxGeometry(1.15, 0.26, 1.4);
  const aisleInst = new THREE.InstancedMesh(aisleBlockGeo, concreteMat, AISLE_COUNT * (LOWER_STEPS + UPPER_STEPS));
  const aisleDummy = new THREE.Object3D();
  let aIdx = 0;
  for (let a = 0; a < AISLE_COUNT; a++) {
    const ang = (a / AISLE_COUNT) * Math.PI * 2;
    for (let s = 0; s < LOWER_STEPS; s++) {
      const r = LOWER_R0 + (s + 0.5) * LOWER_DR;
      const y = LOWER_Y0 + s * LOWER_DY + 0.08;
      aisleDummy.position.set(Math.cos(ang) * r * 1.38, y, Math.sin(ang) * r * 0.96);
      aisleDummy.lookAt(0, y, 0);
      aisleDummy.updateMatrix();
      aisleInst.setMatrixAt(aIdx++, aisleDummy.matrix);
    }
    for (let s = 0; s < UPPER_STEPS; s++) {
      const r = UPPER_R0 + (s + 0.5) * UPPER_DR;
      const y = UPPER_Y0 + s * UPPER_DY + 0.08;
      aisleDummy.position.set(Math.cos(ang) * r * 1.38, y, Math.sin(ang) * r * 0.96);
      aisleDummy.lookAt(0, y, 0);
      aisleDummy.updateMatrix();
      aisleInst.setMatrixAt(aIdx++, aisleDummy.matrix);
    }
  }
  aisleInst.instanceMatrix.needsUpdate = true;
  group.add(aisleInst);
  disposables.push(aisleBlockGeo);

  // 8. Host-Specific Smooth Stadium Roof Canopy & Floodlights
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.35,
    metalness: 0.45,
    side: THREE.DoubleSide,
  });
  disposables.push(roofMat);

  if (host.roofStyle === 'arch') {
    [-1, 1].forEach((side) => {
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-86, 18, side * 44),
        new THREE.Vector3(-42, 35, side * 52),
        new THREE.Vector3(0, 40, side * 54),
        new THREE.Vector3(42, 35, side * 52),
        new THREE.Vector3(86, 18, side * 44),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 40, 1.25, 14, false);
      const arch = new THREE.Mesh(archGeo, roofMat);
      group.add(arch);
      disposables.push(archGeo);
    });
  }

  if (host.roofStyle !== 'classic_open') {
    const canopyGeo = new THREE.RingGeometry(50, upperMaxR + 2, 64, 1);
    canopyGeo.rotateX(-Math.PI / 2);
    canopyGeo.scale(1.38, 1.0, 0.96);
    const canopy = new THREE.Mesh(canopyGeo, roofMat);
    canopy.position.y = 20.8;
    group.add(canopy);
    disposables.push(canopyGeo);
  }

  // 4 Floodlight Pylons
  const pylonGeo = new THREE.CylinderGeometry(0.65, 1.1, 31, 14);
  const pylonMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.4, metalness: 0.7 });
  const lightHeadGeo = new THREE.BoxGeometry(8.0, 3.4, 1.0);
  const lightHeadMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fef9c3',
    emissiveIntensity: host.timeOfDay === 'day' ? 0.35 : 1.5,
    roughness: 0.2,
  });
  disposables.push(pylonGeo, pylonMat, lightHeadGeo, lightHeadMat);

  [
    [-78, -51],
    [78, -51],
    [-78, 51],
    [78, 51],
  ].forEach(([px, pz]) => {
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.position.set(px, 15.5, pz);
    group.add(pylon);

    const head = new THREE.Mesh(lightHeadGeo, lightHeadMat);
    head.position.set(px, 31, pz);
    head.lookAt(0, 0, 0);
    group.add(head);
  });

  // 9. Live Stadium Jumbotron Scoreboards (Behind East & West Stands!)
  const sbCanvas = document.createElement('canvas');
  sbCanvas.width = 512;
  sbCanvas.height = 192;
  const sbCtx = sbCanvas.getContext('2d')!;
  const sbTexture = new THREE.CanvasTexture(sbCanvas);
  sbTexture.colorSpace = THREE.SRGBColorSpace;
  sbTexture.anisotropy = anisotropy;

  const updateScoreboard = (homeScore: number, awayScore: number, minute: number, extraLabel?: string) => {
    sbCtx.fillStyle = '#090d16';
    sbCtx.fillRect(0, 0, 512, 192);

    // Subtle stadium accent border
    sbCtx.strokeStyle = '#facc15';
    sbCtx.lineWidth = 5;
    sbCtx.strokeRect(4, 4, 504, 184);

    // Header strip
    sbCtx.fillStyle = '#111827';
    sbCtx.fillRect(8, 8, 496, 36);
    sbCtx.fillStyle = '#facc15';
    sbCtx.font = 'bold 17px sans-serif';
    sbCtx.textAlign = 'center';
    sbCtx.fillText(`${host.stadiumNameJa.toUpperCase()}  •  WORLD CUP`, 256, 32);

    // Home & Away color bars
    sbCtx.fillStyle = homeNation.primaryColor;
    sbCtx.fillRect(18, 56, 12, 84);
    sbCtx.fillStyle = awayNation.primaryColor;
    sbCtx.fillRect(482, 56, 12, 84);

    // Team codes
    sbCtx.fillStyle = '#f8fafc';
    sbCtx.font = 'bold 42px sans-serif';
    sbCtx.textAlign = 'left';
    sbCtx.fillText(homeNation.code, 42, 112);
    sbCtx.textAlign = 'right';
    sbCtx.fillText(awayNation.code, 470, 112);

    // Center score box
    sbCtx.fillStyle = '#0f172a';
    sbCtx.fillRect(172, 56, 168, 84);
    sbCtx.strokeStyle = '#334155';
    sbCtx.lineWidth = 2;
    sbCtx.strokeRect(172, 56, 168, 84);

    sbCtx.fillStyle = '#ffffff';
    sbCtx.font = 'bold 54px monospace';
    sbCtx.textAlign = 'center';
    sbCtx.fillText(`${homeScore} - ${awayScore}`, 256, 116);

    // Match Clock footer
    sbCtx.fillStyle = '#34d399';
    sbCtx.font = 'bold 22px monospace';
    sbCtx.fillText(extraLabel || `${String(minute).padStart(2, '0')}:00`, 256, 173);

    sbTexture.needsUpdate = true;
  };
  updateScoreboard(0, 0, 0, 'KICK OFF');

  const sbFrameGeo = new THREE.BoxGeometry(20, 8.2, 0.9);
  const sbScreenGeo = new THREE.PlaneGeometry(18.8, 7.2);
  const sbScreenMat = new THREE.MeshStandardMaterial({
    map: sbTexture,
    emissive: 0xffffff,
    emissiveMap: sbTexture,
    emissiveIntensity: 0.72,
    roughness: 0.25,
  });
  const sbPillarGeo = new THREE.CylinderGeometry(0.42, 0.55, 8.5, 12);
  disposables.push(sbTexture, sbFrameGeo, sbScreenGeo, sbScreenMat, sbPillarGeo);

  [-1, 1].forEach((side) => {
    const sbGroup = new THREE.Group();
    sbGroup.position.set(side * 99, 22.8, 0);
    sbGroup.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;

    const frame = new THREE.Mesh(sbFrameGeo, darkConcreteMat);
    const screen = new THREE.Mesh(sbScreenGeo, sbScreenMat);
    screen.position.z = 0.48;

    const pL = new THREE.Mesh(sbPillarGeo, pylonMat);
    pL.position.set(-6.5, -5.5, -0.2);
    const pR = new THREE.Mesh(sbPillarGeo, pylonMat);
    pR.position.set(6.5, -5.5, -0.2);

    sbGroup.add(frame, screen, pL, pR);
    group.add(sbGroup);
  });

  // 10. Giant Waving National Flags along the Stands & Roof Rim
  const giantFlags: THREE.Mesh[] = [];
  const giantFlagGeo = new THREE.PlaneGeometry(14, 9, 12, 6);
  const homeGiantMat = new THREE.MeshStandardMaterial({
    map: homeFlagTex,
    side: THREE.DoubleSide,
    roughness: 0.65,
  });
  const awayGiantMat = new THREE.MeshStandardMaterial({
    map: awayFlagTex,
    side: THREE.DoubleSide,
    roughness: 0.65,
  });
  disposables.push(giantFlagGeo, homeGiantMat, awayGiantMat);

  const flagPlacements: { pos: [number, number, number]; rotY: number; isHome: boolean; scale: number }[] = [
    { pos: [-96, 15, -18], rotY: Math.PI / 2, isHome: true, scale: 0.95 },
    { pos: [-96, 15, 18], rotY: Math.PI / 2, isHome: true, scale: 0.95 },
    { pos: [96, 15, -18], rotY: -Math.PI / 2, isHome: false, scale: 0.95 },
    { pos: [96, 15, 18], rotY: -Math.PI / 2, isHome: false, scale: 0.95 },
    { pos: [-26, 22, -62], rotY: 0, isHome: true, scale: 0.85 },
    { pos: [26, 22, -62], rotY: 0, isHome: false, scale: 0.85 },
  ];

  flagPlacements.forEach((fp) => {
    const fMesh = new THREE.Mesh(giantFlagGeo, fp.isHome ? homeGiantMat : awayGiantMat);
    fMesh.position.set(...fp.pos);
    fMesh.rotation.y = fp.rotY;
    fMesh.scale.setScalar(fp.scale);
    group.add(fMesh);
    giantFlags.push(fMesh);
  });

  // 11. Players Tunnel & Illuminated Team Dugouts (North Sideline)
  const tunnelArchGeo = new THREE.BoxGeometry(8, 4.2, 6);
  const tunnel = new THREE.Mesh(tunnelArchGeo, darkConcreteMat);
  tunnel.position.set(0, 2.1, -(PITCH_WIDTH / 2 + 7.2));
  group.add(tunnel);
  disposables.push(tunnelArchGeo);

  const canopyGlassGeo = new THREE.BoxGeometry(8.5, 2.1, 2.2);
  const canopyGlassMat = new THREE.MeshStandardMaterial({
    color: '#bae6fd',
    transparent: true,
    opacity: 0.32,
    roughness: 0.15,
    metalness: 0.25,
  });
  const benchSeatGeo = new THREE.BoxGeometry(1.1, 0.65, 0.7);
  const subBodyGeo = new THREE.CapsuleGeometry(0.19, 0.36, 4, 8);
  const subHeadGeo = new THREE.SphereGeometry(0.13, 10, 8);
  const subSkinMat = new THREE.MeshStandardMaterial({ color: '#e2b693', roughness: 0.6 });
  disposables.push(canopyGlassGeo, canopyGlassMat, benchSeatGeo, subBodyGeo, subHeadGeo, subSkinMat);

  [-1, 1].forEach((side) => {
    const dugoutGroup = new THREE.Group();
    dugoutGroup.position.set(side * 12, 0, -(PITCH_WIDTH / 2 + 5.6));
    const nation = side === -1 ? homeNation : awayNation;
    const seatMat = new THREE.MeshStandardMaterial({ color: nation.primaryColor, roughness: 0.45 });
    disposables.push(seatMat);

    const glass = new THREE.Mesh(canopyGlassGeo, canopyGlassMat);
    glass.position.set(0, 1.15, 0);
    dugoutGroup.add(glass);

    for (let s = 0; s < 5; s++) {
      const sx = -2.8 + s * 1.4;
      const seat = new THREE.Mesh(benchSeatGeo, seatMat);
      seat.position.set(sx, 0.45, 0.2);
      dugoutGroup.add(seat);

      const torso = new THREE.Mesh(subBodyGeo, seatMat);
      torso.position.set(sx, 0.88, 0.35);
      const head = new THREE.Mesh(subHeadGeo, subSkinMat);
      head.position.set(sx, 1.32, 0.35);
      dugoutGroup.add(torso, head);
    }
    group.add(dugoutGroup);
  });

  // 12. Ordered, Tiered 2-Part Spectators + Cheering Scarves
  const spectatorCount = SPECTATOR_COUNTS[quality];
  const torsoGeo = new THREE.CapsuleGeometry(0.24, 0.34, 4, 8);
  const torsoMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.05 });
  const headGeo = new THREE.SphereGeometry(0.15, 8, 6);
  const headMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.02 });

  const spectatorTorsoMesh = new THREE.InstancedMesh(torsoGeo, torsoMat, spectatorCount);
  const spectatorHeadMesh = new THREE.InstancedMesh(headGeo, headMat, spectatorCount);
  spectatorTorsoMesh.frustumCulled = false;
  spectatorHeadMesh.frustumCulled = false;

  const scarfCount = Math.floor(spectatorCount * 0.16);
  const scarfGeo = new THREE.BoxGeometry(0.68, 0.2, 0.05);
  const scarfMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 });
  const spectatorScarfMesh = new THREE.InstancedMesh(scarfGeo, scarfMat, scarfCount);
  spectatorScarfMesh.frustumCulled = false;

  const spectatorBaseData = new Float32Array(spectatorCount * 5);
  const scarfIndices = new Uint16Array(scarfCount);

  const dummy = new THREE.Object3D();
  const cHome1 = new THREE.Color(homeNation.primaryColor);
  const cHome2 = new THREE.Color(homeNation.secondaryColor);
  const cAway1 = new THREE.Color(awayNation.primaryColor);
  const cAway2 = new THREE.Color(awayNation.secondaryColor);
  const cNeutral = new THREE.Color('#cbd5e1');
  const cDarkJacket = new THREE.Color('#1e293b');
  const skinTones = [
    new THREE.Color('#f1c27d'),
    new THREE.Color('#e0ac69'),
    new THREE.Color('#c68642'),
    new THREE.Color('#8d5524'),
    new THREE.Color('#ffdbac'),
  ];

  // Generate ordered terrace seats row-by-row across lower & upper tiers
  const totalRows = LOWER_STEPS + UPPER_STEPS;
  const perRow = Math.ceil(spectatorCount / totalRows);
  let placed = 0;
  let scarfPlaced = 0;

  for (let row = 0; row < totalRows && placed < spectatorCount; row++) {
    const isUpper = row >= LOWER_STEPS;
    const stepIdx = isUpper ? row - LOWER_STEPS : row;
    const r = isUpper
      ? UPPER_R0 + (stepIdx + 0.52) * UPPER_DR
      : LOWER_R0 + (stepIdx + 0.52) * LOWER_DR;
    const y = isUpper
      ? UPPER_Y0 + stepIdx * UPPER_DY + 0.36
      : LOWER_Y0 + stepIdx * LOWER_DY + 0.36;

    for (let slot = 0; slot < perRow && placed < spectatorCount; slot++) {
      // Deterministic tiny jitter so rows look neatly seated yet organic
      const angle = ((slot + (row % 2) * 0.5) / perRow) * Math.PI * 2 + (Math.random() - 0.5) * 0.004;
      if (isNearAisle(angle)) continue;

      const x = Math.cos(angle) * r * 1.38;
      const z = Math.sin(angle) * r * 0.96;
      const sc = 0.88 + Math.random() * 0.22;
      const phaseOffset = Math.random() * Math.PI * 2;

      const base = placed * 5;
      spectatorBaseData[base] = x;
      spectatorBaseData[base + 1] = y;
      spectatorBaseData[base + 2] = z;
      spectatorBaseData[base + 3] = sc;
      spectatorBaseData[base + 4] = phaseOffset;

      dummy.position.set(x, y, z);
      dummy.lookAt(0, y, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      spectatorTorsoMesh.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(x, y + 0.42 * sc, z);
      dummy.lookAt(0, y + 0.42 * sc, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      spectatorHeadMesh.setMatrixAt(placed, dummy.matrix);

      const pick = Math.random();
      let shirtColor: THREE.Color;
      if (x < -8) {
        shirtColor = pick < 0.62 ? cHome1 : pick < 0.86 ? cHome2 : cNeutral;
      } else if (x > 8) {
        shirtColor = pick < 0.62 ? cAway1 : pick < 0.86 ? cAway2 : cNeutral;
      } else {
        // Mixed neutral/midfield VIP sections
        shirtColor = pick < 0.35 ? cHome1 : pick < 0.7 ? cAway1 : cDarkJacket;
      }
      spectatorTorsoMesh.setColorAt(placed, shirtColor);
      spectatorHeadMesh.setColorAt(placed, skinTones[placed % skinTones.length]);

      if (scarfPlaced < scarfCount && placed % 6 === 0) {
        scarfIndices[scarfPlaced] = placed;
        dummy.position.set(x, y + 0.72 * sc, z);
        dummy.lookAt(0, y + 0.72 * sc, 0);
        dummy.scale.setScalar(sc);
        dummy.updateMatrix();
        spectatorScarfMesh.setMatrixAt(scarfPlaced, dummy.matrix);
        spectatorScarfMesh.setColorAt(scarfPlaced, x < 0 ? cHome2 : cAway2);
        scarfPlaced++;
      }

      placed++;
    }
  }

  // Trim exact instance counts so no uninitialized matrix sits at (0,0,0) on the pitch!
  spectatorTorsoMesh.count = placed;
  spectatorHeadMesh.count = placed;
  spectatorScarfMesh.count = scarfPlaced;

  spectatorTorsoMesh.instanceMatrix.needsUpdate = true;
  spectatorHeadMesh.instanceMatrix.needsUpdate = true;
  spectatorScarfMesh.instanceMatrix.needsUpdate = true;
  if (spectatorTorsoMesh.instanceColor) spectatorTorsoMesh.instanceColor.needsUpdate = true;
  if (spectatorHeadMesh.instanceColor) spectatorHeadMesh.instanceColor.needsUpdate = true;
  if (spectatorScarfMesh.instanceColor) spectatorScarfMesh.instanceColor.needsUpdate = true;

  spectatorTorsoMesh.computeBoundingSphere();
  spectatorHeadMesh.computeBoundingSphere();
  spectatorScarfMesh.computeBoundingSphere();

  group.add(spectatorTorsoMesh, spectatorHeadMesh, spectatorScarfMesh);
  disposables.push(torsoGeo, torsoMat, headGeo, headMat, scarfGeo, scarfMat);

  // 13. Ceremony Center-Circle Flag & Gold World Cup Trophy Plinth
  const ceremonyFlagGroup = new THREE.Group();
  const circleFlagGeo = new THREE.CircleGeometry(7.2, 48);
  circleFlagGeo.rotateX(-Math.PI / 2);
  const circleFlagMat = new THREE.MeshStandardMaterial({
    map: homeFlagTex,
    roughness: 0.75,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const circleFlag = new THREE.Mesh(circleFlagGeo, circleFlagMat);
  circleFlag.position.y = 0.03;
  ceremonyFlagGroup.add(circleFlag);
  group.add(ceremonyFlagGroup);
  disposables.push(circleFlagGeo, circleFlagMat);

  const trophyGroup = new THREE.Group();
  const plinthGeo = new THREE.CylinderGeometry(0.55, 0.65, 1.05, 24);
  const plinthMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.3, metalness: 0.6 });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0.525;
  trophyGroup.add(plinth);

  const cupPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.2, 0.02),
    new THREE.Vector2(0.14, 0.14),
    new THREE.Vector2(0.08, 0.32),
    new THREE.Vector2(0.24, 0.54),
    new THREE.Vector2(0.26, 0.72),
    new THREE.Vector2(0.01, 0.76),
  ];
  const cupGeo = new THREE.LatheGeometry(cupPts, 24);
  const cupMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbbf24,
    metalness: 0.94,
    roughness: 0.14,
    clearcoat: 0.9,
  });
  const cup = new THREE.Mesh(cupGeo, cupMat);
  cup.position.y = 1.05;
  trophyGroup.add(cup);
  trophyGroup.position.set(0, 0, -4.5);
  trophyGroup.visible = false;
  group.add(trophyGroup);
  disposables.push(plinthGeo, plinthMat, cupGeo, cupMat);

  return {
    group,
    adTexture,
    cornerFlags,
    cornerFlagGroups,
    giantFlags,
    goalNets,
    spectatorTorsoMesh,
    spectatorHeadMesh,
    spectatorScarfMesh,
    spectatorBaseData,
    spectatorCount: placed,
    scarfCount: scarfPlaced,
    scarfIndices,
    ceremonyFlagGroup,
    trophyGroup,
    updateScoreboard,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
