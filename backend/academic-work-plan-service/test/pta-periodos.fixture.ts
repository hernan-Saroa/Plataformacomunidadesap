import { join } from 'path';
import { DataSource, DataSourceOptions, EntityManager } from 'typeorm';
import { AprobacionJefaturaEntity } from '../src/pta/entities/aprobacion-jefatura.entity';
import { AsignaturaEntity } from '../src/pta/entities/asignatura.entity';
import { DocenteEntity } from '../src/pta/entities/docente.entity';
import { HistorialEstadoPtaEntity } from '../src/pta/entities/historial-estado-pta.entity';
import { PlanTrabajoAcademicoEntity } from '../src/pta/entities/plan-trabajo-academico.entity';
import { ProgramaEntity } from '../src/pta/entities/programa.entity';
import { PtaComponentApprovalEntity } from '../src/pta/entities/pta-component-approval.entity';
import { PtaComponentReviewEntity } from '../src/pta/entities/pta-component-review.entity';
import { PtaConfiguracionEntity } from '../src/pta/entities/pta-configuracion.entity';
import { PtaEventoEntity } from '../src/pta/entities/pta-evento.entity';
import { PtaEvidenciaEntity } from '../src/pta/entities/pta-evidencia.entity';
import { PtaTerritorialApprovalEntity } from '../src/pta/entities/pta-territorial-approval.entity';
import { PtaTerritorialReviewEntity } from '../src/pta/entities/pta-territorial-review.entity';
import { PtaUserDataEntity } from '../src/pta/entities/pta-user-data.entity';
import { SedeEntity } from '../src/pta/entities/sede.entity';
import { SolicitudPtaEntity } from '../src/pta/entities/solicitud-pta.entity';
import { TerritorialEntity } from '../src/pta/entities/territorial.entity';
import { PtaService } from '../src/pta/pta.service';

/** Conexión de las pruebas: todo sale del entorno. Sin claves por defecto en el repositorio. */
export function conexionDePrueba(extra: Record<string, unknown> = {}): DataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 55432),
    username: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASS || process.env.DB_PASSWORD || undefined,
    database: process.env.DB_NAME || 'esap_db',
    entities: [join(__dirname, '../src/pta/entities/*.entity.ts')],
    synchronize: false,
    logging: false,
    ...extra,
  } as DataSourceOptions;
}

/** El servicio real del PTA sobre la conexión dada (sin notificaciones). */
export function servicioPta(m: EntityManager | DataSource): PtaService {
  const r = (e: any) => m.getRepository(e) as any;
  return new PtaService(
    r(PlanTrabajoAcademicoEntity), r(HistorialEstadoPtaEntity), r(PtaEvidenciaEntity), r(SolicitudPtaEntity),
    r(PtaConfiguracionEntity), r(PtaUserDataEntity), r(ProgramaEntity), r(AsignaturaEntity), r(TerritorialEntity),
    r(SedeEntity), r(DocenteEntity), r(AprobacionJefaturaEntity), r(PtaEventoEntity), r(PtaComponentApprovalEntity),
    r(PtaComponentReviewEntity), r(PtaTerritorialApprovalEntity), r(PtaTerritorialReviewEntity), {} as any);
}

export const USUARIO = '00000000-0000-4000-8000-0000000d0c01';
export const PERSONA = '00000000-0000-4000-8000-0000000d0c02';

/** Un docente sintético de planta con perfil RUND en los periodos dados, y esos periodos en el catálogo. */
export async function montarDocente(q: { query(sql: string, p?: any[]): Promise<any> }): Promise<void> {
  await q.query(`INSERT INTO auth.personas (id_person, tip_identificacion, num_identificacion, nom_largo, nom_tercero, gen_tercero)
    VALUES ($1, 'CC', '9990000001', 'DOCENTE SINTETICO QA', 'DOCENTE', 'F')`, [PERSONA]);
  await q.query(`INSERT INTO auth."user" (id_user, id_person, username, password_hash, is_active)
    VALUES ($1, $2, 'docente.sintetico@prueba.invalid', 'sin-clave', TRUE)`, [USUARIO, PERSONA]);
  await q.query(`INSERT INTO auth.user_roles (id_user, id_rol, is_active) SELECT $1, id, TRUE FROM auth.role WHERE code = 'DOCENTE'`, [USUARIO]);
  await q.query(`UPDATE academic_work_plan.periodo_academico SET estado = 'cerrado', extraordinario = FALSE WHERE estado = 'en_curso'`);
  await q.query(`INSERT INTO academic_work_plan.periodo_academico (codigo, anio, semestre, tipo, nombre, fecha_inicio, fecha_fin, estado, extraordinario, motivo_extraordinario) VALUES
    ('2049-1', 2049, 1, 'semestral', NULL, '2049-02-01', '2049-06-10', 'en_curso', FALSE, NULL),
    ('2049-INT', 2049, NULL, 'personalizado', 'Interperiodo QA', '2049-06-15', '2049-07-20', 'en_curso', TRUE, 'Cursos de prueba QA'),
    ('2049-2', 2049, 2, 'semestral', NULL, '2049-08-01', '2049-12-10', 'planeacion', FALSE, NULL),
    ('2048-2', 2048, 2, 'semestral', NULL, '2048-08-01', '2048-12-10', 'cerrado', FALSE, NULL)`);
  // Como la deja la migración 367: una vinculación por persona y periodo (la base local antigua conserva el índice previo).
  await q.query(`DROP INDEX IF EXISTS academic_work_plan."Docente_personaId_key"`);
  for (const p of ['2048-2', '2049-1', '2049-INT', '2049-2']) {
    await q.query(`INSERT INTO academic_work_plan."Docente" (id, "personaId", "territorialId", "tipoVinculacion", dedicacion, "horasAsignables", "periodoCarga", "updatedAt")
      SELECT $2, $1, COALESCE((SELECT id FROM academic_work_plan."Territorial" LIMIT 1), 'DT-009'), 'CARRERA_003', 'TC', 800, $3, NOW()`,
      [PERSONA, `docente-qa-${p}`, p]);
  }
}
