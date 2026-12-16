import { BadRequestException, ConflictException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { unsafeAssistantText } from './content-policy';

export const DEFAULT_FAREWELL = 'Gracias por consultar el asistente virtual de la ESAP. ¡Hasta pronto!';

const limits = new Map<string, number>([
  ['saludo', 120], ['guiaInicio', 300], ['tituloMenu', 80], ['guiaPreguntas', 300],
  ['placeholderConsulta', 100], ['despedida', 300],
  ...['adquisicion', 'bienestar', 'comunicacion', 'direccionamiento', 'efectividad', 'evaluacion',
    'formacion', 'administrativa', 'talento', 'financiera', 'global', 'legal', 'investigacion',
    'proyeccion', 'recursos', 'ciudadania', 'digital'].map((id): [string, number] => [`proceso.${id}`, 80]),
]);
const multiline = new Set(['saludo', 'guiaInicio', 'guiaPreguntas', 'despedida']);

type MessageSettings = { version: number; mensajes: Record<string, string> };

@Injectable()
export class ChatbotMessagesService {
  private readonly logger = new Logger(ChatbotMessagesService.name);

  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async obtener(): Promise<MessageSettings> {
    const [settings]: MessageSettings[] = await this.dataSource.query(
      'SELECT version, mensajes FROM chatbot.message_settings WHERE singleton = true',
    );
    if (!settings) throw new ServiceUnavailableException('La configuración de mensajes no está disponible.');
    return settings;
  }

  async obtenerPublicos(): Promise<MessageSettings | undefined> {
    try {
      const { version, mensajes } = await this.obtener();
      const safe = Object.entries(mensajes).filter(([, text]) => typeof text === 'string' && !unsafeAssistantText(text));
      return { version, mensajes: Object.fromEntries(safe) };
    } catch (error) {
      if (error?.code !== '42P01') this.logger.warn('No se pudo cargar la configuración de mensajes del chatbot.');
      return undefined;
    }
  }

  async guardar(version: number, mensajes: Record<string, unknown>, usuarioId: string): Promise<MessageSettings> {
    const textos: Record<string, string> = {};
    for (const [key, value] of Object.entries(mensajes)) {
      const limit = limits.get(key);
      if (!limit) throw new BadRequestException('La configuración contiene un campo de mensaje desconocido.');
      const allowLineBreaks = multiline.has(key);
      const text = typeof value === 'string' ? value.replace(/\r\n?/g, '\n') : '';
      const visibleText = text.trim();
      const controls = allowLineBreaks ? text.replace(/\n/g, '') : text;
      if (!/[^\s\p{Cf}]/u.test(visibleText) || visibleText.length > limit || /[\p{Cc}\p{Cs}]/u.test(controls)) {
        throw new BadRequestException(`El campo ${key} debe tener entre 1 y ${limit} caracteres válidos.`);
      }
      if (unsafeAssistantText(visibleText)) {
        throw new BadRequestException(`Revisa el campo ${key}. El texto no cumple las reglas de contenido del asistente.`);
      }
      textos[key] = visibleText;
    }

    const [updated]: MessageSettings[] = await this.dataSource.query(
      `WITH published AS (
         UPDATE chatbot.message_settings
            SET mensajes = $2::jsonb, version = version + 1, updated_by = $3, updated_at = NOW()
          WHERE singleton = true AND version = $1
          RETURNING version, mensajes
       ) SELECT version, mensajes FROM published`,
      [version, JSON.stringify(textos), usuarioId],
    );
    if (!updated) throw new ConflictException('Los mensajes cambiaron desde que abriste el editor.');
    return updated;
  }
}
