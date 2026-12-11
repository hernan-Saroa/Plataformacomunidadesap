import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { rolesService } from '../../services/api';
import { modulesService } from '../../services/api/modules.service';
import { RolePermissionsEditor } from './RolePermissionsEditor';

vi.mock('../../services/api', () => ({ rolesService: { getRolePermissions: vi.fn(), updateRolePermissions: vi.fn() } }));
vi.mock('../../services/api/modules.service', () => ({ modulesService: { getModulesWithPermissions: vi.fn(), mapToPermissionModules: vi.fn() } }));

const edit = { id: 'edit', code: 'chatbot.mensajes.edit', name: 'Editar mensajes del chatbot', description: '', module: 'chatbot' };
const history = { id: 'history', code: 'chatbot.conversaciones.read_all', name: 'Consultar historial institucional', description: '', module: 'chatbot' };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it.each([
  { code: 'SUPER_ADMIN', name: 'Super Administrador', otherPermissions: [history] },
  { code: 'PLANEACION', name: 'Planeación', otherPermissions: [] },
])('permite desmarcar el permiso, ver la revocación al reabrir y volver a marcarlo para $code', async ({ code, name, otherPermissions }) => {
  const role = { id: 'role-1', code, name, icon: 'Shield', color: '#003DA5' };
  let assigned = [edit, ...otherPermissions];
  vi.mocked(modulesService.getModulesWithPermissions).mockResolvedValue([]);
  vi.mocked(modulesService.mapToPermissionModules).mockReturnValue([{
    id: 'chatbot', name: 'ChatBot Institucional', color: '#003DA5', icon: 'Shield', permissions: [edit, history],
  }]);
  vi.mocked(rolesService.getRolePermissions).mockImplementation(async () => assigned);
  vi.mocked(rolesService.updateRolePermissions).mockImplementation(async (_roleId, ids) => {
    assigned = [edit, history].filter(permission => ids.includes(permission.id));
    return {} as Awaited<ReturnType<typeof rolesService.updateRolePermissions>>;
  });

  const onOpenChange = vi.fn();
  const editor = (open: boolean) => <RolePermissionsEditor open={open} onOpenChange={onOpenChange} role={role} />;
  const view = render(editor(true));
  const check = () => screen.findByRole('button', { name: edit.name });
  const save = () => screen.getByRole('button', { name: 'Guardar Permisos' }) as HTMLButtonElement;
  expect((await check()).getAttribute('aria-pressed')).toBe('true');
  expect(save().disabled).toBe(true);

  fireEvent.click(await check());
  fireEvent.click(save());
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(rolesService.updateRolePermissions).toHaveBeenLastCalledWith(role.id, otherPermissions.map(permission => permission.id));
  view.rerender(editor(false));
  view.rerender(editor(true));
  await waitFor(async () => expect((await check()).getAttribute('aria-pressed')).toBe('false'));
  expect(save().disabled).toBe(true);

  fireEvent.click(await check());
  fireEvent.click(save());
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledTimes(2));
  const [, saved] = vi.mocked(rolesService.updateRolePermissions).mock.calls.at(-1)!;
  expect([...saved].sort()).toEqual([edit, ...otherPermissions].map(permission => permission.id).sort());
});
