import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { RundHistoricalFolder } from './RundHistoricalFolder';
import { apiClient } from '../../../../../shell/src/services/api';
import { photoChanged } from '../../../../../shared/profile-photos';

vi.mock('../../../../../shell/src/services/api', () => ({ apiClient: { post: vi.fn(), upload: vi.fn() } }));
vi.mock('../../../../../shared/profile-photos', () => ({ profilePhotoHelp: () => 'Requisitos de la foto', photoChanged: vi.fn() }));

afterEach(() => { cleanup(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function pick(path: string, content: BlobPart) {
  const file = new File([content], path.split('/').at(-1)!);
  Object.defineProperty(file, 'webkitRelativePath', { value: path });
  return file;
}

function dropFiles(files: File[], zone = screen.getByRole('region', { name: 'Carga de carpeta histórica' })
  .querySelector('.rund-historical-folder__header')!) {
  const entries = files.map(file => ({
    isFile: true, fullPath: '/' + file.webkitRelativePath, file: (done: (file: File) => void) => done(file),
  }));
  const readEntries = vi.fn().mockImplementationOnce(done => done(entries)).mockImplementation(done => done([]));
  const folder = { isDirectory: true, createReader: () => ({ readEntries }) };
  fireEvent.drop(zone, { dataTransfer: { items: [{ kind: 'file', webkitGetAsEntry: () => folder }] } });
}

it('abre primero el diálogo de RUND y devuelve el foco al cancelar', async () => {
  const showDirectoryPicker = vi.fn();
  vi.stubGlobal('showDirectoryPicker', showDirectoryPicker);
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  const button = screen.getByRole('button', { name: 'Seleccionar carpeta' });
  fireEvent.click(button);
  const dialog = screen.getByRole('dialog', { name: 'Seleccionar carpeta del docente' });
  expect(within(dialog).getByRole('button', { name: 'Elegir carpeta del docente' })).toBeTruthy();
  expect(showDirectoryPicker).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
  await waitFor(() => expect(document.activeElement).toBe(button));
  expect(apiClient.post).not.toHaveBeenCalled();
});

it('abre el selector al pulsar el recuadro y conserva las subcarpetas hasta confirmar', async () => {
  const file = pick('Entrega/00. Datos básicos/HV.pdf', '%PDF-1.5');
  const directory = {
    name: 'Entrega',
    async *values() {
      yield {
        kind: 'directory', name: '00. Datos básicos',
        async *values() { yield { kind: 'file', name: file.name, getFile: async () => file }; },
      };
    },
  };
  const picker = vi.fn().mockRejectedValueOnce(new DOMException('Cancelado', 'AbortError')).mockResolvedValueOnce(directory);
  vi.stubGlobal('showDirectoryPicker', picker);
  previewDocuments([file]);
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar carpeta' }));
  const dialog = screen.getByRole('dialog', { name: 'Seleccionar carpeta del docente' });
  const choose = within(dialog).getByRole('button', { name: 'Elegir carpeta del docente' }) as HTMLButtonElement;

  fireEvent.click(choose);
  await waitFor(() => expect(choose.disabled).toBe(false));
  expect(within(dialog).queryByRole('alert')).toBeNull();
  expect(apiClient.post).not.toHaveBeenCalled();
  fireEvent.click(choose);
  expect(picker).toHaveBeenNthCalledWith(2, { mode: 'read' });
  expect(await screen.findByRole('button', { name: 'Confirmar carga (1)' })).toBeTruthy();
  expect(apiClient.post).toHaveBeenCalledWith(expect.stringContaining('/vista-previa'), {
    archivos: [{ ruta: file.webkitRelativePath, bytes: file.size }],
  }, { skipErrorToast: true });
  expect(apiClient.upload).not.toHaveBeenCalled();
});

it('abre un selector de carpetas compatible cuando el navegador no ofrece el selector de lectura', async () => {
  vi.stubGlobal('showDirectoryPicker', undefined);
  const file = pick('Entrega/01. Títulos/Pregrado.pdf', '%PDF-1.5');
  previewDocuments([file]);
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar carpeta' }));
  const dialog = screen.getByRole('dialog', { name: 'Seleccionar carpeta del docente' });
  const input = dialog.querySelector<HTMLInputElement>('input[type="file"][webkitdirectory]')!;
  const open = vi.spyOn(input, 'click');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Elegir carpeta del docente' }));
  expect(open).toHaveBeenCalledOnce();
  fireEvent.change(input, { target: { files: [file] } });
  expect(await screen.findByRole('button', { name: 'Confirmar carga (1)' })).toBeTruthy();
  expect(apiClient.upload).not.toHaveBeenCalled();
});

it('lee las subcarpetas desde el diálogo y enfoca la vista previa antes de confirmar el envío', async () => {
  const file = pick('Entrega/00. Datos básicos/HV.pdf', '%PDF-1.5');
  const entry = { isFile: true, fullPath: '/' + file.webkitRelativePath, file: (done: (file: File) => void) => done(file) };
  const directory = (entries: object[]) => ({
    isDirectory: true,
    createReader: () => ({ readEntries: vi.fn().mockImplementationOnce(done => done(entries)).mockImplementation(done => done([])) }),
  });
  previewDocuments([file]);
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar carpeta' }));
  const dialog = screen.getByRole('dialog', { name: 'Seleccionar carpeta del docente' });
  fireEvent.drop(dialog, { dataTransfer: { items: [{ kind: 'file', webkitGetAsEntry: () => directory([directory([entry])]) }] } });
  expect(await screen.findByRole('button', { name: 'Confirmar carga (1)' })).toBeTruthy();
  expect(apiClient.post).toHaveBeenCalledWith(expect.stringContaining('/vista-previa'), {
    archivos: [{ ruta: file.webkitRelativePath, bytes: file.size }],
  }, { skipErrorToast: true });
  expect(apiClient.upload).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog', { name: 'Vista previa por submódulo' })).toBeTruthy();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Vista previa por submódulo' })));
});

