export function hasRundData(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  if (typeof value === 'number') return Number.isFinite(value);
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  const text = String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
  return !!text && !/^[-–—./\s]+$/.test(text) && !['no', 'no aplica', 'n/a', 'na', 'ninguno', 'ninguna', 'sin informacion', 'sin datos', 'sin dato', 'no registrado', 'no registrada', 'null', 'undefined'].includes(text);
}


const fields: Record<string, string[]> = {
  DOCUMENTO_IDENTIDAD: ['DOCUMENTO_IDENTIDAD'], NOMBRE_COMPLETO: ['NOMBRE_COMPLETO'], GENERO: ['GENERO'],
  SEXO_BIOLOGICO: ['SEXO_BIOLOGICO'], FECHA_NACIMIENTO: ['FECHA_NACIMIENTO'],
  ACTO_ADMINISTRATIVO: ['ACTO_ADMINISTRATIVO'], FECHAS_VINCULACION: ['INICIO_VINCULACION', 'FIN_VINCULACION'],
  DEDICACION: ['DEDICACION'], HORAS_PTA: ['HORAS_PTA'],
  diploma_pregrado: ['TITULO_PREGRADO'], diploma_especializacion: ['TITULO_ESPECIALIZACION'],
  diploma_maestria: ['TITULO_MAESTRIA'], diploma_doctorado: ['TITULO_DOCTORADO'], certificado_posdoctoral: ['TITULO_POSDOCTORADO'],
  convalidacion_men: ['TITULO_PREGRADO', 'TITULO_ESPECIALIZACION', 'TITULO_MAESTRIA', 'TITULO_DOCTORADO', 'TITULO_POSDOCTORADO'],
  hoja_vida_pro: ['PERFIL_ACADEMICO_PRO', 'PERFIL_ACADEMICO'],
  acto_administrativo_vinculacion: ['TIPO_VINCULACION'], resolucion_convocatoria: ['ORIGEN_VINCULACION'],
  acto_administrativo_situacion: ['SITUACION_ADMINISTRATIVA'], acto_adscripcion_territorial: ['TERRITORIAL'],
  resolucion_escalafon: ['CATEGORIA_ESCALAFON'], resolucion_puntaje_salarial: ['PUNTAJE_SALARIAL'],
  acto_asignacion_nucleo: ['NUCLEO_TEMATICO'], certificacion_investigacion: ['INVESTIGACION_ACTIVA'], acta_evaluacion_desempeno: ['ULTIMA_EVALUACION'],
};

/** Soportes de la codificación documental sin campo en RUND: opcionales y sin dato previo (espejo del backend). */
export const RUND_STANDALONE_SUPPORTS = [
  'tarjeta_profesional', 'hoja_vida', 'diploma_bachiller', 'experiencia_docente', 'experiencia_laboral', 'experiencia_investigativa',
  'productividad_academica', 'dominio_segunda_lengua', 'formacion_no_formal', 'estudio_hoja_vida', 'documento_no_valido',
];

type RundEvidenceFieldKey = { tipoSoporte: string; revisionId?: string };

export function estadoDatoSoporte(block: string, field: RundEvidenceFieldKey, tarjeta: any): 'disponible' | 'restringido' | 'faltante' {
  if (!tarjeta?.docenteId || !field.tipoSoporte) return 'faltante';
  if (field.tipoSoporte === 'autorizacion_habeas_data' || RUND_STANDALONE_SUPPORTS.includes(field.tipoSoporte)) return 'disponible';
  const keys = fields[field.revisionId || field.tipoSoporte] || [];
  const matches = (tarjeta.bloques?.[block]?.campos || []).filter((item: any) => keys.includes(item.campo));
  if (matches.some((item: any) => !item.restringido && hasRundData(item.valor))) return 'disponible';
  return matches.some((item: any) => item.restringido) ? 'restringido' : 'faltante';
}

export function canUploadRundField(block: string, field: RundEvidenceFieldKey, tarjeta: any): boolean {
  return estadoDatoSoporte(block, field, tarjeta) === 'disponible';
}

export type RundEvidenceOption = {
  block: string;
  type: string;
  label: string;
  dataSummary?: string;
  hint?: string;
  fields?: { label: string; value: string }[];
};

/** Un archivo puede respaldar varias filas; conserva sus datos sin duplicar la carga. */
export function groupRundEvidenceOptions(options: RundEvidenceOption[]): RundEvidenceOption[] {
  const sharedLabels: Record<string, string> = {
    documento_identidad: 'Documento de identidad',
    contrato: 'Acto administrativo / contrato de vinculación',
    acto_administrativo_dedicacion: 'Acto administrativo de dedicación',
  };
  const groups = new Map<string, RundEvidenceOption>();
  for (const option of options) {
    if (!option.type) continue;
    const key = `${option.block}:${option.type}`;
    let group = groups.get(key);
    if (!group) {
      group = { ...option, label: sharedLabels[option.type] || option.label, fields: [] };
      groups.set(key, group);
    }
    for (const field of option.fields || []) {
      if (!group.fields!.some(existing => existing.label === field.label)) group.fields!.push({ ...field });
    }
  }
  return [...groups.values()];
}
