import React, { useEffect, useRef, useState } from "react";
import "./FutbolLoadingIntro.css";
import type { CinematicEngineHandle } from "./intro3d/CinematicEngine";

interface FutbolLoadingIntroProps {
  onComplete: () => void;
  rolUsuario?: string;
  nombreUsuario?: string;
}

export const FutbolLoadingIntro: React.FC<FutbolLoadingIntroProps> = ({
  onComplete,
  rolUsuario = "cliente",
  nombreUsuario = "Crack",
}) => {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CinematicEngineHandle | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [escena, setEscena] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);
  const [progreso, setProgreso] = useState<number>(12);
  const [mensajeEscena, setMensajeEscena] = useState<string>(
    "Preparando estadio 3D..."
  );
  const [golImpacto, setGolImpacto] = useState<boolean>(false);
  const [calidadActiva, setCalidadActiva] = useState<string>("HD");
  const [listo3D, setListo3D] = useState<boolean>(false);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;

    let completed = false;
    let cancelled = false;
    let bootRafId = 0;
    let postReadySafetyTimer: ReturnType<typeof setTimeout> | undefined;
    const finishOnce = () => {
      if (completed) return;
      completed = true;
      onCompleteRef.current();
    };

    // Absolute load safety timeout only if 3D assets never become ready
    const loadSafetyTimer = setTimeout(finishOnce, 25000);

    // Defer 1 animation frame so React StrictMode's synchronous test-unmount cancels cleanly
    // without creating duplicate WebGL contexts or double-loading GLB models.
    bootRafId = requestAnimationFrame(() => {
      if (cancelled) return;
      import("./intro3d/CinematicEngine")
        .then(({ startCinematicEngine }) => {
          if (cancelled) return;
          const engine = startCinematicEngine(host, nombreUsuario, {
            onReady: (tier) => {
              clearTimeout(loadSafetyTimer);
              setListo3D(true);
              setCalidadActiva(
                tier === "ultra" ? "4K UHD" : tier === "high" ? "FULL HD" : "MÓVIL 3D"
              );
              // Start generous post-ready safety timer AFTER assets load so the full 8.72s animation always plays
              postReadySafetyTimer = setTimeout(finishOnce, 20000);
            },
            onLoadProgress: (pct) => {
              setProgreso((prev) => Math.max(prev, Math.min(14, Math.round(pct * 0.14))));
            },
            onSceneChange: (sceneNum, message) => {
              setEscena(sceneNum);
              setMensajeEscena(message);
              if (sceneNum !== 4) setGolImpacto(false);
            },
            onProgress: (pct) => {
              setProgreso(pct);
            },
            onGoalImpact: () => {
              setGolImpacto(true);
            },
            onComplete: finishOnce,
            onError: () => {
              clearTimeout(loadSafetyTimer);
              setMensajeEscena("Ingresando a tu cuenta deportiva...");
              setProgreso(100);
              setTimeout(finishOnce, 500);
            },
          });

          engineRef.current = engine;
        })
        .catch(() => {
          clearTimeout(loadSafetyTimer);
          if (!cancelled) {
            setTimeout(finishOnce, 500);
          }
        });
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(bootRafId);
      clearTimeout(loadSafetyTimer);
      if (postReadySafetyTimer) clearTimeout(postReadySafetyTimer);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [nombreUsuario]);

  const handleSkip = () => {
    if (engineRef.current) {
      engineRef.current.skip();
    } else {
      onCompleteRef.current();
    }
  };

  return (
    <div
      className={`fz-cinematic-stage escena-${escena} ${escena === 6 ? "fade-out" : ""}`}
    >
      {/* ── ESCENARIO 3D WEBGL EN PANTALLA COMPLETA ── */}
      <div
        ref={canvasHostRef}
        className="fz-webgl-canvas-host"
        aria-label="Cinemática 3D de FutbolZone"
      />

      {/* Viñeta cinematográfica y barras sutiles tipo transmisión deportiva */}
      <div className="fz-cinema-vignette" />
      <div className="fz-cinema-letterbox-top" />
      <div className="fz-cinema-letterbox-bottom" />

      {/* Loader inicial breve mientras se inicializan modelos GLB */}
      {!listo3D && (
        <div className="fz-3d-boot-overlay">
          <div className="fz-boot-spinner" />
          <span>Cargando escenario 3D...</span>
        </div>
      )}

      {/* ── HUD SUPERIOR MARCADOR ── */}
      <div className="fz-cinematic-top-header">
        <div className="fz-cinematic-brand-pill">
          <span className="fz-brand-ball">⚽</span>
          <strong>
            FUTBOL<span>ZONE</span>
          </strong>
          <span className="fz-badge-role">
            {rolUsuario === "admin"
              ? "👑 MODO ADMINISTRADOR"
              : "👤 SESIÓN JUGADOR TITULAR"}
          </span>
        </div>

        <div className="fz-scene-step-indicator">
          <span className="fz-live-dot" />
          <span>
            ESCENA {escena} DE 6 · {calidadActiva}
          </span>
        </div>
      </div>

      {/* ── OVERLAYS CINEMATOGRÁFICOS SINCRONIZADOS ── */}
      <div className="fz-cinematic-hud-center">
        {escena === 4 && golImpacto && (
          <div className="fz-goal-shout-banner">
            <span className="goal-word">¡GOLAZO AL ÁNGULO!</span>
          </div>
        )}

        {escena === 5 && (
          <div className="fz-celebration-title-box">
            <h2>¡BIENVENIDO, {nombreUsuario.toUpperCase()}!</h2>
            <p>Tu sesión ha sido autenticada exitosamente en FutbolZone</p>
          </div>
        )}

        {escena === 6 && (
          <div className="fz-stage-transition-portal">
            <div className="portal-ring p1" />
            <div className="portal-ring p2" />
            <div className="portal-emblem">⚽</div>
            <h3>Ingresando a la Cancha...</h3>
          </div>
        )}
      </div>

      {/* ── BARRA INFERIOR DE PROGRESO Y ACCIONES ── */}
      <div className="fz-cinematic-footer">
        <div className="fz-progress-container">
          <div className="fz-progress-info">
            <span className="fz-scene-text">{mensajeEscena}</span>
            <span className="fz-progress-pct">{progreso}%</span>
          </div>
          <div className="fz-progress-track">
            <div className="fz-progress-fill" style={{ width: `${progreso}%` }}>
              <div className="fz-ball-indicator">⚽</div>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="fz-btn-skip-intro"
          onClick={handleSkip}
          title="Saltar intro y entrar de inmediato"
        >
          Omitir Cinemática ⏩
        </button>
      </div>
    </div>
  );
};

export default FutbolLoadingIntro;
