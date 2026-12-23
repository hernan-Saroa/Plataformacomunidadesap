import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PortalDocentePTA } from './PortalDocentePTA';
import { getPTAsByDocente, getPTAById, getComponentesAprobacion, getAprobacionTerritorial, getMisSolicitudesPTA, getBancoDocenteById, getMisPeriodosPTA } from '../../../services/api/ptaApi';

const sync = vi.hoisted(() => ({ options: null as any, solicitudModal: null as any }));
vi.mock('./SolicitudPTAModal', () => ({
  SolicitudPTAModal: (props: any) => {
    sync.solicitudModal = props;
    return <div role="dialog" aria-label="Solicitudes PTA" />;
  },
}));
vi.mock('../../../hooks/usePTARealtimeSync', () => ({
  usePTARealtimeSync: (options: any) => { sync.options = options; return { lastSyncTime: 'sync', unreadEvents: [] }; },
}));
vi.mock('../../pta/PTASyncIndicator', () => ({ PTASyncIndicator: () => null }));
vi.mock('../../../../../shell/src/services/api', () => ({ getBaseURL: () => 'http://localhost' }));
vi.mock('../../esap/NotificationsContext', () => ({ useNotifications: () => ({ addNotification: vi.fn() }) }));
vi.mock('./PTAForm', () => ({ PTAForm: ({ periodoInicial, ptaId }: any) =>
  <textarea aria-label="Borrador local" data-periodo={periodoInicial} data-pta={ptaId ?? 'nuevo'} /> }));
vi.mock('./VistasV11V15PTA', () => ({}));
vi.mock('./IdentificacionDocentePanel', () => ({ IdentificacionDocentePanel: () => null }));
vi.mock('./ReportePTAInstitucional', () => ({
  ReportePTAInstitucional: ({ pta, componentesAprobacion, aprobacionTerritorial }: any) =>
    <div data-testid="reporte">{pta.estado}|{componentesAprobacion[0]?.estado}|{aprobacionTerritorial[0]?.estado}</div>,
}));
vi.mock('./PTAResumenPrint', () => ({
  PTAResumenPrint: ({ pta, componentesAprobacion, aprobacionTerritorial }: any) =>
    <div data-testid="impresion">{pta?.estado}|{componentesAprobacion[0]?.estado}|{aprobacionTerritorial[0]?.estado}</div>,
}));
vi.mock('../../../services/api/ptaApi', () => ({
  getActivePeriodoAcademico: vi.fn().mockResolvedValue({ codigo: '2026-1', estado: 'en_curso' }),
  getPTAsByDocente: vi.fn(),
  getPTAById: vi.fn(),
  getComponentesAprobacion: vi.fn(),
  getAprobacionTerritorial: vi.fn(),
  getMisSolicitudesPTA: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getBancoDocenteById: vi.fn().mockResolvedValue({ success: false }),
  getMisPeriodosPTA: vi.fn().mockResolvedValue({ success: false, data: [] }),
}));

const pta = { id: 'pta-1', periodo: '2026-1', estado: 'Pendiente Jefatura', docente_nombre: 'Docente de prueba', total_horas_programadas: 192, horas_docencia: 192, asignaturas: [] };
beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.mocked(getMisPeriodosPTA).mockResolvedValue({ success: false, data: [] });
  vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [pta] });
  vi.mocked(getPTAById).mockResolvedValue({ success: true, data: pta });
  vi.mocked(getComponentesAprobacion).mockResolvedValue({ success: true, data: [{ componente: 'academica_pregrado', estado: 'pendiente' }] });
  vi.mocked(getAprobacionTerritorial).mockResolvedValue({ success: true, data: [{ estado: 'pendiente' }] });
  vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: true, data: [] });
  vi.mocked(getBancoDocenteById).mockResolvedValue({ success: false, data: null } as any);
});
afterEach(cleanup);
const mount = () => render(<PortalDocentePTA onBack={() => {}} userPersonId="docente-1" userName="Docente de prueba" userEmail="docente@example.test" />);
async function approveRemotely() {
  vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [{ ...pta, estado: 'Aprobado' }] });
  vi.mocked(getPTAById).mockResolvedValue({ success: true, data: { ...pta, estado: 'Aprobado' } });
  vi.mocked(getComponentesAprobacion).mockResolvedValue({ success: true, data: [{ componente: 'academica_pregrado', estado: 'aprobado' }] });
  vi.mocked(getAprobacionTerritorial).mockResolvedValue({ success: true, data: [{ estado: 'aprobado' }] });
  await act(async () => { sync.options.onRefresh(); });
}

