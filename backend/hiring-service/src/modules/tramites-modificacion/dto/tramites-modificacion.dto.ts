import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { EFECTOS } from '../reglas';

// ------------------------------------------------------------- radicar --

export class CdpDeLaAdicionDto {
  @ApiProperty({ example: '12326' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  numero: string;

  @ApiProperty({ example: 15000000 })
  @IsNumber()
  @Min(1)
  valor: number;

  @ApiProperty({ example: '2026-11-20' })
  @IsDateString()
  fechaExpedicion: string;

  @ApiProperty({ example: 'A-03-03-01-001' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  rubro: string;
}

export class CesionarioDto {
  @ApiProperty({ example: '900123456' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  documento: string;

  @ApiProperty({ example: 'Consultores Asociados S.A.S.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  nombre: string;

  @ApiProperty({ enum: ['NATURAL', 'JURIDICA'] })
  @IsIn(['NATURAL', 'JURIDICA'])
  tipo: 'NATURAL' | 'JURIDICA';
}

/**
 * Un cambio de la modificación: el tipo del catálogo y sus datos.
 *
 * Qué datos pide depende del efecto del tipo, y lo comprueba el servicio: aquí
 * solo se valida la forma de cada campo.
 */
export class CambioDto {
  @ApiProperty({ example: 'ADICION', description: 'Código del tipo de modificación.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  tipo: string;

  @ApiPropertyOptional({ example: 15000000 })
  @IsOptional()
  @IsNumber()
  @Min(1)
  valorAdicionado?: number;

  @ApiPropertyOptional({ type: CdpDeLaAdicionDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CdpDeLaAdicionDto)
  cdp?: CdpDeLaAdicionDto;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsInt()
  @Min(1)
  diasProrroga?: number;

  @ApiPropertyOptional({ type: CesionarioDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => CesionarioDto)
  cesionario?: CesionarioDto;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  suspensionDesde?: string;

  @ApiPropertyOptional({ example: '2027-01-15' })
  @IsOptional()
  @IsDateString()
  suspensionHasta?: string;

  @ApiPropertyOptional({ example: '2027-01-10' })
  @IsOptional()
  @IsDateString()
  reanudadaEl?: string;

  @ApiPropertyOptional({ enum: ['MUTUO_ACUERDO', 'UNILATERAL'] })
  @IsOptional()
  @IsIn(['MUTUO_ACUERDO', 'UNILATERAL'])
  terminacionCausal?: 'MUTUO_ACUERDO' | 'UNILATERAL';

  @ApiPropertyOptional({ example: '2026-12-15' })
  @IsOptional()
  @IsDateString()
  terminacionEl?: string;

  @ApiPropertyOptional({ example: 'Modificar el anexo técnico de entregables' })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  descripcion?: string;
}

/**
 * Lo que se radica. Llega como JSON en el campo `datos` del formulario, junto
 * a un archivo por documento requerido, cuyo nombre de campo es el id del
 * requisito.
 */
export class RadicarModificacionDto {
  @ApiProperty({ example: 'CD-2026-0123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  contratoNumero: string;

  @ApiPropertyOptional({
    description:
      'El contrato de la plataforma con ese número. Con él la modificación lleva el flujo completo; sin él es una notificación. Solo se vincula al radicar.',
  })
  @IsOptional()
  @IsUUID()
  contratoId?: string;

  @ApiProperty({ type: [CambioDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CambioDto)
  cambios: CambioDto[];

  @ApiProperty({ example: 'Se requiere ampliar el alcance de los entregables por...' })
  @IsString()
  @IsNotEmpty()
  justificacion: string;

  @ApiPropertyOptional({
    description:
      'Contrato anterior a la plataforma (156): se radica como notificación. Sin el campo, lo decide que venga o no `contratoId`.',
  })
  @IsOptional()
  @IsBoolean()
  contratoPasado?: boolean;

  @ApiPropertyOptional({
    example: { contratista: 'Ana Pérez', valor: 12000000 },
    description: 'Solo en un contrato pasado: los datos de Configuración › Contratos pasados, por código.',
  })
  @IsOptional()
  @IsObject()
  datosContrato?: Record<string, unknown>;

  @ApiPropertyOptional({
    example: 'Concepto financiero de la adición',
    description: 'Qué son los documentos adicionales (BUG-018): su nombre en el trámite. Sin ella, el nombre del archivo.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  descripcionAdicionales?: string;
}

// ------------------------------------------------------------ el flujo --

export class RecibirNotificacionDto {
  @ApiPropertyOptional({ example: 'Se asignó a la abogada para tramitar por fuera.' })
  @IsOptional()
  @IsString()
  nota?: string;
}

export class ReenviarModificacionDto {
  @ApiPropertyOptional({ example: 'Se adjunta el concepto del supervisor corregido.' })
  @IsOptional()
  @IsString()
  observaciones?: string;
}

/**
 * La minuta firmada (MEJ-024 de QA, lote 9): el número y la fecha de
 * suscripción ya no se piden aquí, los registra el estructurador al cargar la
 * publicación. Siguen aceptándose por si un cliente viejo los manda.
 */
export class PerfeccionarModificacionDto {
  @ApiPropertyOptional({ example: 'Modificación No. 1' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  numero?: string;

  @ApiPropertyOptional({ example: '2026-11-25' })
  @IsOptional()
  @IsDateString()
  fechaSuscripcion?: string;

  @ApiPropertyOptional({ description: 'Solo si hay adición: el RP del valor adicionado.' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  rpNumero?: string;

  @ApiPropertyOptional({ example: '2026-11-25' })
  @IsOptional()
  @IsDateString()
  rpFechaExpedicion?: string;
}

/**
 * El paso final del estructurador (MEJ-024 de QA, lote 9): el número de la
 * modificación y la fecha de suscripción, con la evidencia. La fecha de
 * publicación es la del día en que se carga, si no se manda; el enlace en
 * SECOP ya no se pide.
 */
export class PublicarModificacionTramiteDto {
  @ApiProperty({ example: 'Modificación No. 1' })
  @IsString()
  @IsNotEmpty({ message: 'Escribe el número de la modificación' })
  @MaxLength(80)
  numero: string;

  @ApiProperty({ example: '2026-11-25' })
  @IsDateString()
  fechaSuscripcion: string;

  @ApiPropertyOptional({ example: '2026-11-26' })
  @IsOptional()
  @IsDateString()
  fechaPublicacion?: string;

  @ApiPropertyOptional({ example: 'CO1.PCCNTR.1234567' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  secopNumero?: string;

  @ApiPropertyOptional({ example: 'https://community.secop.gov.co/...' })
  @IsOptional()
  @IsString()
  secopUrl?: string;
}

export class CerrarModificacionDto {
  @ApiProperty({ example: 'El área ya no requiere la prórroga.' })
  @IsString()
  @IsNotEmpty()
  motivo: string;
}

// ------------------------------------------------------- configuración --

export class GuardarTipoModificacionDto {
  @ApiProperty({ example: 'REDUCCION', description: 'Se normaliza a mayúsculas sin tildes.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  codigo: string;

  @ApiProperty({ example: 'Reducción de valor' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nombre: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  descripcion?: string;

  @ApiProperty({ enum: EFECTOS })
  @IsIn(EFECTOS)
  efecto: (typeof EFECTOS)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  vaSola?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  activo?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  orden?: number;
}

export class GuardarCampoContratoPasadoDto {
  @ApiPropertyOptional({ example: 'numero_poliza', description: 'Solo al ajustar uno que ya existe; uno nuevo lo toma de la etiqueta.' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  codigo?: string;

  @ApiProperty({ example: 'Número de la póliza' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  etiqueta: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  ayuda?: string;

  @ApiProperty({ enum: ['TEXTO', 'PARRAFO', 'NUMERO', 'MONEDA', 'FECHA', 'ENLACE'] })
  @IsIn(['TEXTO', 'PARRAFO', 'NUMERO', 'MONEDA', 'FECHA', 'ENLACE'])
  tipo: 'TEXTO' | 'PARRAFO' | 'NUMERO' | 'MONEDA' | 'FECHA' | 'ENLACE';

  @ApiPropertyOptional() @IsOptional() @IsBoolean() obligatorio?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() enModificacion?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() enLiquidacion?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() activo?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) orden?: number;
}
