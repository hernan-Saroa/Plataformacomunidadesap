import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { createHash } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { BancoDocentesService } from './banco-docentes.service';
import { parseRundBulkFile } from './rund-bulk-file';
import { RundNucleosService } from './rund-nucleos.service';

const TABLE = 'academic_work_plan."RundCargaTrabajo"';
type Options = {
  actorId: string; ip?: string; dryRun: boolean; omitErrors: boolean;
  periodoCarga?: string; convocatoria?: string; justificacion?: string;
};

@Injectable()
export class RundBulkJobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RundBulkJobsService.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private nextCleanup = 0;

  constructor(private readonly db: DataSource, private readonly banco: BancoDocentesService,
    private readonly nucleos: RundNucleosService) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), 3000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async enqueue(id: string, file: Express.Multer.File, options: Options) {
    if (!options.actorId || options.actorId === 'SISTEMA') throw new ForbiddenException();
    const { ip, ...params } = options;
    const huella = createHash('sha256').update(JSON.stringify(params)).update(file.buffer).digest('hex');
    const metadata = { ...params, ip, fileName: file.originalname, mimeType: file.mimetype };
    await this.db.query(`INSERT INTO ${TABLE} (id, actor_id, huella, opciones, archivo)
      VALUES ($1,$2,$3,$4::jsonb,$5) ON CONFLICT (id) DO NOTHING`,
      [id, options.actorId, huella, JSON.stringify(metadata), file.buffer]);
    const [job] = await this.db.query(`SELECT estado FROM ${TABLE} WHERE id=$1 AND actor_id=$2 AND huella=$3`,
      [id, options.actorId, huella]);
    if (!job) throw new ConflictException('El identificador ya corresponde a otra operación.');
    if (this.timer) setImmediate(() => void this.tick());
    return { id, estado: job.estado };
  }

  async status(id: string, actor: string) {
    const [job] = await this.db.query(`SELECT id, estado, total, procesadas, resultado,
      opciones->'dryRun' AS "dryRun" FROM ${TABLE} WHERE id=$1 AND actor_id=$2`, [id, actor]);
    if (!job) throw new NotFoundException('Carga no encontrada. Consulte la trazabilidad del período.');
    return job;
  }

  // El bloqueo pertenece a la transacción. Si cae una réplica, PostgreSQL
  // revierte las filas y libera el trabajo para otra, incluso si figuraba en curso.
  async tick() {
    if (this.running) return;
    this.running = true;
    try {
      if (Date.now() >= this.nextCleanup) {
        await this.db.query(`DELETE FROM ${TABLE} WHERE terminado < now() - interval '24 hours'`);
        this.nextCleanup = Date.now() + 3600000;
      }
      const committed = await this.db.transaction(async manager => {
        const [lock] = await manager.query("SELECT pg_try_advisory_xact_lock(hashtext('rund.carga.masiva')) AS acquired");
        if (!lock.acquired) return;
        const [job] = await manager.query(`SELECT id, opciones, archivo FROM ${TABLE}
          WHERE terminado IS NULL ORDER BY creado, id LIMIT 1`);
        if (!job) return;
        return this.process(manager, job);
      });
      if (committed) {
        // Ninguna llamada de red está dentro de la transacción de importación.
        const { actorId, results } = committed;
        void this.banco.notifyBulkAccounts(results).catch(() => this.logger.warn('Falló el envío de bienvenidas RUND.'));
        await this.nucleos.reinterpretarRund(actorId).catch(() => this.logger.warn('Quedó pendiente reinterpretar los núcleos RUND.'));
      }
    } catch (error) {
      // Si se perdió la conexión durante COMMIT, la siguiente lectura de la cola
      // distingue una transacción confirmada de una revertida.
      this.logger.error(`No se pudo procesar la cola RUND (${error?.code || 'servicio no disponible'}).`);
    } finally {
      this.running = false;
    }
  }

  private async process(manager: EntityManager, job: any) {
    const { id, opciones, archivo } = job;
    const { actorId, dryRun, fileName, mimeType, justificacion } = opciones;
    const progress = async (done: number, total: number) => {
      // Otra conexión publica únicamente el avance, nunca los datos sin confirmar.
      await this.db.query(`UPDATE ${TABLE} SET estado='PROCESANDO', procesadas=$2, total=$3 WHERE id=$1`, [id, done, total]);
    };
    await manager.query('SAVEPOINT rund_job');
    try {
      const file = { originalname: fileName, mimetype: mimeType, buffer: archivo } as Express.Multer.File;
      const parsed = parseRundBulkFile(file);
      if (!parsed.success) throw new BadRequestException(parsed.message);
      const summary = await this.banco.bulkUpsert(parsed.rows, {
        ...opciones, rejectExisting: false, periodoCarga: opciones.periodoCarga || parsed.periodoCargaFromFile || undefined,
        job: { manager, progress },
        support: dryRun ? undefined : { fileName: file.originalname, mimeType, content: archivo, justificacion },
      });
      const receipt = {
        ...summary,
        results: summary.results.map(({ email, welcomeEmail, usuarioId, personaId, ...row }) => row),
        errorDetails: summary.errorDetails.map(({ data, ...error }) => ({
          ...error, documentoIdentidad: error.documentoIdentidad ?? data?.DOCUMENTO_IDENTIDAD ?? data?.documentNumber,
          nombre: error.nombre ?? data?.NOMBRE_COMPLETO ?? data?.fullName,
        })),
      };
      await manager.query(`UPDATE ${TABLE} SET estado='COMPLETADA', archivo=NULL, terminado=clock_timestamp(),
        resultado=$2::jsonb, total=$3, procesadas=$3 WHERE id=$1`, [id, JSON.stringify(receipt), summary.total]);
      if (!dryRun && !summary.importacionBloqueada) return { actorId, results: summary.results };
    } catch (error) {
      await manager.query('ROLLBACK TO SAVEPOINT rund_job');
      const validation = error instanceof BadRequestException;
      if (!validation) this.logger.error(`Carga RUND ${id} revertida (${error?.code || 'error interno'}).`);
      const failure = { tipo: validation ? 'VALIDACION' : 'SERVICIO',
        message: validation ? error.message : 'Falló el servicio de PTA. La operación se revirtió y no se guardó ninguna fila.' };
      await manager.query(`UPDATE ${TABLE} SET estado='FALLIDA', archivo=NULL,
        terminado=clock_timestamp(), resultado=$2::jsonb WHERE id=$1`, [id, JSON.stringify(failure)]);
    }
  }
}
