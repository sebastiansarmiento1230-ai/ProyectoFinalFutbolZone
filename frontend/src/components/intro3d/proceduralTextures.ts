import * as THREE from "three";

export interface PBRTextureSet {
  pitchColor: THREE.CanvasTexture;
  pitchBump: THREE.CanvasTexture;
  pitchRoughness: THREE.CanvasTexture;
  ballColor: THREE.CanvasTexture;
  ballBump: THREE.CanvasTexture;
  ballRoughness: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  netAlpha: THREE.CanvasTexture;
  ledBanner: THREE.CanvasTexture;
  strikerBackNumber: THREE.CanvasTexture;
  keeperBackNumber: THREE.CanvasTexture;
  clubCrest: THREE.CanvasTexture;
  disposeAll: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  return [canvas, ctx];
}

function createPitchTextures(size: number, maxAniso: number): {
  color: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  // Pitch dimensions in world meters: width = 44m (x: -22..22), length = 56m (z: -24..32)
  const w = size;
  const h = size;
  const [cCanvas, cCtx] = makeCanvas(w, h);
  const [bCanvas, bCtx] = makeCanvas(512, 512);
  const [rCanvas, rCtx] = makeCanvas(512, 512);

  // Alternating mowed stripes along Z (14 bands)
  const stripes = 14;
  const bandH = h / stripes;
  for (let i = 0; i < stripes; i++) {
    cCtx.fillStyle = i % 2 === 0 ? "#14532d" : "#0f4224";
    cCtx.fillRect(0, i * bandH, w, bandH + 1);
  }

  // Subtle radial stadium spotlight warmth near center penalty area
  const glow = cCtx.createRadialGradient(w * 0.5, h * 0.25, w * 0.05, w * 0.5, h * 0.35, w * 0.6);
  glow.addColorStop(0, "rgba(34, 197, 94, 0.16)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0.18)");
  cCtx.fillStyle = glow;
  cCtx.fillRect(0, 0, w, h);

  // Fast micro grass blade texture on bump & roughness (tiled 8x8 across pitch)
  const bw = bCanvas.width;
  const bh = bCanvas.height;
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, bw, bh);
  rCtx.fillStyle = "#d8d8d8";
  rCtx.fillRect(0, 0, bw, bh);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const bladeCount = 4500;
  for (let i = 0; i < bladeCount; i++) {
    const x = rand() * bw;
    const y = rand() * bh;
    const len = 2 + rand() * 4;
    const light = rand();
    cCtx.fillStyle =
      light > 0.55 ? "rgba(74, 222, 128, 0.10)" : "rgba(5, 46, 22, 0.14)";
    cCtx.fillRect((x / bw) * w, (y / bh) * h, 2, len * (h / bh));

    const bVal = Math.floor(105 + light * 75);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, y, 1.5, len);

    const rVal = Math.floor(190 + (1 - light) * 55);
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(x, y, 2, len);
  }

  // World-to-UV helpers (x in [-22, 22], z in [-24, 32])
  const toU = (x: number) => ((x + 22) / 44) * w;
  const toV = (z: number) => ((z + 24) / 56) * h;

  cCtx.strokeStyle = "rgba(248, 250, 252, 0.92)";
  cCtx.lineWidth = Math.max(2, w * 0.0042);
  cCtx.lineCap = "square";

  // Outer pitch touchlines & goal line (z = -18 to z = 28, x = -18 to 18)
  cCtx.strokeRect(toU(-18), toV(-18), toU(18) - toU(-18), toV(28) - toV(-18));

  // 18-yard Penalty Box (x: -11.5 to 11.5, z: -18 to -6)
  cCtx.strokeRect(toU(-11.5), toV(-18), toU(11.5) - toU(-11.5), toV(-6) - toV(-18));

  // 6-yard Goal Area (x: -5.5 to 5.5, z: -18 to -13.5)
  cCtx.strokeRect(toU(-5.5), toV(-18), toU(5.5) - toU(-5.5), toV(-13.5) - toV(-18));

  // Penalty Spot (x: 0, z: -9.5)
  cCtx.fillStyle = "rgba(248, 250, 252, 0.95)";
  cCtx.beginPath();
  cCtx.arc(toU(0), toV(-9.5), Math.max(3, w * 0.0055), 0, Math.PI * 2);
  cCtx.fill();

  // Penalty Arc ("D")
  cCtx.beginPath();
  cCtx.arc(toU(0), toV(-9.5), toU(5.2) - toU(0), 0.19 * Math.PI, 0.81 * Math.PI);
  cCtx.stroke();

  // Center Line & Center Circle (z = 12)
  cCtx.beginPath();
  cCtx.moveTo(toU(-18), toV(12));
  cCtx.lineTo(toU(18), toV(12));
  cCtx.stroke();

  cCtx.beginPath();
  cCtx.arc(toU(0), toV(12), toU(5.5) - toU(0), 0, Math.PI * 2);
  cCtx.stroke();

  const color = new THREE.CanvasTexture(cCanvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(6, 6);
  bump.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
  roughness.repeat.set(6, 6);

  return { color, bump, roughness };
}

