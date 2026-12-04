import asyncio
from typing import Optional
from fastapi import APIRouter, Query
from fastapi.responses import StreamingResponse

from app.utils.auth import decodificar_token
from app.utils.realtime import realtime_manager

router = APIRouter(prefix="/api/eventos", tags=["Eventos en Tiempo Real"])


@router.get("/stream")
async def stream_eventos(token: Optional[str] = Query(default=None)):
    """Stream SSE para sincronización en vivo de reservas, notificaciones, usuarios y comunicados."""
    user_id: Optional[int] = None
    rol: Optional[str] = None

    if token:
        try:
            payload = decodificar_token(token)
            user_id = int(payload.get("sub")) if payload.get("sub") else None
            rol = payload.get("rol")
        except Exception:
            # Si el token es inválido/expirado, solo recibe eventos públicos (comunicados)
            user_id = None
            rol = None

    sub = realtime_manager.subscribe(user_id=user_id, rol=rol)

    async def event_generator():
        try:
            yield "event: connected\ndata: {\"ok\": true}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(sub.queue.get(), timeout=20.0)
                    yield f"data: {msg}\n\n"
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            realtime_manager.unsubscribe(sub)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
