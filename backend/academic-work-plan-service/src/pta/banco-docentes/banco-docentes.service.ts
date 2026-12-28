import { assertRundEvidenceData } from './rund-evidence-data';
import { dataReviewContext, loadDataReviewProfile, loadDataReviews } from './rund-data-review';
import { resolveRundActorNames, rundActorName } from './rund-actor-names';
import { extractionIds, lockExtractionSuggestions, confirmExtractionSuggestions } from './rund-extraccion-fields';
import { normalizeRundPhones, RUND_PHONE_ERROR, RUND_PHONE_MAX_LENGTH } from './rund-phones';
import { isRundContactoCampo, normalizarContacto, RUND_CONTACTO_MENSAJES, type RundContactoCampo } from './rund-contacto';
import { claveTipoVinculacion } from './rund-carpetas-config';
import { EVIDENCE_TYPES, RundEvidenceWorkflow, currentBlockRows, invalidateEditedEvidence, canReturnEvidenceBlock, withCurrentEvidenceDocuments } from './rund-evidence-workflow';
import { RundIncorporacion } from './rund-incorporacion';
import { bulkRegistrationTrace, registrationSnapshot, RundRegistrationHistory } from './rund-registration-history';
import { convocatoriaName, convocatoriaKey, convocatoriaPeriod, CONVOCATORIA_MEMBERS_SQL, hasHistoricalEnrollment, HISTORICAL_CONVOCATORIA_KEY, HISTORICAL_CONVOCATORIA_NAME } from './rund-convocatorias';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Like, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import { DocenteEntity } from '../entities/docente.entity';
import { PersonaEntity } from '../entities/persona.entity';
import { UsuarioEntity } from '../entities/usuario.entity';
import { BancoDocenteInvitacionEntity } from '../entities/banco-docente-invitacion.entity';
import { RundAprobacionLogEntity } from '../entities/rund-aprobacion-log.entity';
import { auditCambios, singleFieldAuditValues } from './rund-audit-cambios';
import { clearsObservaciones, countsAsFieldChange } from './rund-campo-vacio';
import { leerAuditoriaRund } from './rund-auditoria-lectura';
import { DEDICACION_LABELS, resolveDedicacionDisplay } from './rund-dedicacion';

import { cambiosDeCreacion, columnasCargaModificadas, describirCambio } from './rund-audit-detalle';
import { sanitizeDeepStrings, sanitizeText } from '../utils/text-sanitizer';
import { OFFICIAL_TERRITORIALES_ESAP } from '../catalogos/territoriales-cetaps-esap';
import { findRundSensitiveFields, maskIdentityDocument, protectRundSensitiveData } from './banco-docentes-sensitive-data';
import { recordRundAccess } from './rund-access-audit';
import { buildRundPerfilCabezote, RundPerfilCabezote } from './rund-perfil-cabezote';
import { capturarDatosCarga, esColumnaHorasPta, fechaCivilPersistencia, stableJson } from './rund-carga-original';
import { leerTitulosAdicionales, resolverTitulosAdicionales, titulosAdicionalesGuardados, type NivelTitulo } from './rund-titulos-adicionales';
import { decidirTituloSoporte, NIVEL_POR_SOPORTE_TITULO, quitarTitulo, renombrarTitulo, type CambioTitulo } from './rund-titulo-soporte';
import { claseDesdeDedicacionYHoras, HORAS_PTA_PLANTA, normalizarClaseDocente } from './rund-clase-docente';
import {
  PERIODO_PRUEBA_ACCION_AUDITORIA, PERIODO_PRUEBA_CODIGO, PERIODO_PRUEBA_TIPO_SOPORTE, RESULTADOS_COMITE,
  diasRestantesPrueba, esVinculacionPrueba, fechaCumplimientoPrueba, hoyColombia, pendienteDecisionComite, soloFecha,
  validarDecisionComite, type DecisionPeriodoPrueba,
} from './rund-periodo-prueba';
import { cicloDocenteInfo } from './rund-ciclo-docente';
import { RundCicloDocente } from './rund-ciclo-docente.workflow';
import { hasRundData as hasRundDataValue } from './rund-evidence-data';
import { deducirTitulosAdicionales } from './rund-perfil-titulos';
import { acceptedPrivacyPolicy, rundPrivacyPolicy } from './rund-privacy-policy';
import { rundDocumentalEnabled } from './rund-documental-feature';
import { confirmRundDeletion, deletionFingerprint, deletionIds } from './rund-registro-eliminacion';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/i;

type AuthSeccionalTerritorial = {
  id: string;
  nombre: string;
  codigo: string | null;
};

type PerfilAuditContext = {
  actorId: string;
  canalOrigen: 'MODAL' | 'MASIVO' | 'AUTOGESTION' | 'API';
  accion?: string;
  observacion?: string;
  soporteId?: string;
  ip?: string;
  metadata?: Record<string, any>;
  sensitiveAccess?: { roles: string[]; fullAccess: boolean; endpoint: string };
  requiredSupport?: {
    id: string;
    type: 'soporte_edicion_perfil';
    docenteId: string;
  };
};

type BulkSupport = {
  fileName: string;
  mimeType: string;
  content: Buffer;
  justificacion?: string;
};

type UpsertDocenteOptions = {
  bulkImport?: boolean;
  territoriales?: AuthSeccionalTerritorial[];
  preview?: boolean;
  bulkPersonLimits?: Record<string, number>;
  preserveTerritorial?: boolean;
  rejectExisting?: boolean;
  outerManager?: any;
  relaxValidation?: boolean;
  audit?: PerfilAuditContext;
};

type BulkUpsertOptions = {
  job?: { manager: EntityManager; progress: (done: number, total: number) => Promise<void> };
  rejectExisting?: boolean;
  dryRun?: boolean;
  omitErrors?: boolean;
  periodoCarga?: string;
  convocatoria?: string;
  actorId?: string;
  ip?: string;
  support?: BulkSupport;
};

// â”€â”€â”€ text helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function toCleanString(value: any): string | null {
  if (value === undefined || value === null) return null;
  const n = sanitizeText(String(value)).normalize('NFC').trim();
  return n === '' ? null : n;
}

function firstNonEmpty(...values: any[]): string | null {
  for (const v of values) {
    const n = toCleanString(v);
    if (n) return n;
  }
  return null;
}

function normalizeLookupText(value: any): string {
  const text = toCleanString(value) || '';
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
}

// Solo se invoca con expresiones SQL constantes. Unifica etiquetas informativas
// y catálogo para filtrar RUND, sin cambiar los IDs usados por PTA.
function territorialLookupSql(expression: string): string {
  return `REPLACE(REGEXP_REPLACE(LOWER(TRANSLATE(COALESCE(${expression}, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')), '[^a-z0-9]', '', 'g'), 'nortedesantander', 'nortesantander')`;
}

/**
 * Busca en `raw` el primer valor cuya CLAVE, normalizada (sin acentos ni separadores,
 * en may\u00fasculas), satisfaga el `matcher`. El bulk import conserva el header CRUDO del
 * Excel como clave del registro, por lo que un header con una variaci\u00f3n m\u00ednima (espacios,
 * guiones bajos, par\u00e9ntesis, tildes) no coincide con las claves exactas que busca el
 * parser. Este helper recupera el valor pese a esas variaciones. Ignora vac\u00edos.
 */
function findRawByNormalizedKey(raw: any, matcher: (normalizedKey: string) => boolean): any {
  if (!raw || typeof raw !== 'object') return undefined;
  for (const key of Object.keys(raw)) {
    const norm = String(key).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    if (matcher(norm)) {
      const v = raw[key];
      if (v !== null && v !== undefined && String(v).trim() !== '') return v;
    }
  }
  return undefined;
}

function parseMaybeInt(value: any): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function parseMaybeFloat(value: any): number | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const raw = String(value).trim();
  const normalized = raw.includes(',') && raw.includes('.') ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(',', '.');
  const parsed = Number(normalized.replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function excelSerialToDate(serial: number): Date | null {
  if (!Number.isFinite(serial)) return null;
  const date = new Date((Math.floor(serial - 25569)) * 86400 * 1000);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseMaybeDate(value: any): Date | null {
  if (value === undefined || value === null || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') return excelSerialToDate(value);
  const text = String(value).trim();
  if (!text) return null;
  const ddmm = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (ddmm) {
    const d = new Date(Date.UTC(Number(ddmm[3]), Number(ddmm[2]) - 1, Number(ddmm[1])));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const yyyymm = text.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})$/);
  if (yyyymm) {
    const d = new Date(Date.UTC(Number(yyyymm[1]), Number(yyyymm[2]) - 1, Number(yyyymm[3])));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatDateOnly(value: any): string | null {
  const date = parseMaybeDate(value);
  if (!date) return null;
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function splitFullName(fullName: string | null) {
  const tokens = (fullName || '').split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { primer_nombre: null, segundo_nombre: null, primer_apellido: null, segundo_apellido: null };
  if (tokens.length === 1) return { primer_nombre: tokens[0], segundo_nombre: null, primer_apellido: null, segundo_apellido: null };
  if (tokens.length === 2) return { primer_nombre: tokens[0], segundo_nombre: null, primer_apellido: tokens[1], segundo_apellido: null };
  if (tokens.length === 3) return { primer_nombre: tokens[0], segundo_nombre: tokens[1], primer_apellido: tokens[2], segundo_apellido: null };
  return { primer_nombre: tokens[0], segundo_nombre: tokens[1], primer_apellido: tokens.slice(2, -1).join(' '), segundo_apellido: tokens[tokens.length - 1] };
}

function extractFirstEmail(value: any): string | null {
  const text = toCleanString(value);
  if (!text) return null;
  const match = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  return match ? match[0].toLowerCase() : null;
}

export function normalizePhoneForAuth(value: any, preserveImportedText = false): string | null {
  const normalized = normalizeRundPhones(value);
  // Bulk files may include extensions or location notes. Preserve them for review.
  if (normalized === null && preserveImportedText && String(value).trim().length <= RUND_PHONE_MAX_LENGTH) return String(value).trim();
  if (normalized === null) throw new BadRequestException({ message: RUND_PHONE_ERROR, columna: 'TELEFONO', valorEsperado: RUND_PHONE_ERROR });
  return normalized || null;
}

// â”€â”€â”€ dedican / vinculacion codes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export function normalizeDedicacionCode(value: any): string {
  const n = normalizeLookupText(value);
  if (!n) return 'TC';
  if (n === 'mt' || n.includes('mediotiempo')) return 'MT';
  if (n === 'hc' || n.includes('catedra') || n.includes('horacatedra')) return 'HC';
  if (n === 'tc' || n.includes('tiempocompleto')) return 'TC';
  return (toCleanString(value) || 'TC').toUpperCase();
}

function isSupportedDedicacion(value: any): boolean {
  const n = normalizeLookupText(value);
  return n === 'tc' || n === 'mt' || n === 'hc' || n.includes('tiempocompleto') || n.includes('mediotiempo') || n.includes('catedra') || n.includes('horacatedra');
}

export function getDedicacionLabel(code: any, fallback?: any): string | null {
  // Filas editadas antes de esta corrección guardaron el código («HC») o el texto anterior como etiqueta;
  // se devuelve el texto oficial del código vigente sin reescribir el dato guardado.
  const resolved = resolveDedicacionDisplay(code, null, fallback);
  if (resolved) return resolved;
  const n = normalizeDedicacionCode(code);
  if (n === 'MT') return DEDICACION_LABELS.MT;
  if (n === 'HC') return DEDICACION_LABELS.HC;
  if (n === 'TC') return DEDICACION_LABELS.TC;
  return toCleanString(code);
}

export function normalizeTipoVinculacionCode(value: any): string {
  const n = normalizeLookupText(value);
  if (!n) return 'OCASIONAL';
  if (n === 'carrera1') return 'CARRERA1';
  if (n === 'carrera2') return 'CARRERA2';
  if (n.includes('prueba') || n.includes('periododeprueba')) return 'PERIODO_DE_PRUEBA';
  if (n.includes('ocasional')) return 'OCASIONAL';
  if (n.includes('especial')) return 'ESPECIAL';
  if (n.includes('visitante')) return 'VISITANTE';
  if (n === 'carrera') return 'CARRERA2'; // Default fallback
  if (n.includes('catedra')) return 'CATEDRA';
  return (toCleanString(value) || 'OCASIONAL').toUpperCase().replace(/\s+/g, '_');
}

function isSupportedTipoVinculacion(value: any): boolean {
  const n = normalizeLookupText(value);
  return n.includes('carrera') || n.includes('prueba') || n.includes('periodo') || n.includes('provisional') || n.includes('ocasional') || n.includes('catedra') || n.includes('visitante') || n.includes('especial');
}

export function getTipoVinculacionLabel(code: any, fallback?: any): string | null {
  const fb = toCleanString(fallback);
  if (fb) {
    const fbNorm = normalizeLookupText(fb);
    if (fbNorm === 'carrera1') return 'Carrera1';
    if (fbNorm === 'carrera2') return 'Carrera2';
    if (fbNorm.includes('prueba') || fbNorm.includes('periododeprueba')) return 'Periodo de Prueba';
    if (fbNorm.includes('ocasional')) return 'Ocasional';
    if (fbNorm.includes('especial')) return 'Especial';
    if (fbNorm.includes('visitante')) return 'Visitante';
    if (fbNorm.includes('catedra') || String(code ?? '').trim().toUpperCase() === 'CATEDRA') return DEDICACION_LABELS.HC;
    return fb;
  }
  const n = normalizeTipoVinculacionCode(code);
  if (n === 'CARRERA1') return 'Carrera1';
  if (n === 'CARRERA2') return 'Carrera2';
  if (n === 'CARRERA') return 'Carrera2';
  if (n === 'PERIODO_DE_PRUEBA') return 'Periodo de Prueba';
  if (n === 'OCASIONAL') return 'Ocasional';
  if (n === 'ESPECIAL') return 'Especial';
  if (n === 'VISITANTE') return 'Visitante';
  if (n === 'CATEDRA') return DEDICACION_LABELS.HC;
  return n.replace(/_/g, ' ');
}

function getHorasSemanalesFromDedicacion(dedicacion: any, explicit?: any): number | null {
  const exp = parseMaybeInt(explicit);
  if (exp !== null && exp >= 0) return exp;
  const n = normalizeDedicacionCode(dedicacion);
  if (n === 'MT') return 20;
  if (n === 'HC') return 0;
  return 40;
}

function computeEdad(fechaNacimiento: any, edadFallback?: any): number | null {
  const fecha = parseMaybeDate(fechaNacimiento);
  if (!fecha) return parseMaybeInt(edadFallback);
  const today = new Date();
  let age = today.getUTCFullYear() - fecha.getUTCFullYear();
  const m = today.getUTCMonth() - fecha.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < fecha.getUTCDate())) age -= 1;
  return age >= 0 ? age : parseMaybeInt(edadFallback);
}

function computeRangoEdad(edad: any, fallback?: any): string | null {
  const v = parseMaybeInt(edad);
  if (v === null) return toCleanString(fallback);
  if (v <= 35) return 'Menor de 35 a\u00f1os';
  if (v <= 45) return 'De 36 a 45 a\u00f1os';
  if (v <= 55) return 'De 46 a 55 a\u00f1os';
  if (v <= 65) return 'De 56 a 65 a\u00f1os';
  return 'Mayor de 65 a\u00f1os';
}
export function categorizarSituacion(texto: string | null): string {
  const t = (toCleanString(texto) || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (!t || t === 'no aplica' || t === 'servicio activo') return 'Servicio Activo';
  if (t.includes('sabatico')) return 'Año Sabático';
  if (t.includes('exclusiva')) return 'Dedicación Exclusiva';
  if (t.includes('comision de estudios')) return 'Comisión de Estudios';
  if (t.includes('comision')) return 'Comisión de Servicios';
  if (t.includes('periodo de prueba')) return 'En Periodo de Prueba';
  if (t.includes('decan') || t.includes('subdirector') || t.includes('director')) return 'Cargo Directivo';
  return 'Otra';
}

/**
 * HU 2424 — Datos del periodo de prueba del docente (CA-01, CA-02, CA-03).
 * null si el docente no está ni estuvo en periodo de prueba (sin decisión registrada).
 */
export function periodoPruebaInfo(vinculacionCodigo: unknown, estado: unknown, inicio: unknown, decision: unknown) {
  const enPrueba = esVinculacionPrueba(vinculacionCodigo);
  if (!enPrueba && !decision) return null;
  const inicioFecha = soloFecha(inicio);
  const cumplimiento = fechaCumplimientoPrueba(inicioFecha);
  return {
    en_periodo_prueba: enPrueba,
    inicio: inicioFecha,
    cumplimiento,
    dias_restantes: diasRestantesPrueba(cumplimiento),
    pendiente_decision: pendienteDecisionComite({ vinculacionCodigo, estado, inicio: inicioFecha, decision }),
    decision: decision ?? null,
  };
}

// â”€â”€â”€ territorial resolution â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function normalizeEstadoDocente(value: any, fallback = 'ACTIVO'): string {
  const n = normalizeLookupText(value);
  if (!n) return fallback;
  if (n.includes('inactivo') || n.includes('retir') || n.includes('termin') || n.includes('desvinc')) return 'INACTIVO';
  if (n.includes('activo') || n.includes('servicio')) return 'ACTIVO';
  return (toCleanString(value) || fallback).toUpperCase().replace(/\s+/g, '_');
}

const TERRITORIAL_ALIASES: Record<string, string[]> = Object.fromEntries(
  OFFICIAL_TERRITORIALES_ESAP.map((t) => [normalizeLookupText(t.nombre), t.aliases.map((a) => normalizeLookupText(a))]),
);

function findTerritorialMatch(territoriales: AuthSeccionalTerritorial[], rawValue: any): AuthSeccionalTerritorial | null {
  const lookup = normalizeLookupText(rawValue);
  if (!lookup) return null;
  if (lookup === 'nortesantander') {
    return territoriales.find((t) => normalizeLookupText(t.nombre) === 'nortedesantander') || null;
  }
  const exact = territoriales.find((t) => normalizeLookupText(t.nombre) === lookup);
  if (exact) return exact;
  const aliasEntry = Object.entries(TERRITORIAL_ALIASES).find(([, aliases]) => aliases.includes(lookup));
  if (aliasEntry) {
    const [canonical] = aliasEntry;
    const aliased = territoriales.find((t) => normalizeLookupText(t.nombre) === canonical);
    if (aliased) return aliased;
  }
  return territoriales.find((t) => {
    const n = normalizeLookupText(t.nombre);
    return n.includes(lookup) || lookup.includes(n);
  }) || null;
}

export function resolveTerritorial(territoriales: AuthSeccionalTerritorial[], rawValue: any): AuthSeccionalTerritorial | null {
  return findTerritorialMatch(territoriales, rawValue) || territoriales.find((t) => normalizeLookupText(t.nombre) === 'sedecentral') || territoriales[0] || null;
}

// â”€â”€â”€ payload normalization â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function horasPtaInformadas(raw: any): string | null {
  return firstNonEmpty(
    raw?.HORAS_PTA, raw?.horasPta, raw?.horas_pta, raw?.horasAsignables, raw?.['Horas PTA'], raw?.['Horas Programables (PTA)'],
    findRawByNormalizedKey(raw, esColumnaHorasPta),
  );
}

function parseHorasPtaCarga(value: string | null): number | null {
  if (value === null) return null;
  const horas = /^\d+(?:[.,]0+)?$/.test(value) ? Number(value.replace(',', '.')) : NaN;
  if (!Number.isInteger(horas) || horas > 2000) {
    throw new BadRequestException({
      message: 'Las horas PTA deben ser un número entero entre 0 y 2000.',
      columna: 'HORAS_PTA',
      datoErrado: value,
      valorEsperado: 'Número entero entre 0 y 2000',
    });
  }
  return horas;
}

export function normalizeBancoDocentePayload(raw: any, bulkImport = false) {
  const horasPtaInput = horasPtaInformadas(raw);
  if (raw && typeof raw === 'object') {
    // No mutar el payload original. Ademas de ser inesperado para el llamador,
    // conservar aliases en mayuscula podia hacer que una validacion posterior
    // leyera un valor viejo en vez del campo camelCase recien actualizado.
    raw = { ...raw };
    for (const k of Object.keys(raw)) {
      const upper = k.toUpperCase().trim().replace(/\s+/g, '_');
      if (raw[upper] === undefined) raw[upper] = raw[k];
    }
  }

  const fullName = firstNonEmpty(raw?.NOMBRE_COMPLETO, raw?.nombreCompleto, raw?.nombre_completo, raw?.nombre, raw?.['Nombre completo'], raw?.['Nombre Completo']);
  const finalFullName = fullName ? fullName.toUpperCase().trim() : null;
  const splitName = splitFullName(finalFullName);
  const fechaNacimiento = parseMaybeDate(raw?.FECHA_NACIMIENTO ?? raw?.fechaNacimiento ?? raw?.fecha_nacimiento ?? raw?.nacimiento ?? raw?.['Nacimiento'] ?? raw?.['Fecha de nacimiento'] ?? raw?.['Fecha de Nacimiento']);
  const edad = computeEdad(fechaNacimiento, raw?.EDAD ?? raw?.edad ?? raw?.edadReferencia ?? raw?.['Edad']);

  const correoInstRaw = firstNonEmpty(raw?.CORREO_INSTITUCIONAL, raw?.correoInstitucional, raw?.correo_institucional, raw?.['Correo Institucional'], raw?.['Correo\nInstitucional'], raw?.['Correo Institucional '], raw?.email);
  const correoInst = extractFirstEmail(correoInstRaw);

  const correoPersRaw = firstNonEmpty(raw?.CORREO_PERSONAL, raw?.correoAlternativo, raw?.correo_alternativo, raw?.correo_personal, raw?.correoPersonal, raw?.['Correo personal'], raw?.['Correo Personal']);
  let correoPers = extractFirstEmail(correoPersRaw);

  const observationsList: string[] = [];

  if (correoInst && !correoInst.toLowerCase().trim().endsWith('@esap.edu.co')) {
    observationsList.push('Correo no institucional recibido en CORREO_INSTITUCIONAL. Se conserva para contacto y queda para revisión RUND');
  }

  // [BR-016] Personal email differs from institutional
  if (correoPers && correoInst && correoPers.toLowerCase().trim() === correoInst.toLowerCase().trim()) {
    correoPers = null;
    observationsList.push('El correo personal debe ser diferente del institucional. Se descartó el correo personal duplicado');
  }

  // [BR-021] Document type inference
  const docNumRaw = firstNonEmpty(raw?.DOCUMENTO_IDENTIDAD, raw?.documentNumber, raw?.documento_identidad, raw?.identificacion, raw?.document, raw?.documento, raw?.['Documento de identidad'], raw?.['Documento de Identidad']);
  const docNum = docNumRaw ? String(docNumRaw).trim().replace(/\./g, '') : null;
  let docType = firstNonEmpty(raw?.TIPO_DOCUMENTO, raw?.tipo_identificacion, raw?.tipo_documento, raw?.documentType, raw?.tipoDocumento, raw?.['Tipo de documento'], raw?.['Tipo de Documento']);
  
  if (docType) {
    const dtNorm = String(docType).toUpperCase().trim();
    if (dtNorm.includes('CIUDADANIA') || dtNorm === 'CEDULA' || dtNorm === 'C.C.') docType = 'CC';
    else if (dtNorm.includes('EXTRANJER') || dtNorm === 'C.E.') docType = 'CE';
    else if (dtNorm.includes('PASAPORTE') || dtNorm === 'P.A.') docType = 'PA';
    else if (dtNorm.length > 6) docType = dtNorm.substring(0, 6);
    else docType = dtNorm;
  }

  if (docNum) {
    if (!docType || docType === 'POR VERIFICAR' || docType === 'POR VE') {
      if (docNum.length >= 5) {
        docType = 'CC';
      } else {
        docType = 'OTRO';
        observationsList.push('Número de 6 dígitos o menos atípico para la edad. Confirmar si es CC, CE o PA');
      }
    }
  }

  // Situation admin and status
  const sitAdmin = firstNonEmpty(raw?.SITUACION_ADMINISTRATIVA, raw?.situacionAdministrativa, raw?.['SituaciÃ³n Administrativa'], raw?.['SituaciA3n Administrativa']);
  const finVinculacionStr = firstNonEmpty(raw?.FIN_VINCULACION, raw?.fechaFinVinculacion, raw?.finVinculacion, raw?.['Fin de VinculaciÃ³n'], raw?.['Fin de VinculaciA3n']);
  const situacionCategoriaRaw = firstNonEmpty(raw?.SITUACION_CATEGORIA, raw?.situacionCategoria, raw?.situacion_categoria, raw?.['Situacion Categoria'], raw?.['Situacion categoria']);
  const estadoDocenteRaw = firstNonEmpty(raw?.ESTADO_DOCENTE, raw?.estadoDocente, raw?.estado_docente, raw?.estado, raw?.['Estado Docente'], raw?.['Estado docente']);
  const regimenNormativoRaw = firstNonEmpty(raw?.REGIMEN_NORMATIVO, raw?.regimenNormativo, raw?.regimen_normativo, raw?.['Regimen Normativo'], raw?.['Regimen normativo']);
  const sexoBiologicoRaw = firstNonEmpty(raw?.SEXO_BIOLOGICO, raw?.sexoBiologico, raw?.sexo_biologico, raw?.['Sexo Biologico'], raw?.['Sexo biologico']);
  const horasPtaRaw = bulkImport ? parseHorasPtaCarga(horasPtaInput) : parseMaybeInt(horasPtaInput);
  const dedicacionHorasSemanaRaw = parseMaybeInt(raw?.DEDICACION_HORAS_SEMANA ?? raw?.dedicacionHorasSemana ?? raw?.dedicacion_horas_semana ?? raw?.['Dedicacion Horas Semana']);
  const isIndefinido = !finVinculacionStr || finVinculacionStr.toLowerCase().trim() === 'indefinido';
  const fechaFinVinculacion = isIndefinido ? null : parseMaybeDate(finVinculacionStr);

  // [BR-010] Teacher status
  let estadoDocente = 'ACTIVO';
  const sitAdminLower = (sitAdmin || '').toLowerCase();
  const inactiveKeywords = ["retiro", "retirado", "terminado", "inactivo", "desvinculado"];
  if (inactiveKeywords.some(kw => sitAdminLower.includes(kw))) {
    estadoDocente = 'INACTIVO';
  } else if (fechaFinVinculacion && fechaFinVinculacion < new Date()) {
    estadoDocente = 'INACTIVO';
  }

  // Vinculacion and hours setup
  const vinculacionRaw = raw?.VINCULACION ?? raw?.tipoVinculacion ?? raw?.vinculacion ?? raw?.['VinculaciA3n'] ?? raw?.['VinculaciÃ³n'];
  const tipoVinculacion = normalizeTipoVinculacionCode(vinculacionRaw);
  const dedicacionInput = firstNonEmpty(raw?.DEDICACION, raw?.dedicacion, raw?.dedicacionLabel,
    raw?.['DedicaciÃ³n'], raw?.['DedicaciA3n'], findRawByNormalizedKey(raw, k => k === 'DEDICACION' || k === 'TIPODEDICACION'));
  if (bulkImport && dedicacionInput !== null && !isSupportedDedicacion(dedicacionInput)) {
    throw new BadRequestException({
      message: 'La dedicación no corresponde al catálogo RUND.',
      columna: 'DEDICACION',
      datoErrado: dedicacionInput,
      valorEsperado: 'Tiempo Completo, Medio Tiempo u Hora Cátedra (o vacío para deducirla de las horas PTA)',
    });
  }
  const dedicacion = bulkImport && dedicacionInput === null
    ? (claseDesdeDedicacionYHoras('TC', horasPtaRaw) === 'PLANTA' ? 'TC' : 'HC')
    : normalizeDedicacionCode(dedicacionInput);

  let regimenNormativo = 'N/A';
  const baseHoras = dedicacion === 'HC' ? 0 : dedicacion === 'MT' ? 400 : 800;
  let horasPta = baseHoras;
  const vinculacionUpper = tipoVinculacion.toUpperCase();
  const fechaInicioVinculacion = parseMaybeDate(raw?.INICIO_VINCULACION ?? raw?.fechaInicioVinculacion ?? raw?.inicioVinculacion ?? raw?.['Inicio de VinculaciÃ³n'] ?? raw?.['Inicio de VinculaciA3n']);

  // [BR-002], [BR-003], [BR-005] Hours and Regimen rules
  if (vinculacionUpper === 'CARRERA1') {
    regimenNormativo = 'Acuerdo 009/2004';
    horasPta = dedicacion === 'HC' ? 0 : 720;
    if (fechaInicioVinculacion) {
      const cutDate = new Date('2020-02-20T00:00:00Z');
      if (fechaInicioVinculacion >= cutDate) {
        observationsList.push('Carrera1 con inicio posterior al 20-feb-2020 (inconsistente con Acuerdo 009/2004)');
      }
    }
  } else if (vinculacionUpper === 'CARRERA2') {
    regimenNormativo = 'Acuerdo 003/2018';
    horasPta = baseHoras;
  } else if (['PERIODO_DE_PRUEBA', 'OCASIONAL', 'ESPECIAL', 'VISITANTE'].includes(vinculacionUpper)) {
    regimenNormativo = 'Circular Dispositiva 003/2025';
    horasPta = baseHoras;
    if (fechaInicioVinculacion && fechaFinVinculacion) {
      const diffTime = fechaFinVinculacion.getTime() - fechaInicioVinculacion.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      const weeks = diffDays / 7;
      if (weeks < 20 && weeks > 0) {
        horasPta = Math.round(baseHoras * (weeks / 20));
      }
    }
  } else {
    regimenNormativo = 'N/A';
    horasPta = baseHoras;
    observationsList.push('Tipo de vinculación no reconocido');
  }

  if (regimenNormativoRaw) {
    regimenNormativo = regimenNormativoRaw;
  }
  if (bulkImport) {
    horasPta = horasPtaRaw ?? 0;
  } else if (horasPtaRaw !== null && horasPtaRaw >= 0) {
    horasPta = horasPtaRaw;
  }
  if (estadoDocenteRaw) {
    estadoDocente = normalizeEstadoDocente(estadoDocenteRaw, estadoDocente);
  }

  // Merge custom observations
  const customObs = firstNonEmpty(raw?.OBSERVACIONES, raw?.observaciones, raw?.['Observaciones']);
  if (customObs) {
    observationsList.unshift(customObs);
  }

  // Gender normalization
  const genderRaw = firstNonEmpty(raw?.GENERO, raw?.genero, raw?.['GÃ©nero'], raw?.['Genero']);
  let gender = genderRaw ? String(genderRaw).trim() : null;
  if (gender) {
    const gNorm = gender.toLowerCase();
    if (gNorm === 'm' || gNorm.startsWith('masc') || gNorm.startsWith('homb')) gender = 'M';
    else if (gNorm === 'f' || gNorm.startsWith('fem') || gNorm.startsWith('muje')) gender = 'F';
  }

  const normalizado = {
    orderIndex: parseMaybeInt(raw?.ordenListado ?? raw?.orderIndex ?? raw?.['ORDEN_LISTADO'] ?? raw?.['Orden Listado']),
    documentNumber: docNum,
    documentType: docType,
    fullName: finalFullName,
    primer_nombre: firstNonEmpty(raw?.primer_nombre, raw?.primerNombre, splitName.primer_nombre)?.toUpperCase(),
    segundo_nombre: firstNonEmpty(raw?.segundo_nombre, raw?.segundoNombre, splitName.segundo_nombre)?.toUpperCase(),
    primer_apellido: firstNonEmpty(raw?.primer_apellido, raw?.primerApellido, splitName.primer_apellido)?.toUpperCase(),
    segundo_apellido: firstNonEmpty(raw?.segundo_apellido, raw?.segundoApellido, splitName.segundo_apellido)?.toUpperCase(),
    territorialNombre: firstNonEmpty(raw?.TERRITORIAL, raw?.territorialNombre, raw?.territorial, raw?.territorial_nombre, raw?.['Territorial']),
    cetapNombre: null, // [BR-026] CETAP no es del docente
    vinculacionLabel: firstNonEmpty(raw?.VINCULACION, raw?.vinculacion, raw?.vinculacionDisplay, raw?.tipoVinculacionDisplay, raw?.['VinculaciÃ³n'], raw?.['VinculaciA3n']),
    tipoVinculacion,
    regimenNormativo,
    dedicacionLabel: firstNonEmpty(raw?.dedicacionLabel, dedicacionInput),
    dedicacion,
    escalafon: firstNonEmpty(raw?.CATEGORIA_ESCALAFON, raw?.escalafon, raw?.categoriaEscalafon, raw?.categoria, raw?.['CategorÃ­a'], raw?.['CategorA-a'], raw?.['CategorÃ­a/EscalafÃ³n']),
    nucleoTematico: firstNonEmpty(raw?.NUCLEO_TEMATICO, raw?.nucleoTematico, raw?.['NÃºcleo TemÃ¡tico'], raw?.['NAcleo TemAtico']),
    nivelFormacion: firstNonEmpty(raw?.NIVEL_FORMACION, raw?.nivelFormacion, raw?.['Nivel de FormaciÃ³n'], raw?.['Nivel de FormaciA3n']),
    perfilAcademicoPro: firstNonEmpty(raw?.perfilAcademicoPro, raw?.['Perfil acadÃ©mico PRO'], raw?.['Perfil acadAcmico PRO']),
    perfilAcademico: firstNonEmpty(raw?.PERFIL_ACADEMICO, raw?.perfilAcademico, raw?.['Perfil acadÃ©mico'], raw?.['Perfil acadAcmico']),
    pregrado: firstNonEmpty(raw?.TITULO_PREGRADO, raw?.pregrado, raw?.['TÃ­tulo Pregrado'], raw?.['Pregrado']),
    especializacion: firstNonEmpty(raw?.TITULO_ESPECIALIZACION, raw?.especializacion, raw?.['TÃ­tulo EspecializaciÃ³n'], raw?.['EspecializaciA3n']),
    maestria: firstNonEmpty(raw?.TITULO_MAESTRIA, raw?.maestria, raw?.['TÃ­tulo MaestrÃ­a'], raw?.['MaestrA-a']),
    doctorado: firstNonEmpty(raw?.TITULO_DOCTORADO, raw?.doctorado, raw?.['TÃ­tulo Doctorado'], raw?.['Doctorado']),
    posDoctorado: firstNonEmpty(raw?.TITULO_POSDOCTORADO, raw?.posDoctorado, raw?.posdoctorado, raw?.['TÃ­tulo Posdoctorado'], raw?.['PosDoctorado']),
    investigacion: firstNonEmpty(raw?.INVESTIGACION_ACTIVA, raw?.investigacion, raw?.investigacion2025, raw?.['InvestigaciÃ³n Activa'], raw?.['InvestigaciÃ³n'], raw?.['InvestigaciA3n'], raw?.['InvestigaciA3n 2025']),
    origenVinculacion: firstNonEmpty(raw?.ORIGEN_VINCULACION, raw?.origenVinculacion, raw?.['Origen de VinculaciÃ³n'], raw?.['Origen de vinculaciA3n']),
    actoAdministrativoVinculacion: firstNonEmpty(raw?.ACTO_ADMINISTRATIVO, raw?.actoAdministrativoVinculacion, raw?.actoAdministrativo, raw?.['Acto Administrativo'], raw?.['Acto Administrativo de VinculaciÃ³n'], raw?.['Acto Administrativo de VinculaciA3n'], raw?.['Acto Administrativo de VinculaciA3n ']),
    correoInstitucional: correoInst,
    correoAlternativo: correoPers,
    telefono: firstNonEmpty(raw?.TELEFONO, raw?.telefono, raw?.phone, raw?.['TelÃ©fono'], raw?.['Telefono']),
    ultimaEvaluacion: firstNonEmpty(raw?.ULTIMA_EVALUACION, raw?.ultimaEvaluacion, raw?.['Ãšltima EvaluaciÃ³n'], raw?.['Asltima EvaluaciA3n']),
    situacionAdministrativa: sitAdmin,
    fechaInicioVinculacion,
    fechaFinVinculacion,
    puntajeSalarial: parseMaybeFloat(raw?.PUNTAJE_SALARIAL ?? raw?.puntajeSalarial ?? raw?.['Puntaje Salarial']),
    genero: gender,
    sexoBiologico: sexoBiologicoRaw,
    fechaNacimiento,
    edadReferencia: edad,
    rangoEdad: firstNonEmpty(raw?.RANGO_EDAD, raw?.rangoEdad, raw?.rango_edad, raw?.['Rango de edad']) || computeRangoEdad(edad),
    horasAsignables: horasPta,
    claseDocente: claseDesdeDedicacionYHoras(dedicacion, horasPta),
    dedicacionHorasSemana: getHorasSemanalesFromDedicacion(dedicacion, dedicacionHorasSemanaRaw),
    situacionCategoria: situacionCategoriaRaw || categorizarSituacion(sitAdmin),
    estado: estadoDocente,
    periodoCarga: firstNonEmpty(raw?.PERIODO_CARGA, raw?.periodoCarga, raw?.periodo_carga, raw?.['Periodo de carga'], raw?.['PERIODO_CARGA']),
    observaciones: observationsList.length > 0 ? observationsList.join('. ') : null,
    idRund: firstNonEmpty(raw?.ID_RUND, raw?.idRund, raw?.id_rund, raw?.['ID RUND'], raw?.['ID_RUND']),
  };
  // RUND-003: undefined = la solicitud no los trae y se conservan los guardados.
  return { ...normalizado, titulosAdicionales: leerTitulosAdicionales(raw, normalizado) };
}

