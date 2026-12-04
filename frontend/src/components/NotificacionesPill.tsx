import { useState, useEffect, useCallback } from "react";
import "./NotificacionesPill.css";
import { getStoredUser, getAuthToken, api, subscribeRealtimeEvents } from "../services/api";

interface NotifItem {
  id: number;
  titulo: string;
  mensaje: string;
  fecha: string;
  leida: boolean;
  tipo: string;
  accionVista?: string;
  reservaId?: number | null;
  creado_en?: string;
}

interface NotificacionesPillProps {
  onNavigate?: (vista: string) => void;
}

const POLL_MS = 10_000;

function formatFecha(raw: string | undefined): string {
  if (!raw) return "Ahora";
  try {
    const normalized = raw.includes("T") ? raw : raw.replace(" ", "T");
    const d = new Date(normalized);
    if (isNaN(d.getTime())) return raw;
    const hoy = new Date();
    const ayer = new Date();
    ayer.setDate(hoy.getDate() - 1);
    if (d.toDateString() === hoy.toDateString()) {
      return `Hoy, ${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
    }
    if (d.toDateString() === ayer.toDateString()) {
      return `Ayer, ${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}`;
    }
    return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return raw;
  }
}

function NotificacionesPill({ onNavigate }: NotificacionesPillProps) {
  const [abierto, setAbierto] = useState<boolean>(false);
  const [notificaciones, setNotifs] = useState<NotifItem[]>([]);
  const [cargando, setCargando] = useState<boolean>(false);
  const usuario = getStoredUser();
  const tieneToken = !!getAuthToken();

  const cargarDesdeApi = useCallback(async () => {
    if (!tieneToken || !usuario?.id) {
      setNotifs([]);
      return;
    }
    try {
      setCargando(true);
      const res = await api.obtenerNotificaciones(false);
      if (res.success && Array.isArray(res.data)) {
        const mapeadas: NotifItem[] = res.data.map((n: any) => ({
          id: Number(n.id),
          titulo: n.titulo,
          mensaje: n.mensaje,
          fecha: formatFecha(n.creado_en),
          leida: !!n.leida,
          tipo: n.tipo || "reserva",
          accionVista:
            n.accion_vista ||
            (n.es_admin || usuario?.rol === "admin" ? "admin_dashboard" : "client_dashboard"),
          reservaId: n.reserva_id ?? null,
          creado_en: n.creado_en,
        }));
        setNotifs(mapeadas);
      }
    } catch {
      // No mezclar con datos de otro usuario en localStorage
    } finally {
      setCargando(false);
    }
  }, [tieneToken, usuario?.id, usuario?.rol]);

  useEffect(() => {
    cargarDesdeApi();

    const handleEventoLocal = () => cargarDesdeApi();
    window.addEventListener("fz_notification_update", handleEventoLocal);

    const unsubscribeSSE = tieneToken
      ? subscribeRealtimeEvents((ev) => {
          if (
            ev.type === "nueva_notificacion" ||
            ev.type === "nueva_reserva" ||
            ev.type === "reserva_actualizada" ||
            ev.type === "nuevo_comunicado"
          ) {
            cargarDesdeApi();
          }
        })
      : () => {};

    const intervalo = setInterval(cargarDesdeApi, POLL_MS);

    return () => {
      window.removeEventListener("fz_notification_update", handleEventoLocal);
      unsubscribeSSE();
      clearInterval(intervalo);
    };
  }, [cargarDesdeApi, tieneToken]);

  const marcarUnaLeida = async (notif: NotifItem) => {
    setNotifs((prev) => prev.map((n) => (n.id === notif.id ? { ...n, leida: true } : n)));
    try {
      if (tieneToken && typeof notif.id === "number") {
        await api.marcarNotificacionLeida(notif.id);
      }
    } catch {}

    setAbierto(false);
    if (notif.accionVista && onNavigate) {
      onNavigate(notif.accionVista);
    }
  };

  const marcarTodasLeidas = async () => {
    setNotifs((prev) => prev.map((n) => ({ ...n, leida: true })));
    try {
      if (tieneToken) await api.marcarTodasLeidas();
    } catch {}
    window.dispatchEvent(new Event("fz_notification_update"));
  };

  if (!tieneToken || !usuario?.id) {
    return null;
  }

  const noLeidas = notificaciones.filter((n) => !n.leida).length;

  return (
    <div className="fz-notif-wrapper">
      <button
        type="button"
        className={`fz-btn-bell ${noLeidas > 0 ? "has-unread" : ""}`}
        onClick={() => {
          setAbierto(!abierto);
          if (!abierto) cargarDesdeApi();
        }}
        title={`Notificaciones (${noLeidas} nuevas)`}
        aria-label="Notificaciones"
      >
        <span className="fz-bell-svg-box">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
        </span>
        {noLeidas > 0 && <span className="fz-bell-badge">{noLeidas}</span>}
      </button>

      {abierto && (
        <div className="fz-notif-dropdown">
          <div className="fz-notif-header">
            <div className="fz-notif-header-title">
              <h4>Centro de Notificaciones</h4>
              {noLeidas > 0 && <span className="fz-notif-unread-tag">{noLeidas} nuevas</span>}
            </div>
            <div className="fz-notif-header-actions">
              {noLeidas > 0 && (
                <button type="button" className="fz-btn-mark-all" onClick={marcarTodasLeidas}>
                  Marcar leídas
                </button>
              )}
              <button
                type="button"
                className="fz-btn-close-notif"
                onClick={() => setAbierto(false)}
                title="Cerrar panel"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="fz-notif-list">
            {cargando && notificaciones.length === 0 ? (
              <div className="fz-notif-empty">
                <p>Cargando notificaciones...</p>
              </div>
            ) : notificaciones.length === 0 ? (
              <div className="fz-notif-empty">
                <p>No tienes notificaciones pendientes.</p>
                <small style={{ color: "#64748b", fontSize: "11px" }}>
                  {usuario?.rol === "admin"
                    ? "Las notificaciones aparecen aquí cuando los clientes realicen reservas o registros."
                    : "Las notificaciones aparecen aquí cuando el administrador gestione tus reservas o publique comunicados."}
                </small>
              </div>
            ) : (
              notificaciones.map((n) => (
                <div
                  key={n.id}
                  className={`fz-notif-item ${n.leida ? "leida" : "unread"}`}
                  onClick={() => marcarUnaLeida(n)}
                >
                  <div className="fz-notif-item-top">
                    <span className={`fz-notif-type-tag ${n.tipo}`}>
                      {n.tipo === "reserva" && "RESERVA"}
                      {n.tipo === "sistema" && "SISTEMA"}
                      {(n.tipo === "promocion" || n.tipo === "promo" || n.tipo === "comunicado") && "COMUNICADO"}
                      {n.tipo === "pago" && "PAGO"}
                      {n.tipo === "seguridad" && "SEGURIDAD"}
                    </span>
                    <span className="fz-notif-time">{n.fecha}</span>
                  </div>
                  <strong className="fz-notif-item-title">{n.titulo}</strong>
                  <p className="fz-notif-item-msg">{n.mensaje}</p>
                </div>
              ))
            )}
          </div>

          <div className="fz-notif-footer">
            <button
              type="button"
              className="fz-btn-clear-notifs"
              onClick={cargarDesdeApi}
              style={{ background: "#1e293b" }}
            >
              🔄 Actualizar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default NotificacionesPill;