it('avisa dentro del diálogo si se suelta un archivo suelto y abre la vista previa al recibir la carpeta', async () => {
  const pdf = pick('Entrega/00. Datos básicos/HV.pdf', '%PDF-1.5');
  previewDocuments([pdf]);
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Seleccionar carpeta' }));
  const dialog = screen.getByRole('dialog', { name: 'Seleccionar carpeta del docente' });
  fireEvent.drop(dialog, { dataTransfer: { items: [{ kind: 'file', webkitGetAsEntry: () => ({ isFile: true }) }] } });
  expect(within(dialog).getByRole('alert').textContent).toContain('Arrastra una sola carpeta');
  expect(apiClient.post).not.toHaveBeenCalled();

  dropFiles([pdf], dialog);
  expect(await screen.findByRole('button', { name: 'Confirmar carga (1)' })).toBeTruthy();
  expect(screen.getByRole('dialog', { name: 'Vista previa por submódulo' })).toBeTruthy();
  expect(apiClient.upload).not.toHaveBeenCalled();
});

it('al arrastrar una carpeta conserva la ruta de todos los archivos aunque lleguen en varios lotes', async () => {
  const files = Array.from({ length: 285 }, (_item, index) => pick(`Copia/00. Datos básicos/Soporte-${index}.pdf`, '%PDF-1.5'));
  const entries = files.map(file => ({ isFile: true, fullPath: '/' + file.webkitRelativePath, file: (done: (file: File) => void) => done(file) }));
  const readEntries = vi.fn()
    .mockImplementationOnce(done => done(entries.slice(0, 100)))
    .mockImplementationOnce(done => done(entries.slice(100, 200)))
    .mockImplementationOnce(done => done(entries.slice(200)))
    .mockImplementation(done => done([]));
  const folder = { isDirectory: true, createReader: () => ({ readEntries }) };
  vi.mocked(apiClient.post).mockResolvedValue(files.map(file => ({
    name: file.name, path: file.webkitRelativePath, block: 'IDENTIDAD', folder: 'Datos básicos', status: 'omitido',
  })));
  const { container } = render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  const zone = container.querySelector('.rund-historical-folder__header')!;
  fireEvent.dragOver(zone, { dataTransfer: { types: ['Files'] } });
  expect(zone.getAttribute('data-dragging')).toBe('true');
  fireEvent.drop(zone, { dataTransfer: { items: [{ kind: 'file', webkitGetAsEntry: () => folder }] } });
  expect(await screen.findByRole('tab', { name: 'Datos básicos (285)' })).toBeTruthy();
  expect(readEntries).toHaveBeenCalledTimes(4);
  expect(apiClient.post).toHaveBeenCalledWith(expect.stringContaining('/vista-previa'), {
    archivos: files.map(file => ({ ruta: file.webkitRelativePath, bytes: file.size })),
  }, { skipErrorToast: true });
  expect(apiClient.upload).not.toHaveBeenCalled();
});

