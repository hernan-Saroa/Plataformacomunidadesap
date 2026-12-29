import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Quill, { type DeltaOperation, type RangeStatic } from 'quill';
import { colorVariables, VariableField } from './VariableColors';
import {
  RotateCcw,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Braces,
  ChevronDown,
  Italic,
  List,
  RemoveFormatting,
  Underline,
  X,
} from 'lucide-react';
import type { BodyFormat, Draft, Mark } from './api';
import { available, variableLabels, type Review } from './draft';

const Delta = Quill.import('delta');
const emphasis = [
  ['bold', 'Negrita', Bold],
  ['italic', 'Cursiva', Italic],
  ['underline', 'Subrayado', Underline],
] as const;
const alignment = [
  ['left', 'Alinear a la izquierda', AlignLeft],
  ['center', 'Centrar', AlignCenter],
  ['right', 'Alinear a la derecha', AlignRight],
  ['justify', 'Justificar', AlignJustify],
] as const;

function toDelta(body: string, marks: Mark[]) {
  const delta = new Delta();
  let index = 0;
  for (const { start, end, ...attributes } of marks) {
    delta.insert(body.slice(index, start));
    delta.insert(body.slice(start, end), attributes);
    index = end;
  }
  return delta.insert(body.slice(index) + '\n');
}

function fromDelta(ops: DeltaOperation[]) {
  let body = '';
  const marks: Mark[] = [];
  for (const { insert, attributes } of ops) {
    if (typeof insert !== 'string') continue;
    const start = body.length;
    body += insert;
    if (attributes?.bold || attributes?.italic || attributes?.underline) {
      marks.push({
        start,
        end: body.length,
        ...(attributes.bold && { bold: true }),
        ...(attributes.italic && { italic: true }),
        ...(attributes.underline && { underline: true }),
      });
    }
  }
  return { body: body.replace(/\n$/, ''), marks };
}

type Props = {
  defaultHeading: string;
  draft: Draft;
  review: Review;
  values: Record<string, string>;
  disabled: boolean;
  change: (next: Draft) => void;
};

