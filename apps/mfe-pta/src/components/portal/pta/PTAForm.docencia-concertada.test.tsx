import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PTAForm } from './PTAForm';
import { getDocenciaAprobada, getRegimenDocencia } from '../../../services/api/docenciaConcertadaApi';
import { getActivePeriodoAcademico, getBancoDocenteById, getCatalogoAsignaturas, getComponentesAprobacion, getPTAById, savePTA } from '../../../services/api/ptaApi';
import { getPerfilPortal } from '../portalApi';
import { docentePtaAlert } from './DocentePtaAlert';

vi.mock('../../../../../shell/src/services/api', () => ({ getBaseURL: () => 'http://localhost' }));
vi.mock('../../../services/api/docenciaConcertadaApi', () => ({ getRegimenDocencia: vi.fn(), getDocenciaAprobada: vi.fn() }));
vi.mock('../../../services/api/ptaApi', () => {
  const empty = () => Promise.resolve({ success: true, data: [] });
  return {
    getPTAById: vi.fn(), savePTA: vi.fn(),
    getCatalogoProgramas: empty, getCatalogoAsignaturas: vi.fn().mockImplementation(empty),
    getCatalogoTerritoriales: empty, getCatalogoCetaps: empty,
    getCatalogoActividadesInvestigacion: empty, getCatalogoActividadesExtension: empty,
    getCatalogoActividadesComplementarias: empty, getCatalogoActividadesAcademicoAdmin: empty,
    getCatalogoRolesInvestigacion: empty, getCatalogoSeccionesExtension: empty,
    getPeriodosAcademicos: empty, getRUNDDocente: empty, getComponentesAprobacion: vi.fn(),
    getCatalogoProgramasCascada: empty, getOfertaCetap: empty,
    getActivePeriodoAcademico: vi.fn().mockResolvedValue({ codigo: '2050-2' }),
    getBancoDocenteById: vi.fn(),
    getConfiguracionPTAGlobal: () => Promise.resolve({ success: true, data: {} }),
    requestPTAFirmaDocenteCode: vi.fn(), verifyPTAFirmaDocenteCode: vi.fn(),
    updatePTAStatus: vi.fn(), enviarAprobacionPTA: vi.fn(), validarReenvioPTA: vi.fn(),
    guardarFirmaDigitalPTA: vi.fn(),
  };
});
vi.mock('../portalApi', () => ({ getPerfilPortal: vi.fn() }));
vi.mock('../../esap/NotificationsContext', () => ({ useNotifications: () => ({ addNotification: vi.fn() }) }));
vi.mock('./IdentificacionDocentePanel', () => ({ IdentificacionDocentePanel: () => null }));
vi.mock('./FirmaElectronicaModal', () => ({ FirmaElectronicaModal: () => null }));
vi.mock('../../pta/FirmaDigitalPTA', () => ({ FirmaDigitalPTA: () => null }));

