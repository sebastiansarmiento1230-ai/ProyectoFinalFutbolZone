from sqlalchemy import Column, Integer, String, Float, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.config.database import Base

class PuntosMovimientoModel(Base):
    __tablename__ = "puntos_movimientos"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    usuario_id = Column(Integer, ForeignKey("usuarios.id"), nullable=False)
    puntos = Column(Integer, nullable=False) # Positivo si gana, negativo si gasta
    motivo = Column(String(255), nullable=False) # "Reserva completada #10", etc.
    reserva_id = Column(Integer, ForeignKey("reservas.id"), nullable=True)
    creado_en = Column(DateTime, server_default=func.now())

    usuario = relationship("UsuarioModel", foreign_keys=[usuario_id])
    reserva = relationship("ReservaModel", foreign_keys=[reserva_id])

class FirmaFidelizacionModel(Base):
    __tablename__ = "firmas_fidelizacion"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    usuario_id = Column(Integer, ForeignKey("usuarios.id"), nullable=False)
    reserva_id = Column(Integer, ForeignKey("reservas.id"), nullable=False, unique=True)
    cancha_id = Column(Integer, ForeignKey("canchas.id"), nullable=False)
    creado_en = Column(DateTime, server_default=func.now())

    usuario = relationship("UsuarioModel", foreign_keys=[usuario_id])
    reserva = relationship("ReservaModel", foreign_keys=[reserva_id])
    cancha = relationship("CanchaModel", foreign_keys=[cancha_id])
