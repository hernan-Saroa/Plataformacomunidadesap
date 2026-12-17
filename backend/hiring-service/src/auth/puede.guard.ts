import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  SetMetadata,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { isUUID } from 'class-validator';

import { Accion, Destino, esDestinoValido, puede } from './alcance';
import { AlcanceService } from './alcance.service';
import { getHiringAccess, normalizeRoles } from './hiring-access';
import { permisosDelUsuario } from './permisos';
import { PermisosService } from './permisos.service';
import { CadenaAprobacionService } from '../modules/cadena-aprobacion/cadena-aprobacion.service';

export const PUEDE_KEY = 'puede';

/** El destino lo trae la ruta: `procesos/:id/actividades/:numeral`. */
export interface DestinoDeRuta {
  param: string;
}

export interface OpcionesPuede {
  /**
   * Un permiso transversal que también abre el endpoint.
   *
   * Para las lecturas de datos de referencia que usa la pantalla de
   * configuración —el catálogo de actividades, los umbrales—: el administrador
   * del módulo no trabaja procesos y no tiene alcance, pero tiene que poder
   * leer lo que configura.
   */
  oPermiso?: string;
  /**
   * También deja pasar al escalón que está revisando la actividad, si su
   * cadena le permite corregir eso mientras revisa (149): suele tener el
   * permiso de aprobar y no el de editar. El servicio sigue exigiendo que
   * abra la corrección con su nota.
   */
  oQuienCorrige?: 'DOCUMENTOS' | 'DATOS';
}

interface Exigencia {
  /** Una acción, o varias si cualquiera de ellas basta. */
  accion: Accion | Accion[];
  destino?: Destino | DestinoDeRuta;
  opciones?: OpcionesPuede;
}

/**
 * Restringe un endpoint a quien pueda hacer esa acción en ese lugar.
 *
 *   @Puede('editar', '4.2')                    un punto fijo
 *   @Puede('editar', { param: 'numeral' })     el punto viene en la ruta
 *   @Puede('decidir', 'INC.2')                 un trámite sin numeral
 *   @Puede('ver', 'TODO')                      todo el módulo (auditoría)
 *   @Puede('ver')                              en alguna parte (referencias)
 *   @Puede(['editar', 'decidir'], '8.1')       cualquiera de las dos basta
 *
 * Varias acciones son para el endpoint que dos actores usan con papeles
 * distintos —firmar el contrato como gestor o como ordenador—: el guard deja
 * pasar a los dos y el service decide qué puede hacer cada uno.
 * Aplica su propio guard: no hace falta `@UseGuards` al lado.
 */
export const Puede = (
  accion: Accion | Accion[],
  destino?: Destino | DestinoDeRuta,
  opciones?: OpcionesPuede,
) =>
  applyDecorators(
    SetMetadata(PUEDE_KEY, { accion, destino, opciones } satisfies Exigencia),
    UseGuards(PuedeGuard),
  );

/**
 * Deja pasar a quien tenga la acción con un alcance que cubra el destino.
 *
 * Qué procesos alcanza el usuario no se decide aquí: eso sigue siendo de la
 * participación y de `proceso.view-all`, en los services. Tampoco las reglas
 * de negocio —no aprobar lo que uno mismo envió, pertenecer al comité—, que
 * siguen donde estaban. Este guard responde solo «¿esta clase de usuario puede
 * hacer esto en este punto?».
 */
