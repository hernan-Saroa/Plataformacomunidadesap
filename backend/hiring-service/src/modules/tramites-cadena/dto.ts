import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

/** Quién ocupa un puesto del trámite. */
export class PuestoAsignadoDto {
  @ApiProperty({ description: 'Id del puesto (Configuración › Puestos)' })
  @IsUUID('all', { message: 'El puesto no es válido' })
  puestoId: string;

  @ApiProperty({ description: 'Cuenta (id_user) de quien lo ocupa' })
  @IsString()
  @IsNotEmpty({ message: 'Elige quién ocupa cada puesto' })
  usuarioId: string;
}

/** Asignar el trámite: quién ocupa cada puesto que pide su configuración (157). */
export class AsignarPuestosDto {
  @ApiProperty({ type: [PuestoAsignadoDto] })
  @IsArray()
  @ArrayMinSize(1, { message: 'Elige quién ocupa cada puesto' })
  @ValidateNested({ each: true })
  @Type(() => PuestoAsignadoDto)
  asignaciones: PuestoAsignadoDto[];
}

/** Cambiar a quien ocupa un puesto del trámite (BUG-017 de QA, lote 7). */
export class ReasignarPuestoDto {
  @ApiProperty({ description: 'Id del puesto que cambia de ocupante' })
  @IsUUID('all', { message: 'El puesto no es válido' })
  puestoId: string;

  @ApiProperty({ description: 'Cuenta (id_user) de quien pasa a ocuparlo' })
  @IsString()
  @IsNotEmpty({ message: 'Elige a quién pasa el puesto' })
  usuarioId: string;

  @ApiProperty({ example: 'Vacaciones del abogado asignado' })
  @IsString()
  @IsNotEmpty({ message: 'Escribe el motivo de la reasignación' })
  @MaxLength(1000)
  motivo: string;
}

/** Lo que decide el escalón que espera (157). */
export class DecidirEnTramiteDto {
  @ApiProperty({ enum: ['APROBAR', 'DEVOLVER', 'NEGAR'] })
  @IsIn(['APROBAR', 'DEVOLVER', 'NEGAR'], { message: 'La decisión es aprobar, devolver o negar' })
  accion: 'APROBAR' | 'DEVOLVER' | 'NEGAR';

  @ApiPropertyOptional({ description: 'Obligatorias al devolver o negar.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  observaciones?: string;

  @ApiPropertyOptional({
    description: 'Al devolver: el escalón anterior al que se devuelve. Sin él, a quien envió (el área o quien elaboró).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  devolverA?: number;
}

/** Una corrección del escalón que revisa: el documento nuevo va como archivo (157). */
export class CorregirEnRevisionDto {
  @ApiProperty({ description: 'Qué se corrigió y por qué; se le cuenta al área.' })
  @IsString()
  @IsNotEmpty({ message: 'Di qué corregiste' })
  @MaxLength(4000)
  nota: string;

  @ApiPropertyOptional({ description: 'El documento requerido que se reemplaza. Sin él, la minuta o el acta.' })
  @IsOptional()
  @IsUUID('all')
  requisitoId?: string;
}

export class GuardarConfiguracionTramiteDto {
  @ApiPropertyOptional({ description: 'Plantilla de la revisión; vacío = sin revisión.' })
  @IsOptional()
  @IsUUID('all')
  cadenaRevisionId?: string | null;

  @ApiPropertyOptional({ description: 'Plantilla del visto bueno; vacío = sin visto bueno.' })
  @IsOptional()
  @IsUUID('all')
  cadenaVistoBuenoId?: string | null;

  @ApiProperty({ description: 'Puesto que elabora la minuta o el acta y carga en SECOP; en el cierre, quien lo revisa y cierra.' })
  @IsUUID('all', { message: 'Elige el puesto' })
  puestoElaboraId: string;
}
