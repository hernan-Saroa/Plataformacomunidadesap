import { createHash } from 'crypto';
import { PlanMejoramiento, PlanMejoramientoEstado } from './entities/plan-mejoramiento.entity';

/** Evidencia de la firma del responsable del área auditada (EFDS-1638). */
export interface FirmaAuditado {
  nombre: string;
  cargo?: string | null;
  correo: string;
  fechaFirma: string;
  metodo: 'OTP_EMAIL';
  codigoVerificacion: string;
  /** SHA-256 del contenido que se firmó */
  huella: string;
}

const ESTADOS_APROBADOS: string[] = [
  PlanMejoramientoEstado.APROBADO,
  PlanMejoramientoEstado.EN_EJECUCION,
  PlanMejoramientoEstado.COMPLETADO,
  PlanMejoramientoEstado.VENCIDO,
];

/** El plan se firma una sola vez y solo después de que la OCI lo aprueba. */
export function esperaFirmaAuditado(plan: Pick<PlanMejoramiento, 'estado' | 'firmaAuditado'>): boolean {
  return !plan.firmaAuditado && ESTADOS_APROBADOS.includes(String(plan.estado));
}

/** Estados en los que el plan vuelve a formularse y la firma anterior deja de valer. */
export function anulaFirmaAuditado(estado: string): boolean {
  return !ESTADOS_APROBADOS.includes(String(estado));
}

const soloFecha = (valor?: Date | string | null): string => {
  if (!valor) return '';
  return valor instanceof Date ? valor.toISOString().slice(0, 10) : String(valor).slice(0, 10);
};

/**
 * Huella de lo que el auditado se compromete a cumplir. No incluye el avance
 * ni las evidencias, que cambian durante la ejecución.
 */
export function huellaPlan(plan: PlanMejoramiento): string {
  const contenido = {
    id: plan.id,
    codigo: plan.codigo,
    titulo: plan.titulo,
    objetivos: plan.objetivos ?? [],
    areaResponsable: plan.areaResponsable,
    fechaLimite: soloFecha(plan.fechaLimite),
    acciones: [...(plan.acciones ?? [])]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((a) => ({
        id: a.id,
        hallazgoId: a.hallazgoId ?? null,
        descripcion: a.descripcion,
        tipo: a.tipo,
        responsable: a.responsable,
        fechaInicio: soloFecha(a.fechaInicio),
        fechaFin: soloFecha(a.fechaFin),
        indicador: a.indicador ?? null,
        metaIndicador: a.metaIndicador ?? null,
        recursos: a.recursos ?? null,
      })),
  };
  return createHash('sha256').update(JSON.stringify(contenido)).digest('hex');
}

/** Ata el código OTP a este plan y a este contenido: no sirve para otro documento. */
export function contextoFirmaPlan(plan: PlanMejoramiento): string {
  return `plan-mejoramiento:${plan.id}:${huellaPlan(plan)}`;
}
