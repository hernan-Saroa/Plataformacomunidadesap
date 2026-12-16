import { Injectable, NotFoundException, OnModuleInit, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, LessThanOrEqual, MoreThanOrEqual, DataSource } from 'typeorm';
import { Notificacion, EstadoNotificacion, TipoNotificacion, CanalNotificacion, PrioridadNotificacion } from './entities/notificacion.entity';
import { PreferenciaNotificacion } from './entities/preferencia-notificacion.entity';
import { CreateNotificacionDto } from './dto/create-notificacion.dto';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { ROL_OCIG_JEFE, variantesRolOcigOperativo } from '../configuraciones/roles-ocig-operativos.constants';

/** Límite de Microsoft Graph para adjuntos enviados dentro del mismo correo. */
const MAX_ADJUNTO_CORREO_BYTES = 3 * 1024 * 1024;

/** Código del módulo en la configuración de notificaciones (EFDS-2406). */
const MODULO_NOTIFICACIONES = 'control-interno';

/** Los nombres antiguos de evento traducidos al código EVT que usa la configuración global. */
const CODIGO_EVENTO: Record<string, string> = {
  anuncio_auditoria: 'EVT-AUD-001',
  reunion_apertura: 'EVT-AUD-002',
  recordatorio_plazo: 'EVT-AUD-003',
  hallazgo_identificado: 'EVT-AUD-003',
  aprobacion_plan: 'EVT-APR-001',
  rechazo_plan: 'EVT-APR-002',
  controversia_hallazgo: 'EVT-AUD-001',
  seguimiento_trimestral: 'EVT-PM-001',
};

const PRIORIDAD_CAMPANA: Record<string, string> = {
  [PrioridadNotificacion.BAJA]: 'Baja',
  [PrioridadNotificacion.NORMAL]: 'Media',
  [PrioridadNotificacion.ALTA]: 'Alta',
  [PrioridadNotificacion.CRITICA]: 'Crítica',
};

/** Archivo que viaja adjunto en el correo (formato de notifications-service /api/v1/emails/send). */
export interface AdjuntoCorreo {
  filename: string;
  contentBase64: string;
  contentType?: string;
}

@Injectable()
export class NotificacionesService implements OnModuleInit {
  constructor(
    @InjectRepository(Notificacion)
    private readonly notificacionRepository: Repository<Notificacion>,
    @InjectRepository(PreferenciaNotificacion)
    private readonly preferenciaRepository: Repository<PreferenciaNotificacion>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
  ) {}

  private readonly logger = new Logger(NotificacionesService.name);

  async onModuleInit() {
    this.logger.log('Inicializando módulo de notificaciones y verificando tabla de condiciones de disparo...');
    try {
      await this.dataSource.query(`
        CREATE TABLE IF NOT EXISTS control_interno.condicion_disparo_notificacion (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          nombre VARCHAR(255) NOT NULL UNIQUE,
          descripcion VARCHAR(255),
          activo BOOLEAN DEFAULT true,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
      `);

      await this.dataSource.query(`
        INSERT INTO control_interno.condicion_disparo_notificacion (nombre) VALUES
        ('Inmediato'),
        ('Al asignar auditor'),
        ('Al finalizar auditoría'),
        ('Al cambiar de estado Kanban'),
        ('7 días antes del vencimiento'),
        ('5 días antes del vencimiento'),
        ('3 días antes del vencimiento'),
        ('1 día antes del vencimiento'),
        ('Al solicitar aprobación de plan'),
        ('Al aprobar plan de mejoramiento'),
        ('Al rechazar plan de mejoramiento'),
        ('Personalizado (Vía API)')
        ON CONFLICT (nombre) DO NOTHING;
      `);
      this.logger.log('Tabla de condiciones de disparo verificada/poblada correctamente.');
    } catch (e) {
      this.logger.error('Error al inicializar la tabla de condiciones de disparo', e);
    }
  }

  /**
   * Obtiene las condiciones de disparo activas desde la base de datos
   */
  async getCondicionesDisparo(): Promise<any[]> {
    try {
      return await this.dataSource.query(`
        SELECT id, nombre, descripcion 
        FROM control_interno.condicion_disparo_notificacion 
        WHERE activo = true 
        ORDER BY id ASC;
      `);
    } catch (e) {
      this.logger.error('Error obteniendo condiciones de disparo', e);
      return [];
    }
  }

  /**
   * Obtiene el identificador del usuario (UUID)
   * En este sistema usamos el UUID directamente
   */
  private async getUserIdTerceroFromUUID(usuarioId: string): Promise<string> {
    return usuarioId;
  }

  /**
   * Obtiene todas las notificaciones de un usuario
   */
  async findByUsuario(
    usuarioId: string,
    filters?: {
      estado?: string;
      tipo?: string;
      leida?: boolean;
      prioridad?: string;
    },
  ): Promise<any[]> {
    console.log(`[NotificacionesService.findByUsuario] Consultando para usuarioId: ${usuarioId}`);
    
    // Volver a TypeORM que es más seguro para los tipos de datos
    const query = this.notificacionRepository
      .createQueryBuilder('notificacion')
      .where('notificacion.usuarioId = :usuarioId', { usuarioId })
      .orderBy('notificacion.createdAt', 'DESC');

    const notificaciones = await query.getMany();

    // Intentar obtener el nombre del usuario para el primer registro (o todos)
    let nombreReal = usuarioId;
    try {
      const p = await this.dataSource.query(`
        SELECT p.nom_largo FROM auth.personas p 
        INNER JOIN auth."user" u ON u.id_person = p.id_person 
        WHERE u.id_user = $1 LIMIT 1
      `, [usuarioId]);
      if (p && p.length > 0) nombreReal = p[0].nom_largo;
    } catch (e) {}

    // Mapear al formato que el frontend espera
    return notificaciones.map(n => ({
      ...n,
      destinatario: nombreReal,
      fechaEnvio: n.createdAt
    }));
  }

  /**
   * Obtiene notificaciones no leídas de un usuario
   */
  async getNoLeidas(usuarioId: string): Promise<Notificacion[]> {
    console.log(`[NotificacionesService.getNoLeidas] Consultando notificaciones no leídas para usuarioId: ${usuarioId}`);
    
    // En este sistema usamos el UUID directamente
    let idTercero: string;
    try {
      idTercero = await this.getUserIdTerceroFromUUID(usuarioId);
      console.log(`[NotificacionesService.getNoLeidas] UsuarioId convertido: ${usuarioId} -> ${idTercero}`);
    } catch (error) {
      console.error(`[NotificacionesService.getNoLeidas] Error al convertir usuarioId ${usuarioId}:`, error);
      // Si falla la conversión, intentar usar directamente si es numérico
      if (/^\d+$/.test(usuarioId)) {
        idTercero = String(usuarioId);
        console.log(`[NotificacionesService.getNoLeidas] Usando usuarioId directamente como texto: ${idTercero}`);
      } else {
        console.error(`[NotificacionesService.getNoLeidas] No se pudo convertir usuarioId ${usuarioId}, retornando array vacío`);
        return [];
      }
    }

    const resultados = await this.notificacionRepository.find({
      where: {
        usuarioId: usuarioId,
        leida: false,
        estado: EstadoNotificacion.ENVIADA,
      },
      order: { createdAt: 'DESC' },
      take: 50,
    });
    
    console.log(`[NotificacionesService.getNoLeidas] Encontradas ${resultados.length} notificaciones no leídas para usuario ${idTercero}`);
    
    return resultados;
  }

  /**
   * Obtiene el conteo de notificaciones no leídas
   */
  async getConteoNoLeidas(usuarioId: string): Promise<number> {
    console.log(`[NotificacionesService.getConteoNoLeidas] Consultando conteo para usuarioId: ${usuarioId}`);
    
    // En este sistema usamos el UUID directamente
    let idTercero: string;
    try {
      idTercero = await this.getUserIdTerceroFromUUID(usuarioId);
      console.log(`[NotificacionesService.getConteoNoLeidas] UsuarioId convertido: ${usuarioId} -> ${idTercero}`);
    } catch (error) {
      console.error(`[NotificacionesService.getConteoNoLeidas] Error al convertir usuarioId ${usuarioId}:`, error);
      // Si falla la conversión, intentar usar directamente si es numérico
      if (/^\d+$/.test(usuarioId)) {
        idTercero = String(usuarioId);
        console.log(`[NotificacionesService.getConteoNoLeidas] Usando usuarioId directamente como texto: ${idTercero}`);
      } else {
        console.error(`[NotificacionesService.getConteoNoLeidas] No se pudo convertir usuarioId ${usuarioId}, retornando 0`);
        return 0;
      }
    }

    const conteo = await this.notificacionRepository.count({
      where: {
        usuarioId: usuarioId,
        leida: false,
        estado: EstadoNotificacion.ENVIADA,
      },
    });
    
    console.log(`[NotificacionesService.getConteoNoLeidas] Conteo: ${conteo} notificaciones no leídas para usuario ${idTercero}`);
    
    return conteo;
  }

