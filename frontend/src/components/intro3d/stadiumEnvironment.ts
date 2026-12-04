import * as THREE from "three";
import type { PBRTextureSet } from "./proceduralTextures";

export interface StadiumHandle {
  group: THREE.Group;
  triggerNetImpact: (worldX: number, worldY: number) => void;
  update: (elapsed: number) => void;
}

interface NetSurface {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  axis: "z" | "y" | "x";
  dir: number;
}

export function createStadiumEnvironment(textures: PBRTextureSet): StadiumHandle {
  const group = new THREE.Group();

  // 1. Outer Arena Apron
  const apronGeo = new THREE.PlaneGeometry(110, 120);
  apronGeo.rotateX(-Math.PI / 2);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x05140d,
    roughness: 0.95,
    metalness: 0.05,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.set(0, -0.02, 2);
  apron.receiveShadow = true;
  group.add(apron);

  // 2. Main Synthetic Pitch (44m x 56m, center at z = 4)
  const pitchGeo = new THREE.PlaneGeometry(44, 56);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: textures.pitchColor,
    bumpMap: textures.pitchBump,
    bumpScale: 0.035,
    roughnessMap: textures.pitchRoughness,
    roughness: 0.88,
    metalness: 0.02,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.position.set(0, 0, 4);
  pitch.receiveShadow = true;
  group.add(pitch);

  // 3. Regulation 3D Goal Frame at z = -18 (7.32m wide x 2.44m high x 2.1m deep)
  const goalZ = -18;
  const halfW = 3.66;
  const goalH = 2.44;
  const goalDepth = 2.1;
  const postRadius = 0.065;

  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.35,
  });

  const makeCylinder = (r: number, len: number) =>
    new THREE.CylinderGeometry(r, r, len, 16);

  // Left & Right front posts
  const postGeo = makeCylinder(postRadius, goalH);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-halfW, goalH / 2, goalZ);
  leftPost.castShadow = true;
  leftPost.receiveShadow = true;

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(halfW, goalH / 2, goalZ);
  rightPost.castShadow = true;
  rightPost.receiveShadow = true;

  // Crossbar
  const crossbarGeo = makeCylinder(postRadius, halfW * 2 + postRadius * 2);
  crossbarGeo.rotateZ(Math.PI / 2);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.position.set(0, goalH, goalZ);
  crossbar.castShadow = true;

  // Back stanchions & base frame
  const sideBarGeo = makeCylinder(0.042, goalDepth);
  sideBarGeo.rotateX(Math.PI / 2);
  const backTopBarGeo = makeCylinder(0.042, halfW * 2);
  backTopBarGeo.rotateZ(Math.PI / 2);
  const backVerticalGeo = makeCylinder(0.042, goalH);

  const goalGroup = new THREE.Group();
  goalGroup.add(leftPost, rightPost, crossbar);

  for (const sx of [-halfW, halfW]) {
    const topSupport = new THREE.Mesh(sideBarGeo, postMat);
    topSupport.position.set(sx, goalH, goalZ - goalDepth / 2);
    topSupport.castShadow = true;

    const bottomSupport = new THREE.Mesh(sideBarGeo, postMat);
    bottomSupport.position.set(sx, 0.04, goalZ - goalDepth / 2);

    const backPost = new THREE.Mesh(backVerticalGeo, postMat);
    backPost.position.set(sx, goalH / 2, goalZ - goalDepth);
    backPost.castShadow = true;

    goalGroup.add(topSupport, bottomSupport, backPost);
  }

  const backTopBar = new THREE.Mesh(backTopBarGeo, postMat);
  backTopBar.position.set(0, goalH, goalZ - goalDepth);
  const backBottomBar = new THREE.Mesh(backTopBarGeo, postMat);
  backBottomBar.position.set(0, 0.04, goalZ - goalDepth);
  goalGroup.add(backTopBar, backBottomBar);

  // 4. Deformable 3D Goal Net
  const netMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    alphaMap: textures.netAlpha,
    transparent: true,
    opacity: 0.92,
    alphaTest: 0.15,
    side: THREE.DoubleSide,
    roughness: 0.65,
    metalness: 0.05,
  });

  const netSurfaces: NetSurface[] = [];

  const addNetPanel = (
    w: number,
    h: number,
    segW: number,
    segH: number,
    pos: [number, number, number],
    rot: [number, number, number],
    axis: "z" | "y" | "x",
    dir: number
  ) => {
    const geo = new THREE.PlaneGeometry(w, h, segW, segH);
    const mesh = new THREE.Mesh(geo, netMat);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    goalGroup.add(mesh);
    netSurfaces.push({
      mesh,
      basePositions: new Float32Array(geo.attributes.position.array),
      axis,
      dir,
    });
  };

  // Back net
  addNetPanel(
    halfW * 2,
    goalH,
    28,
    14,
    [0, goalH / 2, goalZ - goalDepth],
    [0, 0, 0],
    "z",
    -1
  );
  // Top net
  addNetPanel(
    halfW * 2,
    goalDepth,
    24,
    10,
    [0, goalH, goalZ - goalDepth / 2],
    [Math.PI / 2, 0, 0],
    "y",
    1
  );
  // Left & Right side nets
  addNetPanel(
    goalDepth,
    goalH,
    10,
    12,
    [-halfW, goalH / 2, goalZ - goalDepth / 2],
    [0, Math.PI / 2, 0],
    "x",
    -1
  );
  addNetPanel(
    goalDepth,
    goalH,
    10,
    12,
    [halfW, goalH / 2, goalZ - goalDepth / 2],
    [0, -Math.PI / 2, 0],
    "x",
    1
  );

  group.add(goalGroup);

  // 5. Perimeter LED Ad Boards
  const ledMat = new THREE.MeshStandardMaterial({
    map: textures.ledBanner,
    emissiveMap: textures.ledBanner,
    emissive: new THREE.Color(0x10b981),
    emissiveIntensity: 0.7,
    roughness: 0.4,
  });

  const backBoardGeo = new THREE.BoxGeometry(38, 1.0, 0.25);
  const backBoard = new THREE.Mesh(backBoardGeo, ledMat);
  backBoard.position.set(0, 0.5, -22.5);
  group.add(backBoard);

  const sideBoardGeo = new THREE.BoxGeometry(0.25, 1.0, 44);
  const leftBoard = new THREE.Mesh(sideBoardGeo, ledMat);
  leftBoard.position.set(-20.5, 0.5, 0);
  const rightBoard = new THREE.Mesh(sideBoardGeo, ledMat);
  rightBoard.position.set(20.5, 0.5, 0);
  group.add(leftBoard, rightBoard);

  // 6. Tiered Stadium Grandstands (depth silhouette + warm accent strips)
  const standMat = new THREE.MeshStandardMaterial({
    color: 0x071310,
    roughness: 0.9,
    metalness: 0.1,
  });
  const tierColors = [0x091a14, 0x0b221a, 0x0d291f];
  for (let t = 0; t < 3; t++) {
    const tierMat = t === 0 ? standMat : new THREE.MeshStandardMaterial({
      color: tierColors[t],
      roughness: 0.85,
    });
    const backTier = new THREE.Mesh(new THREE.BoxGeometry(56, 2.6, 4), tierMat);
    backTier.position.set(0, 1.3 + t * 2.5, -26.5 - t * 3.8);
    group.add(backTier);

    for (const sx of [-1, 1]) {
      const sideTier = new THREE.Mesh(new THREE.BoxGeometry(4, 2.6, 56), tierMat);
      sideTier.position.set(sx * (25 + t * 3.8), 1.3 + t * 2.5, 0);
      group.add(sideTier);
    }
  }

  // Crowd camera flash points in the stands
  const flashCount = 70;
  const flashPositions = new Float32Array(flashCount * 3);
  const flashPhases = new Float32Array(flashCount);
  for (let i = 0; i < flashCount; i++) {
    const onBack = i % 2 === 0;
    if (onBack) {
      flashPositions[i * 3] = (Math.random() - 0.5) * 46;
      flashPositions[i * 3 + 1] = 2.0 + Math.random() * 6.5;
      flashPositions[i * 3 + 2] = -25.5 - Math.random() * 9.0;
    } else {
      const side = Math.random() > 0.5 ? 1 : -1;
      flashPositions[i * 3] = side * (24 + Math.random() * 9);
      flashPositions[i * 3 + 1] = 2.0 + Math.random() * 6.5;
      flashPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    flashPhases[i] = Math.random() * 10;
  }
  const flashGeo = new THREE.BufferGeometry();
  flashGeo.setAttribute("position", new THREE.BufferAttribute(flashPositions, 3));
  const flashMat = new THREE.PointsMaterial({
    color: 0xe2e8f0,
    size: 0.32,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const crowdFlashes = new THREE.Points(flashGeo, flashMat);
  group.add(crowdFlashes);

  // 7. Four Corner Stadium Floodlight Towers + Volumetric Light Cones
  const towerPoleMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.7,
    roughness: 0.35,
  });
  const floodPanelMat = new THREE.MeshBasicMaterial({
    color: 0xeafff6,
  });
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const towerCoords: Array<[number, number]> = [
    [-24, -24],
    [24, -24],
    [-24, 18],
    [24, 18],
  ];

  for (const [tx, tz] of towerCoords) {
    const tower = new THREE.Group();
    tower.position.set(tx, 0, tz);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 18, 10), towerPoleMat);
    mast.position.y = 9;
    tower.add(mast);

    const head = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.4, 0.6), floodPanelMat);
    head.position.set(0, 18.2, 0);
    head.lookAt(0, 0, -6);
    tower.add(head);

    // Subtle volumetric cone pointing toward penalty box
    const coneGeo = new THREE.ConeGeometry(7.5, 24, 18, 1, true);
    coneGeo.translate(0, -12, 0);
    coneGeo.rotateX(Math.PI / 2);
    const beam = new THREE.Mesh(coneGeo, beamMat);
    beam.position.set(0, 18.0, 0);
    beam.lookAt(-tx, 0, -6 - tz);
    tower.add(beam);

    group.add(tower);
  }

  // Net Impact Physics State
  let impactTime = -1;
  const impactPoint = new THREE.Vector3(2.6, 2.0, goalZ - goalDepth);

  const triggerNetImpact = (worldX: number, worldY: number) => {
    impactTime = performance.now() / 1000;
    impactPoint.set(worldX, worldY, goalZ - goalDepth);
  };

  const tempWorld = new THREE.Vector3();
  const update = (elapsed: number) => {
    // Scroll perimeter LED banner gently
    textures.ledBanner.offset.x = (elapsed * 0.06) % 1;

    // Twinkle crowd flashes subtly
    flashMat.opacity = 0.35 + 0.25 * Math.abs(Math.sin(elapsed * 3.1));

    // Deformable 3D Net Ripple after ball strikes top corner
    if (impactTime > 0) {
      const dt = performance.now() / 1000 - impactTime;
      if (dt < 2.2) {
        const decay = Math.exp(-dt * 2.4);
        const wave = Math.sin(dt * 26) * decay;
        const push = Math.sin(Math.min(1, dt / 0.16) * Math.PI * 0.5) * decay;

        for (const surf of netSurfaces) {
          const attr = surf.mesh.geometry.attributes.position as THREE.BufferAttribute;
          const arr = attr.array as Float32Array;
          const base = surf.basePositions;

          for (let i = 0; i < attr.count; i++) {
            const bx = base[i * 3];
            const by = base[i * 3 + 1];
            const bz = base[i * 3 + 2];

            tempWorld.set(bx, by, bz).applyMatrix4(surf.mesh.matrixWorld);
            const dist = tempWorld.distanceTo(impactPoint);
            const falloff = Math.exp(-dist * 0.65);

            // Keep edges anchored near goalposts / ground
            const edgePin =
              surf.axis === "z"
                ? Math.sin(((bx + halfW) / (halfW * 2)) * Math.PI) *
                  Math.sin(((by + goalH / 2) / goalH) * Math.PI)
                : 0.65;

            const disp = (0.42 * push + 0.16 * wave) * falloff * Math.max(0.15, edgePin);
            if (surf.axis === "z") {
              arr[i * 3 + 2] = bz + surf.dir * disp;
            } else if (surf.axis === "y") {
              arr[i * 3 + 1] = by + surf.dir * disp * 0.6;
            } else {
              arr[i * 3] = bx + surf.dir * disp * 0.65;
            }
          }
          attr.needsUpdate = true;
        }
      }
    }
  };

  return {
    group,
    triggerNetImpact,
    update,
  };
}
