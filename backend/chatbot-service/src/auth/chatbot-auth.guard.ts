import { CanActivate, ExecutionContext, ForbiddenException, Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Request } from 'express';
import { DataSource } from 'typeorm';

export const READ_ALL_CONVERSATIONS = 'chatbot.conversaciones.read_all';
export const EDIT_CHATBOT_MESSAGES = 'chatbot.mensajes.edit';
export const VIEW_CHATBOT_METRICS = 'chatbot.metricas.read';
export const AUDIT_CHATBOT_TRACE = 'chatbot.trazabilidad.audit';

export interface ChatbotAuthContext {
  userId: string;
  email?: string;
  name?: string;
  canReadAll: boolean;
  canEditMessages: boolean;
  canViewMetrics: boolean;
  canAuditTrace: boolean;
}

export type ChatbotRequest = Request & { chatbotAuth: ChatbotAuthContext };

@Injectable()
export class ChatbotMetricsGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.switchToHttp().getRequest<ChatbotRequest>().chatbotAuth?.canViewMetrics !== true) {
      throw new ForbiddenException('No tienes permiso para consultar las métricas del chatbot.');
    }
    return true;
  }
}

@Injectable()
export class ChatbotEditMessagesGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { chatbotAuth } = context.switchToHttp().getRequest<ChatbotRequest>();
    if (chatbotAuth?.canEditMessages !== true) {
      throw new ForbiddenException('No tienes permiso para editar mensajes del chatbot.');
    }
    return true;
  }
}

@Injectable()
export class ChatbotAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<ChatbotRequest>();
    // No confiar en x-user-*, roles o permisos enviados por el navegador.
    const authorization = request.headers.authorization;
    const token = authorization
      ? /^Bearer\s+(.+)$/i.exec(authorization)?.[1]?.trim()
      : request.headers.cookie?.split(';')
          .map((part) => part.trim())
          .find((part) => part.startsWith('esap_access_token='))
          ?.slice('esap_access_token='.length);

    if (!token) throw new UnauthorizedException('Inicia sesión para acceder a esta opción del chatbot.');

    const secret = process.env.JWT_SECRET;
    // La configuración ausente es un fallo del servicio, no una sesión vencida.
    if (!secret?.trim()) throw new ServiceUnavailableException('El servicio del chatbot no está disponible temporalmente.');

    let userId: string;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, {
        secret,
        algorithms: ['HS256'],
      });
      userId = payload.sub;
      if (typeof userId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(userId)) {
        throw new Error('Invalid subject');
      }
    } catch {
      throw new UnauthorizedException('La sesión es inválida o ha expirado.');
    }

    // Consultar asignaciones vigentes: una sesión puede contener roles ya revocados.
    const [actor]: ChatbotAuthContext[] = await this.dataSource.query(
      `SELECT u.id_user AS "userId", p.dir_email AS email,
              COALESCE(NULLIF(p.nom_largo, ''), u.username) AS name,
              permissions."canReadAll", permissions."canEditMessages", permissions."canViewMetrics", permissions."canAuditTrace"
         FROM auth."user" u
         LEFT JOIN auth.personas p ON p.id_person = u.id_person
         CROSS JOIN LATERAL (
                SELECT COALESCE(bool_or(ap.code = $2), false) AS "canReadAll",
                       COALESCE(bool_or(ap.code = $3), false) AS "canEditMessages",
                       COALESCE(bool_or(ap.code = $4), false) AS "canViewMetrics",
                       COALESCE(bool_or(ap.code = $5), false) AS "canAuditTrace"
                 FROM auth.user_roles ur
                JOIN auth.role r ON r.id = ur.id_rol AND r.is_active = true
                JOIN auth.role_permissions rp ON rp.id_rol = r.id AND rp.is_active = true
                JOIN auth.permission ap ON ap.id_permission = rp.id_permission AND ap.is_active = true
                WHERE ur.id_user = u.id_user AND ur.is_active = true AND ap.code IN ($2, $3, $4, $5)
         ) permissions
        WHERE u.id_user = $1::uuid AND u.is_active = true`,
      [userId, READ_ALL_CONVERSATIONS, EDIT_CHATBOT_MESSAGES, VIEW_CHATBOT_METRICS, AUDIT_CHATBOT_TRACE],
    );
    if (!actor) throw new UnauthorizedException('La cuenta no está activa.');

    request.chatbotAuth = actor;
    return true;
  }
}
