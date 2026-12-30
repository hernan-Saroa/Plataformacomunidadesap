import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { Alcance } from '../../auth/alcance';
import { PuedeGuard } from '../../auth/puede.guard';
import { AuditoriaController } from '../documentos/auditoria.controller';
import { sinLoReservado } from './reserva-legal';

/**
 * Criterio de EFDS-1182 (RF-INC-03): «dado un caso de presunto incumplimiento,
 * cuando alguien sin la atribución intenta consultarlo, entonces el sistema le
 * niega el acceso; y cuando lo consulta quien sí la tiene, entonces el sistema
 * deja constancia de quién lo hizo».
 *
 * Son las dos mitades de la reserva legal y se prueban por separado porque las
 * resuelven dos piezas distintas: el bloqueo lo hace el guard antes de llegar
 * al servicio, y la constancia la deja el servicio al responder.
 *
 * La atribución es `ver` en el trámite INC.1, siempre expresa: ni ver la
 * ejecución del contrato ni ver todo el módulo abren el incumplimiento.
 */

/** El contexto mínimo que PuedeGuard lee: el handler, la clase y el usuario. */
function contextoCon(user: unknown): ExecutionContext {
  return {
    getHandler: () => function estado() {},
    getClass: () => class IncumplimientoController {},
    switchToHttp: () => ({ getRequest: () => ({ user, params: {} }) }),
  } as unknown as ExecutionContext;
}

const alcance = (accion: Alcance['accion'], lugar: { etapa?: number; tramite?: string } = {}): Alcance => ({
  accion,
  etapa: lugar.etapa ?? null,
  numeral: null,
  tramite: lugar.tramite ?? null,
});

/**
 * Un guard que exige ver el INC.1, como el GET del incumplimiento, con los
 * alcances que se le den al usuario.
 */
function guardCon(alcances: Alcance[]): PuedeGuard {
  const reflector = {
    getAllAndOverride: () => ({ accion: 'ver', destino: 'INC.1' }),
  } as unknown as Reflector;
  return new PuedeGuard(
    reflector,
    { deRoles: async () => alcances } as any,
    { alguno: async () => false } as any,
  );
}

const USUARIO = { roles: ['CUALQUIERA'] };

/**
 * Un EntityManager de mentira que recuerda lo que se guardó.
 *
 * El proceso existe y no tiene contrato, que es el camino más corto hasta la
 * respuesta: la constancia se escribe antes de mirar si hay casos, así que
 * este escenario basta para comprobar que queda anotada. `guardadas` recoge
 * las filas de trazabilidad, que es lo único que estas pruebas leen.
 */
function managerDePrueba() {
  const guardadas: any[] = [];

  const em = {
    create: (_entidad: unknown, datos: any) => datos,
    save: async (fila: any) => {
      guardadas.push(fila);
      return fila;
    },
    query: async () => [],
    getRepository: () => ({
      // El proceso existe: si no, el servicio corta con NotFound y nunca se
      // llegaría a la constancia que se quiere verificar.
      findOne: async () => ({ id: 'proceso-1' }),
      find: async () => [],
      findByIds: async () => [],
      // Sin contrato asociado; el servicio responde temprano y sin casos.
      createQueryBuilder: () => ({
        where: () => ({
          andWhere: () => ({
            orderBy: () => ({ getOne: async () => null }),
          }),
        }),
      }),
    }),
  };

  return { guardadas, em };
}

