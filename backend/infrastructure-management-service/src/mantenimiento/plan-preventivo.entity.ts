import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Sede } from '../sedes/sede.entity.js';

export type PeriodicidadPreventivo =
  | 'SEMANAL'
  | 'QUINCENAL'
  | 'MENSUAL'
  | 'TRIMESTRAL'
  | 'SEMESTRAL'
  | 'ANUAL';

@Entity({ name: 'plan_mantenimiento_preventivo', schema: 'infrastructure-management' })
export class PlanMantenimientoPreventivo {
  @PrimaryGeneratedColumn('uuid', { name: 'id_plan' })
  idPlan: string;

  @Column({ name: 'codigo', type: 'varchar', length: 30, unique: true })
  codigo: string;

  @Column({ name: 'nombre', type: 'varchar', length: 200 })
  nombre: string;

  @Column({ name: 'id_sede', type: 'uuid', nullable: true })
  idSede: string | null;

  @ManyToOne(() => Sede, { nullable: true, eager: false })
  @JoinColumn({ name: 'id_sede' })
  sede?: Sede | null;

  @Column({ name: 'sede_nombre_referencia', type: 'varchar', length: 150, nullable: true })
  sedeNombreReferencia: string | null;

  @Column({ name: 'ubicacion_equipo', type: 'varchar', length: 250 })
  ubicacionEquipo: string;

  @Column({ name: 'codigo_categoria', type: 'varchar', length: 20, default: 'CS_008' })
  codigoCategoria: string;

  @Column({ name: 'actividad', type: 'text' })
  actividad: string;

  @Column({ name: 'periodicidad', type: 'varchar', length: 20, default: 'SEMANAL' })
  periodicidad: PeriodicidadPreventivo;

  @Column({ name: 'responsable_perfil', type: 'varchar', length: 40, nullable: true })
  responsablePerfil: string | null;

  @Column({ name: 'responsable_nombre', type: 'varchar', length: 150, nullable: true })
  responsableNombre: string | null;

  @Column({ name: 'fecha_inicio', type: 'date', nullable: true })
  fechaInicio: string | null;

  @Column({ name: 'proxima_ejecucion', type: 'date', nullable: true })
  proximaEjecucion: string | null;

  @Column({ name: 'ultima_ejecucion', type: 'timestamptz', nullable: true })
  ultimaEjecucion: Date | null;

  @Column({ name: 'ultima_solicitud_id', type: 'uuid', nullable: true })
  ultimaSolicitudId: string | null;

  @Column({ name: 'requiere_confirmacion_umi', type: 'boolean', default: true })
  requiereConfirmacionUmi: boolean;

  @Column({ name: 'observaciones', type: 'text', nullable: true })
  observaciones: string | null;

  @Column({ name: 'is_activo', type: 'boolean', default: true })
  isActivo: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
