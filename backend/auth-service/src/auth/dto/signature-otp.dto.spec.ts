import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RequestSignatureOtpDto } from './request-signature-otp.dto';
import { VerifySignatureOtpDto } from './verify-signature-otp.dto';

const documento = `13110000-0000-4000-8000-000000009001:${'a'.repeat(64)}`;

describe('EFDS-1638 :: contexto del código de firma', () => {
  const errores = async (context: string) => [
    ...(await validate(plainToInstance(RequestSignatureOtpDto, { context }))),
    ...(await validate(plainToInstance(VerifySignatureOtpDto, { context, code: '123456' }))),
  ].filter((e) => e.property === 'context').length;

  it.each(['paz-y-salvo', 'plan-mejoramiento'])('acepta %s', async (tipo) => {
    expect(await errores(`${tipo}:${documento}`)).toBe(0);
  });

  it.each([`otro:${documento}`, 'plan-mejoramiento:1:abc', `x-plan-mejoramiento:${documento}`])(
    'rechaza %s',
    async (context) => {
      expect(await errores(context)).toBe(2);
    },
  );
});
