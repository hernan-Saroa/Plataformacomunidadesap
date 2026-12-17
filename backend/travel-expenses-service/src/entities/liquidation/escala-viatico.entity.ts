import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

/**
 * Entidad que representa una escala de viáticos por rango salarial y vigencia por fecha.
 * Corresponde a la tabla travel_expenses.escalas_viaticos.
 */
@Entity({ schema: 'travel_expenses', name: 'escalas_viaticos' })
@Index('idx_escalas_rango', ['rangoMinimo', 'rangoMaximo'])
@Index('idx_escalas_ano_vigencia', ['anoVigencia'])
@Index('idx_escalas_activo', ['activo'])
@Index('idx_escalas_vigencia_fechas', ['vigenciaDesde', 'vigenciaHasta'])
export class EscalaViaticoEntity {
  @PrimaryGeneratedColumn('increment')
  id: number;

  @Column({ name: 'decreto_vigente', type: 'varchar', length: 50 })
  decretoVigente: string;

  @Column({ name: 'ano_vigencia', type: 'int' })
  anoVigencia: number;

  @Column({ name: 'vigencia_desde', type: 'date', nullable: true })
  vigenciaDesde: string | null;

  @Column({ name: 'vigencia_hasta', type: 'date', nullable: true })
  vigenciaHasta: string | null;

  @Column({ name: 'rango_minimo', type: 'numeric', precision: 12, scale: 2 })
  rangoMinimo: number;

  @Column({ name: 'rango_maximo', type: 'numeric', precision: 12, scale: 2 })
  rangoMaximo: number;

  @Column({ name: 'tarifa_diaria', type: 'numeric', precision: 12, scale: 2 })
  tarifaDiaria: number;

  @Column({ name: 'activo', type: 'boolean', default: true })
  activo: boolean;

  @Column({ name: 'creado_por', type: 'varchar', length: 150, nullable: true })
  creadoPor: string | null;

  @Column({ name: 'actualizado_por', type: 'varchar', length: 150, nullable: true })
  actualizadoPor: string | null;

  @CreateDateColumn({ name: 'creado_en' })
  creadoEn: Date;

  @UpdateDateColumn({ name: 'actualizado_en', type: 'timestamptz', nullable: true })
  actualizadoEn: Date | null;
}
