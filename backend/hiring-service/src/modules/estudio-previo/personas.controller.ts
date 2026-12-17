import { Controller, Get, Query } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { RolesGuard } from '../../auth/roles.guard';
import { Puede } from '../../auth/puede.guard';



const LIMITE_POR_DEFECTO = 50;
const LIMITE_MAXIMO = 200;

/**
 * Personas de auth.personas para los campos del estudio previo que nombran a
 * un funcionario.
 *
 * Escrito a mano y no reutilizando el de auditorías porque ese vive en
 * internal-institutional-control-service: llamarlo desde contratación acoplaría
 * dos módulos que no tienen relación. Lo correcto sería que auth-service
 * expusiera un endpoint transversal —auth.personas es suyo—, pero eso toca un
 * servicio compartido y corresponde a otra HU.
 */
@ApiTags('Personas')
@Controller('personas')
export class PersonasController {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  @Get()
  @Puede('ver', undefined, { oPermiso: 'contratacion.config.manage' })
  @ApiOperation({ summary: 'Personas para los selectores del estudio previo' })
  async listar(
    @Query('q') q?: string,
    @Query('limit') limit?: string,
    @Query('dependencia') dependencia?: string,
    @Query('cargo') cargo?: string,
  ) {
    const solicitado = limit ? parseInt(limit, 10) : LIMITE_POR_DEFECTO;
    const tope = Number.isNaN(solicitado) || solicitado <= 0
      ? LIMITE_POR_DEFECTO
      : Math.min(solicitado, LIMITE_MAXIMO);

    const busqueda = (q ?? '').trim();

    // La dependencia llega por nombre y no por id porque así la guarda el
    // estudio previo (ver SelectorDependencia): el jefe del área se busca
    // entre quienes gestión de personas tiene asignados a esa dependencia.
    const area = (dependencia ?? '').trim();

    // El cargo llega por id: a diferencia de la dependencia no se guarda en el
    // estudio previo, solo acota a quién se ofrece. Lo que no sea un número se
    // ignora en vez de romper la consulta.
    const idCargo = /^\d+$/.test((cargo ?? '').trim()) ? (cargo as string).trim() : '';

    // Parámetros ligados, nunca interpolados: el término viene del navegador.
    const filas = await this.dataSource.query(
      `SELECT p.id_person       AS id,
              COALESCE(p.nom_largo, p.nom_tercero) AS nombre,
              p.dir_email       AS email,
              c.nom_cargo       AS cargo
         FROM auth.personas p
         LEFT JOIN auth.dependencias d ON d.id_dependencia = p.id_dependencia
         LEFT JOIN auth.cargos c ON c.id_cargo = p.id_cargo
        WHERE COALESCE(p.nom_largo, p.nom_tercero) IS NOT NULL
          AND ($1 = '' OR COALESCE(p.nom_largo, p.nom_tercero) ILIKE '%' || $1 || '%')
          AND ($3 = '' OR d.nom_dependencia = $3)
          AND ($4 = '' OR p.id_cargo = $4::bigint)
        ORDER BY nombre
        LIMIT $2`,
      [busqueda, tope, area, idCargo],
    );

    return filas;
  }

  /**
   * El nombre de cada cuenta, a partir de su correo.
   *
   * Quien carga un documento, transcribe un CDP o radica un trámite queda
   * guardado con la cuenta con la que entró, que es su correo. La pantalla lo
   * traduce aquí, en lote, para mostrar «Carlos Mendoza Ruiz» y no
   * «carlos.mendoza@esap.edu.co». Lo que no corresponde a una cuenta no vuelve.
   */
  @Get('por-correo')
  @Puede('ver')
  @ApiOperation({ summary: 'Nombre de las personas por el correo de su cuenta' })
  async porCorreo(@Query('correos') correos?: string): Promise<{ correo: string; nombre: string }[]> {
    const lista = [
      ...new Set(
        (correos ?? '')
          .split(',')
          .map((c) => c.trim().toLowerCase())
          .filter((c) => c.length > 0 && c.length <= 200),
      ),
    ].slice(0, LIMITE_MAXIMO);
    if (!lista.length) return [];

    return this.dataSource.query(
      `SELECT lower(u.username) AS correo, COALESCE(p.nom_largo, p.nom_tercero) AS nombre
         FROM auth."user" u
         JOIN auth.personas p ON p.id_person = u.id_person
        WHERE lower(u.username) = ANY($1::text[])
          AND COALESCE(p.nom_largo, p.nom_tercero) IS NOT NULL`,
      [lista],
    );
  }
}
