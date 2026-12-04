import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { PBRTextureSet } from "./proceduralTextures";

export type StrikerActionName = "idle" | "run" | "kick" | "celebrate";
export type KeeperActionName = "ready" | "dive" | "react";

export interface CharactersHandle {
  strikerRoot: THREE.Group;
  keeperRoot: THREE.Group;
  ballGroup: THREE.Group;
  ballMesh: THREE.Mesh;
  setStrikerAnim: (name: StrikerActionName, fadeSec?: number) => void;
  setKeeperAnim: (name: KeeperActionName, progress?: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

const BONE_MAP: Record<string, string> = {
  Root: "Root",
  Hips: "Body",
  Abdomen: "Abdomen",
  Torso: "Torso",
  Chest: "Chest",
  Neck: "Neck",
  Head: "Head",
  ShoulderL: "ShoulderL",
  UpperArmL: "UpperArmL",
  LowerArmL: "LowerArmL",
  HandL: "HandL",
  ShoulderR: "ShoulderR",
  UpperArmR: "UpperArmR",
  LowerArmR: "LowerArmR",
  HandR: "HandR",
  UpperLegL: "UpperLegL",
  LowerLegL: "LowerLegL",
  FootL: "FootL",
  UpperLegR: "UpperLegR",
  LowerLegR: "LowerLegR",
  FootR: "FootR",
};

function findFirstSkinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh | null {
  let found: THREE.SkinnedMesh | null = null;
  root.traverse((obj) => {
    if (!found && (obj as THREE.SkinnedMesh).isSkinnedMesh) {
      found = obj as THREE.SkinnedMesh;
    }
  });
  return found;
}

function retargetCleanClip(
  targetMesh: THREE.SkinnedMesh,
  sourceMesh: THREE.SkinnedMesh,
  clip: THREE.AnimationClip,
  clipName: string
): THREE.AnimationClip {
  // Save rest pose because SkeletonUtils.retargetClip mutates target bones' scale/position
  // when CharacterArmature carries a 100x FBX unit scale.
  const bones = targetMesh.skeleton.bones;
  const savedPose = bones.map((b) => ({
    p: b.position.clone(),
    q: b.quaternion.clone(),
    s: b.scale.clone(),
  }));

  targetMesh.skeleton.pose();
  sourceMesh.skeleton.pose();

  const retargeted = SkeletonUtils.retargetClip(targetMesh, sourceMesh, clip, {
    names: BONE_MAP,
    hip: "Body",
    preserveBoneMatrix: true,
  });

  // Restore exact original bone positions, rotations, and 1.0 local scales
  bones.forEach((b, i) => {
    b.position.copy(savedPose[i].p);
    b.quaternion.copy(savedPose[i].q);
    b.scale.copy(savedPose[i].s);
  });

  // Keep only quaternion tracks and strip `.bones[...]` prefix so AnimationMixer(modelGroup)
  // binds directly to the shared Bone nodes across all SkinnedMeshes (Body, Legs, Feet, Head).
  const cleanTracks = retargeted.tracks
    .filter((t) => !t.name.endsWith(".position"))
    .map((t) => {
      t.name = t.name.replace(/^\.bones\[([^\]]+)\]/, "$1");
      return t;
    });
  return new THREE.AnimationClip(clipName, retargeted.duration, cleanTracks);
}

function attachJerseyAccessories(
  root: THREE.Object3D,
  textures: PBRTextureSet,
  isKeeper: boolean
): THREE.Object3D[] {
  const created: THREE.Object3D[] = [];
  const torso = root.getObjectByName("Torso");
  const chest = root.getObjectByName("Chest");

  // Note: inside CharacterArmature (scale 100), local bone units are ~0.01x meters
  if (torso) {
    const numGeo = new THREE.PlaneGeometry(0.0024, 0.0024);
    const numMat = new THREE.MeshBasicMaterial({
      map: isKeeper ? textures.keeperBackNumber : textures.strikerBackNumber,
      transparent: true,
      alphaTest: 0.1,
      side: THREE.DoubleSide,
    });
    const backNum = new THREE.Mesh(numGeo, numMat);
    // Back of torso (-Z in world)
    backNum.position.set(0, 0.0006, -0.00162);
    backNum.rotation.y = Math.PI;
    torso.add(backNum);
    created.push(backNum);
  }

  if (chest && !isKeeper) {
    const crestGeo = new THREE.PlaneGeometry(0.0009, 0.0009);
    const crestMat = new THREE.MeshBasicMaterial({
      map: textures.clubCrest,
      transparent: true,
      alphaTest: 0.1,
    });
    const crest = new THREE.Mesh(crestGeo, crestMat);
    crest.position.set(0.00085, 0.0003, 0.0016);
    chest.add(crest);
    created.push(crest);
  }

  // Add athletic soccer socks sleeves on LowerLegL & LowerLegR for striker
  if (!isKeeper) {
    const sockMat = new THREE.MeshStandardMaterial({
      color: 0x059669,
      roughness: 0.78,
      bumpMap: textures.fabricBump,
      bumpScale: 0.006,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.75,
    });

    for (const legName of ["LowerLegL", "LowerLegR"]) {
      const leg = root.getObjectByName(legName);
      if (leg) {
        const sockGeo = new THREE.CylinderGeometry(0.00066, 0.00052, 0.0028, 12);
        const sock = new THREE.Mesh(sockGeo, sockMat);
        sock.position.set(0, 0.0027, 0);
        sock.castShadow = true;
        leg.add(sock);

        const cuffGeo = new THREE.CylinderGeometry(0.00069, 0.00067, 0.00036, 12);
        const cuff = new THREE.Mesh(cuffGeo, cuffMat);
        cuff.position.set(0, 0.0013, 0);
        leg.add(cuff);

        created.push(sock, cuff);
      }
    }
  } else {
    // Sculpted 3D goalkeeper gloves on HandL and HandR
    const gloveOuterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.48,
      metalness: 0.1,
    });
    const glovePalmMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.65,
    });

    for (const handName of ["HandL", "HandR"]) {
      const hand = root.getObjectByName(handName);
      if (hand) {
        const gloveGeo = new THREE.BoxGeometry(0.00095, 0.0015, 0.00055);
        const glove = new THREE.Mesh(gloveGeo, gloveOuterMat);
        glove.position.set(0, 0.0007, 0);
        glove.castShadow = true;
        hand.add(glove);

        const palmGeo = new THREE.BoxGeometry(0.00086, 0.0013, 0.00022);
        const palm = new THREE.Mesh(palmGeo, glovePalmMat);
        palm.position.set(0, 0.0007, 0.00028);
        hand.add(palm);

        created.push(glove, palm);
      }
    }
  }

  return created;
}

