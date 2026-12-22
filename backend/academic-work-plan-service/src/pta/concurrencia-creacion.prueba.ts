/**
 * Crear el PTA de un mismo docente y periodo varias veces A LA VEZ, con PostgreSQL REAL y
 * conexiones distintas. CONFIRMA datos: exige una base aislada `pa_concurrencia_*`.
 *
 *   createdb -T esap_db pa_concurrencia_pta
 *   DB_NAME=pa_concurrencia_pta npx jest -c test/concurrencia.jest.cjs concurrencia-creacion
 */
import { DataSource } from 'typeorm';
import { conexionDePrueba, montarDocente, servicioPta, USUARIO } from '../../test/pta-periodos.fixture';
import * as interoperabilidad from './interoperabilidad';

const BASE = process.env.DB_NAME ?? '';
if (!BASE.startsWith('pa_concurrencia_')) throw new Error('Esta prueba confirma datos: use una base pa_concurrencia_*.');

describe('creación simultánea del PTA', () => {
  let ds: DataSource;
  const yo = { userId: USUARIO, allowedComponents: [], permissions: new Set() } as any;
  const crear = (periodo: string, clave?: string) =>
    servicioPta(ds).savePTA({ docente_id: USUARIO, periodo, _clave_creacion: clave }, yo);
  const cuantos = async () => (await ds.query(
    `SELECT periodo, COUNT(*)::int AS n FROM academic_work_plan."PlanTrabajoAcademico" WHERE "docenteId" LIKE 'docente-qa-%' GROUP BY 1 ORDER BY 1`));
  const historial = async () => (await ds.query(
    `SELECT COUNT(*)::int AS n FROM academic_work_plan."HistorialEstadoPTA" WHERE "ptaId" IN
      (SELECT id FROM academic_work_plan."PlanTrabajoAcademico" WHERE "docenteId" LIKE 'docente-qa-%')`))[0].n;

  beforeAll(async () => {
    jest.spyOn(interoperabilidad, 'habilitadaLocal').mockResolvedValue(false);
    ds = await new DataSource(conexionDePrueba({ extra: { max: 20 } })).initialize();
    if (!(await ds.query(`SELECT 1 FROM auth."user" WHERE id_user = $1`, [USUARIO])).length) await montarDocente(ds);
  }, 60000);
  beforeEach(() => ds.query(`DELETE FROM academic_work_plan."PlanTrabajoAcademico" WHERE "docenteId" LIKE 'docente-qa-%'`));
  afterAll(async () => { await ds?.destroy(); });

  it('el mismo formulario enviado 8 veces a la vez crea UN PTA y todas reciben el mismo (5 rondas)', async () => {
    for (let ronda = 0; ronda < 5; ronda++) {
      await ds.query(`DELETE FROM academic_work_plan."PlanTrabajoAcademico" WHERE "docenteId" LIKE 'docente-qa-%'`);
      const r = await Promise.all(Array.from({ length: 8 }, () => crear('2049-1', `ronda-numero-${ronda}`)));
      expect(new Set(r.map((p: any) => p.id)).size).toBe(1);
      expect(await cuantos()).toEqual([{ periodo: '2049-1', n: 1 }]);
      expect(await historial()).toBe(1);
    }
  }, 60000);

  it('dos formularios distintos del mismo periodo: uno crea, el otro recibe 409', async () => {
    const r = await Promise.allSettled([crear('2049-1', 'pestana-uno-1'), crear('2049-1', 'pestana-dos-2')]);
    expect(r.map((x) => x.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((r.find((x) => x.status === 'rejected') as any).reason.status).toBe(409);
    expect(await cuantos()).toEqual([{ periodo: '2049-1', n: 1 }]);
  });

  it('periodos distintos a la vez: se crean los dos, sin estorbarse', async () => {
    await Promise.all([crear('2049-1', 'pestana-uno-1'), crear('2049-INT', 'pestana-dos-2')]);
    expect(await cuantos()).toEqual([{ periodo: '2049-1', n: 1 }, { periodo: '2049-INT', n: 1 }]);
  });
});