describe('un PTA por periodo', () => {
  const futuro = { ...pta, id: 'pta-futuro', periodo: '2026-2', estado: 'Borrador' };
  const periodos = [
    { codigo: '2026-1', tipo: 'semestral', estado: 'en_curso', fechaInicio: '2026-02-01', fechaFin: '2026-06-10', ptas: [{ id: 'pta-1', estado: 'Pendiente Jefatura' }], puede_crear: false, motivo_no_crear: 'Ya tiene un Plan de Trabajo del periodo 2026-1.' },
    { codigo: '2026-INT', nombre: 'Interperiodo', tipo: 'personalizado', extraordinario: true, estado: 'en_curso', fechaInicio: '2026-06-15', fechaFin: '2026-07-20', ptas: [], puede_crear: true, motivo_no_crear: null },
    { codigo: '2026-2', tipo: 'semestral', estado: 'planeacion', fechaInicio: '2026-08-01', fechaFin: '2026-12-10', ptas: [{ id: 'pta-futuro', estado: 'Borrador' }], puede_crear: false, motivo_no_crear: 'Ya tiene un Plan de Trabajo del periodo 2026-2.' },
  ];
  beforeEach(() => {
    vi.mocked(getMisPeriodosPTA).mockResolvedValue({ success: true, data: periodos });
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [pta, futuro] });
  });
  const boton = (codigo: string) => screen.findByRole('button', { name: new RegExp(`^Periodo ${codigo}`) });

  it('muestra cada periodo con nombre, fechas y estado del PTA, y empieza en el institucional', async () => {
    mount();
    expect((await boton('2026-1')).getAttribute('aria-pressed')).toBe('true');
    const inter = await boton('2026-INT');
    expect(inter.textContent).toContain('Interperiodo');
    expect(inter.textContent).toContain('15 jun 2026 al 20 jul 2026');
    expect(inter.textContent).toContain('extraordinario');
    expect(inter.textContent).toContain('Sin PTA');
    expect((await boton('2026-1')).textContent).toContain('Pendiente de aprobación');
    expect((await boton('2026-2')).textContent).toContain('Borrador');
  });

  it('con un borrador de otro periodo se crea el del interperiodo, y el formulario queda en ese periodo', async () => {
    mount();
    fireEvent.click(await boton('2026-INT'));
    fireEvent.click(await screen.findByRole('button', { name: 'Crear PTA 2026-INT' }));
    const formulario = screen.getByRole('textbox', { name: 'Borrador local' });
    expect(formulario.getAttribute('data-periodo')).toBe('2026-INT');
    expect(formulario.getAttribute('data-pta')).toBe('nuevo');
  });

  it('recuerda el periodo al recargar; la pestaña manda sobre el último usado en otra', async () => {
    const { unmount } = mount();
    fireEvent.click(await boton('2026-2'));
    await waitFor(async () => expect((await boton('2026-2')).getAttribute('aria-pressed')).toBe('true'));
    unmount();
    window.localStorage.setItem('pta-periodo:docente-1', '2026-INT'); // lo cambió otra pestaña
    mount();
    expect((await boton('2026-2')).getAttribute('aria-pressed')).toBe('true');
    cleanup();
    window.sessionStorage.clear(); // sesión nueva: vuelve al último usado
    mount();
    expect((await boton('2026-INT')).getAttribute('aria-pressed')).toBe('true');
  });

  it('un periodo recordado que ya no existe no deja la pantalla vacía', async () => {
    window.localStorage.setItem('pta-periodo:docente-1', '2019-1');
    mount();
    expect((await boton('2026-1')).getAttribute('aria-pressed')).toBe('true');
  });

  it('explica por qué no se puede crear en el periodo elegido', async () => {
    vi.mocked(getMisPeriodosPTA).mockResolvedValue({ success: true, data: [periodos[0],
      { ...periodos[1], puede_crear: false, motivo_no_crear: 'Se requiere un perfil RUND vigente para crear un PTA del período 2026-INT.' }] });
    mount();
    fireEvent.click(await boton('2026-INT'));
    expect(await screen.findByText(/perfil RUND vigente/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Crear PTA/ })).toBeNull();
  });
});

