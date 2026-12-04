from sqlalchemy import Column, Integer, String, DateTime, Boolean
from sqlalchemy.sql import func
from app.config.database import Base

class VerificacionRegistroModel(Base):
    __tablename__ = "verificaciones_registro"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    email = Column(String(150), index=True, nullable=False)
    codigo = Column(String(10), nullable=False)
    datos_temporales = Column(String(1000), nullable=False) # JSON con nombre, apellido, password_hash, telefono
    intentos = Column(Integer, default=0)
    verificado = Column(Boolean, default=False)
    creado_en = Column(DateTime, server_default=func.now())
