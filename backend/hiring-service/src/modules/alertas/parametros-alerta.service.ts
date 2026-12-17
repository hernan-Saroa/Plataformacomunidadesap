import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { HiringAccess } from '../../auth/hiring-access';
import { PERMISO_PLAZO_TERMINAR, tienePermiso } from '../../auth/permisos';

export type ClaveParametroAlerta =
  | 'anticipacion_amparo'
  | 'anticipacion_cdp'
  | 'anticipacion_rp'
  | 'anticipacion_liquidacion'
  | 'tolerancia_sin_abogado'
  | 'plazo_acta_comite'
  | 'plazo_memorando_comite'
  | 'anticipacion_cronograma'
  | 'hora_aviso'
  | 'cuantia_minima_comite'
  | 'meses_aviso_liquidacion'
  | 'meses_fin_aviso_liquidacion'
  | 'exigir_fin_plazo_para_liquidar';

export interface ParametroAlerta {
  clave: ClaveParametroAlerta;
  valor: number;
  minimo: number;
  maximo: number;
  descripcion: string;
}

/**
 * Los valores que regían antes de que esto se configurara.
 *
 * Se usan si la tabla todavía no existe —la migración 069 sin aplicar— para que
 * las alertas sigan funcionando igual que antes en vez de caerse.
 */
export const PARAMETROS_POR_DEFECTO: ParametroAlerta[] = [
  { clave: 'anticipacion_amparo', valor: 30, minimo: 1, maximo: 180, descripcion: 'Días antes del vencimiento de una póliza en que se empieza a alertar' },
  { clave: 'anticipacion_cdp', valor: 30, minimo: 1, maximo: 180, descripcion: 'Días antes del cierre de la vigencia de un CDP en que se empieza a alertar' },
  { clave: 'anticipacion_rp', valor: 30, minimo: 1, maximo: 180, descripcion: 'Días antes del cierre de la vigencia de un RP en que se empieza a alertar' },
  { clave: 'anticipacion_liquidacion', valor: 30, minimo: 1, maximo: 180, descripcion: 'Días antes del plazo legal para liquidar en que se empieza a alertar' },
  { clave: 'tolerancia_sin_abogado', valor: 2, minimo: 0, maximo: 30, descripcion: 'Días que un proceso recibido puede estar sin abogado antes de alertar' },
  { clave: 'plazo_acta_comite', valor: 10, minimo: 1, maximo: 60, descripcion: 'Días calendario que puede tardar el acta de una sesión del Comité de Contratación antes de darse por vencida' },
  { clave: 'plazo_memorando_comite', valor: 10, minimo: 1, maximo: 60, descripcion: 'Días calendario que puede tardar el memorando de designación del comité evaluador antes de darse por vencido' },
  { clave: 'anticipacion_cronograma', valor: 5, minimo: 1, maximo: 60, descripcion: 'Días antes del fin de una etapa del cronograma en que se empieza a alertar' },
  { clave: 'hora_aviso', valor: 7, minimo: 0, maximo: 23, descripcion: 'Hora de Bogotá a la que sale el aviso diario de vencimientos' },
  { clave: 'cuantia_minima_comite', valor: 1000, minimo: 1, maximo: 100000, descripcion: 'SMMLV que debe superar el valor del proceso para pasar por el Comité de Contratación, en las modalidades sin umbral propio' },
  { clave: 'meses_aviso_liquidacion', valor: 1, minimo: 1, maximo: 24, descripcion: 'Cada cuántos meses, desde la terminación del contrato, se le recuerda al supervisor que inicie la liquidación (el primer aviso sale el día de la terminación)' },
  { clave: 'meses_fin_aviso_liquidacion', valor: 30, minimo: 1, maximo: 60, descripcion: 'Hasta cuántos meses después de la terminación se le sigue recordando al supervisor la liquidación' },
  { clave: 'exigir_fin_plazo_para_liquidar', valor: 1, minimo: 0, maximo: 1, descripcion: 'Opción de desarrollo: 1 exige que el plazo de ejecución haya terminado para radicar la liquidación o el cierre; 0 deja radicarla con el contrato en curso' },
];

/**
 * Las opciones de desarrollo (164): no son plazos de alerta, pero viven en la
 * misma tabla porque ya tiene quién las lea y quién las guarde. Las cambia solo
 * quien tiene la llave de pruebas (`contratacion.plazo.terminar`).
 */
export const OPCIONES_DE_DESARROLLO: ClaveParametroAlerta[] = ['exigir_fin_plazo_para_liquidar'];

