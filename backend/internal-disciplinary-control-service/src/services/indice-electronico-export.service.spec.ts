import {
  IndiceElectronicoExportService,
  limpiarNombreArchivo,
  normalizarAsuntoExpediente,
  normalizarTipologiaDocumental,
  construirDescripcionDocumento,
  formatearFechaDDMMAAAA,
  normalizarFormatoDocumento,
  normalizarTamanoKB,
  vincularAnexosADocumentosPrincipales,
  TRD_CODIGO_IDENTIFICACION_EXPEDIENTE,
  TRD_SERIE,
  TRD_SUBSERIE,
} from './indice-electronico-export.service';

describe('IndiceElectronicoExportService', () => {
  let service: IndiceElectronicoExportService;

  beforeEach(() => {
    service = new IndiceElectronicoExportService();
  });

  describe('limpiarNombreArchivo', () => {
    it('debe limpiar prefijos timestamp_uuid_', () => {
      const input = '1789006090889_dde3901a-80dc-434a-9e96-7cd2b5b3cd6b_Auto_Apertura.pdf';
      expect(limpiarNombreArchivo(input)).toBe('Auto_Apertura.pdf');
    });

    it('debe limpiar prefijos uuid_', () => {
      const input = 'dde3901a-80dc-434a-9e96-7cd2b5b3cd6b_Queja.docx';
      expect(limpiarNombreArchivo(input)).toBe('Queja.docx');
    });

    it('debe limpiar prefijos timestamp_', () => {
      const input = '1789006090889_Evidencia.xlsx';
      expect(limpiarNombreArchivo(input)).toBe('Evidencia.xlsx');
    });
  });

  describe('normalizarAsuntoExpediente', () => {
    it('elimina el prefijo ASUNTO: redundante y deduplica registros repetidos', () => {
      expect(normalizarAsuntoExpediente('ASUNTO: Irregularidad contractual; Irregularidad contractual')).toBe(
        'Irregularidad contractual',
      );
      expect(normalizarAsuntoExpediente('Incumplimiento de funciones\nIncumplimiento de funciones')).toBe(
        'Incumplimiento de funciones',
      );
      expect(normalizarAsuntoExpediente('Presunto acoso laboral - Presunto acoso laboral')).toBe(
        'Presunto acoso laboral',
      );
    });

    it('conserva cláusulas distintas sin alterar el asunto válido', () => {
      expect(normalizarAsuntoExpediente('Presunto incumplimiento de funciones - Territorial Antioquia')).toBe(
        'Presunto incumplimiento de funciones - Territorial Antioquia',
      );
    });
  });

  describe('normalizarTipologiaDocumental', () => {
    it('normaliza variantes heterogéneas a denominaciones uniformes', () => {
      expect(normalizarTipologiaDocumental('auto')).toBe('Auto');
      expect(normalizarTipologiaDocumental('Auto de Apertura')).toBe('Auto');
      expect(normalizarTipologiaDocumental('AUTO_INHIBITORIO')).toBe('Auto');
      expect(normalizarTipologiaDocumental('acta')).toBe('Acta');
      expect(normalizarTipologiaDocumental('Declaración juramentada')).toBe('Acta');
      expect(normalizarTipologiaDocumental('informes')).toBe('Informe');
      expect(normalizarTipologiaDocumental('Quejas y Denuncias')).toBe('Queja');
      expect(normalizarTipologiaDocumental('notificacion')).toBe('Notificación');
      expect(normalizarTipologiaDocumental('oficios')).toBe('Oficio');
      expect(normalizarTipologiaDocumental('evidencia')).toBe('Prueba documental');
      expect(normalizarTipologiaDocumental('Prueba Documental')).toBe('Prueba documental');
      expect(normalizarTipologiaDocumental('descargos')).toBe('Descargos');
      expect(normalizarTipologiaDocumental('fallo')).toBe('Fallo');
      expect(normalizarTipologiaDocumental('recurso')).toBe('Recurso');
    });

    it('infiere la tipología desde la descripción cuando el tipo viene como "otro" o vacío', () => {
      expect(normalizarTipologiaDocumental('otro', 'Acta de audiencia de pruebas.pdf')).toBe('Acta');
      expect(normalizarTipologiaDocumental('Documento', 'Informe de evaluación preliminar.pdf')).toBe('Informe');
      expect(normalizarTipologiaDocumental('', 'Queja ciudadana radicado 040.pdf')).toBe('Queja');
    });
  });

  describe('construirDescripcionDocumento', () => {
    it('traduce códigos técnicos de autos y amplía con descripción detallada', () => {
      const desc = construirDescripcionDocumento({
        descripcionPrincipal: 'AUTO_APERTURA_INDAGACION 001',
        descripcionDetallada: 'Indagación previa por presuntas irregularidades administrativas',
      });
      expect(desc).toBe(
        'Auto de Apertura de Indagación Previa No. 001 - Indagación previa por presuntas irregularidades administrativas',
      );
    });
  });

  describe('formatearFechaDDMMAAAA, normalizarFormatoDocumento y normalizarTamanoKB', () => {
    it('formatea fechas ISO, YYYYMMDD y DD/MM/AAAA a dd/mm/aaaa', () => {
      expect(formatearFechaDDMMAAAA('2026-01-10')).toBe('10/01/2026');
      expect(formatearFechaDDMMAAAA('2026-11-25T15:30:00.000Z')).toBe('25/11/2026');
      expect(formatearFechaDDMMAAAA('20260410')).toBe('10/04/2026');
      expect(formatearFechaDDMMAAAA('01/01/2023')).toBe('01/01/2023');
    });

    it('normaliza el formato de archivo según instructivo (ej. .pdf)', () => {
      expect(normalizarFormatoDocumento('PDF', 'doc.pdf')).toBe('.pdf');
      expect(normalizarFormatoDocumento('DOCX', 'queja.docx')).toBe('.docx');
      expect(normalizarFormatoDocumento('', 'imagen.JPG')).toBe('.jpg');
    });

    it('normaliza el tamaño siempre a KB (ej. 540 KB)', () => {
      expect(normalizarTamanoKB('540 KB')).toBe('540 KB');
      expect(normalizarTamanoKB('1.5 MB')).toBe('1536 KB');
      expect(normalizarTamanoKB('N/A', 20480)).toBe('20 KB');
      expect(normalizarTamanoKB('N/A', 0)).toBe('0 KB');
    });
  });

  describe('vincularAnexosADocumentosPrincipales', () => {
    it('vincula anexos uno a uno a su documento principal y hereda la fecha de creación del principal', () => {
      const docs = [
        {
          id: 'doc-principal-1',
          descripcionPrincipal: 'Queja disciplinaria inicial.pdf',
          tipologiaDocumental: 'queja',
          fechaCreacion: '2026-05-01',
          fechaIncorporacion: '2026-05-02',
        },
        {
          id: 'doc-anexo-1',
          descripcionPrincipal: '1789000001_Soporte_Contrato.pdf',
          tipologiaDocumental: 'anexo',
          documentoPrincipalId: 'doc-principal-1',
          fechaCreacion: '2026-05-10',
          fechaIncorporacion: '2026-05-10',
        },
        {
          id: 'doc-anexo-2',
          descripcionPrincipal: '1789000002_Evidencia_Correos.pdf',
          tipologiaDocumental: 'anexo',
          documentoPrincipalId: 'doc-principal-1',
          fechaCreacion: '2026-05-12',
          fechaIncorporacion: '2026-05-12',
        },
      ];

      const resultado = vincularAnexosADocumentosPrincipales(docs);

      // Documento principal relaciona los anexos uno a uno
      expect(resultado[0].anexosResueltos).toBe('1. Soporte_Contrato.pdf\n2. Evidencia_Correos.pdf');
      expect(resultado[0].fechaCreacionResuelta).toBe('01/05/2026');

      // Anexos quedan vinculados explícitamente y heredan la fecha de creación del documento principal
      expect(resultado[1].anexosResueltos).toBe('Anexo de: Queja disciplinaria inicial.pdf');
      expect(resultado[1].fechaCreacionResuelta).toBe('01/05/2026');
      expect(resultado[2].anexosResueltos).toBe('Anexo de: Queja disciplinaria inicial.pdf');
      expect(resultado[2].fechaCreacionResuelta).toBe('01/05/2026');
    });

    it('vincula automáticamente múltiples adjuntos de noticia inicial (ej. expediente P-040-2026 con 3 docs)', () => {
      const docs = [
        {
          id: 'adj-noticia-40-0',
          descripcionPrincipal: 'Queja_Oficial_P040.pdf',
          tipologiaDocumental: 'otro',
          esAdjuntoNoticia: true,
          fechaCreacion: '2026-08-05',
          fechaIncorporacion: '2026-08-05',
        },
        {
          id: 'adj-noticia-40-1',
          descripcionPrincipal: 'Soporte_Nomina.xlsx',
          tipologiaDocumental: 'otro',
          esAdjuntoNoticia: true,
          fechaCreacion: '2026-08-06',
          fechaIncorporacion: '2026-08-06',
        },
        {
          id: 'adj-noticia-40-2',
          descripcionPrincipal: 'Acta_Comite.pdf',
          tipologiaDocumental: 'otro',
          esAdjuntoNoticia: true,
          fechaCreacion: '2026-08-07',
          fechaIncorporacion: '2026-08-07',
        },
      ];

      const resultado = vincularAnexosADocumentosPrincipales(docs);
      expect(resultado[0].tipologiaResuelta).toBe('Queja');
      expect(resultado[0].anexosResueltos).toBe('1. Soporte_Nomina.xlsx\n2. Acta_Comite.pdf');
      expect(resultado[1].anexosResueltos).toBe('Anexo de: Queja_Oficial_P040.pdf');
      expect(resultado[1].fechaCreacionResuelta).toBe('05/08/2026');
      expect(resultado[2].anexosResueltos).toBe('Anexo de: Queja_Oficial_P040.pdf');
      expect(resultado[2].fechaCreacionResuelta).toBe('05/08/2026');
    });
  });

  describe('generar', () => {
    it('debe mostrar el enlace (link) real en el campo Acceso y conservar hipervínculo funcional', async () => {
      const expediente = {
        radicado: 'P-040-2026',
        asunto: 'Investigación preliminar',
        responsable: 'Abogado Instructor',
        fechaRadicacion: '2026-01-10',
      };

      const documentos = [
        {
          id: 'doc-1',
          descripcionPrincipal: 'Auto de Apertura de Indagación Preliminar.pdf',
          tipologiaDocumental: 'auto',
          anexos: '0',
          fechaCreacion: '2026-01-10',
          fechaIncorporacion: '2026-01-10',
          paginaInicio: 1,
          paginaFinal: 5,
          formato: 'PDF',
          tamanoKB: '120 KB',
          archivoAcceso: 'Auto_Apertura.pdf',
          urlAcceso: 'https://esap-qa.fabricasoftware.co/control-disciplinario/api/v1/disciplinary-autos/1234-5678/pdf',
        },
        {
          id: 'doc-2',
          descripcionPrincipal: 'Queja disciplinaria.docx',
          tipologiaDocumental: 'queja',
          anexos: 'Soporte_Anexo_1.pdf',
          fechaCreacion: '2026-01-11',
          fechaIncorporacion: '2026-01-11',
          paginaInicio: 6,
          paginaFinal: 10,
          formato: 'DOCX',
          tamanoKB: '45 KB',
          archivoAcceso: 'Queja.docx',
          urlAcceso: 'https://esap-qa.fabricasoftware.co/control-disciplinario/files/Queja.docx',
        },
      ];

      const workbook = await service.generar(expediente, documentos);
      expect(workbook).toBeDefined();

      const worksheet = workbook.getWorksheet('Formato EI-FO-020');
      expect(worksheet).toBeDefined();

      // Fila 10: Acceso contiene el link visible Y clicable (no solo el nombre de archivo)
      const valK10 = worksheet!.getCell('K10').value as any;
      expect(valK10.text).toBe(
        'https://esap-qa.fabricasoftware.co/control-disciplinario/api/v1/disciplinary-autos/1234-5678/pdf',
      );
      expect(valK10.hyperlink).toBe(valK10.text);

      // Tipologías normalizadas, fechas dd/mm/aaaa, formato .ext y tamaño en KB
      expect(worksheet!.getCell('C10').value).toBe('Auto');
      expect(worksheet!.getCell('D10').value).toBe('No aplica');
      expect(worksheet!.getCell('E10').value).toBe('10/01/2026');
      expect(worksheet!.getCell('F10').value).toBe('10/01/2026');
      expect(worksheet!.getCell('I10').value).toBe('.pdf');
      expect(worksheet!.getCell('J10').value).toBe('120 KB');

      // Fila 11: Queja con anexo relacionado 1 a 1 y link visible
      const valK11 = worksheet!.getCell('K11').value as any;
      expect(valK11.text).toBe('https://esap-qa.fabricasoftware.co/control-disciplinario/files/Queja.docx');
      expect(valK11.hyperlink).toBe(valK11.text);
      expect(worksheet!.getCell('C11').value).toBe('Queja');
      expect(worksheet!.getCell('D11').value).toBe('1. Soporte_Anexo_1.pdf');
      expect(worksheet!.getCell('I11').value).toBe('.docx');
    });

    it('no duplica el campo Asunto entre A8 y C8 y elimina cláusulas duplicadas', async () => {
      const expediente = {
        radicado: 'P-040-2026',
        asunto: 'ASUNTO: Presunto incumplimiento de deberes; Presunto incumplimiento de deberes',
        responsable: 'Dra. María González Pérez',
        fechaRadicacion: '2026-08-01',
      };

      const workbook = await service.generar(expediente, []);
      const worksheet = workbook.getWorksheet('Formato EI-FO-020')!;

      // A8 conserva únicamente la etiqueta oficial; C8 tiene el asunto único y limpio
      expect(worksheet.getCell('A8').value).toBe('ASUNTO:');
      expect(worksheet.getCell('C8').value).toBe('Presunto incumplimiento de deberes');
    });

    it('diligencia el bloque de Responsables completo (FIRMA, NOMBRE y PERIODO)', async () => {
      const expediente = {
        radicado: 'P-040-2026',
        asunto: 'Investigación disciplinaria',
        responsable: 'Dr. Carlos Ramírez',
        fechaRadicacion: '2026-08-01',
        estado: 'investigacion',
      };

      const workbook = await service.generar(expediente, []);
      const ws = workbook.getWorksheet('Formato EI-FO-020')!;

      expect(ws.getCell('A30').value).toBe('RESPONSABLES DE MANEJAR EL EXPEDIENTE ELECTRÓNICO');
      expect(ws.getCell('A31').value).toBe('FIRMA:');
      expect(ws.getCell('A32').value).toBe('NOMBRE:');
      expect(ws.getCell('B32').value).toBe('Dr. Carlos Ramírez');
      expect(String(ws.getCell('A33').value).trim()).toBe('PERIODO:');
      expect(ws.getCell('B33').value).toBe('01/08/2026 - Actualidad');
    });

    it('debe incluir en el bloque de identificación CÓDIGO IDENTIFICACIÓN EXPEDIENTE, NÚMERO DE EXPEDIENTE, SERIE y SUBSERIE vigentes', async () => {
      const expediente = {
        radicado: 'P-137-2026',
        asunto: 'Proceso Disciplinario Ordinario',
        responsable: 'Dra. María González Pérez',
      };

      const workbook = await service.generar(expediente, []);
      const worksheet = workbook.getWorksheet('Formato EI-FO-020')!;

      const valA6 = String(worksheet.getCell('A6').value);
      expect(valA6).toContain(`CÓDIGO IDENTIFICACIÓN EXPEDIENTE: ${TRD_CODIGO_IDENTIFICACION_EXPEDIENTE}`);
      expect(valA6).toContain('NÚMERO DE EXPEDIENTE: P-137-2026');
      expect(valA6).toContain('INSTRUMENTO ARCHIVÍSTICO: TRD V4 - TRD (2021 a Actualidad)');

      expect(worksheet.getCell('C6').value).toBe('UNIDAD ADMINISTRATIVA: DESPACHO DE LA DIRECCIÓN NACIONAL');
      expect(worksheet.getCell('F6').value).toBe('UNIDAD PRODUCTORA: 150 – OFICINA DE CONTROL INTERNO DISCIPLINARIO');
      expect(worksheet.getCell('A7').value).toBe(`SERIE: ${TRD_SERIE}`);
      expect(worksheet.getCell('C7').value).toBe(`SUBSERIE: ${TRD_SUBSERIE}`);
      expect(worksheet.getCell('F7').value).toBe('UBICACIÓN EXPEDIENTE EN SOPORTE FÍSICO: N/A');
    });

    it('debe respetar la clasificación histórica de expedientes ya registrados (ej. TRD V2)', async () => {
      const expedienteHistorico = {
        radicado: 'P-012-2012',
        asunto: 'Proceso Histórico Periodo 2',
        responsable: 'Abogado Anterior',
        codigoSerie: '780',
        nombreSerie: 'PROCESOS JURÍDICOS',
        codigoSubserie: '60',
        nombreSubserie: 'PROCESOS DISCIPLINARIOS',
        codigoIdentificacionExpediente: '12_160_780_60',
      };

      const workbook = await service.generar(expedienteHistorico, []);
      const worksheet = workbook.getWorksheet('Formato EI-FO-020')!;

      const valA6 = String(worksheet.getCell('A6').value);
      expect(valA6).toContain('NÚMERO DE EXPEDIENTE: P-012-2012');
      expect(valA6).toContain('CÓDIGO IDENTIFICACIÓN EXPEDIENTE: 12_160_780_60');
      expect(valA6).toContain('TRD V2 - TRD (2007 a 2014)');
      expect(worksheet.getCell('F6').value).toBe('UNIDAD PRODUCTORA: 10200 – OFICINA DE CONTROL INTERNO DISCIPLINARIO');
      expect(worksheet.getCell('A7').value).toBe('SERIE: 780 – PROCESOS JURÍDICOS');
      expect(worksheet.getCell('C7').value).toBe('SUBSERIE: 60 – PROCESOS DISCIPLINARIOS');
    });

    it('debe mostrar TVD y periodo 1998 a 2006 para expedientes del periodo 1', async () => {
      const expedienteV1 = {
        radicado: 'P-005-2004',
        asunto: 'Proceso Histórico TVD',
      };
      const workbook = await service.generar(expedienteV1, []);
      const worksheet = workbook.getWorksheet('Formato EI-FO-020')!;

      const valA6 = String(worksheet.getCell('A6').value);
      expect(valA6).toContain('INSTRUMENTO ARCHIVÍSTICO: TRD V1 - TVD (1998 a 2006)');
      expect(worksheet.getCell('F6').value).toBe('UNIDAD PRODUCTORA: 1101 – OFICINA DE CONTROL INTERNO DISCIPLINARIO');
      expect(worksheet.getCell('A7').value).toBe('SERIE: 75 – PROCESOS');
      expect(worksheet.getCell('C7').value).toBe('SUBSERIE: 01 – PROCESOS DISCIPLINARIOS');
    });

    it('debe mostrar "N/A" en SUBSERIE si un expediente no tiene subserie', async () => {
      const workbook = await service.generar(
        {
          radicado: 'P-045-2026',
          asunto: 'Investigación sin subserie documental',
          tieneSubserie: false,
        },
        [],
      );
      const worksheet = workbook.getWorksheet('Formato EI-FO-020')!;
      expect(worksheet.getCell('C7').value).toBe('SUBSERIE: N/A');
    });

    it('debe conservar estrictamente el encabezado oficial EI-FO-020 v01 (ambas hojas, código, versión, fecha, proceso y referencia)', async () => {
      const workbook = await service.generar(
        { radicado: 'P-040-2026', asunto: 'Proceso de verificación oficial' },
        [],
      );

      expect(workbook.getWorksheet('Formato EI-FO-020')).toBeDefined();
      expect(workbook.getWorksheet('Instructivo Indice electrónico')).toBeDefined();

      const worksheet = workbook.getWorksheet('Formato EI-FO-020')!;
      expect(String(worksheet.getCell('C1').value)).toContain('FORMATO ÍNDICE ELECTRÓNICO');
      expect(String(worksheet.getCell('I1').value)).toBe('CÓDIGO: EI-FO-020');
      expect(String(worksheet.getCell('I2').value)).toBe('VERSIÓN: 01');
      expect(String(worksheet.getCell('I3').value)).toBe('FECHA: 10/04/2024');
      expect(String(worksheet.getCell('A4').value)).toBe('Proceso: Efectividad Institucional');
      expect(String(worksheet.getCell('A5').value)).toBe(
        'Documento de referencia: Procedimiento Organizar archivos de gestión EI-PT-002 y Procedimiento Realizar transferencias de documentos al archivo central EI-PT-003',
      );

      // Verificar limpieza de numFmt defectuoso en tabla
      expect(worksheet.getCell('E10').numFmt).toBe('@');
      expect(worksheet.getCell('F10').numFmt).toBe('@');
      expect(worksheet.getCell('J10').numFmt).toBe('@');

      // Celdas combinadas oficiales preservadas
      const merges = worksheet.model.merges;
      expect(merges).toContain('A6:B6');
      expect(merges).toContain('C6:E6');
      expect(merges).toContain('F6:K6');
      expect(merges).toContain('A7:B7');
      expect(merges).toContain('C7:D7');
      expect(merges).toContain('A8:B8');
      expect(merges).toContain('C8:K8');
    });
  });
});