export function CertificateText({ draft, review, values, disabled, change, defaultHeading }: Props) {
  const title = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLTextAreaElement>(null);
  const headingText = draft.heading ?? defaultHeading;
  const container = useRef<HTMLDivElement>(null);
  const editor = useRef<Quill | undefined>(undefined);
  const range = useRef<RangeStatic>({ index: 0, length: 0 });
  const [target, setTarget] = useState<'title' | 'body' | 'heading'>('body');
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [message, setMessage] = useState('');
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { format } = review;
  const current = useRef({ draft, format, change });
  current.current = { draft, format, change };
  const last = useRef<{ body: string; marks: Mark[] } | undefined>(undefined);

  useLayoutEffect(() => {
    const node = container.current!;
    const host = document.createElement('div');
    node.appendChild(host);
    const q = new Quill(host, {
      formats: ['bold', 'italic', 'underline'],
      modules: { toolbar: false, history: { maxStack: 0 } },
    });
    editor.current = q;
    q.root.setAttribute('role', 'textbox');
    q.root.setAttribute('aria-multiline', 'true');
    q.root.setAttribute('aria-labelledby', 'ad-body-label');
    q.root.id = 'ad-body';
    const select = (selection: RangeStatic | null) => {
      if (!selection) return;
      range.current = selection;
      setActive(q.getFormat(selection));
      setTarget('body');
    };
    const update = () => {
      const next = fromDelta(q.getContents().ops ?? []);
      const old = current.current;
      if (next.body.length > 8000 || next.marks.length > 1000) {
        q.setContents(toDelta(old.draft.body, old.format.marks), 'silent');
        setMessage('La edición supera el límite de 8000 caracteres o 1000 segmentos de formato.');
        return;
      }
      last.current = next;
      setMessage('');
      old.change({ ...old.draft, body: next.body, format: { ...old.format, marks: next.marks } });
    };
    const paste = (event: ClipboardEvent) => {
      event.preventDefault();
      const text = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n');
      if (!text) return;
      const { index, length } = q.getSelection() ?? range.current;
      if (q.getLength() - 1 - length + text.length > 8000) {
        setMessage('El texto pegado supera el límite de 8000 caracteres.');
        return;
      }
      q.updateContents(new Delta().retain(index).delete(length).insert(text), 'user');
      q.setSelection(index + text.length, 0, 'silent');
    };
    const preventDrop = (event: DragEvent) => event.preventDefault();
    q.root.addEventListener('paste', paste, true);
    q.root.addEventListener('drop', preventDrop);
    q.on('selection-change', select);
    q.on('text-change', update);
    return () => {
      q.off('text-change', update);
      q.off('selection-change', select);
      q.root.removeEventListener('paste', paste, true);
      q.root.removeEventListener('drop', preventDrop);
      editor.current = undefined;
      last.current = undefined;
      host.remove();
    };
  }, []);
  useLayoutEffect(() => {
    editor.current!.enable(!disabled);
  }, [disabled]);
  useLayoutEffect(() => {
    const q = editor.current!;
    if (last.current?.body === draft.body && last.current.marks === format.marks) return;
    const selection = q.getSelection();
    q.setContents(toDelta(draft.body, format.marks), 'silent');
    last.current = { body: draft.body, marks: format.marks };
    range.current = { index: Math.min(selection?.index ?? 0, draft.body.length), length: 0 };
    if (selection) q.setSelection(range.current, 'silent');
    setActive({});
    setMessage('');
  }, [draft.body, format.marks]);
  useLayoutEffect(() => {
    return colorVariables(editor.current!.root);
  }, [draft.body, format.marks, message]);

  useEffect(() => {
    if (!menu) return;
    function close(e: MouseEvent) {
      if (!popup.current?.contains(e.target as Node)) setMenu(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [menu]);

  function setFormat(settings: Partial<BodyFormat>) {
    change({ ...draft, format: { ...format, ...settings } });
  }
  function style(name: string) {
    const q = editor.current!;
    const selection = q.getSelection() ?? range.current;
    q.setSelection(selection, 'silent');
    if (name === 'clear') {
      q.removeFormat(selection.index, selection.length, 'user');
      setActive({});
    } else {
      const value = !q.getFormat(selection)[name];
      q.format(name, value, 'user');
      setActive({ ...q.getFormat(selection), [name]: value });
    }
    setTarget('body');
  }
  function toggleBullets() {
    const q = editor.current!;
    const { index, length } = q.getSelection() ?? range.current;
    const text = draft.body;
    const start = text.slice(0, index).lastIndexOf('\n') + 1;
    const last = Math.max(index, index + length - 1);
    const nextBreak = text.indexOf('\n', last);
    const end = nextBreak < 0 ? text.length : nextBreak;
    const lines = text.slice(start, end).split('\n');
    const skip = (line: string) => lines.length > 1 && !line.trim();
    const remove = lines.every((line) => skip(line) || line.startsWith('• '));
    const delta = new Delta().retain(start);
    for (const line of lines) {
      if (skip(line)) {
        delta.retain(line.length + 1);
        continue;
      }
      if (remove) delta.delete(2);
      else if (!line.startsWith('• ')) delta.insert('• ');
      delta.retain(line.length + 1 - (remove ? 2 : 0));
    }
    const before = q.getLength();
    q.updateContents(delta, 'user');
    const diff = q.getLength() - before;
    if (!diff) return;
    range.current = length
      ? { index: start, length: end - start + diff }
      : { index: Math.max(start, index + diff), length: 0 };
    q.setSelection(range.current, 'user');
    setTarget('body');
  }
  function insert(token: string, field = target) {
    setMenu(false);
    if (field !== 'body') {
      const el = field === 'title' ? title.current! : heading.current!;
      const from = el.selectionStart ?? el.value.length;
      const next = el.value.slice(0, from) + token + el.value.slice(el.selectionEnd ?? from);
      if (next.length > el.maxLength) {
        setMessage('El título admite hasta ' + el.maxLength + ' caracteres.');
        return;
      }
      change({ ...draft, [field]: next });
      el.focus();
      requestAnimationFrame(() => el.setSelectionRange(from + token.length, from + token.length));
    } else {
      const q = editor.current!;
      const { index, length } = q.getSelection() ?? range.current;
      q.updateContents(
        new Delta().retain(index).delete(length).insert(token, q.getFormat(index, length)),
        'user',
      );
      range.current = { index: Math.min(q.getLength() - 1, index + token.length), length: 0 };
      q.setSelection(range.current, 'user');
      setTarget('body');
    }
  }
  return (
    <>
      <div className="ad-institutional">
        <div className="ad-bar">
          <label htmlFor="ad-heading">Título institucional</label>
          {draft.heading !== undefined && (
            <button type="button" onClick={() => change({ ...draft, heading: undefined })}>
              <RotateCcw />
              Restablecer título institucional
            </button>
          )}
        </div>
        <VariableField text={headingText}>
          <textarea
            id="ad-heading"
            ref={heading}
            rows={2}
            maxLength={300}
            value={headingText}
            placeholder="Sin título institucional"
            onFocus={() => setTarget('heading')}
            onChange={(e) => {
              setMessage('');
              change({ ...draft, heading: e.target.value });
            }}
          />
        </VariableField>
      </div>
      <div className="ad-institutional">
        <label htmlFor="ad-title">Título del certificado</label>
        <VariableField text={draft.title}>
          <input
            id="ad-title"
            maxLength={120}
            ref={title}
            value={draft.title}
            onFocus={() => setTarget('title')}
            onChange={(e) => {
              setMessage('');
              change({ ...draft, title: e.target.value });
            }}
          />
        </VariableField>
      </div>
      <div>
        <div className="ad-bar ad-editor-label">
          <strong id="ad-body-label">Texto del certificado</strong>
          <div
            ref={popup}
            className="ad-variable-picker"
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setMenu(false);
                trigger.current?.focus();
              }
            }}
          >
            <button
              type="button"
              className="ad-insert"
              ref={trigger}
              aria-expanded={menu}
              onClick={() => setMenu(!menu)}
            >
              <Braces /> Insertar variable <ChevronDown />
            </button>
            {menu && (
              <div className="ad-variable-list">
                <div className="ad-bar">
                  <strong>
                    Insertar en el{' '}
                    {target === 'title' ? 'título' : target === 'heading' ? 'título institucional' : 'texto'}
                  </strong>
                  <button type="button" aria-label="Cerrar variables" onClick={() => setMenu(false)}>
                    <X />
                  </button>
                </div>
                {Object.entries(target !== 'body' ? values : { ...values, DETALLE: draft.detail }).map(
                  ([key, value]) => (
                    <button type="button" key={key} onClick={() => insert('[' + key + ']')}>
                      <span>
                        {variableLabels[key] || key}
                        <small>{available(value) ? value : 'Sin información'}</small>
                      </span>
                      <code>[{key}]</code>
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        </div>
        <div className="ad-composer">
          <div className="ad-tools" role="group" aria-label="Formato del texto">
            <select
              aria-label="Tamaño del texto"
              value={format.size}
              onChange={(e) => setFormat({ size: Number(e.target.value) })}
            >
              {[10, 11, 12, 13, 14].map((size) => (
                <option key={size} value={size}>
                  {size} pt
                </option>
              ))}
            </select>
            <select
              aria-label="Interlineado"
              title="Interlineado"
              value={format.leading}
              onChange={(e) => setFormat({ leading: Number(e.target.value) })}
            >
              {[1.15, 1.3, 1.5, 1.75, 2].map((size) => (
                <option key={size} value={size}>
                  ↕ {size}
                </option>
              ))}
            </select>
            <span className="ad-divider" />
            {emphasis.map(([key, label, Icon]) => (
              <button
                key={key}
                title={label}
                aria-label={label}
                type="button"
                aria-pressed={!!active[key]}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => style(key)}
              >
                <Icon />
              </button>
            ))}
            <button
              aria-label="Quitar formato de la selección"
              title="Quitar formato de la selección"
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => style('clear')}
            >
              <RemoveFormatting />
            </button>
            <span className="ad-divider" />
            {alignment.map(([key, label, Icon]) => (
              <button
                key={key}
                title={label}
                aria-label={label}
                type="button"
                aria-pressed={format.align === key}
                onClick={() => setFormat({ align: key })}
              >
                <Icon />
              </button>
            ))}
            <button
              aria-label="Alternar viñetas"
              title="Añadir o quitar viñetas en las líneas seleccionadas"
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleBullets}
            >
              <List />
            </button>
          </div>
          <div className="ad-rich" ref={container} onFocus={() => setTarget('body')} />
          <div className="ad-bar ad-count">
            <small className="ad-key">
              <span className="ad-token-variable">Datos automáticos</span>
              <span className="ad-token-detail">Detalle manual</span>
              {review.used.size} {review.used.size === 1 ? 'variable' : 'variables'} en uso
            </small>
            <small>{draft.body.length} / 8000</small>
          </div>
        </div>
        {message && <p role="alert">{message}</p>}
      </div>
      <label>
        Información solicitada
        <textarea
          id="ad-detail"
          rows={4}
          maxLength={4000}
          value={draft.detail}
          placeholder="Escribe la información verificada que debe aparecer en el certificado."
          onChange={(e) => change({ ...draft, detail: e.target.value })}
        />
      </label>
      <div className="ad-bar ad-hint">
        {review.orphan ? (
          <button type="button" onClick={() => insert('[DETALLE]', 'body')}>
            Insertar [DETALLE] en el texto
          </button>
        ) : (
          <small>Este contenido reemplaza [DETALLE] en el texto.</small>
        )}
        <small>{draft.detail.length} / 4000</small>
      </div>
    </>
  );
}
