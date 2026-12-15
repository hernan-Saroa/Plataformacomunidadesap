import { ForbiddenException, Injectable, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Conversacion } from './entities/conversacion.entity';
import { Mensaje } from './entities/mensaje.entity';
import { CreateConversacionDto } from './dto/create-conversacion.dto';
import { CreateMensajeDto } from './dto/create-mensaje.dto';
import { institutionalGuidance, menuSearchHelp } from './institutional-guidance';
import type { ChatbotAuthContext } from '../../auth/chatbot-auth.guard';
import { IsolucionService, searchTerms } from '../isolucion/isolucion.service';
import { KnowledgeAnswerService } from '../knowledge/knowledge-answer.service';
import { contentPolicy, contextQuestion, isContextFollowup, isScopeClarification, questionForReply, safeHistory } from './content-policy';
import { requestsRephrasing } from './conversation-voice';
import { briefDocumentAnswer } from '../knowledge/fast-knowledge';
import { relevantSources } from '../knowledge/evidence-policy';
import { platformGuidance } from './platform-guidance';
import { evidenceTerms } from '../isolucion/document-query';
import { DocumentReaderService } from '../knowledge/document-reader.service';
import { ChatbotTraceService } from './chatbot-trace.service';
import { TRACE_CONSENT_VERSION } from './trace-evidence';

export type ConversacionVisible = Omit<Conversacion, 'propietarioUsuarioId'> & { puedeEscribir: boolean };

