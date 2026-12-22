import {
  claveIdempotenciaHistorial,
  esEstadoPtaEnFirme,
  esEstadoPtaFirme,
  exigirPtaEnFirme,
  normalizarEstadoPta,
  normalizarRegistrosHistorial,
  registrosDesdeDatosPta,
  RUND_HISTORIAL_MAX_REGISTROS,
  RUND_HISTORIAL_MAX_TEXTO,
  validarCedulaHistorial,
  validarPeriodoHistorial,
} from './rund-historial-academico';

const registro = (extra: Record<string, unknown> = {}) => ({
  setup: 'CETAP Villavicencio', territorial: 'Meta', programa: 'Administración Pública',
  asignatura: 'Gestión Pública', asignatura_codigo: 'GP-101', nucleo_tematico: 'Gestión', ...extra,
});

describe('REQ-RUND-F016: reglas puras del historial académico', () => {
  it.each(['En Firme', 'EN_FIRME', ' en  firme ', 'En firme'])('acepta «%s» como En Firme', (estado) => {
    expect(esEstadoPtaEnFirme(estado)).toBe(true);
    expect(() => exigirPtaEnFirme(estado)).not.toThrow();
  });

  it.each(['Borrador', 'BORRADOR', 'APROBADO', 'RADICADO', 'EN_EJECUCION', 'FINALIZADO', 'Firme', 'EN_FIRMEZA'])(
    'rechaza «%s» con 422 RUND_HISTORIAL_PTA_NO_EN_FIRME', (estado) => {
      expect(() => exigirPtaEnFirme(estado)).toThrow(expect.objectContaining({ status: 422, response: expect.objectContaining({ code: 'RUND_HISTORIAL_PTA_NO_EN_FIRME' }) }));
    },
  );

  it.each([undefined, null, '', '   ', 5])('exige estado_pta: %p → 400', (estado) => {
    expect(() => exigirPtaEnFirme(estado)).toThrow(expect.objectContaining({ status: 400, response: expect.objectContaining({ code: 'RUND_HISTORIAL_ESTADO_REQUERIDO' }) }));
  });

  it.each(['Aprobado', 'APROBADO_DEF', 'En Firme', 'Radicado', 'En Ejecución', 'Finalizado', 'Terminado'])(
    'esEstadoPtaFirme: «%s» es un estado en firme', (estado) => expect(esEstadoPtaFirme(estado)).toBe(true));

  it.each(['Borrador', 'Devuelto', 'Rechazado', 'Pendiente Jefatura', 'REVISION_DOCENTE_N1', '', null, undefined, 3])(
    'esEstadoPtaFirme: «%s» no es un estado en firme', (estado) => expect(esEstadoPtaFirme(estado)).toBe(false));

  describe('registrosDesdeDatosPta', () => {
    const asignatura = (extra: Record<string, unknown> = {}) => ({
      codigo: 'GP-101', nombre: 'Gestión Pública', programa_nombre_completo: 'Administración Pública',
      cetap_nombre: 'CETAP Villavicencio', territorial_nombre: 'Meta', ...extra,
    });

    it('mapea las mismas claves que lee el Macro Docente', () => {
      const r = registrosDesdeDatosPta({ asignaturas: [asignatura()] });
      expect(r.omitidas).toBe(0);
      expect(r.registros).toEqual([{
        setup: 'CETAP Villavicencio', territorial: 'Meta', programa: 'Administración Pública',
        asignatura_codigo: 'GP-101', asignatura: 'Gestión Pública', nucleo_tematico: null,
      }]);
    });

    it('acepta las grafías alternativas y objetos anidados', () => {
      const r = registrosDesdeDatosPta({ asignaturas: [{
        asignatura_codigo: 'X1', asignatura_nombre: 'Ética', programa: { nombre: 'Derecho' }, sede: { nombre: 'Sede Sur' }, territorial: { nombre: 'Sur' },
      }] });
      expect(r.registros[0]).toMatchObject({ asignatura_codigo: 'X1', asignatura: 'Ética', programa: 'Derecho', setup: 'Sede Sur', territorial: 'Sur' });
    });

    it('resuelve el programa por id cuando el PTA no trae el nombre y reporta los ids pendientes', () => {
      const datos = { asignaturas: [asignatura({ programa_nombre_completo: undefined, programa_id: 7 })] };
      const primera = registrosDesdeDatosPta(datos);
      expect(primera).toMatchObject({ registros: [], omitidas: 1, programaIdsPendientes: ['7'] });
      const segunda = registrosDesdeDatosPta(datos, new Map([['7', 'Contaduría']]));
      expect(segunda.registros[0].programa).toBe('Contaduría');
      expect(segunda.omitidas).toBe(0);
    });

    it('omite filas sin asignatura o sin programa y filas que no son objetos', () => {
      const r = registrosDesdeDatosPta({ asignaturas: [asignatura(), asignatura({ nombre: ' ' }), asignatura({ programa_nombre_completo: undefined }), null, 'x'] });
      expect(r.registros).toHaveLength(1);
      expect(r.omitidas).toBe(4);
    });

    it('recorta textos largos para no fallar la validación de longitud', () => {
      const r = registrosDesdeDatosPta({ asignaturas: [asignatura({ nombre: 'A'.repeat(500) })] });
      expect(r.registros[0].asignatura).toHaveLength(RUND_HISTORIAL_MAX_TEXTO);
      expect(() => normalizarRegistrosHistorial('100', '2026-2', r.registros)).not.toThrow();
    });

    it.each([null, undefined, {}, { asignaturas: 'no-es-lista' }])('sin asignaturas válidas (%p) devuelve vacío', (datos) => {
      expect(registrosDesdeDatosPta(datos)).toEqual({ registros: [], omitidas: 0, programaIdsPendientes: [] });
    });
  });

  it('normaliza el estado sin tildes ni espacios', () => {
    expect(normalizarEstadoPta('  En   Firme ')).toBe('EN_FIRME');
    expect(normalizarEstadoPta(null)).toBe('');
  });

  it('valida cédula y periodo (ceros iniciales conservados)', () => {
    expect(validarCedulaHistorial('001020304050')).toBe('001020304050');
    for (const mala of ['', '12.345', '12 3', 'abc', '1'.repeat(21), undefined, 123]) {
      expect(() => validarCedulaHistorial(mala)).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'RUND_CEDULA_INVALIDA' }) }));
    }
    expect(validarPeriodoHistorial('2026-2')).toBe('2026-2');
    for (const malo of ['2026-3', '2026', '26-1', '', undefined, 2026]) {
      expect(() => validarPeriodoHistorial(malo)).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'RUND_PERIODO_INVALIDO' }) }));
    }
  });

  it('la clave de idempotencia ignora tildes, mayúsculas y espacios, y distingue periodo, sede, programa y asignatura', () => {
    const base = { setup: 'CETAP Bogotá', programa: 'Administración Pública', asignaturaCodigo: null, asignatura: 'Gestión Pública' };
    const k = claveIdempotenciaHistorial('100', '2026-2', base);
    expect(claveIdempotenciaHistorial('100', '2026-2', { ...base, setup: ' cetap  BOGOTA ', asignatura: 'GESTION PUBLICA' })).toBe(k);
    expect(claveIdempotenciaHistorial('100', '2026-1', base)).not.toBe(k);
    expect(claveIdempotenciaHistorial('101', '2026-2', base)).not.toBe(k);
    expect(claveIdempotenciaHistorial('100', '2026-2', { ...base, setup: 'CETAP Tunja' })).not.toBe(k);
    expect(claveIdempotenciaHistorial('100', '2026-2', { ...base, programa: 'Otro' })).not.toBe(k);
    expect(claveIdempotenciaHistorial('100', '2026-2', { ...base, asignatura: 'Otra' })).not.toBe(k);
    expect(claveIdempotenciaHistorial('100', '2026-2', { ...base, asignaturaCodigo: 'GP-1' })).not.toBe(k);
  });

  it('normaliza registros y consolida repetidos del mismo envío', () => {
    const r = normalizarRegistrosHistorial('100', '2026-2', [registro(), registro({ nucleo_tematico: 'Otro núcleo', setup: ' CETAP  villavicencio ' }), registro({ asignatura: 'Ética', asignatura_codigo: 'ET-1' })]);
    expect(r).toHaveLength(2);
    expect(r.find((x) => x.asignaturaCodigo === 'GP-101')).toMatchObject({ programa: 'Administración Pública', nucleoTematico: 'Otro núcleo', setup: 'CETAP villavicencio' });
  });

  it('el orden de salida no depende del orden de entrada (evita interbloqueos entre envíos concurrentes)', () => {
    const a = registro({ asignatura: 'A', asignatura_codigo: 'A1' });
    const b = registro({ asignatura: 'B', asignatura_codigo: 'B1' });
    const c = registro({ asignatura: 'C', asignatura_codigo: 'C1' });
    const claves = (xs: unknown[]) => normalizarRegistrosHistorial('100', '2026-2', xs).map((x) => x.clave);
    expect(claves([a, b, c])).toEqual(claves([c, a, b]));
    expect(claves([a, b, c])).toEqual([...claves([a, b, c])].sort());
  });

  it('rechaza el carácter NUL (PostgreSQL no lo admite) en cualquier campo de texto', () => {
    for (const campo of ['setup', 'territorial', 'programa', 'asignatura', 'asignatura_codigo', 'nucleo_tematico']) {
      expect(() => normalizarRegistrosHistorial('100', '2026-2', [registro({ [campo]: 'mal\u0000dato' })])).toThrow(
        expect.objectContaining({ status: 400, response: expect.objectContaining({ code: 'RUND_HISTORIAL_REGISTRO_INVALIDO' }) }),
      );
    }
  });

  it('campos opcionales vacíos quedan en null y los obligatorios se exigen', () => {
    const [r] = normalizarRegistrosHistorial('100', '2026-2', [{ programa: 'P', asignatura: 'A', setup: '  ', territorial: null }]);
    expect(r).toMatchObject({ setup: null, territorial: null, asignaturaCodigo: null, nucleoTematico: null });
    for (const mal of [{ asignatura: 'A' }, { programa: 'P' }, { programa: ' ', asignatura: 'A' }, { programa: 'P', asignatura: 5 }, { programa: 'P', asignatura: 'A', setup: 7 }, { programa: 'P', asignatura: 'x'.repeat(301) }, 'texto', null, []]) {
      expect(() => normalizarRegistrosHistorial('100', '2026-2', [mal])).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'RUND_HISTORIAL_REGISTRO_INVALIDO' }) }));
    }
  });

  it('rechaza registros ausentes, vacíos o en exceso', () => {
    for (const mal of [undefined, [], 'x', {}]) {
      expect(() => normalizarRegistrosHistorial('100', '2026-2', mal)).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'RUND_HISTORIAL_REGISTROS_REQUERIDOS' }) }));
    }
    const muchos = Array.from({ length: RUND_HISTORIAL_MAX_REGISTROS + 1 }, (_, i) => registro({ asignatura: `A${i}`, asignatura_codigo: `C${i}` }));
    expect(() => normalizarRegistrosHistorial('100', '2026-2', muchos)).toThrow(expect.objectContaining({ response: expect.objectContaining({ code: 'RUND_HISTORIAL_REGISTROS_EXCEDIDOS' }) }));
    expect(normalizarRegistrosHistorial('100', '2026-2', muchos.slice(0, RUND_HISTORIAL_MAX_REGISTROS))).toHaveLength(RUND_HISTORIAL_MAX_REGISTROS);
  });
});
