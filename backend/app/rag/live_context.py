"""Servicios controlados de consulta en tiempo real a la base de datos de FutbolZone."""

from datetime import date, timedelta
import re
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.controllers.cancha_controller import get_disponibilidad
from app.models.cancha_model import CanchaModel
from app.models.notificacion_model import NotificacionModel
from app.models.resena_model import ResenaModel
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


def _serialize_cancha(c: CanchaModel, db: Session) -> Dict[str, Any]:
    """Serializa una cancha real de BD junto con sus métricas reales de reseñas."""
    total_resenas = 0
    rating_promedio: Optional[float] = None
    try:
        resenas = db.query(ResenaModel).filter(ResenaModel.cancha_id == c.id).all()
        if resenas:
            total_resenas = len(resenas)
            rating_promedio = round(sum(float(r.rating) for r in resenas) / total_resenas, 1)
    except Exception:
        pass

    return {
        "id": c.id,
        "nombre": c.nombre,
        "tipo": c.tipo.value if hasattr(c.tipo, "value") else str(c.tipo),
        "descripcion": c.descripcion or "",
        "capacidad_jugadores": int(c.capacidad_jugadores or 10),
        "precio_hora": float(c.precio_hora),
        "tiene_iluminacion": bool(c.tiene_iluminacion),
        "tiene_techo": bool(c.tiene_techo),
        "direccion": getattr(c, "direccion", "") or "Sede FutbolZone",
        "activa": bool(c.activa),
        "total_resenas": total_resenas,
        "rating_promedio": rating_promedio,
    }


def _match_mentioned_courts(q_norm: str, canchas: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Detecta dinámicamente qué canchas específicas de BD mencionó el usuario."""
    generic_words = {"cancha", "canchas", "sintetica", "sinteticas", "futbol", "sede", "de", "la", "el"}
    matched: List[Dict[str, Any]] = []

    for c in canchas:
        c_nom_norm = strip_accents(c["nombre"].lower()).strip()
        if c_nom_norm and c_nom_norm in q_norm:
            matched.append(c)
            continue

        # Coincidencia por palabra distintiva del nombre real en BD (ej. 'sur', 'norte', 'central', 'este', 'oeste', etc.)
        distinctive_tokens = [
            tok for tok in re.findall(r"[a-z0-9]+", c_nom_norm)
            if tok not in generic_words and len(tok) >= 3
        ]
        if any(re.search(rf"\b{re.escape(tok)}\b", q_norm) for tok in distinctive_tokens):
            matched.append(c)

    return matched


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
        "canchas_mencionadas": [],
        "disponibilidad_fecha": None,
        "disponibilidad": [],
        "mis_reservas": [],
        "mis_notificaciones": [],
        "asked_personal_reservas": False,
        "asked_availability": False,
        "asked_courts": False,
    }

    # 1. Consultar canchas reales de BD cuando pregunta por canchas, precios, sedes o menciona alguna por nombre
    court_keywords = (
        "cancha", "kancha", "futbol 5", "futbol 7", "futbol 11", "f5", "f7", "f11",
        "precio", "tarifa", "cuanto vale", "cuanto cuesta", "disponib", "info",
        "informacion", "detalle", "caracteristica", "horario", "turno", "sede",
        "ubicacion", "jugar", "reservar", "apartar", "separar",
        "central", "norte", "sur", "este", "oeste",
    )
    if any(kw in q_norm for kw in court_keywords):
        context["asked_courts"] = True
        try:
            todas_canchas = db.query(CanchaModel).order_by(CanchaModel.id.asc()).all()
            todas_serializadas = [_serialize_cancha(c, db) for c in todas_canchas]
            activas = [c for c in todas_serializadas if c["activa"]]
            context["canchas_activas"] = activas

            mencionadas = _match_mentioned_courts(q_norm, todas_serializadas)
            if mencionadas:
                context["canchas_mencionadas"] = mencionadas
        except Exception as exc:
            print(f"[RAG LiveContext Warning] Error consultando canchas: {exc}")

    # 2. Disponibilidad real por fecha cuando pregunta por horarios o por una cancha específica
    target_date = _extract_target_date(q_norm)
    asks_schedule = any(
        kw in q_norm
        for kw in ("horario", "disponib", "libre", "turno", "hora", "hoy", "manana")
    )
    should_fetch_availability = (
        (asks_schedule and (target_date is not None or "disponib" in q_norm or "horario" in q_norm))
        or bool(context["canchas_mencionadas"])
    )
    if should_fetch_availability:
        context["asked_availability"] = True
        fecha_consulta = target_date or date.today()
        fecha_str = fecha_consulta.isoformat()
        context["disponibilidad_fecha"] = fecha_str

        try:
            canchas_objetivo = context["canchas_mencionadas"] or context["canchas_activas"]
            if not canchas_objetivo:
                canchas_db = db.query(CanchaModel).filter(CanchaModel.activa == True).all()
                canchas_objetivo = [_serialize_cancha(c, db) for c in canchas_db]

            # Filtrar por modalidad si no mencionó nombre exacto pero sí Fútbol 5/7/11
            if not context["canchas_mencionadas"]:
                filtradas = []
                for c in canchas_objetivo:
                    c_tipo = strip_accents(c["tipo"].lower())
                    if (
                        ("futbol 5" in q_norm and "5" in c_tipo)
                        or ("futbol 7" in q_norm and "7" in c_tipo)
                        or ("futbol 11" in q_norm and "11" in c_tipo)
                    ):
                        filtradas.append(c)
                seleccion = filtradas if filtradas else canchas_objetivo
            else:
                seleccion = [c for c in canchas_objetivo if c.get("activa", True)]

            for c in seleccion:
                resp = get_disponibilidad(c["id"], fecha_str, db)
                if resp.get("success") and resp.get("data"):
                    disp_slots = [b["inicio"][:5] for b in resp["data"].get("disponibles", [])]
                    context["disponibilidad"].append(
                        {
                            "cancha_id": c["id"],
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