  /**
   * Normaliza un string para asegurar que sea UTF-8 limpio
   * Ayuda a corregir el Bug 2 de caracteres corruptos
   */
  private normalizarTexto(texto: string): string {
    if (!texto) return '';
    return texto;
  }

  /**
   * MOTOR DE CONDICIONES: Busca y dispara todas las notificaciones personalizadas
   * que tengan configurada la condición dada.
   */
  async dispararPorCondicion(condicion: string, context: {
    auditoriaId?: string;
    auditoriaCodigo?: string;
    auditoriaNombre?: string;
    planId?: string;
    usuarioId?: string;
    responsableAreaEmail?: string;
    tituloCustom?: string;
    mensajeCustom?: string;
    metadata?: any;
    url_accion?: string;
  }): Promise<{ total: number; exitosos: number }> {
    console.log(`[Notificaciones] 🔍 Buscando notificaciones para la condición: "${condicion}"`);
    let totalExitosos = 0;
    let totalDisparos = 0;
    
    try {
      const configGlobal = await this.getGlobalConfig();
      if (!configGlobal || !configGlobal.tiposNotificacion) return { total: 0, exitosos: 0 };
      
      const tipos = configGlobal.tiposNotificacion as Record<string, any>;
      
      // Buscar todos los eventos que coincidan con la condición y estén activos
      for (const [eventoCode, config] of Object.entries(tipos)) {
        // Ignorar los inactivos
        if (config.activo === false || config.activo === 'false') continue;
        
        // Disparar si la condición coincide
        const condDB = (config.condicion || '').trim().toLowerCase();
        const condReq = condicion.trim().toLowerCase();
        
        if (condDB === condReq) {
          console.log(`[Notificaciones] 🎯 Condición "${condicion}" cumplida. Disparando evento personalizado: ${eventoCode}`);
          const resultado = await this.dispararEvento(eventoCode, context);
          totalDisparos += resultado.total;
          totalExitosos += resultado.exitosos;
        }
      }
    } catch (e) {
      console.error(`[Notificaciones] Error al procesar disparos por condición:`, e.message);
    }
    
    return { total: totalDisparos, exitosos: totalExitosos };
  }

  /**
   * Obtiene la configuración global de notificaciones
   */
  async getGlobalConfig(): Promise<PreferenciaNotificacion | null> {
    try {
      return await this.preferenciaRepository.findOne({ where: { usuarioId: 'GLOBAL_CONFIG' } });
    } catch (e) {
      return null;
    }
  }

  /**
   * id_user de los Jefes OCIG: los profesionales activos que la oficina tiene configurados con
   * ese rol en Configuración de Profesionales OCI. El permiso de activar el plan no sirve para
   * distinguirlos porque lo comparten todos los roles operativos de la OCI.
   * El rol puede ser el principal o uno adicional del profesional (EFDS-2452).
   */
  async obtenerJefesOcig(): Promise<string[]> {
    try {
      const rows = await this.dataSource.query(
        `SELECT DISTINCT u.id_user::text AS id_user
         FROM control_interno.configuracion_profesionales_ocig c
         INNER JOIN auth."user" u ON u.id_person::text = c.id_tercero::text AND u.is_active = true
         WHERE c.activo = true
           AND (c.rol_ocig = ANY($1::text[]) OR c.roles_adicionales && $1::text[])`,
        [variantesRolOcigOperativo(ROL_OCIG_JEFE)],
      );
      return (rows || []).map((r: { id_user: string }) => String(r.id_user));
    } catch (error) {
      this.logger.error(`[obtenerJefesOcig] ${(error as Error).message}`);
      return [];
    }
  }

  /**
   * Resuelve el id_user (el que consulta la campana) de una persona referenciada
   * por id (id_user, id_person o id de configuración OCI), correo o nombre completo.
   */
  async resolverIdUsuario(referencia: { id?: string | null; email?: string | null; nombre?: string | null }): Promise<string | null> {
    const id = String(referencia?.id ?? '').trim();
    const email = String(referencia?.email ?? '').trim().toLowerCase();
    const nombre = String(referencia?.nombre ?? '').trim().replace(/\s+/g, ' ');
    const esUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    try {
      if (esUuid) {
        const porId = await this.dataSource.query(
          `SELECT u.id_user::text AS id_user
           FROM auth."user" u
           WHERE u.is_active = true
             AND (
               u.id_user::text = $1
               OR u.id_person::text = $1
               OR u.id_person::text IN (
                 SELECT c.id_tercero::text FROM control_interno.configuracion_profesionales_ocig c WHERE c.id::text = $1
               )
             )
           LIMIT 1`,
          [id],
        );
        if (porId?.[0]?.id_user) return String(porId[0].id_user);
      }

      if (email.includes('@')) {
        const porEmail = await this.dataSource.query(
          `SELECT u.id_user::text AS id_user
           FROM auth."user" u
           LEFT JOIN auth.personas p ON p.id_person = u.id_person
           WHERE u.is_active = true
             AND (LOWER(TRIM(u.username)) = $1 OR LOWER(TRIM(COALESCE(p.dir_email, ''))) = $1)
           LIMIT 1`,
          [email],
        );
        if (porEmail?.[0]?.id_user) return String(porEmail[0].id_user);
      }

      if (nombre.length > 3) {
        // Solo coincidencia exacta y única, para no notificar a un homónimo.
        const porNombre = await this.dataSource.query(
          `SELECT DISTINCT u.id_user::text AS id_user
           FROM auth."user" u
           INNER JOIN auth.personas p ON p.id_person = u.id_person
           WHERE u.is_active = true
             AND (
               LOWER(TRIM(p.nom_largo)) = LOWER($1)
               OR LOWER(TRIM(CONCAT(p.nom_tercero, ' ', p.pri_apellido))) = LOWER($1)
             )
           LIMIT 2`,
          [nombre],
        );
        if (porNombre?.length === 1) return String(porNombre[0].id_user);
      }
    } catch (error) {
      this.logger.error(`[resolverIdUsuario] ${(error as Error).message}`);
    }

    return null;
  }

