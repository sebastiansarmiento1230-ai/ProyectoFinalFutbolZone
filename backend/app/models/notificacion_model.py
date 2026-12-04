from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
<<<<<<< HEAD
from app.config.database import Base

class NotificacionModel(Base):
    __tablename__ = "notificaciones"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    usuario_id = Column(Integer, ForeignKey("usuarios.id"), nullable=True) # None si es para el admin general
    titulo = Column(String(200), nullable=False)
    mensaje = Column(Text, nullable=False)
    tipo = Column(String(50), default="sistema") # reserva, sistema, cupon, pago
    leida = Column(Boolean, default=False)
    es_admin = Column(Boolean, default=False)
    accion_vista = Column(String(100), default="dashboard")
    creado_en = Column(DateTime, server_default=func.now())

    usuario = relationship("UsuarioModel", foreign_keys=[usuario_id])
=======

from app.config.database import Base


class NotificacionModel(Base):
    __tablename__ = "notificaciones"

    id          = Column(Integer, primary_key=True, index=True, autoincrement=True)
    usuario_id  = Column(Integer, ForeignKey("usuarios.id", ondelete="CASCADE"), nullable=False, index=True)
    titulo      = Column(String(200), nullable=False)
    mensaje     = Column(Text, nullable=False)
    tipo        = Column(String(50), default="reserva")   # reserva | sistema | promo | pago
    leida       = Column(Boolean, default=False)
    reserva_id  = Column(Integer, ForeignKey("reservas.id", ondelete="SET NULL"), nullable=True, index=True)
    creado_en   = Column(DateTime, server_default=func.now())

    # Relaciones
    usuario = relationship("UsuarioModel", back_populates="notificaciones")
    reserva = relationship("ReservaModel", back_populates="notificaciones")
>>>>>>> 1b7e5f3242b30758c5d0fe6e4c1478efbf7072d3