/**
 * Los plazos que gobiernan las alertas (EFDS-1183).
 *
 * Eran constantes en el código: cambiar la anticipación de las pólizas exigía
 * desplegar. Ahora los edita la Dirección, dentro de los límites que la propia
 * fila declara.
 */
@Injectable()
export class ParametrosAlertaService {
  private readonly logger = new Logger(ParametrosAlertaService.name);

  constructor(private readonly dataSource: DataSource) {}

  async listar(): Promise<ParametroAlerta[]> {
    try {
      const filas: ParametroAlerta[] = await this.dataSource.query(
        `SELECT clave, valor, minimo, maximo, descripcion FROM hiring.parametros_alerta`,
      );
      return PARAMETROS_POR_DEFECTO.map((defecto) => {
        const fila = filas.find((f) => f.clave === defecto.clave);
        return fila
          ? { ...fila, valor: Number(fila.valor), minimo: Number(fila.minimo), maximo: Number(fila.maximo) }
          : defecto;
      });
    } catch (error: any) {
      this.logger.warn(`Parámetros de alerta no disponibles, se usan los de siempre: ${error.message}`);
      return PARAMETROS_POR_DEFECTO;
    }
  }

  /** Solo los valores, por clave. */
  async valores(): Promise<Record<ClaveParametroAlerta, number>> {
    const lista = await this.listar();
    return Object.fromEntries(lista.map((p) => [p.clave, p.valor])) as Record<
      ClaveParametroAlerta,
      number
    >;
  }

  async guardar(cambios: Record<string, number>, acceso: HiringAccess): Promise<ParametroAlerta[]> {
    const actuales = await this.listar();

    for (const [clave, valor] of Object.entries(cambios ?? {})) {
      const parametro = actuales.find((p) => p.clave === clave);
      if (!parametro) throw new BadRequestException(`No existe el parámetro ${clave}`);
      if (OPCIONES_DE_DESARROLLO.includes(parametro.clave) && !tienePermiso(acceso, PERMISO_PLAZO_TERMINAR)) {
        throw new ForbiddenException('Las opciones de desarrollo solo las cambia quien tiene la llave de pruebas');
      }
      if (!Number.isInteger(valor) || valor < parametro.minimo || valor > parametro.maximo) {
        throw new BadRequestException(
          `${parametro.descripcion}: debe ser un número entero entre ${parametro.minimo} y ${parametro.maximo}`,
        );
      }
    }

    await this.dataSource.transaction(async (em) => {
      for (const [clave, valor] of Object.entries(cambios ?? {})) {
        await em.query(
          `UPDATE hiring.parametros_alerta
              SET valor = $1, updated_at = now(), updated_by = $2
            WHERE clave = $3`,
          [valor, acceso.userName ?? null, clave],
        );
      }
    });

    return this.listar();
  }

  // ------------------------------------------------ correos institucionales --

  /**
   * Los buzones de la entidad a los que el módulo manda copia (138): por ahora
   * el correo general de Contratación, que recibe copia de la notificación al
   * supervisor. Sin la tabla (138 sin aplicar), la lista sale vacía.
   */
  async correos(): Promise<CorreoInstitucional[]> {
    try {
      return await this.dataSource.query(
        `SELECT clave, correo, descripcion FROM hiring.correos_institucionales ORDER BY clave`,
      );
    } catch (error: any) {
      this.logger.warn(`No se pudieron leer los correos institucionales: ${error.message}`);
      return [];
    }
  }

  async guardarCorreos(
    cambios: Record<string, string | null>,
    acceso: HiringAccess,
  ): Promise<CorreoInstitucional[]> {
    const actuales = await this.correos();
    for (const [clave, correo] of Object.entries(cambios ?? {})) {
      if (!actuales.some((c) => c.clave === clave)) {
        throw new BadRequestException(`No existe el correo ${clave}`);
      }
      const limpio = (correo ?? '').trim();
      if (limpio && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpio)) {
        throw new BadRequestException(`El correo ${limpio} no es válido`);
      }
    }

    await this.dataSource.transaction(async (em) => {
      for (const [clave, correo] of Object.entries(cambios ?? {})) {
        await em.query(
          `UPDATE hiring.correos_institucionales
              SET correo = $1, updated_at = now(), updated_by = $2
            WHERE clave = $3`,
          [(correo ?? '').trim().toLowerCase() || null, acceso.userName ?? null, clave],
        );
      }
    });

    return this.correos();
  }
}

export interface CorreoInstitucional {
  clave: string;
  correo: string | null;
  descripcion: string;
}
