export type QualityTier = "ultra" | "high" | "mobile";

export interface QualityConfig {
  tier: QualityTier;
  dpr: number;
  maxRenderPixels: number;
  shadowMapSize: number;
  bloomEnabled: boolean;
  textureSize: number;
  particleCount: number;
  antialias: boolean;
}

/**
 * Detects device GPU/display capability and picks an adaptive rendering profile
 * supporting up to 4K resolution on capable desktops while keeping phones smooth.
 */
export function detectQualityConfig(width: number, height: number): QualityConfig {
  const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
  const mem =
    typeof navigator !== "undefined" && "deviceMemory" in navigator
      ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 4)
      : 4;
  const viewportW =
    typeof window !== "undefined" ? Math.min(width, window.innerWidth || width) : width;
  const isTouchMobile =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(pointer: coarse)").matches || viewportW <= 768);

  if (isTouchMobile || cores <= 2 || mem <= 2) {
    return {
      tier: "mobile",
      dpr: Math.min(rawDpr, 1.35),
      maxRenderPixels: 1920 * 1080,
      shadowMapSize: 512,
      bloomEnabled: false,
      textureSize: 512,
      particleCount: 45,
      antialias: true,
    };
  }

  const is4KCapable =
    (width * rawDpr >= 2560 || height * rawDpr >= 1440) && cores >= 6 && mem >= 4;

  if (is4KCapable) {
    return {
      tier: "ultra",
      dpr: Math.min(rawDpr, 2.0),
      maxRenderPixels: 3840 * 2160,
      shadowMapSize: 2048,
      bloomEnabled: true,
      textureSize: 1024,
      particleCount: 140,
      antialias: true,
    };
  }

  return {
    tier: "high",
    dpr: Math.min(rawDpr, 1.6),
    maxRenderPixels: 2560 * 1440,
    shadowMapSize: 1024,
    bloomEnabled: true,
    textureSize: 1024,
    particleCount: 90,
    antialias: true,
  };
}

/**
 * Computes effective pixel ratio clamped to both tier DPR and pixel budget (up to 4K).
 */
export function computeClampedDpr(
  width: number,
  height: number,
  targetDpr: number,
  maxPixels: number
): number {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const pixelBudgetDpr = Math.sqrt(maxPixels / (safeW * safeH));
  return Math.max(1, Math.min(targetDpr, pixelBudgetDpr));
}

/**
 * Rolling frame-time monitor that automatically steps down rendering load
 * if the device sustains < 32 FPS during playback.
 */
export class FPSAdaptiveMonitor {
  private samples: number[] = [];
  private downgraded = false;

  recordFrame(deltaSec: number): boolean {
    if (this.downgraded || deltaSec <= 0 || deltaSec > 0.25) return false;
    this.samples.push(deltaSec);
    if (this.samples.length < 24) return false;

    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples.length = 0;

    if (avg > 1 / 32) {
      this.downgraded = true;
      return true;
    }
    return false;
  }
}
