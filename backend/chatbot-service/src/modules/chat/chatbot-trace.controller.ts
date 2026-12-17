import { Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Header, Injectable, Param, ParseUUIDPipe, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ChatbotAuthGuard } from '../../auth/chatbot-auth.guard';
import type { ChatbotRequest } from '../../auth/chatbot-auth.guard';
import { ChatbotEnabledGuard } from '../../auth/chatbot-enabled.guard';
import { ChatbotTraceService } from './chatbot-trace.service';
import { reviewStates, type ReviewState } from './trace-evidence';

class TracePageDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  pagina = 1;
}

class TraceListDto extends TracePageDto {
  @IsOptional()
  @IsIn(['publico', 'autenticado'])
  canal?: 'publico' | 'autenticado';

  @IsOptional()
  @IsIn(reviewStates)
  revision?: ReviewState;

  @IsOptional()
  @IsIn(['true', 'false'])
  alerta?: 'true' | 'false';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  documento?: string;
}

class TraceAccessDto extends TracePageDto {
  @IsOptional()
  @Matches(/^\d{1,19}$/)
  corte?: string;
}

class TraceReviewDto {
  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;

  @IsIn(reviewStates)
  decision!: ReviewState;
}

@Injectable()
export class ChatbotTraceGuard implements CanActivate {
  constructor(private readonly trace: ChatbotTraceService) {}

  async canActivate(context: ExecutionContext) {
    const actor = context.switchToHttp().getRequest<ChatbotRequest>().chatbotAuth;
    if (actor?.canAuditTrace) return true;
    if (actor?.userId) await this.trace.denied(actor.userId);
    throw new ForbiddenException('No tienes permiso para auditar la trazabilidad del chatbot.');
  }
}

@UseGuards(ChatbotAuthGuard, ChatbotTraceGuard, ChatbotEnabledGuard)
@Controller(['chat/trazabilidad', 'api/v1/chat/trazabilidad'])
export class ChatbotTraceController {
  constructor(private readonly trace: ChatbotTraceService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@Req() req: ChatbotRequest, @Query() options: TraceListDto) {
    return this.trace.list(req.chatbotAuth.userId, { ...options, alerta: options.alerta === 'true', documento: options.documento?.trim() });
  }

  @Get('accesos')
  @Header('Cache-Control', 'private, no-store')
  access(@Req() req: ChatbotRequest, @Query() options: TraceAccessDto) {
    return this.trace.access(req.chatbotAuth.userId, options.pagina, options.corte);
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  get(@Req() req: ChatbotRequest, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.trace.get(req.chatbotAuth.userId, id);
  }

  @Put(':id/revision')
  @Header('Cache-Control', 'private, no-store')
  review(@Req() req: ChatbotRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() dto: TraceReviewDto) {
    return this.trace.review(req.chatbotAuth.userId, id, dto.version, dto.decision);
  }
}
