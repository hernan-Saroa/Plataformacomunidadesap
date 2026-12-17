import {  Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn , BeforeInsert, BeforeUpdate } from 'typeorm';
import type { DecisionPeriodoPrueba } from '../banco-docentes/rund-periodo-prueba';
import type { DecisionComiteIncorporacion } from '../banco-docentes/rund-ciclo-docente';

@Entity({ schema: 'academic_work_plan', name: 'Docente' })
export class DocenteEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'personaId', type: 'uuid' })
  personaId: string;

  @Column({ name: 'territorialId', type: 'text' })
  territorialId: string;

  @Column({ name: 'territorialReportada', type: 'text', nullable: true })
  territorialReportada: string | null;

  @Column({ name: 'datosCargaMasiva', type: 'jsonb', nullable: true })
  datosCargaMasiva: Record<string, string | number | null> | null;

  @Column({ name: 'cetapId', type: 'text', nullable: true })
  cetapId: string | null;

  @Column({ name: 'tipoVinculacion', type: 'text' })
  tipoVinculacion: string;

  @Column({ name: 'regimenNormativo', type: 'text', nullable: true })
  regimenNormativo: string | null;

  @Column({ type: 'text' })
  dedicacion: string;

  @Column({ type: 'text', default: 'ACTIVO' })
  estado: string;

  @Column({ name: 'eliminadoRund', type: 'boolean', default: false })
  eliminadoRund: boolean;

  @Column({ name: 'horasAsignables', type: 'int', default: 0 })
  horasAsignables: number;

  /** Planta requiere dedicación de Tiempo Completo y 720 u 800 horas PTA. Puede ser nula en registros anteriores. */
  @Column({ name: 'claseDocente', type: 'text', nullable: true })
  claseDocente: 'PLANTA' | 'CATEDRA' | null;

  @Column({ name: 'sedeId', type: 'text', nullable: true })
  sedeId: string | null;

  @Column({ name: 'ordenListado', type: 'int', nullable: true })
  ordenListado: number | null;

  @Column({ name: 'vinculacionDisplay', type: 'text', nullable: true })
  vinculacionDisplay: string | null;

  @Column({ name: 'dedicacionDisplay', type: 'text', nullable: true })
  dedicacionDisplay: string | null;

  @Column({ name: 'dedicacionHorasSemana', type: 'int', nullable: true })
  dedicacionHorasSemana: number | null;

  @Column({ name: 'escalafon', type: 'text', nullable: true })
  escalafon: string | null;

  @Column({ name: 'nucleoTematico', type: 'text', nullable: true })
  nucleoTematico: string | null;

  @Column({ name: 'nivelFormacion', type: 'text', nullable: true })
  nivelFormacion: string | null;

  @Column({ name: 'perfilAcademicoPro', type: 'text', nullable: true })
  perfilAcademicoPro: string | null;

  @Column({ name: 'perfilAcademico', type: 'text', nullable: true })
  perfilAcademico: string | null;

  @Column({ type: 'text', nullable: true })
  pregrado: string | null;

  @Column({ type: 'text', nullable: true })
  especializacion: string | null;

  @Column({ type: 'text', nullable: true })
  maestria: string | null;

  @Column({ type: 'text', nullable: true })
  doctorado: string | null;

  @Column({ name: 'posDoctorado', type: 'text', nullable: true })
  posDoctorado: string | null;

  /** RUND-003: títulos adicionales por nivel ("Información adicional"); los de arriba son la "Información precargada". */
  @Column({ name: 'titulosAdicionales', type: 'jsonb', nullable: true })
  titulosAdicionales: Partial<Record<'pregrado' | 'especializacion' | 'maestria' | 'doctorado' | 'posDoctorado', string[]>> | null;

  /** HU 2424: decisión vigente del Comité Docente sobre el periodo de prueba (el historial está en RundAprobacionLog). */
  @Column({ name: 'decisionPeriodoPrueba', type: 'jsonb', nullable: true })
  decisionPeriodoPrueba: DecisionPeriodoPrueba | null;

  /** HU 2349: decisión vigente del Comité Docente para la incorporación (el historial está en RundAprobacionLog). */
  @Column({ name: 'decisionComiteIncorporacion', type: 'jsonb', nullable: true })
  decisionComiteIncorporacion: DecisionComiteIncorporacion | null;

  @Column({ type: 'text', nullable: true })
  investigacion: string | null;

  @Column({ name: 'correoInstitucional', type: 'text', nullable: true })
  correoInstitucional: string | null;

  @Column({ name: 'correoAlternativo', type: 'text', nullable: true })
  correoAlternativo: string | null;

  @Column({ name: 'sexoBiologico', type: 'text', nullable: true })
  sexoBiologico: string | null;

  @Column({ name: 'origenVinculacion', type: 'text', nullable: true })
  origenVinculacion: string | null;

  @Column({ name: 'actoAdministrativoVinculacion', type: 'text', nullable: true })
  actoAdministrativoVinculacion: string | null;

  @Column({ name: 'situacionAdministrativa', type: 'text', nullable: true })
  situacionAdministrativa: string | null;

  @Column({ name: 'situacionCategoria', type: 'text', nullable: true })
  situacionCategoria: string | null;

  @Column({ name: 'ultimaEvaluacion', type: 'text', nullable: true })
  ultimaEvaluacion: string | null;

  @Column({ name: 'puntajeSalarial', type: 'float', nullable: true })
  puntajeSalarial: number | null;

  @Column({ name: 'fechaInicioVinculacion', type: 'timestamp', nullable: true })
  fechaInicioVinculacion: Date | null;

  @Column({ name: 'fechaFinVinculacion', type: 'timestamp', nullable: true })
  fechaFinVinculacion: Date | null;

  @Column({ name: 'edadReferencia', type: 'int', nullable: true })
  edadReferencia: number | null;

  @Column({ name: 'rangoEdad', type: 'text', nullable: true })
  rangoEdad: string | null;

  @Column({ name: 'periodoCarga', type: 'text', nullable: true })
  periodoCarga: string | null;

  @Column({ type: 'text', nullable: true })
  observaciones: string | null;

  @Column({ name: 'idRund', type: 'text', nullable: true })
  idRund: string | null;

  /**
   * BR-047 — Estado de aprobación global.
   * Solo pasa a 'Activo' cuando todos los bloques obligatorios están aprobados.
   * Valores: PENDIENTE_APROBACION | ACTIVO_RUND | DEVUELTO
   */
  @Column({ name: 'estadoAprobacion', type: 'text', default: 'PENDIENTE_APROBACION' })
  estadoAprobacion: string;

  /**
   * BR-047 — Semáforo de completitud por bloque (JSON).
   * Ej: { "IDENTIDAD": "Aprobado", "FORMACION": "Pendiente", "VINCULACION": "Soporte faltante", "CONTACTO": "Aprobado" }
   */
  @Column({ name: 'completitud', type: 'jsonb', nullable: true, default: '{}' })
  completitud: Record<string, string>;

  /**
   * §6 — Canal de origen: MASIVO | MODAL | AUTOGESTION.
   * Registra qué canal se usó para crear el registro.
   */
  @Column({ name: 'canal_origen', type: 'text', nullable: true, default: 'MASIVO' })
  canalOrigen: string | null;

  @CreateDateColumn({ default: () => 'CURRENT_TIMESTAMP' })
  createdAt: Date;

  @UpdateDateColumn({ default: () => 'CURRENT_TIMESTAMP', onUpdate: 'CURRENT_TIMESTAMP' })
  updatedAt: Date;

  @BeforeInsert()
  setTimestamps() {
    this.createdAt = new Date();
    this.updatedAt = new Date();
  }

  @BeforeUpdate()
  updateTimestamp() {
    this.updatedAt = new Date();
  }
}
