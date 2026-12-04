import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import "./FutbolZoneAssistant.css";
import Icons from "./Icons";
import {
  askFutbolZoneAssistant,
  DEFAULT_INITIAL_FAQS,
  fetchInitialFaqs,
  type ChatbotAction,
  type ChatbotFAQ,
  type ChatbotSource,
} from "../services/chatbotApi";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  actions?: ChatbotAction[];
  suggestions?: string[];
  sources?: ChatbotSource[];
  isError?: boolean;
}

interface FutbolZoneAssistantProps {
  usuario?: any | null;
  tema?: "claro" | "oscuro";
  onNavigateAction?: (target: string) => void;
}

const WELCOME_MESSAGE = `¡Hola! Bienvenido a FutbolZone ⚽

Soy tu asistente virtual y estoy aquí para ayudarte con tus reservas, nuestras canchas y todo lo que necesitas saber para disfrutar de FutbolZone.

¿En qué puedo ayudarte hoy?`;

function formatTimeNow(): string {
  const d = new Date();
  return d.toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" });
}

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderFormattedText(content: string): ReactNode {
  const lines = content.split("\n");
  return (
    <div className="fz-chat-formatted-text">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="fz-chat-spacer" />;
        }
        if (trimmed.startsWith("• ") || trimmed.startsWith("- ")) {
          return (
            <div key={idx} className="fz-chat-bullet-row">
              <span className="fz-chat-bullet-dot">•</span>
              <span>{renderInlineBold(trimmed.slice(2))}</span>
            </div>
          );
        }
        return (
          <p key={idx} className="fz-chat-paragraph">
            {renderInlineBold(line)}
          </p>
        );
      })}
    </div>
  );
}

