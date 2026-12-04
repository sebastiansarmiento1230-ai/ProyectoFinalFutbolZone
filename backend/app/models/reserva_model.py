from sqlalchemy import Column, Integer, Float, Date, Time, DateTime, Text, Enum, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import enum

from app.config.database import Base


class EstadoReserva(str, enum.Enum):
    pendiente  = "pendiente"
    confirmada = "confirmada"
    cancelada  = "cancelada"
    completada = "completada"
    rechazada  = "rechazada"


class ReservaModel(Base):
    __tablename__ = "reservas"

    id             = Column(Integer, primary_key=True, index=True, autoincrement=True)
    usuario_id     = Column(Integer, ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False, index=True)
    cancha_id      = Column(Integer, ForeignKey("canchas.id",  ondelete="RESTRICT"), nullable=False, index=True)
    fecha          = Column(Date,  nullable=False)
    hora_inicio    = Column(Time,  nullable=False)
    hora_fin       = Column(Time,  nullable=False)
    precio_total   = Column(Float, nullable=False)
    estado         = Column(Enum(EstadoReserva), default=EstadoReserva.pendiente)
    notas          = Column(Text)
    motivo_rechazo = Column(Text, nullable=True)
    creado_en      = Column(DateTime, server_default=func.now())
    actualizado_en = Column(DateTime, onupdate=func.now())

    # Relaciones
    usuario        = relationship("UsuarioModel",      back_populates="reservas")
    cancha         = relationship("CanchaModel",       back_populates="reservas")
    pago           = relationship("PagoModel",         back_populates="reserva", uselist=False)
    notificaciones = relationship("NotificacionModel", back_populates="reserva")
