import { useState, useEffect } from "react";
import "./AnuncioBanner.css";

export interface ComunicadoItem {
  id?: number;
  titulo: string;
  contenido?: string;
  mensaje?: string;
  activo: boolean;
  creado_en?: string | null;
  admin_nombre?: string;
}

interface AnuncioBannerProps {
  anuncio?: ComunicadoItem | null;
  comunicados?: ComunicadoItem[];
  comunicadoSeleccionadoId?: number | null;
  onCerrarModal?: () => void;
}

function formatearFecha(raw?: string | null): string {
  if (!raw) return "Reciente";
  try {
    const d = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
    if (isNaN(d.getTime())) return raw;
    return d.toLocaleString("es-CO", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return raw;
  }
}

function AnuncioBanner({
  anuncio,
  comunicados = [],
  comunicadoSeleccionadoId = null,
  onCerrarModal,
}: AnuncioBannerProps) {
  const [visible, setVisible] = useState<boolean>(true);
  const [detalleModal, setDetalleModal] = useState<ComunicadoItem | null>(null);

  const listaActivos = comunicados.length > 0 ? comunicados.filter((c) => c.activo) : anuncio && anuncio.activo ? [anuncio] : [];
  const principal = listaActivos[0] || (anuncio && anuncio.activo ? anuncio : null);

  useEffect(() => {
    if (principal) {
      setVisible(true);
    }
  }, [principal?.id, principal?.titulo, principal?.contenido, principal?.mensaje]);

  useEffect(() => {
    if (comunicadoSeleccionadoId) {
      const encontrado = listaActivos.find((c) => c.id === comunicadoSeleccionadoId) || principal;
      if (encontrado) {
        setVisible(true);
        setDetalleModal(encontrado);
      }
    }
  }, [comunicadoSeleccionadoId]);

  if (!principal || (!visible && !detalleModal)) return null;

  const textoPrincipal = principal.contenido || principal.mensaje || "";
  const resumen = textoPrincipal.length > 110 ? `${textoPrincipal.slice(0, 110)}...` : textoPrincipal;

  return (
    <>
      {visible && (
        <div className="fz-promo-banner" id="comunicados-en-vivo">
          <div className="fz-promo-container">
            <div className="fz-promo-content">
              <span className="fz-promo-pill">📢 COMUNICADO OFICIAL</span>
              <span className="fz-promo-title">{principal.titulo}</span>
              <span className="fz-promo-divider">|</span>
              <span className="fz-promo-msg">{resumen}</span>
              {principal.creado_en && (
                <span style={{ fontSize: "11px", opacity: 0.8, marginLeft: "6px" }}>
                  ({formatearFecha(principal.creado_en)})
                </span>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setDetalleModal(principal)}
                style={{
                  background: "rgba(255,255,255,0.18)",
                  color: "#ffffff",
                  border: "1px solid rgba(255,255,255,0.35)",
                  borderRadius: "999px",
                  padding: "4px 12px",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Ver comunicado completo
              </button>
              <button
                type="button"
                className="fz-promo-close-btn"
                onClick={() => setVisible(false)}
                title="Ocultar aviso"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      )}

      {detalleModal && (
        <div
          className="fz-floating-auth-backdrop"
          style={{ zIndex: 9999 }}
          onClick={() => {
            setDetalleModal(null);
            if (onCerrarModal) onCerrarModal();
          }}
        >
          <div
            className="fz-floating-auth-card"
            style={{ maxWidth: "600px", textAlign: "left" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="fz-floating-card-header">
              <button
                type="button"
                className="fz-btn-modal-close-corner"
                onClick={() => {
                  setDetalleModal(null);
                  if (onCerrarModal) onCerrarModal();
                }}
              >
                ✕
              </button>
              <span className="fz-brand-pill-tag">Comunicación Oficial · FutbolZone</span>
              <h2 style={{ marginTop: "8px" }}>{detalleModal.titulo}</h2>
              <p style={{ fontSize: "13px", opacity: 0.85 }}>
                Publicado el {formatearFecha(detalleModal.creado_en)}
                {detalleModal.admin_nombre ? ` · Por ${detalleModal.admin_nombre}` : ""}
              </p>
            </div>
            <div className="fz-floating-card-body">
              <div
                style={{
                  background: "rgba(16, 185, 129, 0.08)",
                  border: "1px solid rgba(16, 185, 129, 0.25)",
                  borderRadius: "12px",
                  padding: "18px",
                  fontSize: "15px",
                  lineHeight: 1.65,
                  whiteSpace: "pre-wrap",
                }}
              >
                {detalleModal.contenido || detalleModal.mensaje}
              </div>

              {listaActivos.length > 1 && (
                <div style={{ marginTop: "18px" }}>
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#64748b", marginBottom: "8px" }}>
                    OTROS COMUNICADOS VIGENTES
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    {listaActivos
                      .filter((c) => c.id !== detalleModal.id)
                      .map((c) => (
                        <button
                          key={c.id || c.titulo}
                          type="button"
                          onClick={() => setDetalleModal(c)}
                          style={{
                            textAlign: "left",
                            padding: "10px 12px",
                            borderRadius: "8px",
                            border: "1px solid rgba(148, 163, 184, 0.25)",
                            background: "transparent",
                            color: "inherit",
                            cursor: "pointer",
                          }}
                        >
                          <strong>{c.titulo}</strong>
                          <div style={{ fontSize: "12px", opacity: 0.75 }}>{formatearFecha(c.creado_en)}</div>
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div style={{ marginTop: "20px", textAlign: "right" }}>
                <button
                  type="button"
                  className="fz-btn-submit-gradient"
                  style={{ width: "auto", padding: "10px 24px" }}
                  onClick={() => {
                    setDetalleModal(null);
                    if (onCerrarModal) onCerrarModal();
                  }}
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default AnuncioBanner;
