from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, EmailStr
from typing import Optional
import secrets
import uuid
import json
from datetime import datetime, timedelta, date

from app.config.database import get_db
from app.models.usuario_model import UsuarioModel, RolUsuario
from app.models.notificacion_model import NotificacionModel
from app.models.cupon_model import CuponModel
from app.models.verificacion_model import VerificacionRegistroModel
from app.models.fidelizacion_model import PuntosMovimientoModel, FirmaFidelizacionModel
from app.controllers.notificacion_controller import crear_notificacion, crear_notificacion_admins
from app.utils.auth import (
    hash_password,
    get_usuario_actual,
    hash_codigo_verificacion,
    verificar_codigo_hash,
)
from app.utils.response import api_response
from app.utils.realtime import realtime_manager
from app.utils.email_service import (
    enviar_email_detallado,
    generar_html_codigo_verificacion,
    validar_configuracion_smtp,
)

router = APIRouter(prefix="/api/fidelizacion", tags=["Fidelizacion y Servicios"])

OTP_EXPIRACION_MIN = 15
OTP_COOLDOWN_SEG = 30
OTP_MAX_SOLICITUDES = 5
OTP_MAX_INTENTOS = 5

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
    correo_norm = body.correo.strip().lower()
    existe = db.query(UsuarioModel).filter(UsuarioModel.email == correo_norm).first()
    if existe:
        return api_response(False, "El correo electrónico ya se encuentra registrado.", error="Duplicate email")

    ok_cfg, faltantes = validar_configuracion_smtp()
    if not ok_cfg:
        return api_response(
            False,
            f"No es posible enviar el código de verificación porque faltan variables SMTP en el servidor: {', '.join(faltantes)}.",
            error="SMTP_NOT_CONFIGURED",
            data={"correo_enviado_real": False, "faltantes": faltantes},
        )

    ahora = datetime.utcnow()
    verif = db.query(VerificacionRegistroModel).filter(VerificacionRegistroModel.email == correo_norm).first()

    if verif and not verif.verificado and verif.ultimo_envio:
        transcurrido = (ahora - verif.ultimo_envio).total_seconds()
        if transcurrido < OTP_COOLDOWN_SEG:
            espera = int(OTP_COOLDOWN_SEG - transcurrido) + 1
            return api_response(
                False,
                f"Por seguridad, espera {espera} segundos antes de solicitar otro código.",
                error="Cooldown active",
            )
        ventana_inicio = ahora - timedelta(minutes=OTP_EXPIRACION_MIN)
        if verif.creado_en and verif.creado_en >= ventana_inicio and (verif.solicitudes_count or 0) >= OTP_MAX_SOLICITUDES:
            return api_response(
                False,
                "Has alcanzado el límite de solicitudes de código. Intenta nuevamente en unos minutos.",
                error="Rate limit exceeded",
            )

    codigo = f"{secrets.randbelow(900000) + 100000}"
    codigo_hash = hash_codigo_verificacion(correo_norm, codigo)
    expira_en = ahora + timedelta(minutes=OTP_EXPIRACION_MIN)

    datos_temp = {
        "nombre": body.nombre.strip(),
        "apellido": body.apellido.strip(),
        "correo": correo_norm,
        "telefono": (body.telefono or "").strip(),
        "password_hash": hash_password(body.password),
    }

    if not verif:
        verif = VerificacionRegistroModel(
            email=correo_norm,
            codigo=codigo_hash,
            datos_temporales=json.dumps(datos_temp),
            intentos=0,
            solicitudes_count=1,
            verificado=False,
            expira_en=expira_en,
            ultimo_envio=ahora,
        )
        db.add(verif)
    else:
        dentro_ventana = bool(verif.creado_en and verif.creado_en >= (ahora - timedelta(minutes=OTP_EXPIRACION_MIN)))
        verif.codigo = codigo_hash
        verif.datos_temporales = json.dumps(datos_temp)
        verif.intentos = 0
        verif.solicitudes_count = ((verif.solicitudes_count or 0) + 1) if dentro_ventana else 1
        if not dentro_ventana:
            verif.creado_en = ahora
        verif.verificado = False
        verif.expira_en = expira_en
        verif.ultimo_envio = ahora

    db.commit()

    asunto = "⚽ Tu Código de Verificación FutbolZone"
    cuerpo_html = generar_html_codigo_verificacion(datos_temp["nombre"], codigo)
    cuerpo_txt = (
        f"Hola {datos_temp['nombre']},\n\n"
        f"Tu código de verificación de FutbolZone es: {codigo}\n"
        f"Válido por {OTP_EXPIRACION_MIN} minutos (un solo uso).\n"
    )
    enviado, detalle = enviar_email_detallado(correo_norm, asunto, cuerpo_html, cuerpo_txt)
    if not enviado:
        return api_response(
            False,
            f"No se pudo enviar el código de verificación a {correo_norm}: {detalle}",
            error="SMTP_SEND_FAILED",
            data={"correo_enviado_real": False},
        )

    return api_response(
        True,
        f"Código de verificación enviado a {correo_norm}. Revisa tu bandeja de entrada o spam.",
        data={"correo": correo_norm, "correo_enviado_real": True, "expira_minutos": OTP_EXPIRACION_MIN},
    )


