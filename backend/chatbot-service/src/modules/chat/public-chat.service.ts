import { Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { institutionalGuidance } from './institutional-guidance';
import { ChatTurn, KnowledgeAnswer, KnowledgeAnswerService } from '../knowledge/knowledge-answer.service';
import { contentPolicy, contextQuestion, isScopeClarification, normalizePolicyText, questionForReply, safeHistory } from './content-policy';
import { ChatbotMessagesService, DEFAULT_FAREWELL } from './chatbot-messages.service';
import { ChatbotMetricsService } from './chatbot-metrics.service';
import { contractingManualNavigation, laborIntent, laborSuggestions, platformGuidance } from './platform-guidance';
import { ChatbotTraceService } from './chatbot-trace.service';
import { TRACE_CONSENT_VERSION } from './trace-evidence';

const farewell = /^(?:(?:muchas )?gracias[,!. ]+)?(?:adios|hasta luego|hasta pronto|hasta la proxima)$/;

type PublicAnswer = { respuesta: string; tipo?: 'despedida'; tokenValoracion?: string; referenciaTrazabilidad?: string;
  seguimiento?: boolean; reformulacion?: boolean; sugerencias?: string[] };
type GeneratedReply = KnowledgeAnswer & { tipo?: 'despedida'; metricsQuestion?: string };

@Injectable()
export class PublicChatService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource,
    private readonly messages: ChatbotMessagesService,
    @Optional() private readonly knowledge?: KnowledgeAnswerService,
    @Optional() private readonly metrics?: ChatbotMetricsService,
    @Optional() private readonly trace?: ChatbotTraceService) {}

  async configuracion(): Promise<{ activo: boolean }> {
    try {
      const [module] = await this.dataSource.query('SELECT is_active FROM auth.module WHERE code = $1 LIMIT 1', ['chatbot']);
      return { activo: module?.is_active === true };
    } catch {
      throw new ServiceUnavailableException('No fue posible comprobar la disponibilidad del asistente.');
    }
  }

  // La sesión es temporal. El registro técnico y la autorización de su texto son independientes.
  async consultar(contenido: string, historial: ChatTurn[] = [], consent?: string, actorId?: string): Promise<PublicAnswer> {
    if (!(await this.configuracion()).activo) throw new NotFoundException('El asistente no está habilitado.');
    await this.trace?.ensureReady();
    const reply = await this.respond(contenido, historial);
    const history = safeHistory(historial, !!reply.metricsQuestion);
    const question = reply.metricsQuestion ?? contextQuestion(contenido, history);
    const aspect = questionForReply(contenido, history);
    const suggestions = reply.metadatos.motor === 'plataforma-verificada' ? laborSuggestions(aspect, question) : [];
    const reference = await this.trace?.record(contenido, reply, actorId ? 'autenticado' : 'publico',
      consent === TRACE_CONSENT_VERSION, actorId);
    const token = reply.tipo ? undefined : this.metrics?.record(question, reply.metadatos,
      reply.metadatos.motor !== 'politica-institucional');
    return { respuesta: reply.contenido, ...(reply.tipo ? { tipo: reply.tipo } : {}),
      ...(question !== contenido ? { seguimiento: true } : {}),
      ...(aspect !== contenido ? { reformulacion: true } : {}),
      ...(suggestions.length ? { sugerencias: suggestions } : {}),
      ...(token ? { tokenValoracion: token } : {}), ...(reference ? { referenciaTrazabilidad: reference } : {}) };
  }

  private async respond(contenido: string, historial: ChatTurn[]): Promise<GeneratedReply> {
    const policy = contentPolicy(contenido, historial);
    if (policy && !isScopeClarification(policy)) return policy;
    if (farewell.test(normalizePolicyText(contenido).replace(/^[¡¿ ]+|[!.?, ]+$/g, ''))) {
      const published = await this.messages.obtenerPublicos();
      return { contenido: published?.mensajes.despedida || DEFAULT_FAREWELL,
        tipo: 'despedida', metadatos: { motor: 'orientacion' } };
    }
    if (this.knowledge?.isEnabled()) {
      const result = await this.knowledge.answer(contenido, 'public', historial);
      const question = contextQuestion(contenido, safeHistory(historial, true));
      return { ...result, metricsQuestion: question };
    }
    if (policy) return policy;
    const manual = contractingManualNavigation(contenido);
    if (manual) return { contenido: manual, metadatos: { motor: 'plataforma-verificada' } };
    const pregunta = contenido.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const history = safeHistory(historial);
    const aspect = questionForReply(contenido, history);
    const query = contextQuestion(contenido, history);
    if (/contrasena|clave|sesion|login/.test(pregunta)
      || (/\b(?:ingresar|acceso)\b/.test(pregunta) && !laborIntent(aspect, query))) {
      return { contenido: 'Para acceder a tus gestiones personales, utiliza Iniciar sesión. Si olvidaste tu contraseña, usa la opción de recuperación de acceso de esa pantalla. No compartas tu contraseña en el chat.', metadatos: {} };
    }
    if (/\brund\b|autogestion|vincula/.test(pregunta)) {
      return { contenido: 'La autogestión docente y los formularios de vinculación tienen sus propias instrucciones y validación de identidad. Completa el formulario correspondiente. El asistente ofrece orientación general y no consulta expedientes personales.', metadatos: {} };
    }
    const guide = platformGuidance(aspect, query);
    return guide ? { contenido: guide, metadatos: { motor: 'plataforma-verificada' } }
      : { contenido: institutionalGuidance(aspect, 'general', query), metadatos: {} };
  }
}
