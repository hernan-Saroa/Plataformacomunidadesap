import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * La aprobación por escalones (migración 101).
 *
 * Una actividad que exige aprobación ya no tiene un solo aprobador: tiene una
 * cadena de escalones que deciden en orden. La plantilla se configura una vez;
 * cada envío abre una ronda con la copia de la cadena que regía entonces, para
 * que cambiar la plantilla no mueva el suelo bajo lo que ya está en revisión.
 */

/** Lo que un escalón puede hacer con la actividad. Aprobar es obligatorio. */
export type AccionEscalon = 'APROBAR' | 'DEVOLVER' | 'NEGAR';

/**
 * Cómo decide un escalón con varios responsables.
 *
 * `UNO`: basta con que apruebe cualquiera, que es lo que hacía la aprobación
 * de un solo nivel. `TODOS`: tienen que aprobar todas las personas nombradas;
 * solo se admite con personas, porque «todos los del rol» cambia cada vez que
 * alguien entra o sale del rol.
 */
export type ReglaDecision = 'UNO' | 'TODOS';

/**
 * Papeles del proceso que pueden responder por un escalón. El abogado dejó de
 * ser un papel (109): es un puesto que configura la Dirección.
 */
export type PapelEscalon = 'CONTRATACION' | 'SUPERVISOR';

/**
 * Qué puede corregir un escalón mientras revisa (149). `DATOS` son los campos
 * del formulario, que hoy solo tiene la 3.1; en las demás actividades se
 * corrigen los documentos.
 */
export type EdicionEscalon = 'NO' | 'DOCUMENTOS' | 'DOCUMENTOS_Y_DATOS';

/**
 * Tras corregir lo que otro escalón le devolvió (149): `DIRECTO` vuelve a
 * quien lo devolvió; `EN_ORDEN` pasa otra vez por los escalones de en medio.
 */
export type AlCorregir = 'DIRECTO' | 'EN_ORDEN';

/** Un escalón tal como se configura en la plantilla. */
export interface EscalonConfigurado {
  nombre: string;
  roles: string[];
  /** `id_person` del directorio, como guarda el buscador de Configuración. */
  personas: string[];
  papeles: PapelEscalon[];
  /** Puestos del proceso (109): lo decide quien ocupe alguno en el proceso. */
  puestos: string[];
  reglaDecision: ReglaDecision;
  acciones: AccionEscalon[];
  /** Qué puede corregir mientras revisa (149). Sin dato: nada. */
  edicion?: EdicionEscalon;
  /** Si puede devolver a quien envió (149). Sin dato: sí, como antes. */
  devuelveAlArea?: boolean;
  /** A qué escalones anteriores puede devolver, por orden (149). */
  devuelveAEscalones?: number[];
}

@Entity('cadenas_aprobacion', { schema: 'hiring' })
export class CadenaAprobacion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 160 })
  nombre: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @Column({ type: 'jsonb' })
  escalones: EscalonConfigurado[];

  @Column({ name: 'permite_mismo_aprobador', default: false })
  permiteMismoAprobador: boolean;

  @Column({ name: 'al_corregir', length: 10, default: 'DIRECTO' })
  alCorregir: AlCorregir;

  @Column({ default: true })
  activa: boolean;

  @Column({ name: 'created_by', length: 200, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'updated_by', length: 200, nullable: true })
  updatedBy: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

export type EstadoRonda = 'EN_CURSO' | 'APROBADA' | 'DEVUELTA' | 'NEGADA' | 'RETIRADA' | 'CANCELADA';

