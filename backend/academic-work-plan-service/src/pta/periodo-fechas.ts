import { ConflictException } from '@nestjs/common';

/**
 * Cambiar las fechas de un periodo que ya tiene programación.
 *
 * El ciclo de un grupo debe caber en las fechas de su periodo; esa regla se exigía al
 * fijar el ciclo, pero no al mover el periodo, y sus grupos podían quedar por fuera. Aquí
 * se detecta y se rechaza, diciendo cuáles: nunca se recortan ni se borran por su cuenta.
 * Los grupos sin fechas propias siguen las del periodo y no se ven afectados.
 */
interface Consultable { query(sql: string, params?: unknown[]): Promise<any> }
interface Rango { inicio: string; fin: string }

export interface GrupoFuera {
  idGrupo: string; numero: number; asignatura: string; modalidad: string; fechaInicio: string; fechaFin: string; sesiones: number;
}

const EN_EL_MENSAJE = 5;

export async function exigirProgramacionDentro(
  q: Consultable, periodo: { id: string; codigo: string }, antes: Rango, nuevo: Rango,
): Promise<void> {
  // Ampliar (o dejar igual) no saca a nadie: tampoco se bloquea por algo que ya venía mal.
  if (nuevo.inicio <= antes.inicio && nuevo.fin >= antes.fin) return;
  if (!(await q.query(`SELECT to_regclass('"academic-schedule".grupo') IS NOT NULL AS ok`))[0]?.ok) return;
  const grupos: GrupoFuera[] = await q.query(
    `SELECT g.id_grupo::text AS "idGrupo", g.numero_grupo AS numero, concat_ws(' ', a.codigo, a.nombre) AS asignatura, g.modalidad,
            to_char(COALESCE(g.fecha_inicio, g.fecha_fin), 'YYYY-MM-DD') AS "fechaInicio",
            to_char(COALESCE(g.fecha_fin, g.fecha_inicio), 'YYYY-MM-DD') AS "fechaFin",
            (SELECT COUNT(*)::int FROM "academic-schedule".franja_horaria f WHERE f.id_grupo = g.id_grupo) AS sesiones
       FROM "academic-schedule".grupo g
       LEFT JOIN academic_work_plan.asignatura a ON a.id = g.id_asignatura
      WHERE g.id_periodo_academico = $1::bigint
        AND (LEAST(g.fecha_inicio, g.fecha_fin) < $2::date OR GREATEST(g.fecha_inicio, g.fecha_fin) > $3::date)
      ORDER BY a.codigo, g.numero_grupo`,
    [periodo.id, nuevo.inicio, nuevo.fin]);
  if (!grupos.length) return;

  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  const sesiones = grupos.reduce((s, g) => s + Number(g.sesiones), 0);
  const lista = grupos.slice(0, EN_EL_MENSAJE).map((g) =>
    `grupo ${g.numero} de ${g.asignatura} (${g.modalidad}, del ${g.fechaInicio} al ${g.fechaFin}${Number(g.sesiones) ? `, ${plural(Number(g.sesiones), 'sesión', 'sesiones')}` : ''})`);
  const resto = grupos.length - lista.length;
  throw new ConflictException({
    statusCode: 409,
    code: 'PERIODO_DEJA_PROGRAMACION_FUERA',
    message: `No se cambiaron las fechas del periodo ${periodo.codigo}: con las nuevas (del ${nuevo.inicio} al ${nuevo.fin}) `
      + `${plural(grupos.length, 'grupo quedaría', 'grupos quedarían')} por fuera${sesiones ? `, con ${plural(sesiones, 'sesión', 'sesiones')} de clase` : ''}: `
      + `${lista.join('; ')}${resto > 0 ? `; y ${resto} más` : ''}. `
      + 'Elija fechas que los incluyan o ajuste antes las fechas de esos grupos en Programación Académica.',
    grupos,
  });
}
