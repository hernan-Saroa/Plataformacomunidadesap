import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { createHash } from 'crypto';

export interface SendNotificationDto {
  id_usuario_destinatario: string;
  tipo_notificacion: string;
  titulo: string;
  mensaje: string;
  descripcion_corta?: string;
  icono?: string;
  color?: string;
  prioridad?: 'Baja' | 'Media' | 'Alta' | 'Crítica';
  categoria?: string;
  tiene_accion?: boolean;
  texto_boton_accion?: string;
  url_accion?: string;
  datos_adicionales?: Record<string, any>;
  /** Código del módulo en la configuración de notificaciones (EFDS-2406); si no viene, es este módulo. */
  modulo?: string;
}

/** Código del módulo en la configuración de notificaciones (EFDS-2406). */
export const MODULO_NOTIFICACIONES = 'viaticos';

export interface SendEmailDto {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  /** Clave con la que la configuración de notificaciones decide si el correo sale; sin ella, sale siempre. */
  evento?: string;
  modulo?: string;
}

export interface RecipientInfo {
  id: string;
  email: string;
  fullName?: string;
  username?: string;
}

export interface TravelExpenseEmailOptions {
  destinatarioNombre?: string;
  tituloHeader?: string;
  subtituloHeader?: string;
  mensajePrincipal: string;
  consecutivo: string;
  comisionadoNombre?: string;
  destino?: string;
  fechas?: string;
  fechaInicio?: string;
  fechaFin?: string;
  nuevoEstado?: string;
  estadoBadge?: string;
  badgeColor?: string;
  observaciones?: string;
  motivoUObservaciones?: string;
  tipoNovedad?: 'INFO' | 'SUCCESS' | 'WARNING' | 'DANGER';
  textoBoton?: string;
  botonTexto?: string;
  urlAccion?: string;
  botonUrl?: string;
  objetoComision?: string;
}

export interface TravelExpenseEmailPayload {
  subject?: string;
  asunto?: string;
  html?: string;
  text?: string;
}

export function buildTravelExpenseEmailHtml(options: TravelExpenseEmailOptions): string {
  const {
    destinatarioNombre = 'Usuario(a)',
    tituloHeader = 'ESAP — Sistema de Gestión de Viáticos y Comisiones',
    subtituloHeader = 'Notificación Institucional de Trámite',
    mensajePrincipal,
    consecutivo,
    comisionadoNombre,
    destino,
    tipoNovedad = 'INFO',
  } = options;

  const nuevoEstado = options.nuevoEstado || options.estadoBadge;
  const motivoUObservaciones = options.motivoUObservaciones || options.observaciones;
  const fechas =
    options.fechas ||
    (options.fechaInicio && options.fechaFin
      ? `${options.fechaInicio} al ${options.fechaFin}`
      : options.fechaInicio || undefined);
  const textoBoton = options.textoBoton || options.botonTexto || 'Ingresar a la Plataforma';
  const urlAccion =
    options.urlAccion ||
    options.botonUrl ||
    `${process.env.APP_BASE_URL || 'http://localhost:3000'}/viaticos`;

  let badgeBg = options.badgeColor || '#003DA5';
  let boxBg = '#eff6ff';
  let boxBorder = '#3b82f6';
  let boxText = '#1e40af';
  let labelNovedad = 'INFORMACIÓN DEL TRÁMITE';

  if (tipoNovedad === 'SUCCESS' || nuevoEstado === 'PAGADA' || nuevoEstado === 'AUTORIZADA') {
    if (!options.badgeColor) badgeBg = '#059669';
    boxBg = '#ecfdf5';
    boxBorder = '#10b981';
    boxText = '#065f46';
    labelNovedad = 'TRÁMITE EXITOSO / AVANCE';
  } else if (tipoNovedad === 'WARNING' || nuevoEstado?.includes('REINTEGRO') || nuevoEstado?.includes('DEVOLUCIÓN')) {
    if (!options.badgeColor) badgeBg = '#d97706';
    boxBg = '#fffbeb';
    boxBorder = '#f59e0b';
    boxText = '#92400e';
    labelNovedad = 'ATENCIÓN REQUERIDA';
  } else if (tipoNovedad === 'DANGER' || nuevoEstado === 'RECHAZADA' || nuevoEstado === 'CANCELADA') {
    if (!options.badgeColor) badgeBg = '#dc2626';
    boxBg = '#fef2f2';
    boxBorder = '#ef4444';
    boxText = '#991b1b';
    labelNovedad = 'NOVEDAD DEL PROCESO';
  }

  return `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background-color: #ffffff;">
      <div style="background-color: #003DA5; color: #ffffff; padding: 22px 24px; text-align: center;">
        <h2 style="margin: 0; font-size: 19px; font-weight: bold; letter-spacing: -0.2px;">${tituloHeader}</h2>
        <p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.9;">${subtituloHeader}</p>
      </div>

      <div style="padding: 24px 28px; color: #1e293b; font-size: 14px; line-height: 1.6;">
        <p style="margin-top: 0;">Estimado(a) <strong>${destinatarioNombre}</strong>,</p>
        <p style="color: #334155; margin-bottom: 20px;">${mensajePrincipal}</p>

        ${
          motivoUObservaciones
            ? `
        <div style="background-color: ${boxBg}; border-left: 4px solid ${boxBorder}; padding: 14px 16px; border-radius: 6px; margin: 20px 0;">
          <strong style="color: ${boxText}; display: block; margin-bottom: 6px; font-size: 12px; letter-spacing: 0.5px; text-transform: uppercase;">
            ${labelNovedad}
          </strong>
          <p style="margin: 0; color: ${boxText}; font-size: 13px; white-space: pre-wrap;">${motivoUObservaciones}</p>
        </div>`
            : ''
        }

        <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px; border: 1px solid #f1f5f9; border-radius: 8px;">
          <tr style="background-color: #f8fafc; border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; color: #64748b; width: 38%; font-weight: 600;">Radicado / Consecutivo:</td>
            <td style="padding: 10px 14px; color: #0f172a; font-weight: bold; font-family: monospace; font-size: 14px;">${consecutivo}</td>
          </tr>
          ${
            comisionadoNombre
              ? `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; color: #64748b; font-weight: 600;">Comisionado(a):</td>
            <td style="padding: 10px 14px; color: #0f172a;">${comisionadoNombre}</td>
          </tr>`
              : ''
          }
          ${
            destino
              ? `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; color: #64748b; font-weight: 600;">Destino:</td>
            <td style="padding: 10px 14px; color: #0f172a;">${destino}</td>
          </tr>`
              : ''
          }
          ${
            fechas
              ? `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; color: #64748b; font-weight: 600;">Fechas Comisión:</td>
            <td style="padding: 10px 14px; color: #0f172a;">${fechas}</td>
          </tr>`
              : ''
          }
          ${
            options.objetoComision
              ? `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; color: #64748b; font-weight: 600;">Objeto de la Comisión:</td>
            <td style="padding: 10px 14px; color: #0f172a;">${options.objetoComision}</td>
          </tr>`
              : ''
          }
          ${
            nuevoEstado
              ? `
          <tr style="background-color: #f8fafc;">
            <td style="padding: 10px 14px; color: #64748b; font-weight: 600;">Estado Actual:</td>
            <td style="padding: 10px 14px; color: ${badgeBg}; font-weight: bold;">${nuevoEstado}</td>
          </tr>`
              : ''
          }
        </table>

        <div style="margin: 28px 0 16px 0; text-align: center;">
          <a href="${urlAccion}" 
             style="background-color: #003DA5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 13px; display: inline-block; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            ${textoBoton}
          </a>
        </div>
      </div>

      <div style="background-color: #f8fafc; padding: 14px 20px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; line-height: 1.5;">
        Este es un mensaje institucional generado automáticamente por la Plataforma de Gestión de Viáticos y Comisiones de la Escuela Superior de Administración Pública (ESAP). Por favor no responda a este correo.
      </div>
    </div>
  `;
}

