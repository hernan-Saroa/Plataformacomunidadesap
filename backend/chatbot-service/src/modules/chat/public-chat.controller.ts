import { Body, Controller, Get, Header, HttpCode, Optional, Post, ServiceUnavailableException, UseGuards } from '@nestjs/common';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { PublicChatService } from './public-chat.service';
import { ChatbotMessagesService } from './chatbot-messages.service';
import { ChatbotMetricsService } from './chatbot-metrics.service';
import { ChatbotEnabledGuard } from '../../auth/chatbot-enabled.guard';
import { TRACE_CONSENT_VERSION } from './trace-evidence';

export class ChatTurnDto {
  @IsString()
  @MaxLength(500)
  pregunta!: string;

  @IsString()
  @MaxLength(1500)
  respuesta!: string;
}

export class ConsultaPublicaDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  contenido!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => ChatTurnDto)
  historial?: ChatTurnDto[];

  @IsOptional()
  @IsIn([TRACE_CONSENT_VERSION])
  consentimientoAuditoria?: string;
}

class ValoracionDto {
  @IsString()
  @MaxLength(600)
  token!: string;

  @IsBoolean()
  correcta!: boolean;
}

// Este controlador no expone conversaciones ni datos de usuarios.
@Controller(['public', 'api/v1/public'])
export class PublicChatController {
  constructor(private readonly service: PublicChatService, private readonly messages: ChatbotMessagesService,
    @Optional() private readonly metrics?: ChatbotMetricsService) {}

  @Get('config')
  @Header('Cache-Control', 'no-store')
  async configuracion() {
    const config = await this.service.configuracion();
    if (!config.activo) return config;
    const published = await this.messages.obtenerPublicos();
    return published && (published.version > 0 || Object.keys(published.mensajes).length > 0)
      ? { ...config, versionMensajes: published.version, mensajes: published.mensajes }
      : config;
  }

  @Post('consultas')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  consultar(@Body() dto: ConsultaPublicaDto) {
    return this.service.consultar(dto.contenido, dto.historial, dto.consentimientoAuditoria);
  }

  @Post('valoraciones')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @UseGuards(ChatbotEnabledGuard)
  valorar(@Body() dto: ValoracionDto) {
    if (!this.metrics) throw new ServiceUnavailableException('La valoración no está disponible.');
    return this.metrics.vote(dto.token, dto.correcta);
  }
}
