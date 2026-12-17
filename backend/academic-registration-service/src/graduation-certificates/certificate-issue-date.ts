const DAY_NAMES = [
  '', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho',
  'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis',
  'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós',
  'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete',
  'veintiocho', 'veintinueve', 'treinta', 'treinta y un',
];

const colombianCalendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit',
});
const spanishMonth = new Intl.DateTimeFormat('es-CO', { month: 'long', timeZone: 'UTC' });

export function certificateIssueDateKey(value: Date | string): string {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const parts = Object.fromEntries(
    colombianCalendar.formatToParts(new Date(value)).map(({ type, value }) => [type, value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatCertificateIssueDate(value: Date | string) {
  const key = certificateIssueDateKey(value);
  const [year, , day] = key.split('-');
  const month = spanishMonth.format(new Date(`${key}T12:00:00Z`));
  return {
    heading: `${Number(day)} de ${month} de ${year}`,
    clause: `${DAY_NAMES[Number(day)]} (${day}) días del mes de ${month} de ${year}`,
  };
}