describe('reserva legal del caso de incumplimiento', () => {
  describe('sin la atribución, el acceso se bloquea', () => {
    it('un usuario sin alcance no pasa del guard', async () => {
      await expect(guardCon([]).canActivate(contextoCon(USUARIO))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('ver toda la ejecución del contrato no abre el caso', async () => {
      // El incumplimiento no cuelga de la etapa 9: quien vigila el contrato no
      // entra por eso al trámite que lo juzga.
      await expect(
        guardCon([alcance('ver', { etapa: 9 })]).canActivate(contextoCon(USUARIO)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('el trámite sancionatorio tampoco: INC.2 no es INC.1', async () => {
      await expect(
        guardCon([alcance('ver', { tramite: 'INC.2' })]).canActivate(contextoCon(USUARIO)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('sin sesión tampoco', async () => {
      await expect(guardCon([]).canActivate(contextoCon(undefined))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('el mensaje dice qué acción falta y dónde, no qué rol', async () => {
      await expect(guardCon([]).canActivate(contextoCon(USUARIO))).rejects.toThrow(
        'No tienes permiso para ver en INC.1',
      );
    });

    it('ver todo el módulo tampoco (BUG-GC-SEG-01)', async () => {
      await expect(guardCon([alcance('ver')]).canActivate(contextoCon(USUARIO))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('con la atribución expresa sí pasa', async () => {
      await expect(
        guardCon([alcance('ver', { tramite: 'INC.1' })]).canActivate(contextoCon(USUARIO)),
      ).resolves.toBe(true);
    });

    it('reportar el caso también deja verlo', async () => {
      // Editar implica ver: el supervisor que lo reporta sigue su caso.
      await expect(
        guardCon([alcance('editar', { tramite: 'INC.1' })]).canActivate(contextoCon(USUARIO)),
      ).resolves.toBe(true);
    });
  });

  /**
   * La otra mitad: el acceso legítimo deja rastro.
   *
   * En materia sujeta a reserva importa saber quién miró, no solo quién
   * escribió, así que la constancia se comprueba sobre la consulta y no sobre
   * el reporte.
   */
  describe('con la atribución, el acceso queda registrado', () => {
    it('consultar el bloque anota CONSULTAR con el usuario', async () => {
      const { guardadas, em } = managerDePrueba();

      const { IncumplimientoService } = await import('./incumplimiento.service');
      const servicio = new IncumplimientoService({ manager: em } as any, {} as any);

      await servicio.estado('proceso-1', {
        userId: 'u-1',
        userName: 'Ana Auditora',
        roles: ['REVISOR_CONTRATACION'],
      } as any);

      const consulta = guardadas.find((t) => t.accion === 'CONSULTAR');

      expect(consulta).toBeDefined();
      expect(consulta.entidad).toBe('caso_incumplimiento');
      expect(consulta.usuarioNombre).toBe('Ana Auditora');
      expect(consulta.usuarioId).toBe('u-1');
    });

    it('se anota aunque el proceso no tenga casos', async () => {
      // El acceso al módulo ya es el hecho auditable: si solo se anotara
      // habiendo casos, quien mira un expediente limpio no dejaría rastro y la
      // bitácora no serviría para saber quién estuvo buscando.
      const { guardadas, em } = managerDePrueba();

      const { IncumplimientoService } = await import('./incumplimiento.service');
      const servicio = new IncumplimientoService({ manager: em } as any, {} as any);

      const estado = await servicio.estado('proceso-sin-casos', {
        userId: 'u-2',
        userName: 'Beto Revisor',
        roles: ['REVISOR_CONTRATACION'],
      } as any);

      expect(estado.casos).toEqual([]);
      expect(guardadas.filter((t) => t.accion === 'CONSULTAR')).toHaveLength(1);
    });
  });
});

/**
 * BUG-GC-SEG-02: los documentos del caso viven en el expediente del proceso, y
 * por ahí llegaban a quien no tenía permiso sobre el trámite.
 */
describe('lo reservado fuera del módulo de incumplimiento', () => {
  const con = (...lugares: string[]) =>
    ({ puedeEn: async (_a: unknown, _accion: string, destino: string) => lugares.includes(destino) }) as any;
  const documentos = [{ id: 'pliego' }, { id: 'resolucion' }];
  const acceso = { userId: 'u', userName: 'abogado', roles: ['ABOGADO_ESTRUCTURADOR'] };

  it('sin el permiso, los documentos del caso no aparecen', async () => {
    const em = { query: async () => [{ id: 'resolucion' }] } as any;
    await expect(sinLoReservado(em, con(), 'p', acceso, documentos)).resolves.toEqual([{ id: 'pliego' }]);
  });

  it('con el reporte o con el trámite, aparecen todos', async () => {
    const em = { query: async () => [{ id: 'resolucion' }] } as any;
    await expect(sinLoReservado(em, con('INC.1'), 'p', acceso, documentos)).resolves.toHaveLength(2);
    await expect(sinLoReservado(em, con('INC.2'), 'p', acceso, documentos)).resolves.toHaveLength(2);
  });

  it('si no se puede saber qué está reservado, no se entrega nada', async () => {
    const em = { query: async () => Promise.reject(new Error('caída')) } as any;
    await expect(sinLoReservado(em, con(), 'p', acceso, documentos)).rejects.toThrow('caída');
  });

  describe('la consulta de auditoría', () => {
    const traza = [{ entidad: 'cdp' }, { entidad: 'caso_incumplimiento' }, { entidad: 'tramite_sancionatorio' }];
    const consultar = (alcance: any) => {
      const query = async (sql: string) => {
        if (sql.includes('audiencias_sancionatorias')) return [{ id: 'resolucion' }];
        if (sql.includes('FROM hiring.documentos d')) return documentos;
        if (sql.includes('FROM hiring.trazabilidad')) return traza;
        if (sql.includes('count(*)')) return [{ total: 1 }];
        return [];
      };
      const manager = { query, save: async (x: unknown) => x, create: (_e: unknown, x: unknown) => x };
      return new AuditoriaController({ manager } as any, alcance).consultar('p', { user: { roles: ['X'] } });
    };

    it('sin el permiso da el conteo, pero ni documentos ni historial del caso', async () => {
      const r = await consultar(con());
      expect(r.casosIncumplimiento).toBe(1);
      expect(r.documentos).toEqual([{ id: 'pliego' }]);
      expect(r.trazabilidad).toEqual([{ entidad: 'cdp' }]);
    });

    it('con el permiso lo da todo', async () => {
      const r = await consultar(con('INC.1'));
      expect(r.documentos).toHaveLength(2);
      expect(r.trazabilidad).toHaveLength(3);
    });
  });
});
