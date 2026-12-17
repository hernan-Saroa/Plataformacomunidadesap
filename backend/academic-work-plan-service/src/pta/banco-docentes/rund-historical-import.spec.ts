import { classifyHistoricalFile } from './rund-historical-folder';
import { RundHistoricalImportService } from './rund-historical-import.service';
import { RundEvidenceWorkflow } from './rund-evidence-workflow';

const profile = { document: '12345678', period: '2026-2' };
const root = 'Entrega sin identificar/Copia recibida';

describe('Clasificación de la carpeta histórica', () => {
  it.each([
    ['00. DATOS BASICOS/CC_12345678.pdf', 'IDENTIDAD', 'documento_identidad'],
    ['00. DATOS BASICOS/HV_MARIA_PEREZ.pdf', 'IDENTIDAD', 'hoja_vida'],
    ['00. DATOS BASICOS/TP_1234.pdf', 'IDENTIDAD', 'tarjeta_profesional'],
    ['01. TITULOS DE FORMACION/1.1.2_PREGRADO_ADICIONAL_UNIVERSIDAD.pdf', 'FORMACION', 'diploma_pregrado'],
    ['01. TITULOS DE FORMACION/Archivo con nombre antiguo.pdf', 'FORMACION', undefined],
    ['02/Documentación de origen/Prueba.pdf', 'EXPERIENCIA_DOCENTE', 'experiencia_docente'],
    ['03/Prueba.pdf', 'EXPERIENCIA_LABORAL', 'experiencia_laboral'],
    ['04/Prueba.pdf', 'ACADEMICO', 'experiencia_investigativa'],
    ['05/Prueba.pdf', 'PRODUCTIVIDAD_ACADEMICA', 'productividad_academica'],
    ['06/Prueba.pdf', 'SEGUNDA_LENGUA', 'dominio_segunda_lengua'],
    ['07/Prueba.pdf', 'FORMACION_NO_FORMAL', 'formacion_no_formal'],
    ['08/Prueba.pdf', 'ESTUDIO_HOJA_VIDA', 'estudio_hoja_vida'],
    ['09/Prueba.pdf', 'DOCUMENTOS_NO_VALIDOS', 'documento_no_valido'],
    ['10/RESOLUCION_ASCENSO.pdf', 'VINCULACION', 'resolucion_escalafon'],
    ['T/AUTORIZACION_HABEAS_DATA.pdf', 'TRANSVERSAL', 'autorizacion_habeas_data'],
  ])('clasifica %s en %s', (path, block, type) => {
    const item = classifyHistoricalFile(`${root}/${path}`, 100, profile.document);
    expect(item.block).toBe(block);
    expect(item.target?.kind).toBe('documento');
    expect(item.target?.type).toBe(type);
    expect(item.reason).toBeUndefined();
  });

  it.each([
    ['Carpeta sin identificar/Títulos de formación/Pregrado.pdf', 'FORMACION'],
    ['98765432/03. Experiencia docente/Certificado.pdf', 'EXPERIENCIA_DOCENTE'],
    ['Respaldos/Copia/98 - experiencia laboral/Certificado.pdf', 'EXPERIENCIA_LABORAL'],
    ['Descarga/estudio_de_hoja_de_vida/Estudio.pdf', 'ESTUDIO_HOJA_VIDA'],
    ['09/Novedades de talento humano/Resolución.pdf', 'VINCULACION'],
    ['Lote A/Experiencia investigativa/02/Artículo.pdf', 'ACADEMICO'],
    ['Lote A/2/Certificado.pdf', 'EXPERIENCIA_DOCENTE'],
    ['Lote A/03. Experiensia laboral/Certificado.pdf', 'EXPERIENCIA_LABORAL'],
    ['Lote A/Dominio de segunda lengua (08)/Certificado.pdf', 'SEGUNDA_LENGUA'],
  ])('usa la subcarpeta y admite cualquier nombre principal en %s', (path, block) => {
    const item = classifyHistoricalFile(path, 100, profile.document);
    expect(item.block).toBe(block);
    expect(item.reason).toBeUndefined();
  });

  it('distingue la foto de un documento de identidad y señala archivos sin sección reconocida', () => {
    const check = (path: string) => classifyHistoricalFile(path, 100, profile.document);
    expect(check('98765432/97_Datos Básicos/FOTO_MARIA.jpeg').target?.kind).toBe('foto');
    expect(check(`${root}/Datos básicos/RETRATO.PNG`).target?.kind).toBe('foto');
    expect(check(`${root}/00/CC_12345678.jpg`)).toMatchObject({ target: { kind: 'documento' }, reason: expect.any(String) });
    expect(check(`${root}/01/FOTO_MARIA.jpeg`).reason).toMatch(/PDF/);
    expect(check(`${root}/00/CC_12345679.pdf`).reason).toMatch(/otro documento/);
    expect(check('Otra carpeta/00/HV.pdf').block).toBe('IDENTIDAD');
    expect(check('Datos básicos/A.pdf').reason).toMatch(/subcarpeta/);
    expect(check('Carpeta/Documentos varios/A.pdf').reason).toMatch(/subcarpeta/);
    expect(check(`${root}/11/A.pdf`).reason).toMatch(/subcarpeta/);
    expect(check(`${root}/00/../A.pdf`).reason).toMatch(/relativa/);
  });
});

