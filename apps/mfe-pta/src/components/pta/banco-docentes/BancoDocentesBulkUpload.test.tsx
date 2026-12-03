import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BancoDocentesBulkUpload } from './BancoDocentesBulkUpload';
import { bulkUploadBancoDocentes, getRundConvocatorias } from '../../../services/api/ptaApi';
import { downloadBancoDocentesTemplate } from '../../../utils/bancoDocentesExcel';
import { downloadRundBulkErrorReport } from '../../../utils/rundBulkErrorReport';
import * as XLSX from 'xlsx';

vi.mock('../../../services/api/ptaApi', () => ({ getRundConvocatorias: vi.fn().mockResolvedValue([]), bulkUploadBancoDocentes: vi.fn() }));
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

  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledWith(file, true, false, '2026-1', undefined));
  const importar = await screen.findByRole('button', { name: /Importar ahora/ });
  fireEvent.click(importar);

  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-1', undefined));
  await waitFor(() => expect(props.onSuccess).toHaveBeenCalled());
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
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledWith(file, true, false, '2026-2', 'Convocatoria Pública 2026'));
  fireEvent.click(await screen.findByRole('button', { name: 'Asociar a convocatoria' }));
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, false, '2026-2', 'Convocatoria Pública 2026'));
  expect(getRundConvocatorias).toHaveBeenCalledWith('2026-2');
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
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenCalledWith(file, true, false, '2026-2', undefined));
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Nueva convocatoria' } });
  fireEvent.click(await screen.findByRole('button', { name: 'Importar ahora (1)' }));
  await waitFor(() => expect(bulkUploadBancoDocentes).toHaveBeenLastCalledWith(file, false, true, '2026-2', 'Nueva convocatoria'));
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
});

it('RUND-003: si el perfil no trae títulos reconocibles lo dice', async () => {
  await subir({ filasSinTitulosEnPerfil: 1 });
  expect(screen.getByRole('note').textContent).toContain('sin títulos reconocibles');
});

it('RUND-003: sin nada que informar no aparece el aviso', async () => {
  await subir({});
  expect(screen.queryByRole('note')).toBeNull();
});
