import { AcumuladoService } from './acumulado.service';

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