function build(historical = true) {
  const query = jest.fn(async (sql: string) => {
    if (sql.includes('AS historico')) return [{ historico: historical }];
    if (sql.includes('p.num_identificacion AS document')) return [profile];
    if (sql.includes('"Docente" WHERE id')) return [{ id: 'docente', personaId: 'persona', periodoCarga: '2026-2' }];
    if (sql.includes('SELECT * FROM academic_work_plan."RundCampoEstado"')) return [{ estado: 'Soporte faltante', version: 1 }];
    return [];
  });
  const runner = { query, connect: jest.fn(), release: jest.fn(), startTransaction: jest.fn(), commitTransaction: jest.fn(), rollbackTransaction: jest.fn() };
  const db = { query, transaction: async (fn: any) => fn({ query }), createQueryRunner: () => runner };
  const documents = {
    listCategories: jest.fn().mockResolvedValue(['IDENTIDAD', 'TITULOS', 'EXPERIENCIA'].map(codigo => ({ codigo, mime_permitidos: ['application/pdf'] }))),
    list: jest.fn().mockResolvedValue([{ bloque: 'EXPERIENCIA_DOCENTE', tipoSoporte: 'experiencia_docente', nombreArchivo: 'Repetido.pdf' }]),
    create: jest.fn(async (_id, data) => ({ id: 'doc', bloque: data.bloque })),
  };
  const photos = { publishHistorical: jest.fn().mockResolvedValue({ id: 'foto', omitido: false }) };
  return { query, documents, photos, runner, db, service: new RundHistoricalImportService(db as any, documents as any, photos as any) };
}

