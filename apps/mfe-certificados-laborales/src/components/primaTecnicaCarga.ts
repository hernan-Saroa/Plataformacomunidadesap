import type * as Excel from 'xlsx';
import { certificadosService } from '../../services/api/certificados.service';
import { pesosCOP, type validarFilasPrima } from './primaTecnicaEntrada';

type FilaValidada = ReturnType<typeof validarFilasPrima>[number];
type Respuesta = Awaited<ReturnType<typeof certificadosService.laborales.cargarPrimaTecnicaMasiva>>;
type Estado = 'Creada' | 'Actualizada' | 'Rechazada' | 'Sin confirmar' | 'No enviada';
type Resultado = { estado: Estado; mensaje: string; alerta?: string; id?: string };
export type ResultadoCarga = Map<number, Resultado>;

function mensajeInterrupcion(error: unknown) {
  const status = (error as { status?: number })?.status;
  if (status === 401) return 'La sesión expiró. Inicia sesión y vuelve a seleccionar el archivo.';
  if (status === 403) return 'No tienes permiso para cargar primas en esta categoría.';
  if (status === 413) return 'El envío supera el tamaño admitido. Divide el archivo.';
  if (status === 400 || status === 404) return 'El servidor rechazó la carga. Revisa la categoría y la plantilla.';
  return 'No se recibió una confirmación completa. Consulta las primas de estas personas antes de volver a cargar sus filas.';
}

function resultadoFila(item: Respuesta['results'][number], row: FilaValidada): Resultado {
  if (item.status === 'error') {
    return {
      estado: item.unconfirmed ? 'Sin confirmar' : 'Rechazada',
      mensaje: item.message || 'No se pudo guardar la prima.',
    };
  }
  const expected = row.input?.amount;
  const amount = item.amount ?? item.record?.amount;
  if (item.unconfirmed || (item.warning && expected != null && amount == null)) {
    return {
      estado: 'Sin confirmar',
      mensaje: 'No se pudo confirmar la prima. Consulta el registro antes de volver a cargarlo.',
    };
  }
  // La respuesta y el registro devuelto deben coincidir con los pesos enviados.
  if (expected != null && [item.amount, item.record?.amount].some(value =>
    value !== undefined && value !== expected,
  )) {
    return {
      estado: 'Sin confirmar',
      mensaje: 'El valor confirmado por el servidor difiere del archivo. Consulta la prima antes de volver a cargarla.',
    };
  }
  const percentage = item.percentage ?? item.record?.percentage;
  const fixed = amount ?? expected;
  const value = fixed != null
    ? 'Valor fijo · ' + pesosCOP(fixed)
    : percentage != null ? percentage.toLocaleString('es-CO') + '%' : item.message;
  return {
    estado: item.action === 'created' ? 'Creada' : 'Actualizada',
    mensaje: value, alerta: item.warning, id: item.record?.id,
  };
}

// El servicio consulta la fuente laboral por persona. Mantener acotada cada petición
// y detener el envío ante una respuesta incierta, sin reintentar escrituras a ciegas.
export async function enviarPrimas(
  category: string,
  rows: FilaValidada[],
  progress: (processed: number) => void,
  active: () => boolean,
) {
  const results: ResultadoCarga = new Map();
  const batchSize = 20;
  for (let start = 0; start < rows.length && active(); start += batchSize) {
    const batch = rows.slice(start, start + batchSize);
    try {
      const response = await certificadosService.laborales.cargarPrimaTecnicaMasiva({
        category,
        rows: batch.map(({ rowNumber, fullName, idNumber, input }) => ({
          rowNumber, fullName, idNumber, ...input,
        })),
      });
      const byNumber = new Map(response.results.map(item => [item.rowNumber, item]));
      if (response.category !== category || byNumber.size !== batch.length ||
          response.results.length !== batch.length || batch.some(row => {
            const item = byNumber.get(row.rowNumber);
            return !item || (item.id_number != null && item.id_number !== row.idNumber) ||
              (item.status !== 'error' && (item.status !== 'success' || !['created', 'updated'].includes(item.action || '')));
          })) {
        throw new Error('Respuesta incompleta');
      }
      for (const row of batch) results.set(row.rowNumber, resultadoFila(byNumber.get(row.rowNumber)!, row));
      if (active()) progress(results.size);
    } catch (error) {
      const mensaje = mensajeInterrupcion(error);
      const status = (error as { status?: number })?.status;
      const estado = [400, 401, 403, 404, 413].includes(status ?? 0) ? 'Rechazada' : 'Sin confirmar';
      for (const row of batch) results.set(row.rowNumber, { estado, mensaje });
      for (const row of rows.slice(start + batch.length)) {
        results.set(row.rowNumber, { estado: 'No enviada', mensaje: 'La carga se interrumpió antes de enviar esta fila.' });
      }
      break;
    }
  }
  return results;
}

export function detallePrimas(rows: FilaValidada[], results: ResultadoCarga | null) {
  return rows.map(row => {
    const result: Resultado | undefined = results && row.isValid
      ? results.get(row.rowNumber) ?? {
          estado: 'Sin confirmar',
          mensaje: 'Consulta esta prima antes de volver a cargarla. No se recibió la confirmación de esta fila.',
        }
      : undefined;
    const saved = result?.estado === 'Creada' || result?.estado === 'Actualizada';
    return {
      ...row,
      estado: result?.estado ?? (row.isValid ? 'Lista para enviar' : 'Omitida'),
      mensajes: result ? [result.alerta || result.mensaje] : row.errors,
      conAlerta: saved && !!result?.alerta,
      revisar: !row.isValid || (!!result && !saved),
    };
  });
}

export function libroReportePrimas(
  XLSX: typeof Excel, rows: ReturnType<typeof detallePrimas>, scope: 'observaciones' | 'completo',
) {
  const observations = scope === 'observaciones';
  const book = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([
    ['Fila original', 'Nombre', 'Documento', 'Porcentaje', 'Valor en pesos', 'Estado', observations ? 'Observación' : 'Detalle'],
    ...rows.filter(row => !observations || row.revisar || row.conAlerta).map(row => [
      row.rowNumber, row.fullName, row.idNumber, row.percentage, row.amount,
      row.estado, ((row.conAlerta ? 'Alerta: ' : '') + row.mensajes.join(' ')).slice(0, 32000),
    ]),
  ]);
  sheet['!cols'] = [15, 38, 24, 16, 20, 22, 95].map(wch => ({ wch }));
  sheet['!autofilter'] = { ref: sheet['!ref']! };
  XLSX.utils.book_append_sheet(book, sheet, observations ? 'Observaciones' : 'Reporte');
  return book;
}
