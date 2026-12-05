const rawBackendUrl =
  (import.meta as any).env?.BACKEND_URL ||
  (import.meta as any).env?.VITE_BACKEND_URL ||
  (import.meta as any).env?.VITE_API_URL ||
  "";

export const API_BASE_URL = rawBackendUrl
  ? rawBackendUrl.replace(/\/+$/, "") + (rawBackendUrl.endsWith("/api") ? "" : "/api")
  : "/api";

export const getAuthToken = (): string | null => {
  return localStorage.getItem("token");
};

export const setAuthToken = (token: string): void => {
  localStorage.setItem("token", token);
};

export const removeAuthToken = (): void => {
  localStorage.removeItem("token");
  localStorage.removeItem("usuario");
};

export const getStoredUser = (): any | null => {
  const user = localStorage.getItem("usuario");
  if (!user) return null;
  try {
    return JSON.parse(user);
  } catch {
    return null;
  }
};

export const setStoredUser = (user: any): void => {
  localStorage.setItem("usuario", JSON.stringify(user));
};

const sanearToken = (token: string | null): string | null => {
  if (!token || typeof token !== "string") return null;
  const limpio = token.trim();
  if (!/^[A-Za-z0-9._-]{10,2048}$/.test(limpio)) return null;
  return limpio;
};

const construirUrlStreamSegura = (): string | null => {
  if (typeof window === "undefined") return null;
  try {
    const basePermitida = new URL(API_BASE_URL, window.location.origin);
    if (basePermitida.protocol !== "http:" && basePermitida.protocol !== "https:") {
      return null;
    }

    const rutaBase = basePermitida.pathname.replace(/\/+$/, "");
    const streamUrl = new URL(`${rutaBase}/eventos/stream`, basePermitida.origin);

    if (streamUrl.origin !== basePermitida.origin) {
      return null;
    }

    const tokenValido = sanearToken(getAuthToken());
    if (tokenValido) {
      streamUrl.searchParams.set("token", tokenValido);
    }

    return streamUrl.toString();
  } catch {
    return null;
  }
};

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new Error("No se pudo conectar con el servidor backend. Verifica que el backend esté en ejecución.");
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new Error("El servidor backend no está respondiendo en este momento. Intenta nuevamente.");
    }
    throw new Error(`Respuesta inesperada del servidor (HTTP ${response.status}).`);
  }

  const data = await response.json();

  if (!response.ok || data.success === false) {
    const errDetail = data.detail || data.message || data.error;
    if (
      response.status === 401 ||
      (typeof errDetail === "string" && (errDetail.includes("Token") || errDetail.includes("token")))
    ) {
      removeAuthToken();
      throw new Error("Tu sesión ha expirado o el token es inválido. Por favor inicia sesión nuevamente para renovar tu acceso.");
    }
    throw new Error(typeof errDetail === "string" ? errDetail : "Ocurrió un error en el servidor");
  }

  return data;
}

export interface RealtimeEventPayload {
  type: string;
  data?: any;
}

export function subscribeRealtimeEvents(onEvent: (event: RealtimeEventPayload) => void): () => void {
  if (typeof window === "undefined" || typeof EventSource === "undefined") {
    return () => {};
  }

  const safeUrl = construirUrlStreamSegura();
  if (!safeUrl) {
    return () => {};
  }

  let source: EventSource | null = null;
  let closed = false;
  let reconnectTimer: number | null = null;

  const connect = () => {
    if (closed) return;
    try {
      source = new EventSource(safeUrl);
      source.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed && parsed.type) {
            onEvent(parsed);
          }
        } catch {
        }
      };
      source.onerror = () => {
        if (source) {
          source.close();
          source = null;
        }
        if (!closed && reconnectTimer === null) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 5000);
        }
      };
    } catch {
    }
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
    }
    if (source) {
      source.close();
      source = null;
    }
  };
}

