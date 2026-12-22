import { ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

export interface AmbitoFirma {
  territorialId: string;
  territorialIds: string[];
  esCentral: boolean;
  nombreFirmante: string;
  cargoFirmante: string;
}

const CLAVE_CONFIG_SEDE_CENTRAL = 'PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID';
const MSG_FALTA_SEDE_CENTRAL = 'Falta configurar la seccional de Sede Central para paz y salvo';

@Injectable()
export class TerritorialPazYSalvoService {
  private parsearIdsPositivos(raw: string): string[] {
    const tokens = raw.split(',').map(v => v.trim()).filter(Boolean);
    if (!tokens.length || tokens.some(t => !/^[1-9]\d*$/.test(t))) {
      throw new ServiceUnavailableException(MSG_FALTA_SEDE_CENTRAL);
    }
    return [...new Set(tokens)];
  }

  /**
   * Resuelve el conjunto de IDs de `auth.seccionales` correspondientes a Sede Central:
   *   1. Variable de entorno `PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID` (override explícito / pruebas).
   *   2. Parámetro en `travel_expenses.configuraciones_globales` (`PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID`).
   *   3. Detección oficial en `auth.seccionales` por código (`SCENT`, `SC`) o nombre normalizado (`sedecentral`).
   * Falla cerrado (503) si ninguno identifica al menos una seccional válida en `auth.seccionales`.
   */
  async resolverSeccionalesCentrales(m: EntityManager): Promise<string[]> {
    const envRaw = process.env.PAZ_Y_SALVO_SECCIONAL_CENTRAL_ID;
    if (envRaw !== undefined && envRaw.trim() !== '') {
      return this.validarExistenciaSeccionales(m, this.parsearIdsPositivos(envRaw));
    }

    const dbRaw = await this.leerConfigGlobalSedeCentral(m);
    if (dbRaw !== null && dbRaw.trim() !== '') {
      return this.validarExistenciaSeccionales(m, this.parsearIdsPositivos(dbRaw));
    }

    const detectadas: Array<{ id: string }> = await m.query(`
      SELECT id_seccional::text AS id
      FROM auth.seccionales
      WHERE UPPER(BTRIM(COALESCE(cod_seccional, ''))) IN ('SCENT', 'SC')
         OR LOWER(REGEXP_REPLACE(TRANSLATE(COALESCE(nom_seccional, ''), 'ÁÉÍÓÚáéíóú', 'AEIOUaeiou'), '[^a-zA-Z0-9]', '', 'g')) = 'sedecentral'
      ORDER BY id_seccional
    `);
    const ids = [...new Set(detectadas.map(r => r.id).filter(Boolean))];
    if (!ids.length) {
      throw new ServiceUnavailableException(MSG_FALTA_SEDE_CENTRAL);
    }
    return ids;
  }

  private async leerConfigGlobalSedeCentral(m: EntityManager): Promise<string | null> {
    const [tabla] = await m.query(`SELECT to_regclass('travel_expenses.configuraciones_globales') AS nombre`);
    if (!tabla?.nombre) return null;
    const rows: Array<{ valor: string | null }> = await m.query(
      `SELECT valor FROM travel_expenses.configuraciones_globales WHERE clave = $1 LIMIT 1`,
      [CLAVE_CONFIG_SEDE_CENTRAL],
    );
    return rows?.[0]?.valor ?? null;
  }

  private async validarExistenciaSeccionales(m: EntityManager, ids: string[]): Promise<string[]> {
    const rows: Array<{ id: string }> = await m.query(
      `SELECT id_seccional::text AS id FROM auth.seccionales WHERE id_seccional = ANY($1::bigint[]) ORDER BY id_seccional`,
      [ids],
    );
    const existentes = [...new Set(rows.map(r => r.id).filter(Boolean))];
    if (!existentes.length) {
      throw new ServiceUnavailableException(MSG_FALTA_SEDE_CENTRAL);
    }
    return existentes;
  }

  async emisor(m: EntityManager, usuarioId: string): Promise<AmbitoFirma> {
    const centrales = await this.resolverSeccionalesCentrales(m);
    const centralSet = new Set(centrales);
    const rows = await m.query(`SELECT COALESCE(p.id_seccional, sd.id_seccional)::text AS territorial, p.nom_largo AS nombre, pe.code AS permiso
      FROM auth."user" u
      JOIN auth.personas p ON p.id_person=u.id_person
      LEFT JOIN auth.sedes sd ON sd.id_sede=p.id_sede
      JOIN auth.seccionales s ON s.id_seccional=COALESCE(p.id_seccional, sd.id_seccional)
      JOIN auth.user_roles ur ON ur.id_user=u.id_user AND ur.is_active
      JOIN auth.role r ON r.id=ur.id_rol AND r.is_active
      JOIN auth.role_permissions rp ON rp.id_rol=r.id AND rp.is_active
      JOIN auth.permission pe ON pe.id_permission=rp.id_permission AND pe.is_active
      WHERE u.id_user=$1 AND u.is_active AND pe.code = ANY($2::text[])`,
      [usuarioId, ['travel_expenses:paz_y_salvo.central', 'travel_expenses:paz_y_salvo.territorial']]);
    const autorizado = rows.find((r: any) => r.nombre?.trim() &&
      (centralSet.has(r.territorial) ? r.permiso === 'travel_expenses:paz_y_salvo.central'
        : r.permiso === 'travel_expenses:paz_y_salvo.territorial'));
    if (!autorizado) throw new ForbiddenException('No tiene un rol emisor activo para su territorial');
    const esCentral = centralSet.has(autorizado.territorial);
    return {
      territorialId: autorizado.territorial,
      territorialIds: esCentral ? centrales : [autorizado.territorial],
      esCentral,
      nombreFirmante: autorizado.nombre,
      cargoFirmante: esCentral
        ? 'Coordinadora del Grupo de Comisiones y Viáticos'
        : 'Coordinador Administrativo y Financiero',
    };
  }

  async autorizar(m: EntityManager, usuarioId: string, comisionadoId: string, territorialDocumento?: string): Promise<AmbitoFirma> {
    const ambito = await this.emisor(m, usuarioId);
    // Cruce por identificador estructurado de documento, nunca por nombre/cargo.
    // Documentos duplicados en Personas se rechazan: no escoger arbitrariamente.
    const personas = await m.query(`SELECT COALESCE(p.id_seccional, sd.id_seccional)::text AS territorial
      FROM travel_expenses.comisionados c
      JOIN auth.personas p ON p.num_identificacion=c.numero_documento
      LEFT JOIN auth.sedes sd ON sd.id_sede=p.id_sede
      WHERE c.id=$1`, [comisionadoId]);
    if (personas.length !== 1 || !personas[0].territorial ||
        !ambito.territorialIds.includes(personas[0].territorial) ||
        (territorialDocumento !== undefined && !ambito.territorialIds.includes(territorialDocumento))) {
      throw new ForbiddenException('El comisionado o documento no pertenece a su territorial, o falta información territorial unívoca');
    }
    return ambito;
  }
}
