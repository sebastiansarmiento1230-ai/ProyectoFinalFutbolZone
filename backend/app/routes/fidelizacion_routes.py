from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr
from typing import Optional, List
import random
import json
from datetime import datetime, timedelta, date

from app.config.database import get_db
from app.models.usuario_model import UsuarioModel, RolUsuario
from app.models.notificacion_model import NotificacionModel
from app.models.cupon_model import CuponModel
from app.models.verificacion_model import VerificacionRegistroModel
from app.models.fidelizacion_model import PuntosMovimientoModel, FirmaFidelizacionModel
from app.models.reserva_model import ReservaModel, EstadoReserva
from app.utils.auth import hash_password, get_usuario_actual
from app.utils.response import api_response
from app.utils.email_service import enviar_email

router = APIRouter(prefix="/api/fidelizacion", tags=["Fidelizacion y Servicios"])

class RegistroIniciarSchema(BaseModel):
    nombre: str
    apellido: str
    correo: EmailStr
    telefono: Optional[str] = None
    password: str

class RegistroVerificarSchema(BaseModel):
    correo: EmailStr
    codigo: str

class ReenviarCodigoSchema(BaseModel):
    correo: EmailStr

class AplicarCuponSchema(BaseModel):
    codigo: str
    cancha_id: int
    monto_base: float

# ── 1. REGISTRO CON CÓDIGO DE VERIFICACIÓN ─────────────────
@router.post("/registro/iniciar")
def iniciar_registro(body: RegistroIniciarSchema, db: Session = Depends(get_db)):
    existe = db.query(UsuarioModel).filter(UsuarioModel.email == body.correo).first()
    if existe:
        return api_response(False, "El correo electrónico ya se encuentra registrado.", error="Duplicate email")

    codigo = str(random.randint(100000, 999999))
    datos_temp = {
        "nombre": body.nombre,
        "apellido": body.apellido,
        "correo": body.correo,
        "telefono": body.telefono or "",
        "password_hash": hash_password(body.password)
    }

    # Guardar o actualizar registro de verificación
    verif = db.query(VerificacionRegistroModel).filter(VerificacionRegistroModel.email == body.correo).first()
    if not verif:
        verif = VerificacionRegistroModel(
            email=body.correo,
            codigo=codigo,
            datos_temporales=json.dumps(datos_temp),
            intentos=0,
            verificado=False
        )
        db.add(verif)
    else:
        verif.codigo = codigo
        verif.datos_temporales = json.dumps(datos_temp)
        verif.intentos = 0
        verif.verificado = False
        verif.creado_en = datetime.utcnow()
    
    db.commit()

    # Intentar enviar correo con el código
    asunto = "⚽ Tu Código de Verificación FutbolZone"
    cuerpo = f"""
    <h2>¡Hola {body.nombre}! Bienvenido a FutbolZone</h2>
    <p>Para completar tu registro oficial en nuestra plataforma deportiva, introduce el siguiente código de 6 dígitos:</p>
    <div style="font-size: 24px; font-weight: bold; color: #10b981; letter-spacing: 5px; padding: 12px; background: #f0fdf4; border-radius: 8px; display: inline-block;">
        {codigo}
    </div>
    <p>Este código expira en 10 minutos. Si no solicitaste este registro, puedes ignorar este mensaje.</p>
    """
    try:
        enviar_email(body.correo, asunto, cuerpo)
    except Exception as e:
        print(f"[Email Error] No se pudo enviar código a {body.correo}: {e}")

    return api_response(True, "Código de verificación generado y enviado al correo.", data={"correo": body.correo})

