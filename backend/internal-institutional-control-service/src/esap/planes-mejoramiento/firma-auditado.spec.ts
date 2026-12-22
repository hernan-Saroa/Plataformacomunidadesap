import { BadGatewayException, BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PlanMejoramientoEstado } from './entities/plan-mejoramiento.entity';
import { anulaFirmaAuditado, contextoFirmaPlan, esperaFirmaAuditado, huellaPlan } from './firma-auditado';
import { FirmaOtpClient } from './firma-otp.client';
import { PlanesMejoramientoService } from './planes-mejoramiento.service';

const ID = '16380000-0000-4000-8000-000000000001';
const planBase = (extra: object = {}): any => ({
  id: ID,
  auditoriaId: 'aud-1',
  codigo: 'PM-2026-001',
  titulo: 'Plan',
  objetivos: ['Corregir'],
  areaResponsable: 'Financiera',
  fechaLimite: '2027-03-01',
  estado: PlanMejoramientoEstado.EN_EJECUCION,
  firmaAuditado: null,
  acciones: [
    { id: 'b', descripcion: 'Dos', tipo: 'correctiva', responsable: 'Ana', fechaInicio: '2026-12-01', fechaFin: '2027-01-01', porcentajeAvance: 0 },
    { id: 'a', descripcion: 'Una', tipo: 'correctiva', responsable: 'Ana', fechaInicio: '2026-12-01', fechaFin: '2027-01-01', porcentajeAvance: 0 },
  ],
  ...extra,
});

describe('EFDS-1638: cuándo se firma el plan', () => {
  it.each(['aprobado', 'en_ejecucion', 'completado', 'vencido'])('en %s espera la firma', (estado) => {
    expect(esperaFirmaAuditado(planBase({ estado }))).toBe(true);
    expect(anulaFirmaAuditado(estado)).toBe(false);
  });

  it.each(['borrador', 'revision', 'rechazado'])('en %s no se firma y se anula la firma anterior', (estado) => {
    expect(esperaFirmaAuditado(planBase({ estado }))).toBe(false);
    expect(anulaFirmaAuditado(estado)).toBe(true);
  });

  it('ya firmado no vuelve a pedir firma', () => {
    expect(esperaFirmaAuditado(planBase({ firmaAuditado: { nombre: 'Ana' } }))).toBe(false);
  });
});

describe('EFDS-1638: huella del plan', () => {
  it('no cambia con el avance ni con el orden de las acciones', () => {
    const avanzado = planBase();
    avanzado.acciones = [...avanzado.acciones].reverse().map((a: any) => ({ ...a, porcentajeAvance: 80 }));
    expect(huellaPlan(avanzado)).toBe(huellaPlan(planBase()));
  });

  it('cambia si cambia un compromiso', () => {
    const otro = planBase();
    otro.acciones[0].fechaFin = '2027-02-01';
    expect(huellaPlan(otro)).not.toBe(huellaPlan(planBase()));
  });

  it('el contexto tiene el formato que acepta el servicio de autenticación', () => {
    expect(contextoFirmaPlan(planBase())).toMatch(/^(paz-y-salvo|plan-mejoramiento):[0-9a-f-]{36}:[0-9a-f]{64}$/);
  });
});

