import { getApiGatewayBaseUrl } from '../../../config/environment';
import { invalidarProgramacion } from '../actualizacionProgramacion';

export interface PeriodoPlataforma {
  idPeriodo: string;
  modelo: 'plataforma';
  codigo: string;
  anio: number;
  semestre: 1 | 2 | null;
  fechaInicio: string;
  fechaFin: string;
  estadoPlataforma: 'planeacion' | 'concertacion' | 'en_curso' | 'cerrado';
  programacion: { estado: 'abierta' | 'cerrada'; cerradaEn: string | null };
  programable: boolean;
  esActivo: boolean;
  /** En curso a la vez que el principal (EFDS-2346). */
  esExtraordinario?: boolean;
  motivoExtraordinario?: string | null;
}

export interface PeriodoLegado {
  idPeriodo: string;
  modelo: 'legado';
  codigo: string;
  nombre: string;
  tipo: 'periodo_regular' | 'creditos_virtual' | 'interperiodo';
  estado: 'planeacion' | 'activo' | 'cerrado';
  motivo: string;
}

export type PeriodoVista = PeriodoPlataforma | PeriodoLegado;

export interface RespuestaPeriodos {
  periodos: PeriodoPlataforma[];
  legado: PeriodoLegado[];
  permisos: { crear: boolean; activar: boolean; cerrarProgramacion: boolean; importar: boolean; activarExtraordinario?: boolean };
}

export interface ImpactoActivacion {
  codigo: string;
  yaActivo: string | null;
  ptasATerminar: number | null;
  porPeriodo: { codigo: string; ptas: number }[];
  periodosACerrar: string[];
  periodosAPlaneacion: string[];
  advertencia: string | null;
}

export interface ResultadoImportacion {
  success: boolean;
  dry_run: boolean;
  periodo: string;
  blocked_reason?: string;
  carga?: {
    asignaturas?: ConteoImportacion;
    programas?: ConteoImportacion;
    ofertas_cetap_programa?: ConteoImportacion;
  };
  ofertas?: {
    por_crear: number;
    ya_existentes: number;
    rechazadas: number;
    detalle: { codigo_cetap: string; nombre_cetap: string; codigo_programa: string; nombre_programa: string; estado: 'por_crear' | 'ya_existente' | 'rechazada'; motivo?: string }[];
  };
  resumen_periodo?: { programas: number; asignaturas: number; cetaps: number; ofertas: number };
  advertencias?: string[];
  errores?: string[];
  relaciones_cruzadas?: { codigo_programa: string; errores: string[] }[];
}

interface ConteoImportacion { creados: number; actualizados: number; omitidos: number; sin_cambios?: number; rechazadas?: number }

export class ErrorImportacion extends Error {
  constructor(message: string, readonly errores: string[]) { super(message); }
}

async function peticion<T>(ruta: string, init: RequestInit = {}, permitirResultadoInvalido = false): Promise<T> {
  const res = await fetch(`${getApiGatewayBaseUrl()}${ruta}`, {
    credentials: 'include',
    ...init,
    headers: init.body instanceof FormData ? init.headers : { 'Content-Type': 'application/json', ...init.headers },
  });
  let cuerpo: any = null;
  try { cuerpo = await res.json(); } catch { /* 204 o respuesta sin JSON */ }
  if (!res.ok || (!permitirResultadoInvalido && cuerpo?.success === false)) {
    const mensaje = cuerpo?.message ?? cuerpo?.error ?? cuerpo?.errores?.join('; ');
    if (Array.isArray(cuerpo?.errors)) throw new ErrorImportacion(String(mensaje || `La solicitud falló (${res.status}).`), cuerpo.errors.map(String));
    // El código HTTP viaja en el error: un 403 aquí distingue «este perfil no programa» (jefatura) de una falla.
    throw Object.assign(new Error(Array.isArray(mensaje) ? mensaje.join('; ') : mensaje || `La solicitud falló (${res.status}).`), { status: res.status });
  }
  return (cuerpo?.data ?? cuerpo) as T;
}

const BASE = '/programacion-academica/api/v1/periodos';
const PTA = '/pta/api/v1/periodos-academicos';

export const getPeriodos = () => peticion<RespuestaPeriodos>(BASE);

