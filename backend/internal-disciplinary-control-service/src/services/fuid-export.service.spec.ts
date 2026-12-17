import ExcelJS from 'exceljs';
import {
  FuidExportService,
  FuidItemDto,
  formatearFechaFuidAAAAMMDD,
  normalizarEstadoFuid,
  construirDescriptorIdentificacion,
  construirNombreUnidadDocumental,
  construirCodigoClasificacion,
  formatearTamanoFuid,
  construirNotasFuid,
} from './fuid-export.service';

describe('FuidExportService (EI-FO-003 v03)', () => {
  let service: FuidExportService;

  beforeEach(() => {
    service = new FuidExportService();
  });

  it('debe estar definido', () => {
    expect(service).toBeDefined();
  });

  describe('funciones auxiliares según Instructivo EI-FO-003 v03', () => {
    it('formatearFechaFuidAAAAMMDD convierte fechas a AAAA/MM/DD y registra "S.F." cuando falta fecha', () => {
      expect(formatearFechaFuidAAAAMMDD('2026-08-05')).toBe('2026/08/05');
      expect(formatearFechaFuidAAAAMMDD('2026-11-25T14:20:00.000Z')).toBe('2026/11/25');
      expect(formatearFechaFuidAAAAMMDD('14/09/2026')).toBe('2026/09/14');
      expect(formatearFechaFuidAAAAMMDD('20260830')).toBe('2026/08/30');
      expect(formatearFechaFuidAAAAMMDD('')).toBe('S.F.');
      expect(formatearFechaFuidAAAAMMDD(null)).toBe('S.F.');
      expect(formatearFechaFuidAAAAMMDD(undefined)).toBe('S.F.');
      expect(formatearFechaFuidAAAAMMDD('N/A')).toBe('S.F.');
    });

    it('normalizarEstadoFuid estandariza todos los estados del expediente disciplinario', () => {
      expect(normalizarEstadoFuid('INDAGACION_PREVIA')).toBe('Indagación');
      expect(normalizarEstadoFuid('valoracion')).toBe('Valoración');
      expect(normalizarEstadoFuid('En Proceso')).toBe('Investigación');
      expect(normalizarEstadoFuid('INVESTIGACION')).toBe('Investigación');
      expect(normalizarEstadoFuid('juzgamiento')).toBe('Juzgamiento');
      expect(normalizarEstadoFuid('ARCHIVADO')).toBe('Finalizado');
      expect(normalizarEstadoFuid('finalizado')).toBe('Finalizado');
      expect(normalizarEstadoFuid('radicada')).toBe('Radicada');
    });

    it('construirDescriptorIdentificacion siempre consigna el identificador del proceso (sin vacíos ni NED personal)', () => {
      expect(construirDescriptorIdentificacion({ radicado: 'P-051-2026' })).toBe('P-051-2026');
      expect(construirDescriptorIdentificacion({ radicado: 'P-051-2026', descriptorIdentificacion: '' })).toBe('P-051-2026');
      expect(construirDescriptorIdentificacion({ radicado: 'P-051-2026', descriptorIdentificacion: 'NED: Ana Lucía' })).toBe('P-051-2026');
    });

    it('construirNombreUnidadDocumental incluye información complementaria respetando reserva y protección de datos', () => {
      const nombre = construirNombreUnidadDocumental({
        radicado: 'P-051-2026',
        nombreDisciplinado: 'Ana Lucía Pérez',
        asunto: 'Presunto incumplimiento de deberes contractuales',
        estado: 'Indagación',
      });
      expect(nombre).toBe('Expediente Disciplinario P-051-2026 – Presunto incumplimiento de deberes contractuales');
      expect(nombre).not.toContain('Ana Lucía Pérez');
    });

    it('construirCodigoClasificacion genera el código TRD oficial de oficina, serie y subserie', () => {
      expect(construirCodigoClasificacion({ radicado: 'P-051-2026' })).toBe('150.250.05');
      expect(
        construirCodigoClasificacion({ radicado: 'P-051-2026', codigoIdentificacionExpediente: '12_150_250_05' }),
      ).toBe('12_150_250_05');
      expect(construirCodigoClasificacion({ radicado: 'P-012-2018' })).toBe('130.2.1330.60');
    });

    it('formatearTamanoFuid expresa siempre el tamaño en MB o GB conforme al instructivo', () => {
      expect(formatearTamanoFuid('1.45 MB')).toBe('1.45 MB');
      expect(formatearTamanoFuid('1536 KB')).toBe('1.50 MB');
      expect(formatearTamanoFuid('1536 KB (1.50 MB)')).toBe('1.50 MB');
      expect(formatearTamanoFuid(undefined, 2 * 1024 * 1024 * 1024)).toBe('2.00 GB');
      expect(formatearTamanoFuid('0 KB', 0)).toBe('0.00 MB');
    });

    it('construirNotasFuid registra consistentemente el estado y observaciones adicionales', () => {
      expect(construirNotasFuid({ radicado: 'P-051-2026', estado: 'indagacion' })).toBe('Estado: Indagación');
      expect(
        construirNotasFuid({
          radicado: 'P-053-2026',
          estado: 'valoracion',
          observacionesAdicionales: 'Con 3 documentos electrónicos',
        }),
      ).toBe('Estado: Valoración | Con 3 documentos electrónicos');
    });
  });

  describe('generar sobre plantilla oficial EI-FO-003 v03', () => {
    it('conserva las hojas, encabezado institucional (v03 del 14/09/2026), cabecera completa y firmas', async () => {
      const items: FuidItemDto[] = [
        {
          radicado: 'P-051-2026',
          nombreDisciplinado: 'Juan Pérez (dato reservado)',
          asunto: 'Presunto incumplimiento de funciones administrativas',
          fechaExtremaInicial: '2026/08/01',
          fechaExtremaFinal: '2026/10/14',
          cantidadDocumentos: 3,
          tamanoDocumentos: '1.45 MB',
          estado: 'Indagación',
          cerrado: false,
        },
        {
          radicado: 'P-053-2026',
          asunto: 'Presunta irregularidad en supervisión',
          fechaExtremaInicial: '2026/09/10',
          fechaExtremaFinal: '2026/11/20',
          cantidadDocumentos: 2,
          tamanoBytes: 512 * 1024,
          estado: 'Valoración',
          cerrado: false,
        },
        {
          radicado: 'P-040-2026',
          asunto: 'Proceso Disciplinario',
          fechaExtremaInicial: '',
          fechaExtremaFinal: '',
          cantidadDocumentos: 1,
          tamanoBytes: 0,
          estado: 'Finalizado',
          cerrado: true,
        },
      ];

      const workbook = await service.generar(items, {
        elaboradoPor: 'JUAN CARLOS RAMIREZ',
        cargoElaboradoPor: 'Profesional Universitario OCID',
        fechaGeneracion: new Date(2026, 10, 30), // 30/11/2026
      });

      // Hojas oficiales EI-FO-003 v03 presentes
      expect(workbook.getWorksheet('Formato')).toBeDefined();
      expect(workbook.getWorksheet('VALIDACIÓN DE DATOS')).toBeDefined();
      expect(workbook.getWorksheet('Instructivo')).toBeDefined();

      const ws = workbook.getWorksheet('Formato')!;

      // Encabezado oficial EI-FO-003 v03 (14/09/2026)
      expect(String(ws.getCell('D1').value)).toContain('FORMATO ÚNICO DE INVENTARIO DOCUMENTAL - FUID');
      expect(String(ws.getCell('D1').value)).toContain('EI-PT-002');
      expect(String(ws.getCell('D1').value)).toContain('EI-PT-003');
      expect(ws.getCell('V1').value).toBe('CÓDIGO: EI-FO-003');
      expect(ws.getCell('V2').value).toBe('VERSIÓN: 03');
      expect(ws.getCell('V3').value).toBe('FECHA: 14/09/2026');

      // Cabecera completa (Entidad, Unidad, Objeto, Oficina, Código, Año/Mes/Día, NT)
      expect(ws.getCell('D5').value).toBe('ESCUELA SUPERIOR DE ADMINISTRACIÓN PÚBLICA (ESAP)');
      expect(ws.getCell('K5').value).toBe('DESPACHO DE LA DIRECCIÓN NACIONAL');
      expect(ws.getCell('D6').value).toBe('Inventario Archivo de Gestión');
      expect(ws.getCell('K6').value).toBe('OFICINA DE CONTROL INTERNO DISCIPLINARIO');
      expect(ws.getCell('T6').value).toBe('150');
      expect(ws.getCell('V6').value).toBe('2026');
      expect(ws.getCell('W6').value).toBe('11');
      expect(ws.getCell('X6').value).toBe('30');
      expect(ws.getCell('Y6').value).toBeNull(); // NT vacío para archivo de gestión

      // Fila 13: P-051-2026 (expediente ABIERTO — debe tener Descriptor Y ambas Fechas Extremas!)
      expect(ws.getCell('B13').value).toBe(1);
      expect(ws.getCell('C13').value).toBe('150.250.05');
      expect(ws.getCell('D13').value).toBe('250 – PROCESOS JURÍDICOS');
      expect(ws.getCell('E13').value).toBe('05 – PROCESOS DISCIPLINARIOS');
      expect(ws.getCell('F13').value).toBe(
        'Expediente Disciplinario P-051-2026 – Presunto incumplimiento de funciones administrativas',
      );
      expect(String(ws.getCell('F13').value)).not.toContain('Juan Pérez');
      expect(ws.getCell('G13').value).toBe('P-051-2026'); // Descriptor nunca vacío
      expect(ws.getCell('H13').value).toBe('2026/08/01'); // Fecha inicial AAAA/MM/DD
      expect(ws.getCell('I13').value).toBe('2026/10/14'); // Fecha final AAAA/MM/DD incluso abierto
      expect(ws.getCell('J13').value).toBeNull();
      expect(ws.getCell('K13').value).toBe('X');
      expect((ws.getCell('R13').value as any).hyperlink).toContain('radicado=P-051-2026');
      expect(ws.getCell('S13').value).toBe(3);
      expect(ws.getCell('T13').value).toBe('1.45 MB');
      expect(ws.getCell('U13').value).toBeNull(); // Consecutivo de bodega exclusivo Archivo/GAD
      expect(ws.getCell('V13').value).toBe('Estado: Indagación');

      // Fila 14: P-053-2026 (abierto en Valoración)
      expect(ws.getCell('G14').value).toBe('P-053-2026');
      expect(ws.getCell('H14').value).toBe('2026/09/10');
      expect(ws.getCell('I14').value).toBe('2026/11/20');
      expect(ws.getCell('T14').value).toBe('0.50 MB');
      expect(ws.getCell('V14').value).toBe('Estado: Valoración');

      // Fila 15: P-040-2026 sin fechas -> debe registrar "S.F."
      expect(ws.getCell('G15').value).toBe('P-040-2026');
      expect(ws.getCell('H15').value).toBe('S.F.');
      expect(ws.getCell('I15').value).toBe('S.F.');
      expect(ws.getCell('V15').value).toBe('Estado: Finalizado');

      // Bloque de firmas (fila 36..40) — conserva etiquetas y diligencia valores en celdas oficiales
      expect(String(ws.getCell('B36').value).trim()).toBe('ELABORADO POR:');
      expect(ws.getCell('D36').value).toBe('JUAN CARLOS RAMIREZ');
      expect(ws.getCell('D37').value).toBe('Profesional Universitario OCID');
      expect(ws.getCell('D40').value).toBe('2026/11/30'); // Formato AAAA/MM/DD según Instructivo
      expect(ws.getCell('V36').value).toBeNull(); // Recibido por vacío (exclusivo Archivo Central)
    });

    it('soporta más de 22 expedientes desplazando el bloque de firmas y manteniendo integridad XLSX', async () => {
      const items: FuidItemDto[] = Array.from({ length: 25 }, (_, i) => ({
        radicado: `P-${String(i + 1).padStart(3, '0')}-2026`,
        asunto: `Expediente de prueba ${i + 1}`,
        fechaExtremaInicial: '2026/08/01',
        fechaExtremaFinal: '2026/11/15',
        cantidadDocumentos: 2,
        tamanoBytes: 1024 * 1024,
        estado: i % 2 === 0 ? 'Indagación' : 'Juzgamiento',
        cerrado: false,
      }));

      const workbook = await service.generar(items, {
        elaboradoPor: 'RESPONSABLE OCID',
        cargoElaboradoPor: 'Jefe OCID',
      });

      // Serializar a buffer y re-leer para verificar integridad XLSX
      const buffer = await workbook.xlsx.writeBuffer();
      const reloaded = new ExcelJS.Workbook();
      await reloaded.xlsx.load(buffer as any);

      const ws = reloaded.getWorksheet('Formato')!;
      expect(ws.getCell('B37').value).toBe(25);
      expect(ws.getCell('G37').value).toBe('P-025-2026');
      expect(ws.getCell('V37').value).toBe('Estado: Indagación');

      // Pie desplazado en +3 filas (36 + 3 = 39)
      expect(ws.getCell('D39').value).toBe('RESPONSABLE OCID');
      expect(ws.getCell('D40').value).toBe('Jefe OCID');
    }, 15000);
  });
});