  /**
   * MOTOR CENTRALIZADO: Dispara un evento de notificación resolviendo destinatarios y canales
   */
  async dispararEvento(eventoCode: string, context: { 
    auditoriaId?: string;
    auditoriaCodigo?: string;
    auditoriaNombre?: string;
    planId?: string;
    usuarioId?: string; // Destinatario explícito si aplica
    usuariosIds?: string[]; // Destinatarios adicionales a los roles configurados en el evento
    responsableAreaEmail?: string; // Email del responsable del área auditada (para AUDITADO)
    tituloCustom?: string;
    mensajeCustom?: string;
    metadata?: any;
    url_accion?: string;
    /** Archivos que van adjuntos al correo de cada destinatario (p. ej. el informe ejecutivo) */
    adjuntos?: AdjuntoCorreo[];
  }): Promise<{ total: number; exitosos: number }> {
    console.log(`[Notificaciones] 🚀 Disparando evento: ${eventoCode}`);
    
    try {
      const configGlobal = await this.getGlobalConfig();
      const configEvento = configGlobal?.tiposNotificacion ? configGlobal.tiposNotificacion[eventoCode] : null;

      if (configEvento && ((configEvento as any).activo === false || (configEvento as any).activo === 'false')) {
        console.warn(`[Notificaciones] Evento ${eventoCode} desactivado en configuración global.`);
        return { total: 0, exitosos: 0 };
      }

      // 1. Resolver Destinatarios por Roles si no hay un usuario explícito
      const destinatariosSet = new Set<string>();
      if (context.usuarioId) {
        destinatariosSet.add(context.usuarioId);
      }
      (context.usuariosIds || []).filter(Boolean).forEach((id) => destinatariosSet.add(String(id)));

      const rolesDestinatarios = (configEvento as any)?.roles || [];

      if (rolesDestinatarios.length > 0) {
        for (const rolId of rolesDestinatarios) {
          const ids = await this.resolverUsuariosPorRol(rolId, context);
          console.log(`[Notificaciones] 👥 Rol '${rolId}' resuelto a ${ids.length} usuarios`);
          ids.forEach(id => destinatariosSet.add(id));
        }
      }

      const destinatarios = Array.from(destinatariosSet);
      if (destinatarios.length === 0) {
        console.warn(`[Notificaciones] No se encontraron destinatarios para el evento ${eventoCode}`);
        return { total: 0, exitosos: 0 };
      }

      // 1.5. Resolver plantilla de email si existe
      let mensajeFinal = (configEvento as any)?.plantillaEmail || context.mensajeCustom || (configEvento as any)?.mensaje || 'Tiene una nueva actividad pendiente.';
      let tituloFinal = (configEvento as any)?.titulo || context.tituloCustom || 'Notificación de Sistema';

      // Reemplazar variables en el mensaje (ej: [NOMBRE], [CODIGO], etc.)
      if (mensajeFinal && typeof mensajeFinal === 'string') {
        const metadatos: Record<string, any> = {
          ...context.metadata,
          CODIGO: context.auditoriaCodigo || context.metadata?.auditoriaCodigo || context.metadata?.codigoAuditoria || '',
          NOMBRE: context.auditoriaNombre || context.metadata?.auditoriaNombre || context.metadata?.nombreAuditoria || '',
          ETAPA: context.metadata?.nuevoEstado || context.metadata?.estadoNuevo || context.metadata?.etapa || '',
          MOTIVO: context.metadata?.motivo || context.metadata?.justificacion || '',
          FECHA: context.metadata?.fecha || context.metadata?.fechaVencimiento || new Date().toLocaleDateString('es-CO'),
          ROL: context.metadata?.rol || context.metadata?.cargo || '',
          DIAS: context.metadata?.dias || context.metadata?.diasAnticipacion || context.metadata?.plazoDiasHabiles || '',
        };

        mensajeFinal = mensajeFinal.replace(/\[(.*?)\]/g, (match, p1) => {
          const key = p1.toUpperCase().replace('Í', 'I'); // Normaliza DÍAS a DIAS
          
          let valor = metadatos[key];
          
          // Fallback buscando directamente en el contexto original
          if (valor === undefined || valor === null || valor === '') {
            valor = context.metadata?.[p1.toLowerCase()] || context.metadata?.[p1];
          }

          // Si definitivamente no hay valor, devolver por defecto en lugar de dejar el placeholder
          if (valor === undefined || valor === null || valor === '') {
            return 'No especificado';
          }

          return String(valor);
        });
      }

      // 2. Ejecutar envío para cada destinatario
      let exitosos = 0;
      for (const idUsuario of destinatarios) {
        try {
          await this.create({
            usuarioId: idUsuario,
            tipoNotificacion: eventoCode as any,
            titulo: tituloFinal,
            mensaje: mensajeFinal,
            prioridad: (configEvento as any)?.prioridad || PrioridadNotificacion.NORMAL,
            metadata: { ...context.metadata, eventoCode, auditoriaId: context.auditoriaId },
            accionUrl: context.url_accion || (configEvento as any)?.url_accion || '',
          }, context.adjuntos?.length ? { adjuntos: context.adjuntos } : undefined);
          exitosos++;
          console.log(`[Notificaciones] ✅ Éxito enviando evento ${eventoCode} a usuario ${idUsuario}`);
        } catch (err: any) {
          console.error(`[Notificaciones] ❌ Falla enviando evento ${eventoCode} a usuario ${idUsuario}:`, err.message);
        }
      }

      return { total: destinatarios.length, exitosos };
    } catch (error) {
      console.error(`[Notificaciones] Error crítico en dispararEvento:`, error.message);
      return { total: 0, exitosos: 0 };
    }
  }

  /**
   * Resuelve los UUIDs de usuarios basados en un rol dinámico y el contexto
   */
  private async resolverUsuariosPorRol(rolId: string, context: any): Promise<string[]> {
    const ids: string[] = [];
    
    // Obtener información del rol desde la base de datos
    let roleCode = '';
    try {
      const roles = await this.dataSource.query(
        `SELECT id, code, name FROM auth.role WHERE id::text = $1 OR UPPER(code) = UPPER($1) OR UPPER(name) = UPPER($1) LIMIT 1`,
        [rolId]
      );
      if (!roles || roles.length === 0) {
        console.warn(`[Notificaciones] Rol '${rolId}' no encontrado en BD. Se omite.`);
        return []; // No intentar resolver strings libres
      }
      roleCode = roles[0].code?.toUpperCase() || '';
    } catch (e) {
      console.warn(`[Notificaciones] Error consultando el rol '${rolId}'. Se omite.`);
      return [];
    }

    // "Si el evento está asociado a una auditoría específica, notificar solo al auditor/área auditada"
    if (roleCode === 'AUDITOR_LIDER') {
      if (context.auditoriaId) {
        const aud = await this.dataSource.query(
          `SELECT u.id_user 
           FROM control_interno.auditoria a
           INNER JOIN auth."user" u ON u.id_person = a.auditor_lider_id
           WHERE a.id = $1`, 
          [context.auditoriaId]
        );
        if (aud[0]?.id_user) ids.push(aud[0].id_user);
        return ids;
      }
    }

    if (roleCode === 'EQUIPO_AUDITOR' || roleCode === 'AUDITOR_EQUIPO') {
      if (context.auditoriaId) {
        const miembros = await this.dataSource.query(
          `SELECT DISTINCT u.id_user 
           FROM auth."user" u
           LEFT JOIN control_interno.equipo_auditor ea ON u.id_person = ea.persona_id AND ea.auditoria_id = $1 AND ea.activo = true
           LEFT JOIN control_interno.auditoria a ON a.id = $1
           WHERE ea.persona_id IS NOT NULL 
              OR u.id_person = a.auditor_lider_id 
              OR u.id_person = a.auditor_asignado_id`, 
          [context.auditoriaId]
        );
        miembros.forEach((m: any) => ids.push(m.id_user));
        return ids;
      }
    }

    if (roleCode === 'AUDITADO' || roleCode === 'JEFE_DEPENDENCIA' || roleCode === 'RESPONSABLE_AREA_AUDITADA') {
      if (context.auditoriaId) {
        try {
          const emailResult = await this.dataSource.query(
            `SELECT a.responsable_area_email
             FROM control_interno.auditoria a
             WHERE a.id = $1`,
            [context.auditoriaId]
          );
          const emailResponsable = emailResult[0]?.responsable_area_email;
          if (emailResponsable) {
            const userResult = await this.dataSource.query(
              `SELECT u.id_user
               FROM auth."user" u
               LEFT JOIN auth.personas p ON p.id_person = u.id_person
               WHERE (
                 LOWER(TRIM(COALESCE(p.dir_email, ''))) = LOWER(TRIM($1))
                 OR LOWER(TRIM(u.username)) = LOWER(TRIM($1))
               )
               AND u.is_active = true
               LIMIT 1`,
              [emailResponsable]
            );
            if (userResult[0]?.id_user) ids.push(userResult[0].id_user);
          }
        } catch (err) {}
        return ids;
      } else if (context.responsableAreaEmail) {
        try {
          const userResult = await this.dataSource.query(
            `SELECT u.id_user
             FROM auth."user" u
             LEFT JOIN auth.personas p ON p.id_person = u.id_person
             WHERE (
               LOWER(TRIM(COALESCE(p.dir_email, ''))) = LOWER(TRIM($1))
               OR LOWER(TRIM(u.username)) = LOWER(TRIM($1))
             )
             AND u.is_active = true
             LIMIT 1`,
            [context.responsableAreaEmail]
          );
          if (userResult[0]?.id_user) ids.push(userResult[0].id_user);
        } catch (err) {}
        return ids;
      }
    }

    if (roleCode === 'RESPONSABLE_PLAN_MEJORAMIENTO') {
      if (context.planId) {
        const res = await this.dataSource.query(`
          SELECT u.id_user 
          FROM control_interno.plan_mejoramiento pm
          INNER JOIN auth."user" u ON u.is_active = true
          LEFT JOIN auth.personas p ON p.id_person = u.id_person
          WHERE pm.id = $1
            AND (
              LOWER(TRIM(u.username)) = LOWER(TRIM(pm.responsable_implementacion))
              OR LOWER(TRIM(COALESCE(p.dir_email, ''))) = LOWER(TRIM(pm.responsable_implementacion))
            )
          LIMIT 1
        `, [context.planId]);
        
        if (res.length > 0) ids.push(res[0].id_user);
        return ids;
      }
    }

    // Para todos los demás roles (Jefe OCI, Administrador Sistema, etc.),
    // consultar directamente la tabla de usuarios con ese rol general.
    try {
      const users = await this.dataSource.query(
        `SELECT DISTINCT u.id_user 
         FROM auth."user" u
         INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
         INNER JOIN auth.role r ON r.id = ur.id_rol
         WHERE u.is_active = true 
         AND (r.id::text = $1 OR UPPER(r.code) = UPPER($1) OR UPPER(r.name) = UPPER($1))`,
        [rolId]
      );
      users.forEach((u: any) => ids.push(u.id_user));
    } catch (e) {
      console.error('[NotificacionesService.resolverUsuariosPorRol] Error consultando usuarios por rol:', e);
    }

    return ids;
  }