it('no reporta un archivo como cargado si el servidor confirma otro submódulo', async () => {
  const file = pick('Entrega/00/HV.pdf', '%PDF-1.5');
  previewDocuments([file]);
  vi.mocked(apiClient.upload).mockResolvedValueOnce({ ...documentSaved, bloque: 'FORMACION' });
  const onChanged = vi.fn();
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={onChanged} />);
  dropFiles([file]);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar carga (1)' }));
  expect(await screen.findByText('El servidor no confirmó la carga en el submódulo previsto.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Reintentar (1)' })).toBeTruthy();
  expect(onChanged).not.toHaveBeenCalled();
});

it('muestra destinos y errores antes de confirmar, publica la foto por separado, y reintenta solo el archivo fallido', async () => {
  const pdf = pick('MARIA/01. TITULOS/1.1.1_PREGRADO.pdf', '%PDF-1.5');
  const wrong = pick('MARIA/04. INVESTIGACION/Error.pdf', 'contenido incorrecto');
  const photo = pick('MARIA/00. DATOS/FOTO_MARIA.jpeg', new Uint8Array([255, 216, 255, 224]));
  vi.mocked(apiClient.post).mockResolvedValue([
    { name: pdf.name, path: pdf.webkitRelativePath, block: 'FORMACION', folder: 'Títulos de formación', status: 'listo', target: { kind: 'documento', label: 'Pregrado (1)' } },
    { name: wrong.name, path: wrong.webkitRelativePath, block: 'ACADEMICO', folder: 'Experiencia investigativa', status: 'listo', target: { kind: 'documento', label: 'Experiencia investigativa' } },
    { name: photo.name, path: photo.webkitRelativePath, block: 'IDENTIDAD', folder: 'Datos básicos', status: 'listo', target: { kind: 'foto', label: 'Foto de perfil' } },
  ]);
  vi.mocked(apiClient.upload).mockRejectedValueOnce(new Error('Error temporal'))
    .mockResolvedValueOnce({ id: 'foto', destino: 'foto', bloque: 'IDENTIDAD', omitido: false })
    .mockResolvedValueOnce({ id: 'pdf', destino: 'documento', bloque: 'FORMACION', omitido: false });
  const onChanged = vi.fn();
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={onChanged} />);
  dropFiles([pdf, wrong, photo]);

  const confirm = await screen.findByRole('button', { name: 'Confirmar carga (2)' });
  const dialog = screen.getByRole('dialog', { name: 'Vista previa por submódulo' });
  const titles = within(dialog).getByRole('tab', { name: 'Títulos de formación (1)' });
  expect(within(dialog).getByRole('tabpanel', { name: 'Datos básicos (1)' })).toBeTruthy();
  expect(screen.queryByText(pdf.name)).toBeNull();
  fireEvent.mouseDown(titles, { button: 0 });
  expect(within(dialog).getByRole('tabpanel', { name: 'Títulos de formación (1)' })).toBeTruthy();
  expect(screen.getByText('Pregrado (1)')).toBeTruthy();
  expect(screen.getByText(/La foto está lista para publicarse al confirmar/)).toBeTruthy();
  fireEvent.mouseDown(within(dialog).getByRole('tab', { name: 'Experiencia investigativa (1)' }), { button: 0 });
  expect(screen.getByText('El archivo no tiene el formato PDF esperado.')).toBeTruthy();
  expect(apiClient.post).toHaveBeenCalledWith(expect.stringContaining('/doc-1/carpeta-historica/vista-previa'), {
    archivos: [pdf, wrong, photo].map(file => ({ ruta: file.webkitRelativePath, bytes: file.size })),
  }, { skipErrorToast: true });
  expect(apiClient.upload).not.toHaveBeenCalled();

  fireEvent.click(confirm);
  const retry = await screen.findByRole('button', { name: 'Reintentar (1)' });
  expect(screen.getByText('La foto quedó publicada en el perfil.')).toBeTruthy();
  expect(apiClient.upload).toHaveBeenCalledTimes(2);
  expect(photoChanged).toHaveBeenCalledTimes(1);
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Títulos de formación (1)' }), { button: 0 });
  expect(screen.getByText('Error temporal')).toBeTruthy();
  fireEvent.click(retry);
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(2));
  expect(apiClient.upload).toHaveBeenCalledTimes(3);
  expect((vi.mocked(apiClient.upload).mock.calls.at(-1)?.[1] as FormData).get('ruta')).toBe(pdf.webkitRelativePath);
  expect(vi.mocked(apiClient.upload).mock.calls.map(([, body]) => body.get('bloque'))).toEqual(['FORMACION', 'IDENTIDAD', 'FORMACION']);
  expect(screen.queryByRole('button', { name: /Reintentar/ })).toBeNull();
});

