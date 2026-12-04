import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import gsap from "gsap";
import {
  computeClampedDpr,
  detectQualityConfig,
  FPSAdaptiveMonitor,
  type QualityConfig,
} from "./qualityManager";
import { createProceduralTextureSet } from "./proceduralTextures";
import { createStadiumEnvironment } from "./stadiumEnvironment";
import { loadCharactersAndBall } from "./characters3d";
import { createParticlesSystem } from "./particles3d";

export interface CinematicCallbacks {
  onSceneChange: (scene: 1 | 2 | 3 | 4 | 5 | 6, message: string) => void;
  onProgress: (pct: number) => void;
  onLoadProgress?: (pct: number) => void;
  onGoalImpact: () => void;
  onReady: (tier: string) => void;
  onComplete: () => void;
  onError: (err: unknown) => void;
}

export interface CinematicEngineHandle {
  dispose: () => void;
  skip: () => void;
}

export function startCinematicEngine(
  container: HTMLElement,
  nombreUsuario: string,
  callbacks: CinematicCallbacks
): CinematicEngineHandle {
  let disposed = false;
  let rafId = 0;
  let timeline: gsap.core.Timeline | null = null;
  let resizeObserver: ResizeObserver | null = null;

  const width = Math.max(320, container.clientWidth || window.innerWidth);
  const height = Math.max(240, container.clientHeight || window.innerHeight);
  const quality: QualityConfig = detectQualityConfig(width, height);

  // 1. WebGLRenderer setup with adaptive DPR (supports up to 4K) & ACES filmic tone mapping
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: quality.antialias,
      powerPreference: "high-performance",
      alpha: false,
    });
  } catch (err) {
    callbacks.onError(err);
    return { dispose: () => {}, skip: callbacks.onComplete };
  }

  let effectiveDpr = computeClampedDpr(width, height, quality.dpr, quality.maxRenderPixels);
  renderer.setPixelRatio(effectiveDpr);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";
  container.appendChild(renderer.domElement);

  // 2. Scene, Sky/Fog & Stadium Ambient Lighting
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03110b);
  scene.fog = new THREE.FogExp2(0x041910, 0.013);

  // 3. Camera
  const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 140);
  const camPos = new THREE.Vector3(2.8, 1.35, 7.6);
  const camTarget = new THREE.Vector3(0, 1.0, 4.4);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);

  // 4. Cinematic Stadium Lighting
  const hemiLight = new THREE.HemisphereLight(0xcffafe, 0x052e16, 1.05);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight(0xa7f3d0, 0.85);
  fillLight.position.set(-14, 14, 16);
  scene.add(fillLight);

  const keyFloodLight = new THREE.DirectionalLight(0xf8fafc, 2.35);
  keyFloodLight.position.set(16, 22, 12);
  keyFloodLight.castShadow = true;
  keyFloodLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  keyFloodLight.shadow.camera.near = 2;
  keyFloodLight.shadow.camera.far = 65;
  keyFloodLight.shadow.camera.left = -18;
  keyFloodLight.shadow.camera.right = 18;
  keyFloodLight.shadow.camera.top = 18;
  keyFloodLight.shadow.camera.bottom = -24;
  keyFloodLight.shadow.bias = -0.0005;
  keyFloodLight.shadow.normalBias = 0.02;
  scene.add(keyFloodLight);

  const rimLight = new THREE.DirectionalLight(0x34d399, 1.25);
  rimLight.position.set(-14, 12, -22);
  scene.add(rimLight);

  // Hero spotlight for celebration
  const celebrationSpot = new THREE.SpotLight(0xfde68a, 0, 18, Math.PI / 5, 0.55, 1.2);
  celebrationSpot.position.set(0, 8.5, -5.5);
  celebrationSpot.target.position.set(0, 1.0, -9.0);
  scene.add(celebrationSpot, celebrationSpot.target);

  // 5. Post-Processing Pipeline (Bloom on high/ultra tiers)
  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (quality.bloomEnabled) {
    composer = new EffectComposer(renderer);
    composer.setPixelRatio(effectiveDpr);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.26, 0.42, 0.92);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  // 6. Procedural PBR Textures, Stadium & Particles
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures = createProceduralTextureSet(quality.textureSize, maxAniso);
  const stadium = createStadiumEnvironment(textures);
  scene.add(stadium.group);

  const particles = createParticlesSystem(quality.particleCount);
  scene.add(particles.group);

  // 7. Resize Handling
  const handleResize = () => {
    if (disposed) return;
    const w = Math.max(320, container.clientWidth || window.innerWidth);
    const h = Math.max(240, container.clientHeight || window.innerHeight);
    effectiveDpr = computeClampedDpr(w, h, quality.dpr, quality.maxRenderPixels);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(effectiveDpr);
    renderer.setSize(w, h, false);
    if (composer) {
      composer.setPixelRatio(effectiveDpr);
      composer.setSize(w, h);
    }
    if (bloomPass) {
      bloomPass.resolution.set(w, h);
    }
  };

  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);
  }
  window.addEventListener("resize", handleResize);

  const fpsMonitor = new FPSAdaptiveMonitor();
  let charsHandle: Awaited<ReturnType<typeof loadCharactersAndBall>> | null = null;

  // Dynamic motion state interpolated by GSAP
  const state = {
    strikerX: 0,
    strikerY: 0,
    strikerZ: 5.0,
    strikerRotY: Math.PI, // Facing -Z (toward goal)
    keeperX: 0,
    keeperY: 0,
    keeperZ: -17.3,
    keeperRotY: 0, // Facing +Z (toward striker)
    diveProgress: 0,
    ballX: 0.22,
    ballY: 0.115,
    ballZ: 4.45,
    ballSpinSpeed: 0,
    ballCurveSpin: 0,
    trailActive: false,
    fov: 42,
    shake: 0,
    progress: 12,
    spotIntensity: 0,
  };

  const prevBallPos = new THREE.Vector3(state.ballX, state.ballY, state.ballZ);
  let lastTurfEmit = 0;
  let isSprinting = false;
  let isDiving = false;

  // 8. Load 3D GLB Models & Launch Synchronized Timeline
  loadCharactersAndBall(textures, callbacks.onLoadProgress)
    .then((chars) => {
      if (disposed) {
        chars.dispose();
        return;
      }
      charsHandle = chars;
      scene.add(chars.strikerRoot, chars.keeperRoot, chars.ballGroup);

      chars.strikerRoot.position.set(state.strikerX, state.strikerY, state.strikerZ);
      chars.strikerRoot.rotation.y = state.strikerRotY;
      chars.keeperRoot.position.set(state.keeperX, state.keeperY, state.keeperZ);
      chars.keeperRoot.rotation.y = state.keeperRotY;
      chars.ballGroup.position.set(state.ballX, state.ballY, state.ballZ);

      callbacks.onReady(quality.tier);
      callbacks.onSceneChange(1, "¡Salto al terreno de juego!");

      timeline = gsap.timeline({
        onUpdate: () => {
          callbacks.onProgress(Math.round(state.progress));
        },
      });

      // ── ESCENA 1 (0.0s -> 1.5s): Aparición del jugador con el balón ──
      timeline
        .to(state, { progress: 24, duration: 1.5, ease: "none" }, 0)
        .to(camPos, { x: 2.1, y: 1.42, z: 6.1, duration: 1.5, ease: "power1.inOut" }, 0)
        .to(camTarget, { x: 0.05, y: 1.0, z: 4.3, duration: 1.5, ease: "power1.inOut" }, 0);

      // ── ESCENA 2 (1.5s -> 3.4s): Inicio de la carrera y conducción hacia la portería ──
      timeline
        .call(
          () => {
            if (disposed) return;
            isSprinting = true;
            chars.setStrikerAnim("run", 0.18);
            callbacks.onSceneChange(2, "Aceleración y conducción del balón hacia el área rival...");
          },
          undefined,
          1.5
        )
        .to(state, { progress: 48, duration: 1.9, ease: "none" }, 1.5)
        .to(state, { strikerZ: -6.2, duration: 1.9, ease: "power1.inOut" }, 1.5)
        .to(state, { ballZ: -7.1, ballX: 0.18, duration: 1.9, ease: "power1.inOut" }, 1.5)
        // Subtle dribble bounces
        .to(state, { ballY: 0.22, duration: 0.22, yoyo: true, repeat: 5, ease: "power1.out" }, 1.65)
        // Lateral tracking camera
        .to(camPos, { x: 4.3, y: 1.58, z: 2.5, duration: 0.35, ease: "power2.out" }, 1.5)
        .to(camPos, { x: 4.1, y: 1.75, z: -7.6, duration: 1.55, ease: "power1.inOut" }, 1.85)
        .to(camTarget, { x: 0, y: 0.95, z: -6.8, duration: 1.9, ease: "power1.inOut" }, 1.5);

      // ── ESCENA 3 (3.4s -> 4.9s): Cámara detrás del jugador, preparación y disparo ──
      timeline
        .call(
          () => {
            if (disposed) return;
            isSprinting = false;
            chars.setStrikerAnim("kick", 0.14);
            callbacks.onSceneChange(
              3,
              "¡Cámara en perspectiva 3D! Carga y disparo potente al ángulo..."
            );
          },
          undefined,
          3.4
        )
        .to(state, { progress: 68, duration: 1.5, ease: "none" }, 3.4)
        // Striker plants and finishes stride
        .to(state, { strikerZ: -7.55, duration: 0.55, ease: "power2.out" }, 3.4)
        .to(state, { ballZ: -7.95, ballX: 0.14, ballY: 0.115, duration: 0.55, ease: "power2.out" }, 3.4)
        // Camera whips smoothly behind striker's shoulder facing the goal
        .to(camPos, { x: -1.15, y: 1.82, z: -4.2, duration: 0.45, ease: "power3.out" }, 3.4)
        .to(camTarget, { x: 0.45, y: 1.2, z: -15.5, duration: 0.45, ease: "power3.out" }, 3.4)
        .to(camPos, { x: -0.75, y: 1.65, z: -6.0, duration: 1.0, ease: "power1.out" }, 3.85)
        .to(camTarget, { x: 1.1, y: 1.45, z: -17.8, duration: 1.0, ease: "power1.out" }, 3.85)
        // Kick impact at 3.96s!
        .call(
          () => {
            if (disposed) return;
            state.trailActive = true;
            state.shake = 0.08;
            particles.emitTurfBurst(new THREE.Vector3(state.strikerX, 0, state.strikerZ - 0.3), -1, 14);
          },
          undefined,
          3.96
        )
        .to(state, { fov: 48, duration: 0.18, ease: "power2.out" }, 3.96)
        .to(state, { fov: 43, duration: 0.55, ease: "power2.out" }, 4.14)
        // Ball shoots toward upper-right corner ("escuadra")
        .to(
          state,
          {
            ballZ: -18.75,
            duration: 1.46,
            ease: "power1.out",
          },
          3.96
        )
        .to(
          state,
          {
            ballX: 2.72,
            duration: 1.46,
            ease: "power1.in", // Magnus curve sweeping right into top corner
          },
          3.96
        )
        .to(
          state,
          {
            ballY: 2.35,
            duration: 0.85,
            ease: "power2.out",
          },
          3.96
        )
        .to(
          state,
          {
            ballY: 2.04,
            duration: 0.61,
            ease: "power1.in",
          },
          4.81
        );

      // ── ESCENA 4 (4.9s -> 6.5s): Vuelo del portero, entrada del balón y red 3D ──
      timeline
        .call(
          () => {
            if (disposed) return;
            isDiving = true;
            callbacks.onSceneChange(
              4,
              "¡Vuelo acrobático del arquero... El balón entra a la escuadra!"
            );
          },
          undefined,
          4.9
        )
        .to(state, { progress: 86, duration: 1.6, ease: "none" }, 4.9)
        // Dramatic goal-area angle focusing on goalkeeper dive & top corner
        .to(camPos, { x: -3.6, y: 1.48, z: -12.4, duration: 0.32, ease: "power2.out" }, 4.9)
        .to(camTarget, { x: 1.45, y: 1.4, z: -18.0, duration: 0.32, ease: "power2.out" }, 4.9)
        .to(camPos, { x: -2.2, y: 1.68, z: -13.5, duration: 1.25, ease: "power1.inOut" }, 5.22)
        // Goalkeeper dives toward upper-right corner (inches short!)
        .to(
          state,
          {
            keeperX: 1.95,
            keeperY: 1.05,
            diveProgress: 1.0,
            duration: 0.68,
            ease: "power2.out",
          },
          4.9
        )
        // Goal Impact at 5.42s!
        .call(
          () => {
            if (disposed) return;
            state.trailActive = false;
            state.shake = 0.14;
            stadium.triggerNetImpact(2.72, 2.04);
            particles.emitGoalBurst(new THREE.Vector3(2.72, 2.04, -18.6));
            callbacks.onGoalImpact();
          },
          undefined,
          5.42
        )
        // Ball drops gently inside net
        .to(state, { ballZ: -19.25, ballY: 0.12, duration: 0.72, ease: "bounce.out" }, 5.46)
        // Keeper lands and reacts in disbelief
        .to(state, { keeperY: 0, keeperX: 2.35, duration: 0.42, ease: "power2.in" }, 5.58)
        .call(
          () => {
            if (disposed) return;
            isDiving = false;
            chars.setKeeperAnim("react");
          },
          undefined,
          5.92
        );

      // ── ESCENA 5 (6.5s -> 8.0s): Celebración del jugador ──
      timeline
        .call(
          () => {
            if (disposed) return;
            chars.setStrikerAnim("celebrate", 0.2);
            particles.setCelebrationActive(true, new THREE.Vector3(0, 0, -8.8));
            callbacks.onSceneChange(
              5,
              `¡GOLAZO INOLVIDABLE! ¡Bienvenido a FutbolZone, ${nombreUsuario}!`
            );
          },
          undefined,
          6.5
        )
        .to(state, { progress: 96, duration: 1.5, ease: "none" }, 6.5)
        // Striker jogs slightly forward and turns to face the celebratory camera
        .to(state, { strikerZ: -8.8, strikerRotY: 0.22, duration: 0.4, ease: "power2.out" }, 6.5)
        .to(state, { strikerY: 0.34, duration: 0.26, yoyo: true, repeat: 1, ease: "power2.out" }, 6.85)
        .to(state, { spotIntensity: 4.5, duration: 0.45, ease: "power2.out" }, 6.5)
        // Hero low-angle close-up on celebrating striker
        .to(camPos, { x: 0.65, y: 1.25, z: -5.3, duration: 0.38, ease: "power3.out" }, 6.5)
        .to(camTarget, { x: 0, y: 1.32, z: -8.8, duration: 0.38, ease: "power3.out" }, 6.5)
        .to(camPos, { x: -0.35, y: 1.38, z: -6.35, duration: 1.12, ease: "power1.inOut" }, 6.88);

      // ── ESCENA 6 (8.0s -> 8.7s): Transición final hacia el panel correspondiente ──
      timeline
        .call(
          () => {
            if (disposed) return;
            callbacks.onSceneChange(6, "Accediendo a tu cuenta deportiva...");
          },
          undefined,
          8.0
        )
        .to(state, { progress: 100, duration: 0.65, ease: "none" }, 8.0)
        .to(camPos, { y: 3.4, z: -4.2, duration: 0.7, ease: "power2.in" }, 8.0)
        .to(state, { fov: 56, spotIntensity: 0, duration: 0.7, ease: "power2.in" }, 8.0)
        .call(
          () => {
            if (!disposed) callbacks.onComplete();
          },
          undefined,
          8.72
        );
    })
    .catch((err) => {
      if (!disposed) callbacks.onError(err);
    });

  // 9. Render Loop (using performance.now() instead of deprecated THREE.Clock)
  const startTimeMs = performance.now();
  let lastTimeMs = startTimeMs;
  const renderLoop = () => {
    if (disposed) return;
    rafId = requestAnimationFrame(renderLoop);

    const nowMs = performance.now();
    const dt = (nowMs - lastTimeMs) / 1000;
    const elapsed = (nowMs - startTimeMs) / 1000;
    lastTimeMs = nowMs;

    // Adaptive FPS safeguard for slower phones/laptops
    if (fpsMonitor.recordFrame(dt)) {
      if (bloomPass && composer) {
        composer = null;
        bloomPass.dispose();
        bloomPass = null;
      } else {
        effectiveDpr = Math.max(1, effectiveDpr * 0.8);
        renderer.setPixelRatio(effectiveDpr);
        handleResize();
      }
    }

    if (charsHandle) {
      charsHandle.strikerRoot.position.set(state.strikerX, state.strikerY, state.strikerZ);
      charsHandle.strikerRoot.rotation.y = state.strikerRotY;

      charsHandle.keeperRoot.position.set(state.keeperX, state.keeperY, state.keeperZ);
      charsHandle.keeperRoot.rotation.y = state.keeperRotY;
      if (isDiving) {
        charsHandle.setKeeperAnim("dive", state.diveProgress);
      }

      // Physical ball rolling rotation based on travel displacement
      const curBall = charsHandle.ballGroup.position;
      curBall.set(state.ballX, state.ballY, state.ballZ);
      const dx = curBall.x - prevBallPos.x;
      const dz = curBall.z - prevBallPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.0005) {
        const radius = 0.115;
        charsHandle.ballMesh.rotation.x -= (dist / radius) * 0.9;
        charsHandle.ballMesh.rotation.z -= (dx / radius) * 0.6;
      }
      prevBallPos.copy(curBall);

      // Emit subtle turf particles during sprint
      if (isSprinting && elapsed - lastTurfEmit > 0.14) {
        lastTurfEmit = elapsed;
        particles.emitTurfBurst(new THREE.Vector3(state.strikerX, 0, state.strikerZ), -1, 5);
      }

      particles.setTrailPosition(state.trailActive, curBall);
      charsHandle.update(dt);
    }

    celebrationSpot.intensity = state.spotIntensity;
    stadium.update(elapsed);
    particles.update(dt);

    // Camera FOV & micro-shake on kick/goal impact
    if (Math.abs(camera.fov - state.fov) > 0.05) {
      camera.fov = state.fov;
      camera.updateProjectionMatrix();
    }

    camera.position.copy(camPos);
    if (state.shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * state.shake;
      camera.position.y += (Math.random() - 0.5) * state.shake;
      state.shake *= 0.86;
    }
    camera.lookAt(camTarget);

    if (composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  };

  rafId = requestAnimationFrame(renderLoop);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(rafId);
    if (timeline) {
      timeline.kill();
      timeline = null;
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    window.removeEventListener("resize", handleResize);

    if (charsHandle) {
      charsHandle.dispose();
      charsHandle = null;
    }

    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && typeof m.dispose === "function") m.dispose();
        }
      }
    });

    textures.disposeAll();
    if (composer) {
      composer.dispose();
      composer = null;
    }
    renderer.dispose();
    renderer.domElement.remove();
  };

  const skip = () => {
    dispose();
    callbacks.onComplete();
  };

  return {
    dispose,
    skip,
  };
}
