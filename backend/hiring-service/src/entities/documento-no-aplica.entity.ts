import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Un documento opcional que el proceso marcó «No aplica», con su justificación
 * (169, MEJ-015 del lote QA #6).
 *
 * Un opcional ya no se deja en blanco: o se carga, o se dice por qué no hace
 * falta. Deshacerlo anula la marca y no la borra, como el resto del expediente.
 */
@Entity('documentos_no_aplica', { schema: 'hiring' })
export class DocumentoNoAplica {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'proceso_id' })
  procesoId: string;

  @Column({ length: 20 })
  numeral: string;

  /** Código del requisito en documentos_requeridos. */
  @Column({ length: 60 })
  codigo: string;

  @Column({ type: 'text' })
  justificacion: string;

  @Column({ name: 'marcado_por', type: 'varchar', length: 200, nullable: true })
  marcadoPor: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'anulado_at', type: 'timestamptz', nullable: true })
  anuladoAt: Date | null;

  @Column({ name: 'anulado_por', type: 'varchar', length: 200, nullable: true })
  anuladoPor: string | null;
}
