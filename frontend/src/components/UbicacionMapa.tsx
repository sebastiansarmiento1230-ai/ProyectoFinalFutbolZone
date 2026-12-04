import { useState, useEffect, useRef } from "react";
import "./UbicacionMapa.css";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../services/api";

interface UbicacionMapaProps {
  onSelectCancha?: (cancha: any) => void;
}

export interface SedeCancha {
  id: number;
  nombre: string;
  tipo: string;
  direccion: string;
  precio_hora: number;
  capacidad: number;
  lat: number;
  lng: number;
  descripcion?: string;
  rating?: number;
  estacionTransmi: string;
  rutasTransmi: string;
  tiempoTransmiMin: number;
  ciclorrutaNombre: string;
  tiempoBiciMin: number;
  caloriasBici: number;
  tiempoPieMin: number;
  pasosPie: number;
  viaCarro: string;
  tiempoCarroMin: number;
}

// 5 Sedes oficiales con coordenadas GPS reales en Bogotá y rutas detalladas
const SEDES_DEFAULT: SedeCancha[] = [
  {
    id: 1,
    nombre: "Cancha Central (Sede El Campín / Galerías)",
    tipo: "Fútbol 5",
    direccion: "Calle 63 # 28-45, Galerías / El Campín, Bogotá",
    precio_hora: 50000,
    capacidad: 10,
    lat: 4.6533,
    lng: -74.0721,
    descripcion: "Césped sintético premium monofilamento con iluminación LED nocturna de estadio y vestuarios.",
    rating: 4.9,
    estacionTransmi: "Estación Movistar Arena / Campín (Troncal NQS)",
    rutasTransmi: "Rutas B12, G12, E32, K16, D21 · Caminar 4 min por la Calle 63",
    tiempoTransmiMin: 22,
    ciclorrutaNombre: "Ciclorruta Calle 63 y Carrera 28 (Red Galerías)",
    tiempoBiciMin: 15,
    caloriasBici: 145,
    tiempoPieMin: 35,
    pasosPie: 3800,
    viaCarro: "Por Av. NQS hacia Calle 63 o por Carrera 30",
    tiempoCarroMin: 12,
  },
  {
    id: 2,
    nombre: "Cancha Norte (Sede Chicó / Cra 15)",
    tipo: "Fútbol 7",
    direccion: "Cra. 15 # 104-20, Chicó Norte, Bogotá",
    precio_hora: 70000,
    capacidad: 14,
    lat: 4.6890,
    lng: -74.0480,
    descripcion: "Cancha amplia para juego táctico con graderías cubiertas, parqueadero y cafetería deportiva.",
    rating: 4.8,
    estacionTransmi: "Estación Calle 100 / Calle 106 (Troncal Autonorte)",
    rutasTransmi: "Rutas B10, G11, B28, B75 · SITP Rutas 19-1, C115, T163",
    tiempoTransmiMin: 32,
    ciclorrutaNombre: "Ciclorruta Carrera 15 y Parque Virrey",
    tiempoBiciMin: 24,
    caloriasBici: 210,
    tiempoPieMin: 55,
    pasosPie: 6100,
    viaCarro: "Por Autopista Norte o Carrera 15 hacia Calle 100",
    tiempoCarroMin: 18,
  },
  {
    id: 3,
    nombre: "Cancha Sur (Sede El Tunal / Av. Boyacá)",
    tipo: "Fútbol 11",
    direccion: "Av. Boyacá # 45-12 Sur, Parque El Tunal, Bogotá",
    precio_hora: 100000,
    capacidad: 22,
    lat: 4.5780,
    lng: -74.1350,
    descripcion: "Cancha reglamentaria para torneos oficiales, iluminación tipo estadio y camerinos profesionales.",
    rating: 5.0,
    estacionTransmi: "Portal del Tunal / Estación Parque (Troncal Caracas Sur)",
    rutasTransmi: "Rutas H13, H15, H21 · TransMiCable Estación Tunal · SITP T25, 260",
    tiempoTransmiMin: 40,
    ciclorrutaNombre: "Ciclorruta Av. Boyacá y Alameda El Tunal",
    tiempoBiciMin: 30,
    caloriasBici: 280,
    tiempoPieMin: 75,
    pasosPie: 8200,
    viaCarro: "Por Av. Boyacá o Autopista Sur hacia Parque El Tunal",
    tiempoCarroMin: 22,
  },
  {
    id: 4,
    nombre: "Cancha Este (Sede Chapinero Alto)",
    tipo: "Fútbol 5",
    direccion: "Calle 57 # 3-18, Chapinero Alto, Bogotá",
    precio_hora: 45000,
    capacidad: 10,
    lat: 4.6430,
    lng: -74.0590,
    descripcion: "Cancha sintética techada con cubierta termoacústica y vestuarios.",
    rating: 4.7,
    estacionTransmi: "Estación Calle 57 (Troncal Caracas) o Dual M86 / K86 (Cra 7)",
    rutasTransmi: "Rutas A60, B27, H27, D20 · TransMilenio Dual Cra 7ma",
    tiempoTransmiMin: 26,
    ciclorrutaNombre: "Ciclorruta Carrera 7ma y Carrera 13",
    tiempoBiciMin: 18,
    caloriasBici: 175,
    tiempoPieMin: 42,
    pasosPie: 4600,
    viaCarro: "Por Carrera 7ma o Av. Circunvalar",
    tiempoCarroMin: 14,
  },
  {
    id: 5,
    nombre: "Cancha Oeste (Sede Salitre / SENA Calle 26)",
    tipo: "Fútbol 7",
    direccion: "Av. Calle 26 # 68D-35, Ciudad Salitre, Bogotá",
    precio_hora: 65000,
    capacidad: 14,
    lat: 4.6570,
    lng: -74.1080,
    descripcion: "Cancha techada con iluminación LED, graderías modernas y zona de hidratación.",
    rating: 4.9,
    estacionTransmi: "Estación Salitre - El Greco / CAN (Troncal Calle 26)",
    rutasTransmi: "Rutas K16, K43, K54, K86 · Alimentador SENA Calle 26",
    tiempoTransmiMin: 18,
    ciclorrutaNombre: "Ciclorruta Av. Calle 26 (Eje Ambiental y de Transporte)",
    tiempoBiciMin: 12,
    caloriasBici: 115,
    tiempoPieMin: 28,
    pasosPie: 3100,
    viaCarro: "Por Av. El Dorado (Calle 26) o Av. Carrera 68",
    tiempoCarroMin: 10,
  },
];

