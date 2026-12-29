import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BancoDocentesBulkUpload } from './BancoDocentesBulkUpload';
import { bulkUploadBancoDocentes, consultarCargaRund, getRundConvocatorias } from '../../../services/api/ptaApi';
import { downloadBancoDocentesTemplate } from '../../../utils/bancoDocentesExcel';
import { downloadRundBulkErrorReport } from '../../../utils/rundBulkErrorReport';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';

vi.mock('../../../services/api/ptaApi', () => ({ getRundConvocatorias: vi.fn().mockResolvedValue([]), bulkUploadBancoDocentes: vi.fn(), consultarCargaRund: vi.fn() }));
vi.mock('../../../utils/bancoDocentesExcel', () => ({ downloadBancoDocentesTemplate: vi.fn() }));
vi.mock('../../../utils/rundBulkErrorReport', () => ({ downloadRundBulkErrorReport: vi.fn().mockReturnValue(true) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
// These cases verify import requests; animation scheduling belongs to browser checks.
vi.mock('motion/react', async () => {
  const React = await import('react');
  return {
    AnimatePresence: ({ children }: any) => children,
    motion: { div: ({ initial, animate, exit, transition, children, ...props }: any) => React.createElement('div', props, children) },
  };
});

const props = { onBack: vi.fn(), onSuccess: vi.fn() };
const archivo = () => new File(['x'], 'CargaDocentes_RUND_2026-1.xlsx', {
  type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
});

beforeEach(() => {
  vi.mocked(downloadBancoDocentesTemplate).mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it('al volver recupera el recibo tras un 504 y conserva el resumen sin importar dos veces', async () => {
  const key = 'rund:importacion:persona:2026-1';
  sessionStorage.setItem(key, 'operacion');
  vi.mocked(consultarCargaRund)
    .mockResolvedValueOnce({ success: false, data: null, tipo: 'PENDIENTE', error: '504 Gateway Time-out' })
    .mockResolvedValueOnce({ success: true, data: { total: 1881, created: 1880, updated: 1, errors: 0, results: [] } });
  render(<BancoDocentesBulkUpload {...props} actorId="persona" periodoSeleccionado="2026-1" />);
  expect(await screen.findByText(/Problema de conexión/)).toBeTruthy();
  expect(screen.queryByText('Error de validación')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Consultar estado' }));
  expect(await screen.findByText('Resultado de la importación')).toBeTruthy();
  expect(screen.getByText('1880')).toBeTruthy();
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(bulkUploadBancoDocentes).not.toHaveBeenCalled();
});

it('informa los problemas de estructura del archivo como validación', async () => {
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValueOnce({ success: false, data: null, tipo: 'VALIDACION', error: 'Falta la columna Documento.' });
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [archivo()] } });
  expect(await screen.findByText('Error de validación')).toBeTruthy();
  expect(screen.getByText('Falta la columna Documento.')).toBeTruthy();
});

it('descarga la plantilla con el período seleccionado', () => {
  render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  fireEvent.click(screen.getByRole('button', { name: /Descargar Plantilla Excel/ }));
  expect(downloadBancoDocentesTemplate).toHaveBeenCalledWith('2026-1');
});

it('si el período seleccionado no es AAAA-1/2 deja que la plantilla use el período vigente', () => {
  render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="Todos" />);
  fireEvent.click(screen.getByRole('button', { name: /Descargar Plantilla Excel/ }));
  expect(downloadBancoDocentesTemplate).toHaveBeenCalledWith(undefined);
});

it('las instrucciones describen el formato oficial de una sola hoja', () => {
  render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  expect(screen.getByText(/Hoja CARGA_DOCENTES con las 38 columnas oficiales/)).toBeTruthy();
  expect(screen.queryByText(/dos hojas/)).toBeNull();
});

it('al subir el archivo lo valida en modo previsualización con el período y luego importa los válidos', async () => {
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({
    success: true,
    data: {
      total: 3, created: 2, updated: 0, unchanged: 0, errors: 1, results: [],
      errorDetails: [{ fila: 5, hoja: 'CARGA_DOCENTES', columna: 'TERRITORIAL', message: 'Territorial inválida' }],
    },
  } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });

  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledWith(file, true, false, '2026-1', undefined, expect.objectContaining({ id: expect.any(String) })));
  const importar = await screen.findByRole('button', { name: 'Importar filas válidas (2)' });
  expect(screen.getByText('Se omitirá 1 fila con error.')).toBeTruthy();
  fireEvent.click(importar);

  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-1', undefined, expect.objectContaining({ id: expect.any(String) })));
  await waitFor(() => expect(props.onSuccess).toHaveBeenCalled());
  expect(toast.success).toHaveBeenCalledWith('2 creados · 0 actualizados · 1 fila omitida por error');
});

