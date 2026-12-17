import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { isUUID } from 'class-validator';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { RUND_PERMISSIONS_KEY, RUND_READ_ONLY_ACCESS_KEY } from './rund-permissions';
import { isRundReadOnly } from './rund-permission-policy';
import { recordRundAccess } from './rund-access-audit';
import { resolveCurrentRundAccess } from './rund-current-access';

/**
 * Autoriza rutas RUND por rol de sistema o por permisos administrables.
 * Los permisos se resuelven desde auth.role_permissions y nunca desde el body.
 */
@Injectable()
export class BancoDocentesRolesGuard implements CanActivate {
  private readonly logger = new Logger(BancoDocentesRolesGuard.name);

  constructor(
    private readonly reflector: Reflector,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(RUND_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles?.length && !requiredPermissions?.length) return true;

    const request = context.switchToHttp().getRequest();
    const actorId = String(request.user?.userId || request.user?.sub || '').trim();
    if (!actorId) throw new ForbiddenException('Usuario no autenticado');

    const { roles: userRoles, permissions: effectivePermissions } = await resolveCurrentRundAccess(this.dataSource, actorId)
      .catch(() => { throw new ForbiddenException('No fue posible verificar sus permisos RUND.'); });
    const required = new Set((requiredRoles || []).map(role => role.trim().toUpperCase()));
    const isSuperAdmin = userRoles.includes('SUPER_ADMIN');
    const roleAllowed = userRoles.some(role => required.has(role));
    request.user = { ...request.user, roles: userRoles };
    request.rundPermissions = effectivePermissions;

    // RN-01/RN-04: el perfil de consulta solo entra a handlers de lectura marcados de forma explícita.
    if (!isSuperAdmin && isRundReadOnly(effectivePermissions)) {
      const readOnlyAllowed = this.reflector.getAllAndOverride<boolean>(RUND_READ_ONLY_ACCESS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) === true;
      if (!readOnlyAllowed) {
        await this.auditReadOnlyDenied(request, userRoles);
        throw new ForbiddenException('El perfil Consulta RUND es de solo lectura: la operación no está permitida.');
      }
    }

    const permissionAllowed = isSuperAdmin || (requiredPermissions || [])
      .some((permission) => effectivePermissions.has(permission));
    request.rundAuthorizedByPermission = permissionAllowed;
    // El docente consulta su propio perfil por su rol: no tiene (ni debe tener) permisos RUND administrables.
    // Solo aplica a rutas que declaran DOCENTE de forma explícita; esos handlers son de lectura y verifican
    // que el perfil sea el suyo (assertOwnProfile*). Sin esto el PTA no recibe su dedicación y horas vigentes.
    const docenteSelfService = required.has('DOCENTE') && userRoles.includes('DOCENTE');
    // A granular permission can be withdrawn even from a functional administrator.
    // Explicit roles are only the fallback for routes without permission metadata.
    if (isSuperAdmin || docenteSelfService || (requiredPermissions?.length ? permissionAllowed : roleAllowed)) return true;

    const requirements = [
      requiredRoles?.length ? `roles: ${requiredRoles.join(', ')}` : '',
      requiredPermissions?.length ? `permisos: ${requiredPermissions.join(', ')}` : '',
    ].filter(Boolean).join(' o ');
    throw new ForbiddenException(`No tienes autorización para esta operación RUND (${requirements}).`);
  }

  /** CA-07: el intento queda en la bitácora inmutable; si no se puede registrar, igual se rechaza. */
  private async auditReadOnlyDenied(request: any, roles: string[]): Promise<void> {
    const docenteId = isUUID(request.params?.id) ? request.params.id : undefined;
    try {
      await recordRundAccess(this.dataSource, {
        actorId: String(request.user?.userId || request.user?.sub || 'NO_AUTENTICADO'),
        roles,
        fullAccess: false,
        ip: request.ip || request.socket?.remoteAddress,
        endpoint: `INTENTO_NO_PERMITIDO_SOLO_LECTURA ${request.method} ${request.route?.path || 'RUND'}`,
        resourceId: docenteId,
        docenteIds: docenteId ? [docenteId] : [],
        fields: ['OPERACION_NO_PERMITIDA'],
        result: 'DENEGADO',
      });
    } catch (error) {
      this.logger.warn(`No se pudo registrar el intento de modificación de un usuario de solo lectura: ${(error as Error).message}`);
    }
  }
}