const asignaturas = [
  { id: 1, origen: 'programacion', editable: false, asignatura_id: 'A1', asignatura_nombre: 'Historia', asignatura_codigo: 'HIS-1', total_horas: 64, nivel_concertacion: 'pregrado' },
  { id: 2, origen: 'programacion', editable: false, asignatura_id: 'A2', asignatura_nombre: 'Economía', asignatura_codigo: 'ECO-2', total_horas: 108, nivel_concertacion: 'posgrado' },
];
const pta = { id: 'pta-1', estado: 'Borrador', periodo: '2050-2', horas_a_programar: 800, asignaturas };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCatalogoAsignaturas).mockResolvedValue({ success: true, data: [] });
  vi.mocked(getRegimenDocencia).mockResolvedValue('programacion');
  vi.mocked(getDocenciaAprobada).mockResolvedValue({ asignaturas: [], horas: 0, ptaVigente: null });
  vi.mocked(getActivePeriodoAcademico).mockResolvedValue({ codigo: '2050-2' } as any);
  vi.mocked(getBancoDocenteById).mockResolvedValue({ success: true, data: { horas_programables: 800 } });
  vi.mocked(getPerfilPortal).mockResolvedValue({ success: false } as any);
  vi.mocked(getPTAById).mockResolvedValue({ success: true, data: pta } as any);
  vi.mocked(getComponentesAprobacion).mockResolvedValue({ success: true, data: [
    { componente: 'academica_pregrado', estado: 'aprobado', scope: 'programacion' },
    { componente: 'academica_posgrado', estado: 'aprobado', scope: 'programacion' },
  ] } as any);
  vi.mocked(savePTA).mockResolvedValue({ success: true, data: { id: 'pta-1' } } as any);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Docencia del PTA según el régimen del backend', () => {
  it('al crear un PTA muestra la dedicación y las horas del RUND del periodo vigente', async () => {
    vi.mocked(getPerfilPortal).mockResolvedValue({ success: true, data: { dedicacion: 'Tiempo Completo' } } as any);
    vi.mocked(getBancoDocenteById).mockResolvedValue({ success: true, data: { dedicacion: 'Hora Cátedra', horas_programables: 0 } });
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" />);

    expect(await screen.findByText('Hora Cátedra')).toBeTruthy();
    await waitFor(() => expect(getBancoDocenteById).toHaveBeenCalledWith('docente-1', '2050-2'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalledWith(expect.objectContaining({
      dedicacion: 'Hora Cátedra', periodo: '2050-2', horas_a_programar: 0,
    })));
  });

  it('conserva el formulario si falla la consulta RUND y muestra el rechazo por inactividad devuelto al guardar', async () => {
    vi.mocked(getBancoDocenteById).mockRejectedValue(new Error('RUND no disponible'));
    vi.mocked(savePTA).mockResolvedValue({
      success: false, data: null, status: 400, message: 'El perfil RUND del docente está inactivo para el período 2050-2.',
    } as any);
    const aviso = vi.spyOn(docentePtaAlert, 'error');
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" />);

    await waitFor(() => expect(getBancoDocenteById).toHaveBeenCalledWith('docente-1', '2050-2'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(aviso).toHaveBeenCalledWith(expect.stringMatching(/perfil RUND.*inactivo.*2050-2/)));
  });

  it.each([true, false])('respeta el catálogo del programa aunque la carga general llegue antes=%s', async generalPrimero => {
    vi.mocked(getRegimenDocencia).mockResolvedValue('actual');
    vi.mocked(getPTAById).mockResolvedValue({ success: true, data: { ...pta, asignaturas: [
      { id: 1, programa_id: 'diurno', territorial_id: 'central', cetap_id: 'central', asignatura_id: '', pensum: '', total_horas: 0 },
    ] } } as any);
    let resolverGeneral!: (result: any) => void;
    let resolverPrograma!: (result: any) => void;
    const general = new Promise<any>(resolve => { resolverGeneral = resolve; });
    const programa = new Promise<any>(resolve => { resolverPrograma = resolve; });
    vi.mocked(getCatalogoAsignaturas).mockImplementation(id => id ? programa : general);
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" ptaId="pta-1" />);
    await waitFor(() => expect(getCatalogoAsignaturas).toHaveBeenCalledWith('diurno'));
    const select = screen.getByRole('combobox', { name: /Pensum/ }) as HTMLSelectElement;
    await waitFor(() => expect(select.disabled).toBe(true));
    const resolverCopiaGeneral = async () => {
      await act(async () => resolverGeneral({ success: true, data: ['AP_33', 'AP_34', 'AP_35', 'AP_36'].map((pensum, index) =>
        ({ id: String(index + 1), programaId: 'diurno', pensum })) }));
    };
    if (generalPrimero) {
      await resolverCopiaGeneral();
      expect(select.disabled).toBe(true);
    }
    await act(async () => resolverPrograma({ success: true, data: [
      { id: '1', programaId: 'diurno', pensum: 'AP_33' },
      { id: '3', programaId: 'diurno', pensum: 'AP_35' },
      { id: '5', programaId: 'nocturno', pensum: 'AP_34' },
    ] }));
    if (!generalPrimero) await resolverCopiaGeneral();
    await waitFor(() => expect(select.disabled).toBe(false));
    expect(Array.from(select.options).map(option => option.value).filter(Boolean)).toEqual(['AP_33', 'AP_35']);
    fireEvent.change(select, { target: { value: 'AP_35' } });
    expect(select.value).toBe('AP_35');
  });

  it('conserva las marcas de cruce y todas las horas de Docencia concertada', async () => {
    vi.mocked(getPTAById).mockResolvedValue({ success: true, data: {
      ...pta, asignaturas: asignaturas.map(asignatura => ({ ...asignatura,
        modalidad: 'PRESENCIAL', fecha_inicio: '2050-08-01', fecha_fin: '2050-08-31',
      })),
    } } as any);
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" ptaId="pta-1" />);
    expect(await screen.findByText(/el PTA podrá enviarse a aprobación con esta alerta/)).toBeTruthy();
    expect(screen.getAllByText('CRUCE DE FECHAS')).toHaveLength(2);
    expect(screen.getByText('172 h')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalled());
  });

  it('muestra la concertación aprobada, sus horas y total sin controles manuales', async () => {
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" ptaId="pta-1" />);
    expect(await screen.findByText('Aprobada en la concertación')).toBeTruthy();
    expect(screen.getByText('Historia')).toBeTruthy();
    expect(screen.getByText('Economía')).toBeTruthy();
    expect(screen.getByText('64 h')).toBeTruthy();
    expect(screen.getByText('108 h')).toBeTruthy();
    expect(screen.getByText('172 h')).toBeTruthy();
    expect(screen.getByText(/no se pueden editar ni agregar asignaturas a mano/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Agregar Asignatura' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: /Asignatura/ })).toBeNull();
    expect(getRegimenDocencia).toHaveBeenCalledWith({ ptaId: 'pta-1' });
  });

  it('mantiene el formulario manual cuando el backend indica régimen actual', async () => {
    vi.mocked(getRegimenDocencia).mockResolvedValue('actual');
    vi.mocked(getPTAById).mockResolvedValue({ success: true, data: { ...pta, asignaturas: [] } } as any);
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" ptaId="pta-1" />);
    const agregar = await screen.findByRole('button', { name: 'Agregar Asignatura' });
    fireEvent.click(agregar);
    expect(screen.queryByText('Aprobada en la concertación')).toBeNull();
    expect(screen.getByText(/Asignatura 1/)).toBeTruthy();
    expect(screen.queryByText(/No se pudo confirmar el régimen de Docencia/)).toBeNull();
  });

  it('si falla el régimen conserva la docencia manual y permite guardar', async () => {
    vi.mocked(getRegimenDocencia).mockRejectedValue(new Error('503'));
    vi.mocked(getPTAById).mockResolvedValue({ success: true, data: { ...pta, asignaturas: [] } } as any);
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" ptaId="pta-1" />);
    expect(await screen.findByText(/No se pudo confirmar el régimen de Docencia.*Si aparece un error al guardar, inténtalo más tarde/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Agregar Asignatura' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalled());
  });

  it('explica el 503 sin borrar lo ingresado en el formulario', async () => {
    vi.mocked(getRegimenDocencia).mockRejectedValue(new Error('Programación Académica no disponible'));
    vi.mocked(getPTAById).mockResolvedValue({ success: true, data: { ...pta, asignaturas: [] } } as any);
    vi.mocked(savePTA).mockResolvedValue({ success: false, data: null, status: 503, message: 'Service Unavailable' } as any);
    const aviso = vi.spyOn(docentePtaAlert, 'error');
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" ptaId="pta-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Agregar Asignatura' }));
    expect(screen.getByText(/Asignatura 1/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(aviso).toHaveBeenCalledWith(expect.stringMatching(/El PTA no se puede guardar ahora porque Programación Académica no está disponible.*Lo que ingresaste permanece en el formulario/)));
    expect(screen.getByText(/Asignatura 1/)).toBeTruthy();
    aviso.mockRestore();
  });

  it('si no hay periodo activo permite guardar con el formulario habitual', async () => {
    vi.mocked(getActivePeriodoAcademico).mockResolvedValue(null as any);
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" />);
    expect(await screen.findByText(/No se pudo confirmar el régimen de Docencia/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Agregar Asignatura' })).toBeTruthy();
    expect(getRegimenDocencia).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalled());
  });

  it('durante la carga muestra el formulario habitual sin aviso transitorio', async () => {
    vi.mocked(getRegimenDocencia).mockImplementation(() => new Promise(() => {}));
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" ptaId="pta-1" />);
    expect(await screen.findByRole('button', { name: 'Agregar Asignatura' })).toBeTruthy();
    expect(screen.queryByText(/Consultando el régimen de Docencia/)).toBeNull();
    expect(screen.queryByText(/No se pudo confirmar el régimen de Docencia/)).toBeNull();
  });

  it('tras crear el borrador consulta el PTA y muestra la docencia que llenó el backend', async () => {
    vi.mocked(getPTAById).mockResolvedValue({ success: true, data: pta } as any);
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" />);
    await waitFor(() => expect(getRegimenDocencia).toHaveBeenCalledWith({ periodo: '2050-2' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(getPTAById).toHaveBeenCalledWith('pta-1'));
    expect(await screen.findByText('Aprobada en la concertación')).toBeTruthy();
    expect(screen.getByText('172 h')).toBeTruthy();
  });

  // Reporte de Tomás: con la concertación ya aprobada, el formulario de un PTA NUEVO decía «la Docencia
  // llegará cuando se apruebe». La docencia aprobada se aplica al guardar, pero se ve desde el principio.
  it('PTA nuevo: muestra la docencia ya aprobada antes de guardar, como aprobada', async () => {
    vi.mocked(getDocenciaAprobada).mockResolvedValue({ asignaturas, horas: 172, ptaVigente: null });
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" />);
    expect(await screen.findByText('Historia')).toBeTruthy();
    expect(screen.getByText('Aprobada en la concertación')).toBeTruthy();
    expect(screen.getByText(/se incorpora a este PTA al guardarlo/)).toBeTruthy();
    expect(screen.getByText('172 h')).toBeTruthy();
    expect(screen.queryByText(/llegará al PTA cuando se apruebe/)).toBeNull();
    expect(getDocenciaAprobada).toHaveBeenCalledWith('2050-2');
  });

  it('PTA nuevo: al guardar no reenvía la vista previa (el servidor la aplica al crear)', async () => {
    vi.mocked(getDocenciaAprobada).mockResolvedValue({ asignaturas, horas: 172, ptaVigente: null });
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" />);
    await screen.findByText('Historia');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalled());
    const enviado: any = vi.mocked(savePTA).mock.calls[0][0];
    expect(enviado.asignaturas ?? enviado.datosEstructurados?.asignaturas ?? []).toEqual([]);
  });

  it('PTA nuevo: si ya hay un PTA del periodo, avisa que lo continúe y lleva a «Mis PTAs»', async () => {
    const volver = vi.fn();
    vi.mocked(getDocenciaAprobada).mockResolvedValue({ asignaturas, horas: 172, ptaVigente: { id: 'pta-9', estado: 'Borrador' } });
    render(<PTAForm onBack={volver} userPersonId="docente-1" />);
    expect(await screen.findByText(/Ya tiene un PTA de este periodo \(Borrador\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ir a mis PTAs' }));
    expect(volver).toHaveBeenCalled();
  });
});
