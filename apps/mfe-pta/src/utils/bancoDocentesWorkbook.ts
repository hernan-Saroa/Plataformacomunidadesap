import type { DataValidation, Workbook } from 'exceljs';

/**
 * Formato oficial de la carga masiva RUND (CargaDocentes_RUND_<período>.xlsx):
 * La hoja CARGA_DOCENTES conserva los encabezados en la fila 2 y las listas desplegables.
 * La plantilla guarda el período en las propiedades del Excel y las exportaciones lo muestran en el título.
 */

export const BANCO_DOCENTES_SHEET_NAME = 'CARGA_DOCENTES';

/** obligatorio = naranja, calculado = amarillo, opcional = azul claro, sistema = gris. */
export type BancoDocentesColumnKind = 'required' | 'calculated' | 'optional' | 'system';

export interface BancoDocentesColumnSpec {
  header: string;
  kind: BancoDocentesColumnKind;
  width: number;
  list?: readonly string[];
}

const NIVELES_FORMACION = ['Pregrado', 'Especialización', 'Maestría', 'Doctorado', 'Doctorado y Posdoctorado', 'Magister cursando Doctorado'];

export const BANCO_DOCENTES_COLUMNS: readonly BancoDocentesColumnSpec[] = [
  { header: 'DOCUMENTO_IDENTIDAD', kind: 'required', width: 22 },
  { header: 'TIPO_DOCUMENTO', kind: 'required', width: 16, list: ['CC', 'CE', 'PA', 'PEP', 'POR VERIFICAR'] },
  { header: 'NOMBRE_COMPLETO', kind: 'required', width: 40 },
  { header: 'GENERO', kind: 'required', width: 14, list: ['Masculino', 'Femenino'] },
  { header: 'SEXO_BIOLOGICO', kind: 'calculated', width: 14, list: ['Hombre', 'Mujer'] },
  { header: 'FECHA_NACIMIENTO', kind: 'required', width: 18 },
  { header: 'EDAD', kind: 'calculated', width: 8 },
  { header: 'RANGO_EDAD', kind: 'calculated', width: 18 },
  { header: 'CORREO_INSTITUCIONAL', kind: 'required', width: 36 },
  { header: 'CORREO_PERSONAL', kind: 'optional', width: 30 },
  { header: 'TELEFONO', kind: 'optional', width: 22 },
  { header: 'VINCULACION', kind: 'required', width: 20, list: ['Carrera1', 'Carrera2', 'Periodo de Prueba', 'Ocasional', 'Especial', 'Visitante'] },
  { header: 'REGIMEN_NORMATIVO', kind: 'calculated', width: 28 },
  { header: 'HORAS_PTA', kind: 'optional', width: 12 },
  { header: 'TERRITORIAL', kind: 'required', width: 20 },
  { header: 'DEDICACION', kind: 'optional', width: 16, list: ['Tiempo Completo', 'Medio Tiempo', 'Hora Cátedra'] },
  { header: 'DEDICACION_HORAS_SEMANA', kind: 'calculated', width: 14 },
  { header: 'CATEGORIA_ESCALAFON', kind: 'required', width: 20, list: ['Auxiliar', 'Asistente', 'Asociado', 'Titular', 'Visitante'] },
  { header: 'INICIO_VINCULACION', kind: 'required', width: 20 },
  { header: 'FIN_VINCULACION', kind: 'optional', width: 20 },
  { header: 'ESTADO_DOCENTE', kind: 'calculated', width: 16, list: ['Activo', 'Inactivo'] },
  { header: 'ACTO_ADMINISTRATIVO', kind: 'required', width: 44 },
  { header: 'ORIGEN_VINCULACION', kind: 'optional', width: 42 },
  { header: 'PUNTAJE_SALARIAL', kind: 'optional', width: 16 },
  { header: 'SITUACION_ADMINISTRATIVA', kind: 'optional', width: 36 },
  {
    header: 'SITUACION_CATEGORIA',
    kind: 'calculated',
    width: 22,
    list: ['Servicio Activo', 'Año Sabático', 'Dedicación Exclusiva', 'Comisión de Estudios', 'Comisión de Servicios', 'En Periodo de Prueba', 'Cargo Directivo', 'Otra'],
  },
  { header: 'NIVEL_FORMACION', kind: 'required', width: 22, list: NIVELES_FORMACION },
  { header: 'TITULO_PREGRADO', kind: 'required', width: 40 },
  { header: 'TITULO_ESPECIALIZACION', kind: 'optional', width: 40 },
  { header: 'TITULO_MAESTRIA', kind: 'optional', width: 40 },
  { header: 'TITULO_DOCTORADO', kind: 'optional', width: 40 },
  { header: 'TITULO_POSDOCTORADO', kind: 'optional', width: 38 },
  { header: 'NUCLEO_TEMATICO', kind: 'required', width: 50 },
  { header: 'PERFIL_ACADEMICO', kind: 'required', width: 60 },
  { header: 'INVESTIGACION_ACTIVA', kind: 'optional', width: 20 },
  { header: 'ULTIMA_EVALUACION', kind: 'optional', width: 24 },
  { header: 'OBSERVACIONES', kind: 'optional', width: 40 },
  { header: 'ID_RUND', kind: 'system', width: 44 },
];

/** Opciones de la lista desplegable de una columna del formato oficial (vacío si la columna es libre). */
export function bancoDocentesColumnList(header: string): readonly string[] {
  return BANCO_DOCENTES_COLUMNS.find((column) => column.header === header)?.list ?? [];
}

const COLORS: Record<BancoDocentesColumnKind, { headerFill: string; headerFont: string; bodyFill: string | null }> = {
  required: { headerFill: 'FFC55A11', headerFont: 'FFFFFFFF', bodyFill: null },
  calculated: { headerFill: 'FFBF9000', headerFont: 'FFFFFFFF', bodyFill: 'FFFFE699' },
  optional: { headerFill: 'FFD6E4F0', headerFont: 'FF1F3864', bodyFill: null },
  system: { headerFill: 'FF595959', headerFont: 'FFFFFFFF', bodyFill: 'FFD9D9D9' },
};

const TITLE_FILL = 'FF1F3864';
const EXAMPLE_FILL = 'FFDCEBFF';
const ZEBRA_FILL = 'FFEBF3FB';
const WHITE_FILL = 'FFFFFFFF';
const BORDER_COLOR = 'FFBFBFBF';

/** Filas con formato y validaciones que trae la plantilla vacía. */
export const BANCO_DOCENTES_TEMPLATE_ROWS = 300;
export const BANCO_DOCENTES_EXAMPLE_IDENTITIES = [
  { documento: '990000001', correo: 'rund.plantilla.ejemplo.1@esap.edu.co' },
  { documento: '990000002', correo: 'rund.plantilla.ejemplo.2@esap.edu.co' },
  // Reconoce también los ejemplos de las plantillas ya descargadas.
  { documento: '0000000000 (ejemplo)', correo: 'docente.ejemplo@example.invalid' },
  { documento: '0000000001 (ejemplo)', correo: 'docente.ejemplo.2@example.invalid' },
] as const;
export const BANCO_DOCENTES_EXAMPLE_MARKER = 'Ejemplo de plantilla RUND';

// Casos de 800 y 720 horas del archivo de carga 2025-1. Nombres, documentos,
// contactos, fechas y referencias individuales se sustituyen por datos ficticios.
function ejemplosPlantilla(periodo: string): Array<Record<string, BancoDocentesCellValue>> {
  const [anio, semestre] = periodo.split('-');
  const mesInicio = semestre === '2' ? '07' : '01';
  const datosComunes = {
    TIPO_DOCUMENTO: 'CC',
    DEDICACION: 'Tiempo Completo',
    DEDICACION_HORAS_SEMANA: 40,
    CATEGORIA_ESCALAFON: 'Asociado',
    ESTADO_DOCENTE: 'Activo',
    ACTO_ADMINISTRATIVO: 'Resolución de ejemplo',
    SITUACION_ADMINISTRATIVA: 'Servicio Activo',
    SITUACION_CATEGORIA: 'Servicio Activo',
    ULTIMA_EVALUACION: 'Satisfactoria',
    OBSERVACIONES: BANCO_DOCENTES_EXAMPLE_MARKER,
  };
  return [
    {
      ...datosComunes,
      DOCUMENTO_IDENTIDAD: BANCO_DOCENTES_EXAMPLE_IDENTITIES[0].documento,
      CORREO_INSTITUCIONAL: BANCO_DOCENTES_EXAMPLE_IDENTITIES[0].correo,
      CORREO_PERSONAL: 'ana.ejemplo@example.invalid',
      TELEFONO: '3000000000',
      NOMBRE_COMPLETO: 'Ana Ejemplo',
      GENERO: 'Femenino',
      SEXO_BIOLOGICO: 'Mujer',
      FECHA_NACIMIENTO: `${Number(anio) - 42}-${mesInicio}-15`,
      EDAD: 42,
      RANGO_EDAD: 'De 36 a 45 años',
      VINCULACION: 'Ocasional',
      REGIMEN_NORMATIVO: 'Circular Dispositiva 003/2025',
      HORAS_PTA: 800,
      TERRITORIAL: 'Norte de Santander',
      INICIO_VINCULACION: `${anio}-${mesInicio}-15`,
      FIN_VINCULACION: `${anio}-${semestre === '2' ? '12-15' : '06-30'}`,
      ORIGEN_VINCULACION: 'Convocatoria docente (ejemplo)',
      PUNTAJE_SALARIAL: 125.5,
      NIVEL_FORMACION: 'Maestría',
      TITULO_PREGRADO: 'Administración Pública',
      TITULO_ESPECIALIZACION: 'Especialización en Gestión Pública',
      TITULO_MAESTRIA: 'Maestría en Administración Pública',
      NUCLEO_TEMATICO: 'Administración Pública',
      PERFIL_ACADEMICO: 'Profesional en Administración Pública con maestría en el área.',
    },
    {
      ...datosComunes,
      DOCUMENTO_IDENTIDAD: BANCO_DOCENTES_EXAMPLE_IDENTITIES[1].documento,
      CORREO_INSTITUCIONAL: BANCO_DOCENTES_EXAMPLE_IDENTITIES[1].correo,
      CORREO_PERSONAL: 'luis.muestra@example.invalid',
      TELEFONO: '3000000001',
      NOMBRE_COMPLETO: 'Luis Muestra',
      GENERO: 'Masculino',
      SEXO_BIOLOGICO: 'Hombre',
      FECHA_NACIMIENTO: `${Number(anio) - 49}-${mesInicio}-15`,
      EDAD: 49,
      RANGO_EDAD: 'De 46 a 55 años',
      VINCULACION: 'Carrera1',
      REGIMEN_NORMATIVO: 'Acuerdo 009/2004',
      HORAS_PTA: 720,
      TERRITORIAL: 'Sede Central',
      INICIO_VINCULACION: '2018-01-15',
      ORIGEN_VINCULACION: 'Concurso de méritos (ejemplo)',
      PUNTAJE_SALARIAL: 175.25,
      NIVEL_FORMACION: 'Doctorado',
      TITULO_PREGRADO: 'Economista',
      TITULO_ESPECIALIZACION: 'Especialización en Gestión Pública',
      TITULO_MAESTRIA: 'Maestría en Estudios Políticos',
      TITULO_DOCTORADO: 'Doctorado en Ciencias Sociales',
      NUCLEO_TEMATICO: 'Estado y Poder',
      PERFIL_ACADEMICO: 'Profesional en Economía con formación doctoral en Ciencias Sociales.',
      INVESTIGACION_ACTIVA: 'Proyecto de investigación en políticas públicas',
    },
  ];
}

/** Período académico vigente (año-1 de enero a junio, año-2 de julio a diciembre). */
export function currentBancoDocentesPeriodo(now: Date = new Date()): string {
  return `${now.getFullYear()}-${now.getMonth() < 6 ? 1 : 2}`;
}

export function bancoDocentesTitle(periodo: string, registros: number): string {
  const detalle = registros > 0 ? `${registros} registros × ${BANCO_DOCENTES_COLUMNS.length} campos` : `${BANCO_DOCENTES_COLUMNS.length} campos`;
  return `ESAP – SM-01 RUND  |  CARGA MASIVA BANCO DOCENTES  –  Período ${periodo}  |  ${detalle}  |  🟠 Oblig.  🟦 Opcional  🟨 Calculado  ⚫ Sistema`;
}

export type BancoDocentesCellValue = string | number | null | undefined;

/** RUND-003: un título registrado de un docente (precargado o adicional), para la hoja de formación del reporte. */
export interface BancoDocentesTituloRow { documento: string; nombre: string; nivel: string; titulo: string; origen: string }
export const TITULOS_FORMACION_SHEET_NAME = 'Títulos de formación';

export interface BuildBancoDocentesWorkbookOptions {
  periodo?: string;
  /** Filas de exportación indexadas por encabezado. Omitir para generar la plantilla con ejemplo. */
  rows?: Array<Record<string, BancoDocentesCellValue>>;
  /** Filas formateadas (con listas desplegables) cuando no hay datos. */
  emptyRows?: number;
  /** Si trae filas, se agrega una hoja con todos los títulos registrados; la hoja oficial no cambia. */
  titulosFormacion?: BancoDocentesTituloRow[];
}

/** Índice de columna base 0 → letra de Excel (0 = A, 26 = AA). */
function colLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export async function buildBancoDocentesWorkbook(options: BuildBancoDocentesWorkbookOptions = {}): Promise<Workbook> {
  const { default: ExcelJS } = await import('exceljs');
  const rows = options.rows ?? [];
  const periodo = options.periodo || currentBancoDocentesPeriodo();
  const ejemplos = options.rows === undefined ? ejemplosPlantilla(periodo) : [];
  const dataRows = ejemplos.length ? ejemplos : rows;
  const totalRows = rows.length || ((options.emptyRows ?? BANCO_DOCENTES_TEMPLATE_ROWS) + ejemplos.length);
  const lastColumn = BANCO_DOCENTES_COLUMNS.length;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ESAP – RUND';
  if (ejemplos.length) workbook.subject = `RUND - Período ${periodo}`;
  const sheet = workbook.addWorksheet(BANCO_DOCENTES_SHEET_NAME, {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 2, showGridLines: false }],
  });

  BANCO_DOCENTES_COLUMNS.forEach((spec, index) => {
    sheet.getColumn(index + 1).width = spec.width;
  });

  sheet.mergeCells(1, 1, 1, lastColumn);
  const title = sheet.getCell(1, 1);
  if (!ejemplos.length) title.value = bancoDocentesTitle(periodo, rows.length);
  title.font = { name: 'Arial', bold: true, size: 8.5, color: { argb: 'FFFFFFFF' } };
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TITLE_FILL } };
  title.alignment = { horizontal: ejemplos.length ? 'left' : 'center', vertical: 'middle' };
  sheet.getRow(1).height = 24;

  const thin = { style: 'thin' as const, color: { argb: BORDER_COLOR } };
  const border = { left: thin, right: thin, top: thin, bottom: thin };

  if (ejemplos.length) sheet.getColumn(1).numFmt = '@';
  BANCO_DOCENTES_COLUMNS.forEach((spec, index) => {
    const cell = sheet.getCell(2, index + 1);
    const color = COLORS[spec.kind];
    cell.value = spec.header;
    cell.font = { name: 'Arial', bold: true, size: 9, color: { argb: color.headerFont } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color.headerFill } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = border;
    if (ejemplos.length && spec.header === 'GENERO') {
      cell.note = 'Seleccione Masculino o Femenino en la lista. No copie el prefijo «Ejemplo» en los datos de los docentes.';
    }
    if (spec.header === 'HORAS_PTA') {
      cell.note = 'Ingrese el total de horas PTA asignadas (entero entre 0 y 2000). Si se deja vacío, se importan 0 horas.';
    }
    if (spec.header === 'DEDICACION') {
      cell.note = 'Si queda vacía, se registra Tiempo Completo con 720 u 800 horas PTA y Hora Cátedra en los demás casos. Solo Tiempo Completo con 720 u 800 horas se clasifica como Planta.';
    }
  });
  sheet.getRow(2).height = 42;

  for (let r = 0; r < totalRows; r += 1) {
    const rowNumber = r + 3;
    const isExampleRow = r < ejemplos.length;
    if (isExampleRow) sheet.getRow(rowNumber).height = 24;
    const zebra = (r - ejemplos.length) % 2 === 0 ? WHITE_FILL : ZEBRA_FILL;
    const source = dataRows[r];
    BANCO_DOCENTES_COLUMNS.forEach((spec, index) => {
      const cell = sheet.getCell(rowNumber, index + 1);
      const value = source?.[spec.header];
      if (value !== undefined && value !== null && value !== '') cell.value = value;
      cell.font = { name: 'Arial', size: 9 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isExampleRow ? EXAMPLE_FILL : COLORS[spec.kind].bodyFill || zebra } };
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
      cell.border = border;
    });
  }

  const firstRow = 3;
  // Extender las reglas sin crear miles de filas vacías con estilos.
  const lastRow = ejemplos.length ? Math.max(10004, totalRows + 2) : totalRows + 2;
  const { dataValidations } = sheet as unknown as { dataValidations: { add: (range: string, rule: DataValidation) => void } };
  BANCO_DOCENTES_COLUMNS.forEach((spec, index) => {
    const letter = colLetter(index);
    const range = `${letter}${firstRow}:${letter}${lastRow}`;
    if (ejemplos.length && spec.header === 'HORAS_PTA') {
      dataValidations.add(range, {
        type: 'whole', operator: 'between', formulae: [0, 2000], allowBlank: true,
        showInputMessage: true, promptTitle: 'Horas PTA', prompt: 'Ingrese un entero de 0 a 2000. Si deja la celda vacía se importan 0 horas.',
        showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Horas PTA no válidas', error: 'Ingrese un número entero entre 0 y 2000.',
      });
    }
    if (!spec.list) return;
    const gender = ejemplos.length > 0 && spec.header === 'GENERO';
    const instruction = 'Seleccione Masculino o Femenino sin escribir «Ejemplo».';
    dataValidations.add(range, {
      type: 'list',
      allowBlank: !gender,
      formulae: [`"${spec.list.join(',')}"`],
      showErrorMessage: true,
      errorTitle: 'Valor no válido',
      error: gender ? instruction : 'Seleccione un valor de la lista.',
      ...(gender && { showInputMessage: true, promptTitle: 'Género obligatorio', prompt: instruction, errorStyle: 'stop' }),
    });
  });

  if (options.titulosFormacion?.length) {
    const titulos = workbook.addWorksheet(TITULOS_FORMACION_SHEET_NAME, { views: [{ state: 'frozen', ySplit: 1 }] });
    const columnas: Array<[string, keyof BancoDocentesTituloRow, number]> = [
      ['DOCUMENTO_IDENTIDAD', 'documento', 20], ['NOMBRE_COMPLETO', 'nombre', 38], ['NIVEL', 'nivel', 18], ['TITULO', 'titulo', 56], ['ORIGEN', 'origen', 24],
    ];
    columnas.forEach(([encabezado, , ancho], index) => {
      titulos.getColumn(index + 1).width = ancho;
      const cell = titulos.getCell(1, index + 1);
      cell.value = encabezado;
      cell.font = { name: 'Arial', bold: true, size: 9 };
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
    });
    options.titulosFormacion.forEach((fila, r) => {
      columnas.forEach(([, clave], index) => {
        const cell = titulos.getCell(r + 2, index + 1);
        cell.value = fila[clave];
        cell.font = { name: 'Arial', size: 9 };
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      });
    });
  }

  return workbook;
}

export async function bancoDocentesWorkbookToBlob(workbook: Workbook): Promise<Blob> {
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function saveBlobAs(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
