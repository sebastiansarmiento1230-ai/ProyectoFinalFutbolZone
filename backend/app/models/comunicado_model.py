from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.config.database import Base


class ComunicadoModel(Base):
    __tablename__ = "comunicados"

    id             = Column(Integer, primary_key=True, index=True, autoincrement=True)
    titulo         = Column(String(200), nullable=False)
    contenido      = Column(Text, nullable=False)
    activo         = Column(Boolean, default=True, nullable=False)
    admin_id       = Column(Integer, ForeignKey("usuarios.id", ondelete="SET NULL"), nullable=True, index=True)
    creado_en      = Column(DateTime, server_default=func.now())
    actualizado_en = Column(DateTime, onupdate=func.now())

    admin = relationship("UsuarioModel")
