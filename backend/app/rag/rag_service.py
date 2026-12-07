"""Servicio principal del sistema RAG de FutbolZone Assistant."""

import os
from typing import Any, Dict, List, Optional
import uuid

from sqlalchemy.orm import Session

from app.rag.generator import generate_rag_reply
from app.rag.live_context import fetch_controlled_live_context
from app.rag.vector_store import FaissVectorStore


INITIAL_FAQS: List[Dict[str, str]] = [
    {
        "id": "faq_reservar",
        "icon": "⚽",
        "question": "¿Cómo puedo reservar una cancha?",
        "description": "Conoce el paso a paso para elegir cancha, horario, adicionales y método de pago.",
    },
    {
        "id": "faq_mis_reservas",
        "icon": "📅",
        "question": "¿Cómo puedo consultar mis reservas?",
        "description": "Revisa el estado de tus turnos, historial, tickets QR y cancelaciones.",
    },
    {
        "id": "faq_tipos_canchas",
        "icon": "🏟️",
        "question": "¿Qué tipos de canchas ofrece FutbolZone?",
        "description": "Explora nuestras canchas de Fútbol 5, Fútbol 7 y Fútbol 11 y sus sedes.",
    },
]


class FutbolZoneRAGService:
    """Coordina recuperación FAISS, contexto en vivo y generación de respuestas."""

    def __init__(self):
        self.vector_store = FaissVectorStore()
        self.sessions: Dict[str, List[Dict[str, str]]] = {}
        self.top_k = int(os.getenv("RAG_TOP_K", "5"))

    def initialize(self) -> Dict[str, Any]:
        """Prepara el índice vectorial al iniciar el servicio."""
        return self.vector_store.ensure_ready(force_rebuild=False)

    def reindex(self) -> Dict[str, Any]:
        """Fuerza la reindexación de los documentos fuente."""
        return self.vector_store.rebuild()

    def get_initial_faqs(self) -> List[Dict[str, str]]:
        return INITIAL_FAQS

    def get_health(self) -> Dict[str, Any]:
        info = self.vector_store.ensure_ready(force_rebuild=False)
        return {
            "status": "ready",
            "vector_backend": info.get("backend", self.vector_store.get_backend_label()),
            "chunks_indexed": info.get("chunks_count", 0),
            "embedding_provider": info.get("provider", "local"),
            "fingerprint": info.get("fingerprint", ""),
        }

    def ask(
        self,
        message: str,
        db: Session,
        session_id: Optional[str] = None,
        history: Optional[List[Dict[str, str]]] = None,
        current_user: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Procesa una pregunta del usuario mediante el pipeline completo de RAG."""
        clean_msg = (message or "").strip()
        if not clean_msg:
            return {
                "reply": "Por favor escribe tu pregunta sobre FutbolZone para poder ayudarte. ⚽",
                "suggestions": [f["question"] for f in INITIAL_FAQS],
                "actions": [],
                "sources": [],
                "retrieved_count": 0,
                "mode": "empty_input",
                "session_id": session_id or str(uuid.uuid4()),
            }

        sid = session_id or str(uuid.uuid4())
        session_history = self.sessions.get(sid)
        if session_history is None:
            session_history = list(history or [])[-8:]

        # 1. Recuperación semántica en FAISS (+ contexto conversacional breve si es seguimiento corto)
        search_query = clean_msg
        if len(clean_msg.split()) <= 4 and session_history:
            last_user_turns = [h["content"] for h in session_history if h.get("role") == "user"]
            if last_user_turns:
                search_query = f"{last_user_turns[-1]} {clean_msg}"

        retrieved = self.vector_store.search(search_query, top_k=self.top_k)

        # 2. Consulta controlada de datos dinámicos autorizados en BD
        live_ctx = fetch_controlled_live_context(clean_msg, db=db, current_user=current_user)

        # 3. Generación fundamentada con guardrails
        reply, actions, suggestions, mode = generate_rag_reply(
            query=clean_msg,
            retrieved=retrieved,
            live_ctx=live_ctx,
            history=session_history,
        )

        # Actualizar memoria de sesión en servidor (máximo últimos 10 mensajes)
        updated_history = (session_history + [
            {"role": "user", "content": clean_msg},
            {"role": "assistant", "content": reply},
        ])[-10:]
        self.sessions[sid] = updated_history
        if len(self.sessions) > 200:
            oldest_key = next(iter(self.sessions))
            self.sessions.pop(oldest_key, None)

        unique_sources = []
        seen_src = set()
        for r in retrieved:
            label = f"{r.chunk.source} › {r.chunk.section_title}"
            if label not in seen_src and r.score >= 0.15:
                seen_src.add(label)
                unique_sources.append(
                    {
                        "source": r.chunk.source,
                        "section": r.chunk.section_title,
                        "score": r.score,
                    }
                )

        return {
            "reply": reply,
            "suggestions": suggestions,
            "actions": actions,
            "sources": unique_sources[:3],
            "retrieved_count": len(retrieved),
            "mode": mode,
            "session_id": sid,
        }


rag_service = FutbolZoneRAGService()
