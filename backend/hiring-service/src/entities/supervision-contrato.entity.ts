import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Vigente y relevado, no un borrado.
 *
 * Cambiar de supervisor es relevar al anterior y designar otro: quien vigiló
 * los primeros meses respondió por ellos, así que borrarlo dejaría el
 * expediente contando otra historia. De ahí que un contrato pueda tener varios
 * supervisores y solo uno vigente.
 */
export type EstadoSupervision = 'VIGENTE' | 'RELEVADO';

/** Las clases de apoyo que el ordenador del gasto le puede dar al supervisor (171). */
export const TIPOS_APOYO_SUPERVISION = ['JURIDICO', 'TECNICO', 'FINANCIERO'] as const;
export type TipoApoyoSupervision = (typeof TIPOS_APOYO_SUPERVISION)[number];

/** Una persona que apoya la supervisión en un frente (171). */
export interface ApoyoSupervision {
  tipo: TipoApoyoSupervision;
  nombre: string;
  cargo: string | null;
  email: string | null;
}

/**
 * Supervisor del contrato, designado por acto administrativo (EFDS-1165).
 *
 * Mismo modelo que el comité evaluador y por la misma razón: el acto no es un
 * adjunto más, es lo que convierte un nombre en un supervisor.
 */
@Entity('supervisiones_contrato', { schema: 'hiring' })
export class SupervisionContrato {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'contrato_id' })
  contratoId: string;

  /** El acto que designa. Sin él hay un nombre, no un supervisor. */
  @Column({ name: 'acto_documento_id' })
  actoDocumentoId: string;

  /** La del acto, no la del registro: es cuando la entidad designó. */
  @Column({ name: 'fecha_designacion', type: 'date' })
  fechaDesignacion: string;

  /** `id_person` de auth.personas; sin FK porque ese esquema es de otro equipo. */
  /** La persona del directorio, si la cuenta tiene una. */
  @Column({ name: 'persona_id', type: 'uuid', nullable: true })
  personaId: string | null;

  /** La cuenta designada (121): es la que ocupa el puesto e inicia sesión. */
  @Column({ name: 'usuario_id', type: 'uuid', nullable: true })
  usuarioId: string | null;

  /** El puesto que llenó la designación, si la 9.4 nombra uno. */
  @Column({ name: 'puesto_id', type: 'uuid', nullable: true })
  puestoId: string | null;

  /** Copia del nombre al designar: el acto nombró a esa persona ese día. */
  @Column({ length: 200 })
  nombre: string;

  @Column({ length: 200, nullable: true })
  cargo: string | null;

  @Column({ length: 200, nullable: true })
  email: string | null;

  @Column({ name: 'designado_por', length: 200, nullable: true })
  designadoPor: string | null;

  @Column({ length: 20, default: 'VIGENTE' })
  estado: EstadoSupervision;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  /**
   * Cuándo se le avisó de su designación.
   *
   * Nulo mientras el aviso siga pendiente. Lo marca el correo que sale al
   * designar (124) o, si no salió, quien deja constancia de que le avisó por
   * fuera: marcarlo sin aviso dejaría al expediente afirmando lo que no pasó.
   */
  @Column({ name: 'alerta_enviada_at', type: 'timestamptz', nullable: true })
  alertaEnviadaAt: Date | null;

  /**
   * La evidencia de que se le notificó por fuera, cuando el correo del módulo
   * no salió (138). Desde la sesión de QA del 04/11 la notificación es
   * obligatoria: o sale el correo o queda este soporte.
   */
  @Column({ name: 'evidencia_aviso_documento_id', type: 'uuid', nullable: true })
  evidenciaAvisoDocumentoId: string | null;

  /** Los documentos del expediente que acompañan el acto en el correo (124). */
  @Column({ name: 'anexos_correo', type: 'uuid', array: true, default: () => "'{}'" })
  anexosCorreo: string[];

  /** Lo que quien designa le escribió en el correo (124). */
  @Column({ name: 'mensaje_correo', type: 'text', nullable: true })
  mensajeCorreo: string | null;

  /**
   * Apoyos jurídico, técnico y financiero a la supervisión (171). Opcionales;
   * al reasignar pasan al nuevo supervisor.
   */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  apoyos: ApoyoSupervision[];

  @Column({ name: 'relevado_at', type: 'timestamptz', nullable: true })
  relevadoAt: Date | null;

  @Column({ name: 'relevado_por', length: 200, nullable: true })
  relevadoPor: string | null;

  @Column({ name: 'motivo_relevo', type: 'text', nullable: true })
  motivoRelevo: string | null;
}
