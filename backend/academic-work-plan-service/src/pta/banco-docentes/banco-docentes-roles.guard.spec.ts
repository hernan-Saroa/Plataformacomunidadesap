import { ForbiddenException } from '@nestjs/common';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { BancoDocentesRolesGuard } from './banco-docentes-roles.guard';
import { RUND_PERMISSIONS as P, RUND_PERMISSIONS_KEY } from './rund-permissions';

function setup(roles: string[], permissions: string[] = [], tokenRoles: string[] = []) {
  const request: any = { user: { userId: 'cuenta-1', roles: tokenRoles, permissions: [P.MANAGE] } };
  const context = { getHandler: jest.fn(), getClass: jest.fn(), switchToHttp: () => ({ getRequest: () => request }) };
  const reflector = { getAllAndOverride: jest.fn((key: string) => {
    if (key === ROLES_KEY) return roles;
    if (key === RUND_PERMISSIONS_KEY) return permissions;
    return undefined;
  }) };
  const db = { query: jest.fn().mockResolvedValue([]) };
  const guard = new BancoDocentesRolesGuard(reflector as any, db as any);
  return { activate: () => guard.canActivate(context as any), db, request };
}

describe('BancoDocentesRolesGuard', () => {
  it('acumula las capacidades vigentes de los roles activos de la cuenta', async () => {
    const { activate, db, request } = setup(['GESTION_PROFESORAL'], [P.VALIDATE], ['OTRO_ROL']);
    db.query.mockResolvedValue([
      { role_code: ' rund_cargador ', permission_code: P.CARGADOR },
      { role_code: 'RUND_APROBADOR', permission_code: P.REVISOR },
    ]);
    await expect(activate()).resolves.toBe(true);
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('auth.user_roles'), ['cuenta-1']);
    expect(request.user.roles).toEqual(['RUND_CARGADOR', 'RUND_APROBADOR']);
    for (const code of [P.EDIT, P.DOCUMENTS_MANAGE, P.VALIDATE]) expect(request.rundPermissions.has(code)).toBe(true);
  });

  it('retira un permiso en la siguiente petición con el mismo JWT', async () => {
    const { activate, db } = setup(['GESTION_PROFESORAL'], [P.VALIDATE], ['GESTION_PROFESORAL']);
    db.query.mockResolvedValue([{ role_code: 'GESTION_PROFESORAL', permission_code: P.REVISOR }]);
    await expect(activate()).resolves.toBe(true);
    db.query.mockResolvedValue([{ role_code: 'GESTION_PROFESORAL', permission_code: null }]);
    await expect(activate()).rejects.toThrow(ForbiddenException);
  });

  it('ignora permisos y privilegios revocados que siguen en el token', async () => {
    const { activate, db } = setup(['GESTION_PROFESORAL'], [P.MANAGE], ['SUPER_ADMIN', 'GESTION_PROFESORAL']);
    db.query.mockResolvedValue([{ role_code: 'ADMIN', permission_code: null }]);
    await expect(activate()).rejects.toThrow(ForbiddenException);
    db.query.mockResolvedValue([]);
    await expect(activate()).rejects.toThrow(ForbiddenException);
  });

  it('conserva el acceso de SUPER_ADMIN y las rutas reservadas a roles activos', async () => {
    const { activate, db } = setup(['GESTION_PROFESORAL']);
    db.query.mockResolvedValue([{ role_code: 'SUPER_ADMIN', permission_code: null }]);
    await expect(activate()).resolves.toBe(true);
    db.query.mockResolvedValue([{ role_code: 'GESTION_PROFESORAL', permission_code: null }]);
    await expect(activate()).resolves.toBe(true);
  });

  it('conserva la excepción de propiedad solo en rutas que declaran DOCENTE', async () => {
    const permitted = setup(['DOCENTE'], [P.VIEW]);
    const forbidden = setup(['GESTION_PROFESORAL'], [P.VALIDATE]);
    for (const entry of [permitted, forbidden]) {
      entry.db.query.mockResolvedValue([{ role_code: 'DOCENTE', permission_code: null }]);
    }
    await expect(permitted.activate()).resolves.toBe(true);
    await expect(forbidden.activate()).rejects.toThrow(ForbiddenException);
  });

  it('deniega si la cuenta no está identificada o si no se pueden verificar sus permisos', async () => {
    const { activate, db, request } = setup(['DOCENTE'], [P.VIEW], ['DOCENTE']);
    db.query.mockRejectedValue(new Error('DB no disponible'));
    await expect(activate()).rejects.toThrow(ForbiddenException);
    db.query.mockClear();
    request.user = { roles: ['DOCENTE'] };
    await expect(activate()).rejects.toThrow(ForbiddenException);
    expect(db.query).not.toHaveBeenCalled();
  });
});
