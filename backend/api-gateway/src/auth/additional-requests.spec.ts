import { JwtAuthGuard } from './jwt-auth.guard';
import { AuditInterceptor } from '../audit/audit.interceptor';
import { lastValueFrom, of } from 'rxjs';

describe('Publicación de solicitudes adicionales', () => {
  const guard = new JwtAuthGuard({ getAllAndOverride: () => false } as any);
  const publicPath = (method: string, path: string) => {
    const req = { method, originalUrl: '/services/certificados/api/v1/certificates/' + path };
    return guard['matchesPublicPath'](req as any) || guard['matchesPublicByMethod'](req as any);
  };

  it.each(['public/additional-requests', 'additional-requests/abc/approve'])(
    'excluye datos privados de auditoría general en %s',
    async (endpoint) => {
      const path = '/certificados/api/v1/certificates/' + endpoint;
      const audit = { logRequest: jest.fn().mockResolvedValue(undefined) };
      const request = {
        method: 'POST',
        originalUrl: path,
        path,
        query: {},
        headers: {},
        body: { code: 'OTP_PRIVADO' },
      };
      const response = { statusCode: 201, locals: { auditResponseBody: { draft: 'TEXTO_PRIVADO' } } };
      const context = {
        switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }),
      };
      await lastValueFrom(
        new AuditInterceptor(audit as any).intercept(context as any, { handle: () => of({}) }),
      );
      expect(audit.logRequest.mock.calls[0][0]).toMatchObject({
        url: path,
        requestBody: null,
        responseBody: null,
      });
      expect(JSON.stringify(audit.logRequest.mock.calls)).not.toContain('PRIVADO');
    },
  );

  it('solo admite radicación, solicitud de código y verificación por POST público', () => {
    expect(publicPath('POST','public/additional-requests/verify')).toBe(true);
    expect(publicPath('GET','public/additional-requests/verify')).toBe(false);
    expect(publicPath('GET','additional-requests/abc/verifications')).toBe(false);
    expect(publicPath('POST', 'public/additional-requests')).toBe(true);
    expect(publicPath('POST', 'public/additional-requests/code')).toBe(true);
    expect(publicPath('GET', 'public/additional-requests')).toBe(false);
    expect(publicPath('GET', 'additional-requests')).toBe(false);
    expect(publicPath('POST', 'additional-requests/abc/approve')).toBe(false);
    expect(publicPath('GET', 'additional-requests/abc/pdf')).toBe(false);
  });
});