@router.post("/registro/verificar")
def verificar_codigo_registro(body: RegistroVerificarSchema, db: Session = Depends(get_db)):
    correo_norm = body.correo.strip().lower()
    codigo_norm = body.codigo.strip()

    verif = db.query(VerificacionRegistroModel).filter(
        VerificacionRegistroModel.email == correo_norm,
        VerificacionRegistroModel.verificado == False
    ).first()

    if not verif:
        return api_response(False, "No hay un proceso de verificación pendiente para este correo.", error="Not found")

    if verif.expira_en and datetime.utcnow() > verif.expira_en:
        return api_response(False, "El código ha expirado. Solicita un nuevo código.", error="Expired code")

    if (verif.intentos or 0) >= OTP_MAX_INTENTOS:
        return api_response(False, "Has superado el límite de intentos. Solicita un nuevo código.", error="Max attempts")

    if not verificar_codigo_hash(correo_norm, codigo_norm, verif.codigo):
        verif.intentos = (verif.intentos or 0) + 1
        db.commit()
        return api_response(
            False,
            f"Código incorrecto. Intentos restantes: {max(OTP_MAX_INTENTOS - verif.intentos, 0)}",
            error="Invalid code",
        )

    # Evitar duplicados en BD
    existe = db.query(UsuarioModel).filter(UsuarioModel.email == correo_norm).first()
    if existe:
        verif.verificado = True
        db.commit()
        return api_response(False, "El correo electrónico ya se encuentra registrado.", error="Duplicate email")

    # Código correcto: Crear usuario real en BD
    datos = json.loads(verif.datos_temporales)
    nombre_limpio = datos["nombre"].strip()
    apellido_limpio = datos["apellido"].strip()
    nombre_completo = f"{nombre_limpio} {apellido_limpio}".strip()

    nuevo_usuario = UsuarioModel(
        uuid=str(uuid.uuid4()),
        nombre=nombre_limpio,
        apellido=apellido_limpio,
        nombre_completo=nombre_completo,
        email=correo_norm,
        telefono=datos.get("telefono") or None,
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
    db.commit()

    # 2. Notificación persistente para el cliente
    crear_notificacion(
        db=db,
        usuario_id=nuevo_usuario.id,
        titulo="¡Bienvenido a FutbolZone! ⚽",
        mensaje=f"Hola {nuevo_usuario.nombre}, tu cuenta ha sido verificada. Tienes un cupón del 20% de descuento ({cupon_bienvenida.codigo}).",
        tipo="sistema",
        accion_vista="client_dashboard",
    )

    # 3. Notificación persistente para TODOS los administradores y evento en vivo
    crear_notificacion_admins(
        db=db,
        titulo="👤 Nuevo Cliente Registrado",
        mensaje=f"Se ha registrado {nuevo_usuario.nombre_completo} ({nuevo_usuario.email}){f' - Tel: {nuevo_usuario.telefono}' if nuevo_usuario.telefono else ''}.",
        tipo="sistema",
        accion_vista="admin_dashboard",
    )
    realtime_manager.publish(
        "nuevo_usuario",
        {"id": nuevo_usuario.id, "email": nuevo_usuario.email, "nombre_completo": nuevo_usuario.nombre_completo},
        target_role="admin",
    )

    return api_response(True, "¡Cuenta verificada y activada con éxito!", data={
        "id": nuevo_usuario.id,
        "uuid": nuevo_usuario.uuid,
        "nombre": nuevo_usuario.nombre,
        "nombre_completo": nuevo_usuario.nombre_completo,
        "email": nuevo_usuario.email,
        "cupon_bienvenida": cupon_bienvenida.codigo
    })


@router.post("/registro/reenviar")
def reenviar_codigo(body: ReenviarCodigoSchema, db: Session = Depends(get_db)):
    correo_norm = body.correo.strip().lower()
    verif = db.query(VerificacionRegistroModel).filter(
        VerificacionRegistroModel.email == correo_norm,
        VerificacionRegistroModel.verificado == False
    ).first()

    if not verif:
        return api_response(False, "No existe un registro pendiente para este correo.", error="Not found")

    ok_cfg, faltantes = validar_configuracion_smtp()
    if not ok_cfg:
        return api_response(
            False,
            f"Configuración SMTP incompleta. Faltan: {', '.join(faltantes)}.",
            error="SMTP_NOT_CONFIGURED",
            data={"correo_enviado_real": False, "faltantes": faltantes},
        )

    ahora = datetime.utcnow()
    if verif.ultimo_envio:
        transcurrido = (ahora - verif.ultimo_envio).total_seconds()
        if transcurrido < OTP_COOLDOWN_SEG:
            espera = int(OTP_COOLDOWN_SEG - transcurrido) + 1
            return api_response(
                False,
                f"Espera {espera} segundos antes de reenviar el código.",
                error="Cooldown active",
            )

    ventana_inicio = ahora - timedelta(minutes=OTP_EXPIRACION_MIN)
    if verif.creado_en and verif.creado_en >= ventana_inicio and (verif.solicitudes_count or 0) >= OTP_MAX_SOLICITUDES:
        return api_response(
            False,
            "Has superado el límite de reenvíos. Intenta nuevamente en unos minutos.",
            error="Rate limit exceeded",
        )

    nuevo_codigo = f"{secrets.randbelow(900000) + 100000}"
    datos = json.loads(verif.datos_temporales)
    verif.codigo = hash_codigo_verificacion(correo_norm, nuevo_codigo)
    verif.intentos = 0
    verif.solicitudes_count = (verif.solicitudes_count or 0) + 1
    verif.expira_en = ahora + timedelta(minutes=OTP_EXPIRACION_MIN)
    verif.ultimo_envio = ahora
    db.commit()

    enviado, detalle = enviar_email_detallado(
        correo_norm,
        "⚽ Nuevo Código de Verificación - FutbolZone",
        generar_html_codigo_verificacion(datos.get("nombre", "Jugador"), nuevo_codigo),
        f"Tu nuevo código de verificación FutbolZone es: {nuevo_codigo} (válido {OTP_EXPIRACION_MIN} min).",
    )
    if not enviado:
        return api_response(
            False,
            f"No se pudo enviar el código a {correo_norm}: {detalle}",
            error="SMTP_SEND_FAILED",
            data={"correo_enviado_real": False},
        )

    return api_response(
        True,
        f"Nuevo código enviado a {correo_norm}. Revisa tu bandeja de entrada o spam.",
        data={"correo_enviado_real": True, "expira_minutos": OTP_EXPIRACION_MIN},
    )

# ── 2. NOTIFICACIONES PERSISTENTES (CON JWT Y AISLAMIENTO) ─
@router.get("/notificaciones")
def obtener_notificaciones(
    db: Session = Depends(get_db),
    usuario_actual: dict = Depends(get_usuario_actual),
):
    uid = int(usuario_actual.get("sub", 0))
    notificaciones = (
        db.query(NotificacionModel)
        .filter(NotificacionModel.usuario_id == uid)
        .order_by(NotificacionModel.creado_en.desc())
        .limit(50)
        .all()
    )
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
def marcar_notificacion_leida(
    id: int,
    db: Session = Depends(get_db),
    usuario_actual: dict = Depends(get_usuario_actual),
):
    uid = int(usuario_actual.get("sub", 0))
    n = db.query(NotificacionModel).filter(NotificacionModel.id == id).first()
    if not n:
        raise HTTPException(status_code=404, detail="Notificación no encontrada")
    if n.usuario_id != uid:
        raise HTTPException(status_code=403, detail="No tienes permiso sobre esta notificación")
    n.leida = True
    db.commit()
    return api_response(True, "Notificación marcada como leída")

@router.post("/notificaciones/marcar-todas")
def marcar_todas_leidas(
    db: Session = Depends(get_db),
    usuario_actual: dict = Depends(get_usuario_actual),
):
    uid = int(usuario_actual.get("sub", 0))
    db.query(NotificacionModel).filter(
        NotificacionModel.usuario_id == uid,
        NotificacionModel.leida == False
    ).update({NotificacionModel.leida: True}, synchronize_session=False)
    db.commit()
    return api_response(True, "Todas las notificaciones marcadas como leídas")

# ── 3. CUPONES Y DESCUENTOS ────────────────────────────────
@router.get("/cupones/mis-cupones")
def mis_cupones(
    usuario_id: Optional[int] = None,
    db: Session = Depends(get_db),
    usuario_actual: dict = Depends(get_usuario_actual),
):
    uid = int(usuario_actual.get("sub", 0))
    if usuario_id is not None and usuario_actual.get("rol") != "admin" and usuario_id != uid:
        raise HTTPException(status_code=403, detail="No tienes permiso para ver cupones de otro usuario")
    target_id = usuario_id if (usuario_id is not None and usuario_actual.get("rol") == "admin") else uid
    cupones = db.query(CuponModel).filter(
        (CuponModel.usuario_id == target_id) | (CuponModel.usuario_id == None)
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
def obtener_estado_fidelizacion(
    usuario_id: int,
    db: Session = Depends(get_db),
    usuario_actual: dict = Depends(get_usuario_actual),
):
    if usuario_actual.get("rol") != "admin" and int(usuario_actual.get("sub", 0)) != usuario_id:
        raise HTTPException(status_code=403, detail="No tienes permiso para ver la fidelización de otro usuario")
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
