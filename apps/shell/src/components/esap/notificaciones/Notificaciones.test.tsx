import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { ModulesManagementModulePremium } from '../ModulesManagementModulePremium';
import { notificacionesConfigService, validarCorreoDesvio } from '../../../services/api/notificacionesConfig.service';
import { modulesService } from '../../../services/api/modules.service';

// apiClient arrastra la caché offline (indexedDB), que no existe en jsdom.
vi.mock('../../../services/api/apiClient', () => ({ apiClient: {} }));
vi.mock('@esap-mfe/shared-ui', () => ({ ResponsiveHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock('../../../services/api/modules.service', () => ({
  modulesService: { getModulesWithPermissions: vi.fn(), updateModule: vi.fn() },
}));
vi.mock('../../../services/api/notificacionesConfig.service', async () => {
  const real = await vi.importActual<typeof import('../../../services/api/notificacionesConfig.service')>('../../../services/api/notificacionesConfig.service');
  return {
    ...real,
    notificacionesConfigService: {
      misPermisos: vi.fn(),
      listarModulos: vi.fn(),
      actualizarModulo: vi.fn(),
      listarEventos: vi.fn(),
      actualizarEvento: vi.fn(),
      probar: vi.fn(),
      historial: vi.fn(),
      omitidas: vi.fn(),
    },
  };
});
vi.mock('../../../services/api/roles.service', () => ({ rolesService: { getRoles: vi.fn().mockResolvedValue({ roles: [], total: 0 }) } }));
vi.mock('../../../services/api/dependencias.service', () => ({ dependenciasService: { listar: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../../services/api/estructura.service', () => ({ estructuraService: { sedes: { listar: vi.fn().mockResolvedValue({ data: [] }) } } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));

const servicio = notificacionesConfigService as unknown as Record<string, ReturnType<typeof vi.fn>>;
const modulos = modulesService as unknown as Record<string, ReturnType<typeof vi.fn>>;

const moduloAuth = (extra: Record<string, unknown> = {}) => ({
  id: '1', code: 'pta', name: 'Plan de Trabajo Académico (PTA)', description: 'PTA', icon: 'Shield', color: '#003DA5',
  display_order: 1, category: 'backoffice', is_active: true, permissions: [], ...extra,
});

const modulo = (extra: Record<string, unknown> = {}) => ({
  codigo: 'pta', nombre: 'Plan de Trabajo Académico (PTA)', activo: true, canal_defecto: 'ambos', correo_desvio: null, orden: 10,
  actualizado_en: '2026-11-01T10:00:00Z', actualizado_por: null, eventos: 2, eventos_activos: 2, omitidas_7d: 0, ...extra,
});

const evento = (extra: Record<string, unknown> = {}) => ({
  clave: 'pta_aprobado', codigo_modulo: 'pta', nombre: 'Pta aprobado', descripcion: null, activo: true, canal: null,
  obligatorio: false, prioridad: null, prioridad_codigo: 'Alta', envia_correo: true, envia_campana: true, roles_adicionales: [],
  dependencias_adicionales: [], sedes_adicionales: [], visto_en: null, verificado_en: null, verificado_por: null,
  actualizado_en: '2026-11-01T10:00:00Z', actualizado_por: null, ...extra,
});

async function abrirConfiguracionDePta() {
  render(<ModulesManagementModulePremium />);
  fireEvent.click(await screen.findByRole('button', { name: /Configurar notificaciones de Plan de Trabajo/ }));
  await screen.findByText('Pta aprobado');
}

describe('Notificaciones dentro de Gestión de módulos (EFDS-2406)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    modulos.getModulesWithPermissions.mockResolvedValue([moduloAuth(), moduloAuth({ id: '2', code: 'contratacion', name: 'Contratación' })]);
    servicio.misPermisos.mockResolvedValue({ gestionar: true, compuerta_encendida: true });
    servicio.listarModulos.mockResolvedValue([
      modulo(),
      modulo({ codigo: 'sistema', nombre: 'Sistema', activo: false, eventos: 5, eventos_activos: 3, orden: 90 }),
    ]);
    servicio.listarEventos.mockResolvedValue([evento(), evento({ clave: 'pta_otp', nombre: 'Otp', obligatorio: true, envia_correo: true, envia_campana: false })]);
    servicio.omitidas.mockResolvedValue([]);
    servicio.historial.mockResolvedValue([]);
  });

  it('sin el permiso no aparece nada de notificaciones ni se piden los módulos (CA7)', async () => {
    servicio.misPermisos.mockResolvedValue({ gestionar: false, compuerta_encendida: true });
    render(<ModulesManagementModulePremium />);
    expect(await screen.findByText('Contratación')).toBeInTheDocument();
    await waitFor(() => expect(servicio.misPermisos).toHaveBeenCalled());
    expect(screen.queryByText('Notificaciones')).not.toBeInTheDocument();
    expect(screen.queryByText('Registro de notificaciones')).not.toBeInTheDocument();
    expect(servicio.listarModulos).not.toHaveBeenCalled();
  });

  it('cada fila tiene el mismo botón «Configurar» y debajo su estado y número de avisos', async () => {
    render(<ModulesManagementModulePremium />);
    expect(await screen.findByText('Notificaciones', { selector: 'th' })).toBeInTheDocument();
    const filaPta = (await screen.findByRole('button', { name: /Configurar notificaciones de Plan de Trabajo/ })).closest('td') as HTMLElement;
    expect(within(filaPta).getByText('Configurar')).toBeInTheDocument();
    expect(within(filaPta).getByText(/Activas/)).toBeInTheDocument();
    expect(within(filaPta).getByText(/2 avisos/)).toBeInTheDocument();
  });

  it('un módulo que aún no está en la configuración también se configura: se ve activo, se abre y el primer cambio lo crea', async () => {
    servicio.listarEventos.mockResolvedValue([]);
    servicio.actualizarModulo.mockResolvedValue(modulo({ codigo: 'contratacion', nombre: 'Contratación', activo: false, eventos: 0 }));
    render(<ModulesManagementModulePremium />);
    const boton = await screen.findByRole('button', { name: /Configurar notificaciones de Contratación/ });
    const celda = boton.closest('td') as HTMLElement;
    expect(within(celda).getByText(/Activas/)).toBeInTheDocument();
    expect(within(celda).getByText(/aún sin avisos/)).toBeInTheDocument();
    fireEvent.click(boton);
    expect(await screen.findByText('Aún no hay avisos de este módulo')).toBeInTheDocument();
    expect(screen.getByText(/ya puede apagar las notificaciones del módulo o configurar el buzón/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: /Desactivar las notificaciones de Contratación/ }));
    await waitFor(() => expect(servicio.actualizarModulo).toHaveBeenCalledWith('contratacion', { activo: false, nombre: 'Contratación' }));
  });

  it('los módulos que no están en el menú van en "Otros remitentes de notificaciones"', async () => {
    render(<ModulesManagementModulePremium />);
    const bloque = await screen.findByLabelText('Otros remitentes de notificaciones');
    expect(within(bloque).getByText('Sistema')).toBeInTheDocument();
    expect(within(bloque).getByText(/Apagadas/)).toBeInTheDocument();
    expect(within(bloque).queryByText('Plan de Trabajo Académico (PTA)')).not.toBeInTheDocument();
  });

  it('apagar las notificaciones del módulo llama al servicio y no toca el estado del menú (CA1)', async () => {
    servicio.actualizarModulo.mockResolvedValue(modulo({ activo: false, actualizado_por: 'admin' }));
    await abrirConfiguracionDePta();
    fireEvent.click(screen.getByRole('switch', { name: /Desactivar las notificaciones de Plan de Trabajo/ }));
    await waitFor(() => expect(servicio.actualizarModulo).toHaveBeenCalledWith('pta', { activo: false }));
    expect(await screen.findByText('Notificaciones apagadas')).toBeInTheDocument();
    expect(screen.getByText(/No sale ningún aviso, salvo los obligatorios/)).toBeInTheDocument();
    expect(modulos.updateModule).not.toHaveBeenCalled();
    // Los avisos se ven apagados y bloqueados, sin tocar su estado propio.
    const interruptorAviso = screen.getByRole('switch', { name: /Pta aprobado: apagado con el módulo/ });
    expect(interruptorAviso).toHaveAttribute('aria-checked', 'false');
    expect(interruptorAviso).toBeDisabled();
    expect(screen.getByText('Apagado con el módulo')).toBeInTheDocument();
    expect(servicio.actualizarEvento).not.toHaveBeenCalled();
  });

  it('un aviso obligatorio no se puede apagar (CA3) y el canal que el aviso no usa queda bloqueado', async () => {
    servicio.listarEventos.mockResolvedValue([evento(), evento({ clave: 'pta_otp', nombre: 'Otp', obligatorio: true, envia_correo: false, envia_campana: true })]);
    await abrirConfiguracionDePta();
    expect(screen.getByRole('switch', { name: /Desactivar Otp/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Este aviso no manda correo' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Quitar el correo' })).toBeEnabled();
  });

  it('a la vista solo van nombre, canal e interruptor; lo demás está en «Más opciones»', async () => {
    await abrirConfiguracionDePta();
    expect(screen.queryByText(/Destinatarios adicionales/)).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Más opciones' })[0]);
    expect(screen.getByText(/Destinatarios adicionales/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enviarme una prueba/ })).toBeInTheDocument();
    // La prioridad es opcional en la historia y no se ofrece.
    expect(screen.queryByRole('combobox', { name: 'Prioridad del evento' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Marcar obligatorio/ }));
    await waitFor(() => expect(servicio.actualizarEvento).toHaveBeenCalledWith('pta', 'pta_aprobado', { obligatorio: true }));
  });

  it('un aviso solo de correo también admite destinatarios adicionales (reciben copia del correo)', async () => {
    await abrirConfiguracionDePta();
    // pta_otp (el segundo) solo manda correo.
    fireEvent.click(screen.getAllByRole('button', { name: 'Más opciones' })[1]);
    expect(screen.getByText(/Destinatarios adicionales/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Agregar' }).length).toBe(3);
  });

  it('apagar el sobre deja el aviso solo en la campana y guarda solo ese campo en la ruta del módulo (CA2)', async () => {
    servicio.actualizarEvento.mockResolvedValue(evento({ canal: 'plataforma' }));
    await abrirConfiguracionDePta();
    fireEvent.click(screen.getAllByRole('button', { name: 'Quitar el correo' })[0]);
    await waitFor(() => expect(servicio.actualizarEvento).toHaveBeenCalledWith('pta', 'pta_aprobado', { canal: 'plataforma' }));
  });

  it('el buzón de desvío valida correo y dominio antes de llamar al servicio, y vacío lo borra', async () => {
    servicio.actualizarModulo.mockResolvedValue(modulo({ correo_desvio: 'pruebas@esap.edu.co' }));
    await abrirConfiguracionDePta();
    const campoDesvio = screen.getByLabelText(/Buzón para lo apagado/);
    expect(screen.getByText(/Lo que no sale por estar apagado llega aquí\. Vacío: no llega a ningún lado\./)).toBeInTheDocument();

    fireEvent.change(campoDesvio, { target: { value: 'nadie@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar buzón' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('@esap.edu.co');
    expect(servicio.actualizarModulo).not.toHaveBeenCalled();

    fireEvent.change(campoDesvio, { target: { value: 'pruebas@esap.edu.co' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar buzón' }));
    await waitFor(() => expect(servicio.actualizarModulo).toHaveBeenCalledWith('pta', { correo_desvio: 'pruebas@esap.edu.co' }));

    fireEvent.change(campoDesvio, { target: { value: '' } });
    servicio.actualizarModulo.mockResolvedValue(modulo({ correo_desvio: null }));
    fireEvent.click(await screen.findByRole('button', { name: 'Guardar buzón' }));
    await waitFor(() => expect(servicio.actualizarModulo).toHaveBeenLastCalledWith('pta', { correo_desvio: null }));
  });

  it('la prueba va a la ruta del módulo e informa por canal (función 15)', async () => {
    const { toast } = await import('sonner');
    servicio.probar.mockResolvedValue({ plataforma: { estado: 'enviado' }, correo: { estado: 'omitido', motivo: 'canal_solo_plataforma' }, verificado: true });
    await abrirConfiguracionDePta();
    fireEvent.click(screen.getAllByRole('button', { name: 'Más opciones' })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Enviarme una prueba/ }));
    await waitFor(() => expect(servicio.probar).toHaveBeenCalledWith('pta', 'pta_aprobado'));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Prueba enviada: mire la campana', expect.objectContaining({ description: expect.stringContaining('solo de plataforma') })));
  });

  it('avisa cuando el interruptor general del servidor está apagado', async () => {
    servicio.misPermisos.mockResolvedValue({ gestionar: true, compuerta_encendida: false });
    render(<ModulesManagementModulePremium />);
    expect(await screen.findByText(/NOTIFICACIONES_COMPUERTA/)).toBeInTheDocument();
  });
});

// Devolución de QA del 01/12: se apagó el módulo (menú) creyendo apagar sus notificaciones.
describe('Desactivar un módulo del menú no se confunde con apagar sus notificaciones (EFDS-2406)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    modulos.getModulesWithPermissions.mockResolvedValue([
      moduloAuth({ id: '7', code: 'graduates-certificates', name: 'Verificación de Títulos' }),
      moduloAuth({ id: '8', code: 'viaticos', name: 'Viáticos', is_active: false }),
    ]);
    modulos.updateModule.mockImplementation(async (_id: string, cambios: Record<string, unknown>) => cambios);
    servicio.misPermisos.mockResolvedValue({ gestionar: true, compuerta_encendida: true });
    servicio.listarModulos.mockResolvedValue([modulo({ codigo: 'graduates-certificates', nombre: 'Verificación de Títulos' })]);
  });

  const filaDe = async (nombre: string) => (await screen.findByText(nombre)).closest('tr') as HTMLElement;

  it('la columna dice qué controla: visibilidad en el menú, aparte de Notificaciones', async () => {
    render(<ModulesManagementModulePremium />);
    expect(await screen.findByText('Visible en el menú')).toBeInTheDocument();
    expect(screen.getByText('Notificaciones')).toBeInTheDocument();
  });

  it('el botón «Activo» de la fila pide confirmación; al cancelar no cambia nada', async () => {
    render(<ModulesManagementModulePremium />);
    const fila = await filaDe('Verificación de Títulos');
    fireEvent.click(within(fila).getByRole('button', { name: /Activo/ }));
    const dialogo = await screen.findByRole('dialog');
    expect(within(dialogo).getByText(/desaparece del menú para todos los usuarios/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/Esto no cambia las notificaciones/)).toBeInTheDocument();
    expect(modulos.updateModule).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(modulos.updateModule).not.toHaveBeenCalled();
    expect(servicio.actualizarModulo).not.toHaveBeenCalled();
  });

  it('al confirmar se oculta del menú y no se toca la configuración de notificaciones', async () => {
    render(<ModulesManagementModulePremium />);
    const fila = await filaDe('Verificación de Títulos');
    fireEvent.click(within(fila).getByRole('button', { name: /Activo/ }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Desactivar módulo' }));
    await waitFor(() => expect(modulos.updateModule).toHaveBeenCalledWith('7', { is_active: false }));
    expect(servicio.actualizarModulo).not.toHaveBeenCalled();
  });

  it('volver a activar un módulo inactivo no pide confirmación', async () => {
    render(<ModulesManagementModulePremium />);
    const fila = await filaDe('Viáticos');
    fireEvent.click(within(fila).getByRole('button', { name: /Inactivo/ }));
    await waitFor(() => expect(modulos.updateModule).toHaveBeenCalledWith('8', { is_active: true }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('desmarcar «Módulo activo» en Editar también pide confirmación antes de guardar', async () => {
    render(<ModulesManagementModulePremium />);
    const fila = await filaDe('Verificación de Títulos');
    fireEvent.click(within(fila).getByRole('button', { name: /Editar/ }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Módulo Activo en el Sistema/ }));
    fireEvent.click(screen.getByRole('button', { name: /Guardar Cambios/ }));
    const dialogo = await screen.findByRole('dialog', { name: /Desactivar el módulo/ });
    expect(modulos.updateModule).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Desactivar módulo' }));
    await waitFor(() => expect(modulos.updateModule).toHaveBeenCalledWith('7', expect.objectContaining({ is_active: false })));
    expect(servicio.actualizarModulo).not.toHaveBeenCalled();
  });

  it('guardar en Editar sin cambiar el estado no pide confirmación', async () => {
    render(<ModulesManagementModulePremium />);
    const fila = await filaDe('Verificación de Títulos');
    fireEvent.click(within(fila).getByRole('button', { name: /Editar/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Guardar Cambios/ }));
    await waitFor(() => expect(modulos.updateModule).toHaveBeenCalledWith('7', expect.objectContaining({ is_active: true })));
    expect(screen.queryByRole('dialog', { name: /Desactivar el módulo/ })).not.toBeInTheDocument();
  });
});

describe('validarCorreoDesvio', () => {
  it('acepta vacío, rechaza formato malo y dominios ajenos', () => {
    expect(validarCorreoDesvio('')).toBeNull();
    expect(validarCorreoDesvio('  Buzon@ESAP.edu.co ')).toBeNull();
    expect(validarCorreoDesvio('sin-arroba')).toMatch(/correo válido/);
    expect(validarCorreoDesvio('a@gmail.com')).toMatch(/esap\.edu\.co/);
  });
});
