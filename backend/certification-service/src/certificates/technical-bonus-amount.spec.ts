import { CertificatesService } from './certificates.service';
import { LaborCertificatePdfService } from './labor-certificate-pdf.service';

describe('Prima por porcentaje o por valor', () => {
  const category = 'DIRECTIVOS';
  const idNumber = '12345678';

  function fixture() {
    const request = {
      id: 'base', id_number: idNumber, full_name: 'Persona Prueba', status: 'A',
      hiring_date: new Date('2021-01-01'), created_at: new Date('2021-01-01'),
      observations: 'N', monthly_salary: 2000000, salary_text: 'SALARIO ORIGINAL',
    };
    const requests = [request];
    const service = Object.create(CertificatesService.prototype) as CertificatesService;
    const rows: any[] = [];
    const repo = {
      find: jest.fn(async () => rows),
      findOne: jest.fn(async ({ where }) => rows.find(row => where.id
        ? row.id === where.id : row.category === where.category && row.id_number === where.id_number)),
      create: jest.fn(row => ({ id: String(rows.length + 1), ...row })),
      save: jest.fn(async row => { if (!rows.includes(row)) rows.push(row); return row; }),
    };
    const query = { where: jest.fn().mockReturnThis(), orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(), getMany: jest.fn(async () => requests) };
    Object.assign(service, {
      technicalBonusRepo: repo, technicalBonusTemplateRepo: { find: jest.fn(async () => []) },
      requestRepo: { findOne: jest.fn(async () => request), find: jest.fn(async () => requests),
        createQueryBuilder: () => query },
      signerRepo: { findOne: async () => ({ full_name: 'Firmante' }) },
      templateConfigService: { getActiveConfig: async () => null },
      certificateRepo: { count: async () => 0, create: (row: any) => row,
        save: async (row: any) => ({ ...row, id: 'cert' }), findOne: async () => null },
      logger: { warn: jest.fn() },
    });
    jest.spyOn(service as any, 'getTechnicalBonusCategoryRecord').mockImplementation(async code => ({ category: code }));
    jest.spyOn(service as any, 'syncTechnicalBonusPersonFromOracle').mockResolvedValue(undefined);
    jest.spyOn(service, 'findSolicitudById').mockResolvedValue(request as any);
    const issue = () => service.createCertificado(request.id, { includeSalary: true, includeTechnicalBonus: true });
    return { request, requests, rows, service, repo, issue };
  }

  it('al pasar de 30 % a $100.000 usa el salario de cada emisión en el párrafo y conserva los pesos exactos', async () => {
    const { service, request, rows, issue } = fixture();
    const pdf = Object.create(LaborCertificatePdfService.prototype) as LaborCertificatePdfService;
    const render = (certificate: Awaited<ReturnType<typeof issue>>) => pdf['buildCertificateContent']({
      certificate, templateType: 'administrador', includeSalary: true, includeTechnicalBonus: true,
      templateHtml: '<p>Salario mensual [SALARIO].</p><p>Se expide a solicitud.</p>',
    });
    const template = 'Prima por (${valor_numerico}) {valor_letras} pesos, equivalente al {porcentaje}% del salario.';
    service['technicalBonusTemplateRepo'].find = jest.fn().mockResolvedValue([{ category, template_text: template }]);
    request.monthly_salary = 1000000;
    const initial = await service.upsertTechnicalBonusAssignment({ category, idNumber, percentage: 30 });
    const before = await issue();
    await service.updateTechnicalBonusAssignment(initial.id, { amount: 100000 });
    expect(rows[0]).toMatchObject({ amount: 100000, percentage: null });
    const fixed = await issue();
    request.monthly_salary = 2000000;
    const second = await issue();
    request.monthly_salary = 3000000;
    const third = await issue();
    expect(render(before)).toContain('Prima por ($300.000) trescientos mil pesos, equivalente al 30%');
    expect(render(fixed)).toContain('Salario mensual ($1.000.000)');
    expect(render(fixed)).toContain('Prima por ($100.000) cien mil pesos, equivalente al 10%');
    expect(render(second)).toContain('Prima por ($100.000) cien mil pesos, equivalente al 5%');
    expect(render(third)).toContain('Prima por ($100.000) cien mil pesos, equivalente al 3,33%');
    expect(render(third)).toContain('Salario mensual ($3.000.000)');
    expect(rows[0]).toMatchObject({ amount: 100000, percentage: null });
  });

  it('conserva el monto exacto y el PDF emitido al cambiar el salario, incluso con primas mixtas', async () => {
    const { service, request, rows, issue } = fixture();
    const saved = await service.upsertTechnicalBonusAssignment({ category, idNumber, amount: 200000 });
    expect(saved).toMatchObject({ percentage: 10, amount: 200000 });
    expect(rows[0]).toMatchObject({ percentage: null, amount: 200000 });
    await service.upsertTechnicalBonusAssignment({ category: 'APOYO', idNumber, percentage: 5 });
    const first = await issue();
    expect(first).toMatchObject({ monthly_salary: 2000000, salary_text: 'SALARIO ORIGINAL', technical_bonus: 300000 });
    request.monthly_salary = 3000000;
    const second = await issue();
    expect(second.technical_bonus).toBe(350000);
    const pdf = Object.create(LaborCertificatePdfService.prototype) as LaborCertificatePdfService;
    expect(pdf['resolveTechnicalBonusItems'](first, 2000000)).toContainEqual(
      expect.objectContaining({ category, percentage: 10, value: 200000 }));
    expect(pdf['resolveTechnicalBonusItems'](second, 3000000)).toContainEqual(
      expect.objectContaining({ category, percentage: 6.67, value: 200000 }));
    expect(await service.listTechnicalBonusAssignments(category)).toContainEqual(
      expect.objectContaining({ category, amount: 200000, percentage: 6.67 }));
    request.monthly_salary = 100000;
    await expect(issue()).rejects.toThrow('No es posible incluirla');
    await expect(service.createCertificado(request.id, { includeSalary: false })).resolves.toMatchObject({
      include_technical_bonus: false, technical_bonuses: [],
    });
  });

  it('usa el encargo vigente, cambia de modo en ambos sentidos y conserva la asignación individual', async () => {
    const { service, request, requests, rows, issue } = fixture();
    requests.push({ ...request, id: 'encargo', observations: 'E', monthly_salary: 4000000 });
    const saved = await service.upsertTechnicalBonusAssignment({ category, idNumber, percentage: 50 });
    const fixed = await service.updateTechnicalBonusAssignment(saved.id, { amount: 200000 });
    expect(fixed).toMatchObject({ percentage: 5, amount: 200000, request_id: 'encargo' });
    expect(await issue()).toMatchObject({ monthly_salary: 4000000, technical_bonus: 200000 });
    await service.updateTechnicalBonusAssignment(saved.id, { percentage: 5 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: null, percentage: 5 });
    requests[1].monthly_salary = 5000000;
    expect(await issue()).toMatchObject({ monthly_salary: 5000000, technical_bonus: 250000 });
    expect(request.monthly_salary).toBe(2000000);
  });

  it.each([{}, { amount: 20, percentage: 1 }, { amount: -1 }, { amount: 0 }, { amount: 1.2 },
    { amount: 2000001 }, { amount: 1 }, { amount: '1e4' }, { percentage: '5%' },
    { percentage: 101 }, { percentage: 0 }, { percentage: 0.001 }])('rechaza %j sin escribir', async input => {
    const { service, repo } = fixture();
    await expect(service.upsertTechnicalBonusAssignment({ category, idNumber, ...input })).rejects.toThrow();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('no altera el registro si falta salario válido o contrato activo', async () => {
    const { service, request, rows } = fixture();
    const saved = await service.upsertTechnicalBonusAssignment({ category, idNumber, percentage: 12 });
    request.monthly_salary = 0;
    await expect(service.updateTechnicalBonusAssignment(saved.id, { amount: 10000 })).rejects.toThrow('salario');
    request.status = 'I';
    await expect(service.updateTechnicalBonusAssignment(saved.id, { amount: 10000 })).rejects.toThrow('activo');
    expect(rows[0]).toMatchObject({ amount: null, percentage: 12 });
  });

  it('guarda las ocho primas fijas, alerta en las filas 3 y 9 y permite repetir la carga sin duplicar', async () => {
    const { service, request, rows, repo } = fixture();
    const category = 'EVALUACION_NO_FACTOR_SALARIAL';
    const file = Array.from({ length: 8 }, (_, index) => ({
      rowNumber: index + 2, idNumber: String(1000 + index), fullName: request.full_name,
      amount: index === 1 ? 1395052 : index === 7 ? 1318959 : 2000000,
    }));
    const people = file.map(row => ({
      ...request, id: 'req-' + row.rowNumber, id_number: row.idNumber,
      monthly_salary: row.rowNumber === 3 ? 1000000 : row.rowNumber === 9 ? 0 : 2000000,
      status: row.rowNumber === 9 ? 'I' : 'A',
    }));
    jest.spyOn(service as any, 'findLocalRequestsByDocument').mockImplementation(async document =>
      people.filter(person => person.id_number === document));
    for (const row of file.filter(row => row.rowNumber !== 3 && row.rowNumber !== 9)) {
      rows.push({ category, id_number: row.idNumber, full_name: row.fullName, percentage: 20 });
    }

    for (const created of [2, 0]) {
      const result = await service.bulkUpsertTechnicalBonusAssignments({ category, rows: file });
      expect(result.summary).toMatchObject({ total: 8, success: 8, created, updated: 8 - created, failed: 0 });
      expect(result.results.filter(item => item.warning)).toMatchObject([
        { rowNumber: 3, status: 'success', action: created ? 'created' : 'updated', amount: 1395052,
          warning: 'El valor de la prima supera el 100 % del salario mensual.' },
        { rowNumber: 9, status: 'success', action: created ? 'created' : 'updated', amount: 1318959,
          warning: 'No se encontró un contrato activo para calcular la prima.' },
      ]);
      expect(rows).toHaveLength(8);
      for (const row of file) {
        expect(rows).toContainEqual(expect.objectContaining({
          category, id_number: row.idNumber, request_id: 'req-' + row.rowNumber, amount: row.amount, percentage: null,
        }));
      }
    }
    expect(repo.save).toHaveBeenCalledTimes(16);
  });

  it('conserva los bloqueos de identidad, salario inválido, redondeo y porcentaje sin contrato', async () => {
    const { service, request, repo } = fixture();
    const send = (input: { amount?: number; percentage?: number }, fullName = request.full_name) =>
      service.bulkUpsertTechnicalBonusAssignments({ category, rows: [{ idNumber, fullName, ...input }] });
    request.monthly_salary = 0;
    expect((await send({ amount: 10000 })).results[0].message).toContain('salario mensual válido');
    request.monthly_salary = 2000000;
    expect((await send({ amount: 1 })).results[0].message).toContain('redondear');
    expect((await send({ amount: 3000000 }, 'Persona Diferente')).results[0].message).toContain('no coincide');
    const wrongDocument = await service.bulkUpsertTechnicalBonusAssignments({
      category, rows: [{ idNumber: '444', fullName: request.full_name, amount: 3000000 }],
    });
    expect(wrongDocument.results[0].message).toContain('no coincide');
    request.status = 'I';
    expect((await send({ amount: 10000 }, 'Persona Diferente')).results[0].message).toContain('no coincide');
    expect((await send({ percentage: 30 })).results[0].status).toBe('error');
    await expect(service.upsertTechnicalBonusAssignment({ category, idNumber, amount: 10000 })).rejects.toThrow('activo');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('sin historial laboral guarda los datos del Excel y protege la identidad al actualizar', async () => {
    const { service, requests, rows } = fixture();
    requests.length = 0;
    service['requestRepo'].findOne = jest.fn().mockResolvedValue(null);
    const fullName = 'Persona sin Historial';
    const send = (amount: number, name = fullName) => service.bulkUpsertTechnicalBonusAssignments({
      category, rows: [{ rowNumber: 9, idNumber, fullName: name, amount }],
    });
    const warning = 'No se encontró un contrato activo para calcular la prima.';
    expect((await send(1318959)).results[0]).toMatchObject({
      status: 'success', action: 'created', warning, amount: 1318959, percentage: null,
    });
    expect(rows).toEqual([expect.objectContaining({
      id_number: idNumber, full_name: fullName, request_id: null, amount: 1318959, percentage: null,
    })]);
    expect((await send(1320000)).results[0]).toMatchObject({ status: 'success', action: 'updated', warning });
    expect((await send(200000, 'Otra Persona')).results[0].message).toContain('no coincide');
    const percentage = await service.bulkUpsertTechnicalBonusAssignments({
      category, rows: [{ idNumber, fullName, percentage: 20 }],
    });
    expect(percentage.results[0].status).toBe('error');
    await expect(service.upsertTechnicalBonusAssignment({ category, idNumber, amount: 50000 })).rejects.toThrow('activo');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ full_name: fullName, amount: 1320000, percentage: null });
  });

  it('no confirma la alerta si falla la escritura del monto fijo', async () => {
    const { service, request, repo } = fixture();
    repo.save.mockRejectedValueOnce(new Error('error de escritura'));
    const result = await service.bulkUpsertTechnicalBonusAssignments({ category, rows: [
      { idNumber, fullName: request.full_name, amount: request.monthly_salary + 1 },
    ] });
    expect(result.summary).toMatchObject({ success: 0, failed: 1, created: 0, updated: 0 });
    expect(result.results[0]).toMatchObject({ status: 'error', unconfirmed: true });
    expect(result.results[0].warning).toBeUndefined();
  });

  it('procesa la carga mixta por documento y reporta errores por fila', async () => {
    const { service, request, rows } = fixture();
    const fullName = 'PRUEBA Pérsona';
    (service as any).requestRepo.findOne.mockResolvedValue({ ...request, id_number: '222' });
    jest.spyOn(service as any, 'findLocalRequestsByDocument').mockImplementation(async document =>
      document === '666' ? [] : [{ ...request, id_number: document }]);
    const result = await service.bulkUpsertTechnicalBonusAssignments({ category, rows: [
      { idNumber, fullName, amount: 200000 }, { idNumber: '222', fullName, percentage: '12,5' },
      { idNumber: '555', fullName, percentage: 30 }, { idNumber: '333', fullName, amount: 3, percentage: 4 },
      { idNumber: '444', fullName, rowNumber: 10, amount: 9000000 },
      { idNumber: '666', fullName, rowNumber: 11, amount: 1318959 },
      { idNumber: '777', fullName, rowNumber: 12, amount: -1 },
    ] });
    expect(result.summary).toMatchObject({ success: 4, failed: 3, created: 4 });
    expect(result.results[0]).toMatchObject({ amount: 200000, percentage: 10 });
    expect(result.results[1]).toMatchObject({ amount: null, percentage: 12.5 });
    expect(result.results.filter(row => row.warning).map(row => row.rowNumber)).toEqual([10, 11]);
    expect(result.results.filter(row => row.status === 'error').map(row => row.id_number)).toEqual(['555', '333', '777']);
    expect(rows.map(row => row.id_number)).toEqual([idNumber, '222', '444', '666']);
  });

  it('rechaza todas las apariciones del documento duplicado antes de consultar o guardar', async () => {
    const { service, repo } = fixture();
    const row = { idNumber, fullName: 'Persona Prueba' };
    const result = await service.bulkUpsertTechnicalBonusAssignments({ category, rows: [
      { ...row, rowNumber: 4, percentage: 10 }, { ...row, rowNumber: 29, amount: 300000 },
    ] });
    expect(result.summary.failed).toBe(2);
    for (const item of result.results) expect(item.message).toContain('4, 29');
    expect(service['syncTechnicalBonusPersonFromOracle']).not.toHaveBeenCalled();
    expect(repo.save).not.toHaveBeenCalled();
  });

  it.each([
    { fullName: '' }, { fullName: 'Otro Nombre' }, { fullName: 'Persona 5' },
    { fullName: '...' }, { idNumber: '0' }, { idNumber: 'CC12345678' }, { idNumber: '1.234' },
    { amount: 99000 }, { percentage: -10 }, { percentage: '4%' },
  ])('impide que el envío directo guarde datos inválidos %j', async override => {
    const { service, repo } = fixture();
    const result = await service.bulkUpsertTechnicalBonusAssignments({ category, rows: [
      { idNumber, fullName: 'Persona Prueba', percentage: 10, ...override },
    ] });
    expect(result.results[0]).toMatchObject({ status: 'error', rowNumber: 2 });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('no expone detalles de errores internos ni sobrescribe un registro con otro nombre', async () => {
    const { service, repo, rows } = fixture();
    await service.upsertTechnicalBonusAssignment({ category, idNumber, percentage: 15 });
    const result = await service.bulkUpsertTechnicalBonusAssignments({ category, rows: [
      { idNumber, fullName: 'Persona Diferente', amount: 40000 },
    ] });
    expect(result.results[0].message).toContain('no coincide');
    expect(rows[0].percentage).toBe(15);
    repo.save.mockRejectedValueOnce(new Error('private database details'));
    const failed = await service.bulkUpsertTechnicalBonusAssignments({ category, rows: [
      { idNumber, fullName: 'Persona Prueba', amount: 40000 },
    ] });
    expect(failed.results[0].status).toBe('error');
    expect(failed.results[0].message).not.toContain('private');
  });
});
