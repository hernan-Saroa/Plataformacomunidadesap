import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Categoría de los documentos requeridos (migración 168, MEJ-014).
 *
 * Cada una es una carpeta del .ZIP del expediente, numerada por su orden:
 * «1. ANTECEDENTES», «2. CONFIDENCIALES»… La administra Contratación desde
 * Configuración y la asigna a cada documento que piden las actividades.
 */
@Entity('categorias_documento', { schema: 'hiring' })
export class CategoriaDocumento {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 120 })
  nombre: string;

  @Column({ default: 0 })
  orden: number;

  /** Retirada no se ofrece para asignar, pero los documentos que la tienen la conservan. */
  @Column({ default: true })
  activa: boolean;

  /**
   * La carpeta del soporte de cada CDP (174, MEJ-017). El CDP no es un
   * requisito de la lista de chequeo, así que no tiene categoría propia: va
   * en la que tenga esta marca. A lo sumo una.
   */
  @Column({ name: 'guarda_cdp', default: false })
  guardaCdp: boolean;

  @Column({ name: 'updated_by', type: 'varchar', length: 200, nullable: true })
  updatedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

/** El nombre de la carpeta en el .ZIP: «1. ANTECEDENTES». */
export function carpetaDeCategoria(c: Pick<CategoriaDocumento, 'nombre' | 'orden'>): string {
  return `${c.orden}. ${c.nombre}`;
}
