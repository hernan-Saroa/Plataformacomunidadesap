import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { requireHistoricalEnrollment } from './rund-convocatorias';
import { RundDocumentosService } from './rund-documentos.service';
import { evidenceAudit, evidenceGroup, lockEvidenceProfile } from './rund-evidence-workflow';
import { classifyHistoricalFile } from './rund-historical-folder';
import { RUND_MAX_EVIDENCES_PER_TYPE, rundDocumentMaxBytes } from './rund-limites';
import { RundPhotosService } from './rund-photos.service';
import { normalizeRundUpload } from './rund-text-encoding';

@Injectable()
export class RundHistoricalImportService {
  constructor(private readonly db: DataSource, private readonly documents: RundDocumentosService, private readonly photos: RundPhotosService) {}

  private async profile(id: string): Promise<{ document: string | null; period: string }> {
    const [profile] = await this.db.query(`SELECT p.num_identificacion AS document, d."periodoCarga" AS period
      FROM academic_work_plan."Docente" d JOIN auth.personas p ON p.id_person=d."personaId"
      WHERE d.id::text=$1 AND NOT COALESCE(d."eliminadoRund",false)`, [id]);
    if (!profile) throw new NotFoundException('Perfil docente no encontrado.');
    await requireHistoricalEnrollment(this.db, id, profile.period);
    return profile;
  }

  async preview(id: string, files: unknown, canPublishPhoto: boolean) {
    const profile = await this.profile(id);
    if (!Array.isArray(files) || !files.length) {
      throw new BadRequestException('Seleccione una carpeta con al menos un archivo.');
    }
    const [categories, documents] = await Promise.all([this.documents.listCategories(), this.documents.list(id)]);
    const categoryByCode = new Map<string, any>(categories.map(category => [category.codigo, category]));
    const groupKey = (type: string) => evidenceGroup(type)[0];
    const documentKey = (block: string | null | undefined, name: string) => `${block}/${name.normalize('NFC').toLowerCase()}`;
    const existing = new Set<string>();
    const counts = new Map<string, number>();
    for (const document of documents) {
      existing.add(documentKey(document.bloque, document.nombreArchivo));
      if (document.tipoSoporte) {
        const key = groupKey(document.tipoSoporte);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    const plan = files.map(file => classifyHistoricalFile(file?.ruta, file?.bytes, profile.document));
    const totalPhotos = plan.filter((item, index) => item.target?.kind === 'foto'
      && Number.isSafeInteger(files[index]?.bytes) && files[index].bytes > 0).length;
    const selected = new Set<string>();
    return plan.map((item, index) => {
      const target = item.target;
      if (item.reason || !target) return { ...item, status: 'rechazado' };
      if (target.kind === 'foto') {
        if (totalPhotos > 1) return { ...item, status: 'rechazado', reason: 'Deje únicamente una foto en Datos básicos y vuelva a elegir la carpeta.' };
        if (!canPublishPhoto) return { ...item, status: 'rechazado', reason: 'Publicar la foto requiere permisos de carga y validación de fotos RUND.' };
        return { ...item, status: 'listo' };
      }
      const category = categoryByCode.get(target.category);
      if (!category || Array.isArray(category.mime_permitidos) && !category.mime_permitidos.includes('application/pdf')) {
        return { ...item, status: 'rechazado', reason: 'La categoría de destino no está disponible para PDF.' };
      }
      const limit = rundDocumentMaxBytes(category.tamano_maximo_bytes);
      if (!(limit > 0) || files[index].bytes > limit) return { ...item, status: 'rechazado', reason: 'El PDF supera el tamaño permitido en esta categoría.' };
      const key = documentKey(item.block, item.name);
      if (existing.has(key)) return { ...item, status: 'omitido', reason: 'Ya existe un archivo con este nombre en el destino.' };
      if (selected.has(key)) return { ...item, status: 'rechazado', reason: 'Hay otro archivo con el mismo nombre en esta carpeta de destino.' };
      const type = target.type && groupKey(target.type);
      if (type) {
        const current = counts.get(type) || 0;
        if (current >= RUND_MAX_EVIDENCES_PER_TYPE) return { ...item, status: 'rechazado', reason: 'Se alcanzó el límite de archivos de este tipo de soporte.' };
        counts.set(type, current + 1);
      }
      selected.add(key);
      return { ...item, status: 'listo' };
    });
  }

  async importFile(id: string, path: unknown, file: Express.Multer.File | undefined, actor: { actorId: string; ip?: string }, canPublishPhoto: boolean, confirmedBlock?: string) {
    const profile = await this.profile(id);
    if (!file) throw new BadRequestException('Adjunte el archivo de la carpeta histórica.');
    normalizeRundUpload(file);
    const item = classifyHistoricalFile(path, file.size, profile.document);
    if (item.reason || !item.target || !item.block) throw new BadRequestException(item.reason || 'La carpeta de destino no es válida.');
    if (confirmedBlock !== undefined && confirmedBlock !== item.block) {
      throw new BadRequestException('El submódulo de destino cambió. Vuelva a revisar la carpeta antes de cargarla.');
    }
    if (item.name !== file.originalname.normalize('NFC')) throw new BadRequestException('El nombre del archivo cambió desde la vista previa.');

    if (item.target.kind === 'foto') {
      if (!canPublishPhoto) throw new ForbiddenException('Publicar la foto requiere permisos de carga y validación de fotos RUND.');
      file.mimetype = /\.png$/i.test(item.name) ? 'image/png' : 'image/jpeg';
      return this.db.transaction(async tx => {
        const docente = await lockEvidenceProfile(tx, id);
        await requireHistoricalEnrollment(tx, id, docente.periodoCarga);
        const result = await this.photos.publishHistorical(tx, docente.personaId, file, actor.actorId);
        if (!result.omitido) await evidenceAudit(tx, id, 'IDENTIDAD', 'PUBLICAR_FOTO_HISTORICA', actor.actorId,
          { fotoId: result.id, rutaRelativa: item.path }, undefined, actor.ip);
        return { ...result, destino: 'foto', bloque: 'IDENTIDAD' };
      });
    }

    file.mimetype = 'application/pdf';
    const result = await this.documents.create(id, {
      categoria: item.target.category, bloque: item.block, tipoSoporte: item.target.type, nuevaEvidencia: true,
      descripcion: `Carpeta histórica · ${item.target.label}`,
    }, file, actor.actorId, actor.ip, item.path);
    return { id: result.id, omitido: 'omitido' in result && result.omitido, destino: 'documento', bloque: result.bloque };
  }
}