function FutbolZoneAssistant({
  usuario,
  tema = "claro",
  onNavigateAction,
}: FutbolZoneAssistantProps) {
  const [abierto, setAbierto] = useState<boolean>(false);
  const [minimizado, setMinimizado] = useState<boolean>(false);
  const [mensajes, setMensajes] = useState<ChatMessage[]>([]);
  const [inputTexto, setInputTexto] = useState<string>("");
  const [cargando, setCargando] = useState<boolean>(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [faqsIniciales, setFaqsIniciales] = useState<ChatbotFAQ[]>(DEFAULT_INITIAL_FAQS);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    fetchInitialFaqs().then((items) => {
      if (items.length > 0) setFaqsIniciales(items);
    });
  }, []);

  useEffect(() => {
    if (abierto && !minimizado) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [mensajes, cargando, abierto, minimizado]);

  useEffect(() => {
    if (abierto && !minimizado) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 180);
      return () => window.clearTimeout(timer);
    }
  }, [abierto, minimizado]);

  const abrirChat = () => {
    setAbierto(true);
    setMinimizado(false);
  };

  const nuevaConversacion = () => {
    if (cargando) return;
    setMensajes([]);
    setSessionId(null);
    setInputTexto("");
    inputRef.current?.focus();
  };

  const enviarPregunta = async (textoPregunta: string) => {
    const cleanText = textoPregunta.trim();
    if (!cleanText || cargando) return;

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      role: "user",
      content: cleanText,
      timestamp: formatTimeNow(),
    };

    const historialPrevio = mensajes
      .filter((m) => !m.isError)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMensajes((prev) => [...prev, userMsg]);
    setInputTexto("");
    setCargando(true);

    try {
      const res = await askFutbolZoneAssistant({
        message: cleanText,
        session_id: sessionId,
        history: historialPrevio,
      });

      if (res.session_id) {
        setSessionId(res.session_id);
      }

      const botMsg: ChatMessage = {
        id: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: "assistant",
        content: res.reply,
        timestamp: formatTimeNow(),
        actions: res.actions || [],
        suggestions: res.suggestions || [],
        sources: res.sources || [],
      };
      setMensajes((prev) => [...prev, botMsg]);
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: `err_${Date.now()}`,
        role: "assistant",
        content:
          err?.name === "AbortError"
            ? "El asistente tardó demasiado en responder. Verifica que el servidor backend de FutbolZone esté activo e intenta de nuevo."
            : "No pude conectarme con el servicio inteligente de FutbolZone en este momento. Verifica que el backend esté encendido en el puerto 5000 e intenta nuevamente.",
        timestamp: formatTimeNow(),
        isError: true,
        suggestions: ["¿Cómo puedo reservar una cancha?", "¿Qué tipos de canchas ofrece FutbolZone?"],
      };
      setMensajes((prev) => [...prev, errorMsg]);
    } finally {
      setCargando(false);
    }
  };

  const manejarKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      enviarPregunta(inputTexto);
    }
  };

  const ejecutarAccion = (target: string) => {
    if (onNavigateAction) {
      onNavigateAction(target);
      if (window.innerWidth <= 600) {
        setMinimizado(true);
      }
    }
  };

  const esConversacionNueva = mensajes.length === 0;
  const ultimoMensajeId = mensajes.length > 0 ? mensajes[mensajes.length - 1].id : null;

  return (
    <div className={`fz-assistant-root ${tema === "oscuro" ? "fz-assistant-dark" : ""}`}>
      {/* Botón flotante deportivo en la esquina inferior derecha */}
      {!abierto && (
        <button
          type="button"
          className="fz-assistant-fab"
          onClick={abrirChat}
          aria-label="Abrir FutbolZone Assistant"
          title="Hablar con FutbolZone Assistant"
        >
          <span className="fz-fab-pulse-ring" aria-hidden="true" />
          <span className="fz-fab-ball-badge">
            <Icons.Ball size={22} color="#ffffff" />
          </span>
          <span className="fz-fab-label">
            <strong>FutbolZone Assistant</strong>
            <small>Asistente en línea</small>
          </span>
        </button>
      )}

      {/* Pill compacta cuando el chat está minimizado */}
      {abierto && minimizado && (
        <div className="fz-assistant-minimized-pill" role="region" aria-label="FutbolZone Assistant minimizado">
          <button
            type="button"
            className="fz-min-pill-restore"
            onClick={() => setMinimizado(false)}
            title="Expandir conversación"
          >
            <span className="fz-status-dot" />
            <Icons.Ball size={17} color="#10b981" />
            <span>FutbolZone Assistant</span>
          </button>
          <button
            type="button"
            className="fz-min-pill-close"
            onClick={() => {
              setAbierto(false);
              setMinimizado(false);
            }}
            aria-label="Cerrar asistente"
            title="Cerrar"
          >
            ✕
          </button>
        </div>
      )}

      {/* Ventana principal del chatbot */}
      {abierto && !minimizado && (
        <section
          className="fz-assistant-window"
          role="dialog"
          aria-label="FutbolZone Assistant"
        >
          {/* 1. Cabecera personalizada */}
          <header className="fz-assistant-header">
            <div className="fz-header-identity">
              <div className="fz-assistant-avatar" aria-hidden="true">
                <Icons.Ball size={22} color="#ffffff" />
                <span className="fz-avatar-online-dot" />
              </div>
              <div className="fz-header-titles">
                <div className="fz-header-name-row">
                  <h3>FutbolZone Assistant</h3>
                  <span className="fz-online-badge">
                    <span className="fz-status-dot" /> En línea
                  </span>
                </div>
                <p className="fz-header-subtitle">
                  Tu asistente deportivo{usuario?.nombre ? ` · Hola, ${usuario.nombre}` : ""}
                </p>
              </div>
            </div>

            <div className="fz-header-controls">
              <button
                type="button"
                className="fz-header-btn"
                onClick={nuevaConversacion}
                disabled={cargando}
                title="Nueva conversación"
                aria-label="Iniciar una nueva conversación"
              >
                ↺
              </button>
              <button
                type="button"
                className="fz-header-btn"
                onClick={() => setMinimizado(true)}
                title="Minimizar"
                aria-label="Minimizar asistente"
              >
                —
              </button>
              <button
                type="button"
                className="fz-header-btn close"
                onClick={() => setAbierto(false)}
                title="Cerrar"
                aria-label="Cerrar asistente"
              >
                ✕
              </button>
            </div>
          </header>

          {/* 2 & 3 & 4. Área de bienvenida, preguntas frecuentes iniciales y conversación */}
          <div className="fz-assistant-body">
            {/* Mensaje de bienvenida siempre al inicio de la sesión */}
            <div className="fz-welcome-card">
              <div className="fz-welcome-badge">⚽ ASISTENTE OFICIAL RAG</div>
              <div className="fz-welcome-text">{renderFormattedText(WELCOME_MESSAGE)}</div>
            </div>

            {/* 3 Tarjetas de Preguntas Frecuentes (solo antes de iniciar la interacción) */}
            {esConversacionNueva && (
              <div className="fz-initial-faqs-section" aria-label="Preguntas frecuentes">
                <div className="fz-faqs-section-title">Preguntas frecuentes para comenzar</div>
                <div className="fz-initial-faqs-list">
                  {faqsIniciales.slice(0, 3).map((faq) => (
                    <button
                      key={faq.id}
                      type="button"
                      className="fz-faq-card"
                      onClick={() => enviarPregunta(faq.question)}
                      disabled={cargando}
                    >
                      <span className="fz-faq-icon" aria-hidden="true">{faq.icon}</span>
                      <span className="fz-faq-content">
                        <strong className="fz-faq-question">{faq.question}</strong>
                        <span className="fz-faq-desc">{faq.description}</span>
                      </span>
                      <span className="fz-faq-arrow" aria-hidden="true">→</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Historial de mensajes */}
            {mensajes.map((msg) => {
              const mostrarSugerencias =
                msg.role === "assistant" &&
                msg.id === ultimoMensajeId &&
                !cargando &&
                msg.suggestions &&
                msg.suggestions.length > 0;

              return (
                <div key={msg.id} className={`fz-msg-row ${msg.role}`}>
                  <div className={`fz-msg-bubble ${msg.role} ${msg.isError ? "is-error" : ""}`}>
                    {msg.role === "assistant" ? renderFormattedText(msg.content) : <p>{msg.content}</p>}

                    {/* Botones de navegación / acción real */}
                    {msg.role === "assistant" && msg.actions && msg.actions.length > 0 && (
                      <div className="fz-msg-actions">
                        {msg.actions.map((act, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="fz-action-nav-btn"
                            onClick={() => ejecutarAccion(act.target)}
                          >
                            <span>{act.label}</span>
                            <span aria-hidden="true">↗</span>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="fz-msg-meta">
                      <span>{msg.timestamp}</span>
                      {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                        <span className="fz-rag-source-pill" title={`Fuente RAG: ${msg.sources[0].source}`}>
                          📚 {msg.sources[0].section}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Hasta 3 sugerencias interactivas después de la última respuesta */}
                  {mostrarSugerencias && (
                    <div className="fz-followup-suggestions">
                      <span className="fz-suggestions-label">También puedes preguntar:</span>
                      <div className="fz-suggestions-wrap">
                        {msg.suggestions!.slice(0, 3).map((sug, sIdx) => (
                          <button
                            key={sIdx}
                            type="button"
                            className="fz-suggestion-chip"
                            onClick={() => enviarPregunta(sug)}
                          >
                            {sug}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* 5. Indicador de escritura / procesamiento */}
            {cargando && (
              <div className="fz-msg-row assistant">
                <div className="fz-typing-bubble" aria-live="polite">
                  <span className="fz-typing-dots" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </span>
                  <span className="fz-typing-label">Consultando información de FutbolZone...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* 6 & 7 & 8. Footer: Campo de texto, enviar y nueva conversación */}
          <footer className="fz-assistant-footer">
            <div className="fz-input-bar">
              <input
                ref={inputRef}
                type="text"
                className="fz-chat-input"
                placeholder="Pregúntame algo sobre FutbolZone..."
                value={inputTexto}
                onChange={(e) => setInputTexto(e.target.value)}
                onKeyDown={manejarKeyDown}
                disabled={cargando}
                maxLength={800}
              />
              <button
                type="button"
                className="fz-send-btn"
                onClick={() => enviarPregunta(inputTexto)}
                disabled={cargando || !inputTexto.trim()}
                title="Enviar mensaje"
                aria-label="Enviar mensaje"
              >
                ➤
              </button>
            </div>
            <div className="fz-footer-toolbar">
              <button
                type="button"
                className="fz-new-chat-link"
                onClick={nuevaConversacion}
                disabled={cargando || esConversacionNueva}
              >
                ↺ Nueva conversación
              </button>
              <span className="fz-powered-tag">IA RAG · FutbolZone</span>
            </div>
          </footer>
        </section>
      )}
    </div>
  );
}

export default FutbolZoneAssistant;
