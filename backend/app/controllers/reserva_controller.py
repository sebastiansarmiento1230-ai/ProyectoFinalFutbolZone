from sqlalchemy.orm import Session
from datetime import datetime

from app.models.reserva_model import ReservaModel, EstadoReserva
from app.models.cancha_model import CanchaModel
from app.models.usuario_model import UsuarioModel
from app.schemas.reserva_schema import ReservaSchema, ReservaUpdateSchema
from app.utils.response import api_response


def _reserva_dict(r: ReservaModel, con_nombres: bool = True):
    d = {
        "id": r.id,
        "usuario_id": r.usuario_id,
        "cancha_id": r.cancha_id,
        "fecha": str(r.fecha),
        "hora_inicio": str(r.hora_inicio),
        "hora_fin": str(r.hora_fin),
        "precio_total": r.precio_total,
        "estado": r.estado.value if hasattr(r.estado, "value") else str(r.estado),
        "notas": r.notas,
        "creado_en": str(r.creado_en) if r.creado_en else None
    }
    if con_nombres:
        d["cliente"] = f"{r.usuario.nombre} {r.usuario.apellido}" if r.usuario else "Cliente"
        d["cliente_email"] = r.usuario.email if r.usuario else ""
        d["cliente_telefono"] = r.usuario.telefono if r.usuario else ""
        d["cancha_nombre"] = r.cancha.nombre if r.cancha else "Cancha"
        d["cancha_tipo"] = r.cancha.tipo if r.cancha else "Sintética"
        d["cancha_precio_hora"] = r.cancha.precio_hora if r.cancha else 0
    return d


def get_reservas(db: Session):
    reservas = db.query(ReservaModel).all()
    return api_response(True, "Lista de reservas", data=[_reserva_dict(r) for r in reservas])


def get_reserva(id: int, db: Session):
    r = db.query(ReservaModel).filter(ReservaModel.id == id).first()
    if not r:
        return api_response(False, "Reserva no encontrada", error="Not found")
    return api_response(True, "Reserva encontrada", data=_reserva_dict(r))


def get_reservas_usuario(usuario_id: int, db: Session):
    reservas = db.query(ReservaModel).filter(ReservaModel.usuario_id == usuario_id).all()
    return api_response(True, "Mis reservas", data=[_reserva_dict(r) for r in reservas])


def create_reserva(body: ReservaSchema, usuario_id: int, db: Session):
    cancha = db.query(CanchaModel).filter(
        CanchaModel.id == body.cancha_id,
        CanchaModel.activa == True
    ).first()
    if not cancha:
        return api_response(False, "Cancha no encontrada o no disponible", error="Not found")

    # Verificar conflicto de horario
    conflicto = db.query(ReservaModel).filter(
        ReservaModel.cancha_id == body.cancha_id,
        ReservaModel.fecha     == body.fecha,
        ReservaModel.estado.in_([EstadoReserva.pendiente, EstadoReserva.confirmada]),
        ReservaModel.hora_inicio < body.hora_fin,
        ReservaModel.hora_fin    > body.hora_inicio
    ).first()
    if conflicto:
        return api_response(False, "La cancha ya está reservada en ese horario", error="Conflict")

    # Calcular precio automáticamente con soporte para kit y árbitro
    if body.precio_total is not None and body.precio_total > 0:
        precio = float(body.precio_total)
    else:
        inicio_dt = datetime.combine(datetime.today(), body.hora_inicio)
        fin_dt    = datetime.combine(datetime.today(), body.hora_fin)
        horas     = (fin_dt - inicio_dt).seconds / 3600
        costo_cancha = horas * cancha.precio_hora
        extra_kit = 15000 if (body.incluye_kit or (body.notas and 'Kit: Sí' in body.notas)) else 0
        extra_arbitro = 30000 if (body.incluye_arbitro or (body.notas and 'Árbitro: Sí' in body.notas)) else 0
        descuento = body.descuento if body.descuento else 0
        precio = max(costo_cancha + extra_kit + extra_arbitro - descuento, 0)
    precio = round(precio, 2)

    nueva = ReservaModel(
        usuario_id=usuario_id,
        cancha_id=body.cancha_id,
        fecha=body.fecha,
        hora_inicio=body.hora_inicio,
        hora_fin=body.hora_fin,
        precio_total=precio,
        notas=body.notas
    )
    db.add(nueva)
    db.commit()
    db.refresh(nueva)

    # Crear notificación automática para el Administrador
    try:
        from app.models.notificacion_model import NotificacionModel
        cliente_nombre = f"{nueva.usuario.nombre} {nueva.usuario.apellido}" if nueva.usuario else "Cliente"
        cancha_nom = cancha.nombre
        notif_adm = NotificacionModel(
            usuario_id=None,
            titulo="Nueva Reserva Recibida ⚽",
            mensaje=f"{cliente_nombre} agendó turno en {cancha_nom} para el {nueva.fecha} ({nueva.hora_inicio.strftime('%H:%M')} a {nueva.hora_fin.strftime('%H:%M')}). Total: ${nueva.precio_total:,.0f} COP.",
            tipo="reserva",
            es_admin=True,
            accion_vista="admin_dashboard"
        )
        db.add(notif_adm)
        db.commit()
    except Exception as e:
        print(f"[Notif Error] {e}")

    return api_response(True, "Reserva creada correctamente",
                        data={"id": nueva.id, "precio_total": nueva.precio_total, "estado": nueva.estado})