function customizeCharacterMaterials(
  scene: THREE.Object3D,
  textures: PBRTextureSet,
  isKeeper: boolean
): void {
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      mesh.frustumCulled = false;
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      const std = mat as THREE.MeshStandardMaterial;
      if (!std || !std.isMeshStandardMaterial) continue;

      const matName = std.name || "";
      const meshName = mesh.name || "";

      if (matName === "Skin" || matName === "Skin_Darker") {
        std.roughness = 0.62;
        std.metalness = 0.02;
      } else if (matName === "Hair" || matName === "Eyebrows") {
        std.roughness = 0.48;
        std.metalness = 0.05;
      } else if (matName === "Eye") {
        std.roughness = 0.15;
        std.metalness = 0.05;
      } else if (meshName.includes("Body")) {
        // Jersey
        std.color.set(isKeeper ? 0xea580c : 0x059669);
        std.roughness = 0.72;
        std.metalness = 0.05;
        std.bumpMap = textures.fabricBump;
        std.bumpScale = 0.012;
      } else if (meshName.includes("Legs")) {
        // Shorts / Keeper Pants
        std.color.set(isKeeper ? 0x0f172a : 0x042f1f);
        std.roughness = 0.76;
        std.metalness = 0.04;
        std.bumpMap = textures.fabricBump;
        std.bumpScale = 0.01;
      } else if (meshName.includes("Feet")) {
        // Football cleats
        if (matName === "White") {
          std.color.set(isKeeper ? 0x38bdf8 : 0x34d399);
          std.roughness = 0.35;
          std.metalness = 0.2;
        } else {
          std.color.set(0x0f172a);
          std.roughness = 0.32;
          std.metalness = 0.18;
        }
      }
    }
  });
}

