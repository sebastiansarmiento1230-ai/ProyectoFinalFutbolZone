import { useState, useEffect } from "react";
import "./Canchas.css";
import { api } from "../services/api";
import ResenasModal from "./ResenasModal";
import Icons from "./Icons";

interface CanchasProps {
  onSelectCancha: (cancha: any) => void;
}

function Canchas({ onSelectCancha }: CanchasProps) {
  const [canchas, setCanchas] = useState<any[]>([]);
  const [cargando, setCargando] = useState<boolean>(true);
  const [filtroCategoria, setFiltroCategoria] = useState<string>("todas");
  const [canchaParaResenas, setCanchaParaResenas] = useState<any | null>(null);

  useEffect(() => {
    cargarCanchas();
    const onCanchasChange = () => cargarCanchas();
    window.addEventListener("fz_canchas_update", onCanchasChange);
    return () => window.removeEventListener("fz_canchas_update", onCanchasChange);
  }, []);

  const obtenerImagenCancha = (nombre: string, tipo: string): string => {
    const nom = (nombre || "").toLowerCase();
    const tip = (tipo || "").toLowerCase();

    // 1. Cancha Central (Fútbol 5 Sintética Premium con iluminación nocturna)
    if (nom.includes("central")) {
      return "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=800&q=80";
    }
    // 2. Cancha Norte (Fútbol 7 Césped Abierto con reflectores LED de estadio)
    if (nom.includes("norte")) {
      return "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=800&q=80";
    }
    // 3. Cancha Sur (Fútbol 11 Cancha reglamentaria completa de torneo)
    if (nom.includes("sur")) {
      return "https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=800&q=80";
    }
    // 4. Cancha Este (Fútbol 5 Techada / Indoor con cubierta protectora)
    if (nom.includes("este")) {
      return "https://images.unsplash.com/photo-1551958219-acbc608c6377?auto=format&fit=crop&w=800&q=80";
    }
    // 5. Cancha Oeste (Fútbol 7 Cubierta con graderías de aficionados)
    if (nom.includes("oeste")) {
      return "https://images.unsplash.com/photo-1518091043644-c1d4457512c6?auto=format&fit=crop&w=800&q=80";
    }

    // Fallbacks por tipo
    if (tip.includes("11")) {
      return "https://images.unsplash.com/photo-1508098682722-e99c43a406b2?auto=format&fit=crop&w=800&q=80";
    }
    if (tip.includes("7")) {
      return "https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=800&q=80";
    }
    return "https://images.unsplash.com/photo-1529900748604-07564a03e7a6?auto=format&fit=crop&w=800&q=80";
  };

  const cargarCanchas = async () => {
    setCargando(true);
    try {
      const res = await api.obtenerCanchas(true);
      if (res.success && Array.isArray(res.data)) {
        const canchasActivas = res.data.filter((c: any) => c.activa !== false && c.activa !== 0 && c.activa !== "0");
        const mapa = new Map();
        canchasActivas.forEach((c: any) => {
          const clave = c.id || c.nombre;
          if (!mapa.has(clave)) {
            mapa.set(clave, c);
          }
        });
        setCanchas(Array.from(mapa.values()));
      } else {
        setCanchas([]);
      }
    } catch {
      setCanchas([]);
    } finally {
      setCargando(false);
    }
  };

  const canchasFiltradas = canchas.filter((c) => {
    if (filtroCategoria === "todas") return true;
    const texto = (c.nombre + " " + c.tipo).toLowerCase();
    if (filtroCategoria === "f5") return texto.includes("5");
    if (filtroCategoria === "f7") return texto.includes("7");
    if (filtroCategoria === "f11") return texto.includes("11");
    return true;
  });

  return (
    <section id="canchas" className="canchas-container">
      <div className="canchas-header">
        <h2>Nuestras Canchas Sintéticas</h2>
        <p>Selecciona una cancha para acceder a su página de reserva</p>

        {/* BARRA DE FILTRADO RÁPIDO */}
        <div className="canchas-filter-bar">
          <button
            className={`btn-filter-pill ${filtroCategoria === "todas" ? "active" : ""}`}
            onClick={() => setFiltroCategoria("todas")}
          >
            Todas las Canchas
          </button>
          <button
            className={`btn-filter-pill ${filtroCategoria === "f5" ? "active" : ""}`}
            onClick={() => setFiltroCategoria("f5")}
          >
            Fútbol 5
          </button>
          <button
            className={`btn-filter-pill ${filtroCategoria === "f7" ? "active" : ""}`}
            onClick={() => setFiltroCategoria("f7")}
          >
            Fútbol 7
          </button>
          <button
            className={`btn-filter-pill ${filtroCategoria === "f11" ? "active" : ""}`}
            onClick={() => setFiltroCategoria("f11")}
          >
            Fútbol 11
          </button>
        </div>
      </div>

      {cargando ? (
        <div className="canchas-loading">Cargando canchas disponibles...</div>
      ) : (
        <div className="canchas-grid">
          {canchasFiltradas.map((cancha) => {
            const imgUrl = obtenerImagenCancha(cancha.nombre, cancha.tipo);
            const ratingVal = cancha.rating || 4.9;
            const resenasCount = cancha.resenas || 32;
            const direccionCancha = cancha.direccion || (
              cancha.nombre?.includes("Norte")
                ? "Cra. 15 # 104-20, Sede Norte (Chicó Norte)"
                : cancha.nombre?.includes("Sur")
                ? "Av. Boyacá # 45-12 Sur, Sede Sur (El Tunal)"
                : "Calle 63 # 28-45, Sede Central (El Campín)"
            );

            return (
              <div className="cancha-card" key={cancha.id || cancha.nombre}>
                <div className="cancha-card-image-container">
                  <img src={imgUrl} alt={cancha.nombre} className="cancha-card-img" />
                  <span className="cancha-card-badge">{cancha.tipo || "Fútbol"}</span>
                </div>

                <div className="cancha-card-body">
                  <h3>{cancha.nombre}</h3>

                  <div className="cancha-direccion-badge" style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#64748b", margin: "4px 0 8px" }}>
                    <Icons.MapPin size={14} color="#10b981" />
                    <span>{direccionCancha}</span>
                  </div>

                  <button
                    type="button"
                    className="cancha-rating-box"
                    style={{ background: "none", border: "none", cursor: "pointer", padding: "4px 0", display: "flex", alignItems: "center", gap: "6px" }}
                    onClick={() => setCanchaParaResenas(cancha)}
                    title="Ver opiniones y calificaciones"
                  >
                    <span className="stars-text" style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#f59e0b", fontWeight: 700 }}>
                      <Icons.Star size={14} color="#f59e0b" /> {ratingVal}
                    </span>
                    <span className="resenas-text" style={{ textDecoration: "underline", color: "#059669", fontSize: "12px", fontWeight: 700 }}>
                      ({resenasCount} opiniones)
                    </span>
                  </button>

                  <p className="cancha-descripcion">{cancha.descripcion}</p>
                </div>

                <div className="cancha-card-footer">
                  <button
                    onClick={() => onSelectCancha(cancha)}
                    className="btn-seleccionar-cancha"
                    disabled={cancha.activa === false}
                  >
                    {cancha.activa !== false ? "Reservar Turno" : "Mantenimiento"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Reseñas */}
      {canchaParaResenas && (
        <ResenasModal
          cancha={canchaParaResenas}
          onClose={() => setCanchaParaResenas(null)}
          onResenaAgregada={() => cargarCanchas()}
        />
      )}
    </section>
  );
}

export default Canchas;