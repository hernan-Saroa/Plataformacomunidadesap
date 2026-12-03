import { useEffect, useRef, useState, type DragEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import * as Tabs from '@radix-ui/react-tabs';
import { Check, CircleAlert, FolderOpen, FolderUp, LoaderCircle } from 'lucide-react';
import { apiClient } from '../../../../../shell/src/services/api';
import { photoChanged, profilePhotoHelp } from '../../../../../shared/profile-photos';
import { RUND_CARPETAS, rundCarpeta } from '../../../utils/rundCarpetas';
import { RUND_MAX_ARCHIVO_BYTES, RUND_MAX_ARCHIVO_MB } from '../../../utils/rundEvidenceRules';
import './RundHistoricalFolder.css';

type Status = 'listo' | 'rechazado' | 'omitido' | 'cargado' | 'error';
type PreviewItem = { path: string; name: string; block?: string; folder?: string; status: Status;
  target?: { kind: 'foto' | 'documento'; label: string }; reason?: string };
type Item = PreviewItem & { file: File };
type FolderFile = { file: File; path: string };
type DirectoryHandle = { kind: 'directory'; name: string; values(): AsyncIterable<DirectoryHandle | FileSystemFileHandle> };
type DirectoryPicker = (options: { mode: 'read' }) => Promise<DirectoryHandle>;
type BatchProgress = {
  total: number;
  processed: number;
  percent: number;
  name: string | null;
  awaitingResponse: boolean;
  failed: number;
};

const UPLOAD_TIMEOUT_MS = 300_000;

const statusLabel: Record<Status, string> = {
  listo: 'Listo', rechazado: 'No se cargará', omitido: 'Ya existente', cargado: 'Cargado', error: 'Error de carga',
};

const photoStatusLabel: Record<Status | 'ausente', string> = {
  ausente: 'No se encontró una foto en Datos básicos.',
  listo: 'La foto está lista para publicarse al confirmar la carga. Si hay una foto publicada, será reemplazada.',
  rechazado: 'La foto quedó excluida de la carga. Consulta el motivo en Datos básicos.',
  omitido: 'La misma foto ya estaba publicada en el perfil.',
  cargado: 'La foto quedó publicada en el perfil.',
  error: 'El servidor no confirmó la publicación de la foto. Puedes reintentar la carga.',
};

async function readSelectedFolder(directory: DirectoryHandle, parent = '', files: FolderFile[] = []): Promise<FolderFile[]> {
  const path = `${parent}${directory.name}/`;
  for await (const entry of directory.values()) {
    if (entry.kind === 'directory') await readSelectedFolder(entry, path, files);
    else files.push({ file: await entry.getFile(), path: path + entry.name });
  }
  return files;
}

async function readDroppedFolder(directory: FileSystemDirectoryEntry, files: FolderFile[] = []): Promise<FolderFile[]> {
  const reader = directory.createReader();
  while (true) {
    // Chromium can return a partial batch. An empty batch marks the end of this directory.
    const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
    if (!entries.length) return files;
    for (const entry of entries) {
      if (entry.isDirectory) {
        await readDroppedFolder(entry as FileSystemDirectoryEntry, files);
      } else if (entry.isFile) {
        const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
        files.push({ file, path: entry.fullPath.slice(1) });
      }
    }
  }
}

function fileHeader(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(file.slice(0, 8));
  });
}

async function verifyFile(item: Item): Promise<Item> {
  if (item.status !== 'listo') return item;
  if (!item.target || !rundCarpeta(item.block)) {
    return { ...item, status: 'rechazado', reason: 'No se identificó el submódulo de destino.' };
  }
  try {
    const header = await fileHeader(item.file);
    if (item.target?.kind === 'foto') {
      const png = [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => header[index] === value);
      const jpeg = [255, 216, 255].every((value, index) => header[index] === value);
      if (!(/\.png$/i.test(item.name) ? png : jpeg)) throw new Error('El contenido de la foto no coincide con su formato.');
      if (typeof createImageBitmap === 'function') {
        const image = await createImageBitmap(item.file);
        const { width, height } = image;
        image.close();
        if (Math.min(width, height) < 200 || Math.max(width, height) > 4096) throw new Error(profilePhotoHelp(RUND_MAX_ARCHIVO_BYTES));
      }
    } else if (String.fromCharCode(...header.slice(0, 5)) !== '%PDF-') {
      throw new Error('El archivo no tiene el formato PDF esperado.');
    }
    return item;
  } catch (error) {
    return { ...item, status: 'rechazado', reason: error instanceof Error && error.message ? error.message : 'No se pudo leer el archivo.' };
  }
}

