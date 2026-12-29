import { describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { certificadosService } from '../../services/api/certificados.service';
import { crearPlantillaPrima, leerPlantillaPrima, validarFilasPrima } from './primaTecnicaEntrada';
import { detallePrimas, enviarPrimas, libroReportePrimas } from './primaTecnicaCarga';

vi.mock('../../services/api/certificados.service', () => ({
  certificadosService: { laborales: { cargarPrimaTecnicaMasiva: vi.fn() } },
}));
const api = vi.mocked(certificadosService.laborales.cargarPrimaTecnicaMasiva);
const read = (book: XLSX.WorkBook) => leerPlantillaPrima(XLSX, XLSX.write(book, { type: 'array', bookType: 'xlsx' }));
const prepare = (data: unknown[][]) => {
  const book = crearPlantillaPrima(XLSX);
  XLSX.utils.sheet_add_aoa(book.Sheets.prima_tecnica, data, { origin: 'A2' });
  return book;
};
const sample = (n: number) => Array.from({ length: n }, (_, i) => ['Persona Prueba', String(i + 1), 25]);

describe('Validación del archivo de primas', () => {
  it('no acepta un archivo vacío, texto renombrado ni un Excel dañado', () => {
    for (const bytes of [[], [65,66], [80,75,3,4,255]]) {
      expect(() => leerPlantillaPrima(XLSX, new Uint8Array(bytes).buffer)).toThrow();
    }
  });

  it('identifica columnas faltantes o repetidas por su nombre', () => {
    const book = prepare(sample(1));
    book.Sheets.prima_tecnica.A1.v = 'error';
    expect(() => read(book)).toThrow('nombre_completo');
    book.Sheets.prima_tecnica.A1.v = 'cédula';
    expect(() => read(book)).toThrow('duplicada');
  });

  it('elige la hoja de datos aunque se reordenen las hojas y conserva las filas y los ceros', () => {
    const book = prepare([[], ['María José', 123, '12,25'], [], ['José', '00456', '', 200000]]);
    book.SheetNames.reverse();
    book.Sheets.prima_tecnica.B3.z = '000000';
    const rows = validarFilasPrima(read(book));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ idNumber: '000123', rowNumber: 3, input: { percentage: 12.25 }, isValid: true });
    expect(rows[1]).toMatchObject({ idNumber: '00456', rowNumber: 5, input: { amount: 200000 }, isValid: true });
  });

  it('no interpreta fórmulas, fechas, errores, porcentajes formateados o documentos imprecisos como números válidos', () => {
    const book = prepare(sample(8));
    const sheet = book.Sheets.prima_tecnica;
    sheet.C2.f = '10+15';
    sheet.D3 = { t: 'n', f: '1+2' };
    sheet.C4 = { t: 'd', v: new Date(2025, 3, 3) };
    sheet.C5 = { t: 'e', v: 7 };
    sheet.C6.z = '0%';
    sheet.B7 = { t: 'n', v: 1234567890123456 };
    sheet.C8 = { t: 'b', v: true };
    sheet.E9 = { t: 's', v: 'fuera de la plantilla' };
    sheet['!ref'] = 'A1:E9';
    const rows = validarFilasPrima(read(book));
    expect(rows.map(r => r.isValid)).toEqual(Array(8).fill(false));
    expect(rows[0].errors.join(' ')).toContain('C2');
    expect(rows[1].errors.join(' ')).toContain('D3');
    expect(rows[7].errors.join(' ')).toContain('columna E');
  });

  it('señala todos los problemas de una fila y conserva el detalle en el reporte', () => {
    const rows = validarFilasPrima(read(prepare([['...', '0', '30%', -10], ['Persona', '001', 10]])));
    expect(rows[0].errors.length).toBe(5);
    const book = libroReportePrimas(XLSX, detallePrimas(rows, null), 'observaciones');
    expect(book.Sheets.Observaciones.A2.v).toBe(2);
    expect(book.Sheets.Observaciones.G2.v).toContain('documento');
    expect(book.Sheets.Observaciones.A3).toBeUndefined();
  });

  it('acepta 1000 filas y rechaza 1001 sin cortar datos', () => {
    expect(read(prepare(sample(1000)))).toHaveLength(1000);
    expect(() => read(prepare(sample(1001)))).toThrow('1000');
  }, 15000);
});