it.each([
  { hasPhoto: false, notice: 'No se encontró una foto en Datos básicos.' },
  { hasPhoto: true, notice: 'La foto quedó excluida de la carga. Consulta el motivo en Datos básicos.' },
])('informa el resultado de la foto antes y después de confirmar ($hasPhoto)', async ({ hasPhoto, notice }) => {
  const pdf = pick('Entrega/Datos básicos/HV.pdf', '%PDF-1.5');
  const photo = pick('Entrega/Datos básicos/FOTO.jpg', 'Contenido inválido');
  const selected = hasPhoto ? [pdf, photo] : [pdf];
  vi.mocked(apiClient.post).mockResolvedValue(selected.map(file => ({
    name: file.name, path: file.webkitRelativePath, block: 'IDENTIDAD', folder: 'Datos básicos', status: 'listo',
    target: file === photo ? { kind: 'foto', label: 'Foto de perfil' } : { kind: 'documento', label: 'Hoja de vida' },
  })));
  vi.mocked(apiClient.upload).mockResolvedValue(documentSaved);
  const onChanged = vi.fn();
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={onChanged} />);
  dropFiles(selected);

  const confirm = await screen.findByRole('button', { name: 'Confirmar carga (1)' });
  expect(screen.getByText(notice)).toBeTruthy();
  if (hasPhoto) expect(screen.getByText('El contenido de la foto no coincide con su formato.')).toBeTruthy();
  fireEvent.click(confirm);
  await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  fireEvent.click(await screen.findByRole('button', { name: 'Ver informe de carga' }));
  expect(screen.getByText(notice)).toBeTruthy();
  expect(apiClient.upload).toHaveBeenCalledTimes(1);
  expect(photoChanged).not.toHaveBeenCalled();
});

