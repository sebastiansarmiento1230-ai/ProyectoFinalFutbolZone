"""Servicios controlados de consulta en tiempo real a la base de datos de FutbolZone."""

from datetime import date, timedelta
import re
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.controllers.cancha_controller import get_disponibilidad
from app.models.cancha_model import CanchaModel
from app.models.notificacion_model import NotificacionModel
from app.models.reserva_model import ReservaModel
from app.rag.embeddings import strip_accents


def _extract_target_date(query_norm: str) -> Optional[date]:
    """Detecta fechas explícitas o relativas ('hoy', 'mañana') en la consulta."""
    match = re.search(r"\b(20\d{2}-\d{2}-\d{2})\b", query_norm)
    if match:
        try:
            return date.fromisoformat(match.group(1))
        except ValueError:
            pass

    if re.search(r"\bmanana\b", query_norm):
        return date.today() + timedelta(days=1)
    if re.search(r"\bhoy\b", query_norm):
        return date.today()
    return None


def fetch_controlled_live_context(
    query: str,
    db: Session,
    current_user: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Consulta únicamente datos autorizados desde SQLAlchemy.
    - Nunca ejecuta SQL arbitrario.
    - Nunca expone datos de otros usuarios ni información administrativa privada.
    """
    q_norm = strip_accents(query.lower())
    context: Dict[str, Any] = {
        "authenticated": bool(current_user and current_user.get("user_id")),
        "canchas_activas": [],
        "disponibilidad_fecha": None,
        "disponibilidad": [],
        "mis_reservas": [],
        "mis_notificaciones": [],
        "asked_personal_reservas": False,
        "asked_availability": False,
        "asked_courts": False,
    }

    # 1. Canchas activas (información pública de FutbolZone)
    if any(
        kw in q_norm
        for kw in (
            "cancha", "futbol 5", "futbol 7", "futbol 11", "f5", "f7", "f11",
            "precio", "tarifa", "cuanto vale", "cuanto cuesta", "disponib",
            "horario", "turno", "sede", "jugar", "reservar", "apartar", "separar",
        )
    ):
        context["asked_courts"] = True
        try:
            canchas = db.query(CanchaModel).filter(CanchaModel.activa == True).all()
            context["canchas_activas"] = [
                {
                    "id": c.id,
                    "nombre": c.nombre,
                    "tipo": c.tipo.value if hasattr(c.tipo, "value") else str(c.tipo),
                    "capacidad_jugadores": c.capacidad_jugadores,
                    "precio_hora": float(c.precio_hora),
                    "tiene_iluminacion": bool(c.tiene_iluminacion),
                    "tiene_techo": bool(c.tiene_techo),
                    "direccion": getattr(c, "direccion", ""),
                }
                for c in canchas
            ]
        except Exception as exc:
            print(f"[RAG LiveContext Warning] Error consultando canchas: {exc}")

    # 2. Disponibilidad real por fecha cuando el usuario pregunta por horarios o un día concreto
    target_date = _extract_target_date(q_norm)
    asks_schedule = any(
        kw in q_norm
        for kw in ("horario", "disponib", "libre", "turno", "hora", "hoy", "manana")
    )
    if asks_schedule and (target_date is not None or "disponib" in q_norm or "horario" in q_norm):
        context["asked_availability"] = True
        fecha_consulta = target_date or date.today()
        fecha_str = fecha_consulta.isoformat()
        context["disponibilidad_fecha"] = fecha_str

        try:
            canchas_objetivo = context["canchas_activas"]
            if not canchas_objetivo:
                canchas_db = db.query(CanchaModel).filter(CanchaModel.activa == True).all()
                canchas_objetivo = [
                    {
                        "id": c.id,
                        "nombre": c.nombre,
                        "tipo": c.tipo.value if hasattr(c.tipo, "value") else str(c.tipo),
                        "precio_hora": float(c.precio_hora),
                    }
                    for c in canchas_db
                ]

            # Filtrar si mencionó una cancha o modalidad específica
            filtradas = []
            for c in canchas_objetivo:
                c_nom = strip_accents(c["nombre"].lower())
                c_tipo = strip_accents(c["tipo"].lower())
                if (
                    ("central" in q_norm and "central" in c_nom)
                    or ("norte" in q_norm and "norte" in c_nom)
                    or ("sur" in q_norm and "sur" in c_nom)
                    or ("este" in q_norm and "este" in c_nom)
                    or ("oeste" in q_norm and "oeste" in c_nom)
                    or ("futbol 5" in q_norm and "5" in c_tipo)
                    or ("futbol 7" in q_norm and "7" in c_tipo)
                    or ("futbol 11" in q_norm and "11" in c_tipo)
                ):
                    filtradas.append(c)

            seleccion = filtradas if filtradas else canchas_objetivo[:3]
            for c in seleccion:
                resp = get_disponibilidad(c["id"], fecha_str, db)
                if resp.get("success") and resp.get("data"):
                    disp_slots = [b["inicio"][:5] for b in resp["data"].get("disponibles", [])]
                    context["disponibilidad"].append(
                        {
                            "cancha": c["nombre"],
                            "tipo": c["tipo"],
                            "fecha": fecha_str,
                            "total_libres": len(disp_slots),
                            "horas_disponibles": disp_slots,
                        }
                    )
        except Exception as exc:
            print(f"[RAG LiveContext Warning] Error consultando disponibilidad: {exc}")

    # 3. Datos personales del usuario autenticado (validado por JWT en el backend)
    asks_personal_reservas = any(
        kw in q_norm
        for kw in (
            "mis reserva", "mi reserva", "estado de mi", "aprobaron mi",
            "tengo reserva", "historial", "mis turno", "consultar reserva",
            "ver mis reserva", "mis partido",
        )
    )
    if asks_personal_reservas:
        context["asked_personal_reservas"] = True
        if current_user and current_user.get("user_id"):
            try:
                uid = int(current_user["user_id"])
                reservas: List[ReservaModel] = (
                    db.query(ReservaModel)
                    .filter(ReservaModel.usuario_id == uid)
                    .order_by(ReservaModel.fecha.desc(), ReservaModel.hora_inicio.desc())
                    .limit(8)
                    .all()
                )
                context["mis_reservas"] = [
                    {
                        "id": r.id,
                        "cancha": r.cancha.nombre if r.cancha else "Cancha",
                        "fecha": str(r.fecha),
                        "hora_inicio": str(r.hora_inicio)[:5],
                        "hora_fin": str(r.hora_fin)[:5],
                        "estado": r.estado.value if hasattr(r.estado, "value") else str(r.estado),
                        "precio_total": float(r.precio_total),
                    }
                    for r in reservas
                ]
            except Exception as exc:
                print(f"[RAG LiveContext Warning] Error consultando reservas del usuario: {exc}")

    asks_personal_notifs = any(
        kw in q_norm for kw in ("mis notificacion", "mis aviso", "tengo notificacion")
    )
    if asks_personal_notifs and current_user and current_user.get("user_id"):
        try:
            uid = int(current_user["user_id"])
            notifs = (
                db.query(NotificacionModel)
                .filter(
                    NotificacionModel.usuario_id == uid,
                    NotificacionModel.es_admin == False,
                )
                .order_by(NotificacionModel.creado_en.desc())
                .limit(5)
                .all()
            )
            context["mis_notificaciones"] = [
                {
                    "titulo": n.titulo,
                    "mensaje": n.mensaje,
                    "leida": bool(n.leida),
                    "fecha": n.creado_en.strftime("%Y-%m-%d %H:%M") if n.creado_en else "Reciente",
                }
                for n in notifs
            ]
        except Exception as exc:
            print(f"[RAG LiveContext Warning] Error consultando notificaciones: {exc}")

    return context