@router.post("/registro/verificar")
def verificar_codigo_registro(body: RegistroVerificarSchema, db: Session = Depends(get_db)):
    verif = db.query(VerificacionRegistroModel).filter(
        VerificacionRegistroModel.email == body.correo,
        VerificacionRegistroModel.verificado == False
    ).first()

    if not verif:
        return api_response(False, "No hay un proceso de verificación pendiente para este correo.", error="Not found")

    if verif.intentos >= 5:
        return api_response(False, "Has superado el límite de intentos. Solicita un nuevo código.", error="Max attempts")

    if verif.codigo != body.codigo.strip():
        verif.intentos += 1
        db.commit()
        return api_response(False, f"Código incorrecto. Intentos restantes: {5 - verif.intentos}", error="Invalid code")

    # Código correcto: Crear usuario
    datos = json.loads(verif.datos_temporales)
    nuevo_usuario = UsuarioModel(
        nombre=datos["nombre"],
        apellido=datos["apellido"],
        email=datos["correo"],
        telefono=datos.get("telefono", ""),
        password_hash=datos["password_hash"],
        rol=RolUsuario.cliente,
        activo=True
    )
    db.add(nuevo_usuario)
    verif.verificado = True
    db.commit()
    db.refresh(nuevo_usuario)

    # 1. Asignar cupón de bienvenida automático: BIENVENIDO20 (20% de descuento)
    cupon_bienvenida = CuponModel(
        codigo=f"FZ{nuevo_usuario.id}BIENVENIDO20",
        descuento_porcentaje=20.0,
        usuario_id=nuevo_usuario.id,
        usado=False,
        fecha_expiracion=date.today() + timedelta(days=60),
        descripcion="Cupón de Bienvenida: 20% de descuento en tu primera reserva"
    )
    db.add(cupon_bienvenida)

    # 2. Generar notificación de bienvenida para el cliente
    notif_cliente = NotificacionModel(
        usuario_id=nuevo_usuario.id,
        titulo="¡Bienvenido a FutbolZone! ⚽",
        mensaje=f"Hola {nuevo_usuario.nombre}, tu cuenta ha sido verificada. Tienes un cupón del 20% de descuento esperándote.",
        tipo="sistema",
        es_admin=False,
        accion_vista="client_dashboard"
    )
    db.add(notif_cliente)

    # 3. Generar notificación para el Administrador
    notif_admin = NotificacionModel(
        usuario_id=None,
        titulo="Nuevo Cliente Registrado 👤",
        mensaje=f"Se ha registrado {nuevo_usuario.nombre} {nuevo_usuario.apellido} ({nuevo_usuario.email}) con teléfono {nuevo_usuario.telefono}.",
        tipo="sistema",
        es_admin=True,
        accion_vista="admin_dashboard"
    )
    db.add(notif_admin)

    db.commit()

    return api_response(True, "¡Cuenta verificada y activada con éxito!", data={
        "id": nuevo_usuario.id,
        "nombre": nuevo_usuario.nombre,
        "email": nuevo_usuario.email,
        "cupon_bienvenida": cupon_bienvenida.codigo
    })

@router.post("/registro/reenviar")
def reenviar_codigo(body: ReenviarCodigoSchema, db: Session = Depends(get_db)):
    verif = db.query(VerificacionRegistroModel).filter(
        VerificacionRegistroModel.email == body.correo,
        VerificacionRegistroModel.verificado == False
    ).first()

    if not verif:
        return api_response(False, "No existe un registro pendiente para este correo.")

    nuevo_codigo = str(random.randint(100000, 999999))
    verif.codigo = nuevo_codigo
    verif.intentos = 0
    verif.creado_en = datetime.utcnow()
    db.commit()

    try:
        enviar_email(
            body.correo,
            "⚽ Reenvío de Código - FutbolZone",
            f"<p>Tu nuevo código de verificación es: <b>{nuevo_codigo}</b></p>"
        )
    except Exception as e:
        print(f"[Email Error] {e}")

    return api_response(True, "Nuevo código enviado a tu correo.")

# ── 2. NOTIFICACIONES PERSISTENTES ─────────────────────────
@router.get("/notificaciones")
def obtener_notificaciones(
    es_admin: bool = False,
    usuario_id: Optional[int] = None,
    db: Session = Depends(get_db)
):
    query = db.query(NotificacionModel)
    if es_admin:
        query = query.filter(NotificacionModel.es_admin == True)
    elif usuario_id:
        query = query.filter(NotificacionModel.usuario_id == usuario_id)
    else:
        return api_response(True, "Notificaciones", data=[])

    notificaciones = query.order_by(NotificacionModel.creado_en.desc()).limit(30).all()
    data = [
        {
            "id": n.id,
            "titulo": n.titulo,
            "mensaje": n.mensaje,
            "tipo": n.tipo,
            "leida": n.leida,
            "accion_vista": n.accion_vista,
            "fecha": n.creado_en.strftime("%Y-%m-%d %H:%M") if n.creado_en else "Hoy"
        }
        for n in notificaciones
    ]
    return api_response(True, "Notificaciones obtenidas", data=data)

@router.patch("/notificaciones/{id}/leer")
def marcar_notificacion_leida(id: int, db: Session = Depends(get_db)):
    n = db.query(NotificacionModel).filter(NotificacionModel.id == id).first()
    if n:
        n.leida = True
        db.commit()
    return api_response(True, "Notificación marcada como leída")