it('avisa si la publicación quedó sin confirmar y si el reintento encuentra la misma foto publicada', async () => {
  const photo = pick('Entrega/Datos básicos/FOTO.jpeg', new Uint8Array([255, 216, 255, 224]));
  vi.mocked(apiClient.post).mockResolvedValue([
    { name: photo.name, path: photo.webkitRelativePath, block: 'IDENTIDAD', folder: 'Datos básicos', status: 'listo', target: { kind: 'foto', label: 'Foto de perfil' } },
  ]);
  vi.mocked(apiClient.upload).mockRejectedValueOnce(new Error('Se interrumpió la conexión'))
    .mockResolvedValueOnce({ id: 'foto-existente', destino: 'foto', bloque: 'IDENTIDAD', omitido: true });
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  dropFiles([photo]);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar carga (1)' }));

  const retry = await screen.findByRole('button', { name: 'Reintentar (1)' });
  expect(screen.getByText(/El servidor no confirmó la publicación de la foto/)).toBeTruthy();
  expect(screen.getByText('Se interrumpió la conexión')).toBeTruthy();
  expect(photoChanged).not.toHaveBeenCalled();
  fireEvent.click(retry);
  fireEvent.click(await screen.findByRole('button', { name: 'Ver informe de carga' }));
  expect(await screen.findByText('La misma foto ya estaba publicada en el perfil.')).toBeTruthy();
  expect(photoChanged).toHaveBeenCalledTimes(1);
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function previewDocuments(files: File[]) {
  vi.mocked(apiClient.post).mockResolvedValue(files.map(file => ({
    name: file.name, path: file.webkitRelativePath, block: 'IDENTIDAD', folder: 'Datos básicos', status: 'listo',
    target: { kind: 'documento', label: 'Soporte de Datos básicos' },
  })));
}

const documentSaved = { id: 'pdf', destino: 'documento', bloque: 'IDENTIDAD', omitido: false };

it('pondera el avance por tamaño, espera las respuestas y bloquea la selección y la confirmación', async () => {
  const first = pick('Entrega/Datos básicos/Primero.pdf', '%PDF-12345');
  const longName = `${'Certificado de experiencia docente '.repeat(6).trim()}.pdf`;
  const second = pick(`Entrega/Datos básicos/${longName}`, '%PDF-12345'.repeat(3));
  previewDocuments([first, second]);
  const savingFirst = deferred<typeof documentSaved>();
  const savingSecond = deferred<typeof documentSaved>();
  const refresh = deferred<void>();
  const onChanged = vi.fn(() => refresh.promise);
  vi.mocked(apiClient.upload).mockReturnValueOnce(savingFirst.promise).mockReturnValueOnce(savingSecond.promise);
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={onChanged} />);
  const choose = screen.getByRole('button', { name: 'Seleccionar carpeta' }) as HTMLButtonElement;
  const zone = choose.closest('.rund-historical-folder__header')!;
  dropFiles([first, second], zone);
  expect(choose.disabled).toBe(true);
  const confirm = await screen.findByRole('button', { name: 'Confirmar carga (2)' }) as HTMLButtonElement;
  expect(choose.disabled).toBe(false);
  fireEvent.click(confirm);

  const dialog = await screen.findByRole('dialog', { name: 'Cargando carpeta del docente' });
  const progress = within(dialog).getByRole('progressbar', { name: 'Progreso de la carga de la carpeta' }) as HTMLProgressElement;
  expect(document.activeElement).toBe(within(dialog).getByRole('heading', { name: 'Cargando carpeta del docente' }));
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
  expect(progress.value).toBe(0);
  expect(choose.disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Confirmar carga (2)' })).toBeNull();
  dropFiles([second], zone);
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.getByRole('dialog')).toBe(dialog);
  expect(apiClient.post).toHaveBeenCalledTimes(1);
  expect(apiClient.upload).toHaveBeenCalledTimes(1);

  const firstOptions = vi.mocked(apiClient.upload).mock.calls[0][2];
  if (typeof firstOptions !== 'object' || !firstOptions.onProgressDetail) throw new Error('La carga debe informar el avance de la transferencia.');
  expect(firstOptions.timeoutMs).toBe(300_000);
  act(() => firstOptions.onProgressDetail!({ loaded: 50, total: 100, progress: 50 }));
  expect(progress.value).toBe(12);
  act(() => firstOptions.onProgressDetail!({ loaded: 100, total: 100, progress: 100 }));
  expect(progress.value).toBe(25);
  expect(within(dialog).getByText('Esperando confirmación del servidor')).toBeTruthy();
  expect(within(dialog).getByText('0 de 2 archivos procesados')).toBeTruthy();

  await act(async () => savingFirst.resolve(documentSaved));
  expect(within(dialog).getByTitle(longName).textContent).toBe(longName);
  expect(within(dialog).getByText('1 de 2 archivos procesados')).toBeTruthy();
  const secondOptions = vi.mocked(apiClient.upload).mock.calls[1][2];
  if (typeof secondOptions !== 'object' || !secondOptions.onProgressDetail) throw new Error('La carga debe informar el avance de la transferencia.');
  act(() => secondOptions.onProgressDetail!({ loaded: 100, total: 100, progress: 100 }));
  expect(progress.value).toBe(99);
  await act(async () => savingSecond.resolve({ ...documentSaved, id: 'segundo' }));
  expect(progress.value).toBe(100);
  expect(within(dialog).getByText('Actualizando la ficha…')).toBeTruthy();
  expect(choose.disabled).toBe(true);

  await act(async () => refresh.resolve(undefined));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('Carga completada.')).toBeTruthy();
  expect(screen.getByText(/2 archivos cargados/)).toBeTruthy();
  expect(choose.disabled).toBe(false);
  expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
});

