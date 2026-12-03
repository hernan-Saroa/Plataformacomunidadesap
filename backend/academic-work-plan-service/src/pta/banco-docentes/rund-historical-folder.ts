import { extname } from 'path';
import { RUND_MAX_ARCHIVO_BYTES, RUND_MAX_ARCHIVO_MB } from './rund-limites';

const FOLDERS = {
  '00': { block: 'IDENTIDAD', label: 'Datos básicos', category: 'IDENTIDAD' },
  '01': { block: 'FORMACION', label: 'Títulos de formación', category: 'TITULOS' },
  '02': { block: 'EXPERIENCIA_DOCENTE', label: 'Experiencia docente', category: 'EXPERIENCIA', type: 'experiencia_docente' },
  '03': { block: 'EXPERIENCIA_LABORAL', label: 'Experiencia laboral', category: 'EXPERIENCIA', type: 'experiencia_laboral' },
  '04': { block: 'ACADEMICO', label: 'Experiencia investigativa', category: 'EXPERIENCIA', type: 'experiencia_investigativa' },
  '05': { block: 'PRODUCTIVIDAD_ACADEMICA', label: 'Productividad académica', category: 'CERTIFICADOS', type: 'productividad_academica' },
  '06': { block: 'SEGUNDA_LENGUA', label: 'Dominio de segunda lengua', category: 'CERTIFICADOS', type: 'dominio_segunda_lengua' },
  '07': { block: 'FORMACION_NO_FORMAL', label: 'Formación no formal adicional', category: 'CERTIFICADOS', type: 'formacion_no_formal' },
  '08': { block: 'ESTUDIO_HOJA_VIDA', label: 'Estudio hoja de vida', category: 'CERTIFICADOS', type: 'estudio_hoja_vida' },
  '09': { block: 'DOCUMENTOS_NO_VALIDOS', label: 'Documentos no válidos', category: 'OTROS', type: 'documento_no_valido' },
  '10': { block: 'VINCULACION', label: 'Novedades talento humano', category: 'RESOLUCIONES' },
  T: { block: 'TRANSVERSAL', label: 'Transversal', category: 'AUTORIZACIONES' },
} satisfies Record<string, { block: string; label: string; category: string; type?: string }>;

type Folder = (typeof FOLDERS)[keyof typeof FOLDERS];
type Target = { kind: 'foto' | 'documento'; category: string; type?: string; label: string };
export type HistoricalFile = {
  path: string; name: string; folder?: string; block?: string; target?: Target; reason?: string;
};

const TITLE_TYPES = ['diploma_bachiller', 'diploma_pregrado', 'diploma_especializacion', 'diploma_maestria', 'diploma_doctorado', 'certificado_posdoctoral'];
const TITLE_LABELS = ['Bachiller', 'Pregrado', 'Especialización', 'Maestría', 'Doctorado', 'Posdoctorado'];
const TITLE_WORDS = [/^BACHILLER/, /^PREGRADO/, /^ESPECIALIZACION/, /^(MAGISTER|MAESTRIA)/, /^DOCTORADO/, /^POS(T)?DOCTORADO/];

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const words = (value: string) => normalize(value).replace(/[^A-Z0-9]+/g, ' ').trim();
const folderLabel = (value: string) => value.replace(/\b(?:DE|DEL|LA|EL)\b/g, '').replace(/ +/g, ' ').trim();
const foldersByCode = new Map<string, Folder>(Object.entries(FOLDERS));
const foldersByName = new Map<string, Folder>([
  ...Object.values(FOLDERS).map(folder => [folderLabel(words(folder.label)), folder] as const),
  ['DATOS', FOLDERS['00']],
  ['TITULOS', FOLDERS['01']],
  ['TITULO FORMACION', FOLDERS['01']],
  ['FORMACION', FOLDERS['01']],
  ['FORMACION ACADEMICA', FOLDERS['01']],
  ['SEGUNDA LENGUA', FOLDERS['06']],
  ['FORMACION NO FORMAL', FOLDERS['07']],
]);
const identityPrefix = /^(CC|CE|PA|PASAPORTE|PEP|TP|HV)(?:[ ._-]|$)/;
const imageExtensions = ['.jpg', '.jpeg', '.png'];

function resolveFolder(directories: string[]): Folder | undefined {
  let numberedFolder: Folder | undefined;
  // La primera parte es la carpeta seleccionada en el navegador. Su nombre es libre.
  for (const directory of directories.slice(1).reverse()) {
    const normalized = words(directory);
    const label = folderLabel(normalized.replace(/^(?:\d+\s*|T(?:\s+|$))/, '').replace(/ \d+$/, ''));
    const namedFolder = foldersByName.get(label);
    if (namedFolder) return namedFolder;

    // Un nombre reconocido prevalece sobre los códigos de compatibilidad.
    const code = /^(\d{1,2}|T)(?= |$)/.exec(normalized)?.[1];
    if (code) numberedFolder ??= foldersByCode.get(code === 'T' ? code : code.padStart(2, '0'));
  }
  return numberedFolder;
}

