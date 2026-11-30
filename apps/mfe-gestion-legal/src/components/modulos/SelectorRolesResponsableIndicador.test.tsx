import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SelectorRolesResponsableIndicador } from './SelectorRolesResponsableIndicador';
import { RolGestionLegalOpcion } from './responsablesIndicador';

const ROLES_MOCK: RolGestionLegalOpcion[] = [
  { id: 'r-1', code: 'JEFE_GESTION_LEGAL', name: 'Jefe Gestión Legal', usuarios_count: 2 },
  { id: 'r-2', code: 'RESUELVE_GESTION_LEGAL', name: 'Resuelve Gestión Legal', usuarios_count: 5 },
  { id: 'r-3', code: 'SECRETARIADO_GESTION_LEGAL', name: 'Secretariado Gestión Legal', usuarios_count: 1 },
  { id: 'r-4', code: 'MONITOREO_GESTION_LEGAL', name: 'Monitoreo Gestión Legal', usuarios_count: 0 },
];

describe('SelectorRolesResponsableIndicador', () => {
  it('muestra los roles seleccionados como chips y permite agregar y quitar roles desde el desplegable', () => {
    const onChange = vi.fn();
    render(
      <SelectorRolesResponsableIndicador
        roles={ROLES_MOCK}
        seleccionados={['JEFE_GESTION_LEGAL']}
        onChange={onChange}
      />,
    );

    const combobox = screen.getByRole('combobox', { name: /roles habilitados/i });
    expect(combobox).toHaveTextContent('Jefe Gestión Legal');

    fireEvent.click(combobox);
    expect(screen.getByRole('listbox', { name: /roles de gestión legal/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Resuelve Gestión Legal/i }));
    expect(onChange).toHaveBeenCalledWith(['JEFE_GESTION_LEGAL', 'RESUELVE_GESTION_LEGAL']);
  });

  it('filtra roles por búsqueda y permite quitar un rol desde su chip', () => {
    const onChange = vi.fn();
    render(
      <SelectorRolesResponsableIndicador
        roles={ROLES_MOCK}
        seleccionados={['JEFE_GESTION_LEGAL', 'RESUELVE_GESTION_LEGAL']}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('combobox')).toHaveTextContent('2 roles seleccionados');
    fireEvent.click(screen.getByRole('button', { name: /quitar rol Jefe Gestión Legal/i }));
    expect(onChange).toHaveBeenCalledWith(['RESUELVE_GESTION_LEGAL']);

    fireEvent.click(screen.getByRole('combobox'));
    const inputBusqueda = screen.getByLabelText(/buscar rol de gestión legal/i);
    fireEvent.change(inputBusqueda, { target: { value: 'monitoreo' } });

    expect(screen.getByText('Monitoreo Gestión Legal')).toBeInTheDocument();
    expect(screen.queryByText('Secretariado Gestión Legal')).not.toBeInTheDocument();
  });

  it('muestra alerta cuando no hay ningún rol seleccionado', () => {
    render(
      <SelectorRolesResponsableIndicador
        roles={ROLES_MOCK}
        seleccionados={[]}
        onChange={vi.fn()}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/No hay ningún rol seleccionado/i);
  });
});
