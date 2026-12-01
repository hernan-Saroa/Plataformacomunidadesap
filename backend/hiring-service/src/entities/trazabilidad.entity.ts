import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type AccionTraza =
  | 'CREAR'
  | 'GUARDAR'
  | 'ENVIAR'
  | 'ADJUNTAR'
  | 'APROBAR'
  | 'DEVOLVER'
  // Quien revisa corrige lo enviado sin devolverlo (149).
  | 'CORREGIR'
  // Ciclo del CDP (etapa 4). La columna es varchar, así que ampliar esta
  // unión no exige migración.
  | 'SOLICITAR'
  | 'VERIFICAR'
  | 'EXPEDIR'
  | 'RECHAZAR'
  // Publicación del proyecto de pliego (etapa 5).
  | 'PUBLICAR'
  | 'ANULAR'
  // Recepción de ofertas (etapa 6).
  | 'CERRAR'
  | 'RETIRAR'
  // Designación del comité evaluador (etapa 6).
  | 'DESIGNAR'
  | 'REVOCAR'
  // Resultado de la evaluación (etapa 6): rectificar no es anular, porque el
  // resultado rectificado sigue en el expediente con su informe.
  | 'RECTIFICAR'
  // Traslado del informe de evaluación (etapa 6). Trasladar no es publicar: la
  // publicación es el medio, y lo que el traslado abre es un término.
  | 'TRASLADAR'
  | 'RESPONDER'
  // Adjudicación (etapa 7). Adjudicar es el desenlace del proceso; revocar no
  // lo borra, porque el acto pudo notificarse y publicarse.
  | 'ADJUDICAR'
  | 'REVOCAR_ACTO'
  | 'CELEBRAR'
  | 'ABRIR'
  // Declaratoria desierta (etapa 7): el otro desenlace. Tiene acción propia y
  // no reusa ANULAR, porque el proceso no se anula: termina sin contrato.
  | 'DECLARAR_DESIERTO'
  | 'REVOCAR_DECLARATORIA'
  // Contrato electrónico y legalización (etapa 8).
  | 'ACEPTAR'
  | 'FIRMAR'
  | 'LEGALIZAR'
  // Ejecución y supervisión (etapa 9). Acción propia y no reuso de FIRMAR: lo
  // que el acta hace no es firmar un documento más, es poner el contrato a
  // correr.
  | 'INICIAR'
  // Cierre del expediente (etapa 10, EFDS-1174).
  | 'ARCHIVAR'
  | 'REABRIR'
  // Presunto incumplimiento (transversal, contrato en ejecución).
  | 'REPORTAR'
  // Trámite sancionatorio (EFDS-1181). ABRIR, CELEBRAR, ANULAR y REVOCAR ya
  // estaban; estas tres no. Decidir tiene acción propia y no reusa APROBAR: lo
  // que la resolución hace no es aprobar nada, es resolver el caso —y puede
  // resolverlo archivándolo—.
  | 'CITAR'
  | 'DECIDIR'
  | 'NOTIFICAR'
  // Acceso de lectura al módulo de incumplimiento: la reserva legal exige
  // bitácora de quién consultó, no solo de quién escribió (EFDS-1182).
  | 'CONSULTAR'
  // La Dirección toma un proceso de la bandeja (EFDS-1183, actividad 3.3).
  // Acción propia y no reuso de DESIGNAR: designar es poner a otro, y aquí
  // nadie entrega nada —quien llega primero se queda con el proceso—.
  | 'RADICAR'
  // Reemplazar un adjunto suelto de documentos previos (EFDS-2067). Acción
  // propia y no un ANULAR seguido de un ADJUNTAR: son dos filas de traza sin
  // relación aparente entre sí, y lo que ocurrió fue una sola operación —el
  // documento que salió y el que entró en su lugar quedan enlazados.
  | 'REEMPLAZAR'
  // El área cambia la modalidad mientras arma el estudio previo (3.1). Desde
  // que la 3.5 se juntó con la 3.1 no hay otro sitio donde se cambie.
  | 'CAMBIAR_MODALIDAD'
  // El área corrige el valor estimado que digitó al crear el proceso, sola o
  // con la modalidad que la nueva cuantía exige.
  | 'CAMBIAR_VALOR'
  // Plan Anual de Adquisiciones (migración 097). Cargar no es adjuntar: el
  // archivo no va a ningún expediente, es la fuente de la que nacen procesos.
  | 'CARGAR'
  | 'ACTIVAR'
  | 'DESCARTAR'
  | 'DECLARAR_VIGENTE'
  | 'CONFIGURAR'
  // Lo que un cambio del PAA le hace a un proceso: actualizar sus datos, abrirle
  // una revisión, migrarlo de vigencia o cancelarlo.
  | 'ACTUALIZAR_DESDE_PAA'
  | 'ABRIR_REVISION_PAA'
  | 'CONTINUAR'
  | 'MIGRAR'
  | 'CANCELAR';

@Entity('trazabilidad', { schema: 'hiring' })
export class Trazabilidad {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: string;

  @Column({ name: 'proceso_id', type: 'uuid', nullable: true })
  procesoId: string;

  @Column({ length: 80 })
  entidad: string;

  @Column({ name: 'entidad_id', type: 'uuid', nullable: true })
  entidadId: string;

  @Column({ length: 60 })
  accion: AccionTraza;

  @Column({ type: 'jsonb', nullable: true })
  detalle: Record<string, any>;

  @Column({ name: 'usuario_id', length: 120, nullable: true })
  usuarioId: string;

  @Column({ name: 'usuario_nombre', length: 200, nullable: true })
  usuarioNombre: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
