import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsString, ValidateBy, ValidateNested } from 'class-validator';

import { ACCIONES, Accion, TRAMITES, esDestinoValido } from '../../../auth/alcance';

/**
 * Lo que se le dice a quien guarda la matriz cuando un permiso apunta a un
 * lugar que no existe. Nombra el valor y la acción —con la matriz entera en la
 * petición, sin eso no hay cómo saber qué casilla falló— y lista los trámites
 * desde `TRAMITES`, para que no vuelva a quedarse atrás.
 */
export function mensajeDeLugarInvalido(lugar: unknown, accion?: unknown): string {
  const donde = typeof accion === 'string' ? ` del permiso «${accion}»` : '';
  return (
    `No se reconoce el lugar «${String(lugar)}»${donde}. ` +
    `Un permiso va en todo el módulo, en una etapa (E3), en una actividad (7.2) o en un trámite ` +
    `(${TRAMITES.join(', ')}). Recarga la página y vuelve a intentarlo; si sigue, avisa a soporte.`
  );
}

/**
 * El lugar se valida con la misma regla que lo interpreta (`esDestinoValido`).
 * Antes el DTO tenía su propia expresión, que se quedó en INC.1 / INC.2: desde
 * PAA (098), MOD (150) y LIQ / CIE (151), ningún rol con esos permisos podía
 * guardar su matriz (BUG-011 de QA, 03/12).
 */
function EsLugarDePermiso() {
  return ValidateBy({
    name: 'esLugarDePermiso',
    validator: {
      validate: (valor: unknown) => typeof valor === 'string' && esDestinoValido(valor),
      defaultMessage: (args) => mensajeDeLugarInvalido(args?.value, (args?.object as AlcanceDto)?.accion),
    },
  });
}

/** Una acción en un lugar: «ver en E3», «editar en 7.2». */
export class AlcanceDto {
  @ApiProperty({ enum: ACCIONES })
  @IsIn(ACCIONES as unknown as string[], { message: 'La acción es ver, editar, aprobar o decidir' })
  accion: Accion;

  @ApiProperty({
    description: `TODO, una etapa (E3), un punto (7.2) o un trámite (${TRAMITES.join(', ')})`,
    example: 'E3',
  })
  @IsString()
  @EsLugarDePermiso()
  lugar: string;
}

export class GuardarAlcancesDto {
  @ApiProperty({ type: [AlcanceDto] })
  @IsArray()
  // Sesenta puntos por cuatro acciones, más etapas y trámites: por encima de
  // esto no es una matriz, es un error del cliente.
  @ArrayMaxSize(400)
  @ValidateNested({ each: true })
  @Type(() => AlcanceDto)
  alcances: AlcanceDto[];
}
