import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';

import { HiringAccess } from '../../auth/hiring-access';
import { CadenaAprobacion, EscalonConfigurado } from '../../entities/cadena-aprobacion.entity';
import { PuestoProceso } from '../../entities/puesto-proceso.entity';
import { ConfiguracionTramite, PuestoDeTramite } from '../../entities/tramite-cadena.entity';
import { leerAlCorregir } from '../cadena-aprobacion/cadena';
import {
  CON_CADENAS,
  EscalonDeTramite,
  escalonesDeRonda,
  FaseDeTramite,
  NOMBRE_TRAMITE,
  problemasEnTramite,
  puestosDe,
  QuienEnTramite,
  TRAMITES_CONFIGURABLES,
  TramiteConfigurable,
} from './motor';
import { ESTADOS_FINALES as FINALES_MODIFICACION } from '../tramites-modificacion/reglas';
import { ESTADOS_FINALES as FINALES_LIQUIDACION } from '../tramites-liquidacion/reglas';

/** De qué trámite son los puestos: una modificación o una liquidación (o cierre). */
export type RefTramite = { modificacionId: string } | { liquidacionId: string };

export interface GuardarConfiguracionTramite {
  cadenaRevisionId?: string | null;
  cadenaVistoBuenoId?: string | null;
  puestoElaboraId?: string | null;
}

/** La copia de la cadena que se guarda en una ronda nueva. */
export interface CopiaDeCadena {
  cadenaId: string;
  cadenaNombre: string;
  permiteMismoAprobador: boolean;
  alCorregir: 'DIRECTO' | 'EN_ORDEN';
  escalones: EscalonDeTramite[];
}

/**
 * Lo común a los trámites que usan cadenas (157): su configuración, los
 * puestos que el asignador ocupa y quién decide cada escalón.
 */
@Injectable()
export class TramitesCadenaService {
  constructor(private readonly dataSource: DataSource) {}

  // ------------------------------------------------------ configuración --

  /** Lo que muestra Configuración: cada trámite con su cadena, su puesto y lo que falla. */
  async configuracion() {
    const filas = await this.dataSource.getRepository(ConfiguracionTramite).find();
    const plantillas = await this.dataSource
      .getRepository(CadenaAprobacion)
      .find({ order: { nombre: 'ASC' } });
    const puestos = await this.dataSource.getRepository(PuestoProceso).find({ order: { orden: 'ASC', nombre: 'ASC' } });
    const deTramite = new Set(puestos.filter((p) => p.activo && p.enTramites).map((p) => p.id));
    const nombres = new Map(puestos.map((p) => [p.id, p.nombre]));
    const codigosRol = [...new Set(plantillas.flatMap((p) => p.escalones.flatMap((e) => e.roles)))];
    const roles = new Map<string, string>(
      codigosRol.length
        ? (await this.dataSource.query(`SELECT code, name FROM auth.role WHERE code = ANY($1::text[])`, [codigosRol])).map(
            (r: any) => [r.code, r.name],
          )
        : [],
    );

    const tramites = TRAMITES_CONFIGURABLES.map((tramite) => {
      const fila = filas.find((f) => f.tramite === tramite);
      const revision = plantillas.find((p) => p.id === fila?.cadenaRevisionId) ?? null;
      const vistoBueno = plantillas.find((p) => p.id === fila?.cadenaVistoBuenoId) ?? null;
      const elabora = puestos.find((p) => p.id === fila?.puestoElaboraId) ?? null;
      return {
        tramite,
        nombre: NOMBRE_TRAMITE[tramite],
        conCadenas: CON_CADENAS.includes(tramite),
        cadenaRevision: revision ? { id: revision.id, nombre: revision.nombre, activa: revision.activa } : null,
        cadenaVistoBueno: vistoBueno ? { id: vistoBueno.id, nombre: vistoBueno.nombre, activa: vistoBueno.activa } : null,
        puestoElabora: elabora ? { id: elabora.id, nombre: elabora.nombre } : null,
        puestosQuePide: this.puestosQuePideDe(fila ?? null, revision, vistoBueno, puestos),
        confirmado: fila?.confirmado ?? false,
        problemas: this.problemas(tramite, fila ?? null, revision, vistoBueno, elabora, deTramite, nombres),
        updatedBy: fila?.updatedBy ?? null,
        updatedAt: fila?.updatedAt ?? null,
      };
    });

    return {
      tramites,
      plantillas: plantillas
        .filter((p) => p.activa)
        .map((p) => ({
          id: p.id,
          nombre: p.nombre,
          /** Los pasos, en palabras, para ver el flujo sin abrir la otra pestaña. */
          escalones: p.escalones.map((e) => ({
            nombre: e.nombre,
            quien: [
              ...(e.puestos ?? []).map((id) => nombres.get(id) ?? 'puesto que ya no existe'),
              ...e.roles.map((r) => `rol ${roles.get(r) ?? r}`),
              ...(e.personas.length ? [`${e.personas.length} ${e.personas.length === 1 ? 'persona' : 'personas'} con nombre propio`] : []),
            ],
            /** Los puestos que nombra, por nombre: son las sillas que se llenan al asignar. */
            puestos: (e.puestos ?? []).map((id) => nombres.get(id) ?? 'puesto que ya no existe'),
            todos: e.reglaDecision === 'TODOS',
            acciones: e.acciones,
            devuelveAlQueEnvio: e.acciones.includes('DEVOLVER') && e.devuelveAlArea !== false,
            devuelveAEscalones: e.acciones.includes('DEVOLVER') ? (e.devuelveAEscalones ?? []) : [],
            corrige: (e.edicion ?? 'NO') !== 'NO',
          })),
          problemasPorTramite: Object.fromEntries(
            CON_CADENAS.map((t) => [
              t,
              problemasEnTramite(p.escalones, { tramite: t, puestosDeTramite: deTramite, nombresPuestos: nombres }),
            ]),
          ),
        })),
      puestos: puestos
        .filter((p) => p.activo && p.enTramites)
        .map((p) => ({ id: p.id, nombre: p.nombre })),
    };
  }

