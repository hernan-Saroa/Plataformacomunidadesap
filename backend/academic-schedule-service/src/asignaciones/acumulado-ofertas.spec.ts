import { AcumuladoService, consumoPorPeriodo } from './acumulado.service';

describe('EFDS-1375: acumulado real del servicio entre ofertas', () => {
  it('suma por oferta, incluye varios grupos y refleja un retiro sin conservar un total anterior', async () => {
    const grupos = [
      { idPeriodo: 'semestre', periodo: '2050-2', tipoOferta: 'periodo_regular', horas: 20 },
      { idPeriodo: 'semestre', periodo: '2050-2', tipoOferta: 'periodo_regular', horas: 30 },
      { idPeriodo: 'semestre', periodo: '2050-2', tipoOferta: 'creditos_virtual', horas: 40 },
    ];
    const fuente: any = { query: jest.fn().mockResolvedValue([
      { id_docente: 'docente', nombre: 'Sintético', vinculacion: 'Carrera', horas_asignables: 800 },
    ]) };
    const docencia: any = { porGrupo: jest.fn().mockImplementation(async () => [...grupos]) };
    const servicio = new AcumuladoService(fuente, docencia);
    const inicial = await servicio.consumo('QA', 'token-prueba');
    expect(inicial.totalAsignado).toBe(90);
    expect(inicial.porOferta.map(o => o.horas).sort((a, b) => a - b)).toEqual([40, 50]);
    expect(docencia.porGrupo).toHaveBeenCalledWith('docente', 'Carrera', 'token-prueba');
    grupos.pop();
    const posterior = await servicio.consumo('QA', 'token-prueba');
    expect(posterior.totalAsignado).toBe(50);
    expect(posterior.disponible).toBe(750);
  });
});

describe('EFDS-1375: consumo por periodo frente al tope (lo que muestra el Portal Docente)', () => {
  it('regular y virtual del mismo periodo suman juntas; otro semestre e interperiodo van aparte', () => {
    const periodos = consumoPorPeriodo([
      { idPeriodo: '10', periodo: '2050-1', tipoOferta: 'periodo_regular', horas: 200 },
      { idPeriodo: '10', periodo: '2050-1', tipoOferta: 'creditos_virtual', horas: 150 },
      { idPeriodo: '12', periodo: '2050-2', tipoOferta: 'periodo_regular', horas: 100 },
      { idPeriodo: '11', periodo: '2050-I', tipoOferta: 'interperiodo', horas: 30 },
    ], 304);
    expect(periodos.map((p) => [p.periodo, p.horas, p.excedido])).toEqual([
      ['2050-1', 350, true], ['2050-2', 100, false], ['2050-I', 30, false],
    ]);
    expect(periodos[0]).toMatchObject({ disponible: -46, tope: 304 });
    expect(periodos[0].ofertas).toHaveLength(2);
  });
  it('la suma de semestres distintos no excede el tope de ninguno', () => {
    const periodos = consumoPorPeriodo([
      { idPeriodo: '1', periodo: '2050-1', tipoOferta: 'periodo_regular', horas: 250 },
      { idPeriodo: '2', periodo: '2050-2', tipoOferta: 'periodo_regular', horas: 250 },
    ], 304);
    expect(periodos.every((p) => !p.excedido)).toBe(true);
  });
  it('sin docencia: sin periodos', () => expect(consumoPorPeriodo([], 304)).toEqual([]));
});
