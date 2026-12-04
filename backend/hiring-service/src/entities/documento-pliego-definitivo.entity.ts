import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Un documento del estudio previo que lleva el pliego definitivo (162, AJU-007).
 *
 * Reutilizado, apunta al mismo documento de la 3.1 (`documentoId` igual a
 * `documentoOrigenId`). En versión nueva, a un documento nuevo enlazado al
 * original. La 3.1 aprobada no se toca. Una sola fila vigente por documento;
 * sustituirla o quitarla la retira, y así queda el historial.
 */
@Entity('documentos_pliego_definitivo', { schema: 'hiring' })
export class DocumentoPliegoDefinitivo {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'proceso_id', type: 'uuid' })
  procesoId: string;

  @Column({ length: 60 })
  codigo: string;

  @Column({ name: 'documento_origen_id', type: 'uuid' })
  documentoOrigenId: string;

  @Column({ name: 'documento_id', type: 'uuid' })
  documentoId: string;

  @Column({ name: 'nueva_version', default: false })
  nuevaVersion: boolean;

  @Column({ type: 'text', nullable: true })
  observacion: string | null;

  @Column({ name: 'registrado_por', type: 'varchar', length: 200, nullable: true })
  registradoPor: string | null;

  @Column({ name: 'registrado_por_id', type: 'uuid', nullable: true })
  registradoPorId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'retirado_at', type: 'timestamptz', nullable: true })
  retiradoAt: Date | null;

  @Column({ name: 'retirado_por', type: 'varchar', length: 200, nullable: true })
  retiradoPor: string | null;
}