  async guardar(tramite: string, dto: GuardarConfiguracionTramite, acceso: HiringAccess) {
    if (!TRAMITES_CONFIGURABLES.includes(tramite as TramiteConfigurable)) {
      throw new NotFoundException('El trámite es MOD, LIQ o CIE');
    }
    const t = tramite as TramiteConfigurable;
    const conCadenas = CON_CADENAS.includes(t);
    if (!conCadenas && (dto.cadenaRevisionId || dto.cadenaVistoBuenoId)) {
      throw new BadRequestException('El cierre no tiene revisión ni visto bueno: solo quién lo revisa y lo cierra');
    }

    const repoPlantillas = this.dataSource.getRepository(CadenaAprobacion);
    const revision = dto.cadenaRevisionId ? await repoPlantillas.findOne({ where: { id: dto.cadenaRevisionId, activa: true } }) : null;
    const vistoBueno = dto.cadenaVistoBuenoId
      ? await repoPlantillas.findOne({ where: { id: dto.cadenaVistoBuenoId, activa: true } })
      : null;
    if (dto.cadenaRevisionId && !revision) throw new BadRequestException('La cadena de revisión no existe o está archivada');
    if (dto.cadenaVistoBuenoId && !vistoBueno) throw new BadRequestException('La cadena de visto bueno no existe o está archivada');

    const puestos = await this.dataSource.getRepository(PuestoProceso).find();
    const elabora = dto.puestoElaboraId ? puestos.find((p) => p.id === dto.puestoElaboraId) ?? null : null;
    if (!elabora) {
      throw new BadRequestException(
        t === 'CIE' ? 'Elige el puesto que revisa el cierre y lo cierra en SECOP' : 'Elige el puesto que elabora y carga en SECOP',
      );
    }

    const deTramite = new Set(puestos.filter((p) => p.activo && p.enTramites).map((p) => p.id));
    const nombres = new Map(puestos.map((p) => [p.id, p.nombre]));
    const fila = {
      tramite: t,
      cadenaRevisionId: revision?.id ?? null,
      cadenaVistoBuenoId: vistoBueno?.id ?? null,
      puestoElaboraId: elabora.id,
    } as ConfiguracionTramite;
    const problemas = this.problemas(t, fila, revision, vistoBueno, elabora, deTramite, nombres);
    if (problemas.length) throw new BadRequestException(problemas.join('. '));

    const repo = this.dataSource.getRepository(ConfiguracionTramite);
    await repo.save(
      repo.create({ ...fila, confirmado: true, updatedBy: acceso.userName, updatedAt: new Date() }),
    );
    return this.configuracion();
  }