export async function loadCharactersAndBall(
  textures: PBRTextureSet,
  onProgress?: (pct: number) => void
): Promise<CharactersHandle> {
  const loader = new GLTFLoader();
  const base = import.meta.env.BASE_URL || "./";
  const resolveUrl = (file: string) =>
    `${base.endsWith("/") ? base : base + "/"}models/${file}`;

  let strikerDone = false;
  let keeperDone = false;
  let animDone = false;
  const emitProgress = () => {
    if (!onProgress) return;
    const count = Number(strikerDone) + Number(keeperDone) + Number(animDone);
    onProgress(Math.round((count / 3) * 100));
  };

  const [strikerGltf, keeperGltf, animGltf] = await Promise.all([
    loader.loadAsync(resolveUrl("striker.glb")).then((g) => {
      strikerDone = true;
      emitProgress();
      return g;
    }),
    loader.loadAsync(resolveUrl("goalkeeper.glb")).then((g) => {
      keeperDone = true;
      emitProgress();
      return g;
    }),
    loader.loadAsync(resolveUrl("animations.glb")).then((g) => {
      animDone = true;
      emitProgress();
      return g;
    }),
  ]);

  const strikerRoot = new THREE.Group();
  const strikerModel = strikerGltf.scene;
  strikerRoot.add(strikerModel);

  const keeperRoot = new THREE.Group();
  const keeperModel = keeperGltf.scene;
  keeperRoot.add(keeperModel);

  customizeCharacterMaterials(strikerModel, textures, false);
  customizeCharacterMaterials(keeperModel, textures, true);

  const extraAccessories = [
    ...attachJerseyAccessories(strikerModel, textures, false),
    ...attachJerseyAccessories(keeperModel, textures, true),
  ];

  strikerModel.updateMatrixWorld(true);
  keeperModel.updateMatrixWorld(true);
  animGltf.scene.updateMatrixWorld(true);

  const strikerMesh = findFirstSkinnedMesh(strikerModel)!;
  const keeperMesh = findFirstSkinnedMesh(keeperModel)!;
  const animSourceMesh = findFirstSkinnedMesh(animGltf.scene)!;

  const findClip = (suffix: string) =>
    animGltf.animations.find((a) => a.name.endsWith(suffix)) || animGltf.animations[0];

  const idleSrc = findClip("|Idle_Neutral");
  const runSrc = findClip("|Run");
  const kickSrc = findClip("|Kick_Right");
  const waveSrc = findClip("|Wave");
  const hitSrc = findClip("|HitRecieve");

  // Striker AnimationMixer
  const strikerMixer = new THREE.AnimationMixer(strikerModel);
  const strikerActions: Record<StrikerActionName, THREE.AnimationAction> = {
    idle: strikerMixer.clipAction(retargetCleanClip(strikerMesh, animSourceMesh, idleSrc, "idle")),
    run: strikerMixer.clipAction(retargetCleanClip(strikerMesh, animSourceMesh, runSrc, "run")),
    kick: strikerMixer.clipAction(retargetCleanClip(strikerMesh, animSourceMesh, kickSrc, "kick")),
    celebrate: strikerMixer.clipAction(
      retargetCleanClip(strikerMesh, animSourceMesh, waveSrc, "celebrate")
    ),
  };

  strikerActions.kick.setLoop(THREE.LoopOnce, 1);
  strikerActions.kick.clampWhenFinished = true;
  strikerActions.kick.timeScale = 1.15;
  strikerActions.run.timeScale = 1.25;
  strikerActions.celebrate.timeScale = 1.1;

  let currentStriker: StrikerActionName = "idle";
  strikerActions.idle.play();

  const setStrikerAnim = (name: StrikerActionName, fadeSec = 0.22) => {
    if (name === currentStriker) return;
    const prev = strikerActions[currentStriker];
    const next = strikerActions[name];
    next.reset();
    next.setEffectiveTimeScale(name === "run" ? 1.25 : name === "kick" ? 1.15 : 1);
    next.setEffectiveWeight(1);
    next.play();
    prev.crossFadeTo(next, fadeSec, true);
    currentStriker = name;
  };

  // Goalkeeper AnimationMixer + Procedural Acrobatic Dive Pose Layer
  const keeperMixer = new THREE.AnimationMixer(keeperModel);
  const keeperIdle = keeperMixer.clipAction(
    retargetCleanClip(keeperMesh, animSourceMesh, idleSrc, "keeper_idle")
  );
  const keeperReact = keeperMixer.clipAction(
    retargetCleanClip(keeperMesh, animSourceMesh, hitSrc, "keeper_react")
  );
  keeperReact.setLoop(THREE.LoopOnce, 1);
  keeperReact.clampWhenFinished = true;
  keeperIdle.play();

  // Grab keeper bones for athletic ready crouch & full-extension airborne dive
  const kHips = keeperModel.getObjectByName("Hips");
  const kTorso = keeperModel.getObjectByName("Torso");
  const kUpperArmL = keeperModel.getObjectByName("UpperArmL");
  const kUpperArmR = keeperModel.getObjectByName("UpperArmR");
  const kLowerArmL = keeperModel.getObjectByName("LowerArmL");
  const kLowerArmR = keeperModel.getObjectByName("LowerArmR");
  const kUpperLegL = keeperModel.getObjectByName("UpperLegL");
  const kUpperLegR = keeperModel.getObjectByName("UpperLegR");
  const kLowerLegL = keeperModel.getObjectByName("LowerLegL");
  const kLowerLegR = keeperModel.getObjectByName("LowerLegR");

  let keeperState: KeeperActionName = "ready";
  let diveAmount = 0;

  const setKeeperAnim = (name: KeeperActionName, progress = 0) => {
    if (name === "react" && keeperState !== "react") {
      keeperReact.reset();
      keeperReact.play();
      keeperIdle.crossFadeTo(keeperReact, 0.2, true);
    } else if (name === "ready" && keeperState !== "ready") {
      keeperIdle.reset();
      keeperIdle.play();
    }
    keeperState = name;
    diveAmount = name === "dive" ? THREE.MathUtils.clamp(progress, 0, 1) : 0;
  };

  // 3. Pro 3D Soccer Ball
  const ballGroup = new THREE.Group();
  const ballGeo = new THREE.SphereGeometry(0.115, 48, 48);
  const ballMat = new THREE.MeshStandardMaterial({
    map: textures.ballColor,
    bumpMap: textures.ballBump,
    bumpScale: 0.008,
    roughnessMap: textures.ballRoughness,
    roughness: 0.36,
    metalness: 0.04,
  });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  ballGroup.add(ballMesh);

  const update = (dt: number) => {
    const safeDt = Math.min(dt, 0.05);
    strikerMixer.update(safeDt);
    keeperMixer.update(safeDt);

    // Apply athletic crouch or acrobatic diving stretch to Goalkeeper skeleton after mixer update
    if (keeperState === "ready") {
      if (kTorso) kTorso.rotation.x += 0.22;
      if (kUpperArmL) {
        kUpperArmL.rotation.z += 0.42;
        kUpperArmL.rotation.x -= 0.35;
      }
      if (kUpperArmR) {
        kUpperArmR.rotation.z -= 0.42;
        kUpperArmR.rotation.x -= 0.35;
      }
      if (kLowerArmL) kLowerArmL.rotation.x -= 0.75;
      if (kLowerArmR) kLowerArmR.rotation.x -= 0.75;
      if (kUpperLegL) kUpperLegL.rotation.x -= 0.28;
      if (kUpperLegR) kUpperLegR.rotation.x -= 0.28;
      if (kLowerLegL) kLowerLegL.rotation.x += 0.48;
      if (kLowerLegR) kLowerLegR.rotation.x += 0.48;
    } else if (keeperState === "dive") {
      const s = Math.sin(diveAmount * Math.PI * 0.5);
      // Full lateral-upward body lean and outstretched gloved arms reaching top right corner
      if (kHips) {
        kHips.rotation.z -= 1.28 * s;
        kHips.rotation.x += 0.14 * s;
      }
      if (kTorso) {
        kTorso.rotation.z -= 0.22 * s;
      }
      if (kUpperArmL) {
        kUpperArmL.rotation.x -= 1.55 * s;
        kUpperArmL.rotation.z += 0.35 * s;
      }
      if (kUpperArmR) {
        kUpperArmR.rotation.x -= 1.65 * s;
        kUpperArmR.rotation.z -= 0.25 * s;
      }
      if (kLowerArmL) kLowerArmL.rotation.x -= 0.12 * s;
      if (kLowerArmR) kLowerArmR.rotation.x -= 0.08 * s;
      if (kUpperLegL) kUpperLegL.rotation.x -= 0.2 * s;
      if (kLowerLegL) kLowerLegL.rotation.x += 0.35 * s;
      if (kUpperLegR) kUpperLegR.rotation.x += 0.12 * s;
    }
  };

  const dispose = () => {
    strikerMixer.stopAllAction();
    keeperMixer.stopAllAction();
    for (const root of [strikerModel, keeperModel, ballGroup]) {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m && typeof m.dispose === "function") m.dispose();
          }
        }
      });
    }
    for (const acc of extraAccessories) {
      acc.removeFromParent();
    }
  };

  return {
    strikerRoot,
    keeperRoot,
    ballGroup,
    ballMesh,
    setStrikerAnim,
    setKeeperAnim,
    update,
    dispose,
  };
}