/** Una ronda de aprobación: lo que pasó con un envío de la actividad. */
@Entity('aprobaciones', { schema: 'hiring' })
export class RondaAprobacion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'proceso_actividad_id', type: 'uuid' })
  procesoActividadId: string;

  @Column({ type: 'int' })
  ronda: number;

  @Column({ name: 'cadena_id', type: 'uuid', nullable: true })
  cadenaId: string | null;

  @Column({ name: 'cadena_nombre', length: 160, nullable: true })
  cadenaNombre: string | null;

  @Column({ name: 'permite_mismo_aprobador', default: false })
  permiteMismoAprobador: boolean;

  @Column({ length: 12, default: 'EN_CURSO' })
  estado: EstadoRonda;

  @Column({ name: 'escalon_actual', type: 'int', nullable: true })
  escalonActual: number | null;

  @Column({ name: 'version_enviada', type: 'int' })
  versionEnviada: number;

  @Column({ name: 'al_corregir', length: 10, default: 'DIRECTO' })
  alCorregir: AlCorregir;

  /** Los escalones que devolvieron dentro de la cadena y esperan, el último al final (149). */
  @Column({ name: 'vuelve_a', type: 'int', array: true, default: () => "'{}'" })
  vuelveA: number[];

  @Column({ length: 10, default: 'ENVIO' })
  origen: 'ENVIO' | 'LEGADA';

  @Column({ name: 'iniciada_por', length: 200, nullable: true })
  iniciadaPor: string | null;

  @Column({ name: 'iniciada_por_id', length: 120, nullable: true })
  iniciadaPorId: string | null;

  @CreateDateColumn({ name: 'iniciada_at', type: 'timestamptz' })
  iniciadaAt: Date;

  @Column({ name: 'cerrada_at', type: 'timestamptz', nullable: true })
  cerradaAt: Date | null;
}

export type EstadoEscalon = 'BLOQUEADO' | 'PENDIENTE' | 'APROBADO' | 'DEVUELTO' | 'NEGADO' | 'ANULADO';

/** Un escalón dentro de una ronda, con la configuración copiada al enviarla. */
@Entity('aprobacion_escalones', { schema: 'hiring' })
export class EscalonRonda {
  @PrimaryColumn({ name: 'aprobacion_id', type: 'uuid' })
  aprobacionId: string;

  @PrimaryColumn({ type: 'int' })
  orden: number;

  @Column({ length: 120 })
  nombre: string;

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  roles: string[];

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  personas: string[];

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  papeles: PapelEscalon[];

  @Column({ type: 'text', array: true, default: () => "'{}'" })
  puestos: string[];

  @Column({ name: 'regla_decision', length: 6, default: 'UNO' })
  reglaDecision: ReglaDecision;

  @Column({ type: 'text', array: true, default: () => "'{APROBAR,DEVOLVER}'" })
  acciones: AccionEscalon[];

  @Column({ length: 20, default: 'NO' })
  edicion: EdicionEscalon;

  @Column({ name: 'devuelve_al_area', default: true })
  devuelveAlArea: boolean;

  @Column({ name: 'devuelve_a_escalones', type: 'int', array: true, default: () => "'{}'" })
  devuelveAEscalones: number[];

  /**
   * Cuántas veces le ha tocado decidir en la ronda (149). Una devolución
   * interna lo reactiva y suma una; sus decisiones de antes ya no cuentan.
   */
  @Column({ type: 'int', default: 1 })
  vuelta: number;

  @Column({ length: 10, default: 'BLOQUEADO' })
  estado: EstadoEscalon;

  @Column({ name: 'activado_at', type: 'timestamptz', nullable: true })
  activadoAt: Date | null;

  @Column({ name: 'resuelto_at', type: 'timestamptz', nullable: true })
  resueltoAt: Date | null;
}



/** Lo que cambió en una corrección hecha en la revisión (149). */
export interface CambioDeCorreccion {
  accion: 'CARGAR' | 'ANULAR' | 'RETIRAR' | 'REEMPLAZAR' | 'DATOS' | 'NO_APLICA' | 'QUITAR_NO_APLICA';
  documento?: string | null;
  archivo?: string | null;
  at: string;
}

/** Una corrección hecha por un escalón mientras revisaba (149). */
@Entity('correcciones_en_revision', { schema: 'hiring' })
export class CorreccionEnRevision {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'aprobacion_id', type: 'uuid' })
  aprobacionId: string;

  @Column({ name: 'proceso_actividad_id', type: 'uuid' })
  procesoActividadId: string;

  @Column({ type: 'int' })
  escalon: number;

  @Column({ type: 'int', default: 1 })
  vuelta: number;

  @Column({ name: 'escalon_nombre', length: 120 })
  escalonNombre: string;

  @Column({ type: 'text' })
  nota: string;

  @Column({ name: 'abierta_por', length: 200, nullable: true })
  abiertaPor: string | null;

  @Column({ name: 'abierta_por_id', length: 120, nullable: true })
  abiertaPorId: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  cambios: CambioDeCorreccion[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'cerrada_at', type: 'timestamptz', nullable: true })
  cerradaAt: Date | null;
}

export const ENTIDADES_APROBACION = [CadenaAprobacion, RondaAprobacion, EscalonRonda, CorreccionEnRevision];