// Puntos de partida rápidos en Bogotá
const PUNTOS_ORIGEN = [
  { nombre: "📍 Mi Ubicación GPS Actual", lat: 0, lng: 0, esGps: true },
  { nombre: "SENA Sede Salitre (Calle 26)", lat: 4.6550, lng: -74.1120 },
  { nombre: "Portal Norte (TransMilenio)", lat: 4.7554, lng: -74.0456 },
  { nombre: "Calle 100 con Autopista Norte", lat: 4.6860, lng: -74.0580 },
  { nombre: "Aeropuerto El Dorado (Terminal 1)", lat: 4.6970, lng: -74.1400 },
  { nombre: "Plaza de las Américas / Kennedy", lat: 4.6180, lng: -74.1350 },
  { nombre: "Portal del Tunal (Sur)", lat: 4.5700, lng: -74.1380 },
  { nombre: "Centro Internacional (Cra 7 # 32)", lat: 4.6200, lng: -74.0680 },
];

// Proyección de coordenadas geográficas de Bogotá en el Mapa Artificial (viewBox 800 x 600)
const proyectarCoordenada = (lat: number, lng: number) => {
  const minLat = 4.55;
  const maxLat = 4.75;
  const minLng = -74.16;
  const maxLng = -74.03;

  const x = Math.max(40, Math.min(760, ((lng - minLng) / (maxLng - minLng)) * 800));
  const y = Math.max(40, Math.min(560, ((maxLat - lat) / (maxLat - minLat)) * 600));
  return { x: Math.round(x), y: Math.round(y) };
};

