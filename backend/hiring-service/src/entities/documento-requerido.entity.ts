import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Qué documentos exige una actividad, y a qué modalidades les exige cada uno.
 *
 * En tabla y no en el código porque la lista cambia con la normativa: hoy la
 * contratación directa produce un acto de justificación donde las competitivas
 * producen aviso y pliego, y esa correspondencia es justo lo que el Módulo de
 * Configuración de Etapas tendrá que dejar administrar (EFDS-1187).
 */
export type AlcanceContratoPasado = 'AMBOS' | 'PLATAFORMA' | 'PASADO';

@Entity('documentos_requeridos', { schema: 'hiring' })
@Unique('uq_documento_requerido', ['numeral', 'codigo'])
export class DocumentoRequerido {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Actividad de la matriz que lo exige, p. ej. '5.1'. */
  @Column({ length: 20 })
  numeral: string;

  /** Identificador de negocio: AVISO_CONVOCATORIA, PROYECTO_PLIEGO… */
  @Column({ length: 60 })
  codigo: string;

  @Column({ length: 200 })
  nombre: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string;

  /** Códigos de modalidad a los que aplica; vacío = todas. */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  modalidades: string[];

  /**
   * Tipologías contractuales a las que aplica; vacío = todas.
   *
   * Son los valores de `tipologia_contractual` de la 3.1, en texto, porque es
   * como el proceso la guarda (migración 085).
   */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  tipologias: string[];

  /**
   * Código del formato de la biblioteca que se descarga para diligenciarlo.
   *
   * Por código y no por id: la biblioteca versiona por (codigo, version), y el
   * requisito tiene que ofrecer la versión vigente sin reconfigurarse cada vez
   * que el SIG publica una nueva.
   */
  /** Solo en la 9.5: tipos de modificación a los que se pide (150). Vacío = todos. */
  @Column({ name: 'tipos_modificacion', type: 'jsonb', default: () => "'[]'::jsonb" })
  tiposModificacion: string[];

  /**
   * Solo en la 10.2 (151): a cuál trámite se pide —LIQUIDACION o CIERRE, que es
   * el de los PSPAG—; NULL, a los dos.
   */
  @Column({ name: 'tramite_liquidacion', type: 'varchar', length: 12, nullable: true })
  tramiteLiquidacion: 'LIQUIDACION' | 'CIERRE' | null;

  /**
   * Solo en la 9.5 y la 10.2 (156): a qué contratos se pide. PLATAFORMA, a los
   * que tienen proceso en la plataforma; PASADO, a los anteriores a ella.
   */
  @Column({ name: 'contrato_pasado', type: 'varchar', length: 12, default: 'AMBOS' })
  contratoPasado: AlcanceContratoPasado;

  @Column({ name: 'plantilla_codigo', type: 'varchar', length: 40, nullable: true })
  plantillaCodigo: string | null;

  @Column({ default: true })
  obligatorio: boolean;

  /**
   * Solo de consulta: la actividad ofrece el archivo para leerlo y no pide
   * nada de vuelta (migración 095). Nunca es obligatorio.
   */
  @Column({ default: false })
  informativo: boolean;

  @Column({ default: 0 })
  orden: number;

  /** Carpeta en la que va en el .ZIP del expediente (168); null, «Sin categoría». */
  @Column({ name: 'categoria_id', type: 'uuid', nullable: true })
  categoriaId: string | null;

  /**
   * Si vale un tiempo desde que se expide (169): al cargarlo se pide la fecha
   * de expedición y no se acepta vencido.
   */
  @Column({ name: 'controla_vigencia', default: false })
  controlaVigencia: boolean;

  /** Cuántos días vale desde la expedición, si controla vigencia. */
  @Column({ name: 'vigencia_dias', type: 'int', nullable: true })
  vigenciaDias: number | null;

  /** Cómo se cuentan esos días. */
  @Column({ name: 'vigencia_tipo_dias', type: 'varchar', length: 10, nullable: true })
  vigenciaTipoDias: 'HABILES' | 'CALENDARIO' | null;

  @Column({ default: true })
  activo: boolean;

  /**
   * Si el requisito es cita del formato oficial o lectura del equipo.
   *
   * Misma marca que `actividades_con_soporte` lleva desde la 051: la lista de
   * chequeo de la etapa 3 se armó con el texto del procedimiento, no con el
   * formato del SIG, y quien vaya a validarla con la Dirección necesita saber
   * qué filas revisar.
   */
  @Column({ default: false })
  confirmado: boolean;

  /** De dónde sale el requisito, para poder contrastarlo. */
  @Column({ name: 'nota_fuente', type: 'text', nullable: true })
  notaFuente: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
