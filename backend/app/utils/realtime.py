import asyncio
import json
from typing import Optional, Dict, Set, Any
from dataclasses import dataclass, field


@dataclass(eq=False)
class _Subscriber:
    queue: asyncio.Queue
    user_id: Optional[int] = None
    rol: Optional[str] = None


class RealtimeEventManager:
    """Gestor ligero de eventos en tiempo real vía Server-Sent Events (SSE)."""

    def __init__(self) -> None:
        self._subscribers: Set[_Subscriber] = set()
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def subscribe(self, user_id: Optional[int] = None, rol: Optional[str] = None) -> _Subscriber:
        try:
            self._loop = asyncio.get_running_loop()
        except RuntimeError:
            pass
        sub = _Subscriber(queue=asyncio.Queue(maxsize=100), user_id=user_id, rol=rol)
        self._subscribers.add(sub)
        return sub

    def unsubscribe(self, sub: _Subscriber) -> None:
        self._subscribers.discard(sub)

    def _enqueue(self, sub: _Subscriber, payload: str) -> None:
        try:
            if sub.queue.full():
                try:
                    sub.queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            sub.queue.put_nowait(payload)
        except Exception:
            pass

    def publish(
        self,
        event_type: str,
        data: Optional[Dict[str, Any]] = None,
        target_user_id: Optional[int] = None,
        target_role: Optional[str] = None,
        public: bool = False,
    ) -> None:
        """
        Publica un evento a los suscriptores correspondientes.
        Seguro para llamar desde funciones síncronas (threadpool de FastAPI) o asíncronas.
        """
        if not self._subscribers:
            return

        payload = json.dumps({"type": event_type, "data": data or {}}, default=str)

        def _dispatch() -> None:
            for sub in list(self._subscribers):
                if public:
                    self._enqueue(sub, payload)
                elif target_role and sub.rol == target_role:
                    self._enqueue(sub, payload)
                elif target_user_id is not None and sub.user_id == target_user_id:
                    self._enqueue(sub, payload)

        if self._loop and self._loop.is_running():
            try:
                running = asyncio.get_running_loop()
                if running is self._loop:
                    _dispatch()
                else:
                    self._loop.call_soon_threadsafe(_dispatch)
                return
            except RuntimeError:
                self._loop.call_soon_threadsafe(_dispatch)
                return

        _dispatch()


realtime_manager = RealtimeEventManager()
