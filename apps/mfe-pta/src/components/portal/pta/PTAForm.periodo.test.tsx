import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PTAForm } from './PTAForm';
import { getDocenciaAprobada, getRegimenDocencia } from '../../../services/api/docenciaConcertadaApi';
import { getActivePeriodoAcademico, getBancoDocenteById, getCatalogoAsignaturas, getComponentesAprobacion, getPTAById, savePTA } from '../../../services/api/ptaApi';
import { getPerfilPortal } from '../portalApi';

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

const pta = { id: 'pta-1', estado: 'Borrador', periodo: '2050-2', horas_a_programar: 800,
  asignaturas: [{ id: 10, total_horas: 144, creditos: 3 }], investigacion_proyecto: { nombre: '', rol: '', horas_solicitadas: 0 }, investigacion_actividades: [] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getCatalogoAsignaturas).mockResolvedValue({ success: true, data: [] });
  vi.mocked(getRegimenDocencia).mockResolvedValue('actual');
  vi.mocked(getDocenciaAprobada).mockResolvedValue({ asignaturas: [], horas: 0, ptaVigente: null });
  vi.mocked(getActivePeriodoAcademico).mockResolvedValue({ codigo: '2050-2' } as any);
  vi.mocked(getBancoDocenteById).mockResolvedValue({ success: true, data: { horas_programables: 800 } });
  vi.mocked(getPerfilPortal).mockResolvedValue({ success: false } as any);
  vi.mocked(getPTAById).mockResolvedValue({ success: true, data: pta } as any);
  vi.mocked(getComponentesAprobacion).mockResolvedValue({ success: true, data: [] } as any);
  vi.mocked(savePTA).mockResolvedValue({ success: true, data: { id: 'pta-1' } } as any);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('el formulario identifica y protege el PTA de su periodo', () => {
  const nombre = () => screen.getByRole('textbox', { name: 'Nombre del Proyecto' }) as HTMLInputElement;
  const editar = async (texto: string) => {
    fireEvent.click(await screen.findByRole('button', { name: /^Investigación/ }));
    fireEvent.pointerDown(nombre());
    fireEvent.change(nombre(), { target: { value: texto } });
  };
  const volver = () => fireEvent.click(screen.getByRole('button', { name: /Volver a mis PTAs/ }));

  it('un PTA nuevo se crea en el periodo elegido en el portal, sin consultar el institucional ni dejar cambiarlo', async () => {
    render(<PTAForm onBack={() => {}} userPersonId="docente-1" periodoInicial="2050-INT" />);
    expect(await screen.findByRole('note', { name: 'Periodo del PTA: 2050-INT' })).toBeTruthy();
    expect((screen.getByRole('combobox', { name: /Periodo/ }) as HTMLSelectElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalledTimes(1));
    expect(getActivePeriodoAcademico).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalledTimes(2));
    const [primero, segundo] = vi.mocked(savePTA).mock.calls.map(([d]) => d);
    expect(primero).toMatchObject({ periodo: '2050-INT', id: undefined });
    expect(primero._clave_creacion).toMatch(/^[\w-]{8,64}$/);
    expect(segundo).toMatchObject({ periodo: '2050-INT', id: 'pta-1', _clave_creacion: primero._clave_creacion });
  });

  it('salir sin haber tocado nada no pregunta, aunque los datos hayan llegado después', async () => {
    const onBack = vi.fn();
    render(<PTAForm onBack={onBack} userPersonId="docente-1" ptaId="pta-1" />);
    await screen.findByRole('note', { name: 'Periodo del PTA: 2050-2' });
    volver();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('con cambios sin guardar pregunta: seguir editando los conserva, guardar y salir los envía', async () => {
    const onBack = vi.fn();
    render(<PTAForm onBack={onBack} userPersonId="docente-1" ptaId="pta-1" />);
    await screen.findByRole('note', { name: 'Periodo del PTA: 2050-2' });
    await editar('cambio local');
    const cierre = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(cierre);
    expect(cierre.defaultPrevented).toBe(true);
    volver();
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByRole('alertdialog').textContent).toContain('2050-2');
    fireEvent.click(screen.getByRole('button', { name: 'Seguir editando' }));
    expect(nombre().value).toBe('cambio local');
    volver();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y salir' }));
    await waitFor(() => expect(onBack).toHaveBeenCalledTimes(1));
    expect(savePTA).toHaveBeenCalledWith(expect.objectContaining({ investigacion_proyecto: expect.objectContaining({ nombre: 'cambio local' }), periodo: '2050-2' }));
  });

  it('si guardar falla no sale; salir sin guardar no envía nada', async () => {
    const onBack = vi.fn();
    vi.mocked(savePTA).mockResolvedValue({ success: false, data: null, status: 409, message: 'Ya tiene un borrador' } as any);
    render(<PTAForm onBack={onBack} userPersonId="docente-1" ptaId="pta-1" />);
    await screen.findByRole('note', { name: 'Periodo del PTA: 2050-2' });
    await editar('cambio local');
    volver();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar y salir' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(onBack).not.toHaveBeenCalled();
    expect(nombre().value).toBe('cambio local');
    volver();
    fireEvent.click(screen.getByRole('button', { name: 'Salir sin guardar' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(savePTA).toHaveBeenCalledTimes(1);
  });

  it('después de guardar ya no hay cambios pendientes', async () => {
    const onBack = vi.fn();
    render(<PTAForm onBack={onBack} userPersonId="docente-1" ptaId="pta-1" />);
    await screen.findByRole('note', { name: 'Periodo del PTA: 2050-2' });
    await editar('cambio local');
    fireEvent.click(screen.getByRole('button', { name: 'Guardar Borrador' }));
    await waitFor(() => expect(savePTA).toHaveBeenCalled());
    await screen.findByRole('button', { name: 'Guardar Borrador' });
    volver();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