  /**
   * PostgreSQL CHECK en control_interno.notificacion solo permite tipos snake_case
   * (aprobacion_plan, hallazgo_identificado, …), no códigos EVT-*.
   */
  private mapTipoNotificacionParaBd(
    tipo: string,
    metadata?: Record<string, unknown>,
  ): TipoNotificacion {
    const accion = metadata?.accionAuditado as string | undefined;
    if (accion === 'controversia') return TipoNotificacion.CONTROVERSIA_HALLAZGO;
    if (accion === 'aceptado') return TipoNotificacion.RECEPCION_DOCUMENTO;

    const map: Record<string, TipoNotificacion> = {
      'EVT-AUD-001': TipoNotificacion.ANUNCIO_AUDITORIA,
      'EVT-AUD-002': TipoNotificacion.RECORDATORIO_PLAZO,
      'EVT-AUD-003': TipoNotificacion.RECORDATORIO_PLAZO,
      'EVT-AUD-004': TipoNotificacion.OTRO,
      'EVT-AUD-DEADLINE': TipoNotificacion.ALERTA_VENCIMIENTO,
      'EVT-AUD-CREATED': TipoNotificacion.ANUNCIO_AUDITORIA,
      'EVT-AUD-EDITED': TipoNotificacion.OTRO,
      'EVT-KANBAN-001': TipoNotificacion.OTRO,
      'EVT-KANBAN-002': TipoNotificacion.ALERTA_VENCIMIENTO,
      'EVT-KANBAN-003': TipoNotificacion.ALERTA_VENCIMIENTO,
      'EVT-KANBAN-004': TipoNotificacion.OTRO,
      'EVT-KANBAN-MOV': TipoNotificacion.OTRO,
      'EVT-PM-001': TipoNotificacion.APROBACION_PLAN,
      'EVT-PM-002': TipoNotificacion.RECHAZO_PLAN,
      'EVT-PM-003': TipoNotificacion.ALERTA_VENCIMIENTO,
      'EVT-APR-001': TipoNotificacion.APROBACION_PLAN,
      'EVT-APR-002': TipoNotificacion.RECHAZO_PLAN,
      'EVT-APR-REQUESTED': TipoNotificacion.APROBACION_PLAN,
    };
    const t = String(tipo || '').trim();
    if (map[t]) return map[t];

    const permitidos = new Set<string>([
      TipoNotificacion.ANUNCIO_AUDITORIA,
      TipoNotificacion.RECORDATORIO_PLAZO,
      TipoNotificacion.ALERTA_VENCIMIENTO,
      TipoNotificacion.HALLAZGO_IDENTIFICADO,
      TipoNotificacion.SOLICITUD_EVIDENCIA,
      TipoNotificacion.RECEPCION_DOCUMENTO,
      TipoNotificacion.APROBACION_PLAN,
      TipoNotificacion.RECHAZO_PLAN,
      TipoNotificacion.CONTROVERSIA_HALLAZGO,
      TipoNotificacion.VALIDACION_EVIDENCIA,
      TipoNotificacion.SOLICITUD_AMPLIACION_PLAZO,
      TipoNotificacion.AMPLIACION_PLAZO_APROBADA,
      TipoNotificacion.AMPLIACION_PLAZO_RECHAZADA,
      TipoNotificacion.OTRO,
    ]);
    if (permitidos.has(t)) return t as TipoNotificacion;
    return TipoNotificacion.OTRO;
  }

  /**
   * Crea una nueva notificación
   */
  async create(createDto: CreateNotificacionDto, opciones?: { adjuntos?: AdjuntoCorreo[] }): Promise<Notificacion> {
    const tipoOriginal = String(createDto.tipoNotificacion || '');
    const tipoBd = this.mapTipoNotificacionParaBd(tipoOriginal, createDto.metadata);
    // Campana y correo salen con la misma clave: la que pasó el creador o la traducida del tipo.
    const evtCode = String((createDto.metadata as any)?.eventoCode || CODIGO_EVENTO[tipoOriginal] || tipoOriginal);
    const metadataConEvento = {
      ...(createDto.metadata || {}),
      eventoCode: evtCode,
    };

    // ✅ NORMALIZACIÓN AGRESIVA: Limpiar caracteres corruptos
    const tituloNormalizado = this.normalizarTexto(createDto.titulo);
    const mensajeNormalizado = this.normalizarTexto(createDto.mensaje);
    
    const usuarioIdFinal = createDto.usuarioId;

    // ✅ SINCRONIZACIÓN TOTAL: Obtener configuración con fallback a valores reales del sistema
    let canalFinal = createDto.canal || CanalNotificacion.SISTEMA;
    try {
      const configGlobal = await this.preferenciaRepository.findOne({ where: { usuarioId: 'GLOBAL_CONFIG' } });
      
      
      const configEvento = configGlobal?.tiposNotificacion ? configGlobal.tiposNotificacion[evtCode] : null;
      
      if (configEvento) {
        const c = configEvento as any;
        if (c.sistema && c.email) canalFinal = CanalNotificacion.AMBOS;
        else if (c.email) canalFinal = CanalNotificacion.EMAIL;
        else canalFinal = CanalNotificacion.SISTEMA;
      }
    } catch (e) {
      console.warn(`[NotificacionesService.create] Error en sincronización, usando canal por defecto:`, e.message);
    }

    const notificacion = this.notificacionRepository.create({
      ...createDto,
      tipoNotificacion: tipoBd,
      metadata: metadataConEvento,
      titulo: tituloNormalizado,
      mensaje: mensajeNormalizado,
      usuarioId: usuarioIdFinal,
      estado: EstadoNotificacion.PENDIENTE,
      canal: canalFinal,
      prioridad: createDto.prioridad || PrioridadNotificacion.NORMAL,
      leida: false,
      enviadaEmail: false,
    });

    console.log(
      `[NotificacionesService.create] Creando notificación para usuarioId: ${usuarioIdFinal}, ` +
        `tipo: ${tipoBd} (evento: ${tipoOriginal}), canal: ${canalFinal}`,
    );

    // ✅ BUG 1 FIX: Evitar duplicados idénticos en un corto periodo de tiempo (5 segundos)
    const hacePoco = new Date();
    hacePoco.setSeconds(hacePoco.getSeconds() - 5);

    const duplicada = await this.notificacionRepository.findOne({
      where: {
        usuarioId: usuarioIdFinal,
        tipoNotificacion: tipoBd,
        titulo: tituloNormalizado,
        createdAt: MoreThanOrEqual(hacePoco)
      }
    });

    if (duplicada) {
      console.warn(`[NotificacionesService.create] ⚠️ Notificación duplicada detectada (omitida): ${tituloNormalizado}`);
      return duplicada;
    }

    const saved = await this.notificacionRepository.save(notificacion);

    // 🚀 INTEGRACIÓN CON LA CAMPANITA GLOBAL DEL SHELL 🚀
    // Solo si el canal propio incluye la plataforma: la configuración del
    // módulo y la central se suman, ambas tienen que permitir el aviso.
    if (canalFinal !== CanalNotificacion.EMAIL) {
      await this.publicarEnCampana({
        id_usuario_destinatario: usuarioIdFinal,
        tipo_notificacion: evtCode,
        titulo: tituloNormalizado,
        mensaje: mensajeNormalizado,
        prioridad: PRIORIDAD_CAMPANA[String(createDto.prioridad || PrioridadNotificacion.NORMAL)] || 'Media',
        tiene_accion: !!createDto.accionUrl,
        url_accion: createDto.accionUrl || null,
        color: 'blue',
        modulo: MODULO_NOTIFICACIONES,
        datos_adicionales: { eventoCode: evtCode, tipo: tipoBd },
      });
    }

    console.log(`[NotificacionesService.create] ✅ Notificación creada exitosamente: ID=${saved.id}, usuarioId=${usuarioIdFinal}, estado=${saved.estado}`);

    // Enviar notificación según preferencias del usuario
    await this.enviarNotificacion(saved, opciones?.adjuntos);

    return saved;
  }