function UbicacionMapa({ onSelectCancha }: UbicacionMapaProps) {
  const [canchasSedes, setCanchasSedes] = useState<SedeCancha[]>(SEDES_DEFAULT);
  const [sedeSeleccionada, setSedeSeleccionada] = useState<SedeCancha>(SEDES_DEFAULT[0]);
  const [puntoPartidaIdx, setPuntoPartidaIdx] = useState<number>(1);
  const [ubicacionUsuario, setUbicacionUsuario] = useState<{ lat: number; lng: number; nombre: string } | null>({
    lat: 4.6550,
    lng: -74.1120,
    nombre: "SENA Sede Salitre (Calle 26)",
  });
  const [calculandoRuta, setCalculandoRuta] = useState<boolean>(false);
  const [metricasRuta, setMetricasRuta] = useState<{
    distanciaKm: number;
    tiempoCarroMin: number;
    tiempoBiciMin: number;
    tiempoPieMin: number;
    tiempoTransmiMin: number;
  } | null>({
    distanciaKm: 4.8,
    tiempoCarroMin: 12,
    tiempoBiciMin: 15,
    tiempoPieMin: 35,
    tiempoTransmiMin: 22,
  });

  const [modoTransporte, setModoTransporte] = useState<"transmi" | "bici" | "pie" | "carro">("transmi");
  const [cargandoGps, setCargandoGps] = useState<boolean>(false);
  const [mensajeGps, setMensajeGps] = useState<string | null>(null);

  // 🔔 MODAL DE SOLICITUD DE PERMISO DE GEOLOCALIZACIÓN
  const [mostrarModalPermiso, setMostrarModalPermiso] = useState<boolean>(true);

  // 🗺️ MODO DE VISTA: MAPA ARTIFICIAL (TIPO GOOGLE MAPS) O SATELITAL (LEAFLET)
  const [vistaMapa, setVistaMapa] = useState<"artificial" | "satelital">("artificial");

  // Estado de simulación de viaje interactivo
  const [simulandoViaje, setSimulandoViaje] = useState<boolean>(false);
  const [progresoSimulacion, setProgresoSimulacion] = useState<number>(0);
  const [zoomArtificial, setZoomArtificial] = useState<number>(1);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);

  // Cargar canchas activas
  const cargarCanchas = async () => {
    try {
      const res = await api.obtenerCanchas(true);
      if (res.success && Array.isArray(res.data) && res.data.length > 0) {
        const mapaId = new Map(SEDES_DEFAULT.map((s) => [s.id, s]));
        const merged: SedeCancha[] = res.data.map((c: any) => {
          const defaultSede = mapaId.get(c.id) || SEDES_DEFAULT[0];
          return {
            ...defaultSede,
            id: c.id,
            nombre: c.nombre || defaultSede.nombre,
            tipo: c.tipo || defaultSede.tipo,
            precio_hora: Number(c.precio_hora) || defaultSede.precio_hora,
          };
        });
        setCanchasSedes(merged.length >= 3 ? merged : SEDES_DEFAULT);
      }
    } catch {
      setCanchasSedes(SEDES_DEFAULT);
    }
  };

  useEffect(() => {
    cargarCanchas();
    const onCanchasChange = () => cargarCanchas();
    window.addEventListener("fz_canchas_update", onCanchasChange);
    return () => window.removeEventListener("fz_canchas_update", onCanchasChange);
  }, []);

  // Animación del simulador de viaje
  useEffect(() => {
    let animTimer: any = null;
    if (simulandoViaje) {
      setProgresoSimulacion(0);
      animTimer = setInterval(() => {
        setProgresoSimulacion((prev) => {
          if (prev >= 100) {
            clearInterval(animTimer);
            setSimulandoViaje(false);
            return 100;
          }
          return prev + 2;
        });
      }, 70);
    }
    return () => {
      if (animTimer) clearInterval(animTimer);
    };
  }, [simulandoViaje]);

  // Inicializar Leaflet Map (cuando se elija vista satelital)
  useEffect(() => {
    if (vistaMapa !== "satelital") return;
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    try {
      const map = L.map(mapContainerRef.current, {
        center: [4.6533, -74.0721],
        zoom: 12,
        zoomControl: false,
      });

      L.control.zoom({ position: "topright" }).addTo(map);

      L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        maxZoom: 19,
        subdomains: "abcd",
      }).addTo(map);

      markersLayerRef.current = L.layerGroup().addTo(map);
      routeLayerRef.current = L.layerGroup().addTo(map);
      mapInstanceRef.current = map;
    } catch {
      // Fallback
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [vistaMapa]);

  // Actualizar marcadores Leaflet
  useEffect(() => {
    if (vistaMapa !== "satelital") return;
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();

    canchasSedes.forEach((sede) => {
      const isSelected = sede.id === sedeSeleccionada?.id;

      const customIcon = L.divIcon({
        className: `fz-leaflet-custom-marker ${isSelected ? "selected" : ""}`,
        html: `
          <div class="fz-map-pin ${isSelected ? "active" : ""}">
            <div class="fz-pin-ball">⚽</div>
            <div class="fz-pin-label">${sede.tipo}</div>
            <div class="fz-pin-pulse"></div>
          </div>
        `,
        iconSize: [44, 52],
        iconAnchor: [22, 50],
        popupAnchor: [0, -45],
      });

      const marker = L.marker([sede.lat, sede.lng], { icon: customIcon }).addTo(markersLayer);

      const popupHtml = `
        <div class="fz-map-popup-card">
          <div class="fz-popup-badge">${sede.tipo.toUpperCase()}</div>
          <h4 class="fz-popup-title">${sede.nombre}</h4>
          <p class="fz-popup-addr">📍 ${sede.direccion}</p>
          <div class="fz-popup-details">
            <span>Tarifa: <strong>$${sede.precio_hora.toLocaleString("es-CO")} COP</strong></span>
            <span>Capacidad: <strong>${sede.capacidad} jug.</strong></span>
          </div>
          <button id="btn-popup-reserve-${sede.id}" class="fz-btn-popup-action">
            ⚽ Reservar esta Cancha
          </button>
        </div>
      `;

      marker.bindPopup(popupHtml, { maxWidth: 280, className: "fz-leaflet-popup" });

      marker.on("popupopen", () => {
        const btn = document.getElementById(`btn-popup-reserve-${sede.id}`);
        if (btn && onSelectCancha) {
          btn.onclick = () => onSelectCancha(sede);
        }
      });

      marker.on("click", () => {
        setSedeSeleccionada(sede);
      });
    });
  }, [canchasSedes, sedeSeleccionada, onSelectCancha, vistaMapa]);

  // Trazar Ruta Simulada / Real estilo Google Maps
  const calcularYTrazarRuta = async () => {
    if (!ubicacionUsuario || !sedeSeleccionada) return;

    setCalculandoRuta(true);

    const origenLat = ubicacionUsuario.lat;
    const origenLng = ubicacionUsuario.lng;
    const destLat = sedeSeleccionada.lat;
    const destLng = sedeSeleccionada.lng;

    // Cálculo geométrico de distancia vial en Bogotá
    const R = 6371;
    const dLat = ((destLat - origenLat) * Math.PI) / 180;
    const dLng = ((destLng - origenLng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((origenLat * Math.PI) / 180) *
        Math.cos((destLat * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distanciaVial = Math.max(1.5, Math.round(R * c * 1.34 * 10) / 10);

    setMetricasRuta({
      distanciaKm: distanciaVial,
      tiempoCarroMin: Math.max(8, Math.round((distanciaVial / 24) * 60)),
      tiempoBiciMin: Math.max(10, Math.round((distanciaVial / 15) * 60)),
      tiempoPieMin: Math.max(15, Math.round((distanciaVial / 4.5) * 60)),
      tiempoTransmiMin: Math.max(16, Math.round((distanciaVial / 20) * 60 + 10)),
    });

    // Si Leaflet está activo en pantalla, trazar allí también
    if (vistaMapa === "satelital" && mapInstanceRef.current && routeLayerRef.current) {
      const routeLayer = routeLayerRef.current;
      routeLayer.clearLayers();

      const originIcon = L.divIcon({
        className: "fz-origin-marker",
        html: `
          <div class="fz-user-location-pin">
            <div class="fz-user-dot"></div>
            <div class="fz-user-ripple"></div>
            <div class="fz-user-tag">TU POSICIÓN</div>
          </div>
        `,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });

      L.marker([origenLat, origenLng], { icon: originIcon })
        .bindTooltip(`📍 Origen: ${ubicacionUsuario.nombre}`, { permanent: false })
        .addTo(routeLayer);

      const puntosRuta: [number, number][] = [
        [origenLat, origenLng],
        [origenLat + (destLat - origenLat) * 0.45, origenLng],
        [origenLat + (destLat - origenLat) * 0.45, destLng],
        [destLat, destLng],
      ];

      L.polyline(puntosRuta, {
        color: "rgba(59, 130, 246, 0.4)",
        weight: 10,
        lineCap: "round",
      }).addTo(routeLayer);

      L.polyline(puntosRuta, {
        color: "#2563eb",
        weight: 5,
        opacity: 0.95,
        dashArray: "8, 12",
        className: "fz-animated-route-line",
      }).addTo(routeLayer);

      const bounds = L.latLngBounds([[origenLat, origenLng], [destLat, destLng]]);
      mapInstanceRef.current.fitBounds(bounds, { padding: [60, 60] });
    }

    setCalculandoRuta(false);
  };

  useEffect(() => {
    calcularYTrazarRuta();
  }, [ubicacionUsuario, sedeSeleccionada, vistaMapa]);

  // Manejador del Selector de Punto de Partida
  const manejarCambioOrigen = (index: number) => {
    setPuntoPartidaIdx(index);
    const seleccionado = PUNTOS_ORIGEN[index];

    if (seleccionado.esGps) {
      obtenerGpsActual();
    } else {
      setUbicacionUsuario({
        lat: seleccionado.lat,
        lng: seleccionado.lng,
        nombre: seleccionado.nombre,
      });
      setMensajeGps(null);
    }
  };

  // Obtener Ubicación Real con Geolocation API
  const obtenerGpsActual = () => {
    if (!navigator.geolocation) {
      setMensajeGps("Tu navegador no soporta geolocalización GPS.");
      return;
    }

    setCargandoGps(true);
    setMensajeGps("Detectando tu ubicación en tiempo real...");

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setUbicacionUsuario({
          lat: latitude,
          lng: longitude,
          nombre: "Tu ubicación en tiempo real",
        });
        setCargandoGps(false);
        setMensajeGps("✓ Ubicación detectada en tiempo real");
        setTimeout(() => setMensajeGps(null), 3500);
      },
      () => {
        setCargandoGps(false);
        setMensajeGps("Permiso denegado. Usando ubicación de referencia en Bogotá.");
        setUbicacionUsuario({
          lat: 4.6550,
          lng: -74.1120,
          nombre: "SENA Sede Salitre (Calle 26)",
        });
        setTimeout(() => setMensajeGps(null), 4000);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Coordenadas calculadas para el mapa artificial
  const userPt = ubicacionUsuario
    ? proyectarCoordenada(ubicacionUsuario.lat, ubicacionUsuario.lng)
    : { x: 320, y: 300 };

  const destPt = sedeSeleccionada
    ? proyectarCoordenada(sedeSeleccionada.lat, sedeSeleccionada.lng)
    : { x: 520, y: 300 };

  // Puntos intermedios para la ruta en escuadra por las avenidas de Bogotá
  const midPt = {
    x: userPt.x,
    y: destPt.y,
  };

  // Coordenada del vehículo animado en la simulación
  const vehiculoPos = (() => {
    const t = progresoSimulacion / 100;
    if (t <= 0.5) {
      const subT = t / 0.5;
      return {
        x: userPt.x + (midPt.x - userPt.x) * subT,
        y: userPt.y + (midPt.y - userPt.y) * subT,
      };
    } else {
      const subT = (t - 0.5) / 0.5;
      return {
        x: midPt.x + (destPt.x - midPt.x) * subT,
        y: midPt.y + (destPt.y - midPt.y) * subT,
      };
    }
  })();

  // Enlaces de navegación externa
  const obtenerUrlGoogleMaps = () => {
    if (!sedeSeleccionada) return "https://maps.google.com";
    const dest = `${sedeSeleccionada.lat},${sedeSeleccionada.lng}`;
    if (ubicacionUsuario) {
      return `https://www.google.com/maps/dir/?api=1&origin=${ubicacionUsuario.lat},${ubicacionUsuario.lng}&destination=${dest}&travelmode=driving`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(sedeSeleccionada.direccion)}`;
  };

  const obtenerUrlWaze = () => {
    if (!sedeSeleccionada) return "https://waze.com";
    return `https://waze.com/ul?ll=${sedeSeleccionada.lat},${sedeSeleccionada.lng}&navigate=yes`;
  };

  return (
    <section id="ubicacion" className="fz-map-section">
      {/* 🔔 MODAL INTERACTIVO DE AUTORIZACIÓN DE UBICACIÓN */}
      {mostrarModalPermiso && (
        <div className="fz-permiso-modal-overlay">
          <div className="fz-permiso-modal-card">
            <div className="fz-permiso-icon-halo">
              <span className="fz-permiso-badge-ball">⚽</span>
              <span className="fz-permiso-badge-pin">📍</span>
            </div>
            <h3>Autorización de Ubicación en Tiempo Real</h3>
            <p>
              ¿Permites a <strong>FutbolZone</strong> acceder a tu ubicación actual para trazar tu ruta de viaje hacia las canchas, calcular distancias exactas y mostrarte las estaciones de TransMilenio, ciclorrutas y vías de Bogotá?
            </p>
            <div className="fz-permiso-perks">
              <div className="fz-perk-item">
                <span className="fz-perk-icon">🗺️</span>
                <span>Mapa artificial interactivo estilo Google Maps con calles de Bogotá</span>
              </div>
              <div className="fz-perk-item">
                <span className="fz-perk-icon">🚌</span>
                <span>Estaciones de TransMilenio y rutas SITP sugeridas</span>
              </div>
              <div className="fz-perk-item">
                <span className="fz-perk-icon">🚲</span>
                <span>Ciclorrutas oficiales de Bogotá y estimación de calorías</span>
              </div>
            </div>
            <div className="fz-permiso-modal-buttons">
              <button
                type="button"
                className="fz-btn-permiso-allow"
                onClick={() => {
                  setMostrarModalPermiso(false);
                  obtenerGpsActual();
                }}
              >
                ✓ Sí, Autorizo Mi Ubicación en Tiempo Real
              </button>
              <button
                type="button"
                className="fz-btn-permiso-deny"
                onClick={() => {
                  setMostrarModalPermiso(false);
                  setUbicacionUsuario({
                    lat: 4.6550,
                    lng: -74.1120,
                    nombre: "SENA Sede Salitre (Calle 26)",
                  });
                }}
              >
                Usar Ubicación por Defecto (SENA Bogotá)
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="fz-map-wrapper">
        {/* Cabecera de la Sección */}
        <div className="fz-map-header">
          <div className="fz-badge-pill">
            <span>📍 Trazador de Rutas y Navegación Deportiva</span>
          </div>
          <h2>Mapa Interactivo de Canchas y Rutas en Bogotá</h2>
          <p>
            Visualiza las 5 canchas deportivas en tiempo real, calcula el camino óptimo desde tu ubicación y consulta cómo llegar en TransMilenio, cicla, a pie o en vehículo.
          </p>
        </div>

        {/* Grid de Mapa + Panel Lateral */}
        <div className="fz-map-grid-container">
          {/* Panel Lateral de Control y Rutas */}
          <div className="fz-map-sidebar-card">
            {/* Selector de Punto de Partida */}
            <div className="fz-map-control-group">
              <label className="fz-control-label">
                <span>🚩 Punto de Partida / Tu Origen:</span>
              </label>

              <div className="fz-origin-select-wrapper">
                <select
                  value={puntoPartidaIdx}
                  onChange={(e) => manejarCambioOrigen(Number(e.target.value))}
                  className="fz-select-origin"
                >
                  {PUNTOS_ORIGEN.map((punto, idx) => (
                    <option key={idx} value={idx}>
                      {punto.nombre}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  className="fz-btn-gps-locate"
                  onClick={obtenerGpsActual}
                  disabled={cargandoGps}
                  title="Obtener mi posición GPS en tiempo real"
                >
                  {cargandoGps ? "🛰️" : "🎯 GPS"}
                </button>
              </div>

              {mensajeGps && (
                <div className="fz-gps-status-msg">
                  <span>{mensajeGps}</span>
                </div>
              )}
            </div>

            {/* Selector de Canchas Destino (Las 5 Canchas) */}
            <div className="fz-map-control-group">
              <label className="fz-control-label">
                <span>⚽ Cancha de Destino ({canchasSedes.length} sedes):</span>
              </label>
              <div className="fz-sedes-pills-list">
                {canchasSedes.map((sede) => (
                  <button
                    key={sede.id}
                    type="button"
                    className={`fz-sede-pill-btn ${sede.id === sedeSeleccionada?.id ? "active" : ""}`}
                    onClick={() => setSedeSeleccionada(sede)}
                  >
                    <div className="fz-sede-pill-top">
                      <strong>{sede.nombre}</strong>
                      <span className="fz-pill-type-tag">{sede.tipo}</span>
                    </div>
                    <div className="fz-sede-pill-sub">
                      📍 {sede.direccion} · <strong>${sede.precio_hora.toLocaleString("es-CO")}</strong>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Pestañas de Transporte (TransMilenio, Bici, A pie, Carro/Moto) */}
            <div className="fz-transport-tabs">
              <button
                type="button"
                className={`fz-trans-tab-btn ${modoTransporte === "transmi" ? "active" : ""}`}
                onClick={() => setModoTransporte("transmi")}
              >
                🚌 Bus / TransMilenio
              </button>
              <button
                type="button"
                className={`fz-trans-tab-btn ${modoTransporte === "bici" ? "active" : ""}`}
                onClick={() => setModoTransporte("bici")}
              >
                🚲 Cicla
              </button>
              <button
                type="button"
                className={`fz-trans-tab-btn ${modoTransporte === "pie" ? "active" : ""}`}
                onClick={() => setModoTransporte("pie")}
              >
                🚶 A Pie
              </button>
              <button
                type="button"
                className={`fz-trans-tab-btn ${modoTransporte === "carro" ? "active" : ""}`}
                onClick={() => setModoTransporte("carro")}
              >
                🚗 Carro / Moto
              </button>
            </div>

            {/* Detalles de Ruta de Transporte */}
            <div className="fz-transport-detail-box">
              {modoTransporte === "transmi" && (
                <div className="fz-trans-content">
                  <div className="fz-trans-badge red">🔴 TransMilenio Bogotá</div>
                  <h4>{sedeSeleccionada.estacionTransmi}</h4>
                  <p className="fz-trans-sub">
                    <strong>Rutas sugeridas:</strong> {sedeSeleccionada.rutasTransmi}
                  </p>
                  <div className="fz-trans-meta-row">
                    <span>⏱️ Tiempo estimado: <strong>{metricasRuta?.tiempoTransmiMin || sedeSeleccionada.tiempoTransmiMin} min</strong></span>
                    <span>💳 Tarifa: <strong>$2.950 COP (TuLlave)</strong></span>
                  </div>
                </div>
              )}

              {modoTransporte === "bici" && (
                <div className="fz-trans-content">
                  <div className="fz-trans-badge green">🟢 Red de Ciclorrutas de Bogotá</div>
                  <h4>{sedeSeleccionada.ciclorrutaNombre}</h4>
                  <p className="fz-trans-sub">
                    Ruta recomendada por ciclo-carril segregado y seguro para deportistas.
                  </p>
                  <div className="fz-trans-meta-row">
                    <span>⏱️ Tiempo en bici: <strong>{metricasRuta?.tiempoBiciMin || sedeSeleccionada.tiempoBiciMin} min</strong></span>
                    <span>🔥 Calorías: <strong>~{sedeSeleccionada.caloriasBici} kcal</strong></span>
                  </div>
                </div>
              )}

              {modoTransporte === "pie" && (
                <div className="fz-trans-content">
                  <div className="fz-trans-badge blue">🔵 Ruta Peatonal</div>
                  <h4>Caminata directa hacia la sede</h4>
                  <p className="fz-trans-sub">
                    Trayecto peatonal por andenes amplios, cruces semaforizados y puentes peatonales.
                  </p>
                  <div className="fz-trans-meta-row">
                    <span>⏱️ Tiempo a pie: <strong>{metricasRuta?.tiempoPieMin || sedeSeleccionada.tiempoPieMin} min</strong></span>
                    <span>👟 Pasos aprox: <strong>~{sedeSeleccionada.pasosPie.toLocaleString()} pasos</strong></span>
                  </div>
                </div>
              )}

              {modoTransporte === "carro" && (
                <div className="fz-trans-content">
                  <div className="fz-trans-badge orange">🟠 Vía Vehicular (Carro / Moto)</div>
                  <h4>{sedeSeleccionada.viaCarro}</h4>
                  <p className="fz-trans-sub">
                    Vía principal recomendada con tráfico fluido. La sede cuenta con <strong>parqueadero privado vigilado</strong>.
                  </p>
                  <div className="fz-trans-meta-row">
                    <span>⏱️ Tiempo estimado: <strong>{metricasRuta?.tiempoCarroMin || sedeSeleccionada.tiempoCarroMin} min</strong></span>
                    <span>🅿️ Parqueadero: <strong>Disponible en Sede</strong></span>
                  </div>
                </div>
              )}
            </div>

            {/* Tarjeta de Métricas y Tiempos de Viaje */}
            {metricasRuta && (
              <div className="fz-route-metrics-card">
                <div className="fz-metrics-header">
                  <div>
                    <span className="fz-metrics-title">DISTANCIA DESDE TU UBICACIÓN</span>
                    <div className="fz-dist-val">{metricasRuta.distanciaKm} km</div>
                  </div>
                  <button
                    type="button"
                    className="fz-btn-start-trip"
                    onClick={() => {
                      calcularYTrazarRuta();
                      setSimulandoViaje(true);
                    }}
                    title="Simular recorrido animado hacia la cancha"
                  >
                    {simulandoViaje ? "⏳ Navegando..." : "🚀 Simular Viaje"}
                  </button>
                </div>

                <div className="fz-metrics-grid">
                  <div className="fz-metric-pill">
                    <span className="fmp-icon">🚗</span>
                    <span className="fmp-time">{metricasRuta.tiempoCarroMin} min</span>
                    <span className="fmp-label">Carro / Moto</span>
                  </div>
                  <div className="fz-metric-pill">
                    <span className="fmp-icon">🚌</span>
                    <span className="fmp-time">{metricasRuta.tiempoTransmiMin} min</span>
                    <span className="fmp-label">TransMilenio</span>
                  </div>
                  <div className="fz-metric-pill">
                    <span className="fmp-icon">🚲</span>
                    <span className="fmp-time">{metricasRuta.tiempoBiciMin} min</span>
                    <span className="fmp-label">Cicla</span>
                  </div>
                  <div className="fz-metric-pill">
                    <span className="fmp-icon">🚶</span>
                    <span className="fmp-time">{metricasRuta.tiempoPieMin} min</span>
                    <span className="fmp-label">A Pie</span>
                  </div>
                </div>

                {/* Acciones de Reserva */}
                <div className="fz-map-actions-group">
                  {onSelectCancha && sedeSeleccionada && (
                    <button
                      type="button"
                      className="fz-btn-primary-reserve"
                      onClick={() => onSelectCancha(sedeSeleccionada)}
                    >
                      ⚽ Reservar Turno en {sedeSeleccionada.nombre}
                    </button>
                  )}

                  <div className="fz-nav-buttons-row">
                    <a
                      href={obtenerUrlGoogleMaps()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fz-btn-nav-app gmaps"
                    >
                      🗺️ Ver en Google Maps
                    </a>

                    <a
                      href={obtenerUrlWaze()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fz-btn-nav-app waze"
                    >
                      🚗 Iniciar en Waze
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Canvas Interactivo del Mapa */}
          <div className="fz-map-canvas-card">
            {/* Barra Superior Google Maps */}
            <div className="fz-gmaps-search-bar">
              <div className="fz-gmaps-search-left">
                <span className="fz-gmaps-logo">Google Maps <span className="fz-badge-sim">ARTIFICIAL</span></span>
                <span className="fz-gmaps-search-query">
                  📍 Bogotá, Colombia · {canchasSedes.length} Canchas FutbolZone {calculandoRuta ? "· ⏳ Calculando ruta..." : ""}
                </span>
              </div>

              {/* Selector de Modo de Mapa */}
              <div className="fz-gmaps-view-switcher">
                <button
                  type="button"
                  className={`fz-btn-view-toggle ${vistaMapa === "artificial" ? "active" : ""}`}
                  onClick={() => setVistaMapa("artificial")}
                >
                  🗺️ Mapa Vial (Calles)
                </button>
                <button
                  type="button"
                  className={`fz-btn-view-toggle ${vistaMapa === "satelital" ? "active" : ""}`}
                  onClick={() => setVistaMapa("satelital")}
                >
                  🛰️ Satélite OSM
                </button>
              </div>
            </div>

            {/* Banner de Navegación Giro a Giro estilo Google Maps */}
            {vistaMapa === "artificial" && (
              <div className="fz-gmaps-nav-banner">
                <div className="fz-gmaps-turn-icon">
                  {modoTransporte === "carro" && "🚗 ⬆️"}
                  {modoTransporte === "transmi" && "🚌 🔴"}
                  {modoTransporte === "bici" && "🚲 🟢"}
                  {modoTransporte === "pie" && "🚶 🔵"}
                </div>
                <div className="fz-gmaps-nav-text">
                  <div className="fz-gmaps-nav-street">
                    {sedeSeleccionada.viaCarro} hacia {sedeSeleccionada.nombre}
                  </div>
                  <div className="fz-gmaps-nav-sub">
                    {metricasRuta?.tiempoCarroMin || 12} min ({metricasRuta?.distanciaKm || 4.8} km) · Tráfico fluido en Bogotá
                  </div>
                </div>
                <button
                  type="button"
                  className={`fz-gmaps-btn-sim-toggle ${simulandoViaje ? "active" : ""}`}
                  onClick={() => setSimulandoViaje(!simulandoViaje)}
                >
                  {simulandoViaje ? "⏹️ Detener" : "▶ Iniciar Guía"}
                </button>
              </div>
            )}

            {/* ══════════════════════════════════════════════════
                MAPA ARTIFICIAL INTERACTIVO CON CALLES DE BOGOTÁ
                ══════════════════════════════════════════════════ */}
            {vistaMapa === "artificial" ? (
              <div className="fz-artificial-map-container">
                <svg
                  viewBox="0 0 800 600"
                  className="fz-artificial-map-svg"
                  style={{ transform: `scale(${zoomArtificial})` }}
                >
                  <defs>
                    {/* Filtro de sombra para los pines de Google Maps */}
                    <filter id="pinShadow" x="-20%" y="-20%" width="140%" height="140%">
                      <feDropShadow dx="0" dy="4" stdDeviation="4" floodOpacity="0.35" />
                    </filter>
                    {/* Gradiente de ruta Google Maps */}
                    <linearGradient id="routeGradGmaps" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#3b82f6" />
                      <stop offset="100%" stopColor="#1d4ed8" />
                    </linearGradient>
                  </defs>

                  {/* 1. Fondo de Terreno Base de Bogotá */}
                  <rect x="0" y="0" width="800" height="600" fill="#f1f5f9" className="map-base-bg" />

                  {/* 2. Cerros Orientales (Cordillera Este de Bogotá) */}
                  <polygon
                    points="680,0 800,0 800,600 700,600 680,480 660,350 670,220 660,100"
                    fill="#e2ece4"
                    className="map-mountains"
                  />
                  <text x="730" y="240" fontSize="11" fill="#64748b" fontWeight="800" letterSpacing="1" transform="rotate(90, 730, 240)">
                    CERROS ORIENTALES (MONSERRATE)
                  </text>

                  {/* 3. Zonas Verdes / Parques de Bogotá */}
                  {/* Parque Simón Bolívar y Virgilio Barco */}
                  <rect x="340" y="250" width="90" height="70" rx="10" fill="#d4edda" stroke="#c3e6cb" strokeWidth="1.5" />
                  <ellipse cx="375" cy="275" rx="20" ry="12" fill="#bee3f8" />
                  <text x="350" y="266" fontSize="9" fontWeight="700" fill="#2d6a4f">Pq. Simón Bolívar</text>

                  {/* Estadio El Campín & Movistar Arena */}
                  <rect x="500" y="280" width="55" height="45" rx="8" fill="#d1fae5" stroke="#10b981" strokeWidth="1.5" />
                  <text x="505" y="295" fontSize="8.5" fontWeight="800" fill="#065f46">🏟️ El Campín</text>

                  {/* Parque El Tunal (Sur) */}
                  <rect x="150" y="500" width="85" height="60" rx="8" fill="#d4edda" stroke="#c3e6cb" strokeWidth="1.5" />
                  <ellipse cx="185" cy="525" rx="18" ry="10" fill="#bee3f8" />
                  <text x="160" y="516" fontSize="9" fontWeight="700" fill="#2d6a4f">Pq. El Tunal</text>

                  {/* Parque El Virrey / Chicó (Norte) */}
                  <rect x="580" y="170" width="90" height="25" rx="6" fill="#d4edda" />
                  <text x="590" y="186" fontSize="8.5" fontWeight="700" fill="#2d6a4f">Pq. El Virrey</text>

                  {/* 4. RED DE CALLES SECUNDARIAS (Cuadrícula urbana de Bogotá) */}
                  <g stroke="#ffffff" strokeWidth="3" opacity="0.95">
                    {/* Calles secundarias horizontales */}
                    <line x1="120" y1="80" x2="700" y2="80" />
                    <line x1="100" y1="120" x2="700" y2="120" />
                    <line x1="100" y1="160" x2="700" y2="160" />
                    <line x1="80" y1="210" x2="700" y2="210" />
                    <line x1="60" y1="330" x2="700" y2="330" />
                    <line x1="60" y1="370" x2="700" y2="370" />
                    <line x1="60" y1="410" x2="700" y2="410" />
                    <line x1="60" y1="450" x2="700" y2="450" />
                    <line x1="60" y1="490" x2="700" y2="490" />
                    <line x1="60" y1="540" x2="700" y2="540" />

                    {/* Carreras secundarias verticales */}
                    <line x1="160" y1="40" x2="160" y2="580" />
                    <line x1="220" y1="40" x2="220" y2="580" />
                    <line x1="300" y1="40" x2="300" y2="580" />
                    <line x1="400" y1="40" x2="400" y2="580" />
                    <line x1="470" y1="40" x2="470" y2="580" />
                    <line x1="560" y1="40" x2="560" y2="580" />
                    <line x1="610" y1="40" x2="610" y2="580" />
                  </g>

                  {/* 5. AVENIDAS ARTERIAS PRINCIPALES (AMARILLO GOOGLE MAPS) */}
                  <g className="map-arteries">
                    {/* Autopista Norte (Norte hacia NQS / Calle 80) */}
                    <line x1="640" y1="40" x2="520" y2="250" stroke="#fef08a" strokeWidth="12" strokeLinecap="round" />
                    <line x1="640" y1="40" x2="520" y2="250" stroke="#facc15" strokeWidth="10" strokeLinecap="round" />

                    {/* Av. NQS (Carrera 30) */}
                    <line x1="520" y1="250" x2="240" y2="570" stroke="#fef08a" strokeWidth="14" strokeLinecap="round" />
                    <line x1="520" y1="250" x2="240" y2="570" stroke="#facc15" strokeWidth="11" strokeLinecap="round" />

                    {/* Av. El Dorado (Calle 26 - Aeropuerto a Centro) */}
                    <line x1="80" y1="280" x2="650" y2="350" stroke="#fef08a" strokeWidth="14" strokeLinecap="round" />
                    <line x1="80" y1="280" x2="650" y2="350" stroke="#facc15" strokeWidth="11" strokeLinecap="round" />

                    {/* Av. Boyacá (Sur a Norte) */}
                    <line x1="180" y1="580" x2="320" y2="60" stroke="#fef08a" strokeWidth="12" strokeLinecap="round" />
                    <line x1="180" y1="580" x2="320" y2="60" stroke="#facc15" strokeWidth="9" strokeLinecap="round" />

                    {/* Av. Carrera 68 */}
                    <line x1="260" y1="520" x2="480" y2="150" stroke="#fef08a" strokeWidth="12" strokeLinecap="round" />
                    <line x1="260" y1="520" x2="480" y2="150" stroke="#facc15" strokeWidth="9" strokeLinecap="round" />

                    {/* Carrera 7ma (Oriente) */}
                    <line x1="670" y1="60" x2="630" y2="520" stroke="#fef08a" strokeWidth="12" strokeLinecap="round" />
                    <line x1="670" y1="60" x2="630" y2="520" stroke="#facc15" strokeWidth="9" strokeLinecap="round" />

                    {/* Calle 100 */}
                    <line x1="380" y1="160" x2="660" y2="160" stroke="#ffffff" strokeWidth="8" />
                    {/* Calle 80 */}
                    <line x1="140" y1="220" x2="520" y2="240" stroke="#ffffff" strokeWidth="9" />
                    {/* Calle 63 */}
                    <line x1="330" y1="290" x2="650" y2="305" stroke="#ffffff" strokeWidth="8" />
                    {/* Calle 53 */}
                    <line x1="300" y1="320" x2="640" y2="330" stroke="#ffffff" strokeWidth="7" />
                    {/* Av. Primero de Mayo */}
                    <line x1="80" y1="470" x2="400" y2="470" stroke="#ffffff" strokeWidth="8" />
                  </g>

                  {/* 6. Rótulos de las Avenidas Principales */}
                  <g fontSize="9.5" fontWeight="800" fill="#475569" className="map-street-names">
                    <text x="590" y="110" transform="rotate(58, 590, 110)">Autopista Norte</text>
                    <text x="360" y="440" transform="rotate(-48, 360, 440)">Av. NQS (Cra 30)</text>
                    <text x="180" y="274">Av. Calle 26 (El Dorado)</text>
                    <text x="230" y="380" transform="rotate(-75, 230, 380)">Av. Boyacá</text>
                    <text x="360" y="360" transform="rotate(-58, 360, 360)">Av. Cra 68</text>
                    <text x="645" y="260" transform="rotate(85, 645, 260)">Carrera 7ma</text>
                    <text x="210" y="214">Av. Calle 80</text>
                    <text x="440" y="154">Calle 100</text>
                    <text x="525" y="322">Calle 63</text>
                    <text x="110" y="464">Av. 1° de Mayo</text>
                  </g>

                  {/* 7. Estaciones de TransMilenio */}
                  <g className="map-transmi-stations">
                    {/* Campín */}
                    <circle cx="510" cy="270" r="5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="450" y="265" fontSize="8" fontWeight="800" fill="#dc2626">TM Campín</text>

                    {/* Calle 100 */}
                    <circle cx="595" cy="160" r="5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="604" y="163" fontSize="8" fontWeight="800" fill="#dc2626">TM Calle 100</text>

                    {/* Portal Tunal */}
                    <circle cx="195" cy="530" r="5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="125" y="534" fontSize="8" fontWeight="800" fill="#dc2626">TM Portal Tunal</text>

                    {/* CAN Salitre */}
                    <circle cx="340" cy="296" r="5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="348" y="310" fontSize="8" fontWeight="800" fill="#dc2626">TM CAN / Salitre</text>

                    {/* Calle 57 */}
                    <circle cx="630" cy="335" r="5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                    <text x="575" y="348" fontSize="8" fontWeight="800" fill="#dc2626">TM Calle 57</text>
                  </g>

                  {/* 8. RUTA TRAZADA ENMARCADA ESTILO GOOGLE MAPS */}
                  <g className="map-route-layer">
                    {/* Halo de sombra de la ruta */}
                    <path
                      d={`M ${userPt.x} ${userPt.y} L ${midPt.x} ${midPt.y} L ${destPt.x} ${destPt.y}`}
                      fill="none"
                      stroke="rgba(37, 99, 235, 0.28)"
                      strokeWidth="16"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />

                    {/* Ruta Principal Azul Google Maps */}
                    <path
                      d={`M ${userPt.x} ${userPt.y} L ${midPt.x} ${midPt.y} L ${destPt.x} ${destPt.y}`}
                      fill="none"
                      stroke="url(#routeGradGmaps)"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="fz-gmaps-active-route"
                    />

                    {/* Flechas directrices en la ruta */}
                    <circle cx={(userPt.x + midPt.x) / 2} cy={(userPt.y + midPt.y) / 2} r="3" fill="#ffffff" />
                    <circle cx={(midPt.x + destPt.x) / 2} cy={(midPt.y + destPt.y) / 2} r="3" fill="#ffffff" />
                  </g>

                  {/* 9. VEHÍCULO / PUNTO DE NAVEGACIÓN EN TIEMPO REAL */}
                  {simulandoViaje && (
                    <g transform={`translate(${vehiculoPos.x}, ${vehiculoPos.y})`} className="fz-animated-vehicle">
                      <circle cx="0" cy="0" r="14" fill="rgba(37, 99, 235, 0.25)" />
                      <circle cx="0" cy="0" r="9" fill="#2563eb" stroke="#ffffff" strokeWidth="2.5" />
                      <text x="0" y="4" fontSize="10" textAnchor="middle" fill="#ffffff">⚽</text>
                    </g>
                  )}

                  {/* 10. MARCADORES DE LAS 5 CANCHAS */}
                  {canchasSedes.map((sede) => {
                    const pt = proyectarCoordenada(sede.lat, sede.lng);
                    const isSelected = sede.id === sedeSeleccionada?.id;

                    return (
                      <g
                        key={sede.id}
                        transform={`translate(${pt.x}, ${pt.y})`}
                        className={`map-court-pin-group ${isSelected ? "selected" : ""}`}
                        onClick={() => setSedeSeleccionada(sede)}
                        style={{ cursor: "pointer" }}
                      >
                        {/* Anillo de pulso si está seleccionada */}
                        {isSelected && (
                          <circle cx="0" cy="-22" r="28" fill="rgba(16, 185, 129, 0.2)" className="pin-pulse-ring" />
                        )}

                        {/* Pin de Google Maps */}
                        <path
                          d="M 0 0 C -12 -14 -16 -24 -16 -34 C -16 -44 -8 -50 0 -50 C 8 -50 16 -44 16 -34 C 16 -24 12 -14 0 0 Z"
                          fill={isSelected ? "#10b981" : "#059669"}
                          stroke="#ffffff"
                          strokeWidth="2.5"
                          filter="url(#pinShadow)"
                        />
                        {/* Círculo central con icono */}
                        <circle cx="0" cy="-34" r="8" fill="#ffffff" />
                        <text x="0" y="-30.5" fontSize="10" textAnchor="middle">⚽</text>

                        {/* Etiqueta flotante con nombre y tipo */}
                        <rect
                          x="-55"
                          y="-70"
                          width="110"
                          height="18"
                          rx="4"
                          fill={isSelected ? "#064e3b" : "#1e293b"}
                          opacity="0.92"
                        />
                        <text x="0" y="-57" fontSize="8" fontWeight="800" fill="#ffffff" textAnchor="middle">
                          {sede.tipo} · {sede.nombre.split("(")[0]}
                        </text>
                      </g>
                    );
                  })}

                  {/* 11. MARCADOR DE UBICACIÓN ACTUAL DEL USUARIO */}
                  <g transform={`translate(${userPt.x}, ${userPt.y})`} className="map-user-beacon">
                    <circle cx="0" cy="0" r="20" fill="rgba(37, 99, 235, 0.25)" className="user-radar-pulse" />
                    <circle cx="0" cy="0" r="8" fill="#2563eb" stroke="#ffffff" strokeWidth="3" />
                    <rect x="-45" y="12" width="90" height="17" rx="4" fill="#1e3a8a" opacity="0.9" />
                    <text x="0" y="24" fontSize="8" fontWeight="800" fill="#ffffff" textAnchor="middle">
                      📍 TU UBICACIÓN
                    </text>
                  </g>
                </svg>

                {/* Controles de Zoom del Mapa Artificial */}
                <div className="fz-artificial-map-controls">
                  <button
                    type="button"
                    onClick={() => setZoomArtificial((z) => Math.min(1.4, z + 0.1))}
                    title="Acercar mapa"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomArtificial((z) => Math.max(0.85, z - 0.1))}
                    title="Alejar mapa"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoomArtificial(1)}
                    title="Restablecer vista centrada"
                  >
                    🎯
                  </button>
                </div>

                {/* Leyenda y Modo de Tráfico */}
                <div className="fz-artificial-map-legend">
                  <span className="legend-dot green"></span>
                  <span>Tráfico Bogotá: Fluido</span>
                  <span className="legend-divider">·</span>
                  <span>5 Canchas Disponibles</span>
                </div>
              </div>
            ) : (
              /* Vista Satelital Leaflet */
              <div className="fz-leaflet-wrapper">
                <div ref={mapContainerRef} className="fz-leaflet-map-element"></div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

export default UbicacionMapa;