export interface ParametrizacionConfigEmailOptions {
  destinatarioNombre?: string;
  tipoConfiguracion: string;
  operacion?: string;
  descripcionAjuste: string;
  usuarioModificador?: string;
  fecha?: string;
  detalle?: Record<string, any>;
  urlAccion?: string;
}

export function buildConfigChangeEmailHtml(options: ParametrizacionConfigEmailOptions): string {
  const {
    destinatarioNombre = 'Usuario(a)',
    tipoConfiguracion,
    operacion = 'Actualización de Parámetro',
    descripcionAjuste,
    usuarioModificador = 'Administrador del Sistema',
    fecha = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota' }),
    detalle,
    urlAccion = `${process.env.APP_BASE_URL || 'http://localhost:3000'}/viaticos`,
  } = options;

  let detalleHtml = '';
  if (detalle && Object.keys(detalle).length > 0) {
    detalleHtml = `
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin: 16px 0;">
        <strong style="color: #475569; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; display: block; margin-bottom: 6px;">
          Resumen Técnico del Ajuste:
        </strong>
        <pre style="margin: 0; font-family: monospace; font-size: 11px; color: #1e293b; white-space: pre-wrap; word-break: break-all; background-color: #ffffff; padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1;">${JSON.stringify(detalle, null, 2)}</pre>
      </div>
    `;
  }

  return `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 620px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background-color: #ffffff;">
      <div style="background-color: #003DA5; color: #ffffff; padding: 22px 24px; text-align: center;">
        <h2 style="margin: 0; font-size: 19px; font-weight: bold; letter-spacing: -0.2px;">ESAP — Sistema de Gestión de Viáticos y Comisiones</h2>
        <p style="margin: 6px 0 0 0; font-size: 13px; opacity: 0.9;">Notificación Institucional de Ajuste en Parametrización</p>
      </div>

      <div style="padding: 24px 28px; color: #1e293b; font-size: 14px; line-height: 1.6;">
        <p style="margin-top: 0;">Estimado(a) <strong>${destinatarioNombre}</strong>,</p>
        <p style="color: #334155; margin-bottom: 20px;">
          Le informamos que como usuario con funciones en el módulo de <strong>Viáticos y Comisiones</strong>, se ha registrado una actualización en los parámetros del sistema:
        </p>

        <div style="background-color: #eff6ff; border-left: 4px solid #3b82f6; padding: 14px 16px; border-radius: 6px; margin: 20px 0;">
          <strong style="color: #1e40af; display: block; margin-bottom: 6px; font-size: 12px; letter-spacing: 0.5px; text-transform: uppercase;">
            ${operacion}
          </strong>
          <p style="margin: 0; color: #1e40af; font-size: 13px; line-height: 1.5;">${descripcionAjuste}</p>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px; border: 1px solid #f1f5f9; border-radius: 8px;">
          <tr style="background-color: #f8fafc; border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; color: #64748b; width: 38%; font-weight: 600;">Parámetro / Sección:</td>
            <td style="padding: 10px 14px; color: #003DA5; font-weight: bold;">${tipoConfiguracion}</td>
          </tr>
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 14px; color: #64748b; font-weight: 600;">Fecha y Hora:</td>
            <td style="padding: 10px 14px; color: #0f172a;">${fecha}</td>
          </tr>
          <tr style="background-color: #f8fafc;">
            <td style="padding: 10px 14px; color: #64748b; font-weight: 600;">Modificado Por:</td>
            <td style="padding: 10px 14px; color: #0f172a; font-weight: 500;">${usuarioModificador}</td>
          </tr>
        </table>

        ${detalleHtml}

        <div style="margin: 28px 0 16px 0; text-align: center;">
          <a href="${urlAccion}" 
             style="background-color: #003DA5; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: bold; font-size: 13px; display: inline-block; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
            Consultar Parametrización en la Plataforma
          </a>
        </div>
      </div>

      <div style="background-color: #f8fafc; padding: 14px 20px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; line-height: 1.5;">
        Este es un mensaje institucional generado automáticamente por la Plataforma de Gestión de Viáticos y Comisiones de la Escuela Superior de Administración Pública (ESAP).
      </div>
    </div>
  `;
}

@Injectable()
export class NotificationClientService {
  private readonly logger = new Logger(NotificationClientService.name);
  private readonly baseUrl: string;

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {
    this.baseUrl =
      process.env.NOTIFICATION_SERVICE_URL ?? 'http://localhost:3009';
  }

