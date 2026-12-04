import { API_BASE_URL, getAuthToken } from "./api";

export interface ChatbotFAQ {
  id: string;
  icon: string;
  question: string;
  description: string;
}

export interface ChatbotAction {
  label: string;
  target: string;
}

export interface ChatbotSource {
  source: string;
  section: string;
  score: number;
}

export interface ChatHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface ChatbotAskResponse {
  reply: string;
  suggestions: string[];
  actions: ChatbotAction[];
  sources: ChatbotSource[];
  retrieved_count: number;
  mode: string;
  session_id: string;
}

export const DEFAULT_INITIAL_FAQS: ChatbotFAQ[] = [
  {
    id: "faq_reservar",
    icon: "⚽",
    question: "¿Cómo puedo reservar una cancha?",
    description: "Paso a paso para elegir cancha, horario disponible, adicionales y pago.",
  },
  {
    id: "faq_mis_reservas",
    icon: "📅",
    question: "¿Cómo puedo consultar mis reservas?",
    description: "Revisa estados, historial, comprobantes QR y cancelaciones.",
  },
  {
    id: "faq_tipos_canchas",
    icon: "🏟️",
    question: "¿Qué tipos de canchas ofrece FutbolZone?",
    description: "Conoce nuestras canchas de Fútbol 5, Fútbol 7 y Fútbol 11.",
  },
];

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number = 15000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchInitialFaqs(): Promise<ChatbotFAQ[]> {
  try {
    const resp = await fetchWithTimeout(
      `${API_BASE_URL}/chatbot/faqs`,
      { method: "GET" },
      5000
    );
    const contentType = resp.headers.get("content-type") || "";
    if (!resp.ok || !contentType.includes("application/json")) {
      return DEFAULT_INITIAL_FAQS;
    }
    const json = await resp.json();
    if (json?.success && Array.isArray(json.data) && json.data.length > 0) {
      return json.data;
    }
    return DEFAULT_INITIAL_FAQS;
  } catch {
    return DEFAULT_INITIAL_FAQS;
  }
}

export async function askFutbolZoneAssistant(payload: {
  message: string;
  session_id?: string | null;
  history?: ChatHistoryTurn[];
}): Promise<ChatbotAskResponse> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const resp = await fetchWithTimeout(
    `${API_BASE_URL}/chatbot/ask`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        message: payload.message,
        session_id: payload.session_id || undefined,
        history: payload.history || [],
      }),
    },
    18000
  );

  const contentType = resp.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("El servidor del asistente RAG no respondió en formato JSON.");
  }

  const json = await resp.json();
  if (!resp.ok || json?.success === false || !json?.data) {
    throw new Error(json?.message || json?.detail || "No se pudo obtener respuesta del asistente.");
  }

  return json.data as ChatbotAskResponse;
}