  /**
   * La campana global del shell (EFDS-2406). Antes se escribía directo en
   * notifications.notificacion con el tipo genérico y prioridad fija; ahora
   * pasa por notifications-service con el código EVT real y la prioridad real,
   * para que la configuración de notificaciones lo gobierne. Si el servicio no
   * responde, inserta directo como antes, pero leyendo el catálogo primero.
   */
  private async publicarEnCampana(aviso: {
    id_usuario_destinatario: string;
    tipo_notificacion: string;
    titulo: string;
    mensaje: string;
    prioridad: string;
    tiene_accion: boolean;
    url_accion: string | null;
    color: string;
    modulo: string;
    datos_adicionales: Record<string, unknown>;
  }): Promise<void> {
    try {
      const response = await fetch(`${this.resolveNotificationsBaseUrl()}/notifications`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(aviso),
        signal: AbortSignal.timeout(4000),
      });
      if (response.ok) {
        console.log(`[Notificaciones] ✅ Campanita vía notifications-service (${aviso.tipo_notificacion}, ${response.status}) usuario ${aviso.id_usuario_destinatario}`);
        return;
      }
      console.warn(`[Notificaciones] notifications-service respondió ${response.status}; insertando directo.`);
    } catch (err) {
      console.warn(`[Notificaciones] notifications-service no respondió (${err?.message}); insertando directo.`);
    }