  /**
   * Obtiene los destinatarios (id_user, email, fullName) que poseen un permiso general inmutable.
   * Si no se encuentra ninguno y se provee fallbackRoleCode, consulta por código de rol tradicional.
   */
  async getRecipientsByPermission(
    permissionCode: string,
    fallbackRoleCode?: string,
  ): Promise<RecipientInfo[]> {
    try {
      // 1. Consulta principal por código de permiso inmutable
      const rows = await this.dataSource.query(
        `SELECT DISTINCT
           u.id_user::text AS id,
           COALESCE(p_person.dir_email, u.username, '') AS email,
           COALESCE(p_person.nom_largo, TRIM(CONCAT_WS(' ', p_person.nom_tercero, p_person.pri_apellido)), u.username, '') AS full_name,
           u.username
         FROM auth."user" u
         INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
         INNER JOIN auth.role r ON r.id = ur.id_rol
         INNER JOIN auth.role_permissions rp ON rp.id_rol = r.id
         INNER JOIN auth.permission p ON p.id_permission = rp.id_permission
         LEFT JOIN auth.personas p_person ON p_person.id_person = u.id_person
         WHERE COALESCE(u.is_active, true) = true
           AND COALESCE(ur.is_active, true) = true
           AND COALESCE(r.is_active, true) = true
           AND COALESCE(rp.is_active, true) = true
           AND COALESCE(p.is_active, true) = true
           AND (p.code = $1 OR UPPER(p.code) = UPPER($1))`,
        [permissionCode],
      );

      if (rows && rows.length > 0) {
        return rows.map((r: any) => ({
          id: r.id,
          email: (r.email || '').trim(),
          fullName: (r.full_name || '').trim(),
          username: (r.username || '').trim(),
        }));
      }

      // 2. Fallback: Si no hay usuarios con el permiso asignado aún, recurrir al rol tradicional si se especificó
      if (fallbackRoleCode) {
        this.logger.debug(
          `[NotificationClient] Sin usuarios para permiso "${permissionCode}". Probando fallback a rol "${fallbackRoleCode}"`,
        );
        const fallbackRows = await this.dataSource.query(
          `SELECT DISTINCT
             u.id_user::text AS id,
             COALESCE(p_person.dir_email, u.username, '') AS email,
             COALESCE(p_person.nom_largo, TRIM(CONCAT_WS(' ', p_person.nom_tercero, p_person.pri_apellido)), u.username, '') AS full_name,
             u.username
           FROM auth."user" u
           INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
           INNER JOIN auth.role r ON r.id = ur.id_rol
           LEFT JOIN auth.personas p_person ON p_person.id_person = u.id_person
           WHERE COALESCE(u.is_active, true) = true
             AND COALESCE(ur.is_active, true) = true
             AND COALESCE(r.is_active, true) = true
             AND (r.id::text = $1 OR UPPER(r.code) = UPPER($1) OR UPPER(r.name) = UPPER($1))`,
          [fallbackRoleCode],
        );
        return (fallbackRows || []).map((r: any) => ({
          id: r.id,
          email: (r.email || '').trim(),
          fullName: (r.full_name || '').trim(),
          username: (r.username || '').trim(),
        }));
      }

      return [];
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error consultando destinatarios para permiso "${permissionCode}": ${err?.message}`,
      );
      return [];
    }
  }

  /**
   * Obtiene los datos de contacto (id_user, email, fullName) para un usuario específico por su ID.
   */
  async getRecipientByUserId(userId: string): Promise<RecipientInfo | null> {
    if (!userId) return null;
    try {
      const rows = await this.dataSource.query(
        `SELECT
           u.id_user::text AS id,
           COALESCE(p_person.dir_email, u.username, '') AS email,
           COALESCE(p_person.nom_largo, TRIM(CONCAT_WS(' ', p_person.nom_tercero, p_person.pri_apellido)), u.username, '') AS full_name,
           u.username
         FROM auth."user" u
         LEFT JOIN auth.personas p_person ON p_person.id_person = u.id_person
         WHERE u.id_user = $1
         LIMIT 1`,
        [userId],
      );
      const r = rows?.[0];
      if (!r) return null;
      return {
        id: r.id,
        email: (r.email || '').trim(),
        fullName: (r.full_name || '').trim(),
        username: (r.username || '').trim(),
      };
    } catch (err: any) {
      this.logger.warn(
        `[NotificationClient] Error consultando datos del usuario ${userId}: ${err?.message}`,
      );
      return null;
    }
  }

  /**
   * Obtiene los IDs de usuario que cuentan con un permiso general.
   */
  async getUsersByPermission(
    permissionCode: string,
    fallbackRoleCode?: string,
  ): Promise<string[]> {
    const recipients = await this.getRecipientsByPermission(
      permissionCode,
      fallbackRoleCode,
    );
    return recipients.map((r) => r.id);
  }

  /**
   * Obtiene los correos institucionales de los usuarios que cuentan con un permiso general.
   */
  async getEmailsByPermission(
    permissionCode: string,
    fallbackRoleCode?: string,
  ): Promise<string[]> {
    const recipients = await this.getRecipientsByPermission(
      permissionCode,
      fallbackRoleCode,
    );
    return recipients
      .map((r) => r.email)
      .filter((email) => email && email.includes('@'));
  }

  /**
   * Despacha notificación in-app y correo institucional a todos los usuarios
   * que posean un permiso general inmutable.
   */
  async notifyByPermission(
    permissionCode: string,
    dto: Omit<SendNotificationDto, 'id_usuario_destinatario'>,
    emailDto?: TravelExpenseEmailPayload,
    fallbackRoleCode?: string,
  ): Promise<void> {
    const recipients = await this.getRecipientsByPermission(
      permissionCode,
      fallbackRoleCode,
    );

    if (!recipients.length) {
      this.logger.log(
        `[NotificationClient] No hay destinatarios con permiso "${permissionCode}" para notificar`,
      );
      return;
    }

    this.logger.log(
      `[NotificationClient] Notificando a ${recipients.length} usuario(s) con permiso "${permissionCode}"`,
    );

    // 1. In-App: Notificación a la bandeja de cada usuario
    const inAppNotifications = recipients.map((r) => ({
      ...dto,
      id_usuario_destinatario: r.id,
    }));
    await this.sendMany(inAppNotifications);

    // 2. Correo electrónico institucional
    const subject = emailDto?.subject || emailDto?.asunto;
    if (subject) {
      const validEmails = Array.from(
        new Set(
          recipients
            .map((r) => r.email)
            .filter((email) => Boolean(email && email.includes('@'))),
        ),
      );

      for (const email of validEmails) {
        await this.sendEmail({
          to: email,
          subject,
          html: emailDto.html,
          text: emailDto.text ?? dto.mensaje,
          // El correo lleva la misma clave que su campana: la configuración de
          // notificaciones apaga los dos con el mismo aviso (EFDS-2406).
          evento: dto.tipo_notificacion,
          modulo: dto.modulo,
        });
      }
    }
  }

  /**
   * Despacha notificación in-app y correo institucional a un usuario específico (individual).
   */
  async notifyUser(
    userId: string,
    dto: Omit<SendNotificationDto, 'id_usuario_destinatario'>,
    emailDto?: TravelExpenseEmailPayload,
  ): Promise<void> {
    if (!userId) return;

    // 1. Notificación in-app
    await this.send({
      ...dto,
      id_usuario_destinatario: userId,
    });

    // 2. Correo electrónico al usuario
    const subject = emailDto?.subject || emailDto?.asunto;
    if (subject) {
      const recipient = await this.getRecipientByUserId(userId);
      if (recipient?.email && recipient.email.includes('@')) {
        await this.sendEmail({
          to: recipient.email,
          subject,
          html: emailDto.html,
          text: emailDto.text ?? dto.mensaje,
          // El correo lleva la misma clave que su campana: la configuración de
          // notificaciones apaga los dos con el mismo aviso (EFDS-2406).
          evento: dto.tipo_notificacion,
          modulo: dto.modulo,
        });
      } else {
        this.logger.warn(
          `[NotificationClient] Usuario ${userId} no tiene correo configurado para despacho de email`,
        );
      }
    }
  }

  async getUsersByRole(roleCode: string): Promise<string[]> {
    try {
      const rows = await this.dataSource.query(
        `SELECT DISTINCT u.id_user::text AS id_user
         FROM auth."user" u
         INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
         INNER JOIN auth.role r ON r.id = ur.id_rol
         WHERE COALESCE(u.is_active, true) = true
           AND (r.id::text = $1 OR UPPER(r.code) = UPPER($1) OR UPPER(r.name) = UPPER($1))
           AND COALESCE(ur.is_active, true) = true
           AND COALESCE(r.is_active, true) = true`,
        [roleCode],
      );
      return rows.map((r: any) => r.id_user);
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error consultando rol "${roleCode}": ${err?.message}`,
      );
      return [];
    }
  }

  async getEmailsByRole(roleCode: string): Promise<string[]> {
    try {
      const rows = await this.dataSource.query(
        `SELECT DISTINCT COALESCE(p_person.dir_email, u.username, '') AS email
         FROM auth."user" u
         INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
         INNER JOIN auth.role r ON r.id = ur.id_rol
         LEFT JOIN auth.personas p_person ON p_person.id_person = u.id_person
         WHERE COALESCE(u.is_active, true) = true
           AND (r.id::text = $1 OR UPPER(r.code) = UPPER($1) OR UPPER(r.name) = UPPER($1))
           AND COALESCE(ur.is_active, true) = true
           AND COALESCE(r.is_active, true) = true`,
        [roleCode],
      );
      return rows
        .map((r: any) => r.email)
        .filter((email: string) => email && email.includes('@'));
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error consultando correos para rol "${roleCode}": ${err?.message}`,
      );
      return [];
    }
  }

  async notifyByRole(
    roleCode: string,
    dto: Omit<SendNotificationDto, 'id_usuario_destinatario'>,
  ): Promise<void> {
    const userIds = await this.getUsersByRole(roleCode);
    if (!userIds.length) {
      this.logger.log(`No hay usuarios con rol ${roleCode} para notificar`);
      return;
    }
    this.logger.log(
      `Notificando a ${userIds.length} usuario(s) con rol ${roleCode}`,
    );
    const notifications = userIds.map((id) => ({
      ...dto,
      id_usuario_destinatario: id,
    }));
    await this.sendMany(notifications);
  }

  private getCandidateBaseUrls(): string[] {
    const list = [
      this.baseUrl,
      this.baseUrl.replace('notifications-service', 'localhost'),
      'http://localhost:3009',
    ].filter(Boolean);
    return Array.from(new Set(list));
  }

  /**
   * Envía una notificación a la bandeja de notificaciones del software (in-app).
   * Intenta primero por HTTP hacia el microservicio de notificaciones y,
   * en caso de contingencia, inserta directamente en la tabla notifications.notificacion.
   */
  async send(entrada: SendNotificationDto): Promise<void> {
    const dto = { ...entrada, modulo: entrada.modulo ?? MODULO_NOTIFICACIONES };
    const urls: string[] = [];
    for (const b of this.getCandidateBaseUrls()) {
      urls.push(`${b}/notifications`);
      urls.push(`${b}/notificaciones/api/v1/notifications`);
      urls.push(`${b}/api/v1/notifications`);
    }

    for (const url of urls) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dto),
          signal: AbortSignal.timeout(2000),
        });
        if (response.ok) {
          return;
        }
      } catch {
        // continúa al siguiente endpoint o fallback
      }
    }

    // Fallback: inserción directa en la base de datos de notificaciones. También
    // obedece la configuración de notificaciones: un módulo apagado no debe
    // avisar justo cuando el servicio central falla.
    try {
      const decision = await this.permitidoPorConfiguracion(dto);
      if (!decision.permitido) {
        await this.registrarOmision(dto, decision.motivo || 'omitida');
        return;
      }
      await this.dataSource.query(
        `INSERT INTO notifications.notificacion
          (id_usuario_destinatario, tipo_notificacion, titulo, mensaje, descripcion_corta,
           icono, color, prioridad, categoria, tiene_accion, texto_boton_accion, url_accion, datos_adicionales)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          dto.id_usuario_destinatario,
          dto.tipo_notificacion,
          dto.titulo,
          dto.mensaje,
          dto.descripcion_corta ?? null,
          dto.icono ?? null,
          dto.color ?? null,
          decision.prioridad ?? dto.prioridad ?? 'Media',
          dto.categoria ?? null,
          dto.tiene_accion ?? false,
          dto.texto_boton_accion ?? null,
          dto.url_accion ?? null,
          dto.datos_adicionales
            ? JSON.stringify(dto.datos_adicionales)
            : null,
        ],
      );
      await this.copiarAdicionales(dto, decision);
      this.logger.log(
        `[NotificationClient] Notificación in-app insertada directamente en BD para ${dto.id_usuario_destinatario}`,
      );
    } catch (err: any) {
      this.logger.warn(
        `[NotificationClient] No se pudo guardar notificación in-app para ${dto.id_usuario_destinatario}: ${err?.message}`,
      );
    }
  }

  /**
   * Envía un correo electrónico institucional a través del servicio de correos/notificaciones.
   */
  async sendEmail(entrada: SendEmailDto): Promise<void> {
    if (!entrada.to || !entrada.subject) {
      return;
    }
    const dto = entrada.evento ? { ...entrada, modulo: entrada.modulo ?? MODULO_NOTIFICACIONES } : entrada;
    const urls: string[] = [];
    for (const b of this.getCandidateBaseUrls()) {
      urls.push(`${b}/api/v1/emails/send`);
      urls.push(`${b}/notificaciones/api/v1/emails/send`);
      urls.push(`${b}/emails/send`);
    }
    let sent = false;
    for (const url of urls) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(dto),
          signal: AbortSignal.timeout(3000),
        });
        if (response.ok) {
          this.logger.log(`[NotificationClient] Correo enviado exitosamente a ${dto.to} vía ${url}`);
          sent = true;
          break;
        }
      } catch (err: any) {
        // continúa probando alternativas
      }
    }
    if (!sent) {
      this.logger.warn(`[NotificationClient] No se pudo despachar correo a ${dto.to}`);
    }
  }

  async sendMany(entrada: SendNotificationDto[]): Promise<void> {
    if (!entrada.length) return;
    const dtos = entrada.map((dto) => ({ ...dto, modulo: dto.modulo ?? MODULO_NOTIFICACIONES }));
    const urls: string[] = [];
    for (const b of this.getCandidateBaseUrls()) {
      urls.push(`${b}/notifications/bulk`);
      urls.push(`${b}/notificaciones/api/v1/notifications/bulk`);
      urls.push(`${b}/api/v1/notifications/bulk`);
    }

    for (const url of urls) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notifications: dtos }),
          signal: AbortSignal.timeout(3000),
        });
        if (response.ok) {
          this.logger.log(
            `[NotificationClient] Enviadas ${dtos.length} notificaciones vía HTTP (${url})`,
          );
          return;
        }
      } catch (err: any) {
        // continúa al siguiente endpoint o fallback
      }
    }
    this.logger.warn(
      `[NotificationClient] No respondieron endpoints bulk HTTP. Insertando directo en BD.`,
    );

    try {
      for (const dto of dtos) {
        const decision = await this.permitidoPorConfiguracion(dto);
        if (!decision.permitido) {
          await this.registrarOmision(dto, decision.motivo || 'omitida');
          continue;
        }
        await this.dataSource.query(
          `INSERT INTO notifications.notificacion
            (id_usuario_destinatario, tipo_notificacion, titulo, mensaje, descripcion_corta,
             icono, color, prioridad, categoria, tiene_accion, texto_boton_accion, url_accion, datos_adicionales)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            dto.id_usuario_destinatario,
            dto.tipo_notificacion,
            dto.titulo,
            dto.mensaje,
            dto.descripcion_corta ?? null,
            dto.icono ?? null,
            dto.color ?? null,
            decision.prioridad ?? dto.prioridad ?? 'Media',
            dto.categoria ?? null,
            dto.tiene_accion ?? false,
            dto.texto_boton_accion ?? null,
            dto.url_accion ?? null,
            dto.datos_adicionales
              ? JSON.stringify(dto.datos_adicionales)
              : null,
          ],
        );
        await this.copiarAdicionales(dto, decision);
      }
      this.logger.log(
        `[NotificationClient] Insertadas ${dtos.length} notificaciones directamente en BD`,
      );
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Falló insert directo en BD: ${err?.message}`,
      );
    }
  }

  /**
   * Lee directo el catálogo de la configuración de notificaciones (EFDS-2406),
   * misma base de datos. Si no existe o falla, deja pasar: el respaldo existe
   * para no perder avisos.
   */
  private async permitidoPorConfiguracion(
    dto: SendNotificationDto,
  ): Promise<{ permitido: boolean; motivo?: string; prioridad?: string | null; adicionales?: Adicionales }> {
    try {
      const [fila] = await this.dataSource.query(
        `SELECT m.activo AS modulo_activo, e.activo AS evento_activo, e.obligatorio,
                COALESCE(e.canal, m.canal_defecto) AS canal, e.prioridad,
                e.roles_adicionales, e.dependencias_adicionales, e.sedes_adicionales
           FROM notifications.modulo_notificacion m
           LEFT JOIN notifications.evento_notificacion e
             ON e.clave = $2 AND e.codigo_modulo = m.codigo
          WHERE m.codigo = $1`,
        [dto.modulo ?? MODULO_NOTIFICACIONES, dto.tipo_notificacion],
      );
      if (!fila) return { permitido: true };
      const adicionales = {
        roles: (fila.roles_adicionales || []).map((r: string) => String(r).toUpperCase()),
        dependencias: (fila.dependencias_adicionales || []).map(String),
        sedes: (fila.sedes_adicionales || []).map(String),
      };
      if (fila.obligatorio) return { permitido: true, prioridad: fila.prioridad, adicionales };
      if (fila.modulo_activo === false) return { permitido: false, motivo: 'modulo_inactivo' };
      if (fila.evento_activo === false) return { permitido: false, motivo: 'evento_inactivo' };
      if (fila.canal === 'correo') return { permitido: false, motivo: 'canal_solo_correo' };
      return { permitido: true, prioridad: fila.prioridad, adicionales };
    } catch (err: any) {
      this.logger.warn(`[NotificationClient] No se pudo leer la configuración de notificaciones: ${err?.message}`);
      return { permitido: true };
    }
  }

  /**
   * Copia la campana a los destinatarios que el administrador sumó al aviso por
   * rol, dependencia o sede (EFDS-2406, función 4), igual que el servicio central.
   * El id sale del contenido y del día, con la misma fórmula del central: si luego
   * el central manda el mismo aviso, ON CONFLICT evita duplicarlo. Nunca rompe el
   * respaldo: si algo falla, la campana original ya quedó guardada.
   */
  private async copiarAdicionales(dto: SendNotificationDto, decision: { prioridad?: string | null; adicionales?: Adicionales }): Promise<void> {
    const a = decision.adicionales;
    if (!a || (!a.roles.length && !a.dependencias.length && !a.sedes.length)) return;
    try {
      const usuarios: { id_user: string }[] = await this.dataSource.query(
        `SELECT DISTINCT u.id_user::text AS id_user
           FROM auth."user" u
           LEFT JOIN auth.personas p ON p.id_person = u.id_person
          WHERE COALESCE(u.is_active, true) = true
            AND (
              (cardinality($1::text[]) > 0 AND EXISTS (
                 SELECT 1 FROM auth.user_roles ur
                   JOIN auth.role r ON r.id = ur.id_rol
                  WHERE ur.id_user = u.id_user
                    AND COALESCE(ur.is_active, true) = true
                    AND UPPER(r.code) = ANY($1::text[])))
              OR (cardinality($2::bigint[]) > 0 AND p.id_dependencia = ANY($2::bigint[]))
              OR (cardinality($3::bigint[]) > 0 AND p.id_sede = ANY($3::bigint[]))
            )`,
        [a.roles, a.dependencias, a.sedes],
      );
      const dia = new Date().toISOString().slice(0, 10);
      for (const u of usuarios) {
        if (!u.id_user || u.id_user === dto.id_usuario_destinatario) continue;
        await this.dataSource.query(
          `INSERT INTO notifications.notificacion
            (id_notificacion, id_usuario_destinatario, tipo_notificacion, titulo, mensaje, descripcion_corta,
             icono, color, prioridad, categoria, tiene_accion, texto_boton_accion, url_accion, datos_adicionales)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (id_notificacion) DO NOTHING`,
          [
            idDeterminista(`${dto.tipo_notificacion}|${dto.titulo}|${dto.mensaje}|${u.id_user}|${dia}`),
            u.id_user,
            dto.tipo_notificacion,
            dto.titulo,
            dto.mensaje,
            dto.descripcion_corta ?? null,
            dto.icono ?? null,
            dto.color ?? null,
            decision.prioridad ?? dto.prioridad ?? 'Media',
            dto.categoria ?? null,
            dto.tiene_accion ?? false,
            dto.texto_boton_accion ?? null,
            dto.url_accion ?? null,
            dto.datos_adicionales ? JSON.stringify(dto.datos_adicionales) : null,
          ],
        );
      }
    } catch (err: any) {
      this.logger.warn(`[notify][DB] No se copiaron los destinatarios adicionales de "${dto.tipo_notificacion}": ${err?.message}`);
    }
  }

  private async registrarOmision(dto: SendNotificationDto, motivo: string): Promise<void> {
    try {
      await this.dataSource.query(
        `INSERT INTO notifications.envio_omitido (codigo_modulo, clave_evento, canal, destinatario, motivo, titulo)
         VALUES ($1, $2, 'plataforma', $3, $4, $5)`,
        [dto.modulo ?? MODULO_NOTIFICACIONES, dto.tipo_notificacion, dto.id_usuario_destinatario, motivo, (dto.titulo || '').slice(0, 255)],
      );
      this.logger.log(`[NotificationClient] Omitida "${dto.tipo_notificacion}" por configuración (${motivo})`);
    } catch (err: any) {
      this.logger.warn(`[NotificationClient] No se registró la omisión: ${err?.message}`);
    }
  }

  async archiveNotificacionesPorSolicitud(solicitudId: string): Promise<void> {
    try {
      const result = await this.dataSource.query(
        `UPDATE notifications.notificacion
         SET archivada = true, fecha_archivado = NOW()
         WHERE categoria = 'VIATICOS'
           AND datos_adicionales @> $1
           AND archivada = false`,
        [JSON.stringify({ solicitudId })],
      );
      this.logger.log(
        `[NotificationClient] Archivadas ${result.length || result.affected || 0} notificaciones para solicitud ${solicitudId}`,
      );
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error archivando notificaciones: ${err?.message}`,
      );
    }
  }

  async deleteNotificacionesPorSolicitud(solicitudId: string): Promise<void> {
    try {
      const result = await this.dataSource.query(
        `DELETE FROM notifications.notificacion
         WHERE categoria = 'VIATICOS'
           AND datos_adicionales @> $1`,
        [JSON.stringify({ solicitudId })],
      );
      this.logger.log(
        `[NotificationClient] Eliminadas ${result.length || result.affected || 0} notificaciones para solicitud ${solicitudId}`,
      );
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error eliminando notificaciones: ${err?.message}`,
      );
    }
  }

  /**
   * Obtiene todos los usuarios institucionales que tienen asignadas funciones o roles en el módulo de viáticos.
   */
  async getUsersWithTravelExpensesFunctions(): Promise<RecipientInfo[]> {
    try {
      const rows = await this.dataSource.query(
        `SELECT DISTINCT
           u.id_user::text AS id,
           COALESCE(p_person.dir_email, u.username, '') AS email,
           COALESCE(p_person.nom_largo, TRIM(CONCAT_WS(' ', p_person.nom_tercero, p_person.pri_apellido)), u.username, '') AS full_name,
           u.username
         FROM auth."user" u
         INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
         INNER JOIN auth.role r ON r.id = ur.id_rol
         LEFT JOIN auth.role_permissions rp ON rp.id_rol = r.id
         LEFT JOIN auth.permission p ON p.id_permission = rp.id_permission
         LEFT JOIN auth.personas p_person ON p_person.id_person = u.id_person
         WHERE COALESCE(u.is_active, true) = true
           AND COALESCE(ur.is_active, true) = true
           AND COALESCE(r.is_active, true) = true
           AND (
             (p.code IS NOT NULL AND p.code LIKE 'travel_expenses:%' AND COALESCE(p.is_active, true) = true)
             OR UPPER(r.code) IN (
               'SECRETARIO',
               'SECRETARIO_GENERAL',
               'ANALISTA_VIATICOS',
               'RESPONSABLE_TIQUETES',
               'PRESUPUESTO',
               'TESORERIA',
               'ORDENADOR_GASTO',
               'SUPER_ADMIN'
             )
             OR UPPER(r.code) LIKE '%VIATICO%'
             OR UPPER(r.code) LIKE '%TRAVEL%'
             OR UPPER(r.name) LIKE '%VIATICO%'
             OR UPPER(r.name) LIKE '%VIÁTICO%'
             OR UPPER(r.name) LIKE '%COMISION%'
             OR UPPER(r.name) LIKE '%COMISIÓN%'
           )`,
      );

      if (rows && rows.length > 0) {
        return rows.map((r: any) => ({
          id: r.id,
          email: (r.email || '').trim(),
          fullName: (r.full_name || '').trim(),
          username: (r.username || '').trim(),
        }));
      }

      // Fallback de contingencia (desarrollo o entornos sin roles completos)
      const fallbackRows = await this.dataSource.query(
        `SELECT DISTINCT
           u.id_user::text AS id,
           COALESCE(p_person.dir_email, u.username, '') AS email,
           COALESCE(p_person.nom_largo, TRIM(CONCAT_WS(' ', p_person.nom_tercero, p_person.pri_apellido)), u.username, '') AS full_name,
           u.username
         FROM auth."user" u
         LEFT JOIN auth.personas p_person ON p_person.id_person = u.id_person
         WHERE COALESCE(u.is_active, true) = true
           AND (u.id_user IN (SELECT DISTINCT usuario_id FROM travel_expenses.analistas WHERE activo = true)
                OR u.is_superuser = true)`,
      );
      return (fallbackRows || []).map((r: any) => ({
        id: r.id,
        email: (r.email || '').trim(),
        fullName: (r.full_name || '').trim(),
        username: (r.username || '').trim(),
      }));
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error consultando usuarios con funciones en viáticos: ${err?.message}`,
      );
      return [];
    }
  }

  /**
   * Notifica por correo electrónico institucional e in-app a todos los usuarios con funciones
   * en el módulo de viáticos acerca de cualquier ajuste en la parametrización/configuración.
   */
  async notifyTravelExpensesConfigChange(params: {
    tipoConfiguracion: string;
    operacion?: string;
    descripcionAjuste: string;
    detalle?: Record<string, any>;
    usuarioModificador?: string;
  }): Promise<void> {
    try {
      const recipients = await this.getUsersWithTravelExpensesFunctions();
      if (!recipients.length) {
        this.logger.log(
          `[NotificationClient] No hay usuarios con funciones en viáticos para notificar el cambio de configuración: ${params.tipoConfiguracion}`,
        );
        return;
      }

      this.logger.log(
        `[NotificationClient] Notificando cambio en parametrización (${params.tipoConfiguracion}) a ${recipients.length} usuarios con funciones en viáticos`,
      );

      // 1. Notificación In-App en la plataforma
      const usuarioActor = params.usuarioModificador || 'Administrador del Sistema';
      const fechaCambioStr = new Date().toLocaleString('es-CO', {
        timeZone: 'America/Bogota',
      });
      const mensajeConUsuario = /modificado por:/i.test(params.descripcionAjuste || '')
        ? params.descripcionAjuste
        : `${params.descripcionAjuste} Modificado por: ${usuarioActor} (${fechaCambioStr}).`;

      const inAppNotifications: SendNotificationDto[] = recipients.map((r) => ({
        id_usuario_destinatario: r.id,
        tipo_notificacion: 'PARAMETRIZACION_ACTUALIZADA',
        titulo: `Ajuste de Parámetros: ${params.tipoConfiguracion}`,
        mensaje: mensajeConUsuario,
        descripcion_corta: `${params.operacion || 'Ajuste'}: ${params.tipoConfiguracion} — por ${usuarioActor}`,
        icono: 'settings',
        color: '#003DA5',
        prioridad: 'Media',
        categoria: 'VIATICOS',
        tiene_accion: true,
        texto_boton_accion: 'Ver Parámetros',
        url_accion: '/viaticos',
        datos_adicionales: {
          tipo: 'PARAMETRIZACION_CONFIG',
          tipoConfiguracion: params.tipoConfiguracion,
          operacion: params.operacion,
          usuarioModificador: usuarioActor,
          detalle: params.detalle,
          fecha: new Date().toISOString(),
        },
      }));

      await this.sendMany(inAppNotifications);

      // 2. Notificación por Correo Electrónico Institucional a cada usuario
      const subject = `[ESAP Viáticos] Ajuste de Parámetros: ${params.tipoConfiguracion}`;
      const uniqueEmails = Array.from(
        new Set(
          recipients
            .map((r) => r.email)
            .filter((email) => Boolean(email && email.includes('@'))),
        ),
      );

      for (const email of uniqueEmails) {
        const recipient = recipients.find((r) => r.email === email);
        const emailHtml = buildConfigChangeEmailHtml({
          destinatarioNombre: recipient?.fullName || recipient?.username || 'Usuario(a)',
          tipoConfiguracion: params.tipoConfiguracion,
          operacion: params.operacion,
          descripcionAjuste: params.descripcionAjuste,
          usuarioModificador: params.usuarioModificador,
          detalle: params.detalle,
        });

        await this.sendEmail({
          to: email,
          subject,
          html: emailHtml,
          text: `Ajuste en Viáticos - ${params.tipoConfiguracion}: ${params.descripcionAjuste}. Modificado por: ${params.usuarioModificador || 'Administrador'}.`,
          evento: 'PARAMETRIZACION_ACTUALIZADA',
        });
      }
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error despachando notificación de cambio de parámetros: ${err?.message}`,
      );
    }
  }

  /**
   * Obtiene destinatarios combinados para múltiples permisos o códigos de rol.
   */
  async getRecipientsByPermissions(
    permissionCodes: string[],
    fallbackRoleCodes: string[] = [],
  ): Promise<RecipientInfo[]> {
    const map = new Map<string, RecipientInfo>();
    for (let i = 0; i < permissionCodes.length; i++) {
      const code = permissionCodes[i];
      const fallback = fallbackRoleCodes[i];
      const recs = await this.getRecipientsByPermission(code, fallback);
      for (const r of recs) {
        if (!map.has(r.id)) {
          map.set(r.id, r);
        }
      }
    }
    return Array.from(map.values());
  }

  /**
   * Localiza los datos de contacto y usuario en la plataforma para un comisionado.
   */
  async getRecipientForComisionado(comisionado: {
    email?: string;
    numeroDocumento?: string;
    primerNombre?: string;
    segundoNombre?: string;
    primerApellido?: string;
    segundoApellido?: string;
  }): Promise<{ id?: string; email: string; fullName: string }> {
    const nombres = [
      comisionado.primerNombre,
      comisionado.segundoNombre,
      comisionado.primerApellido,
      comisionado.segundoApellido,
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
    const fullName = nombres || 'Comisionado(a)';
    const email = (comisionado.email || '').trim();
    const doc = (comisionado.numeroDocumento || '').trim();

    try {
      const rows = await this.dataSource.query(
        `SELECT DISTINCT
           u.id_user::text AS id,
           COALESCE(p_person.dir_email, u.username, '') AS email,
           COALESCE(p_person.nom_largo, TRIM(CONCAT_WS(' ', p_person.nom_tercero, p_person.pri_apellido)), u.username, '') AS full_name
         FROM auth."user" u
         LEFT JOIN auth.personas p_person ON p_person.id_person = u.id_person
         WHERE COALESCE(u.is_active, true) = true
           AND (
             (LOWER(u.username) = LOWER($1) AND $1 <> '')
             OR (p_person.dir_email IS NOT NULL AND LOWER(p_person.dir_email) = LOWER($1) AND $1 <> '')
             OR (p_person.num_identificacion IS NOT NULL AND p_person.num_identificacion = $2 AND $2 <> '')
           )
         LIMIT 1`,
        [email, doc],
      );

      if (rows && rows.length > 0) {
        return {
          id: rows[0].id,
          email: (rows[0].email || email).trim(),
          fullName: rows[0].full_name || fullName,
        };
      }
    } catch (e: any) {
      this.logger.warn(
        `[NotificationClient] Error buscando usuario para comisionado doc=${doc}: ${e?.message}`,
      );
    }

    return {
      id: undefined,
      email,
      fullName,
    };
  }

  /**
   * Notifica por correo electrónico institucional y vía app cuando una solicitud
   * Formato 023 se genera y envía a firmas de aprobación:
   * 1. Al Jefe y Gerente (roles con permiso general jefe y gerente):
   *    "Solicitud pendiente de revisión y firma de aprobación"
   * 2. Al Comisionado:
   *    "Proceso de solicitud viáticos según formato 023 generado, en la plataforma puede consultar su estado..."
   */
  async notifyEnvioAFirmas023(params: {
    solicitud: {
      id: string;
      consecutivoUnico?: string;
      destinoCiudad?: string;
      destinoDepartamento?: string;
      fechaInicio?: Date | string;
      fechaFin?: Date | string;
      objetoComision?: string;
      idDependencia?: number | string;
      creadoPorUsuarioId?: string;
    };
    comisionado: {
      id?: string;
      numeroDocumento?: string;
      primerNombre?: string;
      segundoNombre?: string;
      primerApellido?: string;
      segundoApellido?: string;
      email?: string;
      tipoComisionado?: string;
    };
  }): Promise<void> {
    try {
      const consecutivo =
        params.solicitud.consecutivoUnico || params.solicitud.id;
      const nombresComisionado = [
        params.comisionado?.primerNombre,
        params.comisionado?.segundoNombre,
        params.comisionado?.primerApellido,
        params.comisionado?.segundoApellido,
      ]
        .filter(Boolean)
        .join(' ')
        .trim();
      const comisionadoNombre = nombresComisionado || 'Comisionado(a)';
      const documentoComisionado = params.comisionado?.numeroDocumento || '';
      const destino = [
        params.solicitud.destinoCiudad,
        params.solicitud.destinoDepartamento,
      ]
        .filter(Boolean)
        .join(', ') || 'Territorio Nacional';

      const fechaIniStr = params.solicitud.fechaInicio
        ? new Date(params.solicitud.fechaInicio).toISOString().split('T')[0]
        : '';
      const fechaFinStr = params.solicitud.fechaFin
        ? new Date(params.solicitud.fechaFin).toISOString().split('T')[0]
        : '';
      const fechasStr =
        fechaIniStr && fechaFinStr
          ? `${fechaIniStr} al ${fechaFinStr}`
          : fechaIniStr || 'Por definir';

      const appBaseUrl =
        process.env.APP_BASE_URL || 'http://localhost:3000';
      const urlAccion = `${appBaseUrl}/viaticos`;

      // ========================================================================
      // 1. Notificación a Jefe y Gerente (roles con permiso general jefe y gerente)
      // ========================================================================
      const regla =
        (params.solicitud as any)?.camposAdicionales?.reglaDesplazamiento ||
        (params.solicitud as any)?.reglaDesplazamiento ||
        'REGULAR';

      let permisosFirmante1 = ['travel_expenses.general.es_jefe_dependencia'];
      let rolesFirmante1 = ['JEFE_DEPENDENCIA'];

      if (
        regla === 'DESPLAZAMIENTO_SUBDIRECTOR_GC' ||
        regla === 'DESPLAZAMIENTO_DIRECTOR_TERRITORIAL'
      ) {
        permisosFirmante1 = [
          'travel_expenses.general.es_direccion_nacional',
          'travel_expenses.general.es_director',
          'general.es_director',
        ];
        rolesFirmante1 = ['DIRECCION_NACIONAL', 'DIRECTOR_NACIONAL', 'DIRECTOR_GENERAL'];
      } else if (regla === 'DESPLAZAMIENTO_DIRECTOR_NACIONAL') {
        permisosFirmante1 = [
          'travel_expenses.general.es_subdireccion_corporativa',
          'travel_expenses.general.es_subdirector',
          'general.es_subdirector',
        ];
        rolesFirmante1 = [
          'SUBDIRECCION_GESTION_CORPORATIVA',
          'SUBDIRECTOR_GESTION_CORPORATIVA',
          'SUBDIRECTOR_NACIONAL',
          'SUBDIRECTOR',
        ];
      }

      let directivos = await this.getRecipientsByPermissions(
        [
          ...permisosFirmante1,
          'travel_expenses.general.es_gerente_proyecto',
        ],
        [...rolesFirmante1, 'GERENTE_PROYECTO'],
      );

      // Contingencia en entornos de desarrollo: si aún no hay usuarios con los roles asignados,
      // notificar a usuarios con permiso de firma o administradores
      if (!directivos.length) {
        this.logger.debug(
          `[NotificationClient] Sin usuarios directos para jefe/gerente. Buscando por permiso travel_expenses:sign_approval o super_admin`,
        );
        directivos = await this.getRecipientsByPermission(
          'travel_expenses:sign_approval',
          'SUPER_ADMIN',
        );
      }

      // Asegurar que roles operativos (Analista, Secretario, Control Viáticos, Enlace) no sean notificados como directivos
      directivos = directivos.filter((d: any) => {
        const roles: string[] = Array.isArray(d.roles) ? d.roles.map((r: string) => String(r).toUpperCase()) : [];
        const esOperativo = roles.some((r) =>
          ['ANALISTA', 'ANALISTA_VIATICOS', 'CONTROL_VIATICOS', 'SECRETARIO', 'SECRETARIO_VIATICOS', 'ENLACE'].includes(r),
        );
        const esDirectivo = roles.some((r) =>
          ['JEFE_DEPENDENCIA', 'GERENTE_PROYECTO', 'SUBDIRECCION_GESTION_CORPORATIVA', 'DIRECCION_NACIONAL', 'SUPER_ADMIN'].includes(r),
        );
        return esDirectivo || !esOperativo;
      });

      if (directivos.length > 0) {
        this.logger.log(
          `[NotificationClient] Notificando a ${directivos.length} directivo(s) (Jefe/Gerente) para solicitud ${consecutivo}`,
        );

        // 1.1 In-App para Jefe y Gerente
        const inAppDirectivos: SendNotificationDto[] = directivos.map((d) => ({
          id_usuario_destinatario: d.id,
          tipo_notificacion: 'SOLICITUD_PENDIENTE_FIRMAS',
          titulo: 'Solicitud pendiente de revisión y firma de aprobación',
          mensaje: `La solicitud de viáticos ${consecutivo} para el comisionado ${comisionadoNombre} (${destino}) se encuentra pendiente de su revisión y firma de aprobación.`,
          descripcion_corta: `Pendiente de firma: ${consecutivo}`,
          icono: 'file-signature',
          color: '#003DA5',
          prioridad: 'Alta',
          categoria: 'VIATICOS',
          tiene_accion: true,
          texto_boton_accion: 'Revisar y Firmar',
          url_accion: '/viaticos',
          datos_adicionales: {
            solicitudId: params.solicitud.id,
            consecutivo,
            tipo: 'PENDIENTE_FIRMAS_023',
          },
        }));
        await this.sendMany(inAppDirectivos);

        // 1.2 Correo institucional estándar ESAP para Jefe y Gerente
        const subjectJefeGerente = `[ESAP Viáticos] Solicitud pendiente de revisión y firma de aprobación - ${consecutivo}`;
        const uniqueDirectivoEmails = Array.from(
          new Set(
            directivos
              .map((d) => d.email)
              .filter((email) => Boolean(email && email.includes('@'))),
          ),
        );

        for (const email of uniqueDirectivoEmails) {
          const directivo = directivos.find((d) => d.email === email);
          const emailHtml = buildTravelExpenseEmailHtml({
            destinatarioNombre:
              directivo?.fullName || directivo?.username || 'Directivo(a)',
            tituloHeader: 'ESAP — Sistema de Gestión de Viáticos y Comisiones',
            subtituloHeader:
              'Notificación de Solicitud Pendiente de Firmas (Formato GF-FO-023)',
            mensajePrincipal: `Le informamos que se ha generado la solicitud de viáticos y comisión de servicios radicada con consecutivo <strong>${consecutivo}</strong> y se encuentra pendiente de su revisión técnica y firma de aprobación.`,
            consecutivo,
            comisionadoNombre: documentoComisionado
              ? `${comisionadoNombre} (C.C. ${documentoComisionado})`
              : comisionadoNombre,
            destino,
            fechas: fechasStr,
            nuevoEstado: 'PENDIENTE_FIRMAS',
            badgeColor: '#003DA5',
            objetoComision: params.solicitud.objetoComision,
            motivoUObservaciones: `Objeto de la Comisión:\n${params.solicitud.objetoComision || 'Comisión de servicios oficiales.'}\n\nPor favor ingrese al sistema para revisar el expediente, verificar los soportes obligatorios y registrar su firma de aprobación.`,
            tipoNovedad: 'INFO',
            textoBoton: 'Revisar y Firmar en la Plataforma',
            urlAccion,
          });

          await this.sendEmail({
            to: email,
            subject: subjectJefeGerente,
            html: emailHtml,
            text: `Solicitud pendiente de revisión y firma de aprobación - ${consecutivo}. Comisionado: ${comisionadoNombre}. Destino: ${destino}.`,
            evento: 'SOLICITUD_PENDIENTE_FIRMAS',
          });
        }
      }

      // ========================================================================
      // 2. Notificación al Comisionado
      // ========================================================================
      const comisionadoRecipient = await this.getRecipientForComisionado(
        params.comisionado,
      );

      // 2.1 In-App para el comisionado (si posee cuenta de usuario en la plataforma)
      if (comisionadoRecipient.id) {
        await this.send({
          id_usuario_destinatario: comisionadoRecipient.id,
          tipo_notificacion: 'SOLICITUD_GENERADA_COMISIONADO',
          titulo: 'Proceso de solicitud viáticos según formato 023 generado',
          mensaje: `Proceso de solicitud viáticos según formato 023 generado para el trámite ${consecutivo}. En la plataforma puede consultar su estado y el avance de sus firmas de aprobación.`,
          descripcion_corta: `Trámite generado: ${consecutivo}`,
          icono: 'file-text',
          color: '#003DA5',
          prioridad: 'Media',
          categoria: 'VIATICOS',
          tiene_accion: true,
          texto_boton_accion: 'Consultar Estado',
          url_accion: '/viaticos',
          datos_adicionales: {
            solicitudId: params.solicitud.id,
            consecutivo,
            tipo: 'SOLICITUD_GENERADA_023',
          },
        });
      }

      // 2.2 Correo institucional estándar ESAP para el Comisionado
      const emailsComisionado = Array.from(
        new Set(
          [comisionadoRecipient.email, params.comisionado?.email]
            .map((e) => (e || '').trim())
            .filter((e) => e && e.includes('@')),
        ),
      );

      const subjectComisionado = `[ESAP Viáticos] Proceso de solicitud viáticos según formato 023 generado - ${consecutivo}`;
      const emailHtmlComisionado = buildTravelExpenseEmailHtml({
        destinatarioNombre: comisionadoRecipient.fullName || comisionadoNombre,
        tituloHeader: 'ESAP — Sistema de Gestión de Viáticos y Comisiones',
        subtituloHeader: 'Proceso de Solicitud de Viáticos (Formato GF-FO-023)',
        mensajePrincipal: `Estimado(a) <strong>${comisionadoNombre}</strong>,<br/><br/>Le informamos que el proceso de solicitud de viáticos según el Formato GF-FO-023 ha sido generado satisfactoriamente en el sistema. En la plataforma institucional puede consultar en tiempo real el estado de su trámite y el avance de las firmas de aprobación.`,
        consecutivo,
        comisionadoNombre,
        destino,
        fechas: fechasStr,
        nuevoEstado: 'PENDIENTE_FIRMAS',
        badgeColor: '#003DA5',
        objetoComision: params.solicitud.objetoComision,
        motivoUObservaciones: `Objeto de la Comisión:\n${params.solicitud.objetoComision || 'Comisión de servicios oficiales.'}\n\nSu solicitud se encuentra actualmente en proceso de revisión y firma de aprobación por parte del Jefe de Dependencia y Gerente de Proyecto.`,
        tipoNovedad: 'SUCCESS',
        textoBoton: 'Consultar Estado en la Plataforma',
        urlAccion,
      });

      for (const email of emailsComisionado) {
        await this.sendEmail({
          to: email,
          subject: subjectComisionado,
          html: emailHtmlComisionado,
          text: `Proceso de solicitud viáticos según formato 023 generado (${consecutivo}). En la plataforma puede consultar su estado.`,
          evento: 'SOLICITUD_GENERADA_COMISIONADO',
        });
      }

      this.logger.log(
        `[NotificationClient] Notificaciones de Formato 023 enviadas satisfactoriamente para solicitud ${consecutivo}`,
      );
    } catch (err: any) {
      this.logger.error(
        `[NotificationClient] Error en notifyEnvioAFirmas023: ${err?.message}`,
      );
    }
  }
}

/** Destinatarios que el administrador sumó al aviso (EFDS-2406, función 4). */
type Adicionales = { roles: string[]; dependencias: string[]; sedes: string[] };

/** UUID (formato v4) derivado de un texto: el mismo texto da siempre el mismo id (igual que el servicio central). */
function idDeterminista(texto: string): string {
  const h = createHash('sha1').update(texto).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