export async function crearPeriodoPlataforma(datos: {
  anio: number; semestre?: 1 | 2; tipo?: 'personalizado'; codigo?: string; nombre?: string; fechaInicio: string; fechaFin: string;
}): Promise<unknown> {
  const creado = await peticion(PTA, { method: 'POST', body: JSON.stringify(datos) });
  invalidarProgramacion('periodos', 'programacion');
  return creado;
}

/** Qué se borraría al eliminar el periodo y si se puede (nunca el en curso ni uno con PTA). */
export interface ImpactoEliminacion {
  id: string; codigo: string; estado: string;
  ptas: number; ofertas: number; cetaps: number; grupos: number; sesiones: number; concertaciones: number; programas: number;
  eliminable: boolean; motivo: string | null;
}

export const getImpactoEliminacion = (idPeriodo: string) =>
  peticion<ImpactoEliminacion>(`${PTA}/${encodeURIComponent(idPeriodo)}/impacto-eliminacion`);

export async function eliminarPeriodoPlataforma(idPeriodo: string): Promise<void> {
  await peticion(`${PTA}/${encodeURIComponent(idPeriodo)}`, { method: 'DELETE' });
  invalidarProgramacion('periodos', 'programacion', 'catalogo');
}

export const getImpactoActivacion = (idPeriodo: string) =>
  peticion<ImpactoActivacion>(`${PTA}/${encodeURIComponent(idPeriodo)}/impacto-activacion`);

export async function activarPeriodoPlataforma(idPeriodo: string): Promise<void> {
  await peticion(`${PTA}/${encodeURIComponent(idPeriodo)}`, {
    method: 'PATCH', body: JSON.stringify({ estado: 'en_curso' }),
  });
  invalidarProgramacion('periodos', 'programacion');
}

/** Pone el periodo en curso a la vez que el principal: no cierra otros periodos ni termina ningún PTA (EFDS-2346). */
export async function activarPeriodoExtraordinario(idPeriodo: string, motivo: string): Promise<void> {
  await peticion(`${PTA}/${encodeURIComponent(idPeriodo)}/activar-extraordinario`, { method: 'POST', body: JSON.stringify({ motivo: motivo.trim() }) });
  invalidarProgramacion('periodos', 'programacion');
}

export async function cerrarPeriodoPlataforma(idPeriodo: string): Promise<void> {
  await peticion(`${PTA}/${encodeURIComponent(idPeriodo)}/cerrar`, { method: 'POST' });
  invalidarProgramacion('periodos', 'programacion');
}

/** Una reactivación de un periodo cerrado (EFDS-2370). El soporte se descarga aparte. */
export interface Reactivacion {
  id: string; idPeriodo: string | null; codigo: string; estadoAnterior: string; estadoResultante: string;
  justificacion: string; soporteNombre: string; soporteBytes: number; usuarioNombre: string | null; creadoEn: string;
}
export const SOPORTE_MAX_MB = 10;
export const JUSTIFICACION_MIN = 10;

export const getReactivaciones = () => peticion<Reactivacion[]>(`${PTA}/reactivaciones`);

/** Devuelve un periodo cerrado a planeación. Quién lo hace lo toma el servidor de la sesión. */
export async function reactivarPeriodoPlataforma(idPeriodo: string, justificacion: string, soporte: File): Promise<void> {
  const form = new FormData();
  form.append('justificacion', justificacion.trim());
  form.append('confirmar', 'true');
  form.append('soporte', soporte);
  await peticion(`${PTA}/${encodeURIComponent(idPeriodo)}/reactivar`, { method: 'POST', body: form });
  invalidarProgramacion('periodos', 'programacion');
}

export async function descargarSoporteReactivacion(id: string): Promise<Blob> {
  const res = await fetch(`${getApiGatewayBaseUrl()}${PTA}/reactivaciones/${encodeURIComponent(id)}/soporte`, { credentials: 'include' });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || 'No se pudo descargar el soporte.');
  return res.blob();
}

export async function importarAsignaturas(
  codigo: string, archivo: File, dryRun: boolean,
): Promise<ResultadoImportacion> {
  const form = new FormData();
  form.append('file', archivo);
  const query = new URLSearchParams({ periodo_codigo: codigo, dry_run: String(dryRun) });
  const resultado = await peticion<ResultadoImportacion>(
    `/pta/api/v1/asignaturas-import/upload?${query}`, { method: 'POST', body: form }, true,
  );
  if (!dryRun && resultado.success) invalidarProgramacion('catalogo', 'programacion', 'periodos');
  return resultado;
}
