import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PtaPermissionsService, PtaAuthContext } from './pta-permissions.service';
import type { RolConPermisos } from './rol-autorizado';

export interface PtaAuthenticatedUser extends PtaAuthContext {
  userId: string | null;
  name: string | null;
  email: string | null;
  roles: string[];
  /** EFDS-2485: roles activos con sus permisos PTA, para registrar el rol que autorizó cada decisión. */
  rolesDetalle?: RolConPermisos[];
  /**
   * Territorial (auth.seccionales.id_seccional) de la cuenta, tomada de
   * auth.personas.id_seccional. Acota exclusivamente las decisiones de Docencia;
   * los demás componentes conservan sus permisos sin restricción geográfica.
   */
  territorialIds: string[];
  /** Identificadores, códigos y nombres equivalentes de la sede de Personas. */
  cetapIds?: string[];
}

declare module 'express' {
  interface Request {
    ptaAuth?: PtaAuthenticatedUser;
  }
}

/**
 * Guard de autorización PTA.
 *
 * El PtaController está marcado @Public() (muchos endpoints de solo lectura y
 * stubs), por lo que el JwtAuthGuard global no puebla req.user. Este guard, aplicado
 * SÓLO en los endpoints sensibles (aprobación de componentes), verifica el token por
 * su cuenta, resuelve los permisos reales del usuario desde auth.role_permissions y
 * los deja en req.ptaAuth para que el servicio autorice server-side.
 */
@Injectable()
export class PtaAuthGuard implements CanActivate {
  private readonly logger = new Logger(PtaAuthGuard.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly ptaPermissions: PtaPermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const token = this.extractToken(req);

    if (!token) {
      throw new UnauthorizedException('Autenticación requerida para esta acción del PTA.');
    }

    let payload: any;
    try {
      payload = this.jwtService.verify(token, {
        secret: process.env.JWT_SECRET || 'esap-super-secret-jwt-key-2024',
      });
    } catch (error: any) {
      this.logger.warn(`Token PTA inválido/expirado: ${error?.message}`);
      throw new UnauthorizedException('Sesión inválida o expirada.');
    }

    const userId = payload?.sub ? String(payload.sub) : null;
    if (!userId) throw new UnauthorizedException('La sesión no identifica una cuenta válida.');
    const [ctx, personalScope] = await Promise.all([
      this.ptaPermissions.resolveForUser(userId),
      this.resolvePersonalScope(userId),
    ]);

    req.ptaAuth = {
      userId,
      name: payload?.name ? String(payload.name) : null,
      email: payload?.email ? String(payload.email) : null,
      ...personalScope,
      ...ctx,
    };

    return true;
  }

  protected resolvePersonalScope(userId: string) {
    return this.ptaPermissions.resolvePersonalScopeForUser(userId);
  }

  private extractToken(req: Request): string | null {
    const authHeader = req.headers?.authorization;
    if (authHeader && /^Bearer\s+/i.test(authHeader)) {
      return authHeader.replace(/^Bearer\s+/i, '').trim() || null;
    }

    const cookieHeader = req.headers?.cookie;
    if (cookieHeader) {
      for (const part of cookieHeader.split(';')) {
        const [key, ...rest] = part.trim().split('=');
        if (key.trim() === 'esap_access_token') {
          return rest.join('=').trim() || null;
        }
      }
    }

    return null;
  }
}

/** Consulta informativa de roles; las decisiones conservan su guard territorial. */
@Injectable()
export class PtaRoleAccessGuard extends PtaAuthGuard {
  constructor(jwtService: JwtService, ptaPermissions: PtaPermissionsService) {
    super(jwtService, ptaPermissions);
  }

  protected async resolvePersonalScope(_userId: string) {
    return { territorialIds: [] as string[], cetapIds: [] as string[] };
  }
}
