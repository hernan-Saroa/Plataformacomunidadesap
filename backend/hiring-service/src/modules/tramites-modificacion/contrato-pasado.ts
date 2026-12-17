import type { AlcanceContratoPasado } from '../../entities/documento-requerido.entity';
import type { TipoCampoContratoPasado } from '../../entities/tramite-modificacion.entity';

/**
 * Contratos pasados (156): los firmados antes de la plataforma.
 *
 * Su modificación o su liquidación es una notificación: no hay proceso que
 * cambiar. Lo que se pide para radicarla —datos y documentos— se configura, y
 * estas reglas son las que comparten los dos trámites.
 */

export type TramiteConContratoPasado = 'MODIFICACION' | 'LIQUIDACION';

export interface CampoPasado {
  codigo: string;
  etiqueta: string;
  tipo: TipoCampoContratoPasado;
  obligatorio: boolean;
  enModificacion: boolean;
  enLiquidacion: boolean;
  activo: boolean;
}

/** Los campos activos que se piden en ese trámite. */
export function camposPara<T extends CampoPasado>(campos: T[], tramite: TramiteConContratoPasado): T[] {
  return campos.filter((c) => c.activo && (tramite === 'MODIFICACION' ? c.enModificacion : c.enLiquidacion));
}

/** Si un documento de la 9.5 o la 10.2 se le pide a ese contrato. */
export function seLePide(alcance: AlcanceContratoPasado | null | undefined, pasado: boolean): boolean {
  const a = alcance ?? 'AMBOS';
  return a === 'AMBOS' || (pasado ? a === 'PASADO' : a === 'PLATAFORMA');
}

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Limpia lo que llegó contra los campos del trámite: guarda solo lo que se
 * pide, en el tipo de cada campo, y dice qué falta o qué no es válido.
 */
export function validarDatosPasado(
  campos: CampoPasado[],
  llegaron: Record<string, unknown> | null | undefined,
): { datos: Record<string, string | number>; problemas: string[] } {
  const datos: Record<string, string | number> = {};
  const problemas: string[] = [];
  const entrada = llegaron ?? {};

  for (const campo of campos) {
    const bruto = entrada[campo.codigo];
    const texto = bruto === null || bruto === undefined ? '' : String(bruto).trim();
    if (!texto) {
      if (campo.obligatorio) problemas.push(`Falta ${campo.etiqueta.toLowerCase()}`);
      continue;
    }
    switch (campo.tipo) {
      case 'NUMERO':
      case 'MONEDA': {
        const n = Number(texto.replace(/\s/g, ''));
        if (!Number.isFinite(n) || n < 0) problemas.push(`${campo.etiqueta} debe ser un número`);
        else datos[campo.codigo] = n;
        break;
      }
      case 'FECHA':
        if (!FECHA.test(texto) || Number.isNaN(Date.parse(texto))) problemas.push(`${campo.etiqueta} debe ser una fecha`);
        else datos[campo.codigo] = texto;
        break;
      case 'ENLACE':
        if (!/^https?:\/\/\S+$/i.test(texto)) problemas.push(`${campo.etiqueta} debe ser un enlace (http o https)`);
        else datos[campo.codigo] = texto.slice(0, 1000);
        break;
      default:
        datos[campo.codigo] = texto.slice(0, campo.tipo === 'PARRAFO' ? 4000 : 500);
    }
  }
  const problemaDeFechas = fechasFueraDeOrden(campos, datos);
  if (problemaDeFechas) problemas.push(problemaDeFechas);
  return { datos, problemas };
}

/**
 * Un contrato no termina antes de firmarse. Los dos campos son de la siembra
 * de la 156 y su código no cambia; si uno está apagado o vacío no hay nada que
 * comparar. Las fechas van como AAAA-MM-DD, así que se comparan como texto.
 */
function fechasFueraDeOrden(campos: CampoPasado[], datos: Record<string, string | number>): string | null {
  const firma = datos.fecha_suscripcion;
  const fin = datos.fecha_terminacion;
  if (typeof firma !== 'string' || typeof fin !== 'string' || fin >= firma) return null;
  const etiqueta = (codigo: string) => campos.find((c) => c.codigo === codigo)?.etiqueta.toLowerCase() ?? codigo;
  return `La ${etiqueta('fecha_terminacion')} no puede ser anterior a la ${etiqueta('fecha_suscripcion')}`;
}

/** minúsculas, sin tildes y con guiones bajos: el código de un campo nuevo. */
export function codigoDeCampo(etiqueta: string): string {
  return etiqueta
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}