export const api = {
  login: (correo: string, password: string) =>
    request<any>("/usuarios/login", {
      method: "POST",
      body: JSON.stringify({ correo, password }),
    }),

  registro: (datos: { nombre: string; apellido: string; correo: string; password: string; telefono?: string }) =>
    request<any>("/usuarios/registro", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  obtenerUsuarios: () => request<any>("/usuarios/"),
  obtenerClientes: (q?: string) =>
    request<any>(q && q.trim() ? `/usuarios/clientes?q=${encodeURIComponent(q.trim())}` : "/usuarios/clientes"),
  actualizarPerfil: (id: number, datos: { nombre?: string; apellido?: string; telefono?: string }) =>
    request<any>(`/usuarios/${Number(id)}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
  cambiarRol: (id: number, rol: string) =>
    request<any>(`/usuarios/${Number(id)}/rol?rol=${encodeURIComponent(rol)}`, { method: "PATCH" }),

  obtenerCanchas: (activas: boolean = false) =>
    request<any>(`/canchas/?activas=${Boolean(activas)}`),

  obtenerDisponibilidad: (canchaId: number, fecha: string) =>
    request<any>(`/canchas/${Number(canchaId)}/disponibilidad?fecha=${encodeURIComponent(fecha)}`),

  crearCancha: (datos: any) =>
    request<any>("/canchas/", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  actualizarCancha: (id: number, datos: any) =>
    request<any>(`/canchas/${Number(id)}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),

  eliminarCancha: (id: number) =>
    request<any>(`/canchas/${Number(id)}`, { method: "DELETE" }),

  crearReserva: (datos: {
    cancha_id: number;
    fecha: string;
    hora_inicio: string;
    hora_fin: string;
    precio_total?: number;
    incluye_kit?: boolean;
    incluye_arbitro?: boolean;
    descuento?: number;
    parqueadero_horas?: number;
    productos?: any[];
    notas?: string;
  }) =>
    request<any>("/reservas/", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  obtenerMisReservas: () => request<any>("/reservas/mis-reservas"),
  obtenerReservas: () => request<any>("/reservas/"),
  obtenerTodasReservas: () => request<any>("/reservas/"),
  obtenerReservaPorId: (id: number) => request<any>(`/reservas/${Number(id)}`),
  actualizarReserva: (id: number, datos: any) =>
    request<any>(`/reservas/${Number(id)}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
  actualizarEstadoReserva: (id: number, estado: string, motivo_rechazo?: string) =>
    request<any>(`/reservas/${Number(id)}`, {
      method: "PUT",
      body: JSON.stringify(motivo_rechazo ? { estado, motivo_rechazo } : { estado }),
    }),
  cancelarReserva: (id: number) => request<any>(`/reservas/${Number(id)}`, { method: "DELETE" }),

  obtenerEmpleados: () => request<any>("/empleados/"),
  crearEmpleado: (datos: any) =>
    request<any>("/empleados/", {
      method: "POST",
      body: JSON.stringify(datos),
    }),
  actualizarEmpleado: (id: number, datos: any) =>
    request<any>(`/empleados/${Number(id)}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
  eliminarEmpleado: (id: number) =>
    request<any>(`/empleados/${Number(id)}`, { method: "DELETE" }),

  actualizarUsuario: (id: number, datos: any) =>
    request<any>(`/usuarios/${Number(id)}`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),

  obtenerResumenReportes: () => request<any>("/reportes/resumen"),
  obtenerReservasPorCancha: () => request<any>("/reportes/reservas-por-cancha"),
  obtenerIngresosMensuales: () => request<any>("/reportes/ingresos-mensuales"),

  obtenerResenas: (cancha_id?: number) =>
    request<any>(cancha_id ? `/resenas?cancha_id=${Number(cancha_id)}` : "/resenas"),
  crearResena: (datos: { cancha_id: number; rating: number; comentario: string }) =>
    request<any>("/resenas", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  solicitarPinRecuperacion: (email: string) =>
    request<any>("/auth/recuperar-password/solicitar-pin", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verificarPinRecuperacion: (email: string, pin: string) =>
    request<any>("/auth/recuperar-password/verificar-pin", {
      method: "POST",
      body: JSON.stringify({ email, pin }),
    }),
  cambiarPasswordConPin: (datos: { email: string; pin: string; nueva_password: string }) =>
    request<any>("/auth/recuperar-password/cambiar-password", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  calificarJugador: (datos: { jugador_id: number; estrellas: number; comentario?: string }) =>
    request<any>("/calificaciones/jugador", {
      method: "POST",
      body: JSON.stringify(datos),
    }),
  obtenerOpinionesJugador: (jugador_id: number) =>
    request<any>(`/calificaciones/jugador/${Number(jugador_id)}`),

  calificarServicio: (datos: {
    reserva_id: number;
    atencion: number;
    servicio: number;
    instalaciones: number;
    experiencia: number;
    comentario?: string;
  }) =>
    request<any>("/calificaciones/servicio", {
      method: "POST",
      body: JSON.stringify(datos),
    }),
  obtenerCalificacionesServicioAdmin: () =>
    request<any>("/calificaciones/servicio/admin"),

  obtenerPerfilDeportivo: (id: number) =>
    request<any>(`/usuarios/${Number(id)}/perfil-deportivo`),
  actualizarPerfilDeportivo: (id: number, datos: any) =>
    request<any>(`/usuarios/${Number(id)}/perfil-deportivo`, {
      method: "PUT",
      body: JSON.stringify(datos),
    }),
  obtenerComunidadJugadores: () =>
    request<any>("/usuarios/comunidad/deportistas"),

  cambiarEstadoReservaDirecto: (id: number, estado: string, motivoRechazo?: string) => {
    const qs = motivoRechazo
      ? `estado=${encodeURIComponent(estado)}&motivo_rechazo=${encodeURIComponent(motivoRechazo)}`
      : `estado=${encodeURIComponent(estado)}`;
    return request<any>(`/reservas/${Number(id)}/estado?${qs}`, {
      method: "PATCH",
    });
  },

  iniciarRegistro: (datos: { nombre: string; apellido: string; correo: string; password: string; telefono?: string }) =>
    request<any>("/fidelizacion/registro/iniciar", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  verificarRegistro: (datos: { correo: string; codigo: string }) =>
    request<any>("/fidelizacion/registro/verificar", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  reenviarCodigoRegistro: (correo: string) =>
    request<any>("/fidelizacion/registro/reenviar", {
      method: "POST",
      body: JSON.stringify({ correo }),
    }),

  obtenerMisCupones: (usuario_id: number) =>
    request<any>(`/fidelizacion/cupones/mis-cupones?usuario_id=${Number(usuario_id)}`),

  validarCupon: (datos: { codigo: string; cancha_id: number; monto_base: number; usuario_id?: number }) =>
    request<any>(`/fidelizacion/cupones/validar${datos.usuario_id ? `?usuario_id=${Number(datos.usuario_id)}` : ""}`, {
      method: "POST",
      body: JSON.stringify({
        codigo: datos.codigo,
        cancha_id: datos.cancha_id,
        monto_base: datos.monto_base,
      }),
    }),

  obtenerFidelizacion: (usuario_id: number) =>
    request<any>(`/fidelizacion/fidelizacion/${Number(usuario_id)}`),

  obtenerNotificaciones: (soloNoLeidas: boolean = false) =>
    request<any>(`/notificaciones/?solo_no_leidas=${Boolean(soloNoLeidas)}`),

  conteoNotificaciones: () =>
    request<any>("/notificaciones/conteo"),

  marcarNotificacionLeida: (id: number) =>
    request<any>(`/notificaciones/${Number(id)}/leer`, { method: "PATCH" }),

  marcarTodasLeidas: () =>
    request<any>("/notificaciones/leer-todas", { method: "PATCH" }),

  obtenerComunicadosPublicos: () =>
    request<any>("/comunicados/"),

  obtenerComunicadosAdmin: () =>
    request<any>("/comunicados/admin"),

  obtenerComunicadoPorId: (id: number) =>
    request<any>(`/comunicados/${Number(id)}`),

  publicarComunicado: (datos: { titulo: string; contenido: string; activo?: boolean }) =>
    request<any>("/comunicados/", {
      method: "POST",
      body: JSON.stringify(datos),
    }),

  cambiarEstadoComunicado: (id: number, activo: boolean) =>
    request<any>(`/comunicados/${Number(id)}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ activo }),
    }),
};