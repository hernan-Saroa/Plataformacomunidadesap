// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { BANCO_DOCENTES_HEADERS, buildTitulosFormacionRows, parseBancoDocentesFile } from './bancoDocentesExcel';
import { getManualDefaultPtaHours, getManualRegimen, validateManualBancoDocenteForm } from './bancoDocenteManual';
import {
  BANCO_DOCENTES_COLUMNS,
  BANCO_DOCENTES_SHEET_NAME,
  BANCO_DOCENTES_TEMPLATE_ROWS,
  buildBancoDocentesWorkbook,
  TITULOS_FORMACION_SHEET_NAME,
  currentBancoDocentesPeriodo,
} from './bancoDocentesWorkbook';

/** Formato oficial de la carga masiva RUND: es la fuente de verdad de estas pruebas. */
const REFERENCIA = path.resolve(__dirname, '../../../../Plantillas/05062026 - CargaDocentes_RUND_2025-1_FINAL.xlsx');
const describeConReferencia = existsSync(REFERENCIA) ? describe : describe.skip;

const KIND_BY_FILL: Record<string, string> = {
  FFC55A11: 'required',
  FFBF9000: 'calculated',
  FFD6E4F0: 'optional',
  FF595959: 'system',
};

const argb = (value?: string) => (value ? `FF${value.slice(-6)}` : undefined);

async function readReferencia() {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(readFileSync(REFERENCIA) as unknown as ExcelJS.Buffer);
  return workbook;
}

async function roundTrip(workbook: ExcelJS.Workbook) {
  const buffer = await workbook.xlsx.writeBuffer();
  const reloaded = new ExcelJS.Workbook();
  await reloaded.xlsx.load(buffer as ArrayBuffer);
  return { reloaded, buffer: Buffer.from(buffer as ArrayBuffer) };
}

function asFile(buffer: Buffer, name = 'carga.xlsx'): File {
  return new File([buffer as unknown as BlobPart], name, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

describe('currentBancoDocentesPeriodo', () => {
  it('enero–junio es período 1 y julio–diciembre período 2', () => {
    expect(currentBancoDocentesPeriodo(new Date(2026, 0, 15))).toBe('2026-1');
    expect(currentBancoDocentesPeriodo(new Date(2026, 5, 30))).toBe('2026-1');
    expect(currentBancoDocentesPeriodo(new Date(2026, 6, 1))).toBe('2026-2');
    expect(currentBancoDocentesPeriodo(new Date(2026, 9, 26))).toBe('2026-2');
  });
});

describeConReferencia('plantilla de carga masiva RUND vs. Excel de referencia', () => {
  it('tiene las mismas 38 columnas, en el mismo orden, que el Excel de referencia', async () => {
    const referencia = (await readReferencia()).getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    const esperadas = Array.from({ length: 38 }, (_, i) => String(referencia.getCell(2, i + 1).value));

    expect(BANCO_DOCENTES_HEADERS).toEqual(esperadas);

    const { reloaded } = await roundTrip(await buildBancoDocentesWorkbook({ periodo: '2025-1' }));
    const plantilla = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    expect(reloaded.worksheets.map((w) => w.name)).toEqual([BANCO_DOCENTES_SHEET_NAME]);
    expect(Array.from({ length: 38 }, (_, i) => String(plantilla.getCell(2, i + 1).value))).toEqual(esperadas);
  });

  it('colorea cada encabezado por tipo de campo igual que el Excel de referencia', async () => {
    const referencia = (await readReferencia()).getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    const { reloaded } = await roundTrip(await buildBancoDocentesWorkbook({ periodo: '2025-1' }));
    const plantilla = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;

    for (let c = 1; c <= 38; c += 1) {
      const header = BANCO_DOCENTES_COLUMNS[c - 1].header;
      const esperado = ['HORAS_PTA', 'DEDICACION'].includes(header) ? 'optional'
        : KIND_BY_FILL[argb((referencia.getCell(2, c).fill as any)?.fgColor?.argb)!] ?? 'optional';
      const obtenido = KIND_BY_FILL[argb((plantilla.getCell(2, c).fill as any)?.fgColor?.argb)!];
      expect({ columna: String(plantilla.getCell(2, c).value), tipo: obtenido })
        .toEqual({ columna: String(referencia.getCell(2, c).value), tipo: esperado });
      expect(BANCO_DOCENTES_COLUMNS[c - 1].kind).toBe(esperado);
    }
  });

  it('replica anchos, congelado de paneles, título combinado y alto de filas', async () => {
    const referencia = (await readReferencia()).getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    const { reloaded } = await roundTrip(await buildBancoDocentesWorkbook({ periodo: '2025-1' }));
    const plantilla = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;

    // OBSERVACIONES se ensancha (40) respecto al 14 del archivo, que truncaba los textos.
    for (let c = 1; c <= 38; c += 1) {
      if (BANCO_DOCENTES_COLUMNS[c - 1].header === 'OBSERVACIONES') continue;
      expect(plantilla.getColumn(c).width).toBe(referencia.getColumn(c).width);
    }
    expect(plantilla.views[0]).toMatchObject({ state: 'frozen', xSplit: 3, ySplit: 2, showGridLines: false });
    expect(plantilla.getRow(1).height).toBe(referencia.getRow(1).height);
    expect(plantilla.getRow(2).height).toBe(referencia.getRow(2).height);
    expect(Object.keys((plantilla as any)._merges)).toEqual(Object.keys((referencia as any)._merges));
  });

  it('trae las mismas listas desplegables del Excel de referencia en B, D, E, L, P, R, U, Z y AA', async () => {
    const referencia = (await readReferencia()).getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    const { reloaded } = await roundTrip(await buildBancoDocentesWorkbook({ periodo: '2025-1' }));
    const plantilla = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;

    const columnasConLista = ['B', 'D', 'E', 'L', 'P', 'R', 'U', 'Z', 'AA'];
    for (const col of columnasConLista) {
      const esperada = referencia.getCell(`${col}3`).dataValidation;
      const obtenida = plantilla.getCell(`${col}3`).dataValidation;
      expect(esperada?.type).toBe('list');
      expect(obtenida?.type).toBe('list');
      if (col === 'P') {
        expect(obtenida).toMatchObject({ allowBlank: true, formulae: ['"Tiempo Completo,Medio Tiempo,Hora Cátedra"'] });
        expect(plantilla.getCell('P2').note).toContain('720 u 800');
      } else if (col === 'AA') {
        // La referencia omite "Magister cursando Doctorado", valor que sus propias filas usan (8 docentes).
        expect(String(obtenida.formulae![0])).toContain(String(esperada.formulae![0]).replace(/"$/, ''));
        expect(String(obtenida.formulae![0])).toContain('Magister cursando Doctorado');
      } else {
        expect(obtenida.formulae).toEqual(esperada!.formulae);
      }
    }
    const sinLista = ['A', 'C', 'F', 'I', 'O', 'S', 'AH'];
    for (const col of sinLista) expect(plantilla.getCell(`${col}3`).dataValidation).toBeUndefined();
    expect(plantilla.getCell(`B${BANCO_DOCENTES_TEMPLATE_ROWS + 4}`).dataValidation?.type).toBe('list');
    expect(plantilla.getCell('A5').numFmt).toBe('@');
    expect(plantilla.getCell('D2').note).toContain('Ejemplo');
    for (const row of [5, 1885, 10004]) {
      for (const col of columnasConLista) expect(plantilla.getCell(col + row).dataValidation?.type).toBe('list');
      expect(plantilla.getCell('D' + row).dataValidation).toMatchObject({
        showInputMessage: true, showErrorMessage: true, errorStyle: 'stop', error: expect.stringContaining('Ejemplo'),
      });
      expect(plantilla.getCell('N' + row).dataValidation).toMatchObject({
        type: 'whole', formulae: [0, 2000], allowBlank: true, showErrorMessage: true,
      });
    }
  });

  it('deja vacía la primera fila de la plantilla y guarda el período en las propiedades del Excel', async () => {
    const { reloaded, buffer } = await roundTrip(await buildBancoDocentesWorkbook({ periodo: '2026-2' }));
    const sheet = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    expect(sheet.getCell('A1').value).toBeNull();
    expect(XLSX.read(buffer, { type: 'buffer' }).Props?.Subject).toBe('RUND - Período 2026-2');
  });

  it('colorea de amarillo/gris las columnas calculadas y de sistema en las filas de datos', async () => {
    const { reloaded } = await roundTrip(await buildBancoDocentesWorkbook({ periodo: '2025-1' }));
    const hoja = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    const idx = (h: string) => BANCO_DOCENTES_HEADERS.indexOf(h) + 1;
    expect(argb((hoja.getCell(5, idx('EDAD')).fill as any).fgColor.argb)).toBe('FFFFE699');
    expect(argb((hoja.getCell(5, idx('ID_RUND')).fill as any).fgColor.argb)).toBe('FFD9D9D9');
    expect(argb((hoja.getCell(5, idx('NOMBRE_COMPLETO')).fill as any).fgColor.argb)).toBe('FFFFFFFF');
    expect(argb((hoja.getCell(6, idx('NOMBRE_COMPLETO')).fill as any).fgColor.argb)).toBe('FFEBF3FB');
  });
});

describe('ciclo plantilla → carga (parser de previsualización)', () => {
  it('muestra dos casos válidos para Crear Docente y la carga omite las filas de guía', async () => {
    const { reloaded, buffer } = await roundTrip(await buildBancoDocentesWorkbook({ periodo: '2027-2' }));
    expect(reloaded.worksheets.map(sheet => sheet.name)).toEqual([BANCO_DOCENTES_SHEET_NAME]);
    const sheet = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    const sample = (name: string, row = 3) => sheet.getCell(row, BANCO_DOCENTES_HEADERS.indexOf(name) + 1);
    expect(sheet.getCell('A1').value).toBeNull();
    expect(sample('DOCUMENTO_IDENTIDAD').value).toBe('990000001');
    expect(sample('NOMBRE_COMPLETO').value).toBe('Ana Ejemplo');
    expect(sample('CORREO_INSTITUCIONAL').value).toBe('rund.plantilla.ejemplo.1@esap.edu.co');
    expect(sample('VINCULACION').value).toBe('Ocasional');
    expect(sample('HORAS_PTA').value).toBe(800);
    expect(sample('DEDICACION').value).toBe('Tiempo Completo');
    expect(sample('TERRITORIAL').value).toBe('Norte de Santander');
    expect(sample('INICIO_VINCULACION').value).toBe('2027-07-15');
    expect(sample('DOCUMENTO_IDENTIDAD', 4).value).toBe('990000002');
    expect(sample('NOMBRE_COMPLETO', 4).value).toBe('Luis Muestra');
    expect(sample('CORREO_INSTITUCIONAL', 4).value).toBe('rund.plantilla.ejemplo.2@esap.edu.co');
    expect(sample('VINCULACION', 4).value).toBe('Carrera1');
    expect(sample('HORAS_PTA', 4).value).toBe(720);
    expect(sample('TERRITORIAL', 4).value).toBe('Sede Central');
    for (const row of [3, 4]) {
      for (const column of BANCO_DOCENTES_COLUMNS) {
        const cell = sample(column.header, row);
        if (column.kind === 'required') expect(cell.value, `${row} ${column.header}`).not.toBeNull();
        expect(cell.font.bold, `${row} ${column.header}`).toBeFalsy();
      }
      const campo = (name: string) => String(sample(name, row).value ?? '');
      const tipoVinculacion = campo('VINCULACION').toUpperCase();
      expect(getManualRegimen(tipoVinculacion)).toBe(campo('REGIMEN_NORMATIVO'));
      expect(getManualDefaultPtaHours(tipoVinculacion, 'TC')).toBe(campo('HORAS_PTA'));
      expect(validateManualBancoDocenteForm({
        documento_identidad: campo('DOCUMENTO_IDENTIDAD'), tipo_identificacion: campo('TIPO_DOCUMENTO'),
        nombreCompleto: campo('NOMBRE_COMPLETO'), periodoCarga: '2027-2', territorialNombre: campo('TERRITORIAL'),
        tipoVinculacion, dedicacion: 'TC', horasPta: campo('HORAS_PTA'), dedicacionHorasSemana: campo('DEDICACION_HORAS_SEMANA'),
        escalafon: campo('CATEGORIA_ESCALAFON'), fechaInicioVinculacion: campo('INICIO_VINCULACION'),
        fechaFinVinculacion: campo('FIN_VINCULACION'), actoAdministrativoVinculacion: campo('ACTO_ADMINISTRATIVO'),
        puntajeSalarial: campo('PUNTAJE_SALARIAL'), nivelFormacion: campo('NIVEL_FORMACION'),
        pregrado: campo('TITULO_PREGRADO'), nucleoTematico: campo('NUCLEO_TEMATICO'), perfilAcademico: campo('PERFIL_ACADEMICO'),
        correoInstitucional: campo('CORREO_INSTITUCIONAL'), correoAlternativo: campo('CORREO_PERSONAL'),
        telefono: campo('TELEFONO'), genero: campo('GENERO'), fechaNacimiento: campo('FECHA_NACIMIENTO'),
      })).toEqual({});
      expect(sample('ID_RUND', row).value).toBeNull();
      expect(sample('TITULO_POSDOCTORADO', row).value).toBeNull();
    }
    expect(sample('PUNTAJE_SALARIAL').value).toBe(125.5);
    expect(sample('PUNTAJE_SALARIAL', 4).value).toBe(175.25);
    expect(sample('FIN_VINCULACION').value).toBe('2027-12-15');
    expect(sample('FIN_VINCULACION', 4).value).toBeNull();
    expect(sheet.getCell('A2').note).toBeUndefined();
    expect(sheet.getCell('A5').value).toBeNull();
    await expect(parseBancoDocentesFile(asFile(buffer))).rejects.toThrow('no contiene registros');

    sheet.getRow(5).values = sheet.getRow(3).values;
    sheet.getCell('A5').value = '1020304050';
    sheet.getCell('C5').value = 'DOCENTE DE PRUEBA';
    sheet.getCell('I5').value = 'docente.prueba@esap.edu.co';
    const filled = await roundTrip(reloaded);
    const preview = await parseBancoDocentesFile(asFile(filled.buffer));
    expect(preview).toHaveLength(1);
    expect(preview[0]).toMatchObject({ fila: 5, identificador: '1020304050', datos: { __sourceRowNumber: 5 } });
  });

  it('el Excel de exportación conserva sus filas sin presentar el ejemplo de la plantilla', async () => {
    const { reloaded } = await roundTrip(await buildBancoDocentesWorkbook({
      rows: [{ DOCUMENTO_IDENTIDAD: '90000012' }], periodo: '2027-1',
    }));
    const sheet = reloaded.getWorksheet(BANCO_DOCENTES_SHEET_NAME)!;
    expect(sheet.getCell('A1').value).toMatch(/^ESAP .*Período 2027-1/);
    expect(sheet.getCell('A2').note).toBeUndefined();
    expect(sheet.getCell('A3').value).toBe('90000012');
  });

  it('una fila diligenciada en la plantilla se lee completa y válida', async () => {
    const fila: Record<string, string | number> = {
      DOCUMENTO_IDENTIDAD: 1020304050,
      TIPO_DOCUMENTO: 'CC',
      NOMBRE_COMPLETO: 'DOCENTE EJEMPLO ESAP',
      GENERO: 'Femenino',
      FECHA_NACIMIENTO: '15/06/1985',
      CORREO_INSTITUCIONAL: 'docente.ejemplo@esap.edu.co',
      VINCULACION: 'Periodo de Prueba',
      TERRITORIAL: 'SEDE_CENTRAL',
      DEDICACION: 'Tiempo Completo',
      HORAS_PTA: 800,
      CATEGORIA_ESCALAFON: 'Asistente',
      INICIO_VINCULACION: '20/01/2026',
      FIN_VINCULACION: 'Indefinido',
      ACTO_ADMINISTRATIVO: 'Resolución 001 de 2026',
      NIVEL_FORMACION: 'Maestría',
      TITULO_PREGRADO: 'Administrador Público',
      NUCLEO_TEMATICO: 'Administración Pública',
      PERFIL_ACADEMICO: 'Administrador Público, Magíster en Administración Pública',
    };
    const workbook = await buildBancoDocentesWorkbook({ periodo: '2026-1', rows: [fila] });
    const { buffer } = await roundTrip(workbook);
    const [row] = await parseBancoDocentesFile(asFile(buffer));

    expect(row.errores).toEqual([]);
    expect(row.estado).not.toBe('invalido');
    expect(row.fila).toBe(3);
    expect(row.datos).toMatchObject({
      documentNumber: '1020304050',
      vinculacion: 'Periodo de Prueba',
      territorial: 'Sede Central',
      fechaNacimiento: '1985-06-15',
      fechaInicioVinculacion: '2026-01-20',
      fechaFinVinculacion: null,
      horasAsignables: 800,
    });
  });

  it('una fila con los campos obligatorios vacíos se rechaza indicando cuáles faltan', async () => {
    const workbook = await buildBancoDocentesWorkbook({
      periodo: '2026-1',
      rows: [{ DOCUMENTO_IDENTIDAD: 99887766, NOMBRE_COMPLETO: 'SIN DATOS', VINCULACION: 'Ocasional' }],
    });
    const { buffer } = await roundTrip(workbook);
    const [row] = await parseBancoDocentesFile(asFile(buffer));

    expect(row.estado).toBe('invalido');
    expect(row.errores).toEqual(expect.arrayContaining([
      'Falta género.',
      'Falta fecha de nacimiento.',
      'Falta correo institucional.',
      'Falta categoría de escalafón.',
      'Falta inicio de vinculación.',
      'Falta acto administrativo.',
      'Falta nivel de formación.',
      'Falta título de pregrado.',
      'Falta núcleo temático.',
      'Falta perfil académico.',
    ]));
  });
});

describeConReferencia('parser de previsualización con el Excel de referencia completo', () => {
  it('lee los 263 docentes sin rechazar ninguno por formato', async () => {
    const buffer = readFileSync(REFERENCIA);
    const rows = await parseBancoDocentesFile(asFile(buffer, 'CargaDocentes_RUND_2025-1_FINAL.xlsx'));

    expect(rows).toHaveLength(263);
    expect(rows[0].fila).toBe(3);

    const rechazadas = rows.filter((r) => r.estado === 'invalido');
    const motivos = new Map<string, number>();
    rechazadas.forEach((r) => r.errores.forEach((e) => motivos.set(e, (motivos.get(e) || 0) + 1)));
    expect(Object.fromEntries(motivos)).toEqual({});
    expect(rechazadas).toHaveLength(0);
  });

  it('conserva Carrera1/Carrera2/Periodo de Prueba, los rangos de edad y "Indefinido"', async () => {
    const rows = await parseBancoDocentesFile(asFile(readFileSync(REFERENCIA)));
    const vinculaciones = new Set(rows.map((r) => (r.datos as any)?.vinculacion));
    expect(vinculaciones).toEqual(new Set(['Ocasional', 'Carrera1', 'Carrera2', 'Periodo de Prueba', 'Visitante', 'Especial']));

    const rangos = new Set(rows.map((r) => (r.datos as any)?.rangoEdad));
    expect(rangos).toEqual(new Set(['Menor de 35 años', 'De 36 a 45 años', 'De 46 a 55 años', 'De 56 a 65 años', 'Mayor de 65 años']));

    const indefinidos = rows.filter((r) => (r.datos as any)?.fechaFinVinculacion === null);
    expect(indefinidos).toHaveLength(104);
  });

  it('avisa (sin bloquear) los dos documentos con tipo "POR VERIFICAR"', async () => {
    const rows = await parseBancoDocentesFile(asFile(readFileSync(REFERENCIA)));
    const porVerificar = rows.filter((r) => r.advertencias.some((a) => a.includes('por verificar')));
    expect(porVerificar).toHaveLength(2);
    porVerificar.forEach((r) => expect(r.estado).toBe('advertencia'));
  });

  it('XLSX lee la misma hoja única del archivo', () => {
    const wb = XLSX.read(readFileSync(REFERENCIA), { type: 'buffer' });
    expect(wb.SheetNames).toEqual([BANCO_DOCENTES_SHEET_NAME]);
  });
});

describe('RUND-003 · hoja de títulos de formación del reporte', () => {
  const usuarios = [{ banco_docente: {
    documento_identidad: '90000012', nombre_completo: 'PEDRO NEL PAÍS', pregrado: 'Economista', maestria: 'Magíster en Gobierno',
    titulos_adicionales: { pregrado: ['Abogado'] },
  } }, { banco_docente: { documento_identidad: '90000013', nombre_completo: 'SIN ADICIONALES', pregrado: 'Contador' } }];

  it('incluye todos los títulos registrados y marca el precargado y los adicionales', () => {
    const filas = buildTitulosFormacionRows(usuarios);
    expect(filas.filter(f => f.documento === '90000012').map(f => [f.nivel, f.titulo, f.origen])).toEqual([
      ['Pregrado', 'Economista', 'Información precargada'],
      ['Pregrado', 'Abogado', 'Información adicional'],
      ['Maestría', 'Magíster en Gobierno', 'Información precargada'],
    ]);
    expect(filas.filter(f => f.documento === '90000013')).toHaveLength(1);
  });

  it('agrega la hoja al archivo solo cuando hay títulos y deja intacta la hoja oficial', async () => {
    const con = await buildBancoDocentesWorkbook({ rows: [{ DOCUMENTO_IDENTIDAD: '90000012' }], titulosFormacion: buildTitulosFormacionRows(usuarios) });
    expect(con.worksheets.map(w => w.name)).toEqual([BANCO_DOCENTES_SHEET_NAME, TITULOS_FORMACION_SHEET_NAME]);
    expect(con.getWorksheet(TITULOS_FORMACION_SHEET_NAME)!.getCell('D3').value).toBe('Abogado');
    const sin = await buildBancoDocentesWorkbook({ rows: [{ DOCUMENTO_IDENTIDAD: '90000012' }], titulosFormacion: [] });
    expect(sin.worksheets.map(w => w.name)).toEqual([BANCO_DOCENTES_SHEET_NAME]);
  });
});
