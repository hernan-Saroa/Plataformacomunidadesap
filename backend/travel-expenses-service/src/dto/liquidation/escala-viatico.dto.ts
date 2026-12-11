import {
  IsString,
  IsNumber,
  IsOptional,
  IsDateString,
  ValidateIf,
  Min,
  Max,
  Length,
} from 'class-validator';
import { Transform } from 'class-transformer';

const normalizeOptionalDate = ({ value }: { value: any }) => {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return String(value).trim().slice(0, 10);
};

export class CreateEscalaViaticoDto {
  @IsString()
  @Length(1, 50)
  decretoVigente: string;

  @IsNumber()
  @Min(2000)
  @Max(2100)
  anoVigencia: number;

  @IsOptional()
  @Transform(normalizeOptionalDate)
  @ValidateIf((o) => o.vigenciaDesde !== null && o.vigenciaDesde !== undefined)
  @IsDateString()
  vigenciaDesde?: string | null;

  @IsOptional()
  @Transform(normalizeOptionalDate)
  @ValidateIf((o) => o.vigenciaHasta !== null && o.vigenciaHasta !== undefined)
  @IsDateString()
  vigenciaHasta?: string | null;

  @IsNumber()
  @Min(0)
  rangoMinimo: number;

  @IsNumber()
  @Min(0)
  rangoMaximo: number;

  @IsNumber()
  @Min(0)
  tarifaDiaria: number;
}

export class UpdateEscalaViaticoDto {
  @IsOptional()
  @IsString()
  @Length(1, 50)
  decretoVigente?: string;

  @IsOptional()
  @IsNumber()
  @Min(2000)
  @Max(2100)
  anoVigencia?: number;

  @IsOptional()
  @Transform(normalizeOptionalDate)
  @ValidateIf((o) => o.vigenciaDesde !== null && o.vigenciaDesde !== undefined)
  @IsDateString()
  vigenciaDesde?: string | null;

  @IsOptional()
  @Transform(normalizeOptionalDate)
  @ValidateIf((o) => o.vigenciaHasta !== null && o.vigenciaHasta !== undefined)
  @IsDateString()
  vigenciaHasta?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  rangoMinimo?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  rangoMaximo?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  tarifaDiaria?: number;
}