function createSoccerBallTextures(size: number, maxAniso: number): {
  color: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = size;
  const h = Math.floor(size / 2);
  const [cCanvas, cCtx] = makeCanvas(w, h);
  const [bCanvas, bCtx] = makeCanvas(w, h);
  const [rCanvas, rCtx] = makeCanvas(w, h);

  // Off-white synthetic leather base
  cCtx.fillStyle = "#f1f5f9";
  cCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = "#b0b0b0";
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = "#525252"; // glossy-satin leather
  rCtx.fillRect(0, 0, w, h);

  // Draw geometric match-ball panels in equirectangular projection
  const drawPolygon = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rad: number,
    sides: number,
    rot: number
  ) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + (i * Math.PI * 2) / sides;
      const px = cx + Math.cos(a) * rad * 1.15;
      const py = cy + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  const rows = 4;
  const cols = 8;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = ((c + (r % 2) * 0.5) / cols) * w;
      const cy = ((r + 0.5) / rows) * h;
      const rad = (h / rows) * 0.34;

      // Dark pentagon panel
      drawPolygon(cCtx, cx, cy, rad, 5, Math.PI / 2);
      cCtx.fillStyle = "#0f172a";
      cCtx.fill();

      // Emerald pro-ball trim ring
      cCtx.strokeStyle = "#10b981";
      cCtx.lineWidth = Math.max(2, w * 0.004);
      cCtx.stroke();

      // Deep stitched seam groove in bump + higher roughness in seam
      drawPolygon(bCtx, cx, cy, rad, 5, Math.PI / 2);
      bCtx.strokeStyle = "#303030";
      bCtx.lineWidth = Math.max(3, w * 0.007);
      bCtx.stroke();

      drawPolygon(rCtx, cx, cy, rad, 5, Math.PI / 2);
      rCtx.strokeStyle = "#d4d4d4";
      rCtx.lineWidth = Math.max(3, w * 0.007);
      rCtx.stroke();

      // Subtle gold star highlight inside selected panels
      if ((r + c) % 2 === 0) {
        drawPolygon(cCtx, cx, cy, rad * 0.42, 5, -Math.PI / 2);
        cCtx.strokeStyle = "rgba(250, 204, 21, 0.7)";
        cCtx.lineWidth = Math.max(1.5, w * 0.0025);
        cCtx.stroke();
      }
    }
  }

  const color = new THREE.CanvasTexture(cCanvas);
  color.colorSpace = THREE.SRGBColorSpace;
  color.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(rCanvas);
  return { color, bump, roughness };
}

function createFabricBumpTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    for (let x = 0; x < 256; x += 4) {
      const alt = ((x + y) / 4) % 2 === 0;
      ctx.fillStyle = alt ? "#969696" : "#6c6c6c";
      ctx.fillRect(x, y, 3, 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

function createNetAlphaTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;

  // Diamond sports net pattern
  for (let i = -128; i <= 256; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 128);
    ctx.lineTo(i + 128, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 6);
  return tex;
}

function createLedBannerTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 128);
  const grad = ctx.createLinearGradient(0, 0, 1024, 0);
  grad.addColorStop(0, "#022c22");
  grad.addColorStop(0.5, "#064e3b");
  grad.addColorStop(1, "#022c22");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 128);

  ctx.strokeStyle = "#10b981";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 1016, 120);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 46px 'Plus Jakarta Sans', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FUTBOLZONE  ⚽  ARENA PROFESIONAL  ·  RESERVA EN VIVO", 512, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

function createNumberTexture(num: string, fg: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.font = "900 165px 'Plus Jakarta Sans', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(2, 6, 23, 0.75)";
  ctx.strokeText(num, 128, 134);
  ctx.fillStyle = fg;
  ctx.fillText(num, 128, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrestTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);

  ctx.beginPath();
  ctx.moveTo(64, 10);
  ctx.lineTo(110, 28);
  ctx.lineTo(100, 86);
  ctx.lineTo(64, 118);
  ctx.lineTo(28, 86);
  ctx.lineTo(18, 28);
  ctx.closePath();
  ctx.fillStyle = "#022c22";
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#facc15";
  ctx.stroke();

  ctx.fillStyle = "#34d399";
  ctx.font = "900 40px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("FZ", 64, 65);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextureSet(
  textureSize: number,
  maxAnisotropy: number
): PBRTextureSet {
  const pitch = createPitchTextures(textureSize, maxAnisotropy);
  const ball = createSoccerBallTextures(Math.min(textureSize, 1024), maxAnisotropy);
  const fabricBump = createFabricBumpTexture();
  const netAlpha = createNetAlphaTexture();
  const ledBanner = createLedBannerTexture();
  const strikerBackNumber = createNumberTexture("10", "#ffffff");
  const keeperBackNumber = createNumberTexture("1", "#f8fafc");
  const clubCrest = createCrestTexture();

  const all: THREE.Texture[] = [
    pitch.color,
    pitch.bump,
    pitch.roughness,
    ball.color,
    ball.bump,
    ball.roughness,
    fabricBump,
    netAlpha,
    ledBanner,
    strikerBackNumber,
    keeperBackNumber,
    clubCrest,
  ];

  return {
    pitchColor: pitch.color,
    pitchBump: pitch.bump,
    pitchRoughness: pitch.roughness,
    ballColor: ball.color,
    ballBump: ball.bump,
    ballRoughness: ball.roughness,
    fabricBump,
    netAlpha,
    ledBanner,
    strikerBackNumber,
    keeperBackNumber,
    clubCrest,
    disposeAll: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