describe('Carga histórica y revisión', () => {
  const actor = { actorId: 'gestor' };
  const pdf = { originalname: '1.3.1_MAGISTER_UNAL.pdf', size: 10, buffer: Buffer.from('%PDF-1.5') } as Express.Multer.File;
  const photo = { originalname: 'FOTO_MARIA.jpg', size: 10, buffer: Buffer.from([255, 216, 255]) } as Express.Multer.File;

  it('previsualiza la selección, detecta duplicados y no guarda archivos ni fotos', async () => {
    const { service, documents, photos, query } = build();
    const paths = ['Datos básicos/FOTO_MARIA.jpg', '03. Experiencia docente/Repetido.pdf', 'Experiencia docente/Nuevo.pdf',
      '02/Otra carpeta/NUEVO.pdf', 'Títulos de formación/1.3.1_MAGISTER_UNAL.pdf', '03/Error.txt'];
    const plan = await service.preview('docente', paths.map(file => ({ ruta: `${root}/${file}`, bytes: 10 })), true);
    expect(plan.map(item => item.status)).toEqual(['listo', 'omitido', 'listo', 'rechazado', 'listo', 'rechazado']);
    expect(plan[4]).toMatchObject({ target: { label: 'Maestría (1)' } });
    expect(documents.create).not.toHaveBeenCalled();
    expect(photos.publishHistorical).not.toHaveBeenCalled();
    expect(query.mock.calls.every(([sql]) => sql.trimStart().startsWith('SELECT'))).toBe(true);
  });

  it('no elige entre varias imágenes de perfil', async () => {
    const { service } = build();
    const paths = ['00/FOTO_MARIA.jpg', '00/RETRATO.png', '00/HV_MARIA.pdf'];
    const plan = await service.preview('docente', paths.map(file => ({ ruta: `${root}/${file}`, bytes: 10 })), true);
    expect(plan.map(item => item.status)).toEqual(['rechazado', 'rechazado', 'listo']);
  });

  it('identifica una foto vacía como rechazada en la vista previa', async () => {
    const { service } = build();
    const plan = await service.preview('docente', [{ ruta: `${root}/Datos básicos/FOTO.jpg`, bytes: 0 }], true);
    expect(plan[0]).toMatchObject({ status: 'rechazado', target: { kind: 'foto' }, reason: expect.stringContaining('vacío') });
  });

  it('guarda la clasificación del PDF y publica la foto por separado con auditoría', async () => {
    const { service, documents, photos, query } = build();
    const titlePath = `${root}/04. Títulos de formación/${pdf.originalname}`;
    await expect(service.importFile('docente', titlePath, pdf, actor, true, 'FORMACION')).resolves.toEqual({ id: 'doc', destino: 'documento', bloque: 'FORMACION', omitido: false });
    expect(documents.create).toHaveBeenCalledWith('docente', expect.objectContaining({ bloque: 'FORMACION', tipoSoporte: 'diploma_maestria', nuevaEvidencia: true }),
      pdf, 'gestor', undefined, titlePath);
    await expect(service.importFile('docente', `${root}/Datos básicos/${photo.originalname}`, photo, actor, true, 'IDENTIDAD')).resolves.toMatchObject({ id: 'foto', destino: 'foto', bloque: 'IDENTIDAD' });
    expect(photos.publishHistorical).toHaveBeenCalledWith(expect.anything(), 'persona', photo, 'gestor');
    expect(documents.create).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO academic_work_plan."RundAprobacionLog"'), expect.arrayContaining(['PUBLICAR_FOTO_HISTORICA']));
  });

  it('rechaza el acceso de otro período, un cambio de nombre o publicación sin permisos', async () => {
    const { service, documents, photos, query } = build(false);
    await expect(service.preview('docente', [{ ruta: `${root}/00/${photo.originalname}`, bytes: 100 }], true)).rejects.toThrow('no pertenece');
    await expect(service.importFile('docente', `${root}/01/${pdf.originalname}`, pdf, actor, true)).rejects.toThrow('no pertenece');
    expect(query).toHaveBeenCalledWith(expect.stringContaining('cm.periodo=$2'), ['docencia historico', '2026-2', 'docente']);
    expect(documents.create).not.toHaveBeenCalled();
    const allowed = build();
    await expect(allowed.service.importFile('docente', `${root}/01/Otro.pdf`, pdf, actor, true)).rejects.toThrow('nombre del archivo cambió');
    await expect(allowed.service.importFile('docente', `${root}/01/${pdf.originalname}`, pdf, actor, true, 'IDENTIDAD')).rejects.toThrow('submódulo de destino cambió');
    expect(allowed.documents.create).not.toHaveBeenCalled();
    await expect(allowed.service.importFile('docente', `${root}/00/${photo.originalname}`, photo, actor, false)).rejects.toThrow('requiere permisos');
    expect(allowed.photos.publishHistorical).not.toHaveBeenCalled();
    expect(photos.publishHistorical).not.toHaveBeenCalled();
  });

  it('aprueba el bloque histórico directamente, pero el ordinario sigue exigiendo datos revisados', async () => {
    const historical = build();
    const flow = new RundEvidenceWorkflow(historical.db as any);
    await expect(flow.reviewBlock('docente', 'IDENTIDAD', 'revisor', undefined, undefined, 1)).resolves.toMatchObject({ estado: 'Aprobado' });
    expect(historical.runner.commitTransaction).toHaveBeenCalledTimes(1);
    expect(historical.query.mock.calls.some(([sql]) => sql.includes('SELECT d.*, p.num_identificacion'))).toBe(false);
    await expect(flow.reviewData('docente', 'IDENTIDAD', 'NOMBRE_COMPLETO', { estado: 'Aprobado', huella: 'x', blockVersion: 1 }, 'revisor')).rejects.toThrow('no requieren revisión individual');
    await expect(flow.reviewSupport('docente', 'IDENTIDAD', 'id', { estado: 'Aprobado', documentoVersionId: 'x' }, 'revisor')).rejects.toThrow('no requieren revisión individual');
    const regular = build(false);
    await expect(new RundEvidenceWorkflow(regular.db as any).reviewBlock('docente', 'IDENTIDAD', 'revisor', undefined, undefined, 1)).rejects.toThrow();
    expect(regular.runner.commitTransaction).not.toHaveBeenCalled();
    expect(regular.query.mock.calls.some(([sql]) => sql.includes('SELECT d.*, p.num_identificacion'))).toBe(true);
  });
});