@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(Conversacion)
    private readonly conversacionRepo: Repository<Conversacion>,
    @InjectRepository(Mensaje)
    private readonly mensajeRepo: Repository<Mensaje>,
    private readonly isolucion: IsolucionService,
    @Optional() private readonly knowledge?: KnowledgeAnswerService,
    @Optional() private readonly reader?: DocumentReaderService,
    @Optional() private readonly trace?: ChatbotTraceService,
  ) {}

  async crearConversacion(dto: CreateConversacionDto, actor: ChatbotAuthContext): Promise<ConversacionVisible> {
    this.exigirSesion(actor);
    const conversacion = this.conversacionRepo.create({
      titulo: dto.titulo || 'Nueva consulta',
      contexto: dto.contexto || 'general',
      propietarioUsuarioId: actor.userId,
      usuarioId: actor.userId,
      usuarioEmail: actor.email,
      usuarioNombre: actor.name?.slice(0, 255),
    });

    const guardada = await this.conversacionRepo.manager.transaction(async (manager) => {
      const guardada = await manager.getRepository(Conversacion).save(conversacion);
      const mensajes = manager.getRepository(Mensaje);
      await mensajes.save(mensajes.create({
        conversacionId: guardada.id,
        rol: 'assistant',
        contenido: '¡Hola! Soy el Asistente Virtual de la Escuela Superior de Administración Pública (ESAP). ¿En qué puedo orientarte hoy?',
      }));
      return guardada;
    });

    return this.obtenerConversacion(guardada.id, actor);
  }

  async listarConversaciones(actor: ChatbotAuthContext, todos = false, email?: string): Promise<ConversacionVisible[]> {
    this.exigirSesion(actor);
    if (todos && !actor.canReadAll) {
      throw new ForbiddenException('No tienes permiso para consultar el historial institucional.');
    }
    const query = this.conversacionRepo
      .createQueryBuilder('c')
      .where('c.is_activo = :activo', { activo: true })
      .orderBy('c.updated_at', 'DESC');

    if (!todos) {
      query.andWhere('c.propietario_usuario_id = :userId', { userId: actor.userId });
    } else if (email) {
      query.andWhere('c.usuario_email = :email', { email });
    }

    return (await query.getMany()).map((conversacion) => this.presentarConversacion(conversacion, actor));
  }

  async obtenerConversacion(id: string, actor: ChatbotAuthContext): Promise<ConversacionVisible> {
    const conversacion = await this.buscarConversacion(id, actor);
    return this.presentarConversacion(conversacion, actor);
  }

  private async buscarConversacion(id: string, actor: ChatbotAuthContext, soloPropia = false, incluirMensajes = true): Promise<Conversacion> {
    this.exigirSesion(actor);
    const conversacion = await this.conversacionRepo.findOne({
      where: {
        id,
        isActivo: true,
        ...((soloPropia || !actor.canReadAll) ? { propietarioUsuarioId: actor.userId } : {}),
      },
      relations: incluirMensajes ? ['mensajes'] : [],
      order: incluirMensajes ? {
        mensajes: {
          createdAt: 'ASC',
        },
      } : {},
    });

    if (!conversacion) {
      // No revelar si el ID existe y pertenece a otra cuenta.
      throw new NotFoundException('Conversación no encontrada.');
    }

    return conversacion;
  }

  async enviarMensaje(
    conversacionId: string,
    dto: CreateMensajeDto,
    actor: ChatbotAuthContext,
  ): Promise<{ userMessage: Mensaje; botMessage: Mensaje; referenciaTrazabilidad?: string }> {
    // El permiso de lectura institucional nunca concede escritura sobre consultas ajenas.
    const conversacion = await this.buscarConversacion(conversacionId, actor, true, false);
    await this.trace?.ensureReady();
    // La consulta externa no mantiene una transacción ni un bloqueo de PostgreSQL.
    const history = isContextFollowup(dto.contenido) ? await this.recentTopic(conversacionId) : [];
    const response = await this.generarRespuesta(dto.contenido, conversacion.contexto, history);
    return this.conversacionRepo.manager.transaction(async (manager) => {
      const conversaciones = manager.getRepository(Conversacion);
      const mensajes = manager.getRepository(Mensaje);
      // Revalidar tras la consulta externa y serializar envíos de otras pestañas.
      const vigente = await conversaciones.findOne({
        where: { id: conversacionId, propietarioUsuarioId: actor.userId, isActivo: true },
        lock: { mode: 'pessimistic_write' },
      });
      if (!vigente) throw new NotFoundException('Conversación no encontrada.');
      // now() es idéntico dentro de una transacción de PostgreSQL. Fechas explícitas
      // y crecientes conservan el orden usuario/respuesta y entre envíos concurrentes.
      const timestamp = Math.max(Date.now(), vigente.updatedAt.getTime() + 1);
      const userMessage = await mensajes.save(mensajes.create({
        conversacionId, rol: 'user', contenido: dto.contenido,
        metadatos: dto.metadatos || {}, createdAt: new Date(timestamp),
      }));
      const botMessage = await mensajes.save(mensajes.create({
        conversacionId, rol: 'assistant', contenido: response.contenido,
        createdAt: new Date(timestamp + 1),
        metadatos: { ...response.metadatos, generado_en: new Date().toISOString() },
      }));
      // No guardar una entidad con relaciones: cascade puede desvincular mensajes.
      await conversaciones.update(vigente.id, {
        updatedAt: new Date(timestamp + 1),
        ...(['Nueva conversación', 'Nueva consulta'].includes(vigente.titulo)
          ? { titulo: dto.contenido.slice(0, 50) + (dto.contenido.length > 50 ? '...' : '') } : {}),
      });
      const reference = await this.trace?.record(dto.contenido, response, 'autenticado',
        dto.consentimientoAuditoria === TRACE_CONSENT_VERSION, actor.userId, manager);
      return reference ? { userMessage, botMessage, referenciaTrazabilidad: reference } : { userMessage, botMessage };
    });
  }

  async eliminarConversacion(id: string, actor: ChatbotAuthContext): Promise<{ success: boolean }> {
    this.exigirSesion(actor);
    const result = await this.conversacionRepo.update({ id, propietarioUsuarioId: actor.userId, isActivo: true }, { isActivo: false });
    if (!result.affected) throw new NotFoundException('Conversación no encontrada.');
    return { success: true };
  }

  private exigirSesion(actor: ChatbotAuthContext): void {
    if (!actor?.userId) throw new UnauthorizedException('Sesión requerida.');
  }

  private presentarConversacion(conversacion: Conversacion, actor: ChatbotAuthContext): ConversacionVisible {
    const { propietarioUsuarioId, ...datos } = conversacion;
    return { ...datos, puedeEscribir: propietarioUsuarioId === actor.userId };
  }

  // Solo después de verificar al propietario y sin recuperar respuestas ni metadatos.
  private async recentTopic(conversacionId: string) {
    const questions = await this.mensajeRepo.find({
      select: { contenido: true }, where: { conversacionId, rol: 'user' },
      order: { createdAt: 'DESC' }, take: 10,
    });
    const topic = questions.findIndex(({ contenido }) => !isContextFollowup(contenido));
    if (topic < 0) return [];
    const followups = questions.slice(0, topic);
    const detail = followups.find(({ contenido }) => /\b(?:fase|etapa)\b/i.test(contenido))
      ?? followups.find(({ contenido }) => !requestsRephrasing(contenido));
    return safeHistory([questions[topic], ...(detail ? [detail] : [])].map(({ contenido }) => ({ pregunta: contenido, respuesta: '' })), true);
  }

  private async generarRespuesta(pregunta: string, contexto: string, history: { pregunta: string; respuesta: string }[]) {
    const policy = contentPolicy(pregunta, history);
    if (policy && !isScopeClarification(policy)) return policy;
    if (this.knowledge?.isEnabled()) return this.knowledge.answer(pregunta, 'private', history);
    pregunta = questionForReply(pregunta, history);
    const query = contextQuestion(pregunta, history);
    const searchEnabled = this.isolucion.isSearchEnabled();
    if (policy && (!searchEnabled || isContextFollowup(pregunta) || !evidenceTerms(pregunta).length)) return policy;
    const guide = !policy && platformGuidance(pregunta, query);
    if (guide) return { contenido: guide, metadatos: { motor: 'plataforma-verificada', fuentes: [] } };
    if (!searchEnabled || !searchTerms(query).length) {
      return {
        contenido: institutionalGuidance(pregunta, contexto, query),
        metadatos: { motor: 'esap-knowledge-base' },
      };
    }
    try {
      const sources = relevantSources(query, await this.isolucion.search(query), Boolean(policy));
      if (!sources.length) return policy ?? {
        contenido: menuSearchHelp(query) ?? 'No encontré documentos habilitados de Isolución que coincidan con tu consulta. Puedes indicar el nombre del procedimiento o palabras más específicas. No tengo una respuesta documental verificada para esa pregunta.',
        metadatos: { motor: 'isolucion-documentos', fuentes: [], estado_fuente: 'sin_coincidencias' },
      };
      const reader = this.reader;
      if (!reader) return briefDocumentAnswer(query, sources, pregunta);
      const checked = sources.map((source) => reader.cached(source));
      const answer = briefDocumentAnswer(query, checked, pregunta);
      const [citation] = answer.metadatos.fuentes as typeof sources;
      const citedIndex = checked.findIndex((source) => citation && source.id === citation.id
        && source.titulo === citation.titulo && source.codigo === citation.codigo
        && source.version === citation.version && source.extracto === citation.extracto);
      const cited = sources[citedIndex];
      return cited && reader.needsEnrichment(cited)
        ? briefDocumentAnswer(query, [await reader.enrich(cited, 1600)], pregunta)
        : answer;
    } catch {
      // La falta de red nunca se presenta como ausencia de documentos ni expone errores SQL.
      return policy ?? {
        contenido: 'No pude consultar la fuente documental de Isolución en este momento. No puedo verificar una respuesta con sus documentos. Intenta nuevamente más tarde.',
        metadatos: { motor: 'isolucion-documentos', fuentes: [], estado_fuente: 'no_disponible' },
      };
    }
  }

}
