import { Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { institutionalGuidance } from './institutional-guidance';
import { ChatTurn, KnowledgeAnswerService } from '../knowledge/knowledge-answer.service';
import { contentPolicy, contextQuestion, isScopeClarification, normalizePolicyText, safeHistory } from './content-policy';
import { ChatbotMessagesService, DEFAULT_FAREWELL } from './chatbot-messages.service';
import { ChatbotMetricsService } from './chatbot-metrics.service';
import { contractingManualNavigation, platformGuidance } from './platform-guidance';

const farewell = /^(?:(?:muchas )?gracias[,!. ]+)?(?:adios|hasta luego|hasta pronto|hasta la proxima)$/;

type PublicAnswer = { respuesta: string; tipo?: 'despedida'; tokenValoracion?: string };

@Injectable()
export class PublicChatService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource,
    private readonly messages: ChatbotMessagesService,
    @Optional() private readonly knowledge?: KnowledgeAnswerService,
    @Optional() private readonly metrics?: ChatbotMetricsService) {}

  async configuracion(): Promise<{ activo: boolean }> {
    try {
      const [module] = await this.dataSource.query('SELECT is_active FROM auth.module WHERE code = $1 LIMIT 1', ['chatbot']);
      return { activo: module?.is_active === true };
    } catch {
      throw new ServiceUnavailableException('No fue posible comprobar la disponibilidad del asistente.');
    }
  }

  // La conversación sigue en memoria. Solo se captura un conteo por tema y resultado.
  async consultar(contenido: string, historial: ChatTurn[] = []): Promise<PublicAnswer> {
    if (!(await this.configuracion()).activo) throw new NotFoundException('El asistente no está habilitado.');
    const policy = contentPolicy(contenido, historial);
    if (policy && !isScopeClarification(policy)) return this.present(contenido, policy.contenido, policy.metadatos, false);
    if (farewell.test(normalizePolicyText(contenido).replace(/^[¡¿ ]+|[!.?, ]+$/g, ''))) {
      const published = await this.messages.obtenerPublicos();
      return { respuesta: published?.mensajes.despedida ?? DEFAULT_FAREWELL, tipo: 'despedida' };
    }
    if (this.knowledge?.isEnabled()) {
      const result = await this.knowledge.answer(contenido, 'public', historial);
      const question = contextQuestion(contenido, safeHistory(historial, true));
      return this.present(question, result.contenido, result.metadatos, result.metadatos.motor !== 'politica-institucional');
    }
    if (policy) return this.present(contenido, policy.contenido, policy.metadatos, false);
    const manual = contractingManualNavigation(contenido);
    if (manual) return this.present(contenido, manual, { motor: 'plataforma-verificada' });
    const pregunta = contenido.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/contrasena|clave|sesion|ingresar|acceso|login/.test(pregunta)) {
      return this.present(contenido, 'Para acceder a tus gestiones personales, utiliza Iniciar sesión. Si olvidaste tu contraseña, usa la opción de recuperación de acceso de esa pantalla. No compartas tu contraseña en el chat.');
    }
    if (/\brund\b|autogestion|vincula/.test(pregunta)) {
      return this.present(contenido, 'La autogestión docente y los formularios de vinculación tienen sus propias instrucciones y validación de identidad. Completa el formulario correspondiente. El asistente ofrece orientación general y no consulta expedientes personales.');
    }
    const guide = platformGuidance(contenido);
    return guide ? this.present(contenido, guide, { motor: 'plataforma-verificada' })
      : this.present(contenido, institutionalGuidance(contenido, 'general'));
  }

  private present(question: string, respuesta: string, metadata: Record<string, unknown> = {}, canVote = true): PublicAnswer {
    const tokenValoracion = this.metrics?.record(question, metadata, canVote);
    return tokenValoracion ? { respuesta, tokenValoracion } : { respuesta };
  }
}