describe('portal docente sin recarga manual', () => {
  it('habilita Crear PTA a un docente de planta del período activo', async () => {
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [] });
    vi.mocked(getBancoDocenteById).mockResolvedValue({ success: true, data: {
      periodo_carga: '2026-1', clase_docente: 'PLANTA', estado: 'ACTIVO', dedicacion_codigo: 'TC', horas_programables: 720,
    } } as any);
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Crear PTA 2026-1' }));
    expect(screen.getByRole('textbox', { name: 'Borrador local' })).toBeTruthy();
  });

  it('oculta Crear PTA a Cátedra aunque exista una solicitud de creación aprobada', async () => {
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [] });
    vi.mocked(getBancoDocenteById).mockResolvedValue({ success: true, data: {
      periodo_carga: '2026-1', clase_docente: 'CATEDRA', estado: 'ACTIVO', dedicacion_codigo: 'MT', horas_programables: 800,
    } } as any);
    vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: true, data: [
      { id: 'sol-1', tipoSolicitud: 'creacion', estado: 'aprobado' },
    ] });
    mount();
    expect(await screen.findByText('La creación de PTA está habilitada para docentes de planta.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Crear PTA/ })).toBeNull();
  });

  it('conserva la solicitud de edición conocida ante un fallo y aplica su autorización sin recargar', async () => {
    const solicitud = { id: 'sol-edicion', ptaId: pta.id, tipoSolicitud: 'edicion_componentes',
      estado: 'pendiente', componentes: ['investigacion'], notificacionLeida: false };
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [{ ...pta, estado: 'Aprobado' }] });
    vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: true, data: [solicitud] });
    mount();
    await screen.findByTitle('Tienes una solicitud PTA en revisión.');
    vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: false, data: [] });
    await act(async () => { await sync.options.onRefresh(); });
    expect(screen.getByTitle('Tienes una solicitud PTA en revisión.')).toBeTruthy();
    vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: true, data: [{ ...solicitud, estado: 'aprobado' }] });
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [{ ...pta, estado: 'REVISION_DOCENTE_N2' }] });
    await act(async () => { await sync.options.onRefresh(); });
    expect(await screen.findByText('Solicitud aprobada')).toBeTruthy();
    expect(screen.getByText('Los componentes seleccionados ya están habilitados para edición en el mismo PTA.')).toBeTruthy();
    expect(screen.queryByTitle('Tienes una solicitud PTA en revisión.')).toBeNull();
    vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: true, data: [{ ...solicitud, estado: 'gestionada' }] });
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [{ ...pta, estado: 'Aprobado' }] });
    await act(async () => { await sync.options.onRefresh(); });
    expect(await screen.findByText('Solicitud completada')).toBeTruthy();
  });

  it('al cambiar de docente descarta las solicitudes conocidas aunque falle la nueva consulta', async () => {
    vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: true, data: [{ id: 'sol-docente-1',
      ptaId: pta.id, tipoSolicitud: 'edicion_componentes', estado: 'pendiente', componentes: ['investigacion'] }] });
    const { rerender } = mount();
    await screen.findByTitle('Tienes una solicitud PTA en revisión.');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir solicitudes de Plan de Trabajo Académico' }));
    expect(screen.getByRole('dialog', { name: 'Solicitudes PTA' })).toBeTruthy();
    const formularioAnterior = sync.solicitudModal;
    vi.mocked(getMisSolicitudesPTA).mockResolvedValue({ success: false, data: [] });
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [] });
    rerender(<PortalDocentePTA onBack={() => {}} userPersonId="docente-2" userName="Otro docente" userEmail="otro@example.test" />);
    await waitFor(() => expect(getMisSolicitudesPTA).toHaveBeenCalledWith('docente-2'));
    expect(screen.queryByTitle('Tienes una solicitud PTA en revisión.')).toBeNull();
    expect(screen.queryByText('Solicitud aprobada')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Solicitudes PTA' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir solicitudes de Plan de Trabajo Académico' }));
    expect(sync.solicitudModal.docenteId).toBe('docente-2');
    const consultas = vi.mocked(getMisSolicitudesPTA).mock.calls.length;
    await act(async () => { formularioAnterior.onSuccess(); formularioAnterior.onClose(); });
    expect(getMisSolicitudesPTA).toHaveBeenCalledTimes(consultas);
    expect(screen.getByRole('dialog', { name: 'Solicitudes PTA' })).toBeTruthy();
  });

  it('actualiza Investigación al revisar y aprobar sin recarga manual, y conserva ambos estados al volver a abrir', async () => {
    const research = { ...pta, horas_investigacion: 232, investigacion_proyecto: { nombre: 'Proyecto', horas_solicitadas: 200 },
      investigacion_actividades: [{ nombre: 'Actividad', horas_total: 32 }],
      componentes_estado: [{ key: 'investigacion', estado: 'en_revision', aplica: true, horas: 232 }],
    };
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [research] });
    const { unmount } = mount();
    const card = () => screen.getByText('Investigación').parentElement!;
    await waitFor(() => expect(within(card()).getByText('En revisión')).toBeTruthy());
    const reviewed = { ...research, componentes_estado: [{ key: 'investigacion', estado: 'pendiente', aplica: true, horas: 232 }],
      componentes_revision_estado: [{ componente: 'investigacion', subseccion: 'general', estado: 'revisado' }],
      componentes_aprobacion_estado: [{ componente: 'investigacion', estado: 'pendiente', revision_completa: true }],
    };
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [reviewed] });
    await act(async () => { sync.options.onRefresh(); });
    await waitFor(() => expect(within(card()).getByText('Pendiente')).toBeTruthy());
    expect(within(card()).queryByText('En revisión')).toBeNull();
    expect(within(card()).queryByText('Aprobado')).toBeNull();
    unmount();
    const reloaded = mount();
    await waitFor(() => expect(within(card()).getByText('Pendiente')).toBeTruthy());
    expect(within(card()).queryByText('En revisión')).toBeNull();

    const approved = { ...reviewed, estado: 'Aprobado',
      componentes_estado: [{ key: 'investigacion', estado: 'aprobado', aplica: true, horas: 232 }],
      componentes_aprobacion_estado: [{ componente: 'investigacion', estado: 'aprobado', revision_completa: true }],
    };
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [approved] });
    await act(async () => { sync.options.onRefresh(); });
    await waitFor(() => expect(within(card()).getByText('Aprobado')).toBeTruthy());
    expect(within(card()).queryByText('En revisión')).toBeNull();
    expect(within(card()).queryByText('Pendiente')).toBeNull();
    reloaded.unmount();
    mount();
    await waitFor(() => expect(within(card()).getByText('Aprobado')).toBeTruthy());
  });

  it('muestra el nombre del docente en el historial antiguo y oculta identificadores de autores desconocidos', async () => {
    vi.mocked(getPTAById).mockResolvedValue({ success: true, data: { ...pta, historialEstados: [
      { id: 'h1', estadoNuevo: 'Borrador', actorId: 'docente-1', actorRol: 'Docente' },
      { id: 'h2', estadoNuevo: 'Pendiente Jefatura', actorId: '413f1db0-c89e-4d20-9935-eb89beed6355', actorRol: 'Revisor' },
    ] } });
    mount();
    fireEvent.click(await screen.findByText('Ver detalle'));
    expect(await screen.findByText('por Docente de prueba — Docente')).toBeTruthy();
    expect(screen.getByText('por Revisor')).toBeTruthy();
    expect(screen.queryByText(/413f1db0/)).toBeNull();
  });
  it.each(['Reporte', 'Descargar PDF'])('actualiza el estado y firmas en %s sin cerrar la vista', async button => {
    mount();
    fireEvent.click(await screen.findByText('Ver detalle'));
    await screen.findByText('Reporte');
    fireEvent.click(button === 'Reporte' ? screen.getByText(button) : screen.getByTitle(button));
    const testId = button === 'Reporte' ? 'reporte' : 'impresion';
    await waitFor(() => expect(screen.getByTestId(testId).textContent).toBe('Pendiente Jefatura|pendiente|pendiente'));
    await approveRemotely();
    await waitFor(() => expect(screen.getByTestId(testId).textContent).toBe('Aprobado|aprobado|aprobado'));
  });

  it('si la consulta falla no dice que el docente no tiene PTA, y permite reintentar', async () => {
    vi.mocked(getPTAsByDocente).mockResolvedValueOnce({ success: false, data: [] });
    mount();
    expect(await screen.findByText('No pudimos consultar tus planes de trabajo')).toBeTruthy();
    expect(screen.queryByText('Aún no tienes PTAs registrados')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Crear PTA/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Periodo 2026-1')).toBeTruthy();
    expect(screen.queryByText('No pudimos consultar tus planes de trabajo')).toBeNull();
  });

  it('no oculta los PTA pendientes ni cierra el detalle ante un fallo de red', async () => {
    mount();
    fireEvent.click(await screen.findByText('Ver detalle'));
    await screen.findByText('Reporte');
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: false });
    await act(async () => { sync.options.onRefresh(); });
    expect(screen.getByText('Reporte')).toBeTruthy();
    fireEvent.click(screen.getByText('Reporte'));
    await waitFor(() => expect(screen.getByTestId('reporte').textContent).toContain('Pendiente Jefatura'));
  });

  it('mantiene montado el formulario y conserva el borrador durante la sincronización', async () => {
    vi.mocked(getPTAsByDocente).mockResolvedValue({ success: true, data: [{ ...pta, estado: 'Borrador' }] });
    mount();
    fireEvent.click(await screen.findByText('Continuar edición'));
    const input = screen.getByLabelText('Borrador local');
    fireEvent.change(input, { target: { value: 'Trabajo sin guardar' } });
    await act(async () => { sync.options.onRefresh(); });
    expect(screen.getByLabelText('Borrador local')).toBe(input);
    expect((input as HTMLTextAreaElement).value).toBe('Trabajo sin guardar');
  });
});
