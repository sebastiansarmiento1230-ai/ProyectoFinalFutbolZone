from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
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
