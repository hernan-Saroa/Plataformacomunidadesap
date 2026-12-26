import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Header,
  Headers,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../../auth/public.decorator';
import { LaborCertificatePermissionsService } from '../../auth/labor-certificate-permissions.service';
import { MANAGE_ADDITIONAL } from './additional-document';
import { AdditionalRequestsService } from './additional-requests.service';

@Injectable()
export class AdditionalPermissionGuard implements CanActivate {
  constructor(private readonly permissions: LaborCertificatePermissionsService) {}

  async canActivate(ctx: ExecutionContext) {
    await this.permissions.assertRequestPermission(
      ctx.switchToHttp().getRequest(),
      MANAGE_ADDITIONAL,
      'No tienes permiso para gestionar certificados adicionales.',
    );
    return true;
  }
}

@Controller('certificates/public/additional-requests')
export class PublicAdditionalController {
  constructor(private readonly service: AdditionalRequestsService) {}

  private fromLocalGateway(req: Request) {
    return (
      req.headers['x-esap-local-certificates'] === '1' &&
      ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '')
    );
  }

  @Public()
  @Post('verify')
  @Header('Cache-Control', 'private, no-store')
  verify(@Body('token') token: unknown) {
    return this.service.verify(token);
  }

  @Public()
  @Post('code')
  code(@Body() body: Parameters<AdditionalRequestsService['issueCode']>[0], @Req() req: Request) {
    return this.service.issueCode(body, this.fromLocalGateway(req));
  }

  @Public()
  @Post()
  submit(@Body() body: Parameters<AdditionalRequestsService['submit']>[0], @Req() req: Request) {
    return this.service.submit(body, this.fromLocalGateway(req));
  }
}

type SignedRequest = { user: { userId: string; username: string; email: string } };
type Action = Parameters<AdditionalRequestsService['save']>[1];
const actor = ({ user }: SignedRequest) => ({
  id: user.userId,
  name: user.username || user.email || user.userId,
});

@Controller('certificates/additional-requests')
@UseGuards(AdditionalPermissionGuard)
export class AdditionalRequestsController {
  constructor(private readonly service: AdditionalRequestsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('order') order?: string,
  ) {
    return this.service.list(status, search, Number(page ?? 1), { from, to, order });
  }

  @Get('open-counts')
  @Header('Cache-Control', 'private, no-store')
  openCounts() {
    return this.service.openCounts();
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }

  @Get(':id/verifications')
  @Header('Cache-Control', 'private, no-store')
  verificationLog(@Param('id', ParseUUIDPipe) id: string, @Query('page') page?: string) {
    return this.service.verificationLog(id, Number(page ?? 1));
  }

  @Get(':id/pdf')
  @Header('Cache-Control', 'private, no-store')
  async download(@Param('id', ParseUUIDPipe) id: string) {
    const file = await this.service.download(id);
    return new StreamableFile(file.pdf, {
      type: 'application/pdf',
      disposition: `attachment; filename="${file.request_number}.pdf"`,
    });
  }

  @Post(':id/preview')
  preview(@Param('id', ParseUUIDPipe) id: string, @Body() body: Action) {
    return this.service.preview(id, body);
  }

  @Post(':id/draft')
  save(@Param('id', ParseUUIDPipe) id: string, @Body() body: Action, @Req() req: SignedRequest) {
    return this.service.save(id, body, actor(req));
  }

  @Post(':id/approve')
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Action,
    @Req() req: SignedRequest,
    @Headers('origin') origin?: string,
  ) {
    return this.service.decide(id, body, actor(req), true, origin);
  }

  @Post(':id/reject')
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() body: Action, @Req() req: SignedRequest) {
    return this.service.decide(id, body, actor(req), false);
  }

  @Post(':id/resend')
  resend(
    @Param('id', ParseUUIDPipe) id: string,
    @Body('version') version: number,
    @Req() req: SignedRequest,
  ) {
    return this.service.resend(id, version, actor(req));
  }
}