  private problemas(
    tramite: TramiteConfigurable,
    fila: ConfiguracionTramite | null,
    revision: CadenaAprobacion | null,
    vistoBueno: CadenaAprobacion | null,
    elabora: PuestoProceso | null,
    deTramite: Set<string>,
    nombres: Map<string, string>,
  ): string[] {
    const problemas: string[] = [];
    if (!elabora) {
      problemas.push(tramite === 'CIE' ? 'Falta el puesto que revisa y cierra' : 'Falta el puesto que elabora y carga en SECOP');
    } else if (!elabora.activo || !elabora.enTramites) {
      problemas.push(`El puesto «${elabora.nombre}» ya no se asigna en los trámites: elige otro o márcalo en Configuración › Puestos`);
    }
    for (const [cual, cadena, id] of [
      ['revisión', revision, fila?.cadenaRevisionId],
      ['visto bueno', vistoBueno, fila?.cadenaVistoBuenoId],
    ] as const) {
      if (id && (!cadena || !cadena.activa)) problemas.push(`La cadena de ${cual} está archivada: elige otra`);
      if (cadena) {
        for (const p of problemasEnTramite(cadena.escalones, { tramite, puestosDeTramite: deTramite, nombresPuestos: nombres })) {
          problemas.push(`Cadena de ${cual}, ${p.charAt(0).toLowerCase()}${p.slice(1)}`);
        }
      }
    }
    return problemas;
  }

  private puestosQuePideDe(
    fila: ConfiguracionTramite | null,
    revision: CadenaAprobacion | null,
    vistoBueno: CadenaAprobacion | null,
    puestos: PuestoProceso[],
  ) {
    const ids = [fila?.puestoElaboraId, ...puestosDe(revision?.escalones, vistoBueno?.escalones)].filter(
      (x, i, todos): x is string => !!x && todos.indexOf(x) === i,
    );
    return ids.map((id) => ({ id, nombre: puestos.find((p) => p.id === id)?.nombre ?? 'Puesto que ya no existe' }));
  }

  // ------------------------------------------------- para el trámite --

  async filaDe(em: EntityManager, tramite: TramiteConfigurable): Promise<ConfiguracionTramite> {
    const fila = await em.getRepository(ConfiguracionTramite).findOne({ where: { tramite } });
    if (!fila?.puestoElaboraId) {
      throw new BadRequestException(
        `Falta configurar el trámite de ${NOMBRE_TRAMITE[tramite].toLowerCase()} en Configuración › Trámites`,
      );
    }
    return fila;
  }

  /**
   * La copia de la cadena de esa fase para una ronda nueva, o `null` si el
   * trámite no la tiene configurada: entonces la fase no se hace.
   */
  async copiaParaRonda(em: EntityManager, tramite: 'MOD' | 'LIQ', fase: FaseDeTramite): Promise<CopiaDeCadena | null> {
    const fila = await this.filaDe(em, tramite);
    const id = fase === 'REVISION' ? fila.cadenaRevisionId : fila.cadenaVistoBuenoId;
    if (!id) return null;
    const cadena = await em.getRepository(CadenaAprobacion).findOne({ where: { id } });
    if (!cadena || !cadena.activa || !cadena.escalones?.length) {
      throw new BadRequestException(
        `La cadena de ${fase === 'REVISION' ? 'revisión' : 'visto bueno'} configurada para ${NOMBRE_TRAMITE[tramite].toLowerCase()} está archivada o vacía: corrígela en Configuración › Trámites`,
      );
    }
    return {
      cadenaId: cadena.id,
      cadenaNombre: cadena.nombre,
      permiteMismoAprobador: cadena.permiteMismoAprobador,
      alCorregir: leerAlCorregir(cadena.alCorregir),
      escalones: escalonesDeRonda(cadena.escalones),
    };
  }

