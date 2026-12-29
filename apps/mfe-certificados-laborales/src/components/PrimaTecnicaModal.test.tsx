import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { certificadosService } from '../../services/api/certificados.service';
import { PrimaTecnicaModal } from './PrimaTecnicaModal';
import { crearPlantillaPrima, leerPlantillaPrima, leerPrima, validarFilasPrima } from './primaTecnicaEntrada';

vi.mock('../../services/api/certificados.service', () => ({ certificadosService: { laborales: {
  listarCategoriasPrimaTecnica: vi.fn(), listarPrimaTecnica: vi.fn(),
  obtenerPlantillaPrimaTecnica: vi.fn(), guardarPrimaTecnica: vi.fn(),
  actualizarPrimaTecnica: vi.fn(), buscarCandidatosPrimaTecnica: vi.fn(),
  cargarPrimaTecnicaMasiva: vi.fn(),
} } }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() } }));
const api = certificadosService.laborales;
const record = { id: '1', category: 'DIRECTIVOS', full_name: 'Persona Prueba', id_number: '123',
  request_id: 'req', percentage: 50, created_at: '', updated_at: '' };
const save = (book: XLSX.WorkBook, bookType: 'xls' | 'xlsx' = 'xlsx') =>
  XLSX.write(book, { type: 'array', bookType });
