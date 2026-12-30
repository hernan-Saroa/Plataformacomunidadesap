import { BadRequestException, ConflictException } from '@nestjs/common';
import { PessimisticLockTransactionRequiredError } from 'typeorm';

import {
  fechaLarga,
  mensajeSugeridoSolicitudRp,
  separarCorreos,
  textoAvisoInicio,
  textoSolicitudRp,
} from './correos-rp';
import { RegistroPresupuestalService } from './registro-presupuestal.service';

describe('Correos de la 8.3 (lote QA #8, EFDS-1163)', () => {
  describe('separarCorreos', () => {
    it('acepta varios separados por coma, punto y coma o espacios, sin repetir', () => {
      expect(separarCorreos('Presupuesto@esap.edu.co; otro@esap.edu.co ,presupuesto@esap.edu.co', 'Para')).toEqual([
        'presupuesto@esap.edu.co',
        'otro@esap.edu.co',
      ]);
    });

    it('vacío es una lista vacía', () => {
      expect(separarCorreos('', 'Para')).toEqual([]);
      expect(separarCorreos(undefined, 'Para')).toEqual([]);
    });

    it('dice cuál no es un correo', () => {
      expect(() => separarCorreos('bien@esap.edu.co, mal', 'Para')).toThrow(/«mal» no es un correo válido/);
    });
  });

  it('el mensaje propuesto para Presupuesto nombra el contrato, el valor y el contratista', () => {
    const texto = mensajeSugeridoSolicitudRp({
      contrato: 'CTO-045-2026',
      objeto: 'Prestar servicios profesionales',
      radicado: 'CTO-2026-0012',
      contratista: 'Ana Pérez',
      valor: 45000000,
    });
    expect(texto).toContain('registro presupuestal del contrato CTO-045-2026');
    expect(texto).toContain('$ 45.000.000');
    expect(texto).toContain('Contratista: Ana Pérez.');
    expect(texto).toContain('Proceso: CTO-2026-0012.');
  });

  it('la solicitud lleva el mensaje de quien envía y dice lo que no cupo', () => {
    const { titulo, mensaje } = textoSolicitudRp({
      contrato: 'CTO-045-2026',
      mensaje: 'Por favor expedir el RP.',
      adjuntos: ['minuta.pdf'],
      fuera: ['anexo-grande.pdf'],
    });
    expect(titulo).toBe('Solicitud de registro presupuestal · contrato CTO-045-2026');
    expect(mensaje).toContain('Por favor expedir el RP.');
    expect(mensaje).toContain('Adjuntos: minuta.pdf.');
    expect(mensaje).toContain('No cupieron en el correo');
  });

  it('el aviso de inicio dice la fecha en palabras', () => {
    const { titulo, mensaje } = textoAvisoInicio({
      contrato: 'CTO-045-2026',
      objeto: null,
      radicado: null,
      contratista: 'Ana Pérez',
      valor: null,
      fechaInicio: '2027-01-15',
      mensaje: null,
    });
    expect(titulo).toBe('Inicio del contrato CTO-045-2026');
    expect(mensaje).toContain('es el 15 de enero de 2027');
    expect(fechaLarga('2026-12-01')).toBe('1 de diciembre de 2026');
  });

  describe('envíos del servicio', () => {
    function armar(modalidad: string, estadoContrato = 'PERFECCIONADO') {
      const correoConAdjuntos = jest.fn(async (para: string, ..._resto: unknown[]) => para !== 'falla@esap.edu.co');
      const save = jest.fn(async (x: unknown) => x);
      const contrato = {
        numero: 'CTO-045-2026',
        objeto: 'Servicios',
        contratistaNombre: 'Ana',
        valor: 10,
        estado: estadoContrato,
      };
      // Como TypeORM: fuera de una transacción, pedir el bloqueo revienta la consulta.
      const createQueryBuilder = () => {
        let bloqueada = false;
        const consulta = {
          where: () => consulta,
          andWhere: () => consulta,
          setLock: () => {
            bloqueada = true;
            return consulta;
          },
          getOne: async () => {
            if (bloqueada) throw new PessimisticLockTransactionRequiredError();
            return contrato;
          },
        };
        return consulta;
      };
      const getRepository = () => ({
        findOne: async () => ({ id: 'p1', radicado: 'CTO-2026-0012', modalidad }),
        save,
        create: (x: unknown) => x,
        createQueryBuilder,
      });
      const dataSource: any = { manager: { getRepository }, getRepository };
      const servicio = new RegistroPresupuestalService(dataSource, {} as any, {} as any, {} as any);
      (servicio as any).campana = { correoConAdjuntos };
      jest.spyOn(servicio, 'estado').mockResolvedValue({} as any);
      return { servicio, correoConAdjuntos, save };
    }

    const acceso = { userName: 'gestor@esap.edu.co', userId: 'u1' } as any;

    it('el aviso de inicio sale aparte a cada destinatario y queda en el historial', async () => {
      const { servicio, correoConAdjuntos, save } = armar('CONTRATACION_DIRECTA_PN');
      const r = await servicio.avisarInicio(
        'p1',
        { publicador: 'hernan@esap.edu.co', contratista: 'ana@correo.com', otros: 'falla@esap.edu.co', fechaInicio: '2027-01-15' },
        acceso,
      );
      expect(correoConAdjuntos).toHaveBeenCalledTimes(3);
      expect(correoConAdjuntos.mock.calls.map((c) => c[0])).toEqual([
        'hernan@esap.edu.co',
        'ana@correo.com',
        'falla@esap.edu.co',
      ]);
      expect(correoConAdjuntos.mock.calls[0][3]).toBe('contratacion_aviso_inicio_contrato');
      expect(r.envio).toMatchObject({ enviado: true, noSalio: ['falla@esap.edu.co'] });
      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({
          entidad: 'rp_correo_publicador',
          accion: 'NOTIFICAR',
          detalle: expect.objectContaining({ fechaInicio: '2027-01-15', publicador: ['hernan@esap.edu.co'] }),
        }),
      );
    });

    it('fuera de la Directa de persona natural no hay aviso al publicador', async () => {
      const { servicio, correoConAdjuntos } = armar('CONTRATACION_DIRECTA');
      await expect(
        servicio.avisarInicio('p1', { publicador: 'hernan@esap.edu.co', fechaInicio: '2027-01-15' }, acceso),
      ).rejects.toThrow(ConflictException);
      expect(correoConAdjuntos).not.toHaveBeenCalled();
    });

    it('sin las firmas del contrato no hay aviso al publicador', async () => {
      const { servicio, correoConAdjuntos } = armar('CONTRATACION_DIRECTA_PN', 'GENERADO');
      await expect(
        servicio.avisarInicio('p1', { publicador: 'hernan@esap.edu.co', fechaInicio: '2027-01-15' }, acceso),
      ).rejects.toThrow(/todavía no está suscrito/);
      expect(correoConAdjuntos).not.toHaveBeenCalled();
    });

    it('sin publicador no se envía', async () => {
      const { servicio } = armar('CONTRATACION_DIRECTA_PN');
      await expect(
        servicio.avisarInicio('p1', { publicador: ' ', fechaInicio: '2027-01-15' }, acceso),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
