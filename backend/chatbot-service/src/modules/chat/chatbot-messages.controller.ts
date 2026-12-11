import { Body, Controller, Get, Header, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsInt, IsObject, Max, Min } from 'class-validator';
import { ChatbotAuthGuard, ChatbotEditMessagesGuard } from '../../auth/chatbot-auth.guard';
import type { ChatbotRequest } from '../../auth/chatbot-auth.guard';
import { ChatbotEnabledGuard } from '../../auth/chatbot-enabled.guard';
import { ChatbotMessagesService } from './chatbot-messages.service';

class GuardarMensajesDto {
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  version!: number;

  @IsObject()
  mensajes!: Record<string, unknown>;
}

@ApiTags('ChatBot')
@ApiBearerAuth()
@UseGuards(ChatbotAuthGuard, ChatbotEditMessagesGuard, ChatbotEnabledGuard)
@Controller(['chat/mensajes-config', 'api/v1/chat/mensajes-config'])
export class ChatbotMessagesController {
  constructor(private readonly service: ChatbotMessagesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  obtener() {
    return this.service.obtener();
  }

  @Put()
  @Header('Cache-Control', 'private, no-store')
  guardar(@Req() req: ChatbotRequest, @Body() dto: GuardarMensajesDto) {
    return this.service.guardar(dto.version, dto.mensajes, req.chatbotAuth.userId);
  }
}