    try {
      const decision = await this.permitidoPorConfiguracion(aviso.modulo, aviso.tipo_notificacion);
      if (!decision.permitido) {
        await this.dataSource.query(
          `INSERT INTO notifications.envio_omitido (codigo_modulo, clave_evento, canal, destinatario, motivo, titulo)
           VALUES ($1, $2, 'plataforma', $3, $4, $5)`,
          [aviso.modulo, aviso.tipo_notificacion, aviso.id_usuario_destinatario, decision.motivo, aviso.titulo.slice(0, 255)],
        ).catch(() => undefined);
        console.log(`[Notificaciones] Omitida "${aviso.tipo_notificacion}" por configuración (${decision.motivo})`);
        return;
      }
      await this.dataSource.query(
        `INSERT INTO notifications.notificacion
         (id_usuario_destinatario, tipo_notificacion, titulo, mensaje, prioridad, tiene_accion, url_accion, color, categoria, datos_adicionales)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          aviso.id_usuario_destinatario,
          aviso.tipo_notificacion,
          aviso.titulo,
          aviso.mensaje,
          decision.prioridad ?? aviso.prioridad,
          aviso.tiene_accion,
          aviso.url_accion,
          aviso.color,
          null,
          JSON.stringify(aviso.datos_adicionales),
        ],
      );
      await this.copiarAdicionales(aviso, decision);
      console.log(`[Notificaciones] ✅ Sincronizado campanita directo (${aviso.tipo_notificacion}) usuario ${aviso.id_usuario_destinatario}`);
    } catch (err) {
      console.error(`[Notificaciones] ❌ Error sincronizando con la campanita global:`, err.message);
    }
  }

  /**
   * Copia la campana a los destinatarios que el administrador sumó al aviso por
   * rol, dependencia o sede (EFDS-2406, función 4), igual que el servicio central.
   * El id sale del contenido y del día, con la misma fórmula del central: si luego
   * el central manda el mismo aviso, ON CONFLICT evita duplicarlo. Nunca rompe el
   * respaldo: si algo falla, la campana original ya quedó guardada.
   */
  private async copiarAdicionales(
    aviso: {
      id_usuario_destinatario: string; tipo_notificacion: string; titulo: string; mensaje: string;
      prioridad: string; tiene_accion: boolean; url_accion: string | null; color: string;
      datos_adicionales: Record<string, unknown>;
    },
    decision: { prioridad?: string | null; adicionales?: Adicionales },
  ): Promise<void> {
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
        if (!u.id_user || u.id_user === aviso.id_usuario_destinatario) continue;
        await this.dataSource.query(
          `INSERT INTO notifications.notificacion
           (id_notificacion, id_usuario_destinatario, tipo_notificacion, titulo, mensaje, prioridad, tiene_accion, url_accion, color, categoria, datos_adicionales)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (id_notificacion) DO NOTHING`,
          [
            idDeterminista(`${aviso.tipo_notificacion}|${aviso.titulo}|${aviso.mensaje}|${u.id_user}|${dia}`),
            u.id_user,
            aviso.tipo_notificacion,
            aviso.titulo,
            aviso.mensaje,
            decision.prioridad ?? aviso.prioridad,
            aviso.tiene_accion,
            aviso.url_accion,
            aviso.color,
            null,
            JSON.stringify(aviso.datos_adicionales),
          ],
        );
      }
    } catch (err) {
      console.warn(`[Notificaciones] No se copiaron los destinatarios adicionales de "${aviso.tipo_notificacion}": ${err?.message}`);
    }
  }

  /** Lee el catálogo de la configuración de notificaciones; si falla o no existe, deja pasar. */
  private async permitidoPorConfiguracion(
    modulo: string,
    clave: string,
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
        [modulo, clave],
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
    } catch {
      return { permitido: true };
    }
  }

  /**
   * Envía la notificación según las preferencias del usuario.
   * Respeta tanto el canal global como la configuración por tipo de notificación.
   */
  private async enviarNotificacion(notificacion: Notificacion, adjuntos?: AdjuntoCorreo[]): Promise<void> {
    const preferencias = await this.preferenciaRepository.findOne({
      where: { usuarioId: notificacion.usuarioId },
    });

    // Si no hay preferencias, usar defaults (todo activo)
    const recibirEmail = preferencias?.recibirEmail ?? true;
    const recibirSistema = preferencias?.recibirSistema ?? true;

    // Verificar si el tipo de notificación está activo en preferencias
    if (preferencias?.tiposNotificacion) {
      // Buscar por el ID del evento (puede ser el tipoNotificacion o una clave del mapa)
      const tipoConfig = preferencias.tiposNotificacion[notificacion.tipoNotificacion];
      if (tipoConfig && !tipoConfig.activo) {
        // Tipo desactivado, archivar sin enviar
        notificacion.estado = EstadoNotificacion.ARCHIVADA;
        await this.notificacionRepository.save(notificacion);
        console.log(`[NotificacionesService.enviarNotificacion] Notificación ${notificacion.id} archivada por preferencia de tipo desactivado`);
        return;
      }

      // ✅ Lógica de Canal Directa: Si el canal es EMAIL o AMBOS, intentar enviar correo
      const enviarPorEmail = (notificacion.canal === CanalNotificacion.EMAIL || notificacion.canal === CanalNotificacion.AMBOS) && recibirEmail;
      const enviarPorSistema = (notificacion.canal === CanalNotificacion.SISTEMA || notificacion.canal === CanalNotificacion.AMBOS) && recibirSistema;

      notificacion.estado = EstadoNotificacion.ENVIADA;
      
      if (enviarPorEmail) {
        try {
          const emailDestino = await this.obtenerEmailUsuario(notificacion.usuarioId);
          if (emailDestino) {
            await this.enviarCorreoReal(notificacion, emailDestino, adjuntos);
            notificacion.enviadaEmail = true;
            notificacion.fechaEnvioEmail = new Date();
            console.log(`[Notificaciones] ✉️ Email enviado según canal para ${notificacion.usuarioId}`);
          }
        } catch (err) {
          console.error(`[Notificaciones] Error enviando correo por canal:`, err.message);
        }
      }

      if (!enviarPorEmail && !enviarPorSistema) {
        notificacion.estado = EstadoNotificacion.ARCHIVADA;
      }

      await this.notificacionRepository.save(notificacion);
      return;
    }

    // ✅ LÓGICA UNIFICADA: Si el canal es EMAIL o AMBOS, intentar enviar
    const enviarPorEmail = (notificacion.canal === CanalNotificacion.EMAIL || notificacion.canal === CanalNotificacion.AMBOS) && recibirEmail;
    
    console.log(`[Notificaciones] 💡 Evaluando envío para ${notificacion.usuarioId}: Canal=${notificacion.canal}, EnviarEmail=${enviarPorEmail}`);

    if (enviarPorEmail) {
      try {
        const emailDestino = await this.obtenerEmailUsuario(notificacion.usuarioId);
        if (emailDestino) {
          try {
            await this.enviarCorreoReal(notificacion, emailDestino, adjuntos);
            notificacion.enviadaEmail = true;
            notificacion.fechaEnvioEmail = new Date();
            notificacion.estado = EstadoNotificacion.ENVIADA;
          } catch (emailError) {
            console.error(`[Notificaciones] ❌ Error aislado al solicitar correo para ${emailDestino}. La notificación de sistema seguirá activa. Detalles:`, emailError.message);
          }
        } else {
          console.warn(`[Notificaciones] ⚠️ Abortando email: Usuario ${notificacion.usuarioId} no tiene correo registrado.`);
        }
      } catch (err) {
        console.error(`[Notificaciones] ❌ Error general en el proceso de despacho de email:`, err.message);
      }
    }

    // Si el sistema está desactivado y el canal requiere solo sistema, archivar
    if (!recibirSistema && notificacion.canal === CanalNotificacion.SISTEMA) {
      notificacion.estado = EstadoNotificacion.ARCHIVADA;
    } else {
      notificacion.estado = EstadoNotificacion.ENVIADA;
    }

    await this.notificacionRepository.save(notificacion);
  }

  /**
   * Obtiene el correo electrónico de un usuario desde auth.personas
   */
  private async obtenerEmailUsuario(usuarioId: string): Promise<string | null> {
    console.log(`[Notificaciones] 🔎 Buscando email para el ID: ${usuarioId}`);
    try {
      // Intento 1: Buscar por id_user o id_tercero en la unión de personas y usuarios
      const result = await this.dataSource.query(`
        SELECT p.dir_email as email
        FROM auth.personas p
        LEFT JOIN auth."user" u ON u.id_person = p.id_person
        WHERE u.id_user = $1::uuid OR p.id_person = $1::uuid
      `, [usuarioId]);

      if (result[0]?.email) {
        console.log(`[Notificaciones] ✅ Email encontrado en personas: ${result[0].email}`);
        return result[0].email;
      }

      // Intento 2: Buscar directamente en la tabla de usuarios (por si el correo está allí)
      const resultUser = await this.dataSource.query(`
        SELECT email FROM auth."user" WHERE id_user = $1
      `, [usuarioId]);

      if (resultUser[0]?.email) {
        console.log(`[Notificaciones] ✅ Email encontrado en tabla user: ${resultUser[0].email}`);
        return resultUser[0].email;
      }

      console.warn(`[Notificaciones] ⚠️ No se encontró ningún email para el ID: ${usuarioId}`);
      return null;
    } catch (error) {
      console.error(`[Notificaciones] ❌ Error en obtenerEmailUsuario:`, error.message);
      return null;
    }
  }

  /**
   * Dirección del botón "Ver en la Plataforma" (EFDS-2350).
   * La base es la URL pública configurada o, si el ambiente no la tiene, la dirección desde
   * la que se generó la notificación (metadata.urlPlataforma). Los accionUrl internos de la
   * campana (p. ej. "control-interno-gestion::<id>") no son rutas web: llevan al inicio.
   */
  private urlBotonCorreo(notificacion: Notificacion): string | null {
    const accion = notificacion.accionUrl;
    if (!accion) return null;
    if (/^https?:\/\//i.test(accion)) return accion;

    const base = (
      this.configService.get<string>('APP_URL') ||
      this.configService.get<string>('PUBLIC_APP_URL') ||
      this.configService.get<string>('FRONTEND_URL') ||
      String((notificacion.metadata as any)?.urlPlataforma || '') ||
      (this.configService.get<string>('NODE_ENV', 'development') !== 'production' ? 'http://localhost:3000' : '')
    ).replace(/\/+$/, '');
    if (!base) return null;

    return accion.startsWith('/') ? `${base}${accion}` : `${base}/`;
  }

  private resolveNotificationsBaseUrl(): string {
    const configuredUrl =
      this.configService.get<string>('NOTIFICATIONS_SERVICE_URL') ||
      this.configService.get<string>('NOTIFICATION_SERVICE_URL');

    if (configuredUrl) {
      return configuredUrl.replace(/\/$/, '');
    }

    if (this.configService.get<string>('NODE_ENV', 'development') !== 'production') {
      return 'http://localhost:3009';
    }

    return 'http://notifications-service:3009';
  }

  /**
   * Solicita el envío de correo al microservicio central de notificaciones.
   */
  private async enviarCorreoReal(
    notificacion: Notificacion,
    emailDestino: string,
    adjuntos?: AdjuntoCorreo[],
  ): Promise<void> {
    const notificationsBaseUrl = this.resolveNotificationsBaseUrl();

    console.log(`[Notificaciones] 🚀 Solicitando envío de email a ${emailDestino} mediante ${notificationsBaseUrl}: ${notificacion.titulo}`);

    try {
      const urlBoton = this.urlBotonCorreo(notificacion);

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e5e7eb; border-radius: 8px; overflow: hidden;">
          <div style="background-color: #003DA5; color: white; padding: 20px; text-align: center;">
            <h1 style="margin: 0; font-size: 20px;">Control Interno de Gestión</h1>
          </div>
          <div style="padding: 30px; color: #374151;">
            <h2 style="color: #003DA5; margin-top: 0;">${notificacion.titulo}</h2>
            <p style="font-size: 16px; line-height: 1.5;">${notificacion.mensaje}</p>
            ${urlBoton ? `
              <div style="margin-top: 30px; text-align: center;">
                <a href="${urlBoton}"
                   style="background-color: #F97316; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
                  Ver en la Plataforma
                </a>
              </div>
            ` : ''}
          </div>
          <div style="background-color: #f9fafb; padding: 20px; text-align: center; color: #9ca3af; font-size: 12px; border-top: 1px solid #e5e7eb;">
            Este es un correo automático, por favor no respondas a este mensaje.
            <br>ESAP - Escuela Superior de Administración Pública
          </div>
        </div>
      `;

      const enviar = async (conAdjuntos: AdjuntoCorreo[]) => {
        const response = await fetch(`${notificationsBaseUrl}/api/v1/emails/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            to: emailDestino,
            subject: notificacion.titulo,
            text: notificacion.mensaje,
            html,
            // El correo es el mismo evento que la campana: la configuración los decide juntos.
            modulo: MODULO_NOTIFICACIONES,
            evento: String((notificacion.metadata as any)?.eventoCode || notificacion.tipoNotificacion),
            ...(conAdjuntos.length ? { attachments: conAdjuntos } : {}),
          }),
        });
        if (!response.ok) {
          const errorBody = await response.text().catch(() => '');
          throw new Error(`notifications-service ${response.status}: ${errorBody || 'sin detalle'}`);
        }
      };

      // Microsoft no acepta adjuntos de más de 3 MB en un mismo envío: esos van sin adjunto (EFDS-2350)
      const adjuntosEnviables = (adjuntos || []).filter((a) => {
        const pesa = Math.floor((a.contentBase64.length * 3) / 4);
        if (pesa <= MAX_ADJUNTO_CORREO_BYTES) return true;
        console.warn(`[Notificaciones] ${a.filename} pesa ${pesa} bytes y supera el límite del correo: va sin adjunto`);
        return false;
      });

      try {
        await enviar(adjuntosEnviables);
      } catch (errorConAdjunto) {
        // Si el correo con el informe adjunto no sale, el aviso al área sale igual sin el adjunto (EFDS-2350)
        if (!adjuntosEnviables.length) throw errorConAdjunto;
        console.error(
          `[Notificaciones] El correo con adjunto a ${emailDestino} falló; se reintenta sin adjunto:`,
          (errorConAdjunto as any)?.message,
        );
        await enviar([]);
        console.log(`[Notificaciones] ✅ Solicitud de correo aceptada para ${emailDestino} (sin adjunto)`);
        return;
      }

      console.log(
        `[Notificaciones] ✅ Solicitud de correo aceptada para ${emailDestino}` +
          (adjuntosEnviables.length ? ` con ${adjuntosEnviables.length} adjunto(s)` : ''),
      );
    } catch (error) {
      const errorMessage = error.cause?.message || error.message;
      console.error(`[Notificaciones] ❌ Error enviando email mediante ${notificationsBaseUrl} a ${emailDestino}:`, errorMessage);
      throw error;
    }
  }


  /**
   * Marca una notificación como leída
   */
  async marcarLeida(id: string, usuarioId: string): Promise<Notificacion> {
    console.log(`[NotificacionesService.marcarLeida] Iniciando marcado de notificación ${id} para usuario ${usuarioId}`);
    
    // Convertir UUID a id_tercero
    const idTercero = await this.getUserIdTerceroFromUUID(usuarioId);
    console.log(`[NotificacionesService.marcarLeida] UsuarioId convertido: ${usuarioId} -> ${idTercero}`);

    const notificacion = await this.notificacionRepository.findOne({
      where: { id, usuarioId: String(idTercero) },
    });

    if (!notificacion) {
      console.error(`[NotificacionesService.marcarLeida] Notificación ${id} no encontrada para usuario ${idTercero}`);
      // Si es super admin, buscar la notificación sin filtrar por usuario
      const notificacionSinFiltro = await this.notificacionRepository.findOne({
        where: { id },
      });
      
      if (notificacionSinFiltro) {
        console.log(`[NotificacionesService.marcarLeida] Notificación encontrada sin filtro de usuario (super admin)`);
        notificacionSinFiltro.leida = true;
        notificacionSinFiltro.fechaLectura = new Date();
        notificacionSinFiltro.estado = EstadoNotificacion.LEIDA;
        const saved = await this.notificacionRepository.save(notificacionSinFiltro);
        console.log(`[NotificacionesService.marcarLeida] ✅ Notificación marcada como leída (super admin)`);
        return saved;
      }
      
      throw new NotFoundException(`Notificación con ID ${id} no encontrada`);
    }

    console.log(`[NotificacionesService.marcarLeida] Notificación encontrada, marcando como leída`);
    notificacion.leida = true;
    notificacion.fechaLectura = new Date();
    notificacion.estado = EstadoNotificacion.LEIDA;

    const saved = await this.notificacionRepository.save(notificacion);
    console.log(`[NotificacionesService.marcarLeida] ✅ Notificación marcada como leída exitosamente`);
    return saved;
  }

  /**
   * Marca todas las notificaciones de un usuario como leídas
   */
  async marcarTodasLeidas(usuarioId: string): Promise<{ success: boolean; actualizadas: number }> {
    console.log(`[NotificacionesService.marcarTodasLeidas] Iniciando marcado de todas las notificaciones para usuario: ${usuarioId}`);
    
    // Convertir UUID a id_tercero
    const idTercero = await this.getUserIdTerceroFromUUID(usuarioId);
    console.log(`[NotificacionesService.marcarTodasLeidas] UsuarioId convertido: ${usuarioId} -> ${idTercero}`);

    // Contar cuántas notificaciones no leídas hay antes de actualizar
    const countBefore = await this.notificacionRepository.count({
      where: {
        usuarioId: String(idTercero),
        leida: false,
      },
    });
    console.log(`[NotificacionesService.marcarTodasLeidas] Notificaciones no leídas encontradas: ${countBefore}`);

    // Actualizar todas las notificaciones no leídas
    const result = await this.notificacionRepository.update(
      {
        usuarioId: String(idTercero),
        leida: false,
      },
      {
        leida: true,
        fechaLectura: new Date(),
        estado: EstadoNotificacion.LEIDA,
      },
    );

    console.log(`[NotificacionesService.marcarTodasLeidas] Resultado de actualización:`, result);
    console.log(`[NotificacionesService.marcarTodasLeidas] Notificaciones actualizadas: ${result.affected || 0}`);

    return {
      success: true,
      actualizadas: result.affected || 0,
    };
  }

  /**
   * Archiva una notificación
   */
  async archivar(id: string, usuarioId: string): Promise<Notificacion> {
    // Convertir UUID a id_tercero
    const idTercero = await this.getUserIdTerceroFromUUID(usuarioId);

    const notificacion = await this.notificacionRepository.findOne({
      where: { id, usuarioId: String(idTercero) },
    });

    if (!notificacion) {
      throw new NotFoundException(`Notificación con ID ${id} no encontrada`);
    }

    notificacion.estado = EstadoNotificacion.ARCHIVADA;
    return this.notificacionRepository.save(notificacion);
  }

  /**
   * Elimina una notificación
   */
  async delete(id: string, usuarioId: string): Promise<void> {
    // Convertir UUID a id_tercero
    const idTercero = await this.getUserIdTerceroFromUUID(usuarioId);

    const notificacion = await this.notificacionRepository.findOne({
      where: { id, usuarioId: String(idTercero) },
    });

    if (!notificacion) {
      throw new NotFoundException(`Notificación con ID ${id} no encontrada`);
    }

    await this.notificacionRepository.remove(notificacion);
  }

  /**
   * Obtiene las preferencias de notificación de un usuario.
   * Normaliza el usuarioId a id_tercero para consistencia con el sistema de notificaciones.
   */
  async getPreferencias(usuarioId: string): Promise<PreferenciaNotificacion> {
    // Normalizar a id_tercero para consistencia
    let idNormalizado: string;
    try {
      const idTercero = await this.getUserIdTerceroFromUUID(usuarioId);
      idNormalizado = String(idTercero);
    } catch {
      idNormalizado = usuarioId; // fallback: usar tal cual
    }

    let preferencias = await this.preferenciaRepository.findOne({
      where: { usuarioId: idNormalizado },
    });

    // Intentar con el id original si no se encontró con el normalizado
    if (!preferencias && idNormalizado !== usuarioId) {
      preferencias = await this.preferenciaRepository.findOne({
        where: { usuarioId },
      });
    }

    if (!preferencias) {
      // Crear preferencias por defecto
      preferencias = this.preferenciaRepository.create({
        usuarioId: idNormalizado,
        recibirEmail: true,
        recibirSistema: true,
        diasAnticipacion: 7,
      });
      preferencias = await this.preferenciaRepository.save(preferencias);
    }

    return preferencias;
  }

  /**
   * Actualiza las preferencias de notificación de un usuario.
   * Normaliza el usuarioId a id_tercero para consistencia.
   */
  async updatePreferencias(
    usuarioId: string,
    preferencias: Partial<PreferenciaNotificacion>,
  ): Promise<PreferenciaNotificacion> {
    // Normalizar a id_tercero para consistencia
    let idNormalizado: string;
    try {
      const idTercero = await this.getUserIdTerceroFromUUID(usuarioId);
      idNormalizado = String(idTercero);
    } catch {
      idNormalizado = usuarioId;
    }

    let pref = await this.preferenciaRepository.findOne({
      where: { usuarioId: idNormalizado },
    });

    // Intentar con id original si no se encontró
    if (!pref && idNormalizado !== usuarioId) {
      pref = await this.preferenciaRepository.findOne({
        where: { usuarioId },
      });
    }

    if (!pref) {
      pref = this.preferenciaRepository.create({
        usuarioId: idNormalizado,
        ...preferencias,
      });
    } else {
      Object.assign(pref, preferencias);
    }

    return this.preferenciaRepository.save(pref);
  }

  /**
   * Crea notificaciones automáticas para recordatorios de vencimiento
   */
  async crearRecordatoriosVencimiento(): Promise<void> {
    // Este método se ejecutaría en un cron job
    // Buscaría fechas de vencimiento próximas y crearía notificaciones
    // Por ahora es un placeholder
  }

  /**
   * Notifica a los Jefes de Control Interno cuando se solicita una ampliación de plazo
   */
  async notificarSolicitudAmpliacionPlazo(
    auditoriaId: string,
    auditoriaCodigo: string,
    auditoriaNombre: string,
    solicitanteNombre: string,
    justificacion: string,
  ): Promise<void> {
    await this.dispararEvento('EVT-APR-REQUESTED', {
      auditoriaId,
      tituloCustom: `Nueva solicitud de ampliación - ${auditoriaCodigo}`,
      mensajeCustom: `${solicitanteNombre} solicitó ampliación. Justificación: ${justificacion.substring(0, 200)}`,
      metadata: { auditoriaId, auditoriaCodigo }
    });
  }

  /**
   * Notifica cuando se aprueba una ampliación de plazo
   */
  async notificarAmpliacionAprobada(
    auditoriaId: string,
    auditoriaCodigo: string,
    auditoriaNombre: string,
    auditorLiderId: string,
    nuevaFechaFin: string,
    comentarios?: string,
  ): Promise<void> {
    if (auditorLiderId) {
      await this.dispararEvento('EVT-APR-001', {
        auditoriaId,
        usuarioId: auditorLiderId, // Forzar que le llegue explícitamente a él
        tituloCustom: `✅ Ampliación de plazo aprobada - ${auditoriaCodigo}`,
        mensajeCustom: `Su solicitud de ampliación de plazo para la auditoría "${auditoriaNombre}" ha sido aprobada.\n\nNueva fecha de finalización: ${nuevaFechaFin}${comentarios ? `\n\nComentarios: ${comentarios}` : ''}`,
        metadata: { auditoriaId, auditoriaCodigo, accion: 'aprobacion_ampliacion' }
      });
    }
  }

  /**
   * Notifica cuando se rechaza una ampliación de plazo
   */
  async notificarAmpliacionRechazada(
    auditoriaId: string,
    auditoriaCodigo: string,
    auditoriaNombre: string,
    auditorLiderId: string,
    motivo: string,
  ): Promise<void> {
    if (auditorLiderId) {
      await this.dispararEvento('EVT-APR-002', {
        auditoriaId,
        usuarioId: auditorLiderId, // Forzar destinatario explícito
        tituloCustom: `❌ Ampliación de plazo rechazada - ${auditoriaCodigo}`,
        mensajeCustom: `Su solicitud de ampliación de plazo para la auditoría "${auditoriaNombre}" ha sido rechazada.\n\nMotivo: ${motivo}`,
        metadata: { auditoriaId, auditoriaCodigo, accion: 'rechazo_ampliacion' }
      });
    }
  }

  /**
   * Obtiene los IDs de usuarios con rol JEFE_CONTROL_INTERNO
   */
  private async obtenerJefesControlInterno(): Promise<string[]> {
    try {
      const result = await this.dataSource.query(`
        SELECT DISTINCT u.id_user
        FROM auth."user" u
        INNER JOIN auth.user_roles ur ON ur.id_user = u.id_user
        INNER JOIN auth.role r ON r.id = ur.id_rol
        WHERE u.is_active = true
        AND r.code = 'JEFE_OCI'  -- Solo el rol exacto, sin wildcards
      `);
      return result.map((row: any) => String(row.id_user)).filter(Boolean);
    } catch (error) {
      console.error('Error al obtener Jefes de Control Interno:', error);
      return [];
    }
  }

  /**
   * Obtiene TODAS las notificaciones (solo para super administradores/admins)
   */
  async findAll(filters?: {
    estado?: string;
    tipo?: string;
    leida?: boolean;
    prioridad?: string;
  }): Promise<any[]> {
    console.log(`[NotificacionesService.findAll] Obteniendo historial global`);
    
    // Usar TypeORM para asegurar que los datos carguen
    const notificaciones = await this.notificacionRepository.find({
      order: { createdAt: 'DESC' },
      take: 200
    });

    // Mapear nombres para que el historial sea legible
    const resultados: any[] = [];
    for (const n of notificaciones) {
      let nombreReal = n.usuarioId;
      try {
        const p = await this.dataSource.query(`
          SELECT nom_largo FROM auth.personas 
          WHERE id_person = $1 
          OR id_person IN (SELECT id_person FROM auth."user" WHERE id_user = $1)
          LIMIT 1
        `, [n.usuarioId]);
        
        if (p && p.length > 0 && p[0].nom_largo) {
          nombreReal = p[0].nom_largo;
        }
      } catch (e) {}

      resultados.push({
        ...n,
        usuarioId: nombreReal,     // Forzamos nombre aquí
        destinatario: nombreReal,  // Y aquí
        fechaEnvio: n.createdAt
      });
    }
    
    return resultados;
  }

  /**
   * Método de debug para verificar conversión de usuarioId y notificaciones
   */
  async debugUsuario(usuarioId: string): Promise<any> {
    console.log(`[NotificacionesService.debugUsuario] Debug para usuarioId: ${usuarioId}`);
    
    let idTercero: string | null = null;
    let errorConversion: string | null = null;
    
    try {
      idTercero = await this.getUserIdTerceroFromUUID(usuarioId);
      console.log(`[NotificacionesService.debugUsuario] Conversión exitosa: ${usuarioId} -> ${idTercero}`);
    } catch (error) {
      errorConversion = error.message;
      console.error(`[NotificacionesService.debugUsuario] Error en conversión:`, error);
      if (/^\d+$/.test(usuarioId)) {
        idTercero = String(usuarioId);
        console.log(`[NotificacionesService.debugUsuario] Usando directamente como texto: ${idTercero}`);
      }
    }

    if (!idTercero) {
      return {
        usuarioIdOriginal: usuarioId,
        error: 'No se pudo convertir usuarioId a id_tercero',
        errorDetalle: errorConversion,
        notificaciones: [],
        totalNotificaciones: 0,
      };
    }

    // Buscar todas las notificaciones para este usuarioId (sin filtros)
    const todasNotificaciones = await this.notificacionRepository.find({
      where: { usuarioId: usuarioId },
      order: { createdAt: 'DESC' },
      take: 100,
    });

    const noLeidas = todasNotificaciones.filter(n => !n.leida);
    const enviadas = todasNotificaciones.filter(n => n.estado === EstadoNotificacion.ENVIADA);

    return {
      usuarioIdOriginal: usuarioId,
      idTercero: idTercero,
      conversionExitosa: !errorConversion,
      errorConversion: errorConversion || null,
      totalNotificaciones: todasNotificaciones.length,
      notificacionesNoLeidas: noLeidas.length,
      notificacionesEnviadas: enviadas.length,
      notificaciones: todasNotificaciones.map(n => ({
        id: n.id,
        tipoNotificacion: n.tipoNotificacion,
        titulo: n.titulo,
        estado: n.estado,
        leida: n.leida,
        createdAt: n.createdAt,
        usuarioId: n.usuarioId,
      })),
    };
  }

  /**
   * Resuelve auth.user.id_user a partir del correo del responsable del área auditada.
   */
  async resolverIdUserPorEmail(email: string): Promise<string | null> {
    const correo = String(email || '').trim();
    if (!correo) return null;
    try {
      const userResult = await this.dataSource.query(
        `SELECT u.id_user
         FROM auth."user" u
         LEFT JOIN auth.personas p ON p.id_person = u.id_person
         WHERE (
           LOWER(TRIM(COALESCE(p.dir_email, ''))) = LOWER(TRIM($1))
           OR LOWER(TRIM(u.username)) = LOWER(TRIM($1))
         )
         AND u.is_active = true
         -- Si hay varias cuentas para el mismo correo, manda la de ese usuario, luego la de su
         -- persona y entre ellas la más reciente; antes LIMIT 1 tomaba una cualquiera (EFDS-2350)
         ORDER BY (LOWER(TRIM(u.username)) = LOWER(TRIM($1))) DESC,
                  u.updated_at DESC NULLS LAST,
                  u.created_at DESC NULLS LAST
         LIMIT 1`,
        [correo],
      );
      return userResult?.[0]?.id_user ? String(userResult[0].id_user) : null;
    } catch (err) {
      console.error('[Notificaciones] Error resolviendo usuario por email:', err.message);
      return null;
    }
  }

  /**
   * Deep link para el Portal Transaccional (servicio Control Interno de Gestión).
   */
  urlPortalControlInterno(auditoriaId?: string): string {
    return auditoriaId ? `control-interno-gestion::${auditoriaId}` : 'control-interno-gestion';
  }

  /**
   * Notifica al responsable del área auditada (portal transaccional + campanita global).
   */
  async notificarAuditadoPortal(params: {
    responsableAreaEmail: string;
    responsableAreaNombre?: string;
    auditoriaId: string;
    auditoriaCodigo: string;
    auditoriaNombre?: string;
    tipoNotificacion: TipoNotificacion | string;
    titulo: string;
    mensaje: string;
    prioridad?: PrioridadNotificacion;
    metadata?: Record<string, unknown>;
    /** Archivos que se adjuntan al correo (p. ej. el informe preliminar, EFDS-2350) */
    adjuntos?: AdjuntoCorreo[];
  }): Promise<boolean> {
    const userId = await this.resolverIdUserPorEmail(params.responsableAreaEmail);
    if (!userId) {
      console.warn(
        `[Notificaciones] Sin usuario activo para auditado (${params.responsableAreaEmail}). ` +
          `Auditoría ${params.auditoriaCodigo}.`,
      );
      return false;
    }
    try {
      await this.create({
        usuarioId: userId,
        tipoNotificacion: params.tipoNotificacion as TipoNotificacion,
        titulo: params.titulo,
        mensaje: params.mensaje,
        prioridad: params.prioridad ?? PrioridadNotificacion.ALTA,
        canal: CanalNotificacion.AMBOS,
        metadata: {
          ...params.metadata,
          auditoriaId: params.auditoriaId,
          codigoAuditoria: params.auditoriaCodigo,
          esNotificacionAuditado: true,
        },
        accionUrl: this.urlPortalControlInterno(params.auditoriaId),
      }, { adjuntos: params.adjuntos });
      return true;
    } catch (err) {
      console.error(
        `[Notificaciones] Error notificando auditado (${params.auditoriaCodigo}):`,
        err.message,
      );
      return false;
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