const workbook = () => crearPlantillaPrima(XLSX);
const fill = (book: XLSX.WorkBook, rows: unknown[][]) =>
  XLSX.utils.sheet_add_aoa(book.Sheets.prima_tecnica, rows, { origin: 'A2' });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.listarCategoriasPrimaTecnica).mockResolvedValue([]);
  vi.mocked(api.listarPrimaTecnica).mockImplementation(async category => category === record.category ? [record] : []);
  vi.mocked(api.obtenerPlantillaPrimaTecnica).mockResolvedValue({ template_text: '' } as any);
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('Prima técnica individual', () => {
  it('limpia el dato al cambiar de modo y envía solo el monto de la persona editada', async () => {
    vi.mocked(api.actualizarPrimaTecnica).mockResolvedValue({ ...record, amount: 200000, percentage: 10, action: 'updated' });
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    fireEvent.click(await screen.findByText('Editar prima'));
    expect(screen.getByDisplayValue('50')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Valor en pesos' }));
    const field = screen.getByLabelText('Valor de la prima en pesos') as HTMLInputElement;
    expect(field.value).toBe('');
    fireEvent.change(field, { target: { value: '$ 200.000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.actualizarPrimaTecnica).toHaveBeenCalledWith('1', { amount: 200000 }));
  });

  it('permite volver a porcentaje aunque sea igual al equivalente del monto anterior', async () => {
    const fixed = { ...record, amount: 200000, percentage: 10 };
    vi.mocked(api.listarPrimaTecnica).mockResolvedValue([fixed]);
    vi.mocked(api.actualizarPrimaTecnica).mockResolvedValue({ ...record, percentage: 10, action: 'updated' });
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    fireEvent.click(await screen.findByText('Editar prima'));
    expect(screen.getByDisplayValue('200.000')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Porcentaje'));
    fireEvent.change(screen.getByLabelText('Porcentaje de la prima'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.actualizarPrimaTecnica).toHaveBeenCalledWith('1', { percentage: 10 }));
  });

  it('al cambiar de 30 % a valor fijo muestra solo el monto en el registro y la confirmación', async () => {
    const fixed = { ...record, amount: 100000, percentage: 10 };
    let updated = false;
    vi.mocked(api.listarPrimaTecnica).mockImplementation(async category =>
      category === record.category ? [updated ? fixed : { ...record, percentage: 30 }] : []);
    vi.mocked(api.actualizarPrimaTecnica).mockImplementation(async () => {
      updated = true;
      return { ...fixed, action: 'updated' as const };
    });
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    expect(await screen.findByText('30%')).toBeTruthy();
    fireEvent.click(screen.getByText('Editar prima'));
    fireEvent.click(screen.getByLabelText('Valor en pesos'));
    fireEvent.change(screen.getByLabelText('Valor de la prima en pesos'), { target: { value: '100.000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Valor fijo · $100.000')).toBeTruthy();
    expect(screen.queryByText(/10%|30%/)).toBeNull();
    expect(api.actualizarPrimaTecnica).toHaveBeenCalledWith('1', { amount: 100000 });
    expect(toast.success).toHaveBeenCalledWith('Prima actualizada · Valor fijo · $100.000');
  });

  it('separa los totales por modalidad y excluye el porcentaje derivado de las primas fijas', async () => {
    vi.mocked(api.listarPrimaTecnica).mockImplementation(async category => [
      category === record.category ? { ...record, amount: 100000, percentage: 10 }
        : { ...record, id: '2', category, percentage: 30 },
    ]);
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    await screen.findByText('Valor fijo · $100.000');
    fireEvent.click(screen.getByRole('button', { name: 'Consultar prima' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Consulta de primas' }));
    fireEvent.change(dialog.getByLabelText('Nombre, documento o prima'), { target: { value: '123' } });
    fireEvent.click(await dialog.findByText(record.full_name));
    expect(await dialog.findByText('Valor fijo · $100.000')).toBeTruthy();
    expect(dialog.getByText('$100.000')).toBeTruthy();
    expect(dialog.getAllByText('30%')).toHaveLength(2);
    expect(dialog.queryByText(/10%|40%/)).toBeNull();
  });

  it('crea por documento sin enviar un salario ni un porcentaje desde el navegador', async () => {
    const candidate = { requestId: 'r2', fullName: 'Otra Persona', idNumber: '222', status: 'A' };
    vi.mocked(api.buscarCandidatosPrimaTecnica).mockResolvedValue([candidate]);
    vi.mocked(api.guardarPrimaTecnica).mockResolvedValue({ ...record, amount: 200000, percentage: 10, action: 'created' });
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    fireEvent.change(await screen.findByPlaceholderText(/Escribe nombre o número de identificación/), { target: { value: '222' } });
    fireEvent.click(await screen.findByText('Otra Persona'));
    fireEvent.click(screen.getByRole('radio', { name: 'Valor en pesos' }));
    fireEvent.change(screen.getByLabelText('Valor de la prima en pesos'), { target: { value: '200000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Agregar' }));
    expect(api.guardarPrimaTecnica).toHaveBeenCalledWith({
      category: 'DIRECTIVOS', requestId: 'r2', fullName: 'Otra Persona', idNumber: '222', amount: 200000,
    });
  });

  it.each(['-5', '12.34', '1e4', '12..000', '200%', '0', '1.234.56', ''])('rechaza pesos inválidos %s', text => {
    expect(leerPrima({ mode: 'amount', text })).toBeNull();
  });
});

describe('Navegación de primas', () => {
  it('muestra una sola ventana y conserva la búsqueda al volver de la consulta', async () => {
    const onClose = vi.fn();
    render(<PrimaTecnicaModal isOpen onClose={onClose} />);
    const trigger = await screen.findByRole('button', { name: 'Consultar prima' });
    const search = screen.getByPlaceholderText(/Escribe nombre o número de identificación/);
    fireEvent.change(search, { target: { value: '12' } });
    fireEvent.click(trigger);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    const field = screen.getByLabelText('Nombre, documento o prima');
    fireEvent.change(field, { target: { value: '123' } });
    const dialog = screen.getByRole('dialog', { name: 'Consulta de primas' });
    await waitFor(() => expect(dialog.textContent).toContain(record.full_name));
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByDisplayValue('12')).toBe(search);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('avisa de un archivo inválido sin habilitar el envío y permite volver a la gestión', async () => {
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    const trigger = await screen.findByRole('button', { name: 'Carga masiva' });
    fireEvent.click(trigger);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByText(/Cargar 0 registros/)).toBeNull();
    expect(screen.getByText('numero_porcentajePrima')).toBeTruthy();
    expect(screen.getByText('valor_primaEnPesos')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Archivo de primas'), {
      target: { files: [{ name: 'primas.csv' }] },
    });
    const error = await screen.findByRole('alert');
    expect(error.textContent).toContain('primas.csv');
    expect(error.textContent).toContain('Excel válido');
    expect(screen.getByRole('button', { name: 'Seleccionar archivo' })).toBeTruthy();
    expect(api.cargarPrimaTecnicaMasiva).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Volver a primas' }));
    expect(document.activeElement).toBe(trigger);
    expect(screen.getByRole('dialog', { name: 'Prima técnica y/o coordinación' })).toBeTruthy();
  });
});

describe('Excel de primas', () => {
  it.each(['xls', 'xlsx'] as const)('rechaza %s de más de 20 MB antes de leerlo y admite el límite exacto', async type => {
    const book = workbook();
    fill(book, [['Ana', '123', 50]]);
    const arrayBuffer = vi.fn(async () => save(book, type));
    const limit = 20 * 1024 * 1024;
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carga masiva' }));
    expect(screen.getByText('20 MB')).toBeTruthy();
    const pick = (size: number) => fireEvent.change(screen.getByLabelText('Archivo de primas'), {
      target: { files: [{ name: `primas.${type}`, size, arrayBuffer }] },
    });
    pick(limit + 1);
    expect((await screen.findByRole('alert')).textContent).toContain('supera el límite de 20 MB');
    expect(arrayBuffer).not.toHaveBeenCalled();
    pick(limit);
    expect(await screen.findByText('Válidas (1)')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(arrayBuffer).toHaveBeenCalledTimes(1);
    expect(api.cargarPrimaTecnicaMasiva).not.toHaveBeenCalled();
  });

  it('muestra los mismos encabezados de prima en la plantilla y los ejemplos', () => {
    const book = XLSX.read(save(workbook()), { type: 'array' });
    const headers = ['nombre_completo', 'numero_documento', 'numero_porcentajePrima', 'valor_primaEnPesos'];
    const rows = (sheet: string) => XLSX.utils.sheet_to_json(book.Sheets[sheet], { header: 1 });
    expect(rows('prima_tecnica')).toEqual([headers]);
    expect(rows('Ejemplos')).toContainEqual(headers);
  });

  it.each(['xls', 'xlsx'] as const)('lee también las cuatro columnas anteriores en %s', type => {
    const book = workbook();
    book.Sheets.prima_tecnica = XLSX.utils.aoa_to_sheet([
      ['nombre_completo', 'numero_documento', 'numero_primaTecnica', 'valor_pesos'],
      ['Ana', '111', 50], ['Juan', '222', '', 200000],
    ]);
    expect(validarFilasPrima(leerPlantillaPrima(XLSX, save(book, type)))).toMatchObject([
      { input: { percentage: 50 }, isValid: true },
      { input: { amount: 200000 }, isValid: true },
    ]);
  });

  it.each(['numero_primaTecnica', 'valor_pesos'])('detecta duplicados al añadir la columna anterior %s', label => {
    const book = workbook();
    XLSX.utils.sheet_add_aoa(book.Sheets.prima_tecnica, [[label]], { origin: 'E1' });
    expect(() => leerPlantillaPrima(XLSX, save(book))).toThrow('Columna duplicada');
  });

  it('separa los ejemplos y permite filas mixtas con validación individual', () => {
    const book = workbook();
    expect(() => leerPlantillaPrima(XLSX, save(book))).toThrow('filas');
    fill(book, [['Ana', '001', 25], ['Otra', '002', '', '200.000'], ['Dos', '003', 5, 300],
      ['Vacía', '004'], ['Duplicada', '002', 15], ['Formato', '005', '', 0.5], ['Decimal', '006', '', 1.234]]);
    book.Sheets.prima_tecnica.D7.z = '0%';
    const rows = validarFilasPrima(leerPlantillaPrima(XLSX, save(book)));
    expect(rows.map(row => row.isValid)).toEqual([true, false, false, false, false, false, false]);
    expect(rows[1].errors.join(' ')).toContain('3, 6');
    expect(rows[0]).toMatchObject({ rowNumber: 2, idNumber: '001', input: { percentage: 25 } });
    expect(rows[1].input).toEqual({ amount: 200000 });
  });

  it.each(['xls', 'xlsx'] as const)('acepta la plantilla anterior en %s', type => {
    const book = workbook();
    book.Sheets.prima_tecnica = XLSX.utils.aoa_to_sheet([
      ['nombre_completo', 'numero_documento', 'numero_primaTecnica'], ['Ana', '123', '12,5'],
    ]);
    expect(validarFilasPrima(leerPlantillaPrima(XLSX, save(book, type)))[0]).toMatchObject({
      input: { percentage: 12.5 }, isValid: true,
    });
  });

  it('muestra 1000 errores sin permitir el envío y reinicia los filtros al cambiar el archivo', async () => {
    const invalid = workbook();
    fill(invalid, Array.from({ length: 1000 }, (_, i) => ['Persona', String(i + 1), 25, 50000]));
    const valid = workbook();
    fill(valid, [['Persona', '123', 50]]);
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carga masiva' }));
    const pick = (book: XLSX.WorkBook) => fireEvent.change(screen.getByLabelText('Archivo de primas'), {
      target: { files: [{ name: 'primas.xlsx', arrayBuffer: async () => save(book) }] },
    });
    pick(invalid);
    fireEvent.click(await screen.findByText('Por revisar (1000)', {}, { timeout: 5000 }));
    expect((screen.getByText('Sin filas válidas').closest('button') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Página del reporte'), { target: { value: '20' } });
    expect(screen.getByText('1001')).toBeTruthy();
    pick(valid);
    expect(await screen.findByText('Válidas (1)')).toBeTruthy();
    expect(screen.getByText('1–1 de 1')).toBeTruthy();
    expect(screen.queryByLabelText('Página del reporte')).toBeNull();
    expect(api.cargarPrimaTecnicaMasiva).not.toHaveBeenCalled();
  }, 15000);

  it('permite revisar las 1000 filas, buscar por fila y filtrar antes y después del envío', async () => {
    const book = workbook();
    fill(book, Array.from({ length: 1000 }, (_, i) => [
      'María López', String(100001 + i), i % 10 === 0 ? 101 : i % 2 ? 25 : '', i % 2 || i % 10 === 0 ? '' : 200000,
    ]));
    const upload = vi.mocked(api.cargarPrimaTecnicaMasiva);
    upload.mockImplementation(async ({ rows, category }) => {
      const results = rows.map(row => row.rowNumber === 3
        ? { rowNumber: 3, status: 'error' as const, message: 'Sin contrato activo.' }
        : { rowNumber: row.rowNumber!, id_number: row.idNumber, status: 'success' as const,
            action: 'updated' as const, message: 'Actualizada' });
      const failed = results.filter(row => row.status === 'error').length;
      return { category, results, summary: { total: results.length, updated: results.length - failed,
        created: 0, success: results.length - failed, failed } };
    });
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carga masiva' }));
    fireEvent.change(screen.getByLabelText('Archivo de primas'), {
      target: { files: [{ name: 'mil.xlsx', arrayBuffer: async () => save(book) }] },
    });
    expect(await screen.findByText('Todas (1000)', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText('Válidas (900)')).toBeTruthy();
    const tableRows = () => document.querySelectorAll('.prima-dialog__preview tbody tr');
    expect(tableRows()).toHaveLength(50);
    const selector = screen.getByLabelText('Página del reporte') as HTMLSelectElement;
    expect(selector.options).toHaveLength(20);
    expect(selector.value).toBe('1');
    const first = screen.getByLabelText('Primera página') as HTMLButtonElement;
    const previous = screen.getByLabelText('Página anterior') as HTMLButtonElement;
    const next = screen.getByLabelText('Página siguiente') as HTMLButtonElement;
    const last = screen.getByLabelText('Última página') as HTMLButtonElement;
    expect(first.disabled && previous.disabled).toBe(true);
    fireEvent.click(next);
    expect(screen.getByText('51–100 de 1000')).toBeTruthy();
    expect(screen.getByText('100051')).toBeTruthy();
    expect(screen.queryByText('100050')).toBeNull();
    fireEvent.click(previous);
    expect(selector.value).toBe('1');
    fireEvent.click(last);
    expect(next.disabled && last.disabled).toBe(true);
    expect(screen.getByText('951–1000 de 1000')).toBeTruthy();
    expect(screen.getByText('101000')).toBeTruthy();
    fireEvent.click(first);
    expect(selector.value).toBe('1');
    fireEvent.change(selector, { target: { value: '10' } });
    expect(screen.getByText('451–500 de 1000')).toBeTruthy();
    fireEvent.click(screen.getByText('Por revisar (100)'));
    expect(screen.getByText('1–50 de 100')).toBeTruthy();
    expect(selector.options).toHaveLength(2);
    fireEvent.click(screen.getByText('Válidas (900)'));
    const search = screen.getByLabelText(/Buscar en el reporte/);
    fireEvent.change(search, { target: { value: 'lopez' } });
    expect(screen.getByText('1–50 de 900')).toBeTruthy();
    fireEvent.change(search, { target: { value: '#1001' } });
    expect(screen.getByText('1–1 de 1')).toBeTruthy();
    expect(screen.getByText('101000')).toBeTruthy();
    fireEvent.click(screen.getByText('Cargar 900 registros'));
    expect(await screen.findByText('Guardadas (899)')).toBeTruthy();
    expect(upload).toHaveBeenCalledTimes(45);
    const sent = upload.mock.calls.flatMap(([payload]) => payload.rows);
    expect(new Set(sent.map(row => row.idNumber)).size).toBe(900);
    expect(sent.every(row => (row.rowNumber! - 2) % 10 !== 0)).toBe(true);
    expect(screen.getByText('Por revisar (101)').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Sin contrato activo.')).toBeTruthy();
    expect(tableRows()).toHaveLength(50);
    fireEvent.click(screen.getByLabelText('Última página'));
    expect(screen.getByText('101–101 de 101')).toBeTruthy();
    expect(tableRows()).toHaveLength(1);
    fireEvent.click(screen.getByText('Guardadas (899)'));
    expect(screen.getByText('1–50 de 899')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Buscar en el reporte/), { target: { value: '101000' } });
    expect(screen.getByText('1001')).toBeTruthy();
    expect(screen.getByText('Actualizada', { selector: 'strong' })).toBeTruthy();
    expect(screen.queryByText('Sin contrato activo.')).toBeNull();
  }, 15000);

  it('distingue las primas guardadas con alerta sin pedir que se corrijan o reenvíen', async () => {
    const salary = 'El valor de la prima supera el 100 % del salario mensual.';
    const contract = 'No se encontró un contrato activo para calcular la prima.';
    vi.mocked(api.cargarPrimaTecnicaMasiva).mockResolvedValue({
      category: 'DIRECTIVOS', results: [
        { rowNumber: 2, status: 'success', action: 'updated', message: 'Actualizada' },
        { rowNumber: 3, status: 'success', action: 'created', amount: 1395052, message: 'Creada', warning: salary },
        { rowNumber: 4, status: 'success', action: 'updated', amount: 1318959, message: 'Actualizada', warning: contract },
      ], summary: { total: 3, success: 3, failed: 0, created: 1, updated: 2 },
    });
    const book = workbook();
    fill(book, [['Camila', '101', 15], ['Ana', '102', '', 1395052], ['Carlos', '103', '', 1318959]]);
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Carga masiva' }));
    fireEvent.change(screen.getByLabelText('Archivo de primas'), {
      target: { files: [{ name: 'alertas.xlsx', arrayBuffer: async () => save(book) }] },
    });
    const submit = await screen.findByText('Cargar 3 registros');
    expect(screen.getByText(/Los valores fijos se guardarán con alerta/)).toBeTruthy();
    expect(api.cargarPrimaTecnicaMasiva).not.toHaveBeenCalled();
    fireEvent.click(submit);
    expect(await screen.findByText('Guardadas (3)')).toBeTruthy();
    expect(screen.getByText(/Creadas: 1 · Actualizadas: 2 · Omitidas: 0 · Rechazadas: 0 · Guardadas con alerta: 2/)).toBeTruthy();
    expect((screen.getByText('Por revisar (0)') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText(/Corrige y vuelve a enviar/)).toBeNull();
    expect(screen.getByText('Descargar observaciones')).toBeTruthy();
    fireEvent.click(screen.getByText('Con alerta (2)'));
    expect(screen.queryByText('Camila')).toBeNull();
    expect(screen.getAllByText('Alerta')).toHaveLength(2);
    expect(screen.getByText(salary).closest('tr')?.textContent).toContain('Creada');
    expect(screen.getByText(contract).closest('tr')?.textContent).toContain('Actualizada');
    fireEvent.click(screen.getByText('Guardadas (3)'));
    expect(screen.getByText('Camila')).toBeTruthy();
    expect(screen.getAllByText('Alerta')).toHaveLength(2);
  });

  it('envía solo las filas válidas y separa las alertas guardadas de los errores pendientes', async () => {
    vi.mocked(api.cargarPrimaTecnicaMasiva).mockResolvedValue({
      category: 'DIRECTIVOS', results: [
        { rowNumber: 2, status: 'success', id_number: '111', action: 'created', message: 'Creada' },
        { rowNumber: 4, status: 'error', id_number: '222', message: 'El nombre no coincide.' },
        { rowNumber: 5, status: 'success', id_number: '444', action: 'updated', amount: 1318959,
          message: 'Actualizada', warning: 'No se encontró un contrato activo para calcular la prima.' },
      ], summary: { total: 3, success: 2, failed: 1, created: 1, updated: 1 },
    });
    const book = workbook();
    fill(book, [['Ana', '111', 25], ['Inválida', '333', 5, 300], ['Otra', '222', '', 200000], ['Luis', '444', '', 1318959]]);
    render(<PrimaTecnicaModal isOpen onClose={vi.fn()} />);
    const open = await screen.findByRole('button', { name: 'Carga masiva' });
    fireEvent.click(open);
    await screen.findByText('Seleccionar archivo');
    fireEvent.change(document.querySelector('input[type=file]')!, {
      target: { files: [{ name: 'primas.xlsx', arrayBuffer: async () => save(book) }] },
    });
    const submit = await screen.findByText(/Cargar 3 registro/);
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Vista previa y validación del archivo' }));
    expect(api.cargarPrimaTecnicaMasiva).not.toHaveBeenCalled();
    fireEvent.click(submit);
    expect(api.cargarPrimaTecnicaMasiva).toHaveBeenCalledWith({ category: 'DIRECTIVOS', rows: [
      { rowNumber: 2, idNumber: '111', fullName: 'Ana', percentage: 25 },
      { rowNumber: 4, idNumber: '222', fullName: 'Otra', amount: 200000 },
      { rowNumber: 5, idNumber: '444', fullName: 'Luis', amount: 1318959 },
    ] });
    expect(await screen.findByText('Resultado de la carga masiva')).toBeTruthy();
    expect(screen.getByText('El nombre no coincide.')).toBeTruthy();
    expect(screen.getByText('Omitida')).toBeTruthy();
    expect(screen.getByText('Rechazada')).toBeTruthy();
    expect(screen.getByText('Por revisar (2)')).toBeTruthy();
    expect(screen.getByText('Guardadas (2)')).toBeTruthy();
    expect(screen.queryByText('Luis')).toBeNull();
    fireEvent.click(screen.getByText('Con alerta (1)'));
    expect(screen.getByText('Luis')).toBeTruthy();
    expect(screen.queryByText('Rechazada')).toBeNull();
    expect(screen.queryByText('Omitida')).toBeNull();
    const processed = await screen.findByText('Envío finalizado');
    expect((processed.closest('button') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Todas (4)'));
    expect(screen.getByText('Creada', { selector: 'strong' })).toBeTruthy();
  });
});
