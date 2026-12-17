import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SidebarPremium } from './SidebarPremium';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Acceso a RUND desde el menú del shell', () => {
  const label = /Registro Único Nacional Docente/;

  it('la asignación general de módulos no abre RUND y el permiso de consulta sí', () => {
    vi.stubGlobal('__ESAP_BUILD_DATE__', '01/01/2026');
    const onModuleChange = vi.fn();
    const sidebar = (userPermissions: string[]) => <SidebarPremium isOpen userRole={['ADMIN']}
      assignedModules={['all']} userPermissions={userPermissions} onModuleChange={onModuleChange} />;
    const view = render(sidebar(['pta.backoffice.banco_docentes']));
    expect(screen.queryByRole('button', { name: label })).toBeNull();

    view.rerender(sidebar(['banco-docentes.rund.consulta']));
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(onModuleChange).toHaveBeenCalledWith('banco-docentes-pta');

    view.rerender(sidebar(['banco-docentes.rund.photos.validate']));
    expect(screen.getByRole('button', { name: label })).toBeTruthy();

    view.rerender(sidebar([]));
    expect(screen.queryByRole('button', { name: label })).toBeNull();
  });
});