it.each([1, 0])('omite errores que aparecen al guardar después de una vista previa válida (%s creados)', async (created) => {
  const errors = 2 - created;
  const errorDetails = Array.from({ length: errors }, (_, index) => ({
    fila: index + 5, columna: 'CORREO_INSTITUCIONAL', message: 'El correo ya está asociado a otro registro',
  }));
  vi.mocked(bulkUploadBancoDocentes)
    .mockResolvedValueOnce({ success: true, data: {
      total: 2, created: 2, updated: 0, unchanged: 0, errors: 0, results: [],
    } } as any)
    .mockResolvedValueOnce({ success: true, data: {
      total: 2, created, updated: 0, unchanged: 0, errors, errorDetails, results: [],
    } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Importar ahora' }));

  await screen.findByText('Resultado de la importación');
  expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-2', undefined, expect.objectContaining({ id: expect.any(String) }));
  expect(screen.queryByRole('button', { name: /Importar/ })).toBeNull();
  if (created) {
    expect(props.onSuccess).toHaveBeenCalledOnce();
    expect(toast.success).toHaveBeenCalledWith('1 creado · 0 actualizados · 1 fila omitida por error');
  } else {
    expect(props.onSuccess).not.toHaveBeenCalled();
    expect(toast.success).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Descargar reporte de errores' }));
    expect(downloadRundBulkErrorReport).toHaveBeenCalledWith(errorDetails, file.name);
  }
});

it('rechaza archivos que no sean xlsx, xls o csv sin llamar al backend', () => {
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  const zona = container.querySelector('[class*="border-dashed"]') as HTMLElement | null;
  const pdf = new File(['x'], 'docentes.pdf', { type: 'application/pdf' });
  expect(zona).not.toBeNull();
  fireEvent.drop(zona!, { dataTransfer: { files: [pdf] } });
  expect(bulkUploadBancoDocentes).not.toHaveBeenCalled();
});

it('permite buscar y reutilizar una convocatoria del período y asociar docentes sin cambios', async () => {
  vi.mocked(getRundConvocatorias).mockResolvedValue([{ nombre: 'Convocatoria Pública 2026', clave: 'convocatoria publica 2026' }]);
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({ success: true, data: {
    total: 1, created: 0, updated: 0, unchanged: 1, errors: 0, results: [], errorDetails: [],
  } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  const input = screen.getByRole('combobox', { name: /Convocatoria/ });
  fireEvent.change(input, { target: { value: 'publica' } });
  fireEvent.click(await screen.findByRole('option', { name: 'Convocatoria Pública 2026' }));
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledWith(file, true, false, '2026-2', 'Convocatoria Pública 2026', expect.objectContaining({ id: expect.any(String) })));
  fireEvent.click(await screen.findByRole('button', { name: 'Asociar a convocatoria' }));
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-2', 'Convocatoria Pública 2026', expect.objectContaining({ id: expect.any(String) })));
  expect(getRundConvocatorias).toHaveBeenCalledWith('2026-2');
});

it('ofrece Docencia Histórico en un botón aparte y conserva la selección al importar', async () => {
  vi.mocked(getRundConvocatorias).mockRejectedValue(new Error('Sin conexión'));
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({ success: true, data: {
    total: 1, created: 1, updated: 0, unchanged: 0, errors: 0, results: [], errorDetails: [],
  } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  const historical = screen.getByRole('button', { name: 'Docencia Histórico', pressed: false });
  fireEvent.click(historical);
  expect(screen.getByRole('button', { name: 'Docencia Histórico', pressed: true })).toBe(historical);
  expect((screen.getByRole('combobox', { name: /Convocatoria/ }) as HTMLInputElement).value).toBe('');
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledWith(file, true, false, '2026-2', 'Docencia Histórico', expect.objectContaining({ id: expect.any(String) })));
  fireEvent.click(await screen.findByRole('button', { name: /Importar ahora/ }));
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-2', 'Docencia Histórico', expect.objectContaining({ id: expect.any(String) })));
});

it('mantiene Docencia Histórico fuera de las sugerencias y permite reemplazarla con una opción guardada', async () => {
  vi.mocked(getRundConvocatorias).mockResolvedValue([
    { nombre: 'Docencia Hostorico', clave: 'docencia hostorico' },
    { nombre: 'Docencia Histórico', clave: 'docencia historico' },
    { nombre: 'Nueva convocatoria', clave: 'nueva convocatoria' },
  ]);
  render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  const historical = screen.getByRole('button', { name: 'Docencia Histórico' });
  const input = screen.getByRole('combobox', { name: /Convocatoria/ }) as HTMLInputElement;
  fireEvent.click(historical);
  fireEvent.focus(input);
  const saved = await screen.findByRole('option', { name: 'Nueva convocatoria' });
  expect(screen.getAllByRole('option')).toEqual([saved]);
  fireEvent.click(saved);
  expect(historical.getAttribute('aria-pressed')).toBe('false');
  expect(input.value).toBe('Nueva convocatoria');
  fireEvent.click(historical);
  expect(input.value).toBe('');
  fireEvent.click(historical);
  expect(historical.getAttribute('aria-pressed')).toBe('false');
});

it('desmarca Docencia Histórico al escribir otra convocatoria y la usa al confirmar', async () => {
  vi.mocked(getRundConvocatorias).mockResolvedValue([]);
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({ success: true, data: {
    total: 1, created: 1, updated: 0, unchanged: 0, errors: 0, results: [], errorDetails: [],
  } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  const historical = screen.getByRole('button', { name: 'Docencia Histórico' }) as HTMLButtonElement;
  fireEvent.click(historical);
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  expect(historical.disabled).toBe(true);
  const confirmar = await screen.findByRole('button', { name: /Importar ahora/ });
  expect(historical.disabled).toBe(false);
  fireEvent.change(screen.getByRole('combobox', { name: /Convocatoria/ }), { target: { value: 'Otra convocatoria' } });
  expect(historical.getAttribute('aria-pressed')).toBe('false');
  fireEvent.click(confirmar);
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-2', 'Otra convocatoria', expect.objectContaining({ id: expect.any(String) })));
});

it('limpia la selección histórica al cambiar de período y la deshabilita sin un período válido', async () => {
  vi.mocked(getRundConvocatorias).mockResolvedValue([]);
  const view = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  fireEvent.click(screen.getByRole('button', { name: 'Docencia Histórico', pressed: false }));
  expect(screen.getByRole('button', { name: 'Docencia Histórico', pressed: true })).toBeTruthy();
  view.rerender(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  expect(screen.getByRole('button', { name: 'Docencia Histórico', pressed: false })).toBeTruthy();
  view.rerender(<BancoDocentesBulkUpload {...props} periodoSeleccionado="Todos" />);
  expect((screen.getByRole('button', { name: 'Docencia Histórico' }) as HTMLButtonElement).disabled).toBe(true);
});

it('permite un nombre nuevo aunque fallen las sugerencias y limpia archivo y nombre al cambiar de período', async () => {
  vi.mocked(getRundConvocatorias).mockRejectedValue(new Error('Sin conexión'));
  const view = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  await screen.findByText(/No se cargaron las sugerencias/);
  fireEvent.change(screen.getByRole('combobox', { name: /Convocatoria/ }), { target: { value: 'Convocatoria nueva' } });
  expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('Convocatoria nueva');
  view.rerender(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2025-2" />);
  await waitFor(() => expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe(''));
  await waitFor(() => expect(getRundConvocatorias).toHaveBeenLastCalledWith('2025-2'));
});

it('permite asociar filas sin cambios si se escribe la convocatoria después de validar un archivo con errores', async () => {
  vi.mocked(getRundConvocatorias).mockResolvedValue([]);
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({ success: true, data: {
    total: 2, created: 0, updated: 0, unchanged: 1, errors: 1, results: [],
    errorDetails: [{ fila: 3, columna: 'TERRITORIAL', message: 'Territorial inválida' }],
  } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledWith(file, true, false, '2026-2', undefined, expect.objectContaining({ id: expect.any(String) })));
  const input = screen.getByRole('combobox') as HTMLInputElement;
  await waitFor(() => expect(input.disabled).toBe(false));
  fireEvent.change(input, { target: { value: 'Nueva convocatoria' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Importar filas válidas (1)' }));
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-2', 'Nueva convocatoria', expect.objectContaining({ id: expect.any(String) })));
});

it('HU 1355: con filas rechazadas ofrece descargar el reporte de errores con el nombre del archivo cargado', async () => {
  const errorDetails = [{ fila: 4, columna: 'DOCUMENTO_IDENTIDAD', datoErrado: '12', message: 'La cédula debe tener entre 5 y 20 caracteres.' }];
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({ success: true, data: {
    total: 3, created: 2, updated: 0, unchanged: 0, errors: 1, results: [], errorDetails,
  } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  fireEvent.click(await screen.findByRole('button', { name: /Descargar reporte de errores/ }));
  expect(downloadRundBulkErrorReport).toHaveBeenCalledWith(errorDetails, 'CargaDocentes_RUND_2026-1.xlsx');
});

it('pagina los errores sin perder filas en el reporte de descarga', async () => {
  const errorDetails = Array.from({ length: 1226 }, (_, index) => ({
    fila: index + 3, columna: 'GENERO', message: 'Dato inválido en fila ' + (index + 3),
  }));
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValueOnce({ success: true, data: {
    total: 1881, created: 655, errors: 1226, results: [], errorDetails,
  } });
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  const file = archivo();
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  expect(await screen.findByText('Dato inválido en fila 3')).toBeTruthy();
  expect(screen.queryByText('Dato inválido en fila 103')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Errores siguientes' }));
  expect(screen.getByText('Dato inválido en fila 103')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Descargar reporte de errores' }));
  expect(downloadRundBulkErrorReport).toHaveBeenCalledWith(errorDetails, file.name);
});

it('HU 1355: sin errores no aparece el botón del reporte', async () => {
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({ success: true, data: {
    total: 2, created: 2, updated: 0, unchanged: 0, errors: 0, results: [], errorDetails: [],
  } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [archivo()] } });
  await screen.findByRole('button', { name: /Importar ahora/ });
  expect(screen.queryByRole('button', { name: /Descargar reporte de errores/ })).toBeNull();
});

it('muestra cómo quedarán la dedicación, las horas PTA y la clase antes de confirmar', async () => {
  await subir({
    results: [{ action: 'update', sourceRowNumber: 5, fullName: 'Docente Uno', dedicacion: 'Hora Cátedra',
      horasProgramables: 0, claseDocente: 'CATEDRA' }],
  });
  const row = screen.getByText('Docente Uno').closest('tr');
  expect(row?.textContent).toContain('Hora Cátedra0Cátedra');
  expect(props.onSuccess).not.toHaveBeenCalled();
});

it('prepara solo géneros de ejemplo y exige revalidar antes de confirmar la importación', async () => {
  const book = XLSX.utils.book_new();
  const rows = [['DOCUMENTO_IDENTIDAD', 'GENERO', 'FECHA_NACIMIENTO'],
    ['0012345', 'Ejemplo Masculino', 36526], ['0023456', 'Femenino'], ['0034567', 'Ejemplo Femenino'], ['0045678', 'Por validar']];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet.C2.z = 'yyyy-mm-dd';
  XLSX.utils.book_append_sheet(book, sheet, 'CARGA_DOCENTES');
  const buffer = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  const file = archivo();
  Object.defineProperty(file, 'arrayBuffer', { value: async () => buffer });
  const errorDetails = [2, 4, 5].map(fila => ({
    fila, hoja: 'CARGA_DOCENTES', columna: 'GENERO', datoErrado: rows[fila - 1][1], message: 'Revise el género',
  }));
  vi.mocked(bulkUploadBancoDocentes)
    .mockResolvedValueOnce({ success: true, data: { total: 4, created: 1, errors: 3, errorDetails } } as any)
    .mockResolvedValueOnce({ success: true, data: { total: 4, created: 3, errors: 1, errorDetails: errorDetails.slice(2) } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-1" />);
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  expect(await screen.findByText(/texto de ejemplo en 2 filas/)).toBeTruthy();
  const prepare = screen.getByRole('button', { name: 'Preparar correcciones de género' });
  const partial = screen.getByRole('button', { name: /Importar filas válidas/ }) as HTMLButtonElement;
  fireEvent.click(prepare);
  expect(partial.disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Descartar cambios' }));
  expect(partial.disabled).toBe(false);
  fireEvent.click(prepare);
  expect(bulkUploadBancoDocentes).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Validar cambios' }));
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledTimes(2));
  const [corrected, dryRun] = vi.mocked(bulkUploadBancoDocentes).mock.calls[1];
  expect(dryRun).toBe(true);
  expect(props.onSuccess).not.toHaveBeenCalled();
  const bytes = await new Promise<ArrayBuffer>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(corrected as File);
  });
  const output = XLSX.read(bytes, { type: 'array' }).Sheets.CARGA_DOCENTES;
  expect([output.B2.v, output.B3.v, output.B4.v, output.B5.v]).toEqual(['Masculino', 'Femenino', 'Femenino', 'Por validar']);
  expect(output.A2.v).toBe('0012345');
  expect(output.C2.w).toBe('2000-01-01');
  expect(XLSX.read(buffer, { type: 'array' }).Sheets.CARGA_DOCENTES.B2.v).toBe('Ejemplo Masculino');
});

it('corrige en el CSV la fila indicada, conserva las demás y revalida como XLSX', async () => {
  vi.mocked(bulkUploadBancoDocentes)
    .mockResolvedValueOnce({ success: true, data: {
      total: 2, created: 0, updated: 0, unchanged: 1, errors: 1, results: [],
      errorDetails: [{ fila: 4, hoja: 'Sheet1', columna: 'HORAS_PTA', datoErrado: 'error', valorEsperado: 'Número entero', message: 'Horas inválidas' }],
    } } as any)
    .mockResolvedValueOnce({ success: true, data: { total: 2, created: 1, errors: 0, results: [] } } as any);
  const csv = 'Documento,Nombre,Vinculacion,Horas Programables\n00010203040501234567,Uno,Ocasional,720\n\n1020304051,Dos,Visitante,error';
  const file = new File([csv], 'Docentes.csv', { type: 'text/csv' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(csv).buffer });
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Corregir inline' }));
  fireEvent.change(screen.getByPlaceholderText('Número entero'), { target: { value: '0' } });
  fireEvent.click(screen.getByRole('button', { name: 'Re-validar' }));
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledTimes(2));
  const [corrected, dryRun] = vi.mocked(bulkUploadBancoDocentes).mock.calls[1];
  expect(dryRun).toBe(true);
  expect((corrected as File).name).toBe('Docentes.xlsx');
  const buffer = await new Promise<ArrayBuffer>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.readAsArrayBuffer(corrected as File);
  });
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  expect(sheet.A2.v).toBe('00010203040501234567');
  expect(sheet.D2.v).toBe('720');
  expect(sheet.D3).toBeUndefined();
  expect(sheet.D4.v).toBe('0');
});

const subir = async (data: object) => {
  vi.mocked(bulkUploadBancoDocentes).mockResolvedValue({ success: true, data: { total: 1, created: 0, updated: 1, unchanged: 0, errors: 0, results: [], errorDetails: [], ...data } } as any);
  const { container } = render(<BancoDocentesBulkUpload {...props} periodoSeleccionado="2026-2" />);
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [archivo()] } });
  await screen.findByText('Total Registros');
};

it('RUND-003: plantilla cuyo perfil ya coincide con las columnas de título muestra el aviso en vez de callar', async () => {
  await subir({ titulosReconocidos: 3, titulosDeducidos: 0, titulosSinClasificar: 0 });
  const nota = screen.getByRole('note').textContent;
  expect(nota).toContain('3 títulos reconocidos');
  expect(nota).toContain('No hay títulos adicionales nuevos por registrar');
});

it('RUND-003: perfil con títulos nuevos informa cuántos se registran y lista lo no clasificado con su fila', async () => {
  await subir({
    titulosReconocidos: 4, titulosDeducidos: 3, titulosSinClasificar: 1,
    results: [{ sourceRowNumber: 3, fullName: 'DOCENTE UNO', action: 'update', titulosSinClasificar: ['Posgrado en Cultura de la Paz'] }],
  });
  expect(screen.getByRole('note').textContent).toContain('3 se registrarán como información adicional');
  expect(screen.getByRole('listitem').textContent).toBe('Fila 3 · DOCENTE UNO: Posgrado en Cultura de la Paz');
});

it('RUND-003: si todas las filas tienen errores avisa que no se analizaron sus títulos', async () => {
  await subir({ total: 1, updated: 0, errors: 1, errorDetails: [{ fila: 3, columna: 'INICIO_VINCULACION', message: 'Campo obligatorio vacío: INICIO_VINCULACION' }] });
  expect(screen.getByRole('note').textContent).toContain('1 fila con errores no se analizó');
  expect(screen.getByText('No hay filas válidas para importar')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Importar/ })).toBeNull();
});

it('RUND-003: si el perfil no trae títulos reconocibles lo dice', async () => {
  await subir({ filasSinTitulosEnPerfil: 1 });
  expect(screen.getByRole('note').textContent).toContain('sin títulos reconocibles');
});

it('RUND-003: sin nada que informar no aparece el aviso', async () => {
  await subir({});
  expect(screen.queryByRole('note')).toBeNull();
});
