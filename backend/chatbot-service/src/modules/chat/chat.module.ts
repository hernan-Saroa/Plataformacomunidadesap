import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Conversacion } from './entities/conversacion.entity';
import { Mensaje } from './entities/mensaje.entity';
import { ChatService } from './chat.service';
import { ChatController } from './chat.controller';
import { JwtModule } from '@nestjs/jwt';
import { ChatbotAuthGuard, ChatbotEditMessagesGuard, ChatbotMetricsGuard } from '../../auth/chatbot-auth.guard';
import { PublicChatController } from './public-chat.controller';
import { PublicChatService } from './public-chat.service';
import { IsolucionModule } from '../isolucion/isolucion.module';
import { ChatbotEnabledGuard } from '../../auth/chatbot-enabled.guard';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { ChatbotMessagesController } from './chatbot-messages.controller';
import { ChatbotMessagesService } from './chatbot-messages.service';
import { ChatbotMetricsController } from './chatbot-metrics.controller';
import { ChatbotMetricsService } from './chatbot-metrics.service';
import { ChatbotTraceController, ChatbotTraceGuard } from './chatbot-trace.controller';
import { ChatbotTraceService } from './chatbot-trace.service';

@Module({
  imports: [TypeOrmModule.forFeature([Conversacion, Mensaje]), JwtModule.register({}), IsolucionModule, KnowledgeModule],
  controllers: [ChatController, PublicChatController, ChatbotMessagesController, ChatbotMetricsController, ChatbotTraceController],
  providers: [ChatService, ChatbotAuthGuard, ChatbotEditMessagesGuard, ChatbotMetricsGuard, ChatbotEnabledGuard,
    PublicChatService, ChatbotMessagesService, ChatbotMetricsService, ChatbotTraceGuard, ChatbotTraceService],
  exports: [ChatService],
})
export class ChatModule {}