  /** Los puestos que el asignador tiene que ocupar: el que elabora primero, luego los de las cadenas. */
  async puestosQuePide(em: EntityManager, tramite: TramiteConfigurable) {
    const fila = await this.filaDe(em, tramite);
    const ids = [fila.cadenaRevisionId, fila.cadenaVistoBuenoId].filter((x): x is string => !!x);
    const cadenas = ids.length ? await em.getRepository(CadenaAprobacion).find({ where: { id: In(ids) } }) : [];
    const revision = cadenas.find((c) => c.id === fila.cadenaRevisionId) ?? null;
    const vistoBueno = cadenas.find((c) => c.id === fila.cadenaVistoBuenoId) ?? null;
    const puestos = await em.getRepository(PuestoProceso).find();
    return {
      elaboraId: fila.puestoElaboraId as string,
      puestos: this.puestosQuePideDe(fila, revision, vistoBueno, puestos),
    };
  }

  /**
   * Quiénes pueden ocupar un puesto del trámite: los que revisan («aprobar») o
   * asignan («decidir») en él. La líder de la liquidación suele ser quien asigna.
   */
  async candidatos(codigoTramite: string): Promise<{ id: string; nombre: string }[]> {
    return this.dataSource.query(
      `SELECT DISTINCT u.id_user::text AS id,
              COALESCE(p.nom_largo, p.nom_tercero, u.username) AS nombre
         FROM auth.user_roles ur
         JOIN auth."user" u ON u.id_user = ur.id_user
         LEFT JOIN auth.personas p ON p.id_person = u.id_person
         JOIN hiring.alcances_permiso a
           ON a.rol_id = ur.id_rol AND a.activo AND a.accion IN ('aprobar', 'decidir')
          AND (a.tramite = $1 OR (a.etapa IS NULL AND a.numeral IS NULL AND a.tramite IS NULL))
        WHERE u.is_active AND COALESCE(ur.is_active, true)
        ORDER BY 2`,
      [codigoTramite],
    );
  }

  /**
   * Ocupa los puestos del trámite. Tienen que venir todos los que pide la
   * configuración, cada uno con una persona distinta y que pueda ocuparlo.
   */
  async asignarPuestos(
    em: EntityManager,
    ref: RefTramite,
    tramite: TramiteConfigurable,
    asignaciones: { puestoId: string; usuarioId: string }[],
    acceso: HiringAccess,
  ): Promise<PuestoDeTramite[]> {
    const { puestos } = await this.puestosQuePide(em, tramite);
    const candidatos = await this.candidatos(tramite);
    const problemas: string[] = [];
    const elegidas = new Map<string, string>();

    for (const puesto of puestos) {
      const asignada = asignaciones.find((a) => a.puestoId === puesto.id);
      if (!asignada?.usuarioId) {
        problemas.push(`Falta quién ocupa el puesto ${puesto.nombre}`);
        continue;
      }
      if (!candidatos.some((c) => c.id === asignada.usuarioId)) {
        problemas.push(`Quien elegiste para ${puesto.nombre} no puede revisar ni asignar este trámite`);
        continue;
      }
      const otro = [...elegidas.entries()].find(([, usuario]) => usuario === asignada.usuarioId);
      if (otro) {
        problemas.push(`${puesto.nombre} y ${otro[0]} tienen que ser personas distintas`);
        continue;
      }
      elegidas.set(puesto.nombre, asignada.usuarioId);
    }
    if (problemas.length) throw new BadRequestException(problemas.join('. '));

    const repo = em.getRepository(PuestoDeTramite);
    const donde = 'modificacionId' in ref ? { tramiteModificacionId: ref.modificacionId } : { tramiteLiquidacionId: ref.liquidacionId };
    await repo.delete(donde);
    return repo.save(
      puestos.map((p) => {
        const usuarioId = asignaciones.find((a) => a.puestoId === p.id)!.usuarioId;
        return repo.create({
          ...donde,
          puestoId: p.id,
          puestoNombre: p.nombre,
          usuarioId,
          usuarioNombre: candidatos.find((c) => c.id === usuarioId)!.nombre,
          asignadoPor: acceso.userName,
        });
      }),
    );
  }

