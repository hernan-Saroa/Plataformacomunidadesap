import { useLayoutEffect, useRef } from 'react';
import { Bold, CalendarDays, Link2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';

export const ISSUE_DATE_TOKEN = '{FECHA_EXPEDICION}';
export const VERIFICATION_LINK_TOKEN = '{LINK_VERIFICACION}';

export const DEFAULT_AUTHENTICITY_CLAUSE = [
  '**CLÁUSULA DE AUTENTICIDAD Y VALIDACIÓN:**',
  'El presente documento se expide a solicitud del(la) interesado(a) en Bogotá, D.C., a los {FECHA_EXPEDICION}, para los fines legales, laborales o académicos que estime pertinentes.',
  'La integridad y autenticidad de esta certificación electrónica puede ser verificada en tiempo real a través del portal institucional {LINK_VERIFICACION} o escaneando el código QR adjunto, de conformidad con lo establecido en la Ley 527 de 1999 sobre mensajes de datos y firmas digitales.',
  'Cualquier enmendadura, tachadura o alteración invalida este documento.',
].join('\n\n');

const days = [
  '', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho',
  'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis',
  'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós',
  'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete',
  'veintiocho', 'veintinueve', 'treinta', 'treinta y un',
];

export function formatGraduationCertificateIssueDate(value: Date | string) {
  const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(dateOnly ? `${value}T12:00:00Z` : value);
  if (!Number.isFinite(date.getTime())) return { heading: '', clause: ISSUE_DATE_TOKEN };
  const parts = Object.fromEntries(new Intl.DateTimeFormat('es-CO', {
    timeZone: dateOnly ? 'UTC' : 'America/Bogota', day: '2-digit', month: 'long', year: 'numeric',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    heading: `${Number(parts.day)} de ${parts.month} de ${parts.year}`,
    clause: `${days[Number(parts.day)]} (${parts.day}) días del mes de ${parts.month} de ${parts.year}`,
  };
}

export function GraduationCertificateAuthenticityClause({ text, issueDate, verificationUrl, className }: {
  text: string;
  issueDate: Date | string;
  verificationUrl: string;
  className?: string;
}) {
  const issueDateText = formatGraduationCertificateIssueDate(issueDate).clause;
  const renderTokens = (value: string) => value
    .split(/(\{FECHA_EXPEDICION\}|\{LINK_VERIFICACION\})/)
    .map((part, index) => {
      if (part === ISSUE_DATE_TOKEN) return issueDateText;
      if (part === VERIFICATION_LINK_TOKEN) {
        return <a key={index} href={verificationUrl} target="_blank" rel="noopener noreferrer" className="text-[#174a91] underline">{verificationUrl}</a>;
      }
      return part;
    });

  return <div className={className}>
    {text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map((paragraph, index) => (
      <p key={index} className="mb-2 whitespace-pre-line break-words last:mb-0">
        {paragraph.split(/(\*\*[^*\n]+\*\*)/).map((part, segment) =>
          segment % 2 === 1 ? <strong key={segment}>{renderTokens(part.slice(2, -2))}</strong> : renderTokens(part)
        )}
      </p>
    ))}
  </div>;
}

export function GraduationCertificateClauseEditor({ id, value, onChange }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  const nextSelection = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    const field = textarea.current;
    const selection = nextSelection.current;
    if (!field || !selection) return;
    nextSelection.current = null;
    field.focus();
    field.setSelectionRange(...selection);
  });

  function insert(action: 'bold' | typeof ISSUE_DATE_TOKEN | typeof VERIFICATION_LINK_TOKEN) {
    const field = textarea.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const bold = action === 'bold';
    const selected = value.slice(start, end);
    const multiline = selected.includes('\n');
    const inserted = bold
      ? multiline
        ? selected.split('\n').map(line => line.trim() ? `**${line}**` : line).join('\n')
        : `**${selected}**`
      : action;
    const cursor = start + inserted.length;
    nextSelection.current = [cursor, cursor];
    if (bold) nextSelection.current = multiline ? [start, cursor] : [start + 2, cursor - 2];
    onChange(value.slice(0, start) + inserted + value.slice(end));
  }

  return <>
    <Label htmlFor={id} className="text-[13px] font-semibold text-slate-800">Cláusula de autenticidad y validación</Label>
    <p id={`${id}-help`} className="mt-1 text-xs text-slate-600">Selecciona texto para aplicar negrilla. La vista previa muestra el formato y los datos que se insertarán al expedir el certificado.</p>
    <div className="mt-2 flex flex-wrap gap-1.5">
      <Button type="button" variant="outline" size="sm" onMouseDown={event => event.preventDefault()} onClick={() => insert('bold')}><Bold size={14} aria-hidden="true" />Negrilla</Button>
      <Button type="button" variant="outline" size="sm" onMouseDown={event => event.preventDefault()} onClick={() => insert(ISSUE_DATE_TOKEN)}><CalendarDays size={14} aria-hidden="true" />Insertar fecha de expedición</Button>
      <Button type="button" variant="outline" size="sm" onMouseDown={event => event.preventDefault()} onClick={() => insert(VERIFICATION_LINK_TOKEN)}><Link2 size={14} aria-hidden="true" />Insertar enlace de verificación</Button>
    </div>
    <Textarea ref={textarea} id={id} aria-describedby={`${id}-help`} rows={10} value={value}
      onChange={event => onChange(event.target.value)}
      className="mt-2 min-h-[180px] border-slate-200 bg-slate-50/80 text-slate-900" />
  </>;
}
