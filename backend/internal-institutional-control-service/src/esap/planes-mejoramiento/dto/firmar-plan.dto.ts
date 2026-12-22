import { IsString, Matches } from 'class-validator';

export class FirmarPlanDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'El código debe tener 6 dígitos' })
  codigo: string;
}
