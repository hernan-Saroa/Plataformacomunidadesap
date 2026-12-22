import {
  DEFAULT_ALERTAS_ANS_CONFIG,
  DEFAULT_NOTIFICACIONES_UMI_CONFIG,
  normalizarAlertasAnsConfig,
  normalizarNotificacionesUmiConfig,
  resolverGrupoEventoNotificacionUmi,
  resolverPoliticaNotificacionUmi,
} from './umi-notificaciones-ans.config.js';
import { MantenimientoService } from './mantenimiento.service.js';

describe('umi-notificaciones-ans.config (Fase 3)', () => {
  it('aplica defaults seguros: 70% ANS y canal AMBOS (correo y campana)', () => {
    const ans = normalizarAlertasAnsConfig(null);
    expect(ans.porcentajePrealertaSla).toBe(70);
    expect(ans.alertaPrealertaActiva).toBe(true);
    expect(ans.horasEscalamientoPostVencimiento).toBe(72);
    expect(ans.horasConfirmacionEmergencia).toBe(2);

    const notif = normalizarNotificacionesUmiConfig(undefined);
    expect(notif.activo).toBe(true);
    expect(notif.canalPorDefecto).toBe('AMBOS');
    expect(notif.eventos.RADICACION).toEqual({ activo: true, canal: 'AMBOS' });
    expect(notif.eventos.REMISION_TI).toEqual({ activo: true, canal: 'AMBOS' });
    expect(notif.eventos.ALERTA_ANS).toEqual({ activo: true, canal: 'AMBOS' });
  });

  it('acota valores fuera de rango en parametros ANS', () => {
    const bajo = normalizarAlertasAnsConfig({
      porcentajePrealertaSla: 2,
      horasEscalamientoPostVencimiento: 0,
      horasConfirmacionEmergencia: -5,
    });
    expect(bajo.porcentajePrealertaSla).toBe(10);
    expect(bajo.horasEscalamientoPostVencimiento).toBe(1);
    expect(bajo.horasConfirmacionEmergencia).toBe(1);

    const alto = normalizarAlertasAnsConfig({
      porcentajePrealertaSla: 150,
      horasEscalamientoPostVencimiento: 9999,
      horasConfirmacionEmergencia: 999,
    });
    expect(alto.porcentajePrealertaSla).toBe(99);
    expect(alto.horasEscalamientoPostVencimiento).toBe(720);
    expect(alto.horasConfirmacionEmergencia).toBe(72);
  });

  it('resuelve grupos de eventos y canales AMBOS / CORREO / CAMPANA / inactivo', () => {
    expect(resolverGrupoEventoNotificacionUmi('UMI_OTIC_SOLICITUD_RADICADA')).toBe('REMISION_TI');
    expect(resolverGrupoEventoNotificacionUmi('UMI_ALERTA_70_ANS')).toBe('ALERTA_ANS');
    expect(resolverGrupoEventoNotificacionUmi('SOLICITUD_RADICADA')).toBe('RADICACION');
    expect(resolverGrupoEventoNotificacionUmi('UMI_CONFORMIDAD_CONFIRMADA_SOLICITANTE')).toBe('CIERRE_CONFORMIDAD');

    const cfg = normalizarNotificacionesUmiConfig({
      activo: true,
      canalPorDefecto: 'AMBOS',
      eventos: {
        RADICACION: { activo: true, canal: 'CAMPANA' },
        REMISION_TI: { activo: true, canal: 'CORREO' },
        ALERTA_ANS: { activo: false, canal: 'AMBOS' },
      },
    });

    const pRad = resolverPoliticaNotificacionUmi(cfg, 'SOLICITUD_RADICADA');
    expect(pRad.enviarCampana).toBe(true);
    expect(pRad.enviarCorreo).toBe(false);

    const pTi = resolverPoliticaNotificacionUmi(cfg, 'UMI_OTIC_REMITIDA_TI');
    expect(pTi.enviarCampana).toBe(false);
    expect(pTi.enviarCorreo).toBe(true);

    const pAns = resolverPoliticaNotificacionUmi(cfg, 'UMI_ALERTA_70_ANS');
    expect(pAns.enviarCampana).toBe(false);
    expect(pAns.enviarCorreo).toBe(false);
    expect(pAns.motivoOmision).toBe('evento_ALERTA_ANS_desactivado');

    const cfgApagado = normalizarNotificacionesUmiConfig({ ...cfg, activo: false });
    const pOff = resolverPoliticaNotificacionUmi(cfgApagado, 'SOLICITUD_RADICADA');
    expect(pOff.enviarCampana).toBe(false);
    expect(pOff.enviarCorreo).toBe(false);
  });

  it('evaluarAlertas70ANS usa el umbral parametrizado dinamicamente y respeta pausa', async () => {
    const ahora = Date.now();
    // 60% consumido (6h de 10h)
    const solicitud60 = {
      idSolicitud: 'sol-ans-60',
      consecutivo: 'MNT-2026-9901',
      estado: 'EN_PROGRESO',
      prioridad: 'ALTA',
      alerta70Emitida: false,
      fechaRadicacion: new Date(ahora - 6 * 3600 * 1000),
      fechaLimiteAtencion: new Date(ahora + 4 * 3600 * 1000),
      historialAsignaciones: [],
      descripcion: 'Prueba umbral parametrizable',
    } as any;

    const qb = {
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([solicitud60]),
    };

    const mantenimientoRepo = {
      createQueryBuilder: jest.fn().mockReturnValue(qb),
      save: jest.fn().mockImplementation(async (x: any) => x),
    };

    const catalogoRepo = {
      findOne: jest.fn().mockResolvedValue({
        catalogo: 'PARAMETRO_UMI',
        codigo: 'PARAM_ALERTAS_ESCALAMIENTO_CONFIG',
        metadata: { ...DEFAULT_ALERTAS_ANS_CONFIG, porcentajePrealertaSla: 55, alertaPrealertaActiva: true },
      }),
    };

    const svc = new MantenimientoService(
      mantenimientoRepo as any,
      {} as any,
      catalogoRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      undefined,
    );

    const res55 = await svc.evaluarAlertas70ANS();
    expect(res55.umbralPorcentaje).toBe(55);
    expect(res55.alertasEmitidas).toBe(1);
    expect(res55.ids).toEqual(['sol-ans-60']);

    // Con alerta pausada no evalua ni emite alertas
    catalogoRepo.findOne.mockResolvedValueOnce({
      catalogo: 'PARAMETRO_UMI',
      codigo: 'PARAM_ALERTAS_ESCALAMIENTO_CONFIG',
      metadata: { ...DEFAULT_ALERTAS_ANS_CONFIG, porcentajePrealertaSla: 50, alertaPrealertaActiva: false },
    });
    const resPausada = await svc.evaluarAlertas70ANS();
    expect(resPausada.pausada).toBe(true);
    expect(resPausada.alertasEmitidas).toBe(0);
  });

  it('respeta canales SOLO_CAMPANA, SOLO_CORREO y desactivado en los despachadores UMI', async () => {
    const notifyUserById = jest.fn().mockResolvedValue(undefined);
    const sendEmail = jest.fn().mockResolvedValue(true);
    const notificaciones = {
      notifyUserById,
      sendEmail,
      getEncargadosUmi: jest.fn().mockResolvedValue([]),
      getUserDetailsById: jest.fn().mockResolvedValue({ email: 'sol@esap.edu.co' }),
    };

    const catalogoRepo = {
      findOne: jest.fn(),
    };

    const svc = new MantenimientoService(
      {} as any,
      {} as any,
      catalogoRepo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      notificaciones as any,
    );

    const sol = {
      idSolicitud: 'sol-ch-1',
      consecutivo: 'MNT-2026-9902',
      estado: 'RECIBIDA',
      usuarioSolicitanteId: 'user-1',
      usuarioSolicitanteEmail: 'sol@esap.edu.co',
    } as any;

    const payload = {
      tipo: 'SOLICITUD_RADICADA',
      titulo: 'Radicada',
      mensaje: 'Ok',
      emailSubject: 'Asunto',
      emailHtml: '<p>Hola</p>',
    };

    // 1) SOLO CAMPANA -> notifyUserById sin emailOpts
    catalogoRepo.findOne.mockResolvedValueOnce({
      catalogo: 'PARAMETRO_UMI',
      codigo: 'PARAM_NOTIFICACIONES_UMI_CONFIG',
      metadata: {
        ...DEFAULT_NOTIFICACIONES_UMI_CONFIG,
        eventos: { ...DEFAULT_NOTIFICACIONES_UMI_CONFIG.eventos, RADICACION: { activo: true, canal: 'CAMPANA' } },
      },
    });
    await (svc as any).notificarAlSolicitante(sol, payload);
    expect(notifyUserById).toHaveBeenCalledTimes(1);
    expect(notifyUserById.mock.calls[0][2]).toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();

    // 2) SOLO CORREO -> sendEmail directo, sin notifyUserById
    notifyUserById.mockClear();
    sendEmail.mockClear();
    catalogoRepo.findOne.mockResolvedValueOnce({
      catalogo: 'PARAMETRO_UMI',
      codigo: 'PARAM_NOTIFICACIONES_UMI_CONFIG',
      metadata: {
        ...DEFAULT_NOTIFICACIONES_UMI_CONFIG,
        eventos: { ...DEFAULT_NOTIFICACIONES_UMI_CONFIG.eventos, RADICACION: { activo: true, canal: 'CORREO' } },
      },
    });
    await (svc as any).notificarAlSolicitante(sol, payload);
    expect(notifyUserById).not.toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(
      'sol@esap.edu.co',
      'Asunto',
      expect.stringContaining('data-esap-template="aviso-v1"'),
      false,
      'SOLICITUD_RADICADA',
    );
    expect(sendEmail.mock.calls[0][2]).toContain('<p>Hola</p>');

    // 3) OTIC con REMISION_TI en SOLO CAMPANA -> omite correo externo OTIC
    sendEmail.mockClear();
    catalogoRepo.findOne.mockResolvedValueOnce({
      catalogo: 'PARAMETRO_UMI',
      codigo: 'PARAM_NOTIFICACIONES_UMI_CONFIG',
      metadata: {
        ...DEFAULT_NOTIFICACIONES_UMI_CONFIG,
        eventos: { ...DEFAULT_NOTIFICACIONES_UMI_CONFIG.eventos, REMISION_TI: { activo: true, canal: 'CAMPANA' } },
      },
    });
    await (svc as any).notificarOTIC(sol, { evento: 'REMITIDA', clave: 'UMI_OTIC_REMITIDA_TI' });
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
