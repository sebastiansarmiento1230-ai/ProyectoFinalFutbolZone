from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.config.database import get_db
from app.utils.auth import get_admin_actual
from app.controllers.comunicado_controller import (
    ComunicadoCreateSchema,
    ComunicadoEstadoSchema,
    get_comunicados_publicos,
    get_comunicados_admin,
    get_comunicado_por_id,
    crear_comunicado,
    cambiar_estado_comunicado,
)

router = APIRouter(prefix="/api/comunicados", tags=["Comunicados en Vivo"])


@router.get("/")
def listar_publicos(db: Session = Depends(get_db)):
    return get_comunicados_publicos(db)


@router.get("/admin")
def listar_admin(db: Session = Depends(get_db), admin_actual: dict = Depends(get_admin_actual)):
    return get_comunicados_admin(db)


@router.get("/{id}")
def obtener_uno(id: int, db: Session = Depends(get_db)):
    return get_comunicado_por_id(id, db)


@router.post("/")
def publicar(
    body: ComunicadoCreateSchema,
    db: Session = Depends(get_db),
    admin_actual: dict = Depends(get_admin_actual),
):
    admin_id = int(admin_actual.get("sub", 0))
    return crear_comunicado(body, admin_id, db)


@router.patch("/{id}/estado")
def actualizar_estado(
    id: int,
    body: ComunicadoEstadoSchema,
    db: Session = Depends(get_db),
    admin_actual: dict = Depends(get_admin_actual),
):
    return cambiar_estado_comunicado(id, body.activo, db)