export function RundHistoricalFolder({ docenteId, onChanged }: { docenteId: string; onChanged: () => void | Promise<void> }) {
  const endpoint = `/pta/api/v1/pta/banco-docentes/${encodeURIComponent(docenteId)}/carpeta-historica`;
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<'preview' | 'upload' | null>(null);
  const [batch, setBatch] = useState<BatchProgress | null>(null);
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'picker' | 'review' | null>(null);
  const [selectedBlock, setSelectedBlock] = useState('');
  const [dragging, setDragging] = useState(false);
  const [photoUrl, setPhotoUrl] = useState('');
  const running = useRef(false);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const previewTitleRef = useRef<HTMLHeadingElement>(null);
  const activeUpload = useRef<{ controller: AbortController; stopping: boolean } | null>(null);
  const uploadTitleRef = useRef<HTMLHeadingElement>(null);
  const reviewTriggerRef = useRef<HTMLButtonElement>(null);
  const uploading = mode === 'upload';
  const choosing = dialog === 'picker';
  const photoItems = items.filter(item => item.target?.kind === 'foto');
  const photo = photoItems.find(item => item.status !== 'rechazado') ?? photoItems[0];
  const photoFile = photo?.status !== 'rechazado' ? photo?.file : undefined;
  const photoStatus = photo?.status ?? 'ausente';

  useEffect(() => () => activeUpload.current?.controller.abort(), []);
  useEffect(() => {
    if (uploading) uploadTitleRef.current?.focus();
    else if (dialog === 'review') previewTitleRef.current?.focus();
  }, [dialog, uploading]);
  useEffect(() => {
    if (mode !== 'upload') return;
    const handleUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [mode]);

  useEffect(() => {
    setPhotoUrl('');
    if (!photoFile || typeof URL.createObjectURL !== 'function') return;
    const url = URL.createObjectURL(photoFile);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photoFile]);

  async function preview(readFiles: () => Promise<FolderFile[] | null>) {
    if (running.current) return;
    running.current = true;
    setError('');
    setMode('preview');
    try {
      const files = await readFiles();
      if (!files) return;
      if (!files.length) throw new Error('La carpeta está vacía. Selecciona una que contenga los soportes.');
      const archivos = files.map(({ file, path }) => ({ ruta: path.normalize('NFC'), bytes: file.size }));
      const plan = await apiClient.post<PreviewItem[]>(`${endpoint}/vista-previa`, { archivos }, { skipErrorToast: true });
      if (!Array.isArray(plan) || plan.length !== files.length || plan.some((item, index) => item?.path !== archivos[index].ruta)) {
        throw new Error('No se pudo verificar el destino de todos los archivos. Vuelve a seleccionar la carpeta.');
      }
      const verified: Item[] = [];
      for (const [index, item] of plan.entries()) {
        verified.push(await verifyFile({ ...item, file: files[index].file }));
      }
      setItems(verified);
      setBatch(null);
      setSelectedBlock('');
      setDialog('review');
    } catch (failure) {
      const message = failure instanceof DOMException
        ? 'No se pudo leer toda la carpeta. Verifica que puedas abrirla y vuelve a intentarlo.'
        : failure instanceof Error ? failure.message : 'No se pudo preparar la vista previa.';
      setError(message);
    } finally {
      setMode(null);
      running.current = false;
    }
  }

  function chooseFolder() {
    if (running.current) return;
    const picker = (window as Window & { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      folderInputRef.current?.click();
      return;
    }
    void preview(async () => {
      let directory: DirectoryHandle;
      try {
        directory = await picker.call(window, { mode: 'read' });
      } catch (failure) {
        if (failure instanceof DOMException && failure.name === 'AbortError') return null;
        throw new Error('No se pudo abrir el selector de carpetas. Vuelve a intentarlo o arrastra la carpeta al recuadro.');
      }
      return readSelectedFolder(directory);
    });
  }

  function dropFolder(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (running.current) return;

    const entries = Array.from(event.dataTransfer.items || [])
      .filter(item => item.kind === 'file')
      .map(item => item.webkitGetAsEntry?.());
    const [directory] = entries;
    if (entries.length !== 1 || !directory?.isDirectory) {
      setError('Arrastra una sola carpeta del docente con sus subcarpetas.');
      return;
    }
    void preview(() => readDroppedFolder(directory as FileSystemDirectoryEntry));
  }

  const dropHandlers = {
    onDragOver(event: DragEvent<HTMLDivElement>) {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = running.current ? 'none' : 'copy';
      if (!running.current) setDragging(true);
    },
    onDragLeave(event: DragEvent<HTMLDivElement>) {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
    },
    onDrop: dropFolder,
  };

  async function upload() {
    if (running.current) return;
    const pending = items.filter(item => item.status === 'listo' || item.status === 'error');
    if (!pending.length) return;
    const operation = { controller: new AbortController(), stopping: false };
    const { signal } = operation.controller;
    activeUpload.current = operation;
    running.current = true;
    setMode('upload'); setError(''); setStopping(false);

    const totalBytes = pending.reduce((total, item) => total + item.file.size, 0);
    let processedBytes = 0;
    let progress: BatchProgress = { total: pending.length, processed: 0, percent: 0, name: null, awaitingResponse: false, failed: 0 };
    const percentBeforeLastResponse = (bytes: number) => Math.min(99, Math.floor(bytes * 100 / totalBytes));

    try {
      for (const item of pending) {
        if (operation.stopping || signal.aborted) break;
        progress = { ...progress, name: item.name, awaitingResponse: false };
        setBatch(progress);
        let result: Item;
        let requestActive = true;
        try {
          const form = new FormData();
          form.append('ruta', item.path);
          form.append('bloque', item.block!);
          form.append('file', item.file);
          const saved = await apiClient.upload<{ id: string; omitido: boolean; destino: 'foto' | 'documento'; bloque: string; message?: string }>(`${endpoint}/archivos`, form, {
            signal,
            timeoutMs: UPLOAD_TIMEOUT_MS,
            onProgressDetail: ({ loaded, total }) => {
              if (!requestActive || signal.aborted || total <= 0) return;
              const fraction = Math.min(1, loaded / total);
              const percent = Math.max(progress.percent, percentBeforeLastResponse(processedBytes + item.file.size * fraction));
              const awaitingResponse = fraction === 1;
              if (percent === progress.percent && awaitingResponse === progress.awaitingResponse) return;
              progress = { ...progress, percent, awaitingResponse };
              setBatch(progress);
            },
          });
          if (signal.aborted) return;
          if (!saved?.id || saved.destino !== item.target?.kind || saved.bloque !== item.block) {
            throw new Error(saved?.message || 'El servidor no confirmó la carga en el submódulo previsto.');
          }
          result = { ...item, status: saved.omitido ? 'omitido' : 'cargado', reason: saved.omitido && saved.destino === 'documento' ? 'El archivo ya estaba cargado.' : undefined };
          if (saved.destino === 'foto') photoChanged();
        } catch (failure) {
          if (signal.aborted) return;
          result = { ...item, status: 'error', reason: failure instanceof Error ? failure.message : 'No se pudo guardar el archivo.' };
        } finally {
          requestActive = false;
        }
        setItems(current => current.map(row => row === item ? result : row));
        processedBytes += item.file.size;
        const processed = progress.processed + 1;
        progress = { ...progress, name: null, awaitingResponse: false, processed,
          percent: processed === progress.total ? 100 : percentBeforeLastResponse(processedBytes),
          failed: progress.failed + Number(result.status === 'error'),
        };
        setBatch(progress);
      }
      if (!signal.aborted && progress.processed > progress.failed) await onChanged();
      if (!signal.aborted && progress.failed === 0 && progress.processed === progress.total) setDialog(null);
    } catch {
      if (!signal.aborted) setError('No se pudo actualizar la ficha. Vuelve a abrirla para consultar los documentos guardados.');
    } finally {
      activeUpload.current = null;
      running.current = false;
      if (!signal.aborted) setMode(null);
    }
  }

  const approved = items.filter(item => item.status === 'listo').length;
  const rejected = items.filter(item => item.status === 'rechazado').length;
  const failed = items.filter(item => item.status === 'error').length;
  const loaded = items.filter(item => item.status === 'cargado').length;
  const existing = items.filter(item => item.status === 'omitido').length;
  const remaining = batch ? batch.total - batch.processed : 0;
  const grouped = new Map<string, Item[]>();
  for (const item of items) {
    const block = rundCarpeta(item.block)?.bloque ?? 'SIN_DESTINO';
    const group = grouped.get(block) || [];
    group.push(item);
    grouped.set(block, group);
  }
  const sections = [...RUND_CARPETAS, { bloque: 'SIN_DESTINO', nombre: 'Sin destino' }]
    .filter(folder => grouped.has(folder.bloque));
  const activeBlock = grouped.has(selectedBlock) ? selectedBlock : sections[0]?.bloque;
  const counts = `${approved} ${approved === 1 ? 'archivo listo' : 'archivos listos'} · ${rejected} con observaciones · ${existing} ${existing === 1 ? 'existente' : 'existentes'}`;
  const report = batch && <p className="rund-historical-folder__batch-report" role="status">
    <strong>{remaining ? 'Carga detenida.' : failed ? 'Carga terminada con archivos por reintentar.' : 'Carga completada.'}</strong>{' '}
    {loaded} {loaded === 1 ? 'archivo cargado' : 'archivos cargados'}
    {existing > 0 && ` · ${existing} ya ${existing === 1 ? 'existente' : 'existentes'}`}
    {failed > 0 && ` · ${failed} por reintentar`}
    {approved > 0 && ` · ${approved} sin enviar`}
  </p>;

  return <section className="rund-historical-folder" aria-label="Carga de carpeta histórica">
    <Dialog.Root open={dialog !== null} onOpenChange={open => {
      if (running.current) return;
      setDialog(open ? 'picker' : null);
      setDragging(false);
      setError('');
    }}>
      <div className="rund-historical-folder__header" data-dragging={(!dialog && dragging) || undefined} {...dropHandlers}>
        <div className="rund-historical-folder__intro">
          <span className="rund-historical-folder__icon" aria-hidden="true"><FolderOpen size={22} /></span>
          <div>
            <h4>Cargar carpeta del docente</h4>
            <p>RUND organiza los soportes por subcarpeta antes de la carga.</p>
          </div>
        </div>
        <div className="rund-historical-folder__actions">
          <Dialog.Trigger type="button" className="rund-historical-folder__action" disabled={!!mode}>
            {mode
              ? <LoaderCircle className="rund-historical-folder__spinner" aria-hidden="true" size={18} />
              : <FolderUp aria-hidden="true" size={18} />}
            {mode === 'preview' ? 'Preparando carpeta…' : uploading ? 'Cargando carpeta…' : items.length ? 'Cambiar carpeta' : 'Seleccionar carpeta'}
          </Dialog.Trigger>
          {items.length > 0 && <button className="rund-historical-picker__cancel" type="button" ref={reviewTriggerRef} disabled={!!mode}
            aria-haspopup="dialog" onClick={() => setDialog('review')}>
            {batch ? 'Ver informe de carga' : 'Revisar archivos'}
          </button>}
        </div>
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className="rund-historical-upload__overlay" />
        <Dialog.Content className={`rund-historical-upload${choosing ? ' rund-historical-picker' : uploading ? '' : ' rund-historical-review'}`}
          {...(choosing ? dropHandlers : {})}
          onOpenAutoFocus={event => {
            if (choosing) return;
            event.preventDefault();
            previewTitleRef.current?.focus();
          }}
          onCloseAutoFocus={event => {
            if (!reviewTriggerRef.current) return;
            event.preventDefault();
            reviewTriggerRef.current.focus();
          }}
          onEscapeKeyDown={event => { if (running.current) event.preventDefault(); }}
          onInteractOutside={event => { if (running.current) event.preventDefault(); }}>
        {choosing ? <>
          <Dialog.Title>Seleccionar carpeta del docente</Dialog.Title>
          <Dialog.Description>Selecciona la carpeta principal del docente con sus subcarpetas. Hasta {RUND_MAX_ARCHIVO_MB} MB por archivo.</Dialog.Description>
          <button type="button" className="rund-historical-picker__drop" data-dragging={dragging || undefined}
            aria-label="Elegir carpeta del docente" onClick={chooseFolder} disabled={!!mode}>
            <span className="rund-historical-folder__icon" aria-hidden="true"><FolderUp size={24} /></span>
            <strong>{dragging ? 'Suelta la carpeta aquí' : 'Elegir carpeta del docente'}</strong>
            <span>{dragging ? 'RUND mostrará la vista previa.' : 'Haz clic para abrir el Explorador o arrastra la carpeta aquí.'}</span>
          </button>
          <input type="file" {...{ webkitdirectory: '' }} ref={folderInputRef} hidden disabled={!!mode}
            onChange={event => {
              const files = Array.from(event.currentTarget.files || [], file => ({ file, path: file.webkitRelativePath || file.name }));
              event.currentTarget.value = '';
              if (files.length) void preview(async () => files);
            }} />
          {mode === 'preview' && <p className="rund-historical-folder__notice" role="status">Preparando vista previa…</p>}
          {error && <p className="rund-historical-folder__notice rund-historical-folder__notice--error" role="alert">
            <CircleAlert size={17} aria-hidden="true" />{error}
          </p>}
          <footer className="rund-historical-picker__footer">
            <Dialog.Close type="button" className="rund-historical-picker__cancel" disabled={!!mode}>Cancelar</Dialog.Close>
          </footer>
        </> : uploading && batch ? <>
          <Dialog.Title ref={uploadTitleRef} tabIndex={-1}>Cargando carpeta del docente</Dialog.Title>
          <Dialog.Description>RUND guarda cada soporte en su submódulo y espera la confirmación del servidor.</Dialog.Description>
            <div className="rund-historical-upload__progress">
              <span>{batch.processed} de {batch.total} archivos procesados</span><strong>{batch.percent}%</strong>
            </div>
            <progress max={100} value={batch.percent} aria-label="Progreso de la carga de la carpeta" />
            <p className="rund-historical-upload__status" role="status">
              <span>{batch.name ? batch.awaitingResponse ? 'Esperando confirmación del servidor' : 'Enviando archivo' : 'Actualizando la ficha…'}</span>
              <strong title={batch.name ?? undefined}>{batch.name}</strong>
            </p>
            <p className="rund-historical-upload__failures">{batch.failed > 0 && `${batch.failed} por reintentar`}</p>
            {batch.total > 1 && <button type="button" className="rund-historical-upload__stop" disabled={stopping || batch.name === null || batch.processed + 1 >= batch.total} onClick={() => {
              if (!activeUpload.current) return;
              activeUpload.current.stopping = true;
              setStopping(true);
            }}>{stopping ? 'Se detendrá al terminar este archivo…' : 'Detener después de este archivo'}</button>}
        </> : <>
          <header className="rund-historical-review__header">
            <Dialog.Title ref={previewTitleRef} tabIndex={-1}>{batch ? 'Informe de carga por submódulo' : 'Vista previa por submódulo'}</Dialog.Title>
            <Dialog.Description>{batch ? 'Consulta el resultado de cada archivo en su pestaña.' : 'Revisa el destino y el estado de los archivos antes de confirmar.'}</Dialog.Description>
            {report}
          </header>
          <Tabs.Root className="rund-historical-review__tabs" value={activeBlock || ''} onValueChange={setSelectedBlock}>
            <Tabs.List className="rund-historical-review__tab-list" aria-label="Submódulos de destino">
              {sections.map(({ bloque, nombre }) => <Tabs.Trigger key={bloque} value={bloque}
                onFocus={event => event.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })}>
                {nombre} <span>({grouped.get(bloque)!.length})</span>
              </Tabs.Trigger>)}
            </Tabs.List>
            {sections.map(({ bloque }) => <Tabs.Content key={bloque} value={bloque} className="rund-historical-review__panel">
              <ul>{grouped.get(bloque)!.map((item, index) => <li key={`${item.path}-${index}`}>
                {photoUrl && item.file === photoFile && <img src={photoUrl} alt="Vista previa de la foto de perfil" />}
                <div className="rund-historical-review__file"><strong>{item.name || 'Archivo sin nombre'}</strong><small>{item.path}</small>
                  {item.target && <small>{item.target.label}</small>}
                </div>
                <div className="rund-historical-review__result"><span data-status={item.status}>{statusLabel[item.status]}</span>{item.reason && <small>{item.reason}</small>}</div>
              </li>)}</ul>
            </Tabs.Content>)}
          </Tabs.Root>
          <div className="rund-historical-folder__photo-status" role="status" data-status={photoStatus}>
            <strong>Foto de perfil</strong> <span>{photoStatusLabel[photoStatus]}</span>
          </div>
          {error && <p className="rund-historical-folder__notice rund-historical-folder__notice--error" role="alert">
            <CircleAlert size={17} aria-hidden="true" />{error}
          </p>}
          <footer className="rund-historical-review__footer">
            <span>{counts}</span>
            <div className="rund-historical-folder__actions">
              <Dialog.Close type="button" className="rund-historical-picker__cancel">Cerrar</Dialog.Close>
              {!!(approved || failed) && <button className="rund-historical-folder__action" type="button" onClick={() => void upload()}>
                <Check size={18} aria-hidden="true" />
                {remaining ? `Continuar carga (${approved + failed})` : failed && !approved ? `Reintentar (${failed})` : `Confirmar carga (${approved + failed})`}
              </button>}
            </div>
          </footer>
        </>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
    {mode === 'preview' && !dialog && <p className="rund-historical-folder__notice" role="status">Preparando vista previa…</p>}
    {error && !dialog && <p className="rund-historical-folder__notice rund-historical-folder__notice--error" role="alert">
      <CircleAlert size={17} aria-hidden="true" />{error}
    </p>}
    {!dialog && items.length > 0 && (report || <p className="rund-historical-folder__batch-report" role="status">{counts}</p>)}
  </section>;
}