describe('Confirmaciones de carga', () => {
  it('separa una alerta confirmada de un rechazo, una omisión y una confirmación con monto distinto', async () => {
    const rows = validarFilasPrima(read(prepare([
      ['Ana', '001', '', '$ 1.395.052'],
      ['Eva', '002', '', 200000],
      ['Luis', '003', 101],
      ['Juan', '004', '', 1318959],
      ['Leo', '005', 25],
    ])));
    const warning = 'El valor de la prima supera el 100 % del salario mensual.';
    api.mockReset().mockResolvedValueOnce({
      category: 'DIRECTIVOS', summary: { total: 4, success: 3, failed: 1, created: 2, updated: 1 },
      results: [
        { rowNumber: 2, status: 'success', action: 'created', amount: 1395052, warning, message: 'Creada' },
        { rowNumber: 3, status: 'error', message: 'El nombre no coincide.' },
        { rowNumber: 5, status: 'success', action: 'updated', amount: 1318958, warning, message: 'Actualizada' },
        { rowNumber: 6, status: 'success', action: 'created', percentage: 25, message: 'Creada' },
      ],
    });
    const sent = await enviarPrimas('DIRECTIVOS', rows.filter(row => row.isValid), vi.fn(), () => true);
    const detail = detallePrimas(rows, sent);
    expect(api).toHaveBeenCalledTimes(1);
    expect(detail.map(row => row.estado)).toEqual(['Creada', 'Rechazada', 'Omitida', 'Sin confirmar', 'Creada']);
    expect(detail.filter(row => row.conAlerta).map(row => row.rowNumber)).toEqual([2]);
    expect(detail.filter(row => row.revisar).map(row => row.rowNumber)).toEqual([3, 4, 5]);
    const sheet = libroReportePrimas(XLSX, detail, 'observaciones').Sheets.Observaciones;
    expect(sheet['!ref']).toBe('A1:G5');
    expect(sheet.G2.v).toBe('Alerta: ' + warning);
    expect(sheet.G3.v).toBe('El nombre no coincide.');
    expect(sheet.F4.v).toBe('Omitida');
    expect(sheet.F5.v).toBe('Sin confirmar');
    expect(sheet.G5.v).not.toContain('Alerta');
  });

  it.each([{ unconfirmed: true, amount: 1318959 }, {}, { amount: null }])(
    'no cuenta una alerta sin confirmación del valor fijo %j', async response => {
      const rows = validarFilasPrima(read(prepare([['Ana', '001', '', 1318959]])));
      api.mockReset().mockResolvedValueOnce({
        category: 'DIRECTIVOS', summary: { total: 1, success: 1, failed: 0, created: 1, updated: 0 },
        results: [{ rowNumber: 2, status: 'success', action: 'created', message: 'Creada',
          warning: 'No se encontró un contrato activo para calcular la prima.', ...response }],
      });
      const detail = detallePrimas(rows, await enviarPrimas('DIRECTIVOS', rows, vi.fn(), () => true));
      expect(detail[0]).toMatchObject({ estado: 'Sin confirmar', conAlerta: false, revisar: true });
      expect(api).toHaveBeenCalledTimes(1);
    },
  );

  it('conserva las alertas de las filas 3 y 9 en los dos Excel sin marcarlas como pendientes', async () => {
    const data: unknown[][] = sample(8);
    data[1] = ['Ana Prueba', '002', '', 1395052];
    data[7] = ['Juan Ejemplo', '008', '', 1318959];
    const rows = validarFilasPrima(read(prepare(data)));
    const salary = 'El valor de la prima supera el 100 % del salario mensual.';
    const contract = 'No se encontró un contrato activo para calcular la prima.';
    api.mockReset().mockImplementationOnce(async ({ category, rows }) => ({
      category, summary: { total: 8, created: 1, updated: 7, success: 8, failed: 0 },
      results: rows.map(row => ({
        rowNumber: row.rowNumber!, status: 'success' as const, id_number: row.idNumber, amount: Number(row.amount) || null,
        action: row.rowNumber === 3 ? 'created' as const : 'updated' as const, message: 'Guardada',
        warning: row.rowNumber === 3 ? salary : row.rowNumber === 9 ? contract : undefined,
      })).reverse(),
    }));
    const detail = detallePrimas(rows, await enviarPrimas('DIRECTIVOS', rows, vi.fn(), () => true));
    expect(detail.filter(row => row.revisar)).toHaveLength(0);
    expect(detail.filter(row => row.conAlerta).map(row => row.rowNumber)).toEqual([3, 9]);
    for (const scope of ['completo', 'observaciones'] as const) {
      const report = libroReportePrimas(XLSX, detail, scope);
      const book = XLSX.read(XLSX.write(report, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
      const output = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]], { header: 1 }).slice(1);
      expect(output).toHaveLength(scope === 'completo' ? 8 : 2);
      expect(output.filter(row => row[0] === 3 || row[0] === 9)).toEqual([
        [3, 'Ana Prueba', '002', '', '1395052', 'Creada', 'Alerta: ' + salary],
        [9, 'Juan Ejemplo', '008', '', '1318959', 'Actualizada', 'Alerta: ' + contract],
      ]);
    }
  });

  it('muestra en el reporte y en Excel solo la modalidad que se asignó', async () => {
    const rows = validarFilasPrima(read(prepare([['Ana', '111', '', 100000], ['Carlos', '222', 30]])));
    api.mockReset().mockResolvedValueOnce({ category: 'DIRECTIVOS', results: [
      { rowNumber: 2, status: 'success', action: 'created', amount: 100000, percentage: 10, message: 'Creada' },
      { rowNumber: 3, status: 'success', action: 'updated', percentage: 30, message: 'Actualizada' },
    ], summary: { total: 2, created: 1, updated: 1, success: 2, failed: 0 } });
    const results = await enviarPrimas('DIRECTIVOS', rows, vi.fn(), () => true);
    const detail = detallePrimas(rows, results);
    expect(detail[0].mensajes).toEqual(['Valor fijo · $100.000']);
    expect(detail[1].mensajes).toEqual(['30%']);
    const sheet = libroReportePrimas(XLSX, detail, 'completo').Sheets.Reporte;
    expect(sheet.D2.v).toBe('');
    expect(sheet.G2.v).toBe('Valor fijo · $100.000');
    expect(sheet.G3.v).toBe('30%');
  });

  it('procesa 1000 filas en 50 lotes y conserva todas las confirmaciones en el Excel', async () => {
    api.mockReset().mockImplementation(async ({ category, rows }) => ({
      category, results: rows.map(row => ({
        rowNumber: row.rowNumber!, id_number: row.idNumber, status: 'success' as const,
        action: 'created' as const, message: 'Guardada',
      })).reverse(),
      summary: { total: rows.length, created: rows.length, updated: 0, success: rows.length, failed: 0 },
    }));
    const rows = validarFilasPrima(read(prepare(sample(1000))));
    const progress = vi.fn();
    const result = await enviarPrimas('DIRECTIVOS', rows, progress, () => true);
    expect(api).toHaveBeenCalledTimes(50);
    expect(progress.mock.calls.flat()).toEqual(Array.from({ length: 50 }, (_, i) => 20 * (i + 1)));
    const detail = detallePrimas(rows, result);
    expect(detail.every(row => !row.revisar && row.estado === 'Creada')).toBe(true);
    const report = libroReportePrimas(XLSX, detail, 'completo');
    const saved = XLSX.write(report, { type: 'array', bookType: 'xlsx' });
    const sheet = XLSX.read(saved, { type: 'array' }).Sheets.Reporte;
    expect(sheet['!ref']).toBe('A1:G1001');
    expect(sheet.A1001.v).toBe(1001);
    expect(sheet.C1001.v).toBe('1000');
    expect(sheet.F1001.v).toBe('Creada');
  }, 15000);

  it('una fila sin confirmación no se cuenta como guardada y se incluye en observaciones', () => {
    const rows = validarFilasPrima(read(prepare(sample(2))));
    const detail = detallePrimas(rows, new Map([[2, { estado: 'Creada', mensaje: 'Guardada' }]]));
    expect(detail[1]).toMatchObject({ estado: 'Sin confirmar', revisar: true });
    const errors = libroReportePrimas(XLSX, detail, 'observaciones').Sheets.Observaciones;
    expect(errors.A2.v).toBe(3);
    expect(errors.A3).toBeUndefined();
  });

  it('conserva los resultados anteriores y distingue un lote sin respuesta de uno no enviado', async () => {
    api.mockReset().mockImplementationOnce(async ({ rows, category }) => ({
      category, results: rows.map(row => ({
        rowNumber: row.rowNumber!, status: 'success' as const, action: 'updated' as const, message: 'Lista',
      })), summary: { total: rows.length, updated: rows.length, created: 0, success: rows.length, failed: 0 },
    })).mockRejectedValueOnce(new Error('timeout'));
    const rows = validarFilasPrima(read(prepare(sample(45))));
    const results = await enviarPrimas('DIRECTIVOS', rows, vi.fn(), () => true);
    expect(api).toHaveBeenCalledTimes(2);
    expect(results.get(2)?.estado).toBe('Actualizada');
    expect(results.get(22)?.estado).toBe('Sin confirmar');
    expect(results.get(46)?.estado).toBe('No enviada');
    expect(detallePrimas(rows, results).filter(row => row.revisar)).toHaveLength(25);
  });

  it('no muestra éxito ante una respuesta sin confirmación de las filas', async () => {
    api.mockReset().mockResolvedValueOnce({ category: 'DIRECTIVOS', results: [],
      summary: { total: 1, success: 1, created: 1, updated: 0, failed: 0 } });
    const rows = validarFilasPrima(read(prepare(sample(1))));
    const results = await enviarPrimas('DIRECTIVOS', rows, vi.fn(), () => true);
    expect(results.get(2)?.estado).toBe('Sin confirmar');
  });
});