@router.post("/notificaciones/marcar-todas")
def marcar_todas_leidas(es_admin: bool = False, usuario_id: Optional[int] = None, db: Session = Depends(get_db)):
    query = db.query(NotificacionModel)
    if es_admin:
        query = query.filter(NotificacionModel.es_admin == True)
    elif usuario_id:
        query = query.filter(NotificacionModel.usuario_id == usuario_id)
    query.update({NotificacionModel.leida: True}, synchronize_session=False)
    db.commit()
    return api_response(True, "Todas las notificaciones marcadas como leídas")

# ── 3. CUPONES Y DESCUENTOS ────────────────────────────────
@router.get("/cupones/mis-cupones")
def mis_cupones(usuario_id: int, db: Session = Depends(get_db)):
    cupones = db.query(CuponModel).filter(
        (CuponModel.usuario_id == usuario_id) | (CuponModel.usuario_id == None)
    ).all()
    data = [
        {
            "id": c.id,
            "codigo": c.codigo,
            "descuento_porcentaje": c.descuento_porcentaje,
            "usado": c.usado,
            "fecha_expiracion": str(c.fecha_expiracion) if c.fecha_expiracion else None,
            "descripcion": c.descripcion or f"{c.descuento_porcentaje}% de descuento"
        }
        for c in cupones
    ]
    return api_response(True, "Cupones del usuario", data=data)

@router.post("/cupones/validar")
def validar_cupon(body: AplicarCuponSchema, usuario_id: Optional[int] = None, db: Session = Depends(get_db)):
    codigo_clean = body.codigo.strip().upper()
    cupon = db.query(CuponModel).filter(CuponModel.codigo.ilike(codigo_clean)).first()

    # Soporte para cupones genéricos como SENA20
    if not cupon and codigo_clean in ["SENA20", "PROMO10", "FUTBOLZONE15"]:
        pct = 20.0 if codigo_clean == "SENA20" else (10.0 if codigo_clean == "PROMO10" else 15.0)
        descuento = round(body.monto_base * (pct / 100.0), 2)
        total = round(body.monto_base - descuento, 2)
        return api_response(True, f"¡Cupón {codigo_clean} aplicado con éxito!", data={
            "codigo": codigo_clean,
            "porcentaje": pct,
            "descuento": descuento,
            "total_con_descuento": total
        })

    if not cupon:
        return api_response(False, "El código de cupón no existe o no es válido.", error="Invalid coupon")

    if cupon.usado:
        return api_response(False, "Este cupón ya ha sido utilizado.", error="Already used")

    if cupon.fecha_expiracion and cupon.fecha_expiracion < date.today():
        return api_response(False, "El cupón ha expirado.", error="Expired coupon")

    if cupon.usuario_id and usuario_id and cupon.usuario_id != usuario_id:
        return api_response(False, "Este cupón es exclusivo para otro usuario.", error="Unauthorized coupon")

    descuento = round(body.monto_base * (cupon.descuento_porcentaje / 100.0), 2)
    total = round(body.monto_base - descuento, 2)

    return api_response(True, f"¡Cupón de {cupon.descuento_porcentaje}% aplicado!", data={
        "codigo": cupon.codigo,
        "porcentaje": cupon.descuento_porcentaje,
        "descuento": descuento,
        "total_con_descuento": total
    })

# ── 4. TARJETA DE FIDELIZACIÓN (5 FIRMAS EN CANCHA 1 Y 2) ──
@router.get("/fidelizacion/{usuario_id}")
def obtener_estado_fidelizacion(usuario_id: int, db: Session = Depends(get_db)):
    # Cancha Central (id=1) y Cancha Norte (id=2)
    canchas_elegibles = [1, 2]

    # Contar firmas acumuladas válidas
    firmas = db.query(FirmaFidelizacionModel).filter(
        FirmaFidelizacionModel.usuario_id == usuario_id
    ).all()

    # Puntos totales
    movimientos = db.query(PuntosMovimientoModel).filter(
        PuntosMovimientoModel.usuario_id == usuario_id
    ).all()
    puntos_totales = sum(m.puntos for m in movimientos)

    num_firmas = len(firmas) % 5
    tarjetas_completadas = len(firmas) // 5
    beneficio_disponible = tarjetas_completadas > 0

    return api_response(True, "Estado de fidelización", data={
        "firmas_actuales": num_firmas,
        "meta_firmas": 5,
        "tarjetas_completadas": tarjetas_completadas,
        "descuento_disponible_pct": 30 if beneficio_disponible else 0,
        "canchas_elegibles": ["Cancha Central (Fútbol 5)", "Cancha Norte (Fútbol 7)"],
        "puntos_totales": max(puntos_totales, 0),
        "historial_puntos": [
            {"motivo": m.motivo, "puntos": m.puntos, "fecha": str(m.creado_en)}
            for m in movimientos[-10:]
        ]
    })
