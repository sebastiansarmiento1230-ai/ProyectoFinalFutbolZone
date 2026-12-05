from pydantic import BaseModel
from typing import Optional
from datetime import datetime


class PagoSchema(BaseModel):
    reserva_id: Optional[int] = None
    inscripcion_id: Optional[int] = None
    monto: float
    metodo: str
    referencia: Optional[str] = None
    notas: Optional[str] = None


class PagoUpdateSchema(BaseModel):
    estado: Optional[str] = None
    referencia: Optional[str] = None
    notas: Optional[str] = None


class PagoOutSchema(BaseModel):
    id: int
    usuario_id: int
    reserva_id: Optional[int] = None
    inscripcion_id: Optional[int] = None
    monto: float
    metodo: str
    estado: str
    referencia: Optional[str] = None
    notas: Optional[str] = None
    creado_en: Optional[datetime] = None

    model_config = {"from_attributes": True}