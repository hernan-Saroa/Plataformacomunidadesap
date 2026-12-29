import { of } from 'rxjs';
import type { Request, Response } from 'express';
import { GatewayService } from './gateway.service';

describe('GatewayService', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['development', '::1', undefined, '1'],
    ['development', '127.0.0.1', '192.0.2.10', undefined],
    ['development', '192.0.2.10', '127.0.0.1', undefined],
    ['production', '127.0.0.1', undefined, undefined],
  ] as const)('no confía en la marca local del cliente (%s, %s, %s)', async (env, peer, forwarded, expected) => {
    jest.replaceProperty(process, 'env', { ...process.env, NODE_ENV: env });
    const request = jest.fn().mockReturnValue(of({ status: 201, headers: {}, data: Buffer.from('{}') }));
    const service = new GatewayService({ request } as any);
    const req = {
      originalUrl: '/certificados/api/v1/certificates/public/additional-requests/code',
      method: 'POST',
      headers: { 'x-esap-local-certificates': '1', 'x-forwarded-for': forwarded },
      socket: { remoteAddress: peer },
    } as unknown as Request;
    const res = { locals: {}, status: jest.fn().mockReturnThis(), send: jest.fn(), json: jest.fn() };
    await service.forwardRequest('certificados', '1', req, res as unknown as Response);
    expect(request.mock.calls[0][0].headers['x-esap-local-certificates']).toBe(expected);
  });

  it('lets Axios recalculate the length of parsed JSON bodies', async () => {
    const request = jest.fn().mockReturnValue(of({
      status: 200,
      headers: { 'content-type': 'application/json' },
      data: Buffer.from(JSON.stringify({ ok: true })),
    }));
    const service = new GatewayService({ request } as any);
    const req = {
      originalUrl: '/certificados/api/v1/certificates/correction-requests/example/preview',
      method: 'POST',
      protocol: 'http',
      headers: {
        'content-type': 'application/json',
        'content-length': '999',
        'transfer-encoding': 'chunked',
      },
      body: { full_name: 'Persona de prueba' },
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Request;
    const res = {
      locals: {},
      setHeader: jest.fn(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    } as unknown as Response;

    await service.forwardRequest('certificados', '1', req, res);

    const axiosOptions = request.mock.calls[0][0];
    expect(axiosOptions.headers['content-length']).toBeUndefined();
    expect(axiosOptions.headers['transfer-encoding']).toBeUndefined();
    expect(axiosOptions.data).toEqual(req.body);
  });
});