function validatePayload(payload: ReturnType<typeof normalizeBancoDocentePayload>) {
  // [BR-001] Mandatory non-empty fields validation
  const mandatoryFields = [
    { key: 'documentNumber', name: 'DOCUMENTO_IDENTIDAD' },
    { key: 'documentType', name: 'TIPO_DOCUMENTO' },
    { key: 'fullName', name: 'NOMBRE_COMPLETO' },
    { key: 'genero', name: 'GENERO' },
    { key: 'fechaNacimiento', name: 'FECHA_NACIMIENTO' },
    { key: 'correoInstitucional', name: 'CORREO_INSTITUCIONAL' },
    { key: 'tipoVinculacion', name: 'VINCULACION' },
    { key: 'territorialNombre', name: 'TERRITORIAL' },
    { key: 'dedicacion', name: 'DEDICACION' },
    { key: 'escalafon', name: 'CATEGORIA_ESCALAFON' },
    { key: 'fechaInicioVinculacion', name: 'INICIO_VINCULACION' },
    { key: 'actoAdministrativoVinculacion', name: 'ACTO_ADMINISTRATIVO' },
    { key: 'nivelFormacion', name: 'NIVEL_FORMACION' },
    { key: 'pregrado', name: 'TITULO_PREGRADO' },
    { key: 'nucleoTematico', name: 'NUCLEO_TEMATICO' },
    { key: 'perfilAcademico', name: 'PERFIL_ACADEMICO' },
    { key: 'periodoCarga', name: 'PERIODO_CARGA' }
  ];

  for (const f of mandatoryFields) {
    const val = (payload as any)[f.key];
    if (val === undefined || val === null || String(val).trim() === '') {
      throw new BadRequestException({
        message: `Campo obligatorio vacío: ${f.name}`,
        columna: f.name,
        datoErrado: '(vacío)',
        valorEsperado: 'Dato requerido'
      });
    }
  }

  // El archivo oficial puede traer correos personales en CORREO_INSTITUCIONAL.
  // Se conservan como dato de contacto y quedan marcados en observaciones RUND;
  // no bloquean la carga masiva.
}

/**
 * HU 1355: la cédula es la llave de la carga masiva, así que una cédula con formato
 * inválido rechaza SOLO esa fila (el resto del archivo sigue). Los puntos ya se
 * quitaron al normalizar ("1.020.304" → "1020304"); aquí solo se valida lo que queda.
 */
export function validateBulkDocumentFormat(payload: ReturnType<typeof normalizeBancoDocentePayload>) {
  const documentNumber = String(payload.documentNumber || '').trim();
  const documentType = String(payload.documentType || '').toUpperCase();
  const fail = (message: string, valorEsperado: string) => {
    throw new BadRequestException({ message, columna: 'DOCUMENTO_IDENTIDAD', datoErrado: documentNumber, valorEsperado });
  };
  if (documentNumber.length < 5 || documentNumber.length > 20) {
    fail('La cédula debe tener entre 5 y 20 caracteres.', 'Entre 5 y 20 caracteres');
  }
  if (documentType === 'PA') {
    if (!/^[A-Z0-9]+$/i.test(documentNumber)) fail('El pasaporte solo puede contener letras y números.', 'Letras y números, sin espacios ni símbolos');
  } else if (!/^\d+$/.test(documentNumber)) {
    fail('La cédula solo puede contener números.', 'Solo dígitos (los puntos se ignoran)');
  }
}

/**
 * Validaciones estrictas del Canal 2 (creacion/edicion manual).
 *
 * La carga masiva conserva sus reglas historicas y su tolerancia. El formulario
 * manual, en cambio, debe rechazar datos que no puedan convertirse de forma
 * inequivoca en el perfil RUND y en la persona que luego consume PTA.
 */
