import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import { EspacioFisico } from '../espacios/espacio.entity.js';
import { Sede } from '../sedes/sede.entity.js';
import { SolicitudEvidencia } from './solicitud-evidencia.entity.js';
import { SolicitudValoracion } from './solicitud-valoracion.entity.js';
import { SolicitudEjecucionTerritorial } from './solicitud-ejecucion-territorial.entity.js';

@Entity({ name: 'solicitud_mantenimiento', schema: 'infrastructure-management' })
export class SolicitudMantenimiento {
  @PrimaryGeneratedColumn('uuid', { name: 'id_solicitud' })
  idSolicitud: string;

  @Column({ type: 'varchar', length: 50, unique: true })
  consecutivo: string;

  @Column({ type: 'uuid', nullable: true, name: 'id_espacio' })
  idEspacio: string;

  @Column({ type: 'uuid', nullable: true, name: 'id_sede' })
  idSede?: string | null;

  @Column({ type: 'bigint', nullable: true, name: 'id_direccion_territorial' })
  idDireccionTerritorial?: number | string | null;

  @Column({ type: 'bigint', nullable: true, name: 'id_cetap' })
  idCetap?: number | string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'ubicacion_adicional_texto' })
  ubicacionAdicionalTexto?: string | null;

  @Column({ type: 'varchar', length: 50, name: 'tipo_mantenimiento' })
  tipoMantenimiento: string;

  @Column({ type: 'varchar', length: 30, default: 'MEDIA' })
  prioridad: string;

  @Column({ type: 'text' })
  descripcion: string;

  @Column({ type: 'varchar', length: 150, name: 'solicitante_email' })
  solicitanteEmail: string;

  @Column({ type: 'varchar', length: 150, name: 'solicitante_nombre' })
  solicitanteNombre: string;

  @Column({ type: 'varchar', length: 150, nullable: true, name: 'responsable_asignado' })
  responsableAsignado: string;

  // ==========================================================================
  // EFDS-174X - OPCION A: Source of Truth tecnicos = auth.role (P3 / P4).
  // id_tecnico_asignado = FK logico a auth.user.id_user del tecnico asignado.
  // responsable_asignado se mantiene SOLO como display legacy temporal mientras
  // el MFE migra el combo selector a enviar idTecnicoAsignado UUID.
  // El servicio ESCRIBE AMBAS columnas durante el periodo de transicion.
  // ==========================================================================
  @Column({ type: 'uuid', nullable: true, name: 'id_tecnico_asignado' })
  idTecnicoAsignado?: string;

  @Column({ type: 'date', nullable: true, name: 'fecha_programada' })
  fechaProgramada: string;

  @Column({ type: 'date', nullable: true, name: 'fecha_ejecucion' })
  fechaEjecucion: string;

  @Column({ type: 'varchar', length: 30, default: 'RECIBIDA' })
  estado: string;

  @Column({ type: 'text', nullable: true })
  observaciones: string;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0, name: 'costo_estimado' })
  costoEstimado: number;

  @Column({ type: 'uuid', nullable: true, name: 'id_area_solicitante' })
  idAreaSolicitante: string;

  @Column({ type: 'varchar', length: 150, nullable: true, name: 'nombre_area_solicitante' })
  nombreAreaSolicitante: string;

  @Column({ type: 'varchar', length: 20, nullable: true })
  piso: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  salon: string;

  @Column({ type: 'text', nullable: true, name: 'ubicacion_detalle' })
  ubicacionDetalle: string;

  @Column({ type: 'varchar', length: 20, default: 'FISICA', name: 'tipo_atencion' })
  tipoAtencion: string;

  @Column({ type: 'varchar', length: 30, default: 'UMI', name: 'area_responsable_actual' })
  areaResponsableActual: 'UMI' | 'TI' | 'PENDIENTE_CLASIFICACION';

  @Column({ type: 'simple-json', default: () => "'[]'", name: 'remisiones' })
  remisiones: Array<Record<string, any>>;

  @Column({ type: 'int', nullable: true, name: 'id_categoria' })
  idCategoria: number;

  @Column({ type: 'int', nullable: true, name: 'id_subcategoria' })
  idSubcategoria: number;

  @Column({ type: 'timestamptz', nullable: true, name: 'fecha_radicacion' })
  fechaRadicacion: Date;

  @Column({ type: 'timestamptz', nullable: true, name: 'fecha_limite_atencion' })
  fechaLimiteAtencion?: Date;

  @Column({ type: 'simple-json', default: () => "'[]'", name: 'asignaciones' })
  asignaciones?: Array<Record<string, any>>;

  @Column({ type: 'text', nullable: true, name: 'motivo_rechazo' })
  motivoRechazo?: string;

  @Column({ type: 'uuid', nullable: true, name: 'usuario_solicitante_id' })
  usuarioSolicitanteId: string;

  @Column({ type: 'varchar', length: 150, nullable: true, name: 'usuario_solicitante_email' })
  usuarioSolicitanteEmail?: string;

  @Column({ type: 'text', nullable: true, name: 'evidencia_inicial_url' })
  evidenciaInicialUrl?: string;

  // ===== EFDS-1735..1739 Fase 3: Reglas de Negocio =====
  @Column({
    type: 'varchar',
    length: 20,
    name: 'clasificacion_mantenimiento',
    default: 'MENOR',
  })
  clasificacionMantenimiento: 'MENOR' | 'MAYOR';

  @Column({ type: 'boolean', name: 'requiere_contratacion', default: false })
  requiereContratacion: boolean;

  @Column({ type: 'boolean', name: 'es_bien_asignado_funcionario', default: false })
  esBienAsignadoFuncionario: boolean;

  @Column({ type: 'varchar', length: 200, nullable: true, name: 'nombre_funcionario_bien_asignado' })
  nombreFuncionarioBienAsignado?: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, name: 'placa_inventario_bien' })
  placaInventarioBien?: string | null;

  @Column({ type: 'text', nullable: true, name: 'soporte_bien_asignado_url' })
  soporteBienAsignadoUrl?: string | null;

  @Column({ type: 'boolean', name: 'requiere_vobo', default: false })
  requiereVoBo: boolean;

  @Column({ type: 'boolean', nullable: true, name: 'vobo_aprobado' })
  voboAprobado?: boolean | null;

  @Column({ type: 'text', nullable: true, name: 'vobo_observaciones' })
  voboObservaciones?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'vobo_usuario_id' })
  voboUsuarioId?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'vobo_fecha' })
  voboFecha?: Date | null;

  // ----- EFDS-1735 RF-INF-006 Valoración en Campo -----
  @Column({
    type: 'varchar',
    length: 20,
    name: 'estado_valoracion',
    default: 'NO_APLICA',
  })
  estadoValoracion: 'NO_APLICA' | 'EN_CURSO' | 'FINALIZADA';

  @Column({ type: 'timestamptz', name: 'fecha_inicio_valoracion', nullable: true })
  fechaInicioValoracion?: Date;

  @Column({ type: 'timestamptz', name: 'fecha_fin_valoracion', nullable: true })
  fechaFinValoracion?: Date;

  @Column({ type: 'varchar', length: 10, name: 'riesgo_valoracion', nullable: true })
  riesgoValoracion?: 'BAJO' | 'MEDIO' | 'ALTO';

  @Column({
    type: 'boolean',
    name: 'requiere_apagado_electrico',
    default: false,
  })
  requiereApagadoElectrico: boolean;

  @Column({
    type: 'numeric',
    precision: 15,
    scale: 2,
    name: 'total_estimado_insumos_cop',
    default: 0,
  })
  totalEstimadoInsumosCop: number;

  @Column({ type: 'boolean', name: 'espera_insumos_flag', default: false })
  esperaInsumosFlag: boolean;

  @Column({
    type: 'timestamptz',
    name: 'fecha_limite_original_antes_extension',
    nullable: true,
  })
  fechaLimiteOriginalAntesExtension?: Date;

  @Column({
    type: 'smallint',
    name: 'dias_extendidos_por_insumos',
    default: 0,
  })
  diasExtendidosPorInsumos: number;

  // ----- EFDS-1736 RF-INF-007 Cierre Técnico Ejecución y Evidencia -----
  @Column({ type: 'timestamptz', name: 'fecha_cierre_tecnico', nullable: true })
  fechaCierreTecnico?: Date;

  @Column({ type: 'uuid', name: 'usuario_cierre_tecnico_id', nullable: true })
  usuarioCierreTecnicoId?: string;

  @Column({
    type: 'varchar',
    length: 200,
    name: 'responsable_cierre_display',
    nullable: true,
  })
  responsableCierreDisplay?: string;

  @Column({
    type: 'simple-json',
    default: () => "'[]'",
    name: 'evidencias_cierre',
  })
  evidenciasCierre?: Array<Record<string, any>>;

  @Column({
    type: 'numeric',
    precision: 15,
    scale: 2,
    name: 'costo_final_efectivo_cop',
    default: 0,
  })
  costoFinalEfectivoCop: number;

  @Column({ type: 'text', name: 'trabajo_realizado', nullable: true })
  trabajoRealizado?: string;

  @Column({ type: 'text', name: 'observaciones_cierre', nullable: true })
  observacionesCierre?: string;

  @Column({
    type: 'boolean',
    name: 'requiere_seguimiento',
    default: false,
  })
  requiereSeguimiento: boolean;

  // ----- EFDS-1737 RF-INF-008 Conformidad del Área Solicitante -----
  @Column({
    type: 'timestamptz',
    name: 'fecha_conformidad',
    nullable: true,
  })
  fechaConformidad?: Date;

  @Column({
    type: 'uuid',
    name: 'usuario_conformidad_id',
    nullable: true,
  })
  usuarioConformidadId?: string;

  @Column({
    type: 'varchar',
    length: 200,
    name: 'responsable_conformidad_display',
    nullable: true,
  })
  responsableConformidadDisplay?: string;

  @Column({
    type: 'varchar',
    length: 40,
    name: 'resultado_conformidad',
    nullable: true,
  })
  resultadoConformidad?:
    | 'CONFIRMADA'
    | 'SIN_RESPUESTA'
    | 'RECHAZADA_Y_REABIERTA';

  @Column({
    type: 'text',
    name: 'observaciones_conformidad',
    nullable: true,
  })
  observacionesConformidad?: string;

  @Column({
    type: 'timestamptz',
    name: 'fecha_limite_conformidad',
    nullable: true,
  })
  fechaLimiteConformidad?: Date;

  @Column({
    type: 'smallint',
    name: 'conteo_reaperturas_conformidad',
    default: 0,
  })
  conteoReaperturasConformidad: number;

  // ===== EFDS-1738 RF-INF-009 Calificación del Servicio Recibido (1-5) =====
  @Column({
    type: 'smallint',
    name: 'calificacion_servicio',
    nullable: true,
    comment:
      'Valoración 1..5 del área solicitante al CONFIRMAR conformidad cierre técnico. NULL = histórica o confirmada sin rating (OQ-1 opcional).',
  })
  calificacionServicio?: 1 | 2 | 3 | 4 | 5;

  @Column({
    type: 'timestamptz',
    name: 'fecha_calificacion',
    nullable: true,
  })
  fechaCalificacion?: Date;

  @Column({
    type: 'uuid',
    name: 'usuario_calificacion_id',
    nullable: true,
  })
  usuarioCalificacionId?: string;

  @Column({
    type: 'varchar',
    length: 200,
    name: 'responsable_calificacion_display',
    nullable: true,
  })
  responsableCalificacionDisplay?: string;

  // ===== RF-INF-014 Alarmas y Notificaciones Multicanal (Umbral 70% y Emergencias Críticas) =====
  @Column({
    type: 'boolean',
    name: 'alerta_70_emitida',
    default: false,
  })
  alerta70Emitida: boolean;

  @Column({
    type: 'timestamptz',
    name: 'fecha_alerta_70',
    nullable: true,
  })
  fechaAlerta70?: Date | null;

  @Column({
    type: 'boolean',
    name: 'es_emergencia_critica',
    default: false,
  })
  esEmergenciaCritica: boolean;

  @Column({
    type: 'boolean',
    name: 'emergencia_confirmada',
    default: false,
  })
  emergenciaConfirmada: boolean;

  @Column({
    type: 'varchar',
    length: 150,
    name: 'emergencia_confirmada_por',
    nullable: true,
  })
  emergenciaConfirmadaPor?: string | null;

  @Column({
    type: 'timestamptz',
    name: 'fecha_confirmacion_emergencia',
    nullable: true,
  })
  fechaConfirmacionEmergencia?: Date | null;

  @Column({
    type: 'text',
    name: 'notas_confirmacion_emergencia',
    nullable: true,
  })
  notasConfirmacionEmergencia?: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    name: 'origen_radicacion',
    default: 'INTERNO',
  })
  origenRadicacion?: 'INTERNO' | 'PORTAL_PUBLICO';

  @Column({
    type: 'varchar',
    length: 45,
    name: 'ip_origen_radicacion',
    nullable: true,
  })
  ipOrigenRadicacion?: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => EspacioFisico, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'id_espacio' })
  espacio: EspacioFisico;

  @ManyToOne(() => Sede, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'id_sede' })
  sede: Sede;

  @OneToMany(() => SolicitudEvidencia, (e) => e.solicitud, { nullable: true })
  evidencias?: SolicitudEvidencia[];

  @OneToMany(() => SolicitudValoracion, (v) => v.solicitud, { nullable: true })
  valoraciones?: SolicitudValoracion[];

  @OneToOne(() => SolicitudEjecucionTerritorial, (t) => t.solicitud, { nullable: true, cascade: true })
  ejecucionTerritorial?: SolicitudEjecucionTerritorial;
}
