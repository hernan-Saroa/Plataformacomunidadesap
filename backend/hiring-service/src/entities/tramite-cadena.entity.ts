import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Cómo se tramitan las modificaciones, la liquidación y el cierre (157).
 *
 * Qué cadena hace la revisión y cuál el visto bueno —plantillas del catálogo
 * de Configuración › Cadenas de aprobación— y qué puesto elabora la minuta o
 * el acta y la carga en SECOP. Sin cadena, la fase no se hace.
 */
@Entity('configuracion_tramites', { schema: 'hiring' })
export class ConfiguracionTramite {
  /** MOD, LIQ o CIE. */
  @PrimaryColumn({ length: 3 })
  tramite: 'MOD' | 'LIQ' | 'CIE';

  @Column({ name: 'cadena_revision_id', type: 'uuid', nullable: true })
  cadenaRevisionId: string | null;

  @Column({ name: 'cadena_visto_bueno_id', type: 'uuid', nullable: true })
  cadenaVistoBuenoId: string | null;

  /** El puesto que elabora la minuta o el acta y carga en SECOP; en el cierre, quien lo revisa y lo cierra. */
  @Column({ name: 'puesto_elabora_id', type: 'uuid', nullable: true })
  puestoElaboraId: string | null;

  @Column({ default: false })
  confirmado: boolean;

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy: string | null;

  @Column({ name: 'updated_at', type: 'timestamptz', default: () => 'now()' })
  updatedAt: Date;
}

/**
 * Quién ocupa un puesto en un trámite (157). Lo dice el asignador al asignar:
 * son los puestos que nombran las cadenas del trámite más el que elabora.
 */
@Entity('puestos_tramite', { schema: 'hiring' })
export class PuestoDeTramite {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tramite_modificacion_id', type: 'uuid', nullable: true })
  tramiteModificacionId: string | null;

  @Column({ name: 'tramite_liquidacion_id', type: 'uuid', nullable: true })
  tramiteLiquidacionId: string | null;

  @Column({ name: 'puesto_id', type: 'uuid' })
  puestoId: string;

  @Column({ name: 'puesto_nombre', length: 120 })
  puestoNombre: string;

  @Column({ name: 'usuario_id', length: 120 })
  usuarioId: string;

  @Column({ name: 'usuario_nombre', length: 200 })
  usuarioNombre: string;

  @Column({ name: 'asignado_por', type: 'varchar', length: 200, nullable: true })
  asignadoPor: string | null;

  @Column({ name: 'asignado_at', type: 'timestamptz', default: () => 'now()' })
  asignadoAt: Date;
}

export const ENTIDADES_TRAMITE_CADENA = [ConfiguracionTramite, PuestoDeTramite];
