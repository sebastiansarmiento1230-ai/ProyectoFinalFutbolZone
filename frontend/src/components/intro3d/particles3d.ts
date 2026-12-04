import * as THREE from "three";

export interface ParticlesHandle {
  group: THREE.Group;
  emitTurfBurst: (pos: THREE.Vector3, dirZ: number, count?: number) => void;
  emitGoalBurst: (pos: THREE.Vector3) => void;
  setCelebrationActive: (active: boolean, center: THREE.Vector3) => void;
  setTrailPosition: (active: boolean, pos: THREE.Vector3) => void;
  update: (dt: number) => void;
}

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

export function createParticlesSystem(maxBudget: number): ParticlesHandle {
  const group = new THREE.Group();

  // 1. Turf & Goal Impact Sparks (pooled Points)
  const sparkPoolSize = Math.max(40, maxBudget);
  const sparkPositions = new Float32Array(sparkPoolSize * 3);
  const sparkColors = new Float32Array(sparkPoolSize * 3);
  const sparks: BurstParticle[] = [];

  for (let i = 0; i < sparkPoolSize; i++) {
    sparkPositions[i * 3 + 1] = -999;
    sparks.push({
      pos: new THREE.Vector3(0, -999, 0),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 1,
    });
  }

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
  sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkColors, 3));

  const sparkMat = new THREE.PointsMaterial({
    size: 0.14,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);

  let sparkCursor = 0;
  const spawnSpark = (
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    color: THREE.Color,
    life: number
  ) => {
    const idx = sparkCursor % sparkPoolSize;
    sparkCursor++;
    const p = sparks[idx];
    p.pos.copy(origin);
    p.vel.copy(vel);
    p.life = life;
    p.maxLife = life;
    sparkColors[idx * 3] = color.r;
    sparkColors[idx * 3 + 1] = color.g;
    sparkColors[idx * 3 + 2] = color.b;
  };

  // 2. Ball Shot Motion Trail
  const trailCount = 24;
  const trailPos = new Float32Array(trailCount * 3);
  const trailCols = new Float32Array(trailCount * 3);
  const trailHistory: THREE.Vector3[] = [];
  for (let i = 0; i < trailCount; i++) {
    trailPos[i * 3 + 1] = -999;
    const t = 1 - i / trailCount;
    trailCols[i * 3] = 0.2 * t;
    trailCols[i * 3 + 1] = 0.9 * t;
    trailCols[i * 3 + 2] = 0.6 * t;
    trailHistory.push(new THREE.Vector3(0, -999, 0));
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute("color", new THREE.BufferAttribute(trailCols, 3));
  const trailMat = new THREE.PointsMaterial({
    size: 0.18,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const trailPoints = new THREE.Points(trailGeo, trailMat);
  trailPoints.frustumCulled = false;
  group.add(trailPoints);

  // 3. 3D Celebration Confetti (InstancedMesh planes)
  const confettiCount = Math.min(120, Math.max(40, maxBudget));
  const confettiGeo = new THREE.PlaneGeometry(0.08, 0.14);
  const confettiMat = new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  const confettiMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, confettiCount);
  confettiMesh.visible = false;
  confettiMesh.frustumCulled = false;

  const palette = [
    new THREE.Color(0x10b981),
    new THREE.Color(0xfacc15),
    new THREE.Color(0x38bdf8),
    new THREE.Color(0xffffff),
    new THREE.Color(0xf97316),
  ];
  const confettiStates: Array<{
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Euler;
    spin: THREE.Vector3;
  }> = [];

  for (let i = 0; i < confettiCount; i++) {
    confettiMesh.setColorAt(i, palette[i % palette.length]);
    confettiStates.push({
      pos: new THREE.Vector3(0, -999, 0),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      spin: new THREE.Vector3(
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 8
      ),
    });
  }
  if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
  group.add(confettiMesh);

  let celebrationActive = false;
  const celebrationCenter = new THREE.Vector3();
  const dummy = new THREE.Object3D();

  const emitTurfBurst = (pos: THREE.Vector3, dirZ: number, count = 8) => {
    const turfColor = new THREE.Color(0x22c55e);
    const soilColor = new THREE.Color(0x166534);
    for (let i = 0; i < count; i++) {
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 1.6,
        1.1 + Math.random() * 1.8,
        -dirZ * (0.8 + Math.random() * 1.6)
      );
      spawnSpark(
        new THREE.Vector3(
          pos.x + (Math.random() - 0.5) * 0.35,
          0.06,
          pos.z + (Math.random() - 0.5) * 0.35
        ),
        vel,
        i % 2 === 0 ? turfColor : soilColor,
        0.45 + Math.random() * 0.3
      );
    }
  };

  const emitGoalBurst = (pos: THREE.Vector3) => {
    const gold = new THREE.Color(0xfacc15);
    const emerald = new THREE.Color(0x34d399);
    const burstTotal = Math.min(48, sparkPoolSize);
    for (let i = 0; i < burstTotal; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const speed = 1.6 + Math.random() * 3.8;
      const vel = new THREE.Vector3(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed + 1.0,
        Math.sin(phi) * Math.sin(theta) * speed * 0.6
      );
      spawnSpark(pos, vel, i % 3 === 0 ? gold : emerald, 0.7 + Math.random() * 0.5);
    }
  };

  const setCelebrationActive = (active: boolean, center: THREE.Vector3) => {
    if (active && !celebrationActive) {
      celebrationCenter.copy(center);
      confettiMesh.visible = true;
      for (const c of confettiStates) {
        c.pos.set(
          center.x + (Math.random() - 0.5) * 5.2,
          2.2 + Math.random() * 3.6,
          center.z + (Math.random() - 0.5) * 4.2
        );
        c.vel.set(
          (Math.random() - 0.5) * 1.4,
          -(1.1 + Math.random() * 1.6),
          (Math.random() - 0.5) * 1.4
        );
      }
    } else if (!active) {
      confettiMesh.visible = false;
    }
    celebrationActive = active;
  };

  const setTrailPosition = (active: boolean, pos: THREE.Vector3) => {
    if (!active) {
      trailPoints.visible = false;
      return;
    }
    trailPoints.visible = true;
    for (let i = trailCount - 1; i > 0; i--) {
      trailHistory[i].copy(trailHistory[i - 1]);
    }
    trailHistory[0].copy(pos);
    for (let i = 0; i < trailCount; i++) {
      trailPos[i * 3] = trailHistory[i].x;
      trailPos[i * 3 + 1] = trailHistory[i].y;
      trailPos[i * 3 + 2] = trailHistory[i].z;
    }
    (trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  };

  const update = (dt: number) => {
    const safeDt = Math.min(dt, 0.05);

    // Update sparks
    let anySpark = false;
    for (let i = 0; i < sparkPoolSize; i++) {
      const p = sparks[i];
      if (p.life > 0) {
        anySpark = true;
        p.life -= safeDt;
        p.vel.y -= 6.5 * safeDt;
        p.pos.addScaledVector(p.vel, safeDt);
        if (p.pos.y < 0.03) {
          p.pos.y = 0.03;
          p.vel.y *= -0.3;
        }
        sparkPositions[i * 3] = p.pos.x;
        sparkPositions[i * 3 + 1] = p.pos.y;
        sparkPositions[i * 3 + 2] = p.pos.z;
      } else {
        sparkPositions[i * 3 + 1] = -999;
      }
    }
    if (anySpark) {
      (sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    (sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;

    // Update confetti
    if (celebrationActive) {
      for (let i = 0; i < confettiCount; i++) {
        const c = confettiStates[i];
        c.pos.addScaledVector(c.vel, safeDt);
        c.pos.x += Math.sin(c.pos.y * 3 + i) * 0.45 * safeDt;
        c.rot.x += c.spin.x * safeDt;
        c.rot.y += c.spin.y * safeDt;
        c.rot.z += c.spin.z * safeDt;

        if (c.pos.y < 0.05) {
          c.pos.set(
            celebrationCenter.x + (Math.random() - 0.5) * 5.2,
            3.8 + Math.random() * 1.5,
            celebrationCenter.z + (Math.random() - 0.5) * 4.2
          );
        }

        dummy.position.copy(c.pos);
        dummy.rotation.copy(c.rot);
        dummy.updateMatrix();
        confettiMesh.setMatrixAt(i, dummy.matrix);
      }
      confettiMesh.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    group,
    emitTurfBurst,
    emitGoalBurst,
    setCelebrationActive,
    setTrailPosition,
    update,
  };
}
