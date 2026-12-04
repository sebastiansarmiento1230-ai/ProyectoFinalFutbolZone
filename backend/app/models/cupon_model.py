from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Date
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.config.database import Base

class CuponModel(Base):
    __tablename__ = "cupones"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    codigo = Column(String(50), unique=True, nullable=False, index=True)
    descuento_porcentaje = Column(Float, nullable=False) # ej: 20.0 para 20%
    usuario_id = Column(Integer, ForeignKey("usuarios.id"), nullable=True) # None si es público general
    usado = Column(Boolean, default=False)
    fecha_expiracion = Column(Date, nullable=True)
    descripcion = Column(String(255), nullable=True)
    creado_en = Column(DateTime, server_default=func.now())

    usuario = relationship("UsuarioModel", foreign_keys=[usuario_id])