export function validateManualBancoDocentePayload(
  payload: ReturnType<typeof normalizeBancoDocentePayload>,
  rawPayload?: any,
) {
  const fail = (message: string, columna: string, datoErrado: any, valorEsperado: string) => {
    throw new BadRequestException({ message, columna, datoErrado, valorEsperado });
  };

  const documentType = String(payload.documentType || '').toUpperCase();
  const documentNumber = String(payload.documentNumber || '');
  if (!['CC', 'CE', 'PA', 'PEP', 'NIT'].includes(documentType)) {
    fail('El tipo de documento no es valido.', 'TIPO_DOCUMENTO', documentType, 'CC, CE, PA, PEP o NIT');
  }
  if (documentNumber.length < 5 || documentNumber.length > 20) {
    fail('El documento debe tener entre 5 y 20 caracteres.', 'DOCUMENTO_IDENTIDAD', documentNumber, 'Entre 5 y 20 caracteres');
  }
  if (documentType === 'PA') {
    if (!/^[A-Z0-9]+$/i.test(documentNumber)) {
      fail('El pasaporte solo puede contener letras y numeros.', 'DOCUMENTO_IDENTIDAD', documentNumber, 'Letras y numeros, sin espacios ni simbolos');
    }
  } else if (!/^\d+$/.test(documentNumber)) {
    fail('El documento de identidad solo puede contener numeros.', 'DOCUMENTO_IDENTIDAD', documentNumber, 'Solo digitos');
  }

  const fullName = String(payload.fullName || '').trim();
  if (fullName.length < 3 || fullName.length > 150 || !/^[\p{L}\p{M}' -]+$/u.test(fullName)) {
    fail('El nombre completo solo puede contener letras, espacios, apostrofes y guiones.', 'NOMBRE_COMPLETO', fullName, 'Nombre completo valido');
  }

  const genero = normalizeLookupText(payload.genero);
  if (!['m', 'f', 'masculino', 'femenino', 'no binario', 'prefiero no indicar'].includes(genero)) {
    fail('El genero no corresponde al catalogo permitido.', 'GENERO', payload.genero, 'Masculino, Femenino, No Binario o Prefiero no indicar');
  }

  const estado = String(payload.estado || '').trim().toUpperCase();
  if (!['ACTIVO', 'INACTIVO'].includes(estado)) {
    fail('El estado del perfil debe ser ACTIVO o INACTIVO.', 'ESTADO_DOCENTE', payload.estado, 'ACTIVO o INACTIVO');
  }

  const institutionalEmail = String(payload.correoInstitucional || '').toLowerCase();
  if (!EMAIL_REGEX.test(institutionalEmail) || !institutionalEmail.endsWith('@esap.edu.co')) {
    fail('El correo institucional debe ser valido y terminar en @esap.edu.co.', 'CORREO_INSTITUCIONAL', institutionalEmail, 'usuario@esap.edu.co');
  }
  if (payload.correoAlternativo) {
    const alternativeEmail = String(payload.correoAlternativo).toLowerCase();
    if (!EMAIL_REGEX.test(alternativeEmail)) {
      fail('El correo personal no tiene un formato valido.', 'CORREO_PERSONAL', alternativeEmail, 'correo@dominio.com');
    }
    if (alternativeEmail === institutionalEmail) {
      fail('El correo personal debe ser diferente del institucional.', 'CORREO_PERSONAL', alternativeEmail, 'Un correo diferente del institucional');
    }
  }

  if (rawPayload) {
    const rawInstitutionalEmail = firstNonEmpty(
      rawPayload.correoInstitucional,
      rawPayload.CORREO_INSTITUCIONAL,
      rawPayload.email,
    );
    const rawAlternativeEmail = firstNonEmpty(
      rawPayload.correoAlternativo,
      rawPayload.CORREO_PERSONAL,
      rawPayload.correoPersonal,
    );
    const rawPhone = firstNonEmpty(rawPayload.telefono, rawPayload.TELEFONO, rawPayload.phone);
    const rawHours = horasPtaInformadas(rawPayload);
    const rawWeeklyHours = rawPayload.dedicacionHorasSemana ?? rawPayload.DEDICACION_HORAS_SEMANA;
    const rawScore = rawPayload.puntajeSalarial ?? rawPayload.PUNTAJE_SALARIAL;
    const rawEndDate = firstNonEmpty(rawPayload.fechaFinVinculacion, rawPayload.FIN_VINCULACION);

    if (rawInstitutionalEmail
      && (!EMAIL_REGEX.test(rawInstitutionalEmail) || !rawInstitutionalEmail.toLowerCase().endsWith('@esap.edu.co'))) {
      fail('El correo institucional debe ser valido y terminar en @esap.edu.co.', 'CORREO_INSTITUCIONAL', rawInstitutionalEmail, 'usuario@esap.edu.co');
    }
    if (rawAlternativeEmail && !EMAIL_REGEX.test(rawAlternativeEmail)) {
      fail('El correo personal no tiene un formato valido.', 'CORREO_PERSONAL', rawAlternativeEmail, 'correo@dominio.com');
    }
    if (rawAlternativeEmail && rawInstitutionalEmail
      && rawAlternativeEmail.toLowerCase() === rawInstitutionalEmail.toLowerCase()) {
      fail('El correo personal debe ser diferente del institucional.', 'CORREO_PERSONAL', rawAlternativeEmail, 'Un correo diferente del institucional');
    }
    if (rawPhone && normalizeRundPhones(rawPhone) === null) {
      fail(RUND_PHONE_ERROR, 'TELEFONO', rawPhone, RUND_PHONE_ERROR);
    }
    if (rawHours !== null && !/^\d+$/.test(rawHours)) {
      fail('Las horas PTA deben ser un numero entero.', 'HORAS_PTA', rawHours, 'Numero entero entre 0 y 2000');
    }
    if (rawWeeklyHours !== undefined && rawWeeklyHours !== null && rawWeeklyHours !== '' && !/^\d+$/.test(String(rawWeeklyHours))) {
      fail('Las horas semanales deben ser un numero entero.', 'DEDICACION_HORAS_SEMANA', rawWeeklyHours, 'Numero entero entre 0 y 168');
    }
    if (rawScore !== undefined && rawScore !== null && rawScore !== '' && !/^\d+(?:[.,]\d{1,2})?$/.test(String(rawScore))) {
      fail('El puntaje salarial debe ser numerico y admitir maximo dos decimales.', 'PUNTAJE_SALARIAL', rawScore, 'Numero mayor o igual a cero');
    }
    if (rawEndDate && !parseMaybeDate(rawEndDate)) {
      fail('La fecha de fin de vinculacion no es valida.', 'FIN_VINCULACION', rawEndDate, 'Fecha valida en formato AAAA-MM-DD');
    }
  }

  if (payload.telefono && normalizeRundPhones(payload.telefono) === null) {
    fail(RUND_PHONE_ERROR, 'TELEFONO', payload.telefono, RUND_PHONE_ERROR);
  }
  if (!isSupportedTipoVinculacion(payload.tipoVinculacion)) {
    fail('El tipo de vinculacion no corresponde al catalogo RUND.', 'VINCULACION', payload.tipoVinculacion, 'Vinculacion valida');
  }
  if (!isSupportedDedicacion(payload.dedicacion)) {
    fail('La dedicacion no corresponde al catalogo RUND.', 'DEDICACION', payload.dedicacion, 'TC, MT o HC');
  }

  if (!Number.isInteger(payload.horasAsignables) || payload.horasAsignables < 0 || payload.horasAsignables > 2000) {
    fail('Las horas PTA deben ser un entero entre 0 y 2000.', 'HORAS_PTA', payload.horasAsignables, 'Numero entero entre 0 y 2000');
  }
  if (payload.dedicacionHorasSemana !== null
    && (!Number.isInteger(payload.dedicacionHorasSemana) || payload.dedicacionHorasSemana < 0 || payload.dedicacionHorasSemana > 168)) {
    fail('Las horas semanales deben ser un entero entre 0 y 168.', 'DEDICACION_HORAS_SEMANA', payload.dedicacionHorasSemana, 'Numero entero entre 0 y 168');
  }
  if (payload.puntajeSalarial !== null && (!Number.isFinite(payload.puntajeSalarial) || payload.puntajeSalarial < 0)) {
    fail('El puntaje salarial debe ser un numero mayor o igual a cero.', 'PUNTAJE_SALARIAL', payload.puntajeSalarial, 'Numero mayor o igual a cero');
  }

  if (payload.fechaNacimiento) {
    const age = computeEdad(payload.fechaNacimiento);
    if (payload.fechaNacimiento.getTime() > Date.now() || age === null || age < 18 || age > 100) {
      fail('La fecha de nacimiento no corresponde a una edad valida para un docente.', 'FECHA_NACIMIENTO', formatDateOnly(payload.fechaNacimiento), 'Edad entre 18 y 100 anos');
    }
  }
  if (payload.fechaInicioVinculacion && payload.fechaFinVinculacion
    && payload.fechaInicioVinculacion.getTime() > payload.fechaFinVinculacion.getTime()) {
    fail('La fecha de inicio debe ser anterior o igual a la fecha de fin.', 'FIN_VINCULACION', formatDateOnly(payload.fechaFinVinculacion), 'Fecha igual o posterior al inicio');
  }
  if (!/^20\d{2}-[12]$/.test(String(payload.periodoCarga || ''))) {
    fail('El periodo academico debe tener el formato AAAA-1 o AAAA-2.', 'PERIODO_CARGA', payload.periodoCarga, 'Ejemplo: 2026-2');
  }
}

/**
 * Validación RELAJADA para el canal AUTOGESTIÓN (Canal 3).
 * El docente se autoregistra con datos parciales: solo exigimos lo mínimo para
 * crear la persona/usuario. Los campos de vinculación, escalafón, formación, etc.
 * los completa/valida GGP después en el flujo de aprobación por bloques.
 * NO se fuerza @esap.edu.co aquí: el correo ya fue validado como elegible al
 * solicitar el OTP (requestOtpByEmail bloquea correos no invitados/no docentes).
 */
function validatePayloadAutogestion(payload: ReturnType<typeof normalizeBancoDocentePayload>) {
  const mandatoryFields = [
    { key: 'documentNumber', name: 'DOCUMENTO_IDENTIDAD' },
    { key: 'fullName', name: 'NOMBRE_COMPLETO' },
    { key: 'correoInstitucional', name: 'CORREO_INSTITUCIONAL' },
  ];
  for (const f of mandatoryFields) {
    const val = (payload as any)[f.key];
    if (val === undefined || val === null || String(val).trim() === '') {
      throw new BadRequestException({
        message: `Campo obligatorio vacío: ${f.name}`,
        columna: f.name,
        datoErrado: '(vacío)',
        valorEsperado: 'Dato requerido'
      });
    }
  }
}

// â”€â”€â”€ response builder â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

export function buildBancoDocenteResponse(docente: DocenteEntity & { persona?: PersonaEntity & { usuario?: UsuarioEntity } }) {
  const persona = docente.persona;
  const usuario = persona?.usuario;
  const fechaNacimiento = persona?.fecha_nacimiento || null;
  const edad = computeEdad(fechaNacimiento, docente.edadReferencia);
  const rangoEdad = computeRangoEdad(edad, docente.rangoEdad);
  const nombreCompleto = [persona?.primer_nombre, persona?.segundo_nombre, persona?.primer_apellido, persona?.segundo_apellido].filter(Boolean).join(' ').trim() || usuario?.nombre || 'Sin nombre';

  const genUpper = (persona?.genero || '').toUpperCase();
  const sexoBiologico = docente.sexoBiologico || (genUpper.startsWith('M') ? 'Hombre' : (genUpper.startsWith('F') ? 'Mujer' : genUpper ? 'Otro' : null));

  return {
    id: docente.id,
    persona_id: persona?.id ?? null,
    usuario_id: usuario?.id ?? null,
    orden_listado: docente.ordenListado ?? null,
    documento_identidad: persona?.identificacion ?? null,
    tipo_documento: persona?.tipo_identificacion ?? null,
    nombre_completo: nombreCompleto,
    primer_nombre: persona?.primer_nombre ?? null,
    segundo_nombre: persona?.segundo_nombre ?? null,
    primer_apellido: persona?.primer_apellido ?? null,
    segundo_apellido: persona?.segundo_apellido ?? null,
    vinculacion: getTipoVinculacionLabel(docente.tipoVinculacion, docente.vinculacionDisplay),
    vinculacion_codigo: docente.tipoVinculacion,
    regimen_normativo: docente.regimenNormativo,
    regimenNormativo: docente.regimenNormativo,
    dedicacion: getDedicacionLabel(docente.dedicacion, docente.dedicacionDisplay),
    dedicacion_codigo: docente.dedicacion,
    dedicacion_horas_semana: docente.dedicacionHorasSemana ?? getHorasSemanalesFromDedicacion(docente.dedicacion),
    territorial: docente.territorialReportada || (docente as any).territorial?.nombre || null,
    territorial_id: docente.territorialId,
    territorial_codigo: (docente as any).territorial?.codigo ?? null,
    sede: (docente as any).sede?.nombre ?? null,
    sede_id: docente.sedeId ?? null,
    categoria: docente.escalafon ?? null,
    nucleo_tematico: docente.nucleoTematico ?? null,
    nivel_formacion: docente.nivelFormacion ?? null,
    perfil_academico_pro: docente.perfilAcademicoPro ?? null,
    perfil_academico: docente.perfilAcademico ?? null,
    pregrado: docente.pregrado ?? null,
    especializacion: docente.especializacion ?? null,
    maestria: docente.maestria ?? null,
    doctorado: docente.doctorado ?? null,
    posdoctorado: docente.posDoctorado ?? null,
    titulos_adicionales: titulosAdicionalesGuardados(docente.titulosAdicionales),
    investigacion: docente.investigacion ?? null,
    origen_vinculacion: docente.origenVinculacion ?? null,
    acto_administrativo_vinculacion: docente.actoAdministrativoVinculacion ?? null,
    correo_institucional: docente.correoInstitucional ?? usuario?.email ?? null,
    correo_personal: docente.correoAlternativo ?? persona?.correo_alternativo ?? null,
    telefono: persona?.telefono ?? null,
    ultima_evaluacion: docente.ultimaEvaluacion ?? null,
    situacion_administrativa: docente.situacionAdministrativa ?? null,
    situacion_categoria: docente.situacionCategoria ?? categorizarSituacion(docente.situacionAdministrativa),
    inicio_vinculacion: docente.fechaInicioVinculacion ?? null,
    fin_vinculacion: docente.fechaFinVinculacion ?? persona?.fecha_fin_contrato ?? null,
    puntaje_salarial: docente.puntajeSalarial ?? null,
    genero: persona?.genero ?? null,
    sexo_biologico: sexoBiologico,
    nacimiento: formatDateOnly(fechaNacimiento),
    edad,
    rango_edad: rangoEdad,
    horas_programables: docente.horasAsignables ?? 0,
    clase_docente: claseDesdeDedicacionYHoras(docente.dedicacion, docente.horasAsignables),
    periodo_prueba: periodoPruebaInfo(docente.tipoVinculacion, docente.estado, docente.fechaInicioVinculacion, docente.decisionPeriodoPrueba),
    estado: docente.estado,
    email: usuario?.email ?? null,
    activo: usuario?.activo ?? true,
    periodo_carga: docente.periodoCarga ?? null,
    periodoCarga: docente.periodoCarga ?? null,
    observaciones: docente.observaciones ?? null,
    id_rund: docente.idRund ?? null,
    idRund: docente.idRund ?? null,
    // BR-047 â€” Approval state
    estadoAprobacion: docente.estadoAprobacion ?? 'PENDIENTE_APROBACION',
    ciclo: cicloDocenteInfo({ estado: docente.estado, estadoAprobacion: docente.estadoAprobacion, decision: docente.decisionComiteIncorporacion }),
    completitud: docente.completitud ?? {},
    // Â§6 â€” Canal de origen
    canal_origen: docente.canalOrigen ?? 'MASIVO',
    createdAt: docente.createdAt,
    updatedAt: docente.updatedAt,
  };
}

function buildAuthBancoDocenteResponse(row: any) {
  const fechaNacimiento = row.fecha_nacimiento || null;
  const edad = computeEdad(fechaNacimiento, row.edad_referencia);
  const rangoEdad = computeRangoEdad(edad, row.rango_edad);
  const nombreCompleto = row.nombre_completo || [row.primer_nombre, row.primer_apellido, row.segundo_apellido].filter(Boolean).join(' ').trim() || row.username || 'Sin nombre';
  const dedicacionCodigo = row.dedicacion_codigo || null;
  const email = row.email || row.username || null;

  const genUpper = (row.genero || '').toUpperCase();
  const sexoBiologico = row.sexo_biologico || (genUpper.startsWith('M') ? 'Hombre' : (genUpper.startsWith('F') ? 'Mujer' : genUpper ? 'Otro' : null));

  return {
    id: row.docente_id || row.usuario_id,
    persona_id: row.persona_id,
    usuario_id: row.usuario_id,
    docente_id: row.docente_id || null,
    orden_listado: row.orden_listado ?? null,
    convocatorias: row.convocatorias || [],
    documento_identidad: row.documento_identidad ?? null,
    tipo_documento: row.tipo_documento ?? null,
    nombre_completo: nombreCompleto,
    primer_nombre: row.primer_nombre ?? null,
    segundo_nombre: null,
    primer_apellido: row.primer_apellido ?? null,
    segundo_apellido: row.segundo_apellido ?? null,
    vinculacion: getTipoVinculacionLabel(row.vinculacion_codigo, row.vinculacion) || row.vinculacion || null,
    vinculacion_codigo: row.vinculacion_codigo ?? null,
    regimen_normativo: row.regimen_normativo || row.regimenNormativo || null,
    regimenNormativo: row.regimen_normativo || row.regimenNormativo || null,
    dedicacion: dedicacionCodigo ? getDedicacionLabel(dedicacionCodigo, row.dedicacion) : null,
    dedicacion_codigo: dedicacionCodigo,
    dedicacion_horas_semana: row.dedicacion_horas_semana ?? getHorasSemanalesFromDedicacion(dedicacionCodigo || row.dedicacion),
    territorial: row.territorial || row.auth_territorial || null,
    territorial_reportada: row.territorial_reportada || null,
    territorial_catalogo: row.territorial_catalogo || null,
    territorial_id: row.territorial_id || row.auth_territorial_id || null,
    territorial_codigo: row.territorial_codigo || row.auth_territorial_codigo || null,
    sede: row.sede || row.auth_sede || null,
    sede_id: row.sede_id || row.auth_sede_id || null,
    categoria: row.categoria ?? null,
    nucleo_tematico: row.nucleo_tematico ?? null,
    nivel_formacion: row.nivel_formacion ?? null,
    perfil_academico_pro: row.perfil_academico_pro ?? null,
    perfil_academico: row.perfil_academico ?? null,
    pregrado: row.pregrado ?? null,
    especializacion: row.especializacion ?? null,
    maestria: row.maestria ?? null,
    doctorado: row.doctorado ?? null,
    posdoctorado: row.posdoctorado ?? null,
    titulos_adicionales: titulosAdicionalesGuardados(row.titulos_adicionales),
    investigacion: row.investigacion ?? null,
    origen_vinculacion: row.origen_vinculacion ?? null,
    acto_administrativo_vinculacion: row.acto_administrativo_vinculacion ?? null,
    correo_institucional: row.correo_institucional || email,
    correo_personal: row.correo_personal ?? row.correo_alternativo ?? null,
    telefono: row.telefono ?? null,
    ultima_evaluacion: row.ultima_evaluacion ?? null,
    situacion_administrativa: row.situacion_administrativa ?? null,
    situacion_categoria: row.situacion_categoria ?? categorizarSituacion(row.situacion_administrativa),
    inicio_vinculacion: row.inicio_vinculacion ?? null,
    fin_vinculacion: row.fin_vinculacion ?? null,
    puntaje_salarial: row.puntaje_salarial ?? null,
    genero: row.genero ?? null,
    sexo_biologico: sexoBiologico,
    nacimiento: formatDateOnly(fechaNacimiento),
    edad,
    rango_edad: rangoEdad,
    horas_programables: row.horas_programables ?? 0,
    clase_docente: normalizarClaseDocente(row.clase_docente)
      ?? (row.docente_id ? claseDesdeDedicacionYHoras(dedicacionCodigo, row.horas_programables) : null),
    periodo_prueba: periodoPruebaInfo(row.vinculacion_codigo, row.estado_efectivo || row.estado, row.inicio_vinculacion, row.decision_periodo_prueba),
    estado: row.estado_efectivo || row.estado || (row.activo ? 'ACTIVO' : 'INACTIVO'),
    email,
    activo: row.activo_efectivo ?? row.activo,
    roles: row.roles || ['DOCENTE'],
    periodo_carga: row.periodo_carga || row.periodoCarga || null,
    period_carga: row.periodo_carga || row.periodoCarga || null,
    periodoCarga: row.periodo_carga || row.periodoCarga || null,
    observaciones: row.observaciones ?? null,
    id_rund: row.id_rund || row.idRund || null,
    idRund: row.id_rund || row.idRund || null,
    estadoAprobacion: row.estado_aprobacion || 'PENDIENTE_APROBACION',
    ciclo: cicloDocenteInfo({ estado: row.estado_efectivo || row.estado || (row.activo ? 'ACTIVO' : 'INACTIVO'), estadoAprobacion: row.estado_aprobacion, decision: row.decision_comite_incorporacion }),
    completitud: row.completitud || {},
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// â”€â”€â”€ service â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const RUND_AUDITORIA_CONSULTAS = 20;

@Injectable()
export class BancoDocentesService implements OnModuleInit {
  private readonly logger = new Logger(BancoDocentesService.name);

  constructor(
    @InjectRepository(DocenteEntity)
    private readonly docenteRepo: Repository<DocenteEntity>,
    @InjectRepository(PersonaEntity)
    private readonly personaRepo: Repository<PersonaEntity>,
    @InjectRepository(UsuarioEntity)
    private readonly usuarioRepo: Repository<UsuarioEntity>,
    @InjectRepository(BancoDocenteInvitacionEntity)
    private readonly invitacionRepo: Repository<BancoDocenteInvitacionEntity>,
    @InjectRepository(RundAprobacionLogEntity)
    private readonly auditLogRepo: Repository<RundAprobacionLogEntity>,
    private readonly dataSource: DataSource,
  ) {}

  async onModuleInit() {
    await this.ensureBancoDocentesExcelColumns();
    this.logger.log('BancoDocentesService initialized');
  }

  private async ensureBancoDocentesExcelColumns() {
    try {
      await this.dataSource.query(`
        ALTER TABLE academic_work_plan."Docente"
          ADD COLUMN IF NOT EXISTS "sexoBiologico" TEXT,
          ADD COLUMN IF NOT EXISTS "dedicacionHorasSemana" INTEGER,
          ADD COLUMN IF NOT EXISTS "situacionCategoria" TEXT,
          ADD COLUMN IF NOT EXISTS "territorialReportada" TEXT,
          ADD COLUMN IF NOT EXISTS "datosCargaMasiva" JSONB,
          ADD COLUMN IF NOT EXISTS "claseDocente" TEXT,
          ADD COLUMN IF NOT EXISTS "titulosAdicionales" JSONB,
          ADD COLUMN IF NOT EXISTS "decisionPeriodoPrueba" JSONB,
          ADD COLUMN IF NOT EXISTS "decisionComiteIncorporacion" JSONB,
          ADD COLUMN IF NOT EXISTS "eliminadoRund" BOOLEAN NOT NULL DEFAULT false
      `);
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS academic_work_plan."RundRecategorizacion" (
          id UUID PRIMARY KEY,
          docente_id TEXT NOT NULL,
          estado TEXT NOT NULL,
          justificacion TEXT NOT NULL,
          propuesta JSONB NOT NULL DEFAULT '{}'::jsonb,
          soporte_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          revision JSONB,
          decision_comite JSONB,
          aplicado JSONB,
          creado_por TEXT NOT NULL,
          "createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),
          "updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
        )
      `);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS uq_rund_recategorizacion_abierta
        ON academic_work_plan."RundRecategorizacion" (docente_id)
        WHERE estado IN ('EN_REVISION', 'EN_COMITE')
      `);
      await this.dataSource.query(`DROP INDEX IF EXISTS academic_work_plan."Docente_personaId_key"`);
      await this.dataSource.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS "Docente_personaId_periodoCarga_key"
        ON academic_work_plan."Docente" ("personaId", COALESCE("periodoCarga", ''))
        WHERE "eliminadoRund" = false
      `);
    } catch (error: any) {
      this.logger.warn(`No se pudieron verificar columnas RUND Excel en Docente: ${error?.message || error}`);
    }
  }

  private async getTerritoriales(db: DataSource | EntityManager = this.dataSource): Promise<AuthSeccionalTerritorial[]> {
    const rows = await db.query(
      `
      SELECT
        id_seccional::text AS id,
        nom_seccional AS nombre,
        cod_seccional AS codigo
      FROM auth.seccionales
      ORDER BY nom_seccional ASC
      `,
    );
    return rows.map((row: any) => ({
      id: String(row.id),
      nombre: row.nombre,
      codigo: row.codigo ?? null,
    }));
  }

  private async getNextAuthLegacyPersonId(manager: any): Promise<string | null> {
    const [columnInfo] = await manager.query(
      `
        SELECT column_default
        FROM information_schema.columns
        WHERE table_schema = 'auth'
          AND table_name = 'personas'
          AND column_name = 'id_tercero'
        LIMIT 1
      `,
    );

    if (!columnInfo) return null;

    const columnDefault = typeof columnInfo.column_default === 'string' ? columnInfo.column_default : null;
    if (columnDefault?.includes('nextval')) {
      const [nextValue] = await manager.query(
        `SELECT nextval(pg_get_serial_sequence($1, 'id_tercero')) AS next_id`,
        ['auth.personas'],
      );
      return String(nextValue.next_id);
    }

    await manager.query(`LOCK TABLE auth.personas IN EXCLUSIVE MODE`);
    const [nextValue] = await manager.query(
      `SELECT COALESCE(MAX(id_tercero), 0) + 1 AS next_id FROM auth.personas`,
    );
    return String(nextValue.next_id);
  }

  private resolveNotificationsBaseUrl(): string {
    const direct = process.env.NOTIFICATIONS_SERVICE_URL || process.env.NOTIFICATION_SERVICE_URL;
    if (direct) return direct.replace(/\/$/, '');
    if ((process.env.NODE_ENV || 'development') !== 'production') return 'http://localhost:3009';
    return 'http://notifications-service:3009';
  }

  async notifyBulkAccounts(results: any[]) {
    const pending = results.filter(row => row.authUserCreated);
    for (let i = 0; i < pending.length; i += 4) {
      await Promise.all(pending.slice(i, i + 4).map(row =>
        this.sendWelcomeEmail(row.email, row.email, row.documentNumber, row.fullName, AbortSignal.timeout(15000))));
    }
  }

  private async sendWelcomeEmail(to: string, username: string, password: string, fullName: string, signal?: AbortSignal): Promise<{ sent: boolean; error?: string }> {
    const baseUrl = this.resolveNotificationsBaseUrl();
    const subject = 'Credenciales de acceso - Banco de Docentes ESAP';
    const text = [
      `Hola ${fullName},`,
      '',
      'Tu usuario docente fue creado en la plataforma ESAP.',
      `Usuario: ${username}`,
      `Contraseña temporal: ${password}`,
      '',
      'Por seguridad, cambia tu contraseña en el primer ingreso.',
    ].join('\n');
    const html = `
      <p>Hola ${fullName},</p>
      <p>Tu usuario docente fue creado en la plataforma ESAP.</p>
      <p><strong>Usuario:</strong> ${username}<br><strong>Contraseña temporal:</strong> ${password}</p>
      <p>Por seguridad, cambia tu contraseña en el primer ingreso.</p>
    `;

    try {
      const response = await fetch(`${baseUrl}/api/v1/emails/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal,
        // Credenciales de acceso: la configuración de notificaciones lo trae como obligatorio.
        body: JSON.stringify({ to, subject, text, html, modulo: 'pta', evento: 'rund_credenciales_docente' }),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        const error = `notifications-service ${response.status}: ${body}`;
        this.logger.warn(`No se pudo enviar bienvenida a ${to}: ${error}`);
        return { sent: false, error };
      }

      return { sent: true };
    } catch (error: any) {
      const message = error?.message || String(error);
      this.logger.warn(`No se pudo conectar a notifications-service (${baseUrl}) para ${to}: ${message}`);
      return { sent: false, error: message };
    }
  }

  /** URL pública del frontend (shell) para armar enlaces de autogestión. */
  private resolvePublicAppUrl(): string {
    const direct = process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL;
    return (direct || 'http://localhost:3000').replace(/\/$/, '');
  }

  /**
   * Envío genérico de correo vía notifications-service. No lanza: devuelve {sent,error}.
   * `evento` es la clave con la que la configuración de notificaciones (EFDS-2406)
   * decide si el correo sale.
   */
  private async sendEmail(to: string, subject: string, text: string, html: string, evento: string): Promise<{ sent: boolean; error?: string }> {
    const baseUrl = this.resolveNotificationsBaseUrl();
    try {
      const response = await fetch(`${baseUrl}/api/v1/emails/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, subject, text, html, modulo: 'pta', evento }),
      });
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        const error = `notifications-service ${response.status}: ${body}`;
        this.logger.warn(`No se pudo enviar correo a ${to}: ${error}`);
        return { sent: false, error };
      }
      return { sent: true };
    } catch (error: any) {
      const message = error?.message || String(error);
      this.logger.warn(`No se pudo conectar a notifications-service (${baseUrl}) para ${to}: ${message}`);
      return { sent: false, error: message };
    }
  }

  private authDocentesBaseSql() {
    return `
      WITH auth_docentes AS (
        SELECT
          u.id_user AS usuario_id,
          u.username,
          u.is_active AS activo,
          CASE
            WHEN UPPER(COALESCE(NULLIF(TRIM(d.estado), ''), CASE WHEN COALESCE(u.is_active, true) THEN 'ACTIVO' ELSE 'INACTIVO' END)) IN ('INACTIVO', 'RETIRADO', 'RETIRADO_DOCENTE', 'TERMINADO', 'DESVINCULADO') THEN false
            WHEN UPPER(COALESCE(NULLIF(TRIM(d.estado), ''), CASE WHEN COALESCE(u.is_active, true) THEN 'ACTIVO' ELSE 'INACTIVO' END)) = 'ACTIVO' THEN true
            ELSE COALESCE(u.is_active, true)
          END AS activo_efectivo,
          CASE
            WHEN UPPER(COALESCE(NULLIF(TRIM(d.estado), ''), CASE WHEN COALESCE(u.is_active, true) THEN 'ACTIVO' ELSE 'INACTIVO' END)) IN ('INACTIVO', 'RETIRADO', 'RETIRADO_DOCENTE', 'TERMINADO', 'DESVINCULADO') THEN 'INACTIVO'
            ELSE 'ACTIVO'
          END AS estado_efectivo,
          u.created_at,
          u.updated_at,
          p.id_person AS persona_id,
          p.num_identificacion AS documento_identidad,
          p.tip_identificacion AS tipo_documento,
          p.nom_largo AS nombre_completo,
          p.nom_tercero AS primer_nombre,
          p.pri_apellido AS primer_apellido,
          p.seg_apellido AS segundo_apellido,
          p.gen_tercero AS genero,
          p.fec_nacimiento AS fecha_nacimiento,
          p.dir_email AS email,
          p.tel_celular AS telefono,
          p.id_seccional AS auth_territorial_id,
          sec.nom_seccional AS auth_territorial,
          sec.cod_seccional AS auth_territorial_codigo,
          p.id_sede AS auth_sede_id,
          sede.nom_sede AS auth_sede,
          d.id AS docente_id,
          d."ordenListado" AS orden_listado,
          d."tipoVinculacion" AS vinculacion_codigo,
          d."vinculacionDisplay" AS vinculacion,
          d.dedicacion AS dedicacion_codigo,
          d."dedicacionDisplay" AS dedicacion,
          d."dedicacionHorasSemana" AS dedicacion_horas_semana,
          COALESCE(d."territorialId", p.id_seccional::text) AS territorial_id,
          COALESCE(NULLIF(BTRIM(d."territorialReportada"), ''), doc_sec.nom_seccional, sec.nom_seccional) AS territorial,
          d."territorialReportada" AS territorial_reportada,
          doc_sec.nom_seccional AS territorial_catalogo,
          COALESCE(doc_sec.cod_seccional, sec.cod_seccional) AS territorial_codigo,
          COALESCE(d."sedeId", p.id_sede::text) AS sede_id,
          COALESCE(doc_sede.nom_sede, sede.nom_sede) AS sede,
          d.escalafon AS categoria,
          d."nucleoTematico" AS nucleo_tematico,
          d."nivelFormacion" AS nivel_formacion,
          d."perfilAcademicoPro" AS perfil_academico_pro,
          d."perfilAcademico" AS perfil_academico,
          d.pregrado,
          d.especializacion,
          d.maestria,
          d.doctorado,
          d."posDoctorado" AS posdoctorado,
          d."titulosAdicionales" AS titulos_adicionales,
          d.investigacion,
          d."origenVinculacion" AS origen_vinculacion,
          d."actoAdministrativoVinculacion" AS acto_administrativo_vinculacion,
          d."correoInstitucional" AS correo_institucional,
          d."correoAlternativo" AS correo_personal,
          d."sexoBiologico" AS sexo_biologico,
          d."ultimaEvaluacion" AS ultima_evaluacion,
          d."situacionAdministrativa" AS situacion_administrativa,
          d."situacionCategoria" AS situacion_categoria,
          d."fechaInicioVinculacion" AS inicio_vinculacion,
          d."fechaFinVinculacion" AS fin_vinculacion,
          d."decisionPeriodoPrueba" AS decision_periodo_prueba,
          d."decisionComiteIncorporacion" AS decision_comite_incorporacion,
          d."puntajeSalarial" AS puntaje_salarial,
          d."edadReferencia" AS edad_referencia,
          d."rangoEdad" AS rango_edad,
          d."horasAsignables" AS horas_programables,
          CASE WHEN d.id IS NULL THEN NULL
               WHEN UPPER(BTRIM(d.dedicacion)) IN ('TC', 'TIEMPO COMPLETO', 'TIEMPO_COMPLETO')
                 AND d."horasAsignables" IN (${HORAS_PTA_PLANTA.join(', ')}) THEN 'PLANTA'
               ELSE 'CATEDRA'
          END AS clase_docente,
          d."regimenNormativo" AS regimen_normativo,
          d."periodoCarga" AS periodo_carga,
          d."updatedAt" AS docente_updated_at,
          d.observaciones AS observaciones,
          d."idRund" AS id_rund,
          d."estadoAprobacion" AS estado_aprobacion,
          d.completitud,
          d.estado AS estado,
          ARRAY(
            SELECT DISTINCT r2.code
            FROM auth.user_roles ur2
            INNER JOIN auth.role r2 ON r2.id = ur2.id_rol AND COALESCE(r2.is_active, true) = true
            WHERE ur2.id_user = u.id_user
              AND COALESCE(ur2.is_active, true) = true
            ORDER BY r2.code
          ) AS roles
        FROM auth."user" u
        INNER JOIN auth.personas p ON p.id_person = u.id_person
        LEFT JOIN auth.seccionales sec ON sec.id_seccional = p.id_seccional
        LEFT JOIN auth.sedes sede ON sede.id_sede = p.id_sede
        LEFT JOIN academic_work_plan."Docente" d ON d."personaId"::text = p.id_person::text
        LEFT JOIN auth.seccionales doc_sec ON doc_sec.id_seccional::text = d."territorialId"
        LEFT JOIN auth.sedes doc_sede ON doc_sede.id_sede::text = d."sedeId"
        WHERE COALESCE(d."eliminadoRund", false) = false AND EXISTS (
          SELECT 1
          FROM auth.user_roles ur
          INNER JOIN auth.role r ON r.id = ur.id_rol AND COALESCE(r.is_active, true) = true
          WHERE ur.id_user = u.id_user
            AND COALESCE(ur.is_active, true) = true
            AND (UPPER(r.code) = 'DOCENTE' OR UPPER(r.name) = 'DOCENTE')
        )
      )
    `;
  }

  private buildAuthDocentesFilters(filters: { territorial?: string; dedicacion?: string; vinculacion?: string; estado?: string; search?: string; periodoCarga?: string; categoria?: string; genero?: string; nivelFormacion?: string; nucleoTematico?: string; convocatoria?: string; clase?: string; periodoPrueba?: string }, params: any[]) {
    const conditions: string[] = [];

    if (filters.territorial === 'SIN_TERRITORIAL') {
      conditions.push(`COALESCE(NULLIF(TRIM(territorial), ''), NULLIF(TRIM(auth_territorial), '')) IS NULL`);
    } else if (filters.territorial) {
      params.push(filters.territorial);
      const idx = params.length;
      conditions.push(`(
        auth_territorial_id::text = $${idx}
        OR territorial_id::text = $${idx}
        OR auth_territorial ILIKE $${idx}
        OR territorial ILIKE $${idx}
        OR ${territorialLookupSql('territorial')} = ${territorialLookupSql(`$${idx}::text`)}
        OR ${territorialLookupSql('auth_territorial')} = ${territorialLookupSql(`$${idx}::text`)}
        OR EXISTS (
          SELECT 1 FROM auth.seccionales filtro_sec
          WHERE filtro_sec.id_seccional::text = $${idx}
            AND ${territorialLookupSql('territorial')} = ${territorialLookupSql('filtro_sec.nom_seccional')}
        )
      )`);
    }

    if (filters.dedicacion === 'SIN_DEDICACION') {
      conditions.push(`NULLIF(TRIM(dedicacion_codigo), '') IS NULL`);
    } else if (filters.dedicacion) {
      params.push(filters.dedicacion);
      conditions.push(`dedicacion_codigo = $${params.length}`);
    }

    const claseFiltro = normalizarClaseDocente(filters.clase);
    if (claseFiltro) {
      params.push(claseFiltro);
      conditions.push(`clase_docente = $${params.length}`);
    }

    // HU 2424: «EN_PRUEBA» = vinculación Periodo de prueba; «PENDIENTE» = año cumplido, activo y sin decisión del comité.
    const pruebaFiltro = String(filters.periodoPrueba || '').trim().toUpperCase();
    if (pruebaFiltro === 'EN_PRUEBA' || pruebaFiltro === 'PENDIENTE') {
      params.push(PERIODO_PRUEBA_CODIGO);
      conditions.push(`vinculacion_codigo = $${params.length}`);
      if (pruebaFiltro === 'PENDIENTE') {
        conditions.push(`estado_efectivo = 'ACTIVO' AND decision_periodo_prueba IS NULL AND inicio_vinculacion IS NOT NULL
          AND (inicio_vinculacion::date + interval '1 year')::date <= (now() AT TIME ZONE 'America/Bogota')::date`);
      }
    }

    if (filters.estado) {
      const estado = String(filters.estado).trim().toUpperCase();
      if (estado === 'ACTIVO' || estado === 'INACTIVO') {
        params.push(estado);
        conditions.push(`estado_efectivo = $${params.length}`);
      }
    }

    if (filters.vinculacion) {
      params.push(filters.vinculacion);
      const idx = params.length;
      conditions.push(`(
        vinculacion_codigo = $${idx}
        OR LOWER(vinculacion) = LOWER($${idx})
      )`);
    }

    if (filters.periodoCarga) {
      params.push(filters.periodoCarga);
      conditions.push(`periodo_carga = $${params.length}`);
    }

    if (filters.convocatoria) {
      params.push(convocatoriaKey(filters.convocatoria));
      conditions.push(`EXISTS (SELECT 1 FROM (${CONVOCATORIA_MEMBERS_SQL}) cm
        WHERE cm.docente_id=auth_docentes.docente_id::text AND cm.periodo=auth_docentes.periodo_carga
          AND cm.clave=$${params.length})`);
    }

    if (filters.categoria) {
      params.push(filters.categoria);
      conditions.push(`LOWER(categoria) = LOWER($${params.length})`);
    }

    if (filters.genero) {
      params.push(filters.genero);
      conditions.push(`LOWER(genero) = LOWER($${params.length})`);
    }

    if (filters.nivelFormacion) {
      params.push(filters.nivelFormacion);
      conditions.push(`LOWER(nivel_formacion) = LOWER($${params.length})`);
    }

    if (filters.nucleoTematico) {
      params.push(filters.nucleoTematico);
      conditions.push(`LOWER(nucleo_tematico) = LOWER($${params.length})`);
    }

    if (filters.search) {
      params.push(`%${filters.search}%`);
      const idx = params.length;
      conditions.push(`(
        documento_identidad ILIKE $${idx}
        OR nombre_completo ILIKE $${idx}
        OR primer_nombre ILIKE $${idx}
        OR primer_apellido ILIKE $${idx}
        OR email ILIKE $${idx}
        OR username ILIKE $${idx}
        OR correo_institucional ILIKE $${idx}
      )`);
    }

    return conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  }

  async list(filters: { territorial?: string; dedicacion?: string; vinculacion?: string; estado?: string; search?: string; periodoCarga?: string; categoria?: string; genero?: string; nivelFormacion?: string; nucleoTematico?: string; convocatoria?: string; clase?: string; periodoPrueba?: string; page?: number; limit?: number }) {
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(200, Math.max(1, filters.limit || 50));
    const skip = (page - 1) * limit;
    const params: any[] = [];
    const where = this.buildAuthDocentesFilters(filters, params);
    const baseSql = this.authDocentesBaseSql();

    const countRows = await this.dataSource.query(
      `${baseSql} SELECT COUNT(*)::int AS total FROM auth_docentes ${where}`,
      params,
    );
    const total = Number(countRows[0]?.total || 0);

    params.push(limit, skip);
    const rows = await this.dataSource.query(
      `
      ${baseSql}, convocatoria_docentes AS (
        SELECT docente_id AS docente_ref,periodo AS periodo_ref,array_agg(nombre ORDER BY nombre) AS nombres
        FROM (SELECT docente_id,periodo,clave,MIN(nombre) AS nombre
          FROM (${CONVOCATORIA_MEMBERS_SQL}) cm GROUP BY docente_id,periodo,clave) members
        GROUP BY docente_id,periodo
      )
      SELECT auth_docentes.*,COALESCE(cv.nombres,ARRAY[]::text[]) AS convocatorias
      FROM auth_docentes
      LEFT JOIN convocatoria_docentes cv ON cv.docente_ref=auth_docentes.docente_id::text AND cv.periodo_ref=auth_docentes.periodo_carga
      ${where}
      ORDER BY orden_listado ASC NULLS LAST, nombre_completo ASC
      LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );

    return { data: rows.map(buildAuthBancoDocenteResponse), total, page, limit, pages: Math.ceil(total / limit) };
  }

  async getById(id: string, periodoCarga?: string) {
    const rows = await this.dataSource.query(
      `
      ${this.authDocentesBaseSql()}
      SELECT *
      FROM auth_docentes
      WHERE (
        usuario_id::text = $1
        OR persona_id::text = $1
        OR docente_id::text = $1
        OR UPPER(regexp_replace(BTRIM(documento_identidad), '\\.', '', 'g')) = UPPER(regexp_replace(BTRIM($1::text), '\\.', '', 'g'))
      )
        AND ($2::text IS NULL OR periodo_carga = $2::text)
      ORDER BY
        CASE WHEN $2::text IS NOT NULL AND periodo_carga = $2::text THEN 0 ELSE 1 END,
        CASE WHEN id_rund IS NOT NULL THEN 0 ELSE 1 END,
        CASE WHEN periodo_carga IS NOT NULL THEN 0 ELSE 1 END,
        docente_updated_at DESC NULLS LAST,
        updated_at DESC NULLS LAST
      LIMIT 1
      `,
      [id, periodoCarga || null],
    );
    if (!rows[0]) {
      const periodMessage = periodoCarga ? ` para el periodo ${periodoCarga}` : '';
      throw new NotFoundException(`Docente ${id} no encontrado${periodMessage}`);
    }
    return buildAuthBancoDocenteResponse(rows[0]);
  }

  async previewRegistroDeletion(body: any) {
    const params: any[] = [];
    const allowed = ['territorial', 'dedicacion', 'vinculacion', 'estado', 'search', 'periodoCarga', 'convocatoria', 'periodoPrueba'];
    const filters: any = {};
    if (body?.ids !== undefined) {
      params.push(deletionIds(body.ids));
    } else {
      if (body?.todosFiltrados !== true || !body.filters || typeof body.filters !== 'object') {
        throw new BadRequestException('Seleccione los registros que desea eliminar.');
      }
      for (const key of allowed) {
        const value = body.filters[key];
        if (value !== undefined && value !== '') {
          if (typeof value !== 'string' || value.length > 250) throw new BadRequestException('Los filtros de eliminación no son válidos.');
          filters[key] = value;
        }
      }
    }
    let where = params.length ? 'WHERE docente_id::text=ANY($1::text[])' : this.buildAuthDocentesFilters(filters, params);
    if (body?.excluirIds !== undefined) {
      if (body?.ids !== undefined || !Array.isArray(body.excluirIds)) throw new BadRequestException('Las exclusiones de selección no son válidas.');
      if (body.excluirIds.length) {
        params.push(deletionIds(body.excluirIds));
        where += `${where ? ' AND' : 'WHERE'} NOT (docente_id::text=ANY($${params.length}::text[]))`;
      }
    }
    const rows = await this.dataSource.query(`${this.authDocentesBaseSql()}
      SELECT DISTINCT docente_id AS id, nombre_completo, documento_identidad, periodo_carga,
        docente_updated_at AS "updatedAt" FROM auth_docentes ${where}
      ${where ? 'AND' : 'WHERE'} docente_id IS NOT NULL ORDER BY docente_id LIMIT 10001`, params);
    if (!rows.length) throw new BadRequestException('No hay registros RUND disponibles para eliminar.');
    if (rows.length > 10000) throw new BadRequestException('Seleccione un periodo o reduzca los filtros: el máximo por operación es 10.000 registros.');
    if (body?.ids !== undefined && rows.length !== params[0].length) throw new BadRequestException('Algunos registros ya no están disponibles. Actualice el listado.');
    return { ids: rows.map(row => row.id), fingerprint: deletionFingerprint(rows), total: rows.length,
      registros: rows.map(({ updatedAt, ...row }) => row) };
  }

  async eliminarRegistros(body: any, actorId: string, ip?: string) {
    return confirmRundDeletion(this.dataSource, body, actorId, ip);
  }

  /**
   * REQ-RUND-F002 — Cabezote del perfil docente (solo lectura).
   * Reutiliza el perfil consolidado y le agrega el canal de origen del
   * registro, necesario para trazar la procedencia de `ultima_evaluacion`.
   * El puntaje salarial sale crudo: lo enmascara `protectRundSensitiveData`
   * en el controlador, igual que el resto de respuestas RUND.
   */
  async getPerfilCabezote(id: string, periodoCarga?: string): Promise<RundPerfilCabezote> {
    const perfil = await this.getById(id, periodoCarga);
    let canalOrigen: string | null = null;
    if (perfil?.docente_id) {
      try {
        const docente = await this.docenteRepo.findOne({
          where: { id: String(perfil.docente_id) },
          select: { canalOrigen: true },
        });
        canalOrigen = docente?.canalOrigen ?? null;
      } catch {
        // Sin el canal el origen queda como REGISTRO_RUND; el cabezote no se bloquea por esto.
      }
    }
    return buildRundPerfilCabezote({ ...perfil, canal_origen: canalOrigen });
  }

  /**
   * RUND-013 — Edita un solo dato de contacto desde el cabezote.
   * No exige soporte documental (a diferencia de `updateDocente`): es una
   * corrección puntual de contacto. Deja rastro en `RundAprobacionLog` con
   * usuario, fecha, valor anterior y valor nuevo. El origen del dato no cambia.
   */
  async updateContactoDocente(id: string, body: {
    campo?: unknown; valor?: unknown; periodoCarga?: string; actorId?: string; ip?: string;
  }): Promise<{ campo: RundContactoCampo; valor: string | null; valor_anterior: string | null }> {
    if (!isRundContactoCampo(body?.campo)) throw new BadRequestException(RUND_CONTACTO_MENSAJES.campo);
    const campo = body.campo;
    const docenteId = await this.resolveDocenteId(id, body.periodoCarga);

    return this.dataSource.transaction(async (manager) => {
      const docente = await manager.findOne(DocenteEntity, { where: { id: docenteId }, lock: { mode: 'pessimistic_write' } });
      if (!docente) throw new NotFoundException(`Docente ${id} no encontrado`);
      const personaRows = await manager.query(
        `SELECT id_person, dir_email, tel_celular FROM auth.personas WHERE id_person::text = $1 LIMIT 1`,
        [docente.personaId],
      );
      const persona = personaRows[0];
      if (!persona) throw new NotFoundException('No se encontró la persona asociada al docente.');

      const anterior = campo === 'CORREO_INSTITUCIONAL' ? (docente.correoInstitucional ?? persona.dir_email ?? null)
        : campo === 'CORREO_ALTERNATIVO' ? (docente.correoAlternativo ?? null)
          : (persona.tel_celular ?? null);
      const otroCorreo = campo === 'CORREO_INSTITUCIONAL' ? docente.correoAlternativo
        : campo === 'CORREO_ALTERNATIVO' ? (docente.correoInstitucional ?? persona.dir_email) : null;
      const nuevo = normalizarContacto(campo, body.valor, otroCorreo);

      if ((anterior ?? null) === nuevo) return { campo, valor: nuevo, valor_anterior: anterior };

      if (campo === 'TELEFONO') {
        await manager.query(
          `UPDATE auth.personas SET tel_celular = $2, fec_modificacion = CURRENT_DATE WHERE id_person = $1`,
          [docente.personaId, nuevo],
        );
      } else if (campo === 'CORREO_ALTERNATIVO') {
        await manager.update(DocenteEntity, { id: docenteId }, { correoAlternativo: nuevo } as any);
      } else {
        // El correo institucional también es el usuario de ingreso: no puede duplicar a otra cuenta.
        const duplicado = await manager.query(
          `SELECT 1 FROM auth."user" WHERE LOWER(username) = $1 AND id_person::text <> $2 LIMIT 1`,
          [nuevo, String(docente.personaId)],
        );
        if (duplicado[0]) {
          throw new BadRequestException({
            message: 'Ya existe otra cuenta con ese correo institucional.',
            columna: campo, datoErrado: nuevo, valorEsperado: 'Un correo institucional no registrado',
          });
        }
        await manager.update(DocenteEntity, { id: docenteId }, { correoInstitucional: nuevo } as any);
        await manager.query(
          `UPDATE auth.personas SET dir_email = $2, fec_modificacion = CURRENT_DATE WHERE id_person = $1`,
          [docente.personaId, nuevo],
        );
        await manager.query(
          `UPDATE auth."user" SET username = $2, updated_at = now() WHERE id_person = $1`,
          [docente.personaId, nuevo],
        );
      }

      await this.writeAuditWithManager(manager, {
        docenteId,
        accion: 'EDITAR_CONTACTO',
        actorId: body.actorId || 'SISTEMA',
        canalOrigen: 'CABEZOTE',
        campoAfectado: campo,
        datoPrevio: anterior ?? undefined,
        datoNuevo: nuevo ?? undefined,
        ip: body.ip,
        metadata: { origen: 'cabezote-perfil-docente' },
      });
      return { campo, valor: nuevo, valor_anterior: anterior };
    });
  }

  /**
   * Registra el título que el usuario escribe al cargar un diploma desde la tabla de soportes. No exige soporte de
   * edición porque el diploma que se carga a continuación es el soporte. Deja rastro en `RundAprobacionLog`.
   */
  async registrarTituloDesdeSoporte(id: string, body: { tipoSoporte?: string; titulo?: unknown; actorId?: string; ip?: string }):
    Promise<{ nivel: NivelTitulo; destino: 'principal' | 'adicional'; titulo: string }> {
    const nivel = NIVEL_POR_SOPORTE_TITULO[String(body?.tipoSoporte || '')];
    if (!nivel) throw new BadRequestException('Este soporte no admite registrar un título.');
    const docenteId = await this.resolveDocenteId(id);
    return this.dataSource.transaction(async (manager) => {
      const docente = await manager.findOne(DocenteEntity, { where: { id: docenteId }, lock: { mode: 'pessimistic_write' } });
      if (!docente) throw new NotFoundException(`Docente ${id} no encontrado`);
      const guardados = titulosAdicionalesGuardados(docente.titulosAdicionales);
      const decision = decidirTituloSoporte((docente as any)[nivel], guardados[nivel] || [], body.titulo);
      const etiqueta = nivel === 'posDoctorado' ? 'POSDOCTORADO' : nivel.toUpperCase();
      let campo: string;
      let anterior: string | null;
      if (decision.destino === 'principal') {
        await manager.update(DocenteEntity, { id: docenteId }, { [nivel]: decision.principal } as any);
        campo = etiqueta;
        anterior = hasRundDataValue((docente as any)[nivel]) ? String((docente as any)[nivel]) : null;
      } else {
        const nuevos = { ...guardados, [nivel]: decision.adicionales };
        await manager.update(DocenteEntity, { id: docenteId }, { titulosAdicionales: nuevos } as any);
        campo = `TITULOS_ADICIONALES_${etiqueta}`;
        anterior = (guardados[nivel] || []).join('; ') || null;
      }
      const nuevo = decision.destino === 'principal' ? decision.titulo : decision.adicionales.join('; ');
      await this.writeAuditWithManager(manager, {
        docenteId,
        bloque: 'FORMACION',
        accion: 'EDITAR_TITULO_FORMACION',
        actorId: body.actorId || 'SISTEMA',
        canalOrigen: 'TABLA_SOPORTES',
        campoAfectado: campo,
        datoPrevio: anterior ?? undefined,
        datoNuevo: nuevo,
        ip: body.ip,
        metadata: { origen: 'tabla-soportes-codificacion', tipoSoporte: body.tipoSoporte, cambios: { [campo]: { anterior, nuevo } } },
      });
      return { nivel, destino: decision.destino, titulo: decision.titulo };
    });
  }

  /**
   * Cambia el nombre de un título de formación (precargado o adicional) o lo quita de la lista del nivel.
   * Se invoca desde la tabla de soportes; deja rastro en `RundAprobacionLog` con valor anterior y nuevo.
   */
  private async modificarTituloFormacion(id: string, modo: 'editar' | 'eliminar',
    body: { tipoSoporte?: string; titulo?: unknown; nuevoTitulo?: unknown; actorId?: string; ip?: string }): Promise<{ nivel: NivelTitulo; titulo: string | null; anterior: string }> {
    const nivel = NIVEL_POR_SOPORTE_TITULO[String(body?.tipoSoporte || '')];
    if (!nivel) throw new BadRequestException('Este soporte no admite títulos.');
    const docenteId = await this.resolveDocenteId(id);
    return this.dataSource.transaction(async (manager) => {
      const docente = await manager.findOne(DocenteEntity, { where: { id: docenteId }, lock: { mode: 'pessimistic_write' } });
      if (!docente) throw new NotFoundException(`Docente ${id} no encontrado`);
      const guardados = titulosAdicionalesGuardados(docente.titulosAdicionales);
      const cambio: CambioTitulo = modo === 'editar'
        ? renombrarTitulo((docente as any)[nivel], guardados[nivel] || [], body.titulo, body.nuevoTitulo)
        : quitarTitulo((docente as any)[nivel], guardados[nivel] || [], body.titulo);
      const etiqueta = nivel === 'posDoctorado' ? 'POSDOCTORADO' : nivel.toUpperCase();
      const adicionales = { ...guardados } as Record<string, string[]>;
      if (cambio.adicionales.length) adicionales[nivel] = cambio.adicionales; else delete adicionales[nivel];
      const anteriorPrincipal = hasRundDataValue((docente as any)[nivel]) ? String((docente as any)[nivel]) : null;
      await manager.update(DocenteEntity, { id: docenteId }, { [nivel]: cambio.principal, titulosAdicionales: Object.keys(adicionales).length ? adicionales : null } as any);
      const cambios: Record<string, { anterior: string | null; nuevo: string | null }> = {};
      if ((cambio.principal ?? null) !== anteriorPrincipal) cambios[etiqueta] = { anterior: anteriorPrincipal, nuevo: cambio.principal ?? null };
      const antes = (guardados[nivel] || []).join('; ') || null;
      const despues = cambio.adicionales.join('; ') || null;
      if (antes !== despues) cambios[`TITULOS_ADICIONALES_${etiqueta}`] = { anterior: antes, nuevo: despues };
      const campos = Object.keys(cambios);
      await this.writeAuditWithManager(manager, {
        docenteId, bloque: 'FORMACION',
        accion: modo === 'editar' ? 'EDITAR_TITULO_FORMACION' : 'ELIMINAR_TITULO_FORMACION',
        actorId: body.actorId || 'SISTEMA', canalOrigen: 'TABLA_SOPORTES',
        campoAfectado: campos.join(','),
        datoPrevio: campos.length === 1 ? cambios[campos[0]].anterior ?? undefined : undefined,
        datoNuevo: campos.length === 1 ? cambios[campos[0]].nuevo ?? undefined : undefined,
        observacion: modo === 'editar' ? `«${cambio.anterior}» → «${cambio.nuevo}»` : `Se eliminó «${cambio.anterior}»`,
        ip: body.ip,
        metadata: { origen: 'tabla-soportes-codificacion', tipoSoporte: body.tipoSoporte, cambios },
      });
      return { nivel, titulo: cambio.nuevo, anterior: cambio.anterior };
    });
  }

  editarTituloFormacion(id: string, body: { tipoSoporte?: string; titulo?: unknown; nuevoTitulo?: unknown; actorId?: string; ip?: string }) {
    return this.modificarTituloFormacion(id, 'editar', body);
  }

  eliminarTituloFormacion(id: string, body: { tipoSoporte?: string; titulo?: unknown; actorId?: string; ip?: string }) {
    return this.modificarTituloFormacion(id, 'eliminar', body);
  }

  private async writeAuditWithManager(manager: any, entry: {
    docenteId: string;
    bloque?: string;
    accion: string;
    actorId: string;
    canalOrigen?: string;
    campoAfectado?: string;
    datoPrevio?: string;
    datoNuevo?: string;
    observacion?: string;
    soporteId?: string;
    ip?: string;
    metadata?: Record<string, any>;
  }): Promise<void> {
    await manager.query(
      `INSERT INTO academic_work_plan."RundAprobacionLog"
       (id, docente_id, bloque, accion, actor_id, canal_origen, campo_afectado,
        dato_previo, dato_nuevo, observacion, soporte_id, ip, metadata, "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, NOW())`,
      [
        randomUUID(), entry.docenteId, entry.bloque || null, entry.accion,
        entry.actorId, entry.canalOrigen || null, entry.campoAfectado || null,
        entry.datoPrevio || null, entry.datoNuevo || null, entry.observacion || null,
        entry.soporteId || null, entry.ip || null, JSON.stringify(entry.metadata || {}),
      ],
    );
  }

  private async createBulkSupport(support: BulkSupport, actorId: string, ip?: string, trace?: any, convocatoria: Record<string, any> = {}, db: DataSource | EntityManager = this.dataSource): Promise<string> {
    const id = randomUUID();
    const sha256 = createHash('sha256').update(support.content).digest('hex');
    await db.query(
      `INSERT INTO academic_work_plan."RundCargaMasiva"
       (id, nombre_archivo, tipo_mime, tamano_bytes, sha256, contenido,
        actor_id, justificacion, ip, estado, resumen, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PROCESANDO', $10::jsonb, NOW(), NOW())`,
      [
        id, support.fileName, support.mimeType, support.content.length, sha256,
        support.content, actorId, support.justificacion || 'Carga masiva de perfiles docentes RUND', ip || null,
        JSON.stringify({ ...convocatoria, ...(trace ? { trazabilidad: trace } : {}) }),
      ],
    );
    return id;
  }

  private async finishBulkSupport(id: string, summary: Record<string, any>, estado: 'COMPLETADA' | 'COMPLETADA_CON_ERRORES' | 'FALLIDA', db: DataSource | EntityManager = this.dataSource): Promise<void> {
    await db.query(
      `UPDATE academic_work_plan."RundCargaMasiva"
       SET estado = $2, resumen = $3::jsonb, "updatedAt" = NOW()
       WHERE id = $1`,
      [id, estado, JSON.stringify(summary)],
    );
  }

  async upsertDocente(rawPayload: any, options: UpsertDocenteOptions = {}) {
    const payload = normalizeBancoDocentePayload(rawPayload, options.bulkImport);
    // Canal 3 (autogestión): validación mínima; el resto lo completa GGP.
    if (options.relaxValidation) {
      validatePayloadAutogestion(payload);
    } else {
      validatePayload(payload);
      if (options.bulkImport) validateBulkDocumentFormat(payload);
      if (rawPayload?.canal_origen === 'MODAL') {
        validateManualBancoDocentePayload(payload, rawPayload);
      }
    }

    const territoriales = options.territoriales ?? await this.getTerritoriales(options.outerManager);
    let territorial = territoriales.find((t) => normalizeLookupText(t.nombre) === normalizeLookupText(payload.territorialNombre)) || findTerritorialMatch(territoriales, payload.territorialNombre);
    if (!territorial?.id) {
      // En autogestión el docente puede no conocer su territorial; usamos una por
      // defecto para no bloquear el autoregistro (GGP la corrige en validación).
      if (options.relaxValidation && territoriales.length > 0) {
        territorial = territoriales.find((t) => normalizeLookupText(t.nombre) === normalizeLookupText('Sede Central')) || territoriales[0];
      } else if (!options.bulkImport && !options.preserveTerritorial) {
        throw new BadRequestException({
          message: `La territorial "${payload.territorialNombre}" no existe en el catálogo.`,
          columna: 'TERRITORIAL',
          datoErrado: payload.territorialNombre,
          valorEsperado: 'Sede válida'
        });
      }
    }

    const runWithManager = async (manager: any) => {
      const emailFinal = payload.correoInstitucional!.toLowerCase().trim();
      const phoneFinal = normalizePhoneForAuth(payload.telefono, options.bulkImport === true);
      if (options.bulkImport && normalizeRundPhones(payload.telefono) === null) {
        payload.observaciones = [payload.observaciones, 'Teléfono conservado como se reportó en el archivo. Requiere revisión de formato.'].filter(Boolean).join('. ');
      }
      const finalFullName = payload.fullName || [payload.primer_nombre, payload.segundo_nombre, payload.primer_apellido, payload.segundo_apellido].filter(Boolean).join(' ').trim();
      if (!finalFullName) throw new BadRequestException({
        message: `No se pudo construir el nombre del docente ${payload.documentNumber}.`,
        columna: 'NOMBRE_COMPLETO',
        datoErrado: payload.fullName || '(vacío)',
        valorEsperado: 'Nombres y apellidos completos'
      });

      const existingPersonaRows = await manager.query(
        `
        SELECT *
        FROM auth.personas
        WHERE UPPER(regexp_replace(BTRIM(num_identificacion::text), '\\.', '', 'g'))
            = UPPER(regexp_replace(BTRIM($1::text), '\\.', '', 'g'))
        LIMIT 1
        `,
        [payload.documentNumber],
      );
      let authPersona = existingPersonaRows[0] || null;
      const personaChangedFields: string[] = [];
      const profileChanges: Record<string, { anterior: any; nuevo: any }> = {};

      // Autogestión: el correo fue verificado por OTP y es la llave confiable.
      // Si no encontramos la persona por documento (p.ej. el docente no recordó/
      // escribió mal su cédula), la resolvemos por correo para apuntar al registro
      // correcto y evitar un falso "correo en uso por otra persona".
      if (!authPersona && options.relaxValidation) {
        const byEmailRows = await manager.query(
          `SELECT * FROM auth.personas WHERE LOWER(dir_email) = LOWER($1) LIMIT 1`,
          [emailFinal],
        );
        if (byEmailRows[0]) authPersona = byEmailRows[0];
      }

      const emailConflictRows = await manager.query(
        `
        SELECT owner_id
        FROM (
          SELECT p.id_person::text AS owner_id
          FROM auth.personas p
          WHERE LOWER(p.dir_email) = LOWER($1)
          UNION
          SELECT u.id_person::text AS owner_id
          FROM auth."user" u
          WHERE LOWER(u.username) = LOWER($1)
        ) owners
        WHERE owner_id IS NULL OR $2::uuid IS NULL OR owner_id::uuid <> $2::uuid
        LIMIT 1
        `,
        [emailFinal, authPersona?.id_person || null],
      );

      if (emailConflictRows[0]) {
        throw new BadRequestException({
          message: `El correo ${emailFinal} ya está asociado a otro registro de Personas o Usuarios. Verifique el documento de identidad y el correo institucional de esta fila.`,
          columna: 'CORREO_INSTITUCIONAL',
          datoErrado: emailFinal,
          valorEsperado: 'Correo único'
        });
      }

      const authSeccionalId = !options.preserveTerritorial && territorial?.id ? Number(territorial.id) : null;
      const authPersonId = authPersona?.id_person || randomUUID();
      const firstName = payload.primer_nombre || splitFullName(finalFullName).primer_nombre || 'Docente';
      const lastName = payload.primer_apellido || splitFullName(finalFullName).primer_apellido || null;
      const genderText = normalizeLookupText(payload.genero || 'N');
      const gender = ['m', 'masculino'].includes(genderText) ? 'M'
        : ['f', 'femenino'].includes(genderText) ? 'F'
          : (payload.genero || 'N').trim().toUpperCase().slice(0, 20);

      if (options.bulkImport && /^ejemplo\s+(masculino|femenino)$/i.test(payload.genero || '')) {
        throw new BadRequestException({
          message: 'GENERO contiene un texto de ejemplo. Verifique el dato del docente y seleccione el valor correspondiente.',
          columna: 'GENERO', datoErrado: payload.genero, valorEsperado: 'Masculino o Femenino, sin el prefijo «Ejemplo»',
        });
      }
      if (options.bulkPersonLimits) {
        // Validar el valor que recibirá Personas y señalar la columna editable del Excel.
        const check = (field: string, columna: string, value: string | null | undefined, original = value) => {
          const limit = options.bulkPersonLimits![field];
          if (!limit || !value || Array.from(value).length <= limit) return;
          throw new BadRequestException({
            message: `El valor de ${columna} supera el límite de ${limit} caracteres del campo ${field} en Personas.`,
            columna, datoErrado: original,
            valorEsperado: columna === 'GENERO' ? 'Seleccione el género en la lista de la plantilla.'
              : `Hasta ${limit} caracteres en ${field}`,
          });
        };
        check('gen_tercero', 'GENERO', gender, payload.genero);
        check('num_identificacion', 'DOCUMENTO_IDENTIDAD', payload.documentNumber);
        check('tip_identificacion', 'TIPO_DOCUMENTO', payload.documentType);
        check('nom_largo', 'NOMBRE_COMPLETO', finalFullName);
        check('nom_tercero', 'NOMBRE_COMPLETO', firstName, finalFullName);
        check('pri_apellido', 'NOMBRE_COMPLETO', lastName, finalFullName);
        check('seg_apellido', 'NOMBRE_COMPLETO', payload.segundo_apellido, finalFullName);
        check('dir_email', 'CORREO_INSTITUCIONAL', emailFinal);
        check('tel_celular', 'TELEFONO', phoneFinal, payload.telefono);
      }

      if (!authPersona) {
        const legacyPersonId = await this.getNextAuthLegacyPersonId(manager);
        const columns = [
          'id_person',
          ...(legacyPersonId ? ['id_tercero'] : []),
          'num_identificacion',
          'tip_identificacion',
          'nom_largo',
          'nom_tercero',
          'pri_apellido',
          'seg_apellido',
          'gen_tercero',
          'fec_nacimiento',
          'dir_email',
          'tel_celular',
          'id_seccional',
          'fec_creacion',
          'fec_modificacion',
        ];
        const values = [
          authPersonId,
          ...(legacyPersonId ? [legacyPersonId] : []),
          payload.documentNumber,
          payload.documentType || 'CC',
          finalFullName,
          firstName,
          lastName,
          payload.segundo_apellido,
          gender || 'N',
          formatDateOnly(payload.fechaNacimiento),
          emailFinal,
          phoneFinal,
          authSeccionalId,
        ];
        const placeholders = values.map((_, idx) => `$${idx + 1}`);
        await manager.query(
          `
          INSERT INTO auth.personas (${columns.slice(0, -2).join(', ')}, fec_creacion, fec_modificacion)
          VALUES (${placeholders.join(', ')}, CURRENT_DATE, CURRENT_DATE)
          `,
          values,
        );
        authPersona = { id_person: authPersonId };
      } else {
        const personaCandidates: Record<string, any> = {
          tip_identificacion: payload.documentType || authPersona.tip_identificacion || 'CC',
          nom_largo: finalFullName,
          nom_tercero: firstName,
          pri_apellido: lastName,
          seg_apellido: payload.segundo_apellido,
          gen_tercero: gender || authPersona.gen_tercero || 'N',
          fec_nacimiento: payload.fechaNacimiento || authPersona.fec_nacimiento || null,
          dir_email: emailFinal,
          tel_celular: phoneFinal || authPersona.tel_celular || null,
          id_seccional: authSeccionalId || authPersona.id_seccional || null,
        };
        for (const [field, nextValue] of Object.entries(personaCandidates)) {
          const previousValue = authPersona[field];
          const normalizedPrevious = field === 'fec_nacimiento'
            ? formatDateOnly(previousValue)
            : String(previousValue ?? '').trim();
          const normalizedNext = field === 'fec_nacimiento'
            ? formatDateOnly(nextValue)
            : String(nextValue ?? '').trim();
          if (normalizedNext !== normalizedPrevious) {
            personaChangedFields.push(field);
            profileChanges[field] = { anterior: previousValue ?? null, nuevo: nextValue ?? null };
          }
        }
        if (personaChangedFields.length > 0) {
          await manager.query(
            `
            UPDATE auth.personas
            SET
              tip_identificacion = $2,
              nom_largo = $3,
              nom_tercero = $4,
              pri_apellido = $5,
              seg_apellido = $6,
              gen_tercero = $7,
              fec_nacimiento = $8,
              dir_email = $9,
              tel_celular = $10,
              id_seccional = COALESCE($11, id_seccional),
              fec_modificacion = CURRENT_DATE
            WHERE id_person = $1
            `,
            [
              authPersonId,
              payload.documentType || authPersona.tip_identificacion || 'CC',
              finalFullName,
              firstName,
              lastName,
              payload.segundo_apellido,
              gender || authPersona.gen_tercero || 'N',
              formatDateOnly(payload.fechaNacimiento || authPersona.fec_nacimiento),
              emailFinal,
              phoneFinal || authPersona.tel_celular || null,
              authSeccionalId,
            ],
          );
        }
      }

      const userRows = await manager.query(
        `SELECT * FROM auth."user" WHERE id_person = $1 LIMIT 1`,
        [authPersonId],
      );
      let authUser = userRows[0] || null;
      let authUserCreated = false;

      if (!authUser) {
        // La simulación siempre revierte este usuario. Nunca genera credenciales utilizables.
        const passwordHash = options.preview && options.outerManager ? randomUUID() : await bcrypt.hash(payload.documentNumber!, 10);
        const userId = randomUUID();
        await manager.query(
          `
          INSERT INTO auth."user" (
            id_user,
            public_id,
            username,
            password_hash,
            id_person,
            is_active,
            password_temp,
            created_at,
            updated_at
          )
          VALUES ($1, $2, $3, $4, $5, false, true, now(), now())
          `,
          [userId, randomUUID(), emailFinal, passwordHash, authPersonId],
        );
        authUser = { id_user: userId };
        authUserCreated = true;
      } else if (String(authUser.username || '').trim().toLowerCase() !== emailFinal) {
        personaChangedFields.push('username');
        profileChanges.username = { anterior: authUser.username || null, nuevo: emailFinal };
        await manager.query(
          `
          UPDATE auth."user"
          SET username = $2, updated_at = now()
          WHERE id_user = $1
          `,
          [authUser.id_user, emailFinal],
        );
      }

      const roleRows = await manager.query(
        `
        SELECT id
        FROM auth.role
        WHERE UPPER(code) = 'DOCENTE' OR UPPER(name) = 'DOCENTE'
        ORDER BY CASE WHEN UPPER(code) = 'DOCENTE' THEN 0 ELSE 1 END
        LIMIT 1
        `,
      );
      const docenteRoleId = roleRows[0]?.id;
      if (!docenteRoleId) {
        const ErrorType = options.bulkImport ? ServiceUnavailableException : BadRequestException;
        throw new ErrorType('No existe el rol DOCENTE en auth.role.');
      }

      await manager.query(
        `
        INSERT INTO auth.user_roles (id_user, id_rol, is_active, created_at, updated_at)
        VALUES ($1, $2, true, now(), now())
        ON CONFLICT (id_user, id_rol)
        DO UPDATE SET is_active = true, updated_at = now()
        WHERE user_roles.is_active IS DISTINCT FROM true
        `,
        [authUser.id_user, docenteRoleId],
      );

      const targetPeriodoCarga = payload.periodoCarga || null;
      const existingDocente = targetPeriodoCarga
        ? await manager.findOne(DocenteEntity, { where: { personaId: authPersonId, periodoCarga: targetPeriodoCarga, eliminadoRund: false } as any, lock: { mode: 'pessimistic_write' } })
        : await manager.findOne(DocenteEntity, { where: { personaId: authPersonId, eliminadoRund: false }, lock: { mode: 'pessimistic_write' } });
      if (existingDocente && options.rejectExisting) {
        throw new BadRequestException({
          message: `El documento ${payload.documentNumber} ya existe en el Banco de Docentes para el periodo ${targetPeriodoCarga || 'sin periodo'}.`,
          columna: 'DOCUMENTO_IDENTIDAD',
          datoErrado: payload.documentNumber,
          valorEsperado: `Documento no registrado en el periodo ${targetPeriodoCarga || 'seleccionado'}`,
        });
      }

      let nextIdRund = payload.idRund || existingDocente?.idRund;
      if (!nextIdRund) {
        const seqRes = await manager.query(`SELECT nextval('academic_work_plan.docente_id_rund_seq') AS next_val`);
        nextIdRund = `RUND-${String(seqRes[0].next_val).padStart(4, '0')}`;
      }

      // RUND-003: en la carga masiva los títulos adicionales se deducen de PERFIL_ACADEMICO (lista separada por comas),
      // salvo que la fila los traiga explícitos. Se une con lo ya registrado para no borrar lo agregado a mano.
      const deduccionTitulos = options.bulkImport && payload.titulosAdicionales === undefined
        ? deducirTitulosAdicionales(payload.perfilAcademico, payload, titulosAdicionalesGuardados(existingDocente?.titulosAdicionales))
        : null;

      const clearObservaciones = clearsObservaciones(rawPayload, payload.observaciones, Boolean(existingDocente));
      // La autogestión actualiza el perfil personal. La dedicación y la bolsa PTA
      // ya asignadas se conservan y un perfil nuevo espera la asignación de GGP.
      const autogestion = options.relaxValidation && rawPayload?.canal_origen === 'AUTOGESTION';
      const dedicacion = autogestion && existingDocente ? existingDocente.dedicacion : payload.dedicacion;
      const horasAsignables = autogestion ? existingDocente?.horasAsignables ?? 0 : payload.horasAsignables;
      const docenteData: Partial<DocenteEntity> = {
        personaId: authPersonId,
        territorialId: options.preserveTerritorial ? existingDocente?.territorialId || '' : territorial?.id || existingDocente?.territorialId || '',
        territorialReportada: payload.territorialNombre || existingDocente?.territorialReportada || null,
        datosCargaMasiva: options.bulkImport ? capturarDatosCarga(rawPayload) : existingDocente?.datosCargaMasiva || null,
        sedeId: existingDocente?.sedeId || null,
        tipoVinculacion: payload.tipoVinculacion,
        dedicacion,
        escalafon: payload.escalafon ?? existingDocente?.escalafon ?? null,
        horasAsignables,
        claseDocente: claseDesdeDedicacionYHoras(dedicacion, horasAsignables),
        estado: payload.estado,
        ordenListado: payload.orderIndex ?? existingDocente?.ordenListado ?? null,
        vinculacionDisplay: payload.vinculacionLabel ?? existingDocente?.vinculacionDisplay ?? null,
        dedicacionDisplay: resolveDedicacionDisplay(dedicacion, autogestion && existingDocente ? null : payload.dedicacionLabel, existingDocente?.dedicacionDisplay),
        dedicacionHorasSemana: payload.dedicacionHorasSemana ?? existingDocente?.dedicacionHorasSemana ?? null,
        nucleoTematico: payload.nucleoTematico ?? existingDocente?.nucleoTematico ?? null,
        nivelFormacion: payload.nivelFormacion ?? existingDocente?.nivelFormacion ?? null,
        perfilAcademicoPro: payload.perfilAcademicoPro ?? existingDocente?.perfilAcademicoPro ?? null,
        perfilAcademico: payload.perfilAcademico ?? existingDocente?.perfilAcademico ?? null,
        // En la carga masiva, si la columna trae varios títulos del nivel solo el primero es el precargado.
        pregrado: deduccionTitulos?.principales.pregrado ?? payload.pregrado ?? existingDocente?.pregrado ?? null,
        especializacion: deduccionTitulos?.principales.especializacion ?? payload.especializacion ?? existingDocente?.especializacion ?? null,
        maestria: deduccionTitulos?.principales.maestria ?? payload.maestria ?? existingDocente?.maestria ?? null,
        doctorado: deduccionTitulos?.principales.doctorado ?? payload.doctorado ?? existingDocente?.doctorado ?? null,
        posDoctorado: deduccionTitulos?.principales.posDoctorado ?? payload.posDoctorado ?? existingDocente?.posDoctorado ?? null,
        titulosAdicionales: resolverTitulosAdicionales(deduccionTitulos ? deduccionTitulos.adicionales : payload.titulosAdicionales, existingDocente?.titulosAdicionales),
        investigacion: payload.investigacion ?? existingDocente?.investigacion ?? null,
        origenVinculacion: payload.origenVinculacion ?? existingDocente?.origenVinculacion ?? null,
        actoAdministrativoVinculacion: payload.actoAdministrativoVinculacion ?? existingDocente?.actoAdministrativoVinculacion ?? null,
        correoInstitucional: emailFinal,
        correoAlternativo: payload.correoAlternativo ?? existingDocente?.correoAlternativo ?? null,
        sexoBiologico: payload.sexoBiologico ?? existingDocente?.sexoBiologico ?? null,
        ultimaEvaluacion: payload.ultimaEvaluacion ?? existingDocente?.ultimaEvaluacion ?? null,
        situacionAdministrativa: payload.situacionAdministrativa ?? existingDocente?.situacionAdministrativa ?? null,
        situacionCategoria: payload.situacionCategoria ?? existingDocente?.situacionCategoria ?? null,
        fechaInicioVinculacion: fechaCivilPersistencia(payload.fechaInicioVinculacion) ?? existingDocente?.fechaInicioVinculacion ?? null,
        fechaFinVinculacion: fechaCivilPersistencia(payload.fechaFinVinculacion) ?? existingDocente?.fechaFinVinculacion ?? null,
        puntajeSalarial: payload.puntajeSalarial ?? existingDocente?.puntajeSalarial ?? null,
        edadReferencia: payload.edadReferencia ?? existingDocente?.edadReferencia ?? null,
        rangoEdad: payload.rangoEdad ?? existingDocente?.rangoEdad ?? null,
        regimenNormativo: payload.regimenNormativo ?? existingDocente?.regimenNormativo ?? null,
        periodoCarga: payload.periodoCarga ?? existingDocente?.periodoCarga ?? null,
        observaciones: clearObservaciones ? null : (payload.observaciones ?? existingDocente?.observaciones ?? null),
        idRund: nextIdRund,
        // Â§6 â€” Canal de origen para auditorÃ­a
        canalOrigen: existingDocente?.canalOrigen || rawPayload?.canal_origen || 'MASIVO',
        // Â§4/Â§5.4 â€” Estado segÃºn canal: MODALâ†’Activo, AUTOGESTIONâ†’Pendiente, MASIVOâ†’Activo
        estadoAprobacion: rawPayload?.canal_origen === 'AUTOGESTION' ? 'PENDIENTE_APROBACION' : (existingDocente?.estadoAprobacion || 'PENDIENTE_APROBACION'),
      };

      let docente: DocenteEntity;
      let action = existingDocente ? 'update' : 'insert';
      const changedFields: string[] = [];
      let columnasCarga: string[] = [];
      
      if (!existingDocente) {
        docente = await manager.save(DocenteEntity, manager.create(DocenteEntity, docenteData));
        // NF002: crear también deja cada dato registrado (anterior vacío → valor nuevo) en el log inmutable.
        const creacion = cambiosDeCreacion(docenteData as Record<string, unknown>);
        Object.assign(profileChanges, creacion);
        changedFields.push(...Object.keys(creacion));
        if (creacion.datosCargaMasiva) columnasCarga = columnasCargaModificadas(null, docenteData.datosCargaMasiva);
      } else {
        let hasChanges = false;
        const fieldsToCheck: (keyof DocenteEntity)[] = ['tipoVinculacion', 'dedicacion', 'escalafon', 'horasAsignables', 'claseDocente', 'estado', 'ordenListado', 'vinculacionDisplay', 'dedicacionDisplay', 'dedicacionHorasSemana', 'nucleoTematico', 'nivelFormacion', 'perfilAcademicoPro', 'perfilAcademico', 'pregrado', 'especializacion', 'maestria', 'doctorado', 'posDoctorado', 'titulosAdicionales', 'investigacion', 'origenVinculacion', 'actoAdministrativoVinculacion', 'correoInstitucional', 'correoAlternativo', 'sexoBiologico', 'ultimaEvaluacion', 'situacionAdministrativa', 'situacionCategoria', 'fechaInicioVinculacion', 'fechaFinVinculacion', 'puntajeSalarial', 'edadReferencia', 'rangoEdad', 'regimenNormativo', 'periodoCarga', 'observaciones', 'idRund'];
        
        fieldsToCheck.push('territorialReportada', 'datosCargaMasiva');
        for (const field of fieldsToCheck) {
          const newVal = docenteData[field];
          const oldVal = existingDocente[field];
          const changed = field === 'datosCargaMasiva' || field === 'titulosAdicionales' ? stableJson(newVal) !== stableJson(oldVal) : String(newVal) !== String(oldVal);
          if (countsAsFieldChange(String(field), newVal, changed, clearObservaciones)) {
            hasChanges = true;
            changedFields.push(String(field));
            profileChanges[String(field)] = describirCambio(String(field), oldVal, newVal);
            if (field === 'datosCargaMasiva') columnasCarga = columnasCargaModificadas(oldVal, newVal);
          }
        }
        
        if (!hasChanges && personaChangedFields.length === 0) {
          action = 'unchanged';
          docente = existingDocente; // No guardamos si no hay cambios
        } else if (!hasChanges) {
          docente = existingDocente;
        } else {
          docente = await manager.save(DocenteEntity, { ...existingDocente, ...docenteData });
        }
      }

      // Â§6.2 â€” Initialize RUND approval blocks (BR-044) for new records
      if (action === 'insert') {
        await this.inicializarBloques(docente.id, rawPayload?.cargadoPor || null, rawPayload?.canal_origen || 'MASIVO', manager);
      }

      if (existingDocente && action !== 'unchanged') {
        await invalidateEditedEvidence(manager, docente.id, [...personaChangedFields, ...changedFields], options.audit?.actorId || 'SISTEMA', options.audit?.ip);
      }

      // Inicializar ValidacionDocumental en el banco de docentes si no existe
      const camposSoporte = [
        { campo: 'DOCUMENTO_IDENTIDAD', tipo: 'IDENTIDAD' },
        { campo: 'TIPO_DOCUMENTO', tipo: 'IDENTIDAD' },
        { campo: 'NOMBRE_COMPLETO', tipo: 'IDENTIDAD' },
        { campo: 'FECHA_NACIMIENTO', tipo: 'IDENTIDAD' },
        { campo: 'GENERO', tipo: 'IDENTIDAD' },
        { campo: 'SEXO_BIOLOGICO', tipo: 'IDENTIDAD' },
        { campo: 'CORREO_INSTITUCIONAL', tipo: 'CONTACTO' },
        { campo: 'CORREO_ALTERNATIVO', tipo: 'CONTACTO' },
        { campo: 'TELEFONO', tipo: 'CONTACTO' },
        { campo: 'VINCULACION', tipo: 'VINCULACION' },
        { campo: 'TERRITORIAL', tipo: 'VINCULACION' },
        { campo: 'DEDICACION', tipo: 'VINCULACION' },
        { campo: 'DEDICACION_HORAS_SEMANA', tipo: 'VINCULACION' },
        { campo: 'HORAS_PTA', tipo: 'VINCULACION' },
        { campo: 'REGIMEN_NORMATIVO', tipo: 'VINCULACION' },
        { campo: 'CATEGORIA_ESCALAFON', tipo: 'ESCALAFON' },
        { campo: 'INICIO_VINCULACION', tipo: 'VINCULACION' },
        { campo: 'FIN_VINCULACION', tipo: 'VINCULACION' },
        { campo: 'ORIGEN_VINCULACION', tipo: 'VINCULACION' },
        { campo: 'ACTO_ADMINISTRATIVO', tipo: 'VINCULACION' },
        { campo: 'PUNTAJE_SALARIAL', tipo: 'ESCALAFON' },
        { campo: 'SITUACION_ADMINISTRATIVA', tipo: 'SITUACION' },
        { campo: 'SITUACION_CATEGORIA', tipo: 'SITUACION' },
        { campo: 'ESTADO_DOCENTE', tipo: 'VINCULACION' },
        { campo: 'NIVEL_FORMACION', tipo: 'FORMACION' },
        { campo: 'TITULO_PREGRADO', tipo: 'FORMACION' },
        { campo: 'TITULO_ESPECIALIZACION', tipo: 'FORMACION' },
        { campo: 'TITULO_MAESTRIA', tipo: 'FORMACION' },
        { campo: 'TITULO_DOCTORADO', tipo: 'FORMACION' },
        { campo: 'TITULO_POSDOCTORADO', tipo: 'FORMACION' },
        { campo: 'NUCLEO_TEMATICO', tipo: 'VINCULACION' },
        { campo: 'PERFIL_ACADEMICO', tipo: 'FORMACION' },
        { campo: 'INVESTIGACION_ACTIVA', tipo: 'EVALUACION' },
        { campo: 'ULTIMA_EVALUACION', tipo: 'EVALUACION' },
        { campo: 'OBSERVACIONES', tipo: 'TRANSVERSAL' },
        { campo: 'ID_RUND', tipo: 'TRANSVERSAL' }
      ];

      // Una sola consulta por docente para todos los campos de la plantilla.
      await manager.query(
        `INSERT INTO academic_work_plan.validacion_documental (docente_id, campo_rund, tipo_documento_soporte, estado_documento)
         SELECT $1, campo, tipo, 'Sin cargar' FROM unnest($2::text[], $3::text[]) AS soporte(campo, tipo)
         ON CONFLICT (docente_id, campo_rund) DO NOTHING`,
        [docente.id, camposSoporte.map(item => item.campo), camposSoporte.map(item => item.tipo)],
      );

      if (options.audit && (action !== 'unchanged' || options.audit.metadata?.habeasData?.aceptada === true)) {
        const auditAction = options.audit.accion || (action === 'unchanged' ? 'CONFIRMAR_AUTOGESTION' : action === 'insert' ? 'CREAR' : 'EDITAR');
        await this.writeAuditWithManager(manager, {
          docenteId: docente.id,
          bloque: 'GENERAL',
          accion: auditAction,
          actorId: options.audit.actorId,
          canalOrigen: options.audit.canalOrigen,
          campoAfectado: [...personaChangedFields, ...changedFields].join(',') || undefined,
          // NF002: con un solo campo modificado, valor anterior y nuevo quedan también en sus columnas.
          ...singleFieldAuditValues(profileChanges),
          observacion: options.audit.observacion,
          soporteId: options.audit.soporteId,
          ip: options.audit.ip,
          metadata: {
            ...(options.audit.metadata || {}),
            periodoCarga: docente.periodoCarga || null,
            registro: registrationSnapshot(rawPayload, { fullName: finalFullName, documentNumber: payload.documentNumber,
              email: emailFinal, periodoCarga: docente.periodoCarga }),
            camposModificados: action === 'insert'
              ? ['num_identificacion', ...Object.keys(docenteData)]
              : [...personaChangedFields, ...changedFields],
            cambios: profileChanges,

            ...(columnasCarga.length ? { columnasCargaModificadas: columnasCarga } : {}),
          },
        });
      }

      // La segunda comprobacion ocurre dentro de la misma transaccion que guarda
      // el perfil y su auditoria. Evita que un soporte rechazado concurrentemente
      // pueda autorizar una edicion entre la validacion inicial y el commit.
      if (options.audit?.requiredSupport) {
        const required = options.audit.requiredSupport;
        if (!existingDocente || existingDocente.id !== required.docenteId) {
          throw new BadRequestException('El soporte documental no corresponde al perfil que se intenta editar.');
        }
        const supportRows = await manager.query(
          `SELECT id FROM academic_work_plan."RundSoporteCampo"
           WHERE id::text = $1 AND docente_id = $2
             AND tipo_soporte = $3
             AND documento_carpeta_id IS NOT NULL
             AND COALESCE(estado, '') <> 'Rechazado'
           LIMIT 1`,
          [required.id, required.docenteId, required.type],
        );
        if (!supportRows[0]) {
          throw new BadRequestException('El soporte documental de la edicion dejo de estar disponible o fue rechazado.');
        }
      }

      if (options.audit?.sensitiveAccess) {
        await recordRundAccess(manager, {
          ...options.audit.sensitiveAccess, actorId: options.audit.actorId, ip: options.audit.ip,
          docenteIds: [docente.id], fields: ['DOCUMENTO_IDENTIDAD'],
        });
      }
      return {
        action,
        previewId: rawPayload?.__previewId || null,
        sourceRowNumber: rawPayload?.__sourceRowNumber || null,
        sourceSheet: rawPayload?.__sourceSheet || null,
        personaId: authPersonId,
        docenteId: docente.id,
        usuarioId: authUser.id_user,
        documentNumber: payload.documentNumber!,
        fullName: finalFullName,
        periodoCarga: docente.periodoCarga || null,
        dedicacion: getDedicacionLabel(docente.dedicacion, docente.dedicacionDisplay),
        horasProgramables: docente.horasAsignables,
        claseDocente: claseDesdeDedicacionYHoras(docente.dedicacion, docente.horasAsignables),
        email: emailFinal,
        territorialNombre: payload.territorialNombre || territorial?.nombre || null,
        authUserCreated,
        titulosDeducidos: deduccionTitulos?.deducidos ?? 0,
        titulosReconocidos: deduccionTitulos?.reconocidos ?? 0,
        perfilSinTitulos: deduccionTitulos ? deduccionTitulos.reconocidos === 0 && deduccionTitulos.sinClasificar.length === 0 : false,
        titulosSinClasificar: deduccionTitulos?.sinClasificar ?? [],
        welcomeEmail: { sent: false, skipped: !authUserCreated },
        message: action === 'insert' ? 'Docente creado correctamente.' : action === 'unchanged' ? 'Docente ya existe sin cambios.' : 'Docente actualizado correctamente.',
      };
    };

    const result = options.outerManager 
      ? await runWithManager(options.outerManager)
      : await this.dataSource.transaction(runWithManager);

    if (result.authUserCreated && !options.outerManager) {
      const welcomeEmail = await this.sendWelcomeEmail(result.email, result.email, result.documentNumber, result.fullName);
      return { ...result, welcomeEmail };
    }

    return result;
  }

  private async validateBulkDocumentDuplicates(rows: any[], queryRunner: { query: (sql: string, params?: any[]) => Promise<any[]> }) {
    type BulkDocumentIssue = {
      documentNumber: string;
      periodoCarga: string | null;
      rowNumber: number;
      name: string | null;
      reasons: string[];
      duplicateRows?: number[];
      existing?: any;
    };

    const issuesByRow = new Map<number, BulkDocumentIssue>();
    const rowsByDocumentPeriod = new Map<string, Array<{ index: number; rowNumber: number; name: string | null; documentNumber: string; periodoCarga: string | null }>>();

    const makeDocumentPeriodKey = (documentNumber: string, periodoCarga: string | null) => `${documentNumber}::${periodoCarga || ''}`;

    const ensureIssue = (index: number, documentNumber: string, periodoCarga: string | null, rowNumber: number, name: string | null) => {
      const existing = issuesByRow.get(index);
      if (existing) return existing;
      const issue: BulkDocumentIssue = { documentNumber, periodoCarga, rowNumber, name, reasons: [] };
      issuesByRow.set(index, issue);
      return issue;
    };

    rows.forEach((row, index) => {
      const payload = normalizeBancoDocentePayload(row || {});
      const documentNumber = payload.documentNumber ? String(payload.documentNumber).trim().replace(/\./g, '').toUpperCase() : '';
      if (!documentNumber) return;
      const periodoCarga = payload.periodoCarga ? String(payload.periodoCarga).trim() : null;
      const rowNumber = Number(row?.__sourceRowNumber || index + 2);
      const name = payload.fullName || row?.NOMBRE_COMPLETO || row?.nombreCompleto || null;
      const key = makeDocumentPeriodKey(documentNumber, periodoCarga);
      const group = rowsByDocumentPeriod.get(key) || [];
      group.push({ index, rowNumber, name, documentNumber, periodoCarga });
      rowsByDocumentPeriod.set(key, group);
    });

    for (const group of rowsByDocumentPeriod.values()) {
      if (group.length <= 1) continue;
      const duplicateRows = group.map((item) => item.rowNumber).sort((a, b) => a - b);
      for (const item of group) {
        const issue = ensureIssue(item.index, item.documentNumber, item.periodoCarga, item.rowNumber, item.name);
        issue.duplicateRows = duplicateRows;
        issue.reasons.push(`El documento ${item.documentNumber} aparece repetido dentro del archivo para el periodo ${item.periodoCarga || 'sin periodo'} en las filas ${duplicateRows.join(', ')}.`);
      }
    }

    // NOTA: los documentos que YA EXISTEN en la BD NO se marcan como error ni se bloquean.
    // El Excel del RUND es la fuente de verdad y re-subirlo debe ACTUALIZAR esos docentes
    // (upsertDocente los actualiza cuando rejectExisting=false). Antes se agregaban aquí
    // como error bloqueante y se saltaban en processRows, por lo que sus datos (p.ej.
    // HORAS_PTA) nunca se actualizaban. Solo se bloquean los duplicados DENTRO del archivo
    // (detectados arriba), que sí son un error real de la carga.
    const blockedRowIndexes = new Set<number>(issuesByRow.keys());
    const errors = Array.from(issuesByRow.entries()).map(([index, issue]) => ({
      row: issue.rowNumber,
      fila: issue.rowNumber,
      hoja: rows[index].__sourceSheet || 'CARGA_DOCENTES',
      columna: 'DOCUMENTO_IDENTIDAD',
      field: 'DOCUMENTO_IDENTIDAD',
      tipo: 'DUPLICADO_DOCUMENTO',
      duplicado: true,
      blocking: true,
      documentoIdentidad: issue.documentNumber,
      periodoCarga: issue.periodoCarga,
      nombre: issue.name,
      filasDuplicadas: issue.duplicateRows || [],
      registroExistente: issue.existing || null,
      datoErrado: issue.documentNumber,
      valorEsperado: `Documento único para el período ${issue.periodoCarga || 'seleccionado'}`,
      message: issue.reasons.join(' '),
      mensaje: issue.reasons.join(' '),
      data: rows[index],
    }));

    return { errors, blockedRowIndexes };
  }

  async bulkUpsert(rows: any[], options: BulkUpsertOptions = {}) {
    const db = options.job?.manager ?? this.dataSource;
    const nombreConvocatoria = convocatoriaName(options.convocatoria);
    const periodRows = await db.query(`SELECT codigo FROM academic_work_plan.periodo_academico WHERE estado = 'en_curso' AND NOT extraordinario LIMIT 1`);
    const activePeriod = periodRows.length > 0 ? periodRows[0].codigo : null;
    const fallbackPeriod = options.periodoCarga || activePeriod;
    const preparedRows = rows.map((item, index) => {
      const row = { ...item, __sourceRowNumber: item?.__sourceRowNumber || index + 2 };
      if (fallbackPeriod && !row.PERIODO_CARGA && !row.periodoCarga && !row.periodo_carga) {
        row.PERIODO_CARGA = fallbackPeriod;
      }
      return row;
    });

    let convocatoria: Record<string, any> = {};
    if (nombreConvocatoria) {
      const periodo = convocatoriaPeriod(fallbackPeriod);
      if (preparedRows.some(row => String(normalizeBancoDocentePayload(row).periodoCarga || '') !== periodo)) {
        throw new BadRequestException('Todos los registros de una convocatoria deben pertenecer al período seleccionado. Revise PERIODO_CARGA en el archivo.');
      }
      const clave = convocatoriaKey(nombreConvocatoria)!;
      const existing = await db.query(`SELECT resumen->>'convocatoria' AS nombre
        FROM academic_work_plan."RundCargaMasiva"
        WHERE resumen->>'convocatoriaClave'=$1 AND resumen->>'convocatoriaPeriodo'=$2
        ORDER BY "createdAt",id LIMIT 1`, [clave, periodo]);
      convocatoria = { convocatoria: clave === HISTORICAL_CONVOCATORIA_KEY ? HISTORICAL_CONVOCATORIA_NAME : existing[0]?.nombre || nombreConvocatoria,
        convocatoriaClave: clave, convocatoriaPeriodo: periodo };
    }

    if (!options.dryRun && !options.support) {
      throw new BadRequestException('La carga masiva definitiva requiere conservar el archivo como soporte documental.');
    }

    const bulkSupportId = options.dryRun
      ? null
      : await this.createBulkSupport(options.support!, options.actorId || 'SISTEMA', options.ip, bulkRegistrationTrace(preparedRows), convocatoria, db);

    let finalResults: any[] = [];
    let finalErrors: any[] = [];

    const processRows = async (manager?: EntityManager) => {
      const queryRunner = manager || this.dataSource;
      const duplicateValidation = await this.validateBulkDocumentDuplicates(preparedRows, queryRunner);
      const duplicateErrors = duplicateValidation.errors.map(error => ({ ...error, processedAt: new Date().toISOString() }));
      if (duplicateValidation.errors.length > 0 && !options.omitErrors && !options.dryRun) {
        return { results: [], errors: duplicateErrors };
      }

      const results: any[] = [];
      const errors: any[] = [...duplicateErrors];
      // El catálogo permanece estable durante la operación, incluso si se revierte una fila.
      const territoriales = options.job ? await this.getTerritoriales(manager) : undefined;
      const bulkPersonLimits = options.job ? Object.fromEntries((await queryRunner.query(
        `SELECT column_name, character_maximum_length AS limite FROM information_schema.columns
         WHERE table_schema='auth' AND table_name='personas' AND character_maximum_length IS NOT NULL`,
      )).map(({ column_name, limite }) => [column_name, Number(limite)])) : undefined;
      for (let i = 0; i < preparedRows.length; i++) {
        if (options.job && i % 25 === 0) await options.job.progress(i, preparedRows.length);
        if (duplicateValidation.blockedRowIndexes.has(i)) continue;
        const row = { ...preparedRows[i] };
        const savepointName = `banco_docentes_row_${i}`;
        let savepointCreated = false;
        try {
          if (manager) {
            await manager.query(`SAVEPOINT ${savepointName}`);
            savepointCreated = true;
          }
          const result = await this.upsertDocente(row, {
            bulkImport: true,
            territoriales,
            preview: !!options.job && !!options.dryRun,
            bulkPersonLimits,
            rejectExisting: options.rejectExisting,
            outerManager: manager,
            audit: options.dryRun ? undefined : {
              actorId: options.actorId || 'SISTEMA',
              canalOrigen: 'MASIVO',
              soporteId: bulkSupportId || undefined,
              ip: options.ip,
              observacion: options.support?.justificacion || 'Carga masiva de perfiles docentes RUND',
              metadata: {
                cargaMasivaId: bulkSupportId,
                ...convocatoria,
                archivo: options.support?.fileName,
                filaOrigen: row.__sourceRowNumber,
                hojaOrigen: row.__sourceSheet || null,
              },
            },
          });
          if (manager) await manager.query(`RELEASE SAVEPOINT ${savepointName}`);
          results.push({ ...result, processedAt: new Date().toISOString() });
        } catch (err: any) {
          if (manager) {
            if (!savepointCreated) throw err;
            await manager.query(`ROLLBACK TO SAVEPOINT ${savepointName}`);
            await manager.query(`RELEASE SAVEPOINT ${savepointName}`);
          }
          
          // Un fallo de infraestructura invalida la transacción completa.
          if (options.job && !(err instanceof BadRequestException)) {
            // PostgreSQL puede rechazar un dato por tamaño o formato según la versión del esquema.
            // Nunca enviar al cliente mensajes SQL, parámetros ni detalles de la consulta.
            const code = err.driverError?.code ?? err.code;
            if (!['22001', '22003', '22007', '22008', '22P02'].includes(code)) throw err;
            err = new BadRequestException(code === '22001'
              ? 'Un valor de esta fila excede el tamaño permitido. Revise la longitud de los campos.'
              : 'Revise el formato y rango de los números y fechas de esta fila.');
          }
          let errorPayload: any = {};
          if (typeof err.getResponse === 'function') {
            const resp = err.getResponse();
            if (typeof resp === 'object') errorPayload = resp;
            else if (typeof resp === 'string') errorPayload = { message: resp };
          }

          errors.push({ 
            processedAt: new Date().toISOString(),
            row: row.__sourceRowNumber, 
            fila: row.__sourceRowNumber,
            hoja: row.__sourceSheet || 'CARGA_DOCENTES',
            message: errorPayload.message || err.message || 'Error desconocido',
            mensaje: errorPayload.message || err.message || 'Error desconocido',
            columna: errorPayload.columna,
            datoErrado: errorPayload.datoErrado,
            valorEsperado: errorPayload.valorEsperado,
            blocking: true,
            data: row 
          });
        }
      }
      return { results, errors };
    };

    let importacionBloqueada = false;
    try {
      if (options.job) {
        const manager = options.job.manager;
        await manager.query('SAVEPOINT rund_import');
        const { results, errors } = await processRows(manager);
        importacionBloqueada = !options.dryRun && !options.omitErrors && errors.length > 0;
        if (options.dryRun || importacionBloqueada) await manager.query('ROLLBACK TO SAVEPOINT rund_import');
        await manager.query('RELEASE SAVEPOINT rund_import');
        finalResults = importacionBloqueada ? [] : results;
        finalErrors = errors;
      } else if (options.dryRun || !options.omitErrors) {
        const rollback = new Error('RUND_BULK_ROLLBACK');
        try {
          await this.dataSource.transaction(async (manager) => {
            const { results, errors } = await processRows(manager);
            importacionBloqueada = !options.dryRun && errors.length > 0;
            finalResults = importacionBloqueada ? [] : results;
            finalErrors = errors;
            if (options.dryRun || importacionBloqueada) throw rollback;
          });
        } catch (err) {
          if (err !== rollback) throw err;
        }
        if (!options.dryRun && !importacionBloqueada) {
          for (const result of finalResults) {
            if (result.authUserCreated) {
              result.welcomeEmail = await this.sendWelcomeEmail(result.email, result.email, result.documentNumber, result.fullName);
            }
          }
        }
      } else {
        const { results, errors } = await processRows();
        finalResults = results;
        finalErrors = errors;
      }
    } catch (error: any) {
      if (bulkSupportId && !options.job) {
        await this.finishBulkSupport(
          bulkSupportId,
          { ...convocatoria, total: preparedRows.length, error: String(error?.message || 'Error no controlado'),
            trazabilidad: bulkRegistrationTrace(preparedRows) },
          'FALLIDA',
        ).catch((auditError: any) => {
          this.logger.error(`No fue posible marcar como fallida la carga ${bulkSupportId}: ${auditError?.message || auditError}`);
        });
      }
      throw error;
    }

    const summary = {
      ...convocatoria,
      total: preparedRows.length,
      created: finalResults.filter((r) => r.action === 'insert').length,
      updated: finalResults.filter((r) => r.action === 'update').length,
      unchanged: finalResults.filter((r) => r.action === 'unchanged').length,
      titulosDeducidos: finalResults.reduce((total, r) => total + (r.titulosDeducidos || 0), 0),
      titulosReconocidos: finalResults.reduce((total, r) => total + (r.titulosReconocidos || 0), 0),
      filasSinTitulosEnPerfil: finalResults.filter((r) => r.perfilSinTitulos).length,
      titulosSinClasificar: finalResults.reduce((total, r) => total + (r.titulosSinClasificar?.length || 0), 0),
      errors: finalErrors.length,
      importacionBloqueada,
      results: finalResults,
      errorDetails: finalErrors,
      soporteCargaMasivaId: bulkSupportId,
    };

    if (bulkSupportId) {
      await this.finishBulkSupport(
        bulkSupportId,
        {
          ...convocatoria,
          total: summary.total,
          created: summary.created,
          updated: summary.updated,
          unchanged: summary.unchanged,
          errors: summary.errors,
          trazabilidad: bulkRegistrationTrace(preparedRows, finalResults, finalErrors),
        },
        importacionBloqueada ? 'FALLIDA' : summary.errors > 0 ? 'COMPLETADA_CON_ERRORES' : 'COMPLETADA', db,
      );
    }

    return summary;
  }

  async getConvocatorias(periodoCarga: string) {
    const periodo = convocatoriaPeriod(periodoCarga);
    const options = await this.dataSource.query(`SELECT resumen->>'convocatoriaClave' AS clave,
      (array_agg(resumen->>'convocatoria' ORDER BY "createdAt",id))[1] AS nombre
      FROM academic_work_plan."RundCargaMasiva"
      WHERE resumen->>'convocatoriaPeriodo'=$1 AND resumen->>'convocatoriaClave' IS NOT NULL
      GROUP BY resumen->>'convocatoriaClave' ORDER BY nombre`, [periodo]);
    return [{ clave: HISTORICAL_CONVOCATORIA_KEY, nombre: HISTORICAL_CONVOCATORIA_NAME },
      ...options.filter(option => convocatoriaKey(option.clave) !== HISTORICAL_CONVOCATORIA_KEY)];
  }

  async getBulkHistory(limit = 50): Promise<any[]> {
    const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
    return this.dataSource.query(
      `SELECT id, nombre_archivo, tipo_mime, tamano_bytes, sha256, actor_id,
              justificacion, ip, estado, resumen - 'trazabilidad' AS resumen, "createdAt", "updatedAt"
       FROM academic_work_plan."RundCargaMasiva"
       ORDER BY "createdAt" DESC
       LIMIT $1`,
      [safeLimit],
    );
  }

  async getRegistrationHistory(query: any) {
    return new RundRegistrationHistory(this.dataSource).list(query);
  }

  async getRegistrationHistoryDetail(tipo: string, id: string, query: any) {
    return new RundRegistrationHistory(this.dataSource).detail(tipo, id, query);
  }

  /** Filas rechazadas de una carga (HU 1355). `null` = carga anterior que no guardó el detalle. */
  async getBulkErrors(cargaId: string): Promise<any[] | null> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cargaId)) {
      throw new BadRequestException('El identificador de la carga masiva no es válido.');
    }
    const rows = await this.dataSource.query(
      `SELECT resumen->'trazabilidad'->'errores' AS errores
       FROM academic_work_plan."RundCargaMasiva" WHERE id = $1::uuid LIMIT 1`,
      [cargaId],
    );
    if (!rows[0]) throw new NotFoundException('No se encontró la carga masiva.');
    return Array.isArray(rows[0].errores) ? sanitizeDeepStrings(rows[0].errores) : null;
  }

  async getBulkSupport(cargaId: string): Promise<{ fileName: string; mimeType: string; content: Buffer }> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(cargaId)) {
      throw new BadRequestException('El identificador de la carga masiva no es valido.');
    }
    const rows = await this.dataSource.query(
      `SELECT nombre_archivo, tipo_mime, contenido
       FROM academic_work_plan."RundCargaMasiva"
       WHERE id = $1::uuid
       LIMIT 1`,
      [cargaId],
    );
    if (!rows[0]) throw new NotFoundException('No se encontró el soporte de la carga masiva.');
    return {
      fileName: rows[0].nombre_archivo,
      mimeType: rows[0].tipo_mime,
      content: rows[0].contenido,
    };
  }

  async cambiarEstado(id: string, body: any) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
    let initialDocente = isUuid ? await this.docenteRepo.findOne({ where: { id } }) : null;
    if (!initialDocente) {
      const resolved = await this.getById(id, body?.periodoCarga || body?.periodo_carga);
      if (resolved?.docente_id) {
        initialDocente = await this.docenteRepo.findOne({ where: { id: resolved.docente_id } });
      }
    }
    if (!initialDocente) throw new NotFoundException(`Docente ${id} no encontrado`);

    const justificacion = String(body?.justificacion || body?.justificacionEdicion || '').trim();
    if (justificacion.length < 10 || !body?.soporteId) {
      throw new BadRequestException({
        message: 'Activar o inactivar el perfil requiere soporte documental y una justificacion de minimo 10 caracteres.',
        columna: 'SOPORTE_CAMBIO_ESTADO',
        datoErrado: !body?.soporteId ? '(soporte vacio)' : '(justificacion insuficiente)',
        valorEsperado: 'Archivo de soporte y justificacion de minimo 10 caracteres',
      });
    }

    const execute = async (manager: any) => {
      const docente = typeof manager.findOne === 'function'
        ? await manager.findOne(DocenteEntity, { where: { id: initialDocente!.id }, lock: { mode: 'pessimistic_write' } })
        : initialDocente;
      if (!docente) throw new NotFoundException(`Docente ${id} no encontrado`);
      if (docente.eliminadoRund) throw new NotFoundException('Este registro fue eliminado de RUND.');

      const requestedPeriod = body?.periodoCarga || body?.periodo_carga || null;
      if (requestedPeriod && String(requestedPeriod) !== String(docente.periodoCarga || '')) {
        throw new BadRequestException('El cambio de estado solo puede aplicarse al perfil del periodo seleccionado.');
      }

      const soporteRows = await manager.query(
        `SELECT id FROM academic_work_plan."RundSoporteCampo"
         WHERE id::text = $1 AND docente_id = $2
           AND tipo_soporte = 'soporte_cambio_estado_perfil'
           AND documento_carpeta_id IS NOT NULL
           AND COALESCE(estado, '') <> 'Rechazado'
         LIMIT 1`,
        [String(body.soporteId), docente.id],
      );
      if (!soporteRows[0]) {
        throw new BadRequestException('El soporte del cambio de estado no existe o no pertenece al perfil docente.');
      }

      const estadoPrevio = String(docente.estado || 'ACTIVO').toUpperCase() === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO';
      const requestedState = String(body?.estadoObjetivo || body?.estado || '').trim().toUpperCase();
      const estadoNuevo = requestedState || (estadoPrevio === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO');
      if (!['ACTIVO', 'INACTIVO'].includes(estadoNuevo)) {
        throw new BadRequestException('El estado del perfil debe ser ACTIVO o INACTIVO.');
      }
      if (estadoNuevo === estadoPrevio) {
        throw new BadRequestException(`El perfil ya se encuentra ${estadoPrevio.toLowerCase()}.`);
      }

      docente.estado = estadoNuevo;
      if (typeof manager.save === 'function') {
        await manager.save(DocenteEntity, docente);
      } else {
        await this.docenteRepo.save(docente);
      }
      await this.writeAuditWithManager(manager, {
        docenteId: docente.id,
        bloque: 'GENERAL',
        accion: estadoNuevo === 'ACTIVO' ? 'ACTIVAR' : 'DESACTIVAR',
        actorId: body?.actorId || 'SISTEMA',
        canalOrigen: 'MODAL',
        campoAfectado: 'ESTADO_DOCENTE',
        datoPrevio: estadoPrevio,
        datoNuevo: estadoNuevo,
        observacion: justificacion,
        soporteId: String(body.soporteId),
        ip: body?.ip,
        metadata: { periodoCarga: docente.periodoCarga || null },
      });

      return {
        id: docente.id,
        estado: estadoNuevo,
        activo: estadoNuevo === 'ACTIVO',
        periodoCarga: docente.periodoCarga || null,
      };
    };

    if (typeof (this.dataSource as any).transaction === 'function') {
      return this.dataSource.transaction(execute);
    }
    return execute({ query: this.dataSource.query.bind(this.dataSource) });
  }

  /**
   * HU 2424 — Docentes con el año de prueba cumplido, activos y sin decisión del Comité Docente (RN-03, CA-03).
   * Usa el mismo filtro que el listado («PENDIENTE») para que la alerta y la tabla nunca difieran.
   */
  async getAlertasPeriodoPrueba(periodoCarga?: string) {
    const params: any[] = [];
    const where = this.buildAuthDocentesFilters({ periodoPrueba: 'PENDIENTE', periodoCarga }, params);
    const rows = await this.dataSource.query(
      `${this.authDocentesBaseSql()}
       SELECT docente_id, nombre_completo, periodo_carga, inicio_vinculacion, vinculacion_codigo, estado_efectivo, decision_periodo_prueba
       FROM auth_docentes ${where}
       ORDER BY inicio_vinculacion ASC, nombre_completo ASC`,
      params,
    );
    const items = rows.map((row: any) => {
      const info = periodoPruebaInfo(row.vinculacion_codigo, row.estado_efectivo, row.inicio_vinculacion, row.decision_periodo_prueba);
      return {
        docente_id: row.docente_id,
        nombre_completo: row.nombre_completo,
        periodo_carga: row.periodo_carga ?? null,
        inicio: info?.inicio ?? null,
        cumplimiento: info?.cumplimiento ?? null,
        dias_vencido: info?.dias_restantes === null || info?.dias_restantes === undefined ? null : Math.max(0, -info.dias_restantes),
      };
    });
    return { total: items.length, items };
  }

  /**
   * HU 2424 — Registra la decisión del Comité Docente sobre el periodo de prueba.
   * Supera → vinculación Carrera 2 y sigue activo; No supera → estado Inactivo (RN-06, RN-07).
   * Una decisión ya registrada se puede corregir: se vuelve a aplicar desde los valores que el docente tenía antes (RN-08).
   */
  async registrarDecisionPeriodoPrueba(id: string, body: any) {
    const entrada = validarDecisionComite(body);
    const requestedPeriod = body?.periodoCarga || body?.periodo_carga || null;
    const docenteId = await this.resolveDocenteId(id, requestedPeriod);
    if (!(await this.docenteRepo.findOne({ where: { id: docenteId }, select: ['id'] }))) {
      throw new NotFoundException(`Docente ${id} no encontrado`);
    }

    const execute = async (manager: any) => {
      const docente = await manager.findOne(DocenteEntity, { where: { id: docenteId }, lock: { mode: 'pessimistic_write' } });
      if (!docente) throw new NotFoundException(`Docente ${id} no encontrado`);
      if (docente.eliminadoRund) throw new NotFoundException('Este registro fue eliminado de RUND.');
      if (requestedPeriod && String(requestedPeriod) !== String(docente.periodoCarga || '')) {
        throw new BadRequestException('La decisión del comité solo puede aplicarse al perfil del periodo seleccionado.');
      }

      const previa: DecisionPeriodoPrueba | null = docente.decisionPeriodoPrueba || null;
      // Reenvío idéntico (doble clic o reintento): ya está registrado, no se duplica ni la decisión ni el historial.
      if (previa && previa.resultado === entrada.resultado && previa.fechaComite === entrada.fechaComite
        && previa.soporteId === entrada.soporteId && (previa.motivo ?? null) === entrada.motivo
        && (previa.observacion ?? null) === entrada.observacion) {
        return {
          id: docente.id, resultado: previa.resultado, vinculacion_codigo: docente.tipoVinculacion,
          vinculacion: getTipoVinculacionLabel(docente.tipoVinculacion, docente.vinculacionDisplay) || docente.tipoVinculacion,
          estado: docente.estado, periodo_prueba: periodoPruebaInfo(docente.tipoVinculacion, docente.estado, docente.fechaInicioVinculacion, previa),
        };
      }
      const [fila] = await manager.query(
        `SELECT to_char("fechaInicioVinculacion", 'YYYY-MM-DD') AS inicio FROM academic_work_plan."Docente" WHERE id = $1`,
        [docente.id],
      );
      const inicio: string | null = fila?.inicio ?? null;
      const estadoActual = String(docente.estado || 'ACTIVO').toUpperCase() === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO';

      if (!previa) {
        if (!esVinculacionPrueba(docente.tipoVinculacion)) {
          throw new BadRequestException('La decisión del comité solo aplica a docentes con vinculación «Periodo de prueba».');
        }
        if (estadoActual !== 'ACTIVO') {
          throw new BadRequestException('El perfil está inactivo: actívelo con su soporte antes de registrar la decisión del comité.');
        }
        const cumplimiento = fechaCumplimientoPrueba(inicio);
        if (!cumplimiento) {
          throw new BadRequestException('El docente no tiene fecha de inicio del periodo de prueba; complétela en el perfil antes de registrar la decisión.');
        }
        const dias = diasRestantesPrueba(cumplimiento) as number;
        if (dias > 0) {
          throw new BadRequestException(`El periodo de prueba aún no se cumple: vence el ${cumplimiento} (faltan ${dias} día${dias === 1 ? '' : 's'}).`);
        }
      }

      const soporteRows = await manager.query(
        `SELECT id, nombre_archivo FROM academic_work_plan."RundSoporteCampo"
         WHERE id::text = $1 AND docente_id = $2
           AND tipo_soporte = $3
           AND documento_carpeta_id IS NOT NULL
           AND COALESCE(estado, '') <> 'Rechazado'
         LIMIT 1`,
        [entrada.soporteId, docente.id, PERIODO_PRUEBA_TIPO_SOPORTE],
      );
      if (!soporteRows[0]) {
        throw new BadRequestException('El soporte de la decisión del comité no existe o no pertenece al perfil docente.');
      }

      // Punto de partida: lo que tenía el docente antes de cualquier decisión.
      const base = previa
        ? { codigo: previa.vinculacionAnterior.codigo, etiqueta: previa.vinculacionAnterior.etiqueta, regimen: previa.vinculacionAnterior.regimenNormativo, estado: previa.estadoAnterior }
        : { codigo: docente.tipoVinculacion, etiqueta: docente.vinculacionDisplay, regimen: docente.regimenNormativo, estado: estadoActual };
      const supera = entrada.resultado === 'SUPERA';
      const nuevo = supera
        ? { codigo: 'CARRERA2', etiqueta: 'Carrera2', regimen: 'Acuerdo 003/2018', estado: 'ACTIVO' }
        : { codigo: base.codigo, etiqueta: base.etiqueta, regimen: base.regimen, estado: 'INACTIVO' };

      const etiquetaDe = (codigo: string, etiqueta: string | null) => getTipoVinculacionLabel(codigo, etiqueta) || codigo;
      const vinculacionAntes = etiquetaDe(docente.tipoVinculacion, docente.vinculacionDisplay);
      const vinculacionDespues = etiquetaDe(nuevo.codigo, nuevo.etiqueta);
      const cambios: Record<string, { anterior: unknown; nuevo: unknown }> = {
        VINCULACION: { anterior: vinculacionAntes, nuevo: vinculacionDespues },
        ESTADO_DOCENTE: { anterior: estadoActual, nuevo: nuevo.estado },
      };
      if ((docente.regimenNormativo || null) !== (nuevo.regimen || null)) {
        cambios.REGIMEN_NORMATIVO = { anterior: docente.regimenNormativo ?? null, nuevo: nuevo.regimen ?? null };
      }

      const actorId = body?.actorId || 'SISTEMA';
      const decision: DecisionPeriodoPrueba = {
        resultado: entrada.resultado,
        resultadoEtiqueta: RESULTADOS_COMITE[entrada.resultado],
        fechaComite: entrada.fechaComite,
        motivo: entrada.motivo,
        observacion: entrada.observacion,
        soporteId: entrada.soporteId,
        soporteNombre: soporteRows[0].nombre_archivo ?? null,
        registradoPor: actorId,
        registradoEn: new Date().toISOString(),
        vinculacionAnterior: previa
          ? previa.vinculacionAnterior
          : { codigo: String(docente.tipoVinculacion), etiqueta: docente.vinculacionDisplay ?? null, regimenNormativo: docente.regimenNormativo ?? null },
        estadoAnterior: base.estado,
      };

      docente.tipoVinculacion = nuevo.codigo;
      docente.vinculacionDisplay = nuevo.etiqueta;
      docente.regimenNormativo = nuevo.regimen;
      docente.estado = nuevo.estado;
      docente.decisionPeriodoPrueba = decision;
      await manager.save(DocenteEntity, docente);

      await this.writeAuditWithManager(manager, {
        docenteId: docente.id,
        bloque: 'VINCULACION',
        accion: PERIODO_PRUEBA_ACCION_AUDITORIA,
        actorId,
        canalOrigen: 'MODAL',
        campoAfectado: Object.keys(cambios).join(', '),
        datoPrevio: `${vinculacionAntes} / ${estadoActual}`,
        datoNuevo: `${vinculacionDespues} / ${nuevo.estado}`,
        observacion: entrada.motivo || entrada.observacion || undefined,
        soporteId: entrada.soporteId,
        ip: body?.ip,
        metadata: {
          resultado: entrada.resultado,
          resultadoEtiqueta: decision.resultadoEtiqueta,
          fechaComite: entrada.fechaComite,
          motivo: entrada.motivo,
          observacion: entrada.observacion,
          soporteNombre: decision.soporteNombre,
          correccion: Boolean(previa),
          periodoCarga: docente.periodoCarga || null,
          cambios,
        },
      });

      return {
        id: docente.id,
        resultado: entrada.resultado,
        vinculacion_codigo: nuevo.codigo,
        vinculacion: vinculacionDespues,
        estado: nuevo.estado,
        periodo_prueba: periodoPruebaInfo(nuevo.codigo, nuevo.estado, inicio, decision),
      };
    };

    if (typeof (this.dataSource as any).transaction === 'function') {
      return this.dataSource.transaction(execute);
    }
    return execute({ query: this.dataSource.query.bind(this.dataSource), findOne: (_e: unknown, o: any) => this.docenteRepo.findOne(o), save: (_e: unknown, d: any) => this.docenteRepo.save(d) });
  }

  /** HU 2349 — Decisión del Comité Docente para la incorporación: Validado – Cumple → Apto para incorporación / Activo. */
  async registrarDecisionIncorporacion(id: string, body: any, actorId: string, ip?: string) {
    const docenteId = await this.resolveDocenteId(id, body?.periodoCarga || body?.periodo_carga || undefined);
    return new RundCicloDocente(this.dataSource).registrarDecisionIncorporacion(docenteId, body, { actorId, ip });
  }

  async listarRecategorizaciones(id: string, periodoCarga?: string) {
    return new RundCicloDocente(this.dataSource).listarRecategorizaciones(await this.resolveDocenteId(id, periodoCarga));
  }

  async iniciarRecategorizacion(id: string, body: any, actorId: string, ip?: string) {
    const docenteId = await this.resolveDocenteId(id, body?.periodoCarga || body?.periodo_carga || undefined);
    return new RundCicloDocente(this.dataSource).iniciarRecategorizacion(docenteId, body, { actorId, ip });
  }

  async revisarRecategorizacion(id: string, recategorizacionId: string, body: any, actorId: string, ip?: string) {
    const docenteId = await this.resolveDocenteId(id, body?.periodoCarga || body?.periodo_carga || undefined);
    return new RundCicloDocente(this.dataSource).revisarRecategorizacion(docenteId, recategorizacionId, body, { actorId, ip });
  }

  async decidirRecategorizacion(id: string, recategorizacionId: string, body: any, actorId: string, ip?: string) {
    const docenteId = await this.resolveDocenteId(id, body?.periodoCarga || body?.periodo_carga || undefined);
    return new RundCicloDocente(this.dataSource).decidirRecategorizacion(docenteId, recategorizacionId, body, { actorId, ip });
  }

  async guardarIncorporacion(id: string, body: any, actorId: string, ip?: string) {
    return new RundIncorporacion(this.dataSource).save(await this.resolveDocenteId(id), body, actorId, ip);
  }

  async updateDocente(id: string, body: any) {
    const suggestionIds = extractionIds(body.rundSuggestionIds);
    if (suggestionIds.length && !body.rundSensitiveAccess?.fullAccess) {
      throw new ForbiddenException('La validación de sugerencias requiere acceso GGP al documento original.');
    }
    const docenteId = await this.resolveDocenteId(id, body?.periodoCarga || body?.periodo_carga);
    const d = await this.docenteRepo.findOne({ where: { id: docenteId } });
    if (!d) throw new NotFoundException(`Docente ${id} no encontrado`);

    if (!body.soporteEdicionId || !String(body.justificacionEdicion || '').trim()) {
      throw new BadRequestException({
        message: 'Toda edicion del perfil docente requiere soporte documental y justificacion.',
        columna: 'SOPORTE_EDICION',
        datoErrado: '(vacio)',
        valorEsperado: 'Archivo de soporte y justificacion de la edicion',
      });
    }
    const soporteRows = await this.dataSource.query(
      `SELECT id FROM academic_work_plan."RundSoporteCampo"
       WHERE id::text = $1 AND docente_id = $2
         AND tipo_soporte = 'soporte_edicion_perfil'
         AND documento_carpeta_id IS NOT NULL
         AND COALESCE(estado, '') <> 'Rechazado'
       LIMIT 1`,
      [String(body.soporteEdicionId), docenteId],
    );
    if (!soporteRows[0]) {
      throw new BadRequestException('El soporte documental de la edicion no existe o no pertenece al docente.');
    }

    const authRows = await this.dataSource.query(
      `SELECT num_identificacion AS document_number FROM auth.personas WHERE id_person::text = $1 LIMIT 1`,
      [d.personaId],
    );
    const currentDocument = String(authRows[0]?.document_number || '');
    if (!currentDocument) throw new NotFoundException(`No se encontro la cedula del docente ${id}`);
    const normalizedCurrentDocument = currentDocument.trim().replace(/\./g, '').toUpperCase();
    const safeBody = { ...body };
    for (const key of Object.keys(safeBody)) {
      if (!findRundSensitiveFields({ [key]: true }).includes('DOCUMENTO_IDENTIDAD')) continue;
      const requested = String(safeBody[key] || '').trim().replace(/\./g, '').toUpperCase();
      if (requested && requested !== normalizedCurrentDocument && requested !== maskIdentityDocument(normalizedCurrentDocument)) {
        throw new BadRequestException('La cedula es el identificador unico del perfil y no se puede modificar.');
      }
      delete safeBody[key];
    }
    const requestedPeriod = body.periodoCarga || body.periodo_carga || null;
    // El número sigue siendo inmutable, pero se conserva para poder confirmar una
    // sugerencia OCR que coincide con la identidad ya registrada.
    const suggestionPayload = { ...safeBody, documentNumber: body.documentNumber };
    if (!d.periodoCarga) {
      throw new BadRequestException('El registro no tiene periodo RUND asociado. Debe regularizarse antes de editar para proteger sus relaciones PTA.');
    }
    if (requestedPeriod && String(requestedPeriod) !== String(d.periodoCarga)) {
      throw new BadRequestException('El periodo del registro docente no se puede modificar porque identifica su vinculacion con los PTA.');
    }
    const estadoActual = String(d.estado || 'ACTIVO').toUpperCase() === 'INACTIVO' ? 'INACTIVO' : 'ACTIVO';
    const estadoSolicitado = body.estado === undefined || body.estado === null
      ? estadoActual
      : String(body.estado).trim().toUpperCase();
    if (estadoSolicitado !== estadoActual) {
      throw new BadRequestException(
        'El estado no se puede modificar desde la edicion general. Use la accion Activar/Inactivar con su soporte documental especifico.',
      );
    }

    const ignoredAuditKeys = new Set(['soporteEdicionId', 'justificacionEdicion', 'actorId', 'cargadoPor', 'canal_origen', 'rundSensitiveAccess', 'rundSuggestionIds']);
    const changedFields = Object.keys(body).filter((key) => !ignoredAuditKeys.has(key));
    const execute = async (outerManager?: any) => {
      const suggestions = suggestionIds.length
        ? await lockExtractionSuggestions(outerManager, docenteId, suggestionIds, suggestionPayload) : [];
      const result = await this.upsertDocente({
        ...safeBody,
        canal_origen: 'MODAL',
        periodoCarga: d.periodoCarga,
        // La cedula siempre se obtiene de auth.personas; nunca se acepta del body al editar.
        documentNumber: currentDocument,
      }, {
        outerManager,
        // Editar otro dato no reconcilia de forma implícita la territorial operativa.
        preserveTerritorial: Boolean(d.territorialReportada && String(safeBody.territorialNombre || '').trim() === d.territorialReportada.trim()),
        audit: {
          actorId: body.actorId || body.cargadoPor || 'SISTEMA',
          canalOrigen: 'MODAL',
          accion: 'EDITAR',
          observacion: String(body.justificacionEdicion).trim(),
          soporteId: String(body.soporteEdicionId),
          ip: body?.ip,
          metadata: { camposEnviados: changedFields, ...(suggestionIds.length ? { sugerenciasLLM: suggestionIds, validacionHumana: true } : {}) },
          sensitiveAccess: body.rundSensitiveAccess,
          requiredSupport: {
            id: String(body.soporteEdicionId),
            type: 'soporte_edicion_perfil',
            docenteId,
          },
        },
      });
      if (suggestions.length) await confirmExtractionSuggestions(outerManager, suggestions, suggestionPayload,
        body.actorId || body.cargadoPor, String(body.justificacionEdicion).trim());
      return result;
    };
    return suggestionIds.length ? this.dataSource.transaction(execute) : execute();
  }

  async getStats(filters?: { territorial?: string; dedicacion?: string; vinculacion?: string; estado?: string; periodoCarga?: string; categoria?: string; genero?: string; nivelFormacion?: string; nucleoTematico?: string; convocatoria?: string; clase?: string; periodoPrueba?: string }) {
    const baseSql = this.authDocentesBaseSql();
    const params: any[] = [];
    const whereClause = filters ? this.buildAuthDocentesFilters(filters, params) : '';

    const [summary] = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE activo_efectivo = true)::int AS activos,
        COALESCE(SUM(COALESCE(horas_programables, 0)), 0)::int AS total_horas,
        COALESCE(ROUND(AVG(COALESCE(horas_programables, 0))::numeric, 1), 0)::float AS promedio_horas
      FROM auth_docentes
      ${whereClause}
    `, [...params]);

    // For grouped queries we need fresh copies of params each time since buildAuthDocentesFilters is stateful
    const mkParams = () => {
      const p: any[] = [];
      const w = filters ? this.buildAuthDocentesFilters(filters, p) : '';
      return { p, w };
    };

    const d = mkParams();
    const porDedicacion = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(NULLIF(TRIM(dedicacion_codigo), ''), 'SIN_DEDICACION') AS dedicacion,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${d.w}
      GROUP BY COALESCE(NULLIF(TRIM(dedicacion_codigo), ''), 'SIN_DEDICACION')
      ORDER BY total DESC
    `, d.p);

    const t = mkParams();
    const porTerritorial = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(territorial, auth_territorial, 'Sin territorial') AS territorial,
        COALESCE(territorial_id, auth_territorial_id::text) AS territorial_id,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${t.w}
      GROUP BY COALESCE(territorial, auth_territorial, 'Sin territorial'), COALESCE(territorial_id, auth_territorial_id::text)
      ORDER BY total DESC
    `, t.p);

    const c = mkParams();
    const porCategoria = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(NULLIF(TRIM(categoria), ''), 'Sin categoría') AS categoria,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${c.w}
      GROUP BY COALESCE(NULLIF(TRIM(categoria), ''), 'Sin categoría')
      ORDER BY total DESC
    `, c.p);

    const v = mkParams();
    const porVinculacion = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(NULLIF(TRIM(vinculacion_codigo), ''), 'SIN_VINCULACION') AS vinculacion_codigo,
        COALESCE(NULLIF(TRIM(vinculacion), ''), NULLIF(TRIM(vinculacion_codigo), ''), 'Sin vinculación') AS vinculacion,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${v.w}
      GROUP BY
        COALESCE(NULLIF(TRIM(vinculacion_codigo), ''), 'SIN_VINCULACION'),
        COALESCE(NULLIF(TRIM(vinculacion), ''), NULLIF(TRIM(vinculacion_codigo), ''), 'Sin vinculación')
      ORDER BY total DESC
    `, v.p);

    const nf = mkParams();
    const porNivelFormacion = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(NULLIF(TRIM(nivel_formacion), ''), 'Sin información') AS nivel_formacion,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${nf.w}
      GROUP BY COALESCE(NULLIF(TRIM(nivel_formacion), ''), 'Sin información')
      ORDER BY total DESC
    `, nf.p);

    const g = mkParams();
    const porGenero = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(NULLIF(TRIM(genero), ''), 'No especificado') AS genero,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${g.w}
      GROUP BY COALESCE(NULLIF(TRIM(genero), ''), 'No especificado')
      ORDER BY total DESC
    `, g.p);

    const e = mkParams();
    const porRangoEdad = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(NULLIF(TRIM(rango_edad), ''), 'Sin dato') AS rango_edad,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${e.w}
      GROUP BY COALESCE(NULLIF(TRIM(rango_edad), ''), 'Sin dato')
      ORDER BY rango_edad ASC
    `, e.p);

    const nt = mkParams();
    const porNucleoTematico = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(NULLIF(TRIM(nucleo_tematico), ''), 'Sin núcleo temático') AS nucleo_tematico,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${nt.w}
      GROUP BY COALESCE(NULLIF(TRIM(nucleo_tematico), ''), 'Sin núcleo temático')
      ORDER BY total DESC
    `, nt.p);

    // Por sede/CETAP
    const s = mkParams();
    const porSede = await this.dataSource.query(`
      ${baseSql}
      SELECT
        COALESCE(sede, auth_sede, 'Sin CETAP') AS sede,
        COALESCE(sede_id, auth_sede_id::text) AS sede_id,
        COUNT(*)::int AS total
      FROM auth_docentes
      ${s.w}
      GROUP BY COALESCE(sede, auth_sede, 'Sin CETAP'), COALESCE(sede_id, auth_sede_id::text)
      ORDER BY total DESC
    `, s.p);

    const cv = mkParams();
    const porConvocatoria = await this.dataSource.query(`
      ${baseSql}, convocatoria_members AS (${CONVOCATORIA_MEMBERS_SQL}), filtered AS (
        SELECT * FROM auth_docentes ${cv.w}
      )
      SELECT cm.clave AS convocatoria_clave, MIN(cm.nombre) AS convocatoria,
        COUNT(DISTINCT (f.docente_id,f.periodo_carga))::int AS total
      FROM filtered f JOIN convocatoria_members cm
        ON cm.docente_id=f.docente_id::text AND cm.periodo=f.periodo_carga
      GROUP BY cm.clave ORDER BY total DESC,convocatoria
    `, cv.p);

    const total = Number(summary?.total || 0);
    const activos = Number(summary?.activos || 0);
    return {
      total,
      activos,
      inactivos: total - activos,
      total_horas: Number(summary?.total_horas || 0),
      promedio_horas: Number(summary?.promedio_horas || 0),
      por_convocatoria: porConvocatoria,
      por_dedicacion: porDedicacion,
      por_territorial: porTerritorial,
      por_categoria: porCategoria,
      por_vinculacion: porVinculacion,
      por_nivel_formacion: porNivelFormacion,
      por_genero: porGenero,
      por_rango_edad: porRangoEdad,
      por_sede: porSede,
      por_nucleo_tematico: porNucleoTematico,
    };
  }

  async syncToAuthService(_authServiceUrl: string) {
    const docentes = await this.docenteRepo.count();
    return {
      total: docentes,
      created: 0,
      skipped: docentes,
      failed: 0,
      errors: [],
      message: 'El Banco de Docentes ya usa auth.personas/auth.user como fuente primaria.',
    };
  }

  async syncFromAuthService(authServiceUrl: string): Promise<{ total: number; created: number; skipped: number; failed: number }> {
    // Traer todos los usuarios con rol DOCENTE desde auth-service
    let page = 1;
    const allUsers: any[] = [];
    while (true) {
      const res = await fetch(`${authServiceUrl}/api/v1/users?role=DOCENTE&limit=100&page=${page}`);
      if (!res.ok) break;
      const body = await res.json().catch(() => ({}));
      const items: any[] = body?.data?.data || body?.data || [];
      allUsers.push(...items);
      const meta = body?.data?.meta || body?.meta || {};
      if (page >= (meta.totalPages ?? 1) || items.length === 0) break;
      page++;
    }

    let created = 0;
    let skipped = 0;
    let failed = 0;

    for (const item of allUsers) {
      const person = item.person || item;
      const email = (person.email || '').toLowerCase().trim();
      const identification = person.identification_number || '';
      if (!email && !identification) { skipped++; continue; }

      // Â¿Ya existe en banco de docentes?
      const existing = await this.docenteRepo.findOne({
        where: [
          { personaId: person.id || person.id_person } as any,
          { correoInstitucional: email } as any,
        ],
      });
      if (existing) { skipped++; continue; }

      // Crear con datos mínimos
      try {
        const fullName = `${person.first_name || ''} ${person.last_name || ''}`.trim() || email;
        await this.upsertDocente({
          documento_identidad: identification || email,
          nombre_completo: fullName,
          correo_institucional: email,
          territorial: 'Sede Central',
          vinculacion: 'Ocasional',
          dedicacion: 'TC',
          estado: 'ACTIVO',
        }, {
          rejectExisting: false,
          audit: {
            actorId: 'SISTEMA',
            canalOrigen: 'API',
            soporteId: 'AUTH_SYNC',
            observacion: 'Sincronización controlada desde el servicio de autenticación',
            metadata: { fuente: 'auth-service' },
          },
        });
        created++;
      } catch {
        failed++;
      }
    }

    return { total: allUsers.length, created, skipped, failed };
  }

  // —————————————————————————————————————————
  // Autogestión (Canal 3)
  // —————————————————————————————————————————

  async createInvitacion(correoInstitucional: string) {
    let invitacion = await this.invitacionRepo.findOne({ where: { correoInstitucional } });
    const token = randomUUID();
    const fechaExpiracion = new Date();
    fechaExpiracion.setDate(fechaExpiracion.getDate() + 7); // 7 days

    if (!invitacion) {
      invitacion = this.invitacionRepo.create({
        correoInstitucional,
        tokenAcceso: token,
        fechaExpiracion,
        estado: 'Enviada',
      });
    } else {
      invitacion.tokenAcceso = token;
      invitacion.fechaExpiracion = fechaExpiracion;
      invitacion.estado = 'Enviada';
      invitacion.intentosOtp = 0;
      invitacion.otpCodigo = null;
      invitacion.sesionTokenHash = null;
      invitacion.sesionExpiraEn = null;
    }
    
    await this.invitacionRepo.save(invitacion);

    // Enviar el enlace de autogestión por correo (vía notifications-service).
    const link = `${this.resolvePublicAppUrl()}/autogestion/docentes?token=${token}`;
    const subject = 'Invitación RUND — Actualiza tus datos docentes (ESAP)';
    const text = [
      'Hola,',
      '',
      'Has sido invitado a completar/actualizar tu Registro Único Nacional Docente (RUND) de la ESAP.',
      'Ingresa al siguiente enlace y valida tu identidad con el código que te enviaremos:',
      '',
      link,
      '',
      'Este enlace expira el ' + fechaExpiracion.toLocaleDateString('es-CO') + '.',
    ].join('\n');
    const html = `
      <p>Hola,</p>
      <p>Has sido invitado a completar/actualizar tu <strong>Registro Único Nacional Docente (RUND)</strong> de la ESAP.</p>
      <p>Ingresa al siguiente enlace y valida tu identidad con el código que te enviaremos:</p>
      <p><a href="${link}">${link}</a></p>
      <p>Este enlace expira el ${fechaExpiracion.toLocaleDateString('es-CO')}.</p>
    `;
    const emailResult = await this.sendEmail(correoInstitucional, subject, text, html, 'rund_invitacion');
    this.logger.log(`[RUND] Invitación procesada (enviada=${emailResult.sent}).`);

    const isDev = (process.env.NODE_ENV || 'development') !== 'production';
    return {
      tokenAcceso: token,
      expiresAt: fechaExpiracion,
      emailSent: emailResult.sent,
      emailError: emailResult.error,
      ...(isDev ? { devLink: link } : {}),
    };
  }

  async getInvitaciones() {
    const invitations = await this.invitacionRepo.find({ order: { updatedAt: 'DESC' } });
    // El enlace invita a iniciar OTP; nunca es la sesión autenticada ni incluye el borrador.
    return invitations.map((inv) => ({
      id: inv.id, correoInstitucional: inv.correoInstitucional, tokenAcceso: inv.tokenAcceso,
      estado: inv.estado, fechaExpiracion: inv.fechaExpiracion,
      createdAt: inv.createdAt, updatedAt: inv.updatedAt,
      borradorJson: { nombreCompleto: inv.borradorJson?.nombreCompleto || null },
    }));
  }

  async requestOtpByEmail(email: string) {
    let invitacion = await this.invitacionRepo.findOne({ where: { correoInstitucional: email } });
    if (!invitacion) {
      // Si no tiene invitación explícita, revisar si ya existe como docente en RUND
      const docente = await this.docenteRepo.findOne({
        where: [
          { correoInstitucional: email },
          { correoAlternativo: email }
        ]
      });
      if (!docente) {
        throw new NotFoundException('El correo no está dentro de la lista de elegibles del RUND');
      }
      
      // Crear invitación on-the-fly para permitir autogestión
      invitacion = this.invitacionRepo.create({
        correoInstitucional: email,
        tokenAcceso: randomUUID(),
        estado: 'Abierta',
        intentosOtp: 0,
        fechaExpiracion: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 días de vigencia
      });
      await this.invitacionRepo.save(invitacion);
    }
    
    if (invitacion.fechaExpiracion < new Date()) {
      // Si expiró, la renovamos automáticamente si están intentando acceder de nuevo
      invitacion.fechaExpiracion = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    }
    
    // Permitir reingreso incluso si la invitación estaba 'Gestionada' (para actualizar datos)
    if (invitacion.estado === 'Gestionada' || invitacion.estado === 'Vencida') {
      invitacion.estado = 'Abierta';
    }

    const otp = randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    invitacion.otpCodigo = otp;
    invitacion.otpExpiraEn = expiresAt;
    invitacion.estado = 'Abierta';
    invitacion.sesionTokenHash = null;
    invitacion.sesionExpiraEn = null;
    invitacion.intentosOtp = 0; // reset attempts
    await this.invitacionRepo.save(invitacion);

    // Enviar el código OTP por correo (vía notifications-service).
    const subject = 'Tu código de acceso RUND (ESAP)';
    const text = `Tu código de verificación es: ${otp}\n\nVence en 10 minutos. Si no solicitaste este código, ignora este correo.`;
    const html = `
      <p>Tu código de verificación RUND es:</p>
      <p style="font-size:24px;font-weight:bold;letter-spacing:4px">${otp}</p>
      <p>Vence en 10 minutos. Si no solicitaste este código, ignora este correo.</p>
    `;
    const emailResult = await this.sendEmail(invitacion.correoInstitucional, subject, text, html, 'rund_codigo_acceso');

    this.logger.log(`[RUND][OTP] Solicitud procesada (enviado=${emailResult.sent}).`);

    const isDev = ['development', 'test'].includes(process.env.NODE_ENV || 'development')
      && process.env.RUND_ENABLE_DEV_OTP === 'true';
    return {
      success: emailResult.sent || isDev,
      message: emailResult.sent ? 'Código OTP enviado al correo.' : 'No se pudo enviar el código. Intente nuevamente.',
      expiresAt,
      emailSent: emailResult.sent,
      ...(isDev ? { devOtp: otp } : {}),
    };
  }

  async verifyOtpForEmail(email: string, otp: string) {
    const invitacion = await this.invitacionRepo.findOne({ where: { correoInstitucional: email } });
    if (!invitacion) throw new NotFoundException('Correo inválido o no existe.');
    if (!invitacion.fechaExpiracion || new Date(invitacion.fechaExpiracion).getTime() <= Date.now()) {
      throw new ForbiddenException('La invitación ha expirado. Solicite un nuevo código.');
    }
    
    if (invitacion.intentosOtp >= 5) {
      throw new BadRequestException('Demasiados intentos fallidos. Solicite un nuevo código OTP.');
    }

    if (!invitacion.otpCodigo || !invitacion.otpExpiraEn || invitacion.otpExpiraEn < new Date()) {
      throw new BadRequestException('El código OTP ha expirado o no ha sido solicitado.');
    }

    if (invitacion.otpCodigo !== String(otp)) {
      invitacion.intentosOtp += 1;
      await this.invitacionRepo.save(invitacion);
      throw new BadRequestException('Código OTP incorrecto.');
    }

    const politicaTratamiento = rundDocumentalEnabled() ? rundPrivacyPolicy() : undefined;
    invitacion.otpCodigo = null;
    invitacion.otpExpiraEn = null;
    invitacion.intentosOtp = 0;
    invitacion.estado = 'OTP validado';
    const sessionToken = randomBytes(32).toString('hex');
    invitacion.sesionTokenHash = createHash('sha256').update(sessionToken).digest('hex');
    invitacion.sesionExpiraEn = new Date(Date.now() + 2 * 60 * 60 * 1000);
    await this.invitacionRepo.save(invitacion);

    return { success: true, sessionToken, politicaTratamiento };
  }

  private async requireAutogestionSession(token: string): Promise<BancoDocenteInvitacionEntity> {
    if (!/^[a-f0-9]{64}$/.test(String(token || ''))) throw new ForbiddenException('Valide su identidad con un código OTP.');
    const invitacion = await this.invitacionRepo.findOne({
      where: { sesionTokenHash: createHash('sha256').update(token).digest('hex') },
    });
    if (!invitacion || !['OTP validado', 'En proceso', 'Gestionada'].includes(invitacion.estado)
      || !(new Date(invitacion.fechaExpiracion).getTime() > Date.now())
      || !(new Date(invitacion.sesionExpiraEn!).getTime() > Date.now())) {
      throw new ForbiddenException('La sesión de autogestión ha expirado. Solicite un nuevo código OTP.');
    }
    return invitacion;
  }

  private restoreDraftDocument(draft: any, previous: any): any {
    const result = { ...(draft || {}) };
    for (const key of Object.keys(result)) {
      const fields = findRundSensitiveFields({ [key]: true });
      if (fields.includes('PUNTAJE_SALARIAL')) delete result[key];
      if (fields.includes('DOCUMENTO_IDENTIDAD') && String(result[key] || '').includes('*')) {
        const original = normalizeBancoDocentePayload(previous || {}).documentNumber;
        if (original && maskIdentityDocument(original) === result[key]) result[key] = original;
        else delete result[key];
      }
    }
    return result;
  }

  async saveDraft(token: string, draft: any) {
    const invitacion = await this.requireAutogestionSession(token);
    
    invitacion.borradorJson = this.restoreDraftDocument(draft, invitacion.borradorJson);
    invitacion.estado = 'En proceso';
    await this.invitacionRepo.save(invitacion);
    return { success: true };
  }

  async getDraft(token: string) {
    const invitacion = await this.requireAutogestionSession(token);
    const draft = invitacion.borradorJson || {};
    await recordRundAccess(this.dataSource, {
      actorId: `AUTOGESTION:${invitacion.id}`, roles: ['DOCENTE_AUTOGESTION'], fullAccess: false,
      endpoint: 'AUTOGESTION_BORRADOR', resourceId: invitacion.id, fields: findRundSensitiveFields(draft),
    });
    return { draft: protectRundSensitiveData(draft, false) };
  }

  async getAutogestionInfo(token: string) {
    const invitacion = await this.requireAutogestionSession(token);

    const email = invitacion.correoInstitucional;

    // Delegate to the same `list` query to get all calculated fields, using email as search filter
    const result = await this.list({ search: email, limit: 5 });
    
    // Find the exact match
    let match = result.data.find((d: any) => 
      d.correo_institucional?.toLowerCase() === email.toLowerCase() ||
      d.correo_personal?.toLowerCase() === email.toLowerCase() ||
      d.email?.toLowerCase() === email.toLowerCase()
    );

    // Si no está en auth_docentes, buscar directamente en Docente
    if (!match) {
      const docenteDirecto = await this.docenteRepo.findOne({
        where: [
          { correoInstitucional: email },
          { correoAlternativo: email }
        ]
      });

      if (docenteDirecto) {
        // Fetch supplementary person data from auth.personas
        const personRows = docenteDirecto.personaId ? await this.dataSource.query(
          `SELECT num_identificacion AS document_number, primer_nombre, segundo_nombre,
                  primer_apellido, segundo_apellido, nom_largo AS full_name,
                  email AS correo_personal, celular
           FROM auth.personas WHERE id_person::text = $1 LIMIT 1`,
          [docenteDirecto.personaId],
        ) : [];
        const person = personRows[0] || {};

        match = {
          docente_id: docenteDirecto.id,
          documento_identidad: person.document_number || null,
          nombre_completo: person.full_name || [person.primer_nombre, person.primer_apellido].filter(Boolean).join(' ') || docenteDirecto.correoInstitucional,
          primer_nombre: person.primer_nombre || null,
          primer_apellido: person.primer_apellido || null,
          segundo_nombre: person.segundo_nombre || null,
          segundo_apellido: person.segundo_apellido || null,
          correo_institucional: docenteDirecto.correoInstitucional,
          correo_personal: person.correo_personal || docenteDirecto.correoAlternativo,
          telefono: person.celular || null,
          nivel_formacion: docenteDirecto.nivelFormacion,
          pregrado: docenteDirecto.pregrado,
          especializacion: docenteDirecto.especializacion,
          maestria: docenteDirecto.maestria,
          doctorado: docenteDirecto.doctorado,
          posdoctorado: docenteDirecto.posDoctorado,
          titulos_adicionales: titulosAdicionalesGuardados(docenteDirecto.titulosAdicionales),
          perfil_academico: docenteDirecto.perfilAcademico,
          perfil_academico_pro: docenteDirecto.perfilAcademicoPro,
          nucleo_tematico: docenteDirecto.nucleoTematico,
          investigacion: docenteDirecto.investigacion,
          tipo_vinculacion: docenteDirecto.tipoVinculacion,
          territorial: docenteDirecto.territorialReportada || null,
          sede_nombre: null,
          dedicacion: docenteDirecto.dedicacion,
          escalafon: docenteDirecto.escalafon,
          inicio_vinculacion: docenteDirecto.fechaInicioVinculacion ? new Date(docenteDirecto.fechaInicioVinculacion).toISOString() : null,
          fin_vinculacion: docenteDirecto.fechaFinVinculacion ? new Date(docenteDirecto.fechaFinVinculacion).toISOString() : null,
          acto_administrativo_vinculacion: docenteDirecto.actoAdministrativoVinculacion,
          origen_vinculacion: docenteDirecto.origenVinculacion,
          situacion_administrativa: docenteDirecto.situacionAdministrativa,
          ultima_evaluacion: docenteDirecto.ultimaEvaluacion,
          puntaje_salarial: docenteDirecto.puntajeSalarial,
          horas_programables: docenteDirecto.horasAsignables,
          clase_docente: claseDesdeDedicacionYHoras(docenteDirecto.dedicacion, docenteDirecto.horasAsignables),
          estado: docenteDirecto.estado,
          periodo_carga: docenteDirecto.periodoCarga,
          id_rund: docenteDirecto.id,
        } as any;
      }
    }

    if (!match) return null;
    const sensitiveFields = findRundSensitiveFields(match);
    await this.logSensitiveDataAccess([{
      docenteId: String(match.docente_id || ''),
      actorId: `AUTOGESTION:${invitacion.id}`,
      roles: ['DOCENTE_AUTOGESTION'],
      fields: sensitiveFields,
      endpoint: 'AUTOGESTION_MI_PERFIL',
      fullAccess: false,
    }]);
    // La sesión OTP determina el perfil; nunca se acepta un docenteId del navegador.
    const [soportes, bloques] = await Promise.all([
      // Mensaje de corrección dirigido al titular autenticado; no incluye URL ni contenido del original.
      this.dataSource.query(`SELECT bloque, tipo_soporte, nombre_archivo, estado, observacion AS correccion_requerida
        FROM academic_work_plan."RundSoporteCampo"
        WHERE docente_id::text = $1 AND tipo_soporte NOT IN ('soporte_edicion_perfil', 'soporte_cambio_estado_perfil')
        ORDER BY "createdAt" ASC, id ASC`,
        // Oldest first: with several evidences per support, the portal keeps the most recent one.
        [String(match.docente_id)]),
      this.dataSource.query(`SELECT bloque, estado, observacion, fecha_revision
        FROM academic_work_plan."RundCampoEstado" WHERE docente_id::text = $1`, [String(match.docente_id)]),
    ]);
    return protectRundSensitiveData({ ...match, evidencias: { soportes, bloques } }, false);
  }

  async submitFromToken(token: string, data: any, ip?: string) {
    const invitacion = await this.requireAutogestionSession(token);
    
    const submissionData = this.restoreDraftDocument(data, invitacion.borradorJson);
    for (const key of Object.keys(submissionData)) {
      if (/correo.*institucional|correoinst|email/i.test(key.replace(/[^a-z]/gi, ''))) delete submissionData[key];
    }
    submissionData.CORREO_INSTITUCIONAL = invitacion.correoInstitucional;
    submissionData.correoInstitucional = invitacion.correoInstitucional;
    const existingDocente = await this.docenteRepo.findOne({
      where: [
        { correoInstitucional: invitacion.correoInstitucional },
        { correoAlternativo: invitacion.correoInstitucional },
      ],
      order: { updatedAt: 'DESC' },
    });
    if (!existingDocente) {
      const document = normalizeBancoDocentePayload(submissionData).documentNumber;
      if (document) {
        const owners = await this.dataSource.query(
          `SELECT d.id FROM academic_work_plan."Docente" d
           JOIN auth.personas p ON p.id_person = d."personaId"
           WHERE p.num_identificacion = $1 LIMIT 1`, [document],
        );
        if (owners.length) throw new ForbiddenException('El documento ya está vinculado a otro perfil. Contacte a Gestión Profesoral.');
      }
    }
    if (existingDocente?.personaId) {
      // Si la invitación llegó al correo alternativo, conservar el institucional registrado.
      submissionData.CORREO_INSTITUCIONAL = existingDocente.correoInstitucional || invitacion.correoInstitucional;
      submissionData.correoInstitucional = submissionData.CORREO_INSTITUCIONAL;
      const identityRows = await this.dataSource.query(
        `SELECT num_identificacion AS document_number
           FROM auth.personas
          WHERE id_person::text = $1
          LIMIT 1`,
        [existingDocente.personaId],
      );
      const trustedDocument = String(identityRows[0]?.document_number || '').trim();
      if (trustedDocument) {
        for (const key of Object.keys(submissionData)) {
          if (findRundSensitiveFields({ [key]: submissionData[key] }).includes('DOCUMENTO_IDENTIDAD')) delete submissionData[key];
        }
        submissionData.documentNumber = trustedDocument;
        submissionData.documento_identidad = trustedDocument;
      }
      delete submissionData.puntajeSalarial;
      delete submissionData.PUNTAJE_SALARIAL;
    }

    const habeasData = rundDocumentalEnabled() ? acceptedPrivacyPolicy(data) : undefined;
    // Inyectar el canal de origen para que el payload upsertDocente sepa
    submissionData.canal_origen = 'AUTOGESTION';

    // rejectExisting:false → un docente ya invitado puede actualizar sus datos vía
    // autogestión (upsert por num_identificacion). relaxValidation:true → validación
    // mínima (Canal 3): el docente aporta datos parciales y GGP completa/valida luego.
    const result = await this.upsertDocente(submissionData, {
      rejectExisting: false,
      relaxValidation: true,
      audit: {
        actorId: `AUTOGESTION:${invitacion.id}`,
        canalOrigen: 'AUTOGESTION',
        soporteId: invitacion.id,
        observacion: 'Información enviada mediante invitación y OTP verificado',
        ip,
        metadata: { invitacionId: invitacion.id, correoVerificado: true, habeasData },
        sensitiveAccess: { roles: ['DOCENTE_AUTOGESTION'], fullAccess: false, endpoint: 'AUTOGESTION_ENVIAR_PERFIL' },
      },
    });

    invitacion.estado = 'Gestionada';
    await this.invitacionRepo.save(invitacion);

    return protectRundSensitiveData(result, false);
  }

  /** Autoriza exclusivamente la carga documental posterior a una autogestión validada por OTP. */
  async authorizeAutogestionDocumentUpload(docenteId: string, token: string): Promise<string> {
    const invitacion = await this.requireAutogestionSession(token);
    if (!invitacion || invitacion.estado !== 'Gestionada' || invitacion.fechaExpiracion < new Date()) {
      throw new ForbiddenException('La sesión de autogestión no autoriza la carga documental.');
    }
    const resolvedId = await this.resolveDocenteId(docenteId);
    const docente = await this.docenteRepo.findOne({ where: { id: resolvedId } });
    const invitationEmail = invitacion.correoInstitucional.toLowerCase();
    const ownsProfile = [docente?.correoInstitucional, docente?.correoAlternativo]
      .filter(Boolean)
      .some((email) => String(email).toLowerCase() === invitationEmail);
    if (!ownsProfile) {
      throw new ForbiddenException('La invitación no corresponde al perfil docente indicado.');
    }
    return `AUTOGESTION:${invitacion.id}`;
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // BR-038..BR-061 â€” Soporte documental, aprobaciÃ³n y validaciÃ³n RUND
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  private static readonly BLOQUES = Object.keys(EVIDENCE_TYPES);

  /**
   * BR-039 â€” CatÃ¡logo de tipos de soporte vÃ¡lidos por bloque.
   */
  private static readonly CATALOGO_SOPORTE: Record<string, string[]> = EVIDENCE_TYPES;


  // DDL for RundCampoEstado and RundSoporteCampo moved to:
  //   db/migrations/333_create_rund_tables_and_sequence.sql

  /**
   * Resuelve cualquier ID (docente_id, persona_id, usuario_id) al docente_id real de la tabla Docente.
   */
  async resolveDocenteId(anyId: string, periodoCarga?: string): Promise<string> {
    if (!anyId) {
      throw new BadRequestException('ID no proporcionado');
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(anyId);

    // 1. Verificar si ya es el docente_id directo
    if (isUuid) {
      const exists = await this.docenteRepo.findOne({ where: { id: anyId } });
      if (exists?.eliminadoRund) throw new NotFoundException('Este registro fue eliminado de RUND.');
      if (exists) return exists.id;

      // 2. Buscar por personaId
      const byPersona = await this.docenteRepo.findOne({ where: { personaId: anyId, eliminadoRund: false, ...(periodoCarga ? { periodoCarga } : {}) } as any });
      if (byPersona) return byPersona.id;
    }

    // 3. Resolver por usuario, persona o cédula sin convertir la cédula a UUID.
    const resolvedRows = await this.dataSource.query(
      `SELECT d.id
       FROM academic_work_plan."Docente" d
       JOIN auth.personas p ON p.id_person = d."personaId"
       LEFT JOIN auth."user" u ON u.id_person = p.id_person
       WHERE (p.id_person::text = $1
          OR u.id_user::text = $1
          OR UPPER(regexp_replace(BTRIM(p.num_identificacion::text), '\\.', '', 'g')) = UPPER(regexp_replace(BTRIM($1::text), '\\.', '', 'g')))
         AND ($2::text IS NULL OR d."periodoCarga" = $2::text)
         AND COALESCE(d."eliminadoRund", false)=false
       ORDER BY
         CASE WHEN $2::text IS NOT NULL AND d."periodoCarga" = $2::text THEN 0 ELSE 1 END,
         d."updatedAt" DESC NULLS LAST
       LIMIT 1`,
      [anyId, periodoCarga || null],
    );
    if (resolvedRows[0]?.id) return resolvedRows[0].id;

    // Fallback: retornar el ID original
    return anyId;
  }

  /**
   * BR-044 — Obtener estados de aprobación por bloque para un docente.
   */
  async getBloques(docenteId: string, includeDataReview = false) {
    docenteId = await this.resolveDocenteId(docenteId);

    let bloques = await this.dataSource.query(
      `SELECT * FROM academic_work_plan."RundCampoEstado" WHERE docente_id = $1 ORDER BY bloque ASC`,
      [docenteId],
    ).then(currentBlockRows);

    // Si no existen bloques, inicializarlos
    if (bloques.length < BancoDocentesService.BLOQUES.length) {
      await this.inicializarBloques(docenteId);
      bloques = currentBlockRows(await this.dataSource.query('SELECT * FROM academic_work_plan."RundCampoEstado" WHERE docente_id = $1 ORDER BY bloque ASC', [docenteId]));
    }

    // Cargar soportes por bloque
    const soportes = await withCurrentEvidenceDocuments(this.dataSource, docenteId, await this.dataSource.query(
      `SELECT * FROM academic_work_plan."RundSoporteCampo" WHERE docente_id = $1 ORDER BY bloque ASC, "createdAt" DESC`,
      [docenteId],
    ));

    const soportesPorBloque: Record<string, any[]> = {};
    const dataProfile = includeDataReview ? await loadDataReviewProfile(this.dataSource,docenteId) : null;
    const dataReviews = includeDataReview ? await loadDataReviews(this.dataSource,docenteId) : [];
    const names = await resolveRundActorNames(this.dataSource, [
      ...bloques.flatMap((block: any) => [block.cargado_por, block.revisado_por]),
      ...dataReviews.map((review: any) => review.actor_id),
      ...soportes.flatMap((support: any) => [support.cargado_por,
        ...Object.values(support.revisiones_campos || {}).map((decision: any) => decision.revisadoPor)]),
    ]);
    for (const s of soportes) {
      if (!soportesPorBloque[s.bloque]) soportesPorBloque[s.bloque] = [];
      soportesPorBloque[s.bloque].push({ ...s,
        cargadoPorNombre: rundActorName(names, s.cargado_por),
        revisiones_campos: Object.fromEntries(Object.entries(s.revisiones_campos || {}).map(([key, decision]: [string, any]) => [key, {
          ...decision, revisadoPorNombre: decision.revisadoPor ? rundActorName(names, decision.revisadoPor) : null,
        }])),
      });
    }

    const inactivas = await this.carpetasInactivasDe(docenteId);
    return bloques.map((b: any) => ({
      ...b,
      aplica: !inactivas.has(b.bloque),
      cargadoPorNombre: b.cargado_por ? rundActorName(names, b.cargado_por) : null,
      revisadoPorNombre: b.revisado_por ? rundActorName(names, b.revisado_por) : null,
      ...(includeDataReview ? {revisionDatos:Object.fromEntries(Object.entries(dataReviewContext(b.bloque,dataProfile,soportesPorBloque[b.bloque] || [],dataReviews,b.estado))
        .map(([key,value])=>[key,{...value,revisadoPorNombre:value.revisadoPor ? rundActorName(names,value.revisadoPor):null}]))}:{}),
      soportes: soportesPorBloque[b.bloque] || [],
      puedeDevolver: canReturnEvidenceBlock(b.bloque, soportesPorBloque[b.bloque] || []),
      tiposSoporteRequeridos: BancoDocentesService.CATALOGO_SOPORTE[b.bloque] || [],
    }));
  }

  /**
   * Carpetas que no aplican al tipo de vinculación del docente (Configuración de carpetas).
   * Si la consulta falla, todas las carpetas aplican: nunca se oculta información por un error de configuración.
   */
  private async carpetasInactivasDe(docenteId: string): Promise<Set<string>> {
    try {
      const [docente] = (await this.dataSource.query(
        `SELECT "tipoVinculacion", "vinculacionDisplay" FROM academic_work_plan."Docente" WHERE id::text = $1`, [docenteId])) || [];
      if (!docente) return new Set();
      const rows = await this.dataSource.query(
        `SELECT bloque FROM academic_work_plan."RundCarpetaConfiguracion" WHERE tipo_vinculacion = $1 AND activo = FALSE`,
        [claveTipoVinculacion(docente.tipoVinculacion || docente.vinculacionDisplay)]);
      return new Set((Array.isArray(rows) ? rows : []).map((row: any) => String(row.bloque)));
    } catch (error) {
      this.logger.warn(`No se pudo leer la configuración de carpetas: ${(error as Error).message}`);
      return new Set();
    }
  }

  /**
   * Inicializar bloques de aprobaciÃ³n al crear/importar un docente.
   */
  async inicializarBloques(docenteId: string, cargadoPor?: string, canalOrigen?: string, db: DataSource | EntityManager = this.dataSource) {
    const result: any[] = [];
    for (const bloque of BancoDocentesService.BLOQUES) {
      const existing = await db.query(
        `SELECT id FROM academic_work_plan."RundCampoEstado" WHERE docente_id = $1 AND bloque = $2 LIMIT 1`,
        [docenteId, bloque],
      );
      if (existing.length === 0) {
        const id = randomUUID();
        // BR-038 â€” CONTACTO no es crÃ­tico, no exige soporte
        const estadoInicial = bloque === 'CONTACTO' ? 'Pendiente' : 'Soporte faltante';
        await db.query(
          `INSERT INTO academic_work_plan."RundCampoEstado" 
           (id, docente_id, bloque, estado, cargado_por, canal_origen, version, soporte_ids, "createdAt", "updatedAt")
           VALUES ($1, $2, $3, $4, $5, $6, 1, '[]', NOW(), NOW())`,
          [id, docenteId, bloque, estadoInicial, cargadoPor || null, canalOrigen || null],
        );
        result.push({ id, docenteId, bloque, estado: estadoInicial });
      }
    }
    return result;
  }

  /**
   * Aprobar un bloque con permisos RUND y trazabilidad del actor.
   * BR-038 â€” Verifica que exista al menos un soporte para bloques crÃ­ticos.
   */
  async aprobarBloque(docenteId: string, bloque: string, aprobadorId: string, ip?: string, blockVersion?: number) {
    return new RundEvidenceWorkflow(this.dataSource).reviewBlock(await this.resolveDocenteId(docenteId), bloque, aprobadorId, undefined, ip, blockVersion);
  }

  async devolverBloque(docenteId: string, bloque: string, aprobadorId: string, observacion: string, ip?: string, blockVersion?: number) {
    return new RundEvidenceWorkflow(this.dataSource).reviewBlock(await this.resolveDocenteId(docenteId), bloque, aprobadorId, observacion ?? '', ip, blockVersion);
  }

  async revisarSoporte(docenteId: string, bloque: string, soporteId: string, data: any, actorId: string, ip?: string) {
    return new RundEvidenceWorkflow(this.dataSource).reviewSupport(await this.resolveDocenteId(docenteId), bloque, soporteId, data, actorId, ip);
  }
  async revisarDato(docenteId: string, bloque: string, campo: string, data: any, actorId: string, ip?: string) {
    return new RundEvidenceWorkflow(this.dataSource).reviewData(await this.resolveDocenteId(docenteId),bloque,campo,data,actorId,ip);
  }

  /**
   * BR-046 â€” Cuando un dato aprobado cambia, vuelve a Pendiente y se guarda la versiÃ³n anterior.
   */
  async reevaluarBloqueAlEditar(docenteId: string, bloque: string, editadoPor?: string) {
    const bloqueUpper = bloque.toUpperCase();
    const [campoEstado] = await this.dataSource.query(
      `SELECT * FROM academic_work_plan."RundCampoEstado" WHERE docente_id = $1 AND bloque = $2 LIMIT 1`,
      [docenteId, bloqueUpper],
    );

    if (!campoEstado) return;

    // Solo reevaluar si estaba aprobado
    if (campoEstado.estado === 'Aprobado') {
      await this.dataSource.query(
        `UPDATE academic_work_plan."RundCampoEstado" 
         SET estado = 'Pendiente', version = version + 1, cargado_por = $1, 
             revisado_por = NULL, observacion = 'Dato aprobado fue modificado â€” requiere re-aprobaciÃ³n', 
             fecha_revision = NULL, "updatedAt" = NOW()
         WHERE docente_id = $2 AND bloque = $3`,
        [editadoPor || null, docenteId, bloqueUpper],
      );

      // Revertir activaciÃ³n global
      await this.dataSource.query(
        `UPDATE academic_work_plan."Docente" SET "estadoAprobacion" = 'PENDIENTE_APROBACION' WHERE id = $1 AND "estadoAprobacion" = 'ACTIVO_RUND'`,
        [docenteId],
      );

      this.logger.log(`[BR-046] RE-EVALUAR bloque=${bloqueUpper} docente=${docenteId} (dato aprobado editado)`);
      await this.logAudit({
        docenteId,
        bloque: bloqueUpper,
        accion: 'EDITAR',
        actorId: editadoPor || 'SISTEMA',
        observacion: 'Dato aprobado fue modificado — requiere re-aprobación',
      });
    }
  }

  /**
   * BR-047 â€” Activar registro solo si todos los bloques obligatorios estÃ¡n Aprobados.
   */
  async verificarActivacion(docenteId: string): Promise<{ activable: boolean; completitud: Record<string, string> }> {
    docenteId = await this.resolveDocenteId(docenteId);

    // Verificar que todos los bloques obligatorios estÃ©n aprobados
    return new RundEvidenceWorkflow(this.dataSource).refreshSummary(docenteId);
  }

  /**
   * BR-039 â€” Vincular un soporte a un bloque, validando el catÃ¡logo.
   */
  async vincularSoporte(docenteId: string, bloque: string, data: {
    tipoSoporte: string;
    campo?: string;
    documentoCarpetaId?: string;
    nombreArchivo?: string;
    fechaVencimiento?: string;
    cargadoPor?: string;
    canalOrigen?: string;
  }) {
    docenteId = await this.resolveDocenteId(docenteId);
    const bloqueUpper = bloque.toUpperCase();
    const catalogoValido = BancoDocentesService.CATALOGO_SOPORTE[bloqueUpper];
    if (!catalogoValido) {
      throw new BadRequestException(`Bloque invÃ¡lido: ${bloque}`);
    }

    // BR-039 â€” Validar tipo de soporte contra el catÃ¡logo
    if (catalogoValido.length > 0 && !catalogoValido.includes(data.tipoSoporte)) {
      throw new BadRequestException({
        message: `BR-039: Tipo de soporte "${data.tipoSoporte}" no vÃ¡lido para el bloque ${bloqueUpper}. Tipos esperados: ${catalogoValido.join(', ')}`,
        rule: 'BR-039',
        tiposPermitidos: catalogoValido,
      });
    }

    await assertRundEvidenceData(this.dataSource, docenteId, data.tipoSoporte, data.campo);

    const { randomUUID } = require('crypto');
    const newId = randomUUID();
    const soporteHistorico = ['soporte_edicion_perfil', 'soporte_cambio_estado_perfil'].includes(data.tipoSoporte);
    // Soporte, estado del bloque y auditoría se confirman juntos: sin rastro en el log inmutable no hay cambio (NF002).
    const id = await this.dataSource.transaction(async (manager) => {
      const existing = await manager.query(
        `SELECT id FROM academic_work_plan."RundSoporteCampo" WHERE docente_id = $1 AND tipo_soporte = $2 ORDER BY "createdAt" ASC`,
        [docenteId, data.tipoSoporte]
      );

      let id = newId;
      if (existing.length > 0 && !soporteHistorico) {
        id = existing[0].id;
        await manager.query(
          `UPDATE academic_work_plan."RundSoporteCampo" 
           SET documento_carpeta_id = $1, nombre_archivo = COALESCE($2, nombre_archivo), cargado_por = $3, estado = 'Pendiente', observacion = NULL, revisiones_campos = '{}'::jsonb, "updatedAt" = NOW()
           WHERE id = $4`,
          [data.documentoCarpetaId || null, data.nombreArchivo || null, data.cargadoPor || 'SYSTEM', id]
        );
      
        // Clean up duplicate rows if they exist
        if (existing.length > 1) {
          const duplicateIds = existing.slice(1).map((r: any) => r.id);
          await manager.query(
            `DELETE FROM academic_work_plan."RundSoporteCampo" WHERE id = ANY($1)`,
            [duplicateIds]
          );
        }
      } else {
        await manager.query(
          `INSERT INTO academic_work_plan."RundSoporteCampo" 
           (id, docente_id, bloque, tipo_soporte, documento_carpeta_id, nombre_archivo, estado, cargado_por, "createdAt")
           VALUES ($1, $2, $3, $4, $5, $6, 'Pendiente', $7, NOW())`,
          [id, docenteId, bloqueUpper, data.tipoSoporte, data.documentoCarpetaId || null, data.nombreArchivo || null, data.cargadoPor || 'SYSTEM']
        );
      }

      // Actualizar estado del bloque de 'Soporte faltante' a 'Pendiente'
      await manager.query(
        `UPDATE academic_work_plan."RundCampoEstado" 
         SET estado = CASE WHEN estado = 'Soporte faltante' THEN 'Pendiente' ELSE estado END, "updatedAt" = NOW()
         WHERE docente_id = $1 AND bloque = $2`,
        [docenteId, bloqueUpper],
      );

      await this.writeAuditWithManager(manager, {
        docenteId,
        bloque: bloqueUpper,
        accion: 'VINCULAR_SOPORTE',
        actorId: data.cargadoPor || 'SISTEMA',
        canalOrigen: data.canalOrigen || (soporteHistorico ? 'MODAL' : undefined),
        soporteId: id,
        metadata: { tipoSoporte: data.tipoSoporte, nombreArchivo: data.nombreArchivo || null },
      });
      return id;
    });

    return { success: true, id, bloque: bloqueUpper, tipoSoporte: data.tipoSoporte, documentoCarpetaId: data.documentoCarpetaId };
  }

  /**
   * BR-052 â€” ValidaciÃ³n de unicidad de documento y correo institucional.
   */
  async validarUnicidad(documentNumber: string, correoInstitucional: string, excludeDocenteId?: string): Promise<{ duplicados: any[] }> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIndex = 1;

    if (documentNumber) {
      conditions.push(`UPPER(regexp_replace(BTRIM(p.num_identificacion::text), '\\.', '', 'g')) = UPPER(regexp_replace(BTRIM($${paramIndex}::text), '\\.', '', 'g'))`);
      params.push(documentNumber);
      paramIndex++;
    }
    if (correoInstitucional) {
      conditions.push(`d."correoInstitucional" = $${paramIndex}`);
      params.push(correoInstitucional.toLowerCase());
      paramIndex++;
    }

    if (conditions.length === 0) return { duplicados: [] };

    let sql = `
      SELECT d.id, d.estado, p.num_identificacion AS documento, d."correoInstitucional" AS correo,
             p.nom_largo AS nombre
      FROM academic_work_plan."Docente" d
      JOIN auth.personas p ON p.id_person = d."personaId"
      WHERE d.estado = 'ACTIVO' AND COALESCE(d."eliminadoRund", false)=false AND (${conditions.join(' OR ')})
    `;

    if (excludeDocenteId) {
      sql += ` AND d.id != $${paramIndex}`;
      params.push(excludeDocenteId);
    }

    const duplicados = await this.dataSource.query(sql, params);
    return { duplicados };
  }

  /**
   * BR-053 â€” DetecciÃ³n de posible duplicado por nombre + fecha nacimiento.
   */
  async detectarPosibleDuplicado(nombreCompleto: string, fechaNacimiento: Date | null): Promise<{ posiblesDuplicados: any[] }> {
    if (!nombreCompleto || !fechaNacimiento) return { posiblesDuplicados: [] };

    const nombre = nombreCompleto.toUpperCase().trim();
    const fecha = fechaNacimiento instanceof Date ? fechaNacimiento : new Date(fechaNacimiento);

    const rows = await this.dataSource.query(
      `SELECT d.id, p.num_identificacion AS documento, d."correoInstitucional" AS correo,
              p.nom_largo AS nombre_completo,
              p.fec_nacimiento AS fecha_nacimiento
       FROM academic_work_plan."Docente" d
       JOIN auth.personas p ON p.id_person = d."personaId"
       WHERE d.estado = 'ACTIVO'
         AND COALESCE(d."eliminadoRund", false)=false
         AND UPPER(TRIM(p.nom_largo)) = $1
         AND p.fec_nacimiento::date = $2::date`,
      [nombre, fecha.toISOString().split('T')[0]],
    );

    return { posiblesDuplicados: rows };
  }

  /**
   * BR-054 â€” Validar coherencia tipo â†” formato de nÃºmero de documento.
   */
  validarFormatoDocumento(tipoDocumento: string, numero: string): { valido: boolean; error?: string } {
    if (!tipoDocumento || !numero) return { valido: true };

    const tipo = tipoDocumento.toUpperCase().trim();
    const num = numero.trim().replace(/\./g, '');

    switch (tipo) {
      case 'CC':
        // CÃ©dula de CiudadanÃ­a: 6-10 dÃ­gitos numÃ©ricos
        if (!/^\d{6,10}$/.test(num)) {
          return { valido: false, error: `BR-054: CÃ©dula de CiudadanÃ­a debe tener entre 6 y 10 dÃ­gitos numÃ©ricos. Recibido: "${num}"` };
        }
        break;
      case 'CE':
        // CÃ©dula de ExtranjerÃ­a: 6-12 caracteres alfanumÃ©ricos
        if (!/^[A-Za-z0-9]{6,12}$/.test(num)) {
          return { valido: false, error: `BR-054: CÃ©dula de ExtranjerÃ­a debe tener entre 6 y 12 caracteres alfanumÃ©ricos. Recibido: "${num}"` };
        }
        break;
      case 'PA':
        // Pasaporte: 5-15 caracteres alfanumÃ©ricos
        if (!/^[A-Za-z0-9]{5,15}$/.test(num)) {
          return { valido: false, error: `BR-054: Pasaporte debe tener entre 5 y 15 caracteres alfanumÃ©ricos. Recibido: "${num}"` };
        }
        break;
      case 'PEP':
        // PEP: alfanumÃ©rico, 5-20 caracteres
        if (!/^[A-Za-z0-9]{5,20}$/.test(num)) {
          return { valido: false, error: `BR-054: PEP debe tener entre 5 y 20 caracteres alfanumÃ©ricos. Recibido: "${num}"` };
        }
        break;
    }

    return { valido: true };
  }

  /**
   * BR-048 â€” Validar coherencia categorÃ­a â†” nivel de formaciÃ³n.
   */
  validarCategoriaFormacion(categoria: string | null, nivelFormacion: string | null): { valido: boolean; alerta?: string } {
    if (!categoria || !nivelFormacion) return { valido: true };

    const cat = normalizeLookupText(categoria);
    const nivel = normalizeLookupText(nivelFormacion);

    // CategorÃ­as que exigen al menos maestrÃ­a
    const categoriasAltas = ['titular', 'asociado'];
    // CategorÃ­as que exigen al menos especializaciÃ³n
    const categoriasMedias = ['asistente'];

    if (categoriasAltas.some(c => cat.includes(c))) {
      if (!['maestria', 'doctorado', 'posdoctorado', 'postdoctorado'].some(n => nivel.includes(n))) {
        return {
          valido: false,
          alerta: `BR-048: La categorÃ­a "${categoria}" exige al menos nivel de MaestrÃ­a. Nivel declarado: "${nivelFormacion}".`,
        };
      }
    }

    if (categoriasMedias.some(c => cat.includes(c))) {
      if (!['especializacion', 'maestria', 'doctorado', 'posdoctorado', 'postdoctorado'].some(n => nivel.includes(n))) {
        return {
          valido: false,
          alerta: `BR-048: La categorÃ­a "${categoria}" exige al menos nivel de EspecializaciÃ³n. Nivel declarado: "${nivelFormacion}".`,
        };
      }
    }

    return { valido: true };
  }

  /**
   * BR-049 â€” Validar coherencia rÃ©gimen â†” vinculaciÃ³n.
   */
  validarRegimenVinculacion(tipoVinculacion: string, regimenNormativo: string): { valido: boolean; error?: string } {
    const vinc = tipoVinculacion?.toUpperCase();
    const reg = (regimenNormativo || '').toLowerCase();

    if (vinc === 'CARRERA1' && !reg.includes('009')) {
      return { valido: false, error: 'BR-049: Carrera1 debe tener rÃ©gimen Acuerdo 009/2004.' };
    }
    if (vinc === 'CARRERA2' && !reg.includes('003')) {
      return { valido: false, error: 'BR-049: Carrera2 debe tener rÃ©gimen Acuerdo 003/2018.' };
    }

    return { valido: true };
  }

  /**
   * BR-055 â€” Verificar soportes prÃ³ximos a vencer.
   */
  async getSoportesProximosVencer(diasUmbral = 30): Promise<any[]> {
    const rows = await this.dataSource.query(
      `SELECT sc.*, d."correoInstitucional", 
              p.primer_nombre || ' ' || COALESCE(p.primer_apellido, '') AS nombre_docente
       FROM academic_work_plan."RundSoporteCampo" sc
       JOIN academic_work_plan."Docente" d ON d.id = sc.docente_id
       JOIN academic_work_plan."Persona" p ON p.id = d."personaId"
       WHERE sc.fecha_vencimiento IS NOT NULL
         AND sc.estado != 'Rechazado'
         AND sc.fecha_vencimiento <= (NOW() + INTERVAL '${diasUmbral} days')
       ORDER BY sc.fecha_vencimiento ASC`,
    );
    return rows;
  }

  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
  // BR-056 â€” AuditorÃ­a inmutable + Tarjeta RUND
  // â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•

  /**
   * BR-056 â€” Registrar entrada inmutable en el log de auditorÃ­a.
   */
  async logAudit(entry: {
    docenteId: string;
    bloque?: string;
    accion: string;
    actorId: string;
    canalOrigen?: string;
    campoAfectado?: string;
    datoPrevio?: string;
    datoNuevo?: string;
    observacion?: string;
    soporteId?: string;
    ip?: string;
    metadata?: Record<string, any>;
  }) {
    try {
      const log = this.auditLogRepo.create({
        docenteId: entry.docenteId,
        bloque: entry.bloque || null,
        accion: entry.accion,
        actorId: entry.actorId,
        canalOrigen: entry.canalOrigen || null,
        campoAfectado: entry.campoAfectado || null,
        datoPrevio: entry.datoPrevio || null,
        datoNuevo: entry.datoNuevo || null,
        observacion: entry.observacion || null,
        soporteId: entry.soporteId || null,
        ip: entry.ip || null,
        metadata: entry.metadata || {},
      });
      await this.auditLogRepo.save(log);
    } catch (e: any) {
      this.logger.warn(`[AUDIT] Failed to write log: ${e.message}`);
    }
  }

  /**
   * Registra consultas de datos sensibles antes de entregar la respuesta.
   * A diferencia del log operativo tolerante a fallos, este método falla cerrado:
   * si no es posible auditar, el controlador no debe revelar los datos.
   * Nunca persiste la cédula ni el puntaje; solo identifica los campos consultados.
   */
  async logSensitiveDataAccess(entries: Array<{
    docenteId: string;
    actorId: string;
    roles: string[];
    fields: string[];
    endpoint: string;
    fullAccess: boolean;
    ip?: string;
    resourceId?: string;
  }>): Promise<void> {
    const uniqueEntries = new Map<string, typeof entries[number]>();
    for (const entry of entries) {
      if (entry.fields.length === 0) continue;
      if (!entry.docenteId) {
        await recordRundAccess(this.dataSource, entry);
        continue;
      }
      const key = `${entry.docenteId}:${entry.endpoint}:${entry.fullAccess}:${entry.fields.slice().sort().join(',')}`;
      uniqueEntries.set(key, entry);
    }
    if (uniqueEntries.size === 0) return;

    const logs = Array.from(uniqueEntries.values()).map((entry) => this.auditLogRepo.create({
      docenteId: entry.docenteId,
      bloque: 'SEGURIDAD',
      accion: 'CONSULTAR_DATOS_SENSIBLES',
      actorId: entry.actorId,
      canalOrigen: 'API',
      campoAfectado: entry.fields.join(','),
      datoPrevio: null,
      datoNuevo: null,
      observacion: entry.fullAccess ? 'Consulta autorizada de datos sensibles.' : 'Consulta con datos sensibles enmascarados.',
      soporteId: null,
      ip: entry.ip || null,
      metadata: {
        endpoint: entry.endpoint,
        roles: entry.roles,
        campos: entry.fields,
        resultado: entry.fullAccess ? 'COMPLETO' : 'ENMASCARADO',
        valoresIncluidosEnLog: false,
      },
    }));
    await this.auditLogRepo.save(logs);
  }

  async logSensitiveResourceAccess(entry: Parameters<typeof recordRundAccess>[1]): Promise<void> {
    await recordRundAccess(this.dataSource, entry);
  }

  /**
   * BR-056 â€” Obtener historial de auditorÃ­a de un docente.
   */
  async getAuditoria(docenteId: string, limit = 50): Promise<any[]> {
    docenteId = await this.resolveDocenteId(docenteId);
    // resolveDocenteId devuelve el id original si no encuentra nada: un perfil inexistente no es un historial vacío.
    if (!(await this.docenteRepo.findOne({ where: { id: docenteId }, select: ['id'] }))) {
      throw new NotFoundException(`Docente ${docenteId} no encontrado`);
    }
    // Las consultas de datos sensibles se generan en cada apertura de la ficha y llenarían el tope:
    // se piden aparte (las más recientes) para que ediciones y decisiones sigan visibles en el historial.
    const [actions, consultations] = await Promise.all([
      leerAuditoriaRund(this.dataSource, docenteId, { consultasSensibles: false, limit }),
      leerAuditoriaRund(this.dataSource, docenteId, { consultasSensibles: true, limit: RUND_AUDITORIA_CONSULTAS }),
    ]);
    const logs = [...actions, ...consultations].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const names = await resolveRundActorNames(this.dataSource, logs.map(log => log.actorId));
    return logs.map(log => ({ ...log, cambios: auditCambios(log), actorNombre: rundActorName(names, log.actorId) }));
  }

  /**
   * Â§6.3 / BR-059 â€” Obtener tarjeta RUND completa para Carpeta Digital.
   * Retorna datos del docente organizados por bloque + estados + soportes + semÃ¡foro.
   */
  async getTarjetaRUND(docenteId: string) {
    docenteId = await this.resolveDocenteId(docenteId);
    const docente = await this.docenteRepo.findOne({ where: { id: docenteId } });
    if (!docente) throw new NotFoundException('Docente no encontrado.');

    // Obtener datos de persona
    let p: any = {};
    try {
      const persona = await this.dataSource.query(
        `SELECT nom_largo, num_identificacion, tip_identificacion, gen_tercero, fec_nacimiento, dir_email, tel_celular
         FROM auth.personas WHERE id_person = $1 LIMIT 1`,
        [docente.personaId],
      );
      p = persona[0] || {};
    } catch { /* persona data not available */ }

    // Obtener bloques de aprobaciÃ³n
    let bloques: any[] = [];
    try {
      bloques = await this.getBloques(docenteId) as any[];
    } catch { /* no blocks yet */ }

    // Obtener soportes
    let soportes: any[] = [];
    try {
      soportes = await this.dataSource.query(
        `SELECT * FROM academic_work_plan."RundSoporteCampo" WHERE docente_id = $1 ORDER BY bloque, "createdAt" DESC`,
        [docenteId],
      );
    } catch { /* no support docs yet */ }

    // Obtener validaciÃ³n documental
    let validacion: any[] = [];
    try {
      validacion = await this.dataSource.query(
        `SELECT * FROM academic_work_plan.validacion_documental WHERE docente_id = $1`,
        [docenteId],
      );
    } catch { /* table may not exist */ }

    const fechaNacimiento = p.fec_nacimiento || null;
    const edad = computeEdad(fechaNacimiento, (docente as any).edadReferencia);
    const rangoEdad = computeRangoEdad(edad, (docente as any).rangoEdad);
    const genUpper = (p.gen_tercero || '').toUpperCase();
    const sexoBiologico = (docente as any).sexoBiologico || (genUpper.startsWith('M') ? 'Hombre' : (genUpper.startsWith('F') ? 'Mujer' : genUpper ? 'Otro' : null));
    const territorialNombre = docente.territorialReportada || await this.getTerritoriales()
      .then((territoriales) => territoriales.find((t) => String(t.id) === String(docente.territorialId))?.nombre || null)
      .catch(() => null);

    // Organizar datos por bloque
    const tarjeta = {
      docenteId: docente.id,
      convocatoriaHistorica: await hasHistoricalEnrollment(this.dataSource, docenteId, docente.periodoCarga),
      idRund: (docente as any).idRund || null,
      datos_carga_masiva: docente.datosCargaMasiva || null,
      periodoCarga: (docente as any).periodoCarga || null,
      estadoAprobacion: (docente as any).estadoAprobacion || 'PENDIENTE',
      canalOrigen: (docente as any).canalOrigen || 'MASIVO',
      completitud: (docente as any).completitud || {},

      bloques: {
        IDENTIDAD: {
          campos: [
            { campo: 'NOMBRE_COMPLETO', valor: p.nom_largo || null, editable: false },
            { campo: 'DOCUMENTO_IDENTIDAD', valor: p.num_identificacion || null, editable: false },
            { campo: 'TIPO_DOCUMENTO', valor: p.tip_identificacion || null, editable: false },
            { campo: 'FECHA_NACIMIENTO', valor: formatDateOnly(p.fec_nacimiento), editable: false },
            { campo: 'GENERO', valor: p.gen_tercero || null, editable: false },
            { campo: 'SEXO_BIOLOGICO', valor: sexoBiologico, editable: false },
            { campo: 'EDAD', valor: edad, editable: false },
            { campo: 'RANGO_EDAD', valor: rangoEdad, editable: false },
          ],
          estado: bloques.find((b: any) => b.bloque === 'IDENTIDAD')?.estado || 'Pendiente',
          soportes: soportes.filter((s: any) => s.bloque === 'IDENTIDAD'),
        },
        FORMACION: {
          campos: [
            { campo: 'NIVEL_FORMACION', valor: (docente as any).nivelFormacion || null, editable: true },
            { campo: 'TITULO_PREGRADO', valor: (docente as any).pregrado || null, editable: true },
            { campo: 'TITULO_ESPECIALIZACION', valor: (docente as any).especializacion || null, editable: true },
            { campo: 'TITULO_MAESTRIA', valor: (docente as any).maestria || null, editable: true },
            { campo: 'TITULO_DOCTORADO', valor: (docente as any).doctorado || null, editable: true },
            { campo: 'TITULO_POSDOCTORADO', valor: (docente as any).posDoctorado || null, editable: true },
            { campo: 'TITULOS_ADICIONALES', valor: titulosAdicionalesGuardados((docente as any).titulosAdicionales), editable: true },
            { campo: 'PERFIL_ACADEMICO_PRO', valor: (docente as any).perfilAcademicoPro || null, editable: true },
            { campo: 'PERFIL_ACADEMICO', valor: (docente as any).perfilAcademico || null, editable: true },
          ],
          estado: bloques.find((b: any) => b.bloque === 'FORMACION')?.estado || 'Pendiente',
          soportes: soportes.filter((s: any) => s.bloque === 'FORMACION'),
        },
        VINCULACION: {
          campos: [
            { campo: 'TIPO_VINCULACION', valor: getTipoVinculacionLabel((docente as any).tipoVinculacion, (docente as any).vinculacionDisplay), editable: true },
            { campo: 'DEDICACION', valor: getDedicacionLabel((docente as any).dedicacion, (docente as any).dedicacionDisplay), editable: true },
            { campo: 'DEDICACION_HORAS_SEMANA', valor: (docente as any).dedicacionHorasSemana ?? getHorasSemanalesFromDedicacion((docente as any).dedicacion), editable: true },
            { campo: 'HORAS_PTA', valor: (docente as any).horasAsignables ?? null, editable: true },
            { campo: 'CATEGORIA_ESCALAFON', valor: (docente as any).escalafon || null, editable: true },
            { campo: 'TERRITORIAL', valor: territorialNombre, editable: true },
            { campo: 'REGIMEN_NORMATIVO', valor: (docente as any).regimenNormativo || null, editable: true },
            { campo: 'ORIGEN_VINCULACION', valor: (docente as any).origenVinculacion || null, editable: true },
            { campo: 'ACTO_ADMINISTRATIVO', valor: (docente as any).actoAdministrativoVinculacion || null, editable: true },
            { campo: 'INICIO_VINCULACION', valor: (docente as any).fechaInicioVinculacion || null, editable: true },
            { campo: 'FIN_VINCULACION', valor: (docente as any).fechaFinVinculacion || null, editable: true },
            { campo: 'PUNTAJE_SALARIAL', valor: (docente as any).puntajeSalarial ?? null, editable: true },
            { campo: 'SITUACION_ADMINISTRATIVA', valor: (docente as any).situacionAdministrativa || null, editable: true },
            { campo: 'SITUACION_CATEGORIA', valor: (docente as any).situacionCategoria || categorizarSituacion((docente as any).situacionAdministrativa), editable: true },
            { campo: 'ESTADO_DOCENTE', valor: (docente as any).estado || null, editable: true },
          ],
          estado: bloques.find((b: any) => b.bloque === 'VINCULACION')?.estado || 'Pendiente',
          soportes: soportes.filter((s: any) => s.bloque === 'VINCULACION'),
        },
        CONTACTO: {
          campos: [
            { campo: 'CORREO_INSTITUCIONAL', valor: (docente as any).correoInstitucional || null, editable: false },
            { campo: 'CORREO_ALTERNATIVO', valor: (docente as any).correoAlternativo || null, editable: true },
            { campo: 'TELEFONO', valor: p.tel_celular || null, editable: true },
          ],
          estado: bloques.find((b: any) => b.bloque === 'CONTACTO')?.estado || 'Pendiente',
          soportes: soportes.filter((s: any) => s.bloque === 'CONTACTO'),
        },
        ACADEMICO: {
          campos: [
            { campo: 'NUCLEO_TEMATICO', valor: (docente as any).nucleoTematico || null, editable: true },
            { campo: 'INVESTIGACION_ACTIVA', valor: (docente as any).investigacion || null, editable: true },
            { campo: 'ULTIMA_EVALUACION', valor: (docente as any).ultimaEvaluacion || null, editable: true },
          ],
          estado: bloques.find((b: any) => b.bloque === 'ACADEMICO')?.estado || 'Pendiente',
          soportes: soportes.filter((s: any) => s.bloque === 'ACADEMICO'),
        },
        TRANSVERSAL: {
          campos: [
            { campo: 'ID_RUND', valor: (docente as any).idRund || null, editable: false },
            { campo: 'OBSERVACIONES', valor: (docente as any).observaciones || null, editable: true },
          ],
          estado: bloques.find((b: any) => b.bloque === 'TRANSVERSAL')?.estado || 'Pendiente',
          soportes: soportes.filter((s: any) => s.bloque === 'TRANSVERSAL'),
        },
      },

      validacionDocumental: validacion,

      // SemÃ¡foro de completitud
      semaforo: (() => {
        const total = bloques.length || 4;
        const aprobados = bloques.filter((b: any) => b.estado === 'Aprobado').length;
        return {
          total,
          aprobados,
          porcentaje: total > 0 ? Math.round((aprobados / total) * 100) : 0,
          estado: aprobados === total && total > 0 ? 'COMPLETO' : aprobados > 0 ? 'PARCIAL' : 'PENDIENTE',
        };
      })(),
    };

    return tarjeta;
  }

  /**
   * §6.3 / BR-059 — Lookup tarjeta RUND by persona ID (for Carpeta Digital).
   * Returns null if the persona is not a docente.
   */
  async getTarjetaRUNDByPersona(personaId: string, periodoCarga?: string): Promise<any | null> {
    try {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(personaId);
      
      let finalPersonaId = personaId;
      if (!isUuid) {
        const result = await this.dataSource.query(
          `SELECT id_person FROM auth.personas WHERE num_identificacion = $1 LIMIT 1`,
          [personaId]
        );
        if (!result || result.length === 0) return null;
        finalPersonaId = result[0].id_person;
      }

      const docenteWhere = periodoCarga
        ? { personaId: finalPersonaId, periodoCarga }
        : { personaId: finalPersonaId };
      const activeWhere = { ...docenteWhere, eliminadoRund: false };
      let docente = await this.docenteRepo.findOne({ where: activeWhere, order: { updatedAt: 'DESC' } });
      
      // Auto-provisionar docente si no existe (Necesario para sincronizaciA3n con Carpeta Digital)
      if (!docente) {
        // Consultar la carpeta digital no debe recrear un registro retirado del banco.
        if (await this.docenteRepo.existsBy({ ...docenteWhere, eliminadoRund: true })) return null;
        const authData = await this.dataSource.query(
          `SELECT id_person, num_identificacion, nom_largo, dir_email FROM auth.personas WHERE id_person = $1 LIMIT 1`,
          [finalPersonaId]
        );
        if (authData && authData.length > 0) {
          const auth = authData[0];
          await this.upsertDocente({
            personaId: auth.id_person,
            documentNumber: auth.num_identificacion || 'N/A',
            documento_identidad: auth.num_identificacion || 'N/A',
            nombre_completo: auth.nom_largo || 'Sin Nombre',
            correo_institucional: auth.dir_email || null,
            territorial: 'Sede Central',
            vinculacion: 'Ocasional',
            estado: 'Inactivo',
            periodoCarga: periodoCarga || null,
          }, {
            rejectExisting: false,
            audit: {
              actorId: 'SISTEMA',
              canalOrigen: 'API',
              soporteId: 'AUTH_PROFILE',
              observacion: 'Aprovisionamiento del perfil RUND desde la identidad institucional',
              metadata: { fuente: 'auth.personas' },
            },
          });
          docente = await this.docenteRepo.findOne({ where: activeWhere, order: { updatedAt: 'DESC' } });
        }
      }

      if (!docente) return null;
      return this.getTarjetaRUND(docente.id);
    } catch (e) {
      console.error('Error finding docente by personaId:', e);
      return null;
    }
  }

  async saveValidacionDocumentalBatch(_userId: string, _data: any[]) {
    throw new BadRequestException('Esta versión de la revisión documental ya no está disponible. Actualice la pantalla y revise cada soporte con su versión vigente.');
  }

  async syncCheckDocente(docenteId: string) {
    docenteId = await this.resolveDocenteId(docenteId);
    const docente = await this.docenteRepo.findOne({
      where: { id: docenteId }
    });

    if (!docente) {
      throw new NotFoundException(`Docente con ID ${docenteId} no encontrado`);
    }

    const persona = await this.personaRepo.findOne({
      where: { id: docente.personaId }
    });

    const nameParts = [
      persona?.primer_nombre,
      persona?.segundo_nombre,
      persona?.primer_apellido,
      persona?.segundo_apellido
    ].filter(Boolean);

    const docenteNombre = nameParts.length > 0
      ? nameParts.join(' ').replace(/[^a-zA-Z0-9 -]/g, '').trim().toUpperCase()
      : docente.id;

    const path = require('path');
    const fs = require('fs');
    const uploadPath = path.join(process.cwd(), 'uploads', 'carpeta-digital', docenteNombre, 'RUND');

    let diskFiles: string[] = [];
    if (fs.existsSync(uploadPath)) {
      diskFiles = fs.readdirSync(uploadPath).filter((file: string) => {
        try {
          return fs.statSync(path.join(uploadPath, file)).isFile();
        } catch {
          return false;
        }
      });
    }

    const dbSoportes = await this.dataSource.query(
      `SELECT * FROM academic_work_plan."RundSoporteCampo" WHERE docente_id = $1`,
      [docenteId]
    );

    const details = dbSoportes.map((soporte: any) => {
      let fileExists = false;
      if (soporte.documento_carpeta_id) {
        const relativePath = soporte.documento_carpeta_id.replace(/^\/pta\/api\/v1\/uploads\//, 'uploads/');
        const absolutePath = path.join(process.cwd(), relativePath);
        fileExists = fs.existsSync(absolutePath);
      }
      return {
        id: soporte.id,
        bloque: soporte.bloque,
        tipoSoporte: soporte.tipo_soporte,
        documentoCarpetaId: soporte.documento_carpeta_id,
        nombreArchivo: soporte.nombre_archivo,
        estado: soporte.estado,
        existsOnDisk: fileExists
      };
    });

    return {
      docenteId,
      docenteNombre,
      dbCount: dbSoportes.length,
      diskCount: diskFiles.length,
      details
    };
  }


  async repararSoportesMasivo() {
    const path = require('path');
    const fs = require('fs');
    const { randomUUID } = require('crypto');

    const docentes = await this.docenteRepo.find();
    let totalProcessed = 0;
    let totalSynced = 0;
    let totalCreated = 0;
    const logs: string[] = [];
    console.log(`Checking ${docentes.length} docentes for uploaded folders...`);

    for (const docente of docentes) {
      let docenteNombre = docente.id;
      try {
        const persona = await this.dataSource.query(
          `SELECT nom_largo FROM auth.personas WHERE id_person = $1 LIMIT 1`,
          [docente.personaId]
        );
        if (persona && persona.length > 0) {
          const p = persona[0];
          if (p.nom_largo) {
            docenteNombre = p.nom_largo.replace(/[^a-zA-Z0-9 -]/g, '').trim().toUpperCase();
          }
        }
      } catch (e) {
        console.error('Error resolving persona', e);
      }

      const uploadPath = path.join(process.cwd(), 'uploads', 'carpeta-digital', docenteNombre, 'RUND');
      console.log(`Checking path for ${docenteNombre}: ${uploadPath}`);
      if (!fs.existsSync(uploadPath)) {
        continue;
      }

      const diskFiles = fs.readdirSync(uploadPath).filter((file: string) => {
        try {
          return fs.statSync(path.join(uploadPath, file)).isFile();
        } catch {
          return false;
        }
      });

      if (diskFiles.length === 0) {
        continue;
      }

      totalProcessed++;

      const dbSoportes = await this.dataSource.query(
        `SELECT * FROM academic_work_plan."RundSoporteCampo" WHERE docente_id = $1`,
        [docente.id]
      );

      const unlinkedFiles = diskFiles.filter((file: string) => {
        const expectedDocId = `/pta/api/v1/uploads/carpeta-digital/${docenteNombre}/RUND/${file}`;
        return !dbSoportes.some((s: any) => s.documento_carpeta_id === expectedDocId);
      });

      if (unlinkedFiles.length === 0) {
        continue;
      }

      const unlinkedDbRecords = dbSoportes.filter((s: any) => !s.documento_carpeta_id);

      let linkedForDocente = 0;
      let createdForDocente = 0;

      const filesToLink = [...unlinkedFiles];
      while (filesToLink.length > 0 && unlinkedDbRecords.length > 0) {
        const file = filesToLink.shift();
        const record = unlinkedDbRecords.shift();
        const expectedDocId = `/pta/api/v1/uploads/carpeta-digital/${docenteNombre}/RUND/${file}`;

        await this.dataSource.query(
          `UPDATE academic_work_plan."RundSoporteCampo" 
           SET documento_carpeta_id = $1, nombre_archivo = COALESCE(nombre_archivo, $2), "updatedAt" = NOW()
           WHERE id = $3`,
          [expectedDocId, file, record.id]
        );
        linkedForDocente++;
        totalSynced++;
      }

      while (filesToLink.length > 0) {
        const file = filesToLink.shift();
        const expectedDocId = `/pta/api/v1/uploads/carpeta-digital/${docenteNombre}/RUND/${file}`;
        const newId = randomUUID();

        let bloque = 'FORMACION';
        let tipoSoporte = 'diploma_pregrado';
        const lowerName = file.toLowerCase();
        if (lowerName.includes('cedula') || lowerName.includes('ident') || lowerName.includes('documento')) {
          bloque = 'IDENTIDAD';
          tipoSoporte = 'documento_identidad';
        } else if (lowerName.includes('contrato') || lowerName.includes('resoluc') || lowerName.includes('acto')) {
          bloque = 'VINCULACION';
          tipoSoporte = 'acto_administrativo_vinculacion';
        }

        await this.dataSource.query(
          `INSERT INTO academic_work_plan."RundSoporteCampo" 
           (id, docente_id, bloque, tipo_soporte, documento_carpeta_id, nombre_archivo, estado, cargado_por, "createdAt")
           VALUES ($1, $2, $3, $4, $5, $6, 'Pendiente', 'SYSTEM_SYNC', NOW())`,
          [newId, docente.id, bloque, tipoSoporte, expectedDocId, file]
        );
        createdForDocente++;
        totalCreated++;
      }

      logs.push(`Docente ${docenteNombre}: Enlazados ${linkedForDocente} registros, Creados ${createdForDocente} nuevos registros`);
    }

    return {
      success: true,
      totalDocentesConCarpeta: totalProcessed,
      totalRegistrosEnlazados: totalSynced,
      totalRegistrosCreados: totalCreated,
      details: logs
    };
  }
}