describe('EFDS-1638: firmar', () => {
  const auditoria = { id: 'aud-1', responsableAreaNombre: 'Ana Torres', responsableAreaCargo: 'Directora' };
  const verificada = { id: 'OTP-1', email: 'ana@esap.edu.co', fechaFirma: '2026-12-16T15:00:00.000Z', metodo: 'OTP_EMAIL', context: '' };
  let repo: any;
  let otp: any;
  let servicio: PlanesMejoramientoService;

  beforeEach(() => {
    repo = { findOne: jest.fn().mockResolvedValue(planBase()), update: jest.fn().mockResolvedValue({ affected: 1 }) };
    otp = { solicitar: jest.fn().mockResolvedValue({ email: 'ana@esap.edu.co', expiresInSeconds: 300 }), verificar: jest.fn().mockResolvedValue(verificada) };
    servicio = Object.create(PlanesMejoramientoService.prototype);
    Object.assign(servicio, { planRepository: repo, firmaOtp: otp });
    jest.spyOn(servicio, 'registrarEvento').mockResolvedValue({} as any);
    jest.spyOn(servicio, 'findOne').mockResolvedValue(planBase());
  });

  it('guarda la evidencia completa y la deja en la línea de tiempo', async () => {
    await servicio.firmarPorAuditado(ID, auditoria, '123456', {});
    expect(otp.verificar).toHaveBeenCalledWith(contextoFirmaPlan(planBase()), '123456', {});
    expect(repo.update.mock.calls[0][1].firmaAuditado).toEqual({
      nombre: 'Ana Torres',
      cargo: 'Directora',
      correo: 'ana@esap.edu.co',
      fechaFirma: '2026-12-16T15:00:00.000Z',
      metodo: 'OTP_EMAIL',
      codigoVerificacion: 'OTP-1',
      huella: huellaPlan(planBase()),
    });
    expect(servicio.registrarEvento).toHaveBeenCalledTimes(1);
  });

  it('con código inválido no guarda nada', async () => {
    otp.verificar.mockRejectedValue(new BadRequestException('Código OTP inválido'));
    await expect(servicio.firmarPorAuditado(ID, auditoria, '000000', {})).rejects.toThrow('inválido');
    expect(repo.update).not.toHaveBeenCalled();
  });

  it('no envía código si la OCI no ha aprobado', async () => {
    repo.findOne.mockResolvedValue(planBase({ estado: PlanMejoramientoEstado.REVISION }));
    await expect(servicio.solicitarFirmaAuditado(ID, 'aud-1', {})).rejects.toThrow(BadRequestException);
    expect(otp.solicitar).not.toHaveBeenCalled();
  });

  it('no se firma dos veces, tampoco si llegan dos firmas a la vez', async () => {
    repo.update.mockResolvedValue({ affected: 0 });
    await expect(servicio.firmarPorAuditado(ID, auditoria, '123456', {})).rejects.toThrow(ConflictException);
    repo.findOne.mockResolvedValue(planBase({ firmaAuditado: { nombre: 'Ana' } }));
    await expect(servicio.solicitarFirmaAuditado(ID, 'aud-1', {})).rejects.toThrow(ConflictException);
    expect(servicio.registrarEvento).not.toHaveBeenCalled();
  });

  it('un plan de otra auditoría no se encuentra', async () => {
    repo.findOne.mockResolvedValue(null);
    await expect(servicio.firmarPorAuditado(ID, auditoria, '123456', {})).rejects.toThrow(NotFoundException);
  });
});

describe('EFDS-1638: cliente de firma', () => {
  const env = { ...process.env };
  let fetchMock: jest.SpyInstance;
  beforeEach(() => {
    delete process.env.AUTH_SERVICE_URL;
    process.env.API_GATEWAY_URL = 'http://gateway:3000';
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    process.env = { ...env };
    fetchMock.mockRestore();
  });
  const responde = (status: number, body: object) =>
    fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it('sin AUTH_SERVICE_URL va por el gateway', async () => {
    responde(200, { email: 'a@b.co', expiresInSeconds: 300 });
    await new FirmaOtpClient().solicitar('ctx', 'Firma', { authorization: 'Bearer x' });
    expect(fetchMock.mock.calls[0][0]).toBe('http://gateway:3000/auth/api/v1/signature-otp/request');
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe('Bearer x');
  });

  it('rechaza una evidencia que sea de otro documento', async () => {
    responde(200, { id: 'OTP-1', email: 'a@b.co', fechaFirma: '2026-12-16T15:00:00Z', metodo: 'OTP_EMAIL', context: 'otro' });
    await expect(new FirmaOtpClient().verificar('ctx', '123456', {})).rejects.toThrow(BadGatewayException);
  });

  it('muestra el motivo cuando el código es inválido', async () => {
    responde(400, { message: 'Código OTP inválido' });
    await expect(new FirmaOtpClient().verificar('ctx', '123456', {})).rejects.toThrow('Código OTP inválido');
  });
});
