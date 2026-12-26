import { TemplateConfigService } from './template-config.service';

describe('TemplateConfigService defaults', () => {
  let service: TemplateConfigService;

  beforeEach(() => {
    service = Object.create(TemplateConfigService.prototype) as TemplateConfigService;
  });

  it('separa la vinculaci\u00F3n y la categor\u00EDa docente en p\u00E1rrafos consecutivos', () => {
    const content = service['getDefaultContent']('docente');

    expect(content).toContain(
      'desde el [FECHA_INICIO].</p><p>Actualmente desempe\u00F1a la categor\u00EDa de [CARGO] ubicado en [DEPENDENCIA].</p>',
    );
    expect(content.match(/<p>/g)).toHaveLength(7);
    expect(content).not.toContain('[FECHA_INICIO], en la categor\u00EDa');
    expect(content.indexOf('[FUNCIONES]')).toBeLessThan(content.indexOf('[SALARIO]'));
    expect(content).toContain('data-functions-template="true"');
  });

  it('separa la vinculaci\u00F3n y el cargo administrativo en p\u00E1rrafos consecutivos', () => {
    const content = service['getDefaultContent']('administrador');

    expect(content).toContain(
      'desde el [FECHA_INICIO].</p><p>Actualmente, desempe\u00F1a el cargo de [CARGO] ubicado en [DEPENDENCIA].</p>',
    );
    expect(content.match(/<p>/g)).toHaveLength(7);
    expect(content).not.toContain('[FECHA_INICIO], desempe\u00F1ando');
    expect(content.indexOf('[FUNCIONES]')).toBeLessThan(content.indexOf('[SALARIO]'));
    expect(content).toContain('data-functions-template="true"');
  });

  it.each([null, { entityLogoUrl: null, signerTitle: 'Cargo laboral', signer: { full_name: 'Laboral' } }])(
    'usar el membrete adicional no crea ni modifica la plantilla laboral aunque falte el logo',
    async (config) => {
      const repo = { findOne: jest.fn().mockResolvedValue(config && Object.freeze(config)), save: jest.fn(), create: jest.fn() };
      const changes = { save: jest.fn() };
      const signer = { full_name: 'Responsable', signature_url: 'firma.png' };
      const signers = { findOne: jest.fn().mockResolvedValue(signer) };
      const service = new TemplateConfigService(repo as any, changes as any, signers as any);
      const info = await service.readAdditionalLetterhead('docente');
      expect(info).toEqual({
        logoUrl: '/uploads/logos/logo-esap-default.png',
        typographyFont: 'Arial Narrow, Arial, sans-serif',
        cargoTitle: 'ESCUELA SUPERIOR DE ADMINISTRACIÓN PÚBLICA - ESAP',
      });
      expect(signers.findOne).not.toHaveBeenCalled();
      expect(repo.findOne).toHaveBeenCalledWith(expect.objectContaining({
        select: { entityLogoUrl: true, typographyFont: true },
        loadEagerRelations: false,
      }));
      expect(repo.create).not.toHaveBeenCalled();
      expect(repo.save).not.toHaveBeenCalled();
      expect(changes.save).not.toHaveBeenCalled();
    },
  );

  it('el autoservicio conserva la inicialización de su propia plantilla y logo', async () => {
    const repo = {
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn(value => value),
      save: jest.fn(async value => value),
    };
    const service = new TemplateConfigService(repo as any, {} as any, {findOne: async () => null} as any);
    const result = await service.getActiveConfig('administrador');
    expect(result.logo.url).toBe('/uploads/logos/logo-esap-default.png');
    expect(result.certificateContentHtml).toContain('[SALARIO]');
    expect(repo.save).toHaveBeenCalledTimes(1);
  });

  it('elige de forma determinista la configuraci\u00F3n activa m\u00E1s reciente', async () => {
    const config = { id: 2, templateType: 'administrador' };
    const findOne = jest.fn().mockResolvedValue(config);
    service = new TemplateConfigService(
      { findOne } as any,
      {} as any,
      {} as any,
    );

    await expect(service['getOrCreateConfig']('administrador')).resolves.toBe(config);
    expect(findOne).toHaveBeenCalledWith({
      where: { isActive: true, templateType: 'administrador' },
      relations: ['signer'],
      order: { updatedAt: 'DESC', id: 'DESC' },
    });
  });
});
