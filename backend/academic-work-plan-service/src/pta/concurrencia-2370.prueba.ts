/**
 * EFDS-2370 — Reactivar el mismo periodo varias veces a la vez, con PostgreSQL REAL y conexiones distintas.
 *
 * No es parte de la suite normal: CONFIRMA datos, así que exige una base aislada `pa_concurrencia_*`
 * con la migración 697 aplicada:
 *
 *   createdb -T esap_db pa_concurrencia_2370
 *   DB_NAME=pa_concurrencia_2370 npx jest -c test/concurrencia.jest.cjs
 */
import { DataSource } from 'typeorm';
import { reactivarPeriodo } from './periodo-reactivacion';

const BASE = process.env.DB_NAME ?? '';
if (!BASE.startsWith('pa_concurrencia_')) throw new Error('Esta prueba confirma datos: use una base pa_concurrencia_*.');
const PERIODO = 'academic_work_plan.periodo_academico';
const soporte = { nombre: 'soporte.pdf', contenido: Buffer.from('%PDF-1.4 prueba') };

describe('EFDS-2370 :: reactivaciones simultáneas', () => {
  let ds: DataSource;
  let id: string;
  beforeAll(async () => {
    ds = await new DataSource({ type: 'postgres', host: process.env.DB_HOST ?? 'localhost', port: Number(process.env.DB_PORT ?? 55432),
      username: process.env.DB_USER ?? 'postgres', password: process.env.DB_PASS ?? 'postgres', database: BASE, extra: { max: 10 } }).initialize();
    await ds.query(`DELETE FROM ${PERIODO} WHERE codigo = '2050-2'`);
    id = String((await ds.query(`INSERT INTO ${PERIODO} (codigo, anio, semestre, fecha_inicio, fecha_fin, estado)
      VALUES ('2050-2', 2050, 2, '2050-08-01', '2050-12-10', 'cerrado') RETURNING id`))[0].id);
  });
  afterAll(async () => { await ds?.destroy(); });
  const registros = async () =>
    Number((await ds.query(`SELECT COUNT(*) AS n FROM academic_work_plan.periodo_reactivacion WHERE id_periodo_academico = $1::bigint`, [id]))[0].n);
  const estado = async () => (await ds.query(`SELECT estado FROM ${PERIODO} WHERE id = $1::bigint`, [id]))[0].estado;

  it('de 8 solicitudes simultáneas entra una; las demás reciben 409 y no dejan registro (5 rondas)', async () => {
    for (let ronda = 1; ronda <= 5; ronda++) {
      await ds.query(`UPDATE ${PERIODO} SET estado = 'cerrado' WHERE id = $1::bigint`, [id]);
      const r = await Promise.allSettled(Array.from({ length: 8 }, (_, i) =>
        reactivarPeriodo(ds.manager, { id, idUser: `prueba-${i}`, justificacion: `Solicitud simultánea ${i}`, soporte })));
      expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      expect(r.filter((x) => x.status === 'rejected').map((x: any) => x.reason?.status)).toEqual(Array(7).fill(409));
      expect(await registros()).toBe(ronda);
      expect(await estado()).toBe('planeacion');
    }
  });
});