@Injectable()
export class PuedeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly alcanceService: AlcanceService,
    private readonly permisosService: PermisosService,
    /** Solo donde el módulo la provee: las rutas con `oQuienCorrige`. */
    @Optional() private readonly cadenas?: CadenaAprobacionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const exigencia = this.reflector.getAllAndOverride<Exigencia | undefined>(PUEDE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!exigencia) return true;

    const request = context.switchToHttp().getRequest();
    const { user } = request;
    if (!user) throw new ForbiddenException('Tu sesión no está activa: vuelve a iniciar sesión');

    const destino = this.resolverDestino(exigencia.destino, request);
    const roles = normalizeRoles(user.roles ?? user.role);

    const alcances = await this.alcanceService.deRoles(roles);
    const acciones = Array.isArray(exigencia.accion) ? exigencia.accion : [exigencia.accion];
    const conPermiso = acciones.filter((accion) => puede(alcances, accion, destino));
    if (conPermiso.length) {
      try {
        await this.exigirQueLaHaga(conPermiso, destino, request, roles);
      } catch (e) {
        // No la hace en este proceso, pero es el escalón que la corrige (149).
        if (await this.laCorrige(exigencia, destino, request)) return true;
        throw e;
      }
      return true;
    }

    if (await this.laCorrige(exigencia, destino, request)) return true;

    const alternativo = exigencia.opciones?.oPermiso;
    if (alternativo) {
      if (permisosDelUsuario(user).includes(alternativo)) return true;
      if (await this.permisosService.alguno(roles, [alternativo])) return true;
    }

    const que = acciones.join(' o ');
    throw new ForbiddenException(
      destino
        ? `No tienes permiso para ${que} en ${destino}`
        : `No tienes permiso para ${que} en este módulo`,
    );
  }

  /**
   * Si la actividad tiene regla «quién la hace» (109), editarla en un proceso
   * es solo de quien la regla dice: el ocupante del puesto o las personas
   * nombradas. Solo cuando entra por editar: quien entra por decidir o aprobar
   * hace otra cosa en el mismo endpoint, y esa la sigue cuidando el service.
   */
  private async exigirQueLaHaga(conPermiso: Accion[], destino: Destino | undefined, request: any, roles: string[]) {
    if (conPermiso.some((a) => a !== 'editar')) return;
    const procesoId = request.params?.id;
    if (!destino || !/^\d{1,2}\.\d{1,2}$/.test(destino) || typeof procesoId !== 'string' || !isUUID(procesoId)) {
      return;
    }
    const { motivo, responsable, puesto } = await this.alcanceService.quienHace(
      getHiringAccess(request),
      procesoId,
      destino,
      'editar',
    );
    if (motivo === 'SIN_ASIGNAR') {
      throw new ForbiddenException(
        `La ${destino} la hace quien ocupe el puesto ${puesto} y en este proceso todavía no hay nadie: se asigna en la 3.3`,
      );
    }
    if (motivo === 'NO_ES_TUYO') {
      throw new ForbiddenException(
        responsable
          ? `La ${destino} la hace ${responsable.nombre}${puesto ? ` (${puesto})` : ''}`
          : `La ${destino} la hacen solo las personas que nombra Configuración`,
      );
    }
  }

  /** Si quien llama es el escalón que corrige la actividad mientras la revisa (149). */
  private async laCorrige(exigencia: Exigencia, destino: Destino | undefined, request: any): Promise<boolean> {
    const que = exigencia.opciones?.oQuienCorrige;
    const procesoId = request.params?.id;
    if (!que || !this.cadenas || !destino || typeof procesoId !== 'string' || !isUUID(procesoId)) return false;
    if (!/^\d{1,2}\.\d{1,2}(\.\d{1,2})?$/.test(destino)) return false;
    return this.cadenas.puedeCorregir(procesoId, destino, getHiringAccess(request), que);
  }

  private resolverDestino(
    destino: Destino | DestinoDeRuta | undefined,
    request: any,
  ): Destino | undefined {
    if (destino === undefined) return undefined;
    if (typeof destino === 'string') return destino;

    const valor = request.params?.[destino.param];
    // Un numeral que no se entiende se niega aquí y no se deja llegar a
    // `cubre`: así el mensaje dice qué estaba mal en vez de un 403 genérico.
    if (typeof valor !== 'string' || !esDestinoValido(valor)) {
      throw new ForbiddenException(`«${valor ?? ''}» no es una actividad, etapa ni trámite del módulo: revisa el enlace`);
    }
    return valor;
  }
}