it('detiene el lote al terminar el archivo actual y permite continuar con los pendientes', async () => {
  const first = pick('Entrega/Datos básicos/Primero.pdf', '%PDF-1.5');
  const second = pick('Entrega/Datos básicos/Segundo.pdf', '%PDF-1.5');
  previewDocuments([first, second]);
  const savingFirst = deferred<typeof documentSaved>();
  vi.mocked(apiClient.upload).mockReturnValueOnce(savingFirst.promise)
    .mockResolvedValueOnce({ ...documentSaved, id: 'segundo' });
  render(<RundHistoricalFolder docenteId="doc-1" onChanged={vi.fn()} />);
  dropFiles([first, second]);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar carga (2)' }));

  fireEvent.click(await screen.findByRole('button', { name: 'Detener después de este archivo' }));
  expect((screen.getByRole('button', { name: /Se detendrá al terminar este archivo/ }) as HTMLButtonElement).disabled).toBe(true);
  await act(async () => savingFirst.resolve(documentSaved));
  expect(apiClient.upload).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Carga detenida.')).toBeTruthy();
  expect(screen.getByText(/1 archivo cargado · 1 sin enviar/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Continuar carga (1)' }));
  expect(await screen.findByText('Carga completada.')).toBeTruthy();
  expect(screen.getByText(/2 archivos cargados/)).toBeTruthy();
  expect(apiClient.upload).toHaveBeenCalledTimes(2);
  expect(vi.mocked(apiClient.upload).mock.calls[1][1].get('ruta')).toBe(second.webkitRelativePath);
});

it('cancela la petición activa si se desmonta la ficha y no comienza los demás archivos', async () => {
  const files = ['Primero.pdf', 'Segundo.pdf'].map(name => pick(`Entrega/Datos básicos/${name}`, '%PDF-1.5'));
  previewDocuments(files);
  const saving = deferred<typeof documentSaved>();
  vi.mocked(apiClient.upload).mockReturnValueOnce(saving.promise);
  const onChanged = vi.fn();
  const view = render(<RundHistoricalFolder docenteId="doc-1" onChanged={onChanged} />);
  dropFiles(files);
  fireEvent.click(await screen.findByRole('button', { name: 'Confirmar carga (2)' }));
  await screen.findByRole('dialog');
  const options = vi.mocked(apiClient.upload).mock.calls[0][2];
  if (typeof options !== 'object' || !options.signal) throw new Error('La petición debe permitir cancelación al cerrar la ficha.');
  view.unmount();
  expect(options.signal.aborted).toBe(true);
  await act(async () => saving.resolve(documentSaved));
  expect(apiClient.upload).toHaveBeenCalledTimes(1);
  expect(onChanged).not.toHaveBeenCalled();
});