  /**
   * Cuántos puestos ocupa cada cuenta en trámites que siguen en curso —sus
   * modificaciones, liquidaciones y cierres vivos—: la carga que se muestra
   * al reasignar (BUG-017 de QA, lote 7), para repartir con el dato.
   */
  async cargaEnCurso(): Promise<Map<string, number>> {
    const filas: { usuario: string; n: number }[] = await this.dataSource.query(
      `SELECT p.usuario_id AS usuario, count(*)::int AS n
         FROM hiring.puestos_tramite p
         LEFT JOIN hiring.tramites_modificacion m ON m.id = p.tramite_modificacion_id
         LEFT JOIN hiring.tramites_liquidacion l ON l.id = p.tramite_liquidacion_id
        WHERE (m.id IS NOT NULL AND m.estado <> ALL($1::text[]))
           OR (l.id IS NOT NULL AND l.estado <> ALL($2::text[]))
        GROUP BY p.usuario_id`,
      [FINALES_MODIFICACION, FINALES_LIQUIDACION],
    );
    return new Map(filas.map((f) => [f.usuario, f.n]));
  }

  /**
   * Quiénes pueden ocupar un puesto, con su carga en curso (BUG-017).
   */
  async candidatosConCarga(codigoTramite: string) {
    const [candidatos, carga] = await Promise.all([this.candidatos(codigoTramite), this.cargaEnCurso()]);
    return candidatos.map((c) => ({ ...c, carga: carga.get(c.id) ?? 0 }));
  }

  /**
   * Cambiar a quien ocupa un puesto del trámite ya asignado (BUG-017 de QA,
   * lote 7): vacaciones, incapacidad o reparto de cargas, como en el flujo
   * principal. Los escalones se resuelven por puesto, así que el que estaba
   * deja de poder decidir y el nuevo pasa a hacerlo desde ya; lo ya decidido
   * queda con quien lo decidió.
   */
  async reasignarPuesto(
    em: EntityManager,
    ref: RefTramite,
    tramite: TramiteConfigurable,
    puestoId: string,
    usuarioId: string,
    acceso: HiringAccess,
  ): Promise<{ puesto: PuestoDeTramite; antes: { id: string; nombre: string } }> {
    const ocupantes = await this.ocupantes(em, ref);
    const puesto = ocupantes.find((o) => o.puestoId === puestoId);
    if (!puesto) throw new NotFoundException('Ese puesto no está asignado en este trámite');
    if (puesto.usuarioId === usuarioId) throw new ConflictException(`${puesto.usuarioNombre} ya ocupa ${puesto.puestoNombre}`);
    const otro = ocupantes.find((o) => o.puestoId !== puestoId && o.usuarioId === usuarioId);
    if (otro) {
      throw new BadRequestException(`${otro.usuarioNombre} ya ocupa ${otro.puestoNombre}: cada puesto lo ocupa una persona distinta`);
    }
    const candidato = (await this.candidatos(tramite)).find((c) => c.id === usuarioId);
    if (!candidato) throw new BadRequestException(`Quien elegiste para ${puesto.puestoNombre} no puede revisar ni asignar este trámite`);

    const antes = { id: puesto.usuarioId, nombre: puesto.usuarioNombre };
    puesto.usuarioId = candidato.id;
    puesto.usuarioNombre = candidato.nombre;
    puesto.asignadoPor = acceso.userName;
    puesto.asignadoAt = new Date();
    return { puesto: await em.getRepository(PuestoDeTramite).save(puesto), antes };
  }

