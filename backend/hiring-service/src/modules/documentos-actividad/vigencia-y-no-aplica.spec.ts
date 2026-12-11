import { pendientesDeLaLista, venceEl, nombreDelPendiente } from './requisitos';
import { vigenciaValida } from '../configuracion/documentos-requeridos.service';

/** Vigencia de los documentos y «No aplica» en los opcionales (169, MEJ-015). */
describe('vigencia de un documento', () => {
  const sinFestivos = new Set<string>();

  it('en días calendario vale hasta el día que completa el plazo', () => {
    expect(venceEl({ controlaVigencia: true, vigenciaDias: 30, vigenciaTipoDias: 'CALENDARIO' }, '2026-03-01', sinFestivos)).toBe(
      '2026-03-31',
    );
  });

  it('en días hábiles salta fines de semana y festivos', () => {
    // Viernes 4 de dic. de 2026 + 3 hábiles, con el martes 8 festivo: lun 7, mié 9, jue 10.
    expect(
      venceEl({ controlaVigencia: true, vigenciaDias: 3, vigenciaTipoDias: 'HABILES' }, '2026-12-04', new Set(['2026-12-08'])),
    ).toBe('2026-12-10');
  });

  it('sin vigencia activada no vence', () => {
    expect(venceEl({ controlaVigencia: false, vigenciaDias: 30, vigenciaTipoDias: 'CALENDARIO' }, '2020-01-01', sinFestivos)).toBeNull();
  });

  it('la configuración exige días y tipo al activarla, y la limpia al apagarla', () => {
    expect(() => vigenciaValida(true, null, 'HABILES')).toThrow(/cuántos días/);
    expect(() => vigenciaValida(true, 30, null)).toThrow(/hábiles o calendario/);
    expect(vigenciaValida(false, 30, 'HABILES')).toEqual({ controlaVigencia: false, vigenciaDias: null, vigenciaTipoDias: null });
    expect(vigenciaValida(true, 30, 'CALENDARIO')).toEqual({ controlaVigencia: true, vigenciaDias: 30, vigenciaTipoDias: 'CALENDARIO' });
  });
});

describe('lo que traba la actividad', () => {
  const req = (codigo: string, extra: Record<string, unknown> = {}) => ({ codigo, obligatorio: false, ...extra });
  const hoy = '2026-12-09';

  it('un opcional se carga o se marca «No aplica»; sin ninguna de las dos, traba', () => {
    const pendientes = pendientesDeLaLista(
      [req('cargado'), req('justificado'), req('en-blanco'), req('consulta', { informativo: true })],
      [{ codigo: 'cargado' }],
      ['justificado'],
      hoy,
      new Set(),
    );
    expect(pendientes.map((p) => [p.requisito.codigo, p.motivo])).toEqual([['en-blanco', 'SIN_RESOLVER']]);
  });

  it('un obligatorio sin cargar traba aunque lo marquen «No aplica»', () => {
    const [p] = pendientesDeLaLista([req('memo', { obligatorio: true })], [], ['memo'], hoy, new Set());
    expect(p.motivo).toBe('SIN_CARGAR');
  });

  it('uno cargado pero vencido traba hasta que se sustituya', () => {
    const antecedentes = req('antecedentes', {
      obligatorio: true,
      controlaVigencia: true,
      vigenciaDias: 30,
      vigenciaTipoDias: 'CALENDARIO',
    });
    const vencido = pendientesDeLaLista([antecedentes], [{ codigo: 'antecedentes', fechaExpedicion: '2026-11-01' }], [], hoy, new Set());
    expect(vencido).toEqual([{ requisito: antecedentes, motivo: 'VENCIDO', vencio: '2026-12-01' }]);
    expect(nombreDelPendiente('Antecedentes', 'VENCIDO', '2026-12-01')).toBe('Antecedentes (vencido el 2026-12-01)');

    const alDia = pendientesDeLaLista([antecedentes], [{ codigo: 'antecedentes', fechaExpedicion: '2026-11-20' }], [], hoy, new Set());
    expect(alDia).toEqual([]);
  });
});
