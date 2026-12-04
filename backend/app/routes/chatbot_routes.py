"""Rutas REST seguras para el asistente virtual RAG FutbolZone Assistant."""

from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.rag.rag_service import rag_service
from app.utils.auth import decodificar_token, get_admin_actual
from app.utils.response import api_response


router = APIRouter(prefix="/api/chatbot", tags=["Chatbot RAG"])


class ChatHistoryItem(BaseModel):
    role: str
    content: str


class ChatAskRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    session_id: Optional[str] = None
    history: Optional[List[ChatHistoryItem]] = None


def _get_optional_authenticated_user(authorization: Optional[str] = Header(default=None)) -> Optional[Dict[str, str]]:
    """
    Valida opcionalmente el JWT desde el header Authorization en el backend.
    Nunca confía en roles o IDs enviados por el cuerpo de la petición del frontend.
    """
    if not authorization or not authorization.lower().startswith("bearer "):
        return None
    token = authorization.split(" ", 1)[1].strip()
    if not token:
        return None
    try:
        payload = decodificar_token(token)
        sub = payload.get("sub")
        if not sub:
            return None
        return {
            "user_id": str(sub),
            "rol": str(payload.get("rol", "cliente")),
            "nombre": str(payload.get("nombre", "")),
        }
    except Exception:
        # Si el token expiró o es de modo offline, continuar sin privilegios personales
        return None


@router.get("/faqs")
def obtener_preguntas_frecuentes():
    """Retorna las tres preguntas frecuentes iniciales interactivas."""
    return api_response(True, "Preguntas frecuentes iniciales", data=rag_service.get_initial_faqs())


@router.get("/health")
def estado_rag():
    """Verifica el estado del índice vectorial FAISS y configuración RAG."""
    return api_response(True, "Servicio RAG operativo", data=rag_service.get_health())


@router.post("/ask")
def consultar_asistente(
    body: ChatAskRequest,
    db: Session = Depends(get_db),
    current_user: Optional[Dict[str, str]] = Depends(_get_optional_authenticated_user),
):
    """Procesa una consulta del usuario mediante recuperación semántica FAISS y generación RAG."""
    history_dicts = [h.model_dump() for h in (body.history or [])]
    result = rag_service.ask(
        message=body.message,
        db=db,
        session_id=body.session_id,
        history=history_dicts,
        current_user=current_user,
    )
    return api_response(True, "Respuesta generada correctamente", data=result)


@router.post("/reindex")
def reindexar_conocimiento(admin: dict = Depends(get_admin_actual)):
    """Reconstruye el índice vectorial FAISS (solo administradores autenticados)."""
    info = rag_service.reindex()
    return api_response(True, "Base de conocimiento reindexada con éxito", data=info)