  /**
   * Quién ocupa hoy cada puesto en el proceso del que sale el trámite
   * (MEJ-019 de QA, lote 7). Los puestos son los mismos de Configuración ›
   * Puestos, así que al asignar se puede advertir —sin impedirlo— que se
   * elige al mismo abogado estructurador que tuvo el contrato.
   */
  async puestosDelProceso(
    procesoId: string | null,
  ): Promise<{ puestoId: string; puesto: string; usuarioId: string; nombre: string }[]> {
    if (!procesoId) return [];
    return this.dataSource.query(
      `SELECT a.puesto_id::text AS "puestoId", p.nombre AS puesto,
              a.usuario_id::text AS "usuarioId", a.usuario_nombre AS nombre
         FROM hiring.asignaciones_puesto a
         JOIN hiring.puestos_proceso p ON p.id = a.puesto_id
        WHERE a.proceso_id = $1 AND a.estado = 'VIGENTE'`,
      [procesoId],
    );
  }

  /** Quién ocupa cada puesto del trámite. */
  ocupantes(em: EntityManager, ref: RefTramite): Promise<PuestoDeTramite[]> {
    return em.getRepository(PuestoDeTramite).find({
      where: 'modificacionId' in ref ? { tramiteModificacionId: ref.modificacionId } : { tramiteLiquidacionId: ref.liquidacionId },
      order: { asignadoAt: 'ASC' },
    });
  }

  /** Los ocupantes de varios trámites a la vez, para la bandeja. */
  async ocupantesDeVarios(campo: 'modificacion' | 'liquidacion', ids: string[]): Promise<PuestoDeTramite[]> {
    if (!ids.length) return [];
    return this.dataSource.getRepository(PuestoDeTramite).find({
      where: campo === 'modificacion' ? { tramiteModificacionId: In(ids) } : { tramiteLiquidacionId: In(ids) },
    });
  }

  /** Quién mira, con los puestos que ocupa en este trámite. */
  async quien(acceso: HiringAccess, ocupantes: PuestoDeTramite[]): Promise<QuienEnTramite> {
    return {
      usuarioId: acceso.userId,
      nombre: acceso.userName,
      personaId: await this.personaDe(acceso.userId),
      roles: acceso.roles,
      puestos: ocupantes.filter((o) => o.usuarioId === acceso.userId).map((o) => o.puestoId),
    };
  }

  private personaCache = new Map<string, string | null>();

  private async personaDe(usuarioId: string): Promise<string | null> {
    if (!usuarioId) return null;
    if (this.personaCache.has(usuarioId)) return this.personaCache.get(usuarioId) ?? null;
    const [fila] = await this.dataSource.query(
      `SELECT id_person::text AS persona FROM auth."user" WHERE id_user::text = $1`,
      [usuarioId],
    );
    const persona = fila?.persona ?? null;
    this.personaCache.set(usuarioId, persona);
    return persona;
  }

  /** Las cuentas que ocupan los puestos del escalón: cuentan con «todos». */
  ocupantesDelEscalon(escalon: EscalonConfigurado, ocupantes: PuestoDeTramite[]): string[] {
    return ocupantes.filter((o) => (escalon.puestos ?? []).includes(o.puestoId)).map((o) => o.usuarioId);
  }

  /** A quién avisar de que el escalón le espera: puestos, personas y roles. */
  async cuentasDelEscalon(escalon: EscalonConfigurado, ocupantes: PuestoDeTramite[]): Promise<string[]> {
    const cuentas = new Set(this.ocupantesDelEscalon(escalon, ocupantes));
    if (escalon.roles.length) {
      const filas = await this.dataSource.query(
        `SELECT DISTINCT ur.id_user::text AS id
           FROM auth.user_roles ur JOIN auth.role r ON r.id = ur.id_rol
          WHERE r.code = ANY($1::text[]) AND COALESCE(ur.is_active, true)`,
        [escalon.roles],
      );
      filas.forEach((f: any) => cuentas.add(f.id));
    }
    if ((escalon.personas ?? []).length) {
      const filas = await this.dataSource.query(
        `SELECT id_user::text AS id FROM auth."user" WHERE is_active AND id_person::text = ANY($1::text[])`,
        [escalon.personas],
      );
      filas.forEach((f: any) => cuentas.add(f.id));
    }
    return [...cuentas];
  }
}
