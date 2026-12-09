import { BadRequestException, Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { ChatbotAuthGuard, ChatbotMetricsGuard } from '../../auth/chatbot-auth.guard';
import { ChatbotEnabledGuard } from '../../auth/chatbot-enabled.guard';
import { ChatbotMetricsService, metricsChannels, metricsPeriods } from './chatbot-metrics.service';

@UseGuards(ChatbotAuthGuard, ChatbotMetricsGuard, ChatbotEnabledGuard)
@Controller(['chat/metricas', 'api/v1/chat/metricas'])
export class ChatbotMetricsController {
  constructor(private readonly metrics: ChatbotMetricsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  report(@Query('dias') days: unknown = '30', @Query('canal') channel: unknown = 'todos') {
    const period = metricsPeriods.find(value => String(value) === days);
    const selectedChannel = metricsChannels.find(value => value === channel);
    if (!period || !selectedChannel) throw new BadRequestException('Selecciona un período y un canal válidos.');
    return this.metrics.getReport(period, selectedChannel);
  }
}