function documentTarget(folder: Folder, filename: string): Target {
  const base = { kind: 'documento' as const, category: folder.category, label: `Soporte de ${folder.label}` };
  const typed = (type: string, label: string, category = folder.category) => ({ ...base, type, label, category });
  if ('type' in folder) return typed(folder.type, folder.label);
  if (folder.block === 'IDENTIDAD') {
    if (/^CC(?:[ ._-]|$)/.test(filename)) return typed('documento_identidad', 'Documento de identidad');
    if (/^CE(?:[ ._-]|$)/.test(filename)) return typed('cedula_extranjeria', 'Cédula de extranjería');
    if (/^(PA|PASAPORTE)(?:[ ._-]|$)/.test(filename)) return typed('pasaporte', 'Pasaporte');
    if (/^TP(?:[ ._-]|$)/.test(filename)) return typed('tarjeta_profesional', 'Tarjeta profesional');
    if (/^HV(?:[ ._-]|$)/.test(filename)) return typed('hoja_vida', 'Hoja de vida');
  }
  if (folder.block === 'FORMACION') {
    if (/CONVALIDACI[OÓ]N|\bMEN\b/.test(filename.replace(/_/g, ' '))) return typed('convalidacion_men', 'Convalidación del MEN');
    const title = /^1\.([0-5])\.(\d{1,3})[ ._-]+(.*)$/.exec(filename);
    if (title && Number(title[2]) > 0) {
      const level = Number(title[1]);
      if (!title[3] || TITLE_WORDS[level].test(title[3])) {
        return typed(TITLE_TYPES[level], `${TITLE_LABELS[level]}${Number(title[2]) > 1 ? ' adicional' : ''} (${title[2]})`);
      }
    }
  }
  if (folder.block === 'VINCULACION') {
    if (/ESCALAFON|ASCENSO|RECATEGORIZ|CATEGORIA/.test(filename)) return typed('resolucion_escalafon', 'Resolución de escalafón');
    if (/PUNTAJE|SALARIAL|SALARIO|BONIFIC/.test(filename)) return typed('resolucion_puntaje_salarial', 'Resolución de puntaje salarial');
    if (/DEDICACION/.test(filename)) return typed('acto_administrativo_dedicacion', 'Acto de dedicación');
    if (/CONVOCATORIA/.test(filename)) return typed('resolucion_convocatoria', 'Resolución de convocatoria');
    if (/CONTRATO/.test(filename)) return typed('contrato', 'Contrato', 'CONTRATOS');
    if (/TERRITORIAL|ADSCRIPCION|TRASLADO/.test(filename)) return typed('acto_adscripcion_territorial', 'Acto de adscripción territorial');
    if (/VINCULACION|NOMBRAMIENTO|POSESION/.test(filename)) return typed('acto_administrativo_vinculacion', 'Acto de vinculación');
  }
  if (folder.block === 'TRANSVERSAL' && /HABEAS|TRATAMIENTO.*DATOS/.test(filename)) {
    return typed('autorizacion_habeas_data', 'Autorización de tratamiento de datos');
  }
  return base;
}

export function classifyHistoricalFile(rawPath: unknown, size: unknown, documentNumber: string | null): HistoricalFile {
  const path = typeof rawPath === 'string' ? rawPath.normalize('NFC') : '';
  const parts = path.split('/');
  const name = parts.pop() || '';
  const base = { path, name };
  if (path.length > 1024 || !name || Array.from(name).length > 255
    || /[\\\u0000-\u001f\u007f]/.test(path) || [...parts, name].some(part => !part || part === '.' || part === '..')) {
    return { ...base, reason: 'La ruta relativa del archivo no es válida.' };
  }
  const folder = resolveFolder(parts);
  if (!folder) return { ...base, reason: 'No se reconoció la sección RUND de este archivo. Revisa el nombre o el código de la subcarpeta.' };
  const located = { ...base, folder: folder.label, block: folder.block };

  const extension = extname(name).toLowerCase();
  const filename = normalize(name.slice(0, name.length - extension.length));
  const isPhoto = folder.block === 'IDENTIDAD' && (/^FOTO(?:[ ._-]|$)/.test(filename) || imageExtensions.includes(extension) && !identityPrefix.test(filename));
  const target: Target = isPhoto ? { kind: 'foto', category: folder.category, label: 'Foto de perfil' } : documentTarget(folder, filename);
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0) return { ...located, target, reason: 'El archivo está vacío o su tamaño no es válido.' };
  if (target.kind === 'foto') {
    const reason = !imageExtensions.includes(extension) ? 'La foto debe ser JPG, JPEG o PNG.'
      : size > RUND_MAX_ARCHIVO_BYTES ? `La foto supera el máximo de ${RUND_MAX_ARCHIVO_MB} MB.` : undefined;
    return { ...located, target, reason };
  }
  if (extension !== '.pdf') return { ...located, target, reason: 'Los soportes documentales se cargan en PDF.' };
  if (size > RUND_MAX_ARCHIVO_BYTES) return { ...located, target, reason: `El soporte supera el máximo de ${RUND_MAX_ARCHIVO_MB} MB.` };
  const identityNumber = /^(?:CC|CE)[ ._-]+(\d+)$/.exec(filename)?.[1];
  const document = words(documentNumber || '');
  if (folder.block === 'IDENTIDAD' && identityNumber && /^\d+$/.test(document) && identityNumber !== document) {
    return { ...located, target, reason: 'El número del archivo de identidad pertenece a otro documento.' };
  }
  return { ...located, target };
}