def update_reserva(id: int, body: ReservaUpdateSchema, db: Session):
    reserva = db.query(ReservaModel).filter(ReservaModel.id == id).first()
    if not reserva:
        return api_response(False, "Reserva no encontrada", error="Not found")

    estado_anterior = reserva.estado
    for campo, valor in body.model_dump(exclude_unset=True).items():
        setattr(reserva, campo, valor)
    db.commit()
    db.refresh(reserva)

    # Si el estado cambió a confirmada o completada, disparar notificaciones y fidelización
    try:
        from app.models.notificacion_model import NotificacionModel
        from app.models.fidelizacion_model import PuntosMovimientoModel, FirmaFidelizacionModel

        cancha_nom = reserva.cancha.nombre if reserva.cancha else "Cancha"
        nuevo_est = reserva.estado.value if hasattr(reserva.estado, "value") else str(reserva.estado)

        if nuevo_est == "confirmada" and estado_anterior != EstadoReserva.confirmada:
            notif_cli = NotificacionModel(
                usuario_id=reserva.usuario_id,
                titulo="¡Tu Reserva fue Aprobada! ✅",
                mensaje=f"Tu turno en {cancha_nom} para el {reserva.fecha} ha sido confirmado por la administración. ¡Te esperamos!",
                tipo="reserva",
                es_admin=False,
                accion_vista="client_dashboard"
            )
            db.add(notif_cli)

        elif nuevo_est == "completada" and estado_anterior != EstadoReserva.completada:
            # 1. Asignar Puntos: 50 base + 1 por cada $1.000
            puntos_ganados = int(50 + (reserva.precio_total / 1000.0))
            mov_puntos = PuntosMovimientoModel(
                usuario_id=reserva.usuario_id,
                puntos=puntos_ganados,
                motivo=f"Partido completado en {cancha_nom} (Reserva #{reserva.id})",
                reserva_id=reserva.id
            )
            db.add(mov_puntos)

            # 2. Si la cancha es Cancha Central (1) o Cancha Norte (2), registrar firma de fidelización
            if reserva.cancha_id in [1, 2]:
                existe_firma = db.query(FirmaFidelizacionModel).filter(FirmaFidelizacionModel.reserva_id == reserva.id).first()
                if not existe_firma:
                    firma = FirmaFidelizacionModel(
                        usuario_id=reserva.usuario_id,
                        reserva_id=reserva.id,
                        cancha_id=reserva.cancha_id
                    )
                    db.add(firma)

            # 3. Notificar al cliente
            notif_cli = NotificacionModel(
                usuario_id=reserva.usuario_id,
                titulo="¡Partido Completado! 🎉",
                mensaje=f"Gracias por jugar en FutbolZone. Has acumulado +{puntos_ganados} Puntos Zone por tu partido en {cancha_nom}.",
                tipo="reserva",
                es_admin=False,
                accion_vista="client_dashboard"
            )
            db.add(notif_cli)

        elif nuevo_est == "cancelada" and estado_anterior != EstadoReserva.cancelada:
            notif_cli = NotificacionModel(
                usuario_id=reserva.usuario_id,
                titulo="Reserva Cancelada ⚠️",
                mensaje=f"La reserva #{reserva.id} en {cancha_nom} ha sido cancelada.",
                tipo="reserva",
                es_admin=False,
                accion_vista="client_dashboard"
            )
            db.add(notif_cli)

        db.commit()
    except Exception as e:
        print(f"[Trigger Error] {e}")

    return api_response(True, "Reserva actualizada correctamente", data={"id": reserva.id})


def delete_reserva(id: int, db: Session):
    reserva = db.query(ReservaModel).filter(ReservaModel.id == id).first()
    if not reserva:
        return api_response(False, "Reserva no encontrada", error="Not found")
    reserva.estado = EstadoReserva.cancelada
    db.commit()
    return api_response(True, "Reserva cancelada correctamente")
