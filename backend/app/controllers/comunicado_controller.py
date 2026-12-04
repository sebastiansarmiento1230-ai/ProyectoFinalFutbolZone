from sqlalchemy.orm import Session, joinedload
from pydantic import BaseModel, field_validator
from typing import Optional

from app.models.comunicado_model import ComunicadoModel
from app.controllers.notificacion_controller import crear_notificacion_clientes
from app.utils.response import api_response
from app.utils.realtime import realtime_manager


class ComunicadoCreateSchema(BaseModel):
    titulo: str
    contenido: str
    activo: bool = True

    @field_validator("titulo", "contenido")
    @classmethod
    def no_vacio(cls, v: str) -> str:
        limpio = v.strip()
        if not limpio:
            raise ValueError("El campo no puede estar vacío")
        return limpio


class ComunicadoEstadoSchema(BaseModel):
    activo: bool


def _comunicado_dict(c: ComunicadoModel) -> dict:
    admin_nombre = "Administrador"
    if c.admin:
        admin_nombre = c.admin.nombre_completo or f"{c.admin.nombre} {c.admin.apellido}".strip()
    return {
        "id": c.id,
        "titulo": c.titulo,
        "contenido": c.contenido,
        "mensaje": c.contenido,  # compatibilidad con AnuncioBanner
        "activo": bool(c.activo),
        "admin_id": c.admin_id,
        "admin_nombre": admin_nombre,
        "creado_en": str(c.creado_en) if c.creado_en else None,
        "actualizado_en": str(c.actualizado_en) if c.actualizado_en else None,
    }


def get_comunicados_publicos(db: Session):
    comunicados = (
        db.query(ComunicadoModel)
        .options(joinedload(ComunicadoModel.admin))
        .filter(ComunicadoModel.activo == True)
        .order_by(ComunicadoModel.creado_en.desc(), ComunicadoModel.id.desc())
        .all()
    )
    return api_response(True, "Comunicados activos", data=[_comunicado_dict(c) for c in comunicados])


def get_comunicados_admin(db: Session):
    comunicados = (
        db.query(ComunicadoModel)
        .options(joinedload(ComunicadoModel.admin))
        .order_by(ComunicadoModel.creado_en.desc(), ComunicadoModel.id.desc())
        .all()
    )
    return api_response(True, "Historial de comunicados", data=[_comunicado_dict(c) for c in comunicados])


def get_comunicado_por_id(id: int, db: Session):
    c = (
        db.query(ComunicadoModel)
        .options(joinedload(ComunicadoModel.admin))
        .filter(ComunicadoModel.id == id)
        .first()
    )
    if not c:
        return api_response(False, "Comunicado no encontrado", error="Not found")
    return api_response(True, "Comunicado encontrado", data=_comunicado_dict(c))


def crear_comunicado(body: ComunicadoCreateSchema, admin_id: int, db: Session):
    nuevo = ComunicadoModel(
        titulo=body.titulo,
        contenido=body.contenido,
        activo=body.activo,
        admin_id=admin_id,
    )
    db.add(nuevo)
    db.commit()
    db.refresh(nuevo)

    # Cargar relación admin
    nuevo = (
        db.query(ComunicadoModel)
        .options(joinedload(ComunicadoModel.admin))
        .filter(ComunicadoModel.id == nuevo.id)
        .first()
    )
    data = _comunicado_dict(nuevo)

    notificados = 0
    if body.activo:
        notificados = crear_notificacion_clientes(
            db=db,
            titulo=f"📢 {nuevo.titulo}",
            mensaje="FutbolZone: El administrador acaba de publicar una nueva comunicación. Consulta la información para conocer los detalles.",
            tipo="comunicado",
            accion_vista=f"comunicado:{nuevo.id}",
        )

    realtime_manager.publish("nuevo_comunicado", data, public=True)

    return api_response(
        True,
        f"Comunicado publicado correctamente. Notificaciones enviadas a {notificados} usuarios.",
        data={**data, "usuarios_notificados": notificados},
    )


def cambiar_estado_comunicado(id: int, activo: bool, db: Session):
    c = (
        db.query(ComunicadoModel)
        .options(joinedload(ComunicadoModel.admin))
        .filter(ComunicadoModel.id == id)
        .first()
    )
    if not c:
        return api_response(False, "Comunicado no encontrado", error="Not found")
    c.activo = activo
    db.commit()
    db.refresh(c)
    data = _comunicado_dict(c)
    realtime_manager.publish("nuevo_comunicado", data, public=True)
    return api_response(
        True,
        f"Comunicado {'activado' if activo else 'desactivado'} correctamente.",
        data=data,
    )
