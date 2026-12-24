import { getApiGatewayBaseUrl } from '../../../config/environment';
import { invalidarProgramacion } from '../actualizacionProgramacion';
import { pedirJson, type HorasComprometidas } from './catalogoApi';

export interface CandidatoArea {
  documento: string; nombre: string; vinculacion: string | null; perfil: string | null;
  titulos: Record<'pregrado' | 'especializacion' | 'maestria' | 'doctorado' | 'posdoctorado', string | null>;
  nucleos: { area: string; origen: 'rund' | 'puente'; texto: string }[];
  origenArea: 'rund' | 'puente'; horasProgramadas: number | null; horasImpacto: number | null; tope: number | null;
  cruce: boolean; motivos: { regla: string; mensaje: string; tipo?: 'CRUCE' | 'TOPE' | 'AREA' | 'VINCULACION' | 'SITUACION' | 'ESCALAFON'; detalle?: { diaSemana: string; horaInicio: string; horaFin: string } | null }[]; asignable: boolean;
  /** Ficha del RUND (EFDS-1372). `pensionado` siempre es nulo: el RUND no lo registra. */
  escalafon?: string | null; dedicacion?: string | null; pensionado?: null;
  /** Investigación y extensión del PTA del periodo (EFDS-1373) y lo que queda del tope. */
  horasComprometidas?: HorasComprometidas; horasDisponibles?: number | null;
  /** Docente de cátedra: hay que confirmar su disponibilidad antes de asignarlo (EFDS-1376). */
  catedra?: boolean; disponibilidadConfirmada?: { por: string | null; en: string } | null;
  /** Avisos que no bloquean, p. ej. «Sin situación administrativa registrada en el RUND». */
  avisos?: string[];
}
/** EFDS-2449: alerta redactada por el servidor cuando todos los candidatos están bloqueados. */
export interface BloqueoTotal {
  titulo: string;
  accion: string;
  motivosFrecuentes: { clave: string; cantidad: number; etiqueta: string }[];
  resumen: string;
}
export interface CandidatosArea {
  horarioPorDefinir?: boolean;
  resumen?: { total: number; asignables: number; bloqueados: number };
  aviso?: string | null;
  bloqueoTotal?: BloqueoTotal | null;
  grupo: string;
  franjas: { idFranja: string; diaSemana: string; horaInicio: string; horaFin: string; docenteActual: string | null }[];
  area: { codigo: string; nombre: string; nucleoAsignatura: string | null } | null;
  candidatos: CandidatoArea[];
  sugerido: { documento: string; nombre: string; razones: string[] } | null;
  mensaje: string | null;
}
export async function asignarMultiple(idGrupo: string, asignaciones: { documento: string; franjas: string[]; disponibilidadConfirmada?: boolean }[]) {
  const res = await fetch(`${getApiGatewayBaseUrl()}${BASE}/multiple`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idGrupo, asignaciones }) });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `No se pudo asignar (error ${res.status}).`);
  const data = (body.data ?? body) as { asignado: boolean; resultados?: { documento: string; franjas: unknown[]; avisos: string[] }[]; errores?: { documento: string; motivos: CandidatoArea['motivos'] }[] };
  if (data.asignado) invalidarProgramacion('programacion', 'horarios', 'portal-docente', 'concertacion', 'acumulado', `grupo:${idGrupo}`);
  return data;
}
const BASE = '/programacion-academica/api/v1/asignaciones';
export const getCandidatosArea = (grupo: string, franjas: string[]) => pedirJson<CandidatosArea>(`${BASE}/candidatos?grupo=${encodeURIComponent(grupo)}&franjas=${encodeURIComponent(franjas.join(','))}`, { method: 'GET' });

export async function asignarFranjas(idGrupo: string, documento: string, franjas: string[], disponibilidadConfirmada = false) {
  const res = await fetch(`${getApiGatewayBaseUrl()}${BASE}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idGrupo, documento, franjas, ...(disponibilidadConfirmada ? { disponibilidadConfirmada } : {}) }) });
  const body = await res.json();
  if (!res.ok) throw new Error(body.message || `No se pudo asignar (error ${res.status}).`);
  const data = (body.data ?? body) as { asignado: boolean; motivos?: { regla: string; mensaje: string }[]; avisos?: string[] };
  // Un 200 con asignado:false es una escritura rechazada: no invalida nada.
  if (data.asignado) invalidarProgramacion('programacion', 'horarios', 'portal-docente', 'acumulado', `grupo:${idGrupo}`);
  return data;
}
