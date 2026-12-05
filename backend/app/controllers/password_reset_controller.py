import secrets
from datetime import datetime, timedelta, timezone
from sqlalchemy.orm import Session

from app.models.usuario_model import UsuarioModel
from app.models.password_reset_model import PasswordResetPinModel
from app.schemas.password_reset_schema import SolicitarPinSchema, VerificarPinSchema, CambiarPasswordSchema
from app.utils.auth import hash_password, hash_codigo_verificacion, verificar_codigo_hash
from app.utils.response import api_response
from app.utils.email_service import (
    send_password_reset_pin_email_detallado,
    validar_configuracion_smtp,
)

RATE_LIMIT_WINDOW_MIN = 15
RATE_LIMIT_MAX_SOLICITUDES = 5
COOLDOWN_SEGUNDOS = 30
MAX_INTENTOS_VERIFICACION = 5


def solicitar_pin(body: SolicitarPinSchema, db: Session):
    email_clean = body.email.strip().lower()

    usuario = db.query(UsuarioModel).filter(UsuarioModel.email == email_clean).first()
    if not usuario:
        return api_response(
            False,
            "No encontramos ninguna cuenta asociada a este correo electrónico.",
            error="User not found"
        )

    if not usuario.activo:
        return api_response(
            False,
            "Esta cuenta se encuentra temporalmente desactivada. Contacta al administrador.",
            error="Account disabled"
        )

    ahora = datetime.now(timezone.utc)
    ventana_inicio = ahora - timedelta(minutes=RATE_LIMIT_WINDOW_MIN)

    recientes = (
        db.query(PasswordResetPinModel)
        .filter(
            PasswordResetPinModel.email == email_clean,
            PasswordResetPinModel.creado_en >= ventana_inicio,
        )
        .order_by(PasswordResetPinModel.id.desc())
        .all()
    )
    if len(recientes) >= RATE_LIMIT_MAX_SOLICITUDES:
        return api_response(
            False,
            "Has solicitado demasiados códigos. Espera unos minutos antes de intentar nuevamente.",
            error="Rate limit exceeded"
        )
    if recientes and recientes[0].creado_en:
        transcurrido = (ahora - recientes[0].creado_en).total_seconds()
        if transcurrido < COOLDOWN_SEGUNDOS:
            espera = int(COOLDOWN_SEGUNDOS - transcurrido) + 1
            return api_response(
                False,
                f"Por seguridad, espera {espera} segundos antes de solicitar un nuevo código.",
                error="Cooldown active"
            )

    ok_cfg, faltantes = validar_configuracion_smtp()
    if not ok_cfg:
        return api_response(
            False,
            f"El servicio de correo SMTP no está configurado completamente. Faltan: {', '.join(faltantes)}.",
            error="SMTP_NOT_CONFIGURED",
            data={"correo_enviado_real": False, "faltantes": faltantes},
        )

    db.query(PasswordResetPinModel).filter(
        PasswordResetPinModel.email == email_clean,
        PasswordResetPinModel.usado == False
    ).update({"usado": True})

    pin = f"{secrets.randbelow(900000) + 100000}"
    pin_hash = hash_codigo_verificacion(email_clean, pin)
    expira_en = ahora + timedelta(minutes=15)

    nuevo_pin = PasswordResetPinModel(
        email=email_clean,
        pin=pin_hash,
        intentos=0,
        expira_en=expira_en,
        usado=False
    )
    db.add(nuevo_pin)
    db.commit()
    db.refresh(nuevo_pin)

    enviado_real, detalle_smtp = send_password_reset_pin_email_detallado(email_clean, usuario.nombre, pin)
    if not enviado_real:
        nuevo_pin.usado = True
        db.commit()
        return api_response(
            False,
            f"No se pudo enviar el código al correo electrónico: {detalle_smtp}",
            error="SMTP_SEND_FAILED",
            data={"correo_enviado_real": False},
        )

    return api_response(
        True,
        f"Código de seguridad enviado a {email_clean}. Revisa tu bandeja de entrada o spam.",
        data={
            "email": email_clean,
            "expira_minutos": 15,
            "correo_enviado_real": True,
        }
    )


def _obtener_pin_activo(email_clean: str, db: Session):
    return (
        db.query(PasswordResetPinModel)
        .filter(
            PasswordResetPinModel.email == email_clean,
            PasswordResetPinModel.usado == False,
        )
        .order_by(PasswordResetPinModel.id.desc())
        .first()
    )


def verificar_pin(body: VerificarPinSchema, db: Session):
    email_clean = body.email.strip().lower()
    pin_clean = body.pin.strip()

    registro = _obtener_pin_activo(email_clean, db)
    if not registro:
        return api_response(False, "No hay un código activo o el código ya fue utilizado.", error="Invalid PIN")

    if datetime.now(timezone.utc) > registro.expira_en:
        registro.usado = True
        db.commit()
        return api_response(False, "El código PIN ha expirado. Por favor solicita uno nuevo.", error="Expired PIN")

    if (registro.intentos or 0) >= MAX_INTENTOS_VERIFICACION:
        registro.usado = True
        db.commit()
        return api_response(False, "Has superado el máximo de intentos. Solicita un nuevo código.", error="Max attempts")

    if not verificar_codigo_hash(email_clean, pin_clean, registro.pin):
        registro.intentos = (registro.intentos or 0) + 1
        restantes = MAX_INTENTOS_VERIFICACION - registro.intentos
        if restantes <= 0:
            registro.usado = True
        db.commit()
        return api_response(
            False,
            f"El código PIN ingresado es incorrecto. Intentos restantes: {max(restantes, 0)}.",
            error="Invalid PIN",
        )

    return api_response(True, "Código PIN verificado correctamente.")


def cambiar_password_con_pin(body: CambiarPasswordSchema, db: Session):
    email_clean = body.email.strip().lower()
    pin_clean = body.pin.strip()

    registro = _obtener_pin_activo(email_clean, db)
    if not registro:
        return api_response(False, "El código PIN es inválido o ya fue utilizado.", error="Invalid PIN")

    if datetime.now(timezone.utc) > registro.expira_en:
        registro.usado = True
        db.commit()
        return api_response(False, "El código PIN ha expirado. Solicita un nuevo código.", error="Expired PIN")