import { BadRequestException, ConflictException, ForbiddenException, GoneException } from '@nestjs/common';
import {
  buildCalificacionPublicaUrl,
  generarTokenCalificacionPublica,
  verificarTokenCalificacionPublica,
} from '../common/public-rating-token.util.js';
import { MantenimientoService } from './mantenimiento.service.js';

describe('Calificación pública sin login (solicitudes externas)', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.JWT_SECRET = 'test-secret-calificacion-publica';
    process.env.PUBLIC_APP_URL = 'https://comunidadesapprepod.esap.edu.co';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('genera, verifica y rechaza tokens manipulados o expirados', () => {
    const token = generarTokenCalificacionPublica('sol-uuid-1', 'aura@esap.edu.co', 30);
    const ok = verificarTokenCalificacionPublica(token);
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.payload.sub).toBe('sol-uuid-1');
      expect(ok.payload.email).toBe('aura@esap.edu.co');
    }

    const manipulado = `${token.slice(0, -3)}xxx`;
    const badSig = verificarTokenCalificacionPublica(manipulado);
    expect(badSig).toEqual({ valid: false, motivo: 'FIRMA_INVALIDA' });

    const malformado = verificarTokenCalificacionPublica('no-es-un-token');
    expect(malformado).toEqual({ valid: false, motivo: 'MALFORMADO' });

    // Token expirado
    const expirado = generarTokenCalificacionPublica('sol-uuid-1', 'aura@esap.edu.co', -1);
    // Forzar expiración alterando Date.now temporalmente
    const spyNow = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000);
    const resExp = verificarTokenCalificacionPublica(expirado);
    spyNow.mockRestore();
    expect(resExp).toEqual({ valid: false, motivo: 'EXPIRADO' });

    const url = buildCalificacionPublicaUrl('sol-uuid-1', 'aura@esap.edu.co');
    expect(url).toMatch(/^https:\/\/comunidadesapprepod\.esap\.edu\.co\/calificar-solicitud-mantenimiento\?token=/);
  });

  const crearServicioConSolicitud = (solicitudBase: any, notificaciones?: any) => {
    let estadoSolicitud = { ...solicitudBase };
    const mantenimientoRepo = {
      findOne: jest.fn().mockImplementation(async () => ({ ...estadoSolicitud })),
      save: jest.fn().mockImplementation(async (s: any) => {
        estadoSolicitud = { ...estadoSolicitud, ...s };
        return { ...estadoSolicitud };
      }),
    };
    const dataSource = {
      query: jest.fn().mockResolvedValue([]),
    };
    const svc = new MantenimientoService(
      mantenimientoRepo as any,
      {} as any,
      { findOne: jest.fn().mockResolvedValue(null) } as any,
      {} as any,
      {} as any,
      {} as any,
      dataSource as any,
      {} as any,
      notificaciones,
    );
    return { svc, mantenimientoRepo, getSolicitud: () => estadoSolicitud };
  };

  it('obtenerResumenCalificacionPublica retorna datos seguros y bloquea correo no coincidente', async () => {
    const sol = {
      idSolicitud: 'd65db52c-5482-4d81-9cfd-e6910e41619a',
      consecutivo: 'MNT-2026-0001',
      estado: 'COMPLETADA',
      origenRadicacion: 'PORTAL_PUBLICO',
      solicitanteNombre: 'Aura Leon',
      solicitanteEmail: 'soportesuperapp@esap.edu.co',
      descripcion: 'Chapa dañada en aula 201',
      trabajoRealizado: 'Se reemplazó la cerradura completa',
      responsableCierreDisplay: 'P4 · Técnico UMI',
      costoFinalEfectivoCop: 250000,
      sede: { nombre: 'Sede Central - Bogotá D.C.' },
      espacio: { nombre: 'Aula 201' },
      piso: '2',
      calificacionServicio: null,
    };
    const { svc } = crearServicioConSolicitud(sol);

    const tokenValido = generarTokenCalificacionPublica(sol.idSolicitud, sol.solicitanteEmail);
    const resumen = await svc.obtenerResumenCalificacionPublica(tokenValido);

    expect(resumen.estadoFormulario).toBe('DISPONIBLE');
    expect(resumen.puedeCalificar).toBe(true);
    expect(resumen.solicitud.consecutivo).toBe('MNT-2026-0001');
    expect(resumen.solicitud.trabajoRealizado).toBe('Se reemplazó la cerradura completa');
    // No expone campos internos sensibles
    expect((resumen.solicitud as any).costoFinalEfectivoCop).toBeUndefined();
    expect((resumen.solicitud as any).idSolicitud).toBeUndefined();

    // Token con otro correo -> 403 Forbidden
    const tokenOtroCorreo = generarTokenCalificacionPublica(sol.idSolicitud, 'intruso@esap.edu.co');
    await expect(svc.obtenerResumenCalificacionPublica(tokenOtroCorreo)).rejects.toThrow(
      ForbiddenException,
    );

    // Token malformado -> 400 BadRequest
    await expect(svc.obtenerResumenCalificacionPublica('bad')).rejects.toThrow(BadRequestException);
  });

  it('registrarCalificacionPublica en COMPLETADA cierra la solicitud (CERRADA/CONFIRMADA), guarda calificación y bloquea doble envío', async () => {
    const sol = {
      idSolicitud: 'd65db52c-5482-4d81-9cfd-e6910e41619a',
      consecutivo: 'MNT-2026-0001',
      estado: 'COMPLETADA',
      origenRadicacion: 'PORTAL_PUBLICO',
      solicitanteNombre: 'Aura Leon',
      solicitanteEmail: 'soportesuperapp@esap.edu.co',
      descripcion: 'Chapa dañada',
      trabajoRealizado: 'Cambio de chapa',
      asignaciones: [],
      calificacionServicio: null,
    };
    const { svc, getSolicitud } = crearServicioConSolicitud(sol);
    const token = generarTokenCalificacionPublica(sol.idSolicitud, sol.solicitanteEmail);

    const res = await svc.registrarCalificacionPublica(
      {
        token,
        calificacionServicio: 5,
        observacionesConformidad: 'Muy buena y oportuna atención.',
      },
      '10.20.30.40',
    );

    expect(res.ok).toBe(true);
    expect(res.estadoFormulario).toBe('YA_CALIFICADA');
    expect(res.puedeCalificar).toBe(false);
    expect(res.solicitud.estado).toBe('CERRADA');
    expect(res.solicitud.calificacionServicio).toBe(5);

    const persistida = getSolicitud();
    expect(persistida.estado).toBe('CERRADA');
    expect(persistida.resultadoConformidad).toBe('CONFIRMADA');
    expect(persistida.calificacionServicio).toBe(5);
    expect(persistida.responsableCalificacionDisplay).toContain('Portal Público');

    // Segundo intento con el mismo token -> 409 Conflict
    await expect(
      svc.registrarCalificacionPublica({ token, calificacionServicio: 4 }, '10.20.30.40'),
    ).rejects.toThrow(ConflictException);
  });

  it('permite calificar una solicitud externa ya cerrada automáticamente (CERRADA_SIN_RESPUESTA) sin reabrirla', async () => {
    const sol = {
      idSolicitud: 'd65db52c-5482-4d81-9cfd-e6910e41619b',
      consecutivo: 'MNT-2026-0002',
      estado: 'CERRADA_SIN_RESPUESTA',
      resultadoConformidad: 'SIN_RESPUESTA',
      origenRadicacion: 'PORTAL_PUBLICO',
      solicitanteNombre: 'Juan Perez',
      solicitanteEmail: 'juan.perez@esap.edu.co',
      descripcion: 'Luminaria fundida',
      trabajoRealizado: 'Reemplazo de tubo LED',
      asignaciones: [],
      calificacionServicio: null,
    };
    const { svc, getSolicitud } = crearServicioConSolicitud(sol);
    const token = generarTokenCalificacionPublica(sol.idSolicitud, sol.solicitanteEmail);

    const res = await svc.registrarCalificacionPublica({
      token,
      calificacionServicio: 4,
      observacionesConformidad: 'Quedó funcionando bien.',
    });

    expect(res.ok).toBe(true);
    expect(getSolicitud().estado).toBe('CERRADA_SIN_RESPUESTA');
    expect(getSolicitud().calificacionServicio).toBe(4);
  });

  it('genera enlace público solo para solicitudes externas (PORTAL_PUBLICO) y mantiene enlace interno para INTERNO', () => {
    const { svc } = crearServicioConSolicitud({});

    const urlExterna = (svc as any).urlCalificacionPublicaSiAplica({
      idSolicitud: 'sol-ext-1',
      origenRadicacion: 'PORTAL_PUBLICO',
      usuarioSolicitanteId: 'user-123',
      solicitanteEmail: 'externo@esap.edu.co',
    });
    expect(urlExterna).toContain('/calificar-solicitud-mantenimiento?token=');

    const urlInterna = (svc as any).urlCalificacionPublicaSiAplica({
      idSolicitud: 'sol-int-1',
      origenRadicacion: 'INTERNO',
      usuarioSolicitanteId: 'user-123',
      solicitanteEmail: 'interno@esap.edu.co',
    });
    expect(urlInterna).toBeNull();
  });

  it('rechaza token expirado con 410 Gone', async () => {
    const { svc } = crearServicioConSolicitud({});
    const tokenExp = generarTokenCalificacionPublica('sol-1', 'a@esap.edu.co', -1);
    const spyNow = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 120_000);
    await expect(svc.obtenerResumenCalificacionPublica(tokenExp)).rejects.toThrow(GoneException);
    spyNow.mockRestore();
  });
});
