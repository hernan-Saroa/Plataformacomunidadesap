/**
 * Servicio público de Infraestructura y Mantenimiento UMI.
 * Consume exclusivamente los endpoints @Public() expuestos a través del API Gateway
 * para permitir la radicación de solicitudes sin inicio de sesión.
 */

import { API_MODE, getApiGatewayBaseUrl, MICROSERVICE_URLS } from '../../config/environment';

export interface SedePublica {
  idSede: string;
  codigo: string;
  nombre: string;
  tipo: string;
  departamento?: string;
  municipio?: string;
  direccion?: string;
  isActivo: boolean;
  alcanceUmi?: boolean;
  bloques?: BloquePublico[];
}

export interface BloquePublico {
  idBloque: string;
  idSede?: string;
  codigo: string;
  nombre: string;
  pisos?: number;
  descripcion?: string;
  isActivo?: boolean;
  espacios?: EspacioPublico[];
}

export interface EspacioPublico {
  idEspacio: string;
  idBloque: string;
  codigo: string;
  nombre: string;
  tipo?: string;
  piso: number;
  estado?: string;
  isActivo?: boolean;
}

export interface CatalogoItemPublico {
  idCatalogo: number;
  catalogo: string;
  codigo: string;
  nombre: string;
  descripcion?: string;
  orden: number;
  isActivo: boolean;
  metadata?: Record<string, any>;
}

export interface DependenciaPublica {
  idDependencia: number;
  codDependencia: string;
  nomDependencia: string;
  idSede: number | null;
  sedeUmiId: string | null;
  sedeCodigo: string | null;
  sedeNombre?: string | null;
}

export interface CetapPublico {
  id: number | string;
  territorial_id: number | string;
  codigo?: string;
  nombre: string;
  tipo?: string;
  activo?: boolean;
  total_bloques: number;
  total_espacios: number;
}

export interface DireccionTerritorialPublica {
  id: number | string;
  codigo?: string;
  nombre: string;
  num_cetaps?: number;
  cetaps: CetapPublico[];
}

export interface EvidenciaPublicaSubida {
  idEvidencia: string;
  nombreOriginal: string;
  mimeType?: string;
  tamanoBytes?: number;
  urlPublica?: string;
  urlPresigned?: string;
}

export interface RadicarSolicitudPublicaPayload {
  solicitanteNombre: string;
  solicitanteEmail: string;
  website?: string;
  idSede?: string;
  idDireccionTerritorial?: number;
  idCetap?: number;
  ubicacionAdicionalTexto?: string;
  idEspacio?: string;
  nombreAreaSolicitante: string;
  piso: string;
  salon: string;
  ubicacionDetalle?: string;
  tipoMantenimiento: string;
  fechaProgramada?: string;
  tipoAtencion: 'FISICA' | 'TECNOLOGICA';
  prioridad?: string;
  idCategoria?: number;
  idSubcategoria?: number;
  descripcion: string;
  uploadedEvidenciaIds?: string[];
  esEmergenciaCritica?: boolean;
  esBienAsignadoFuncionario?: boolean;
  nombreFuncionarioBienAsignado?: string;
  placaInventarioBien?: string;
  soporteBienAsignadoUrl?: string;
}

export interface SolicitudPublicaRadicada {
  idSolicitud: string;
  consecutivo: string;
  estado: string;
  tipoAtencion: 'FISICA' | 'TECNOLOGICA' | string;
  areaResponsableActual: 'UMI' | 'TI' | string;
  tipoMantenimiento: string;
  prioridad: string;
  nombreAreaSolicitante?: string;
  solicitanteNombre: string;
  solicitanteEmail: string;
  piso?: string;
  salon?: string;
  descripcion: string;
  fechaRadicacion?: string;
  fechaLimiteAtencion?: string;
  esEmergenciaCritica?: boolean;
  origenRadicacion?: string;
}

export type NombreCatalogoInfra =
  | 'TIPO_MANTENIMIENTO'
  | 'PRIORIDAD'
  | 'TIPO_ATENCION'
  | 'ESTADO_SOLICITUD'
  | 'CATEGORIA_SERVICIO';

const getInfraBaseUrl = (): string => {
  if (API_MODE === 'direct') {
    return MICROSERVICE_URLS['gestion-infraestructura'].replace(/\/$/, '');
  }
  return `${getApiGatewayBaseUrl().replace(/\/$/, '')}/infraestructura/api/v1`;
};

export const infraestructuraPublicService = {
  async getCatalogo(nombre: NombreCatalogoInfra): Promise<CatalogoItemPublico[]> {
    try {
      const res = await fetch(`${getInfraBaseUrl()}/mantenimiento/catalogos/${encodeURIComponent(nombre)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn(`[infraestructuraPublicService] getCatalogo(${nombre}) falló:`, err);
      return [];
    }
  },

  async getDependenciasCatalogo(): Promise<DependenciaPublica[]> {
    try {
      const res = await fetch(`${getInfraBaseUrl()}/mantenimiento/catalogos/dependencias`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn('[infraestructuraPublicService] getDependenciasCatalogo falló:', err);
      return [];
    }
  },

  async getSedesAlcanceUMI(): Promise<SedePublica[]> {
    try {
      const res = await fetch(`${getInfraBaseUrl()}/sedes`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const todas: SedePublica[] = await res.json();
      if (!Array.isArray(todas)) return [];
      const conBandera = todas.filter((s) => s.isActivo && s.alcanceUmi === true);
      if (conBandera.length > 0) return conBandera;
      return todas.filter(
        (s) => s.isActivo && (s.tipo === 'SEDE_CENTRAL' || s.tipo === 'SEDE_ALTERNA'),
      );
    } catch (err) {
      console.warn('[infraestructuraPublicService] getSedesAlcanceUMI falló:', err);
      return [];
    }
  },

  async getTerritorialesConCetaps(): Promise<{
    sedesNivelCentral: SedePublica[];
    direccionesTerritoriales: DireccionTerritorialPublica[];
  }> {
    try {
      const res = await fetch(`${getInfraBaseUrl()}/sedes/territoriales-cetaps`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return {
        sedesNivelCentral: Array.isArray(data?.sedesNivelCentral) ? data.sedesNivelCentral : [],
        direccionesTerritoriales: Array.isArray(data?.direccionesTerritoriales)
          ? data.direccionesTerritoriales
          : [],
      };
    } catch (err) {
      console.warn('[infraestructuraPublicService] getTerritorialesConCetaps falló:', err);
      return { sedesNivelCentral: [], direccionesTerritoriales: [] };
    }
  },

  async getBloquesPorCetap(idCetap: number | string): Promise<BloquePublico[]> {
    try {
      const res = await fetch(
        `${getInfraBaseUrl()}/sedes/cetap/${encodeURIComponent(String(idCetap))}/bloques`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn(`[infraestructuraPublicService] getBloquesPorCetap(${idCetap}) falló:`, err);
      return [];
    }
  },

  async getEspaciosPorBloque(idBloque: string): Promise<EspacioPublico[]> {
    try {
      const q = new URLSearchParams({ idBloque });
      const res = await fetch(`${getInfraBaseUrl()}/espacios?${q.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn(`[infraestructuraPublicService] getEspaciosPorBloque(${idBloque}) falló:`, err);
      return [];
    }
  },

  async uploadEvidencia(
    file: File,
    opts?: { onProgress?: (porcentaje: number) => void; orden?: number; notas?: string },
  ): Promise<EvidenciaPublicaSubida> {
    return new Promise<EvidenciaPublicaSubida>((resolve, reject) => {
      const form = new FormData();
      form.append('file', file);
      if (opts?.orden != null) form.append('orden', String(opts.orden));
      if (opts?.notas) form.append('notas', opts.notas);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${getInfraBaseUrl()}/mantenimiento/publico/evidencias/upload`, true);
      if (opts?.onProgress && xhr.upload) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            opts.onProgress?.(Math.round((ev.loaded / ev.total) * 100));
          }
        };
      }
      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText) as EvidenciaPublicaSubida);
          } catch {
            reject(new Error('Respuesta inválida al subir evidencia'));
          }
        } else {
          let mensaje = `Error al subir evidencia (${xhr.status})`;
          try {
            const errorBody = JSON.parse(xhr.responseText);
            if (errorBody?.message) {
              mensaje = Array.isArray(errorBody.message)
                ? errorBody.message.join(', ')
                : String(errorBody.message);
            }
          } catch {
            // ignore
          }
          reject(new Error(mensaje));
        }
      };
      xhr.onerror = () => reject(new Error('Error de red al subir evidencia'));
      xhr.send(form);
    });
  },

  async radicarSolicitudPublica(
    payload: RadicarSolicitudPublicaPayload,
  ): Promise<SolicitudPublicaRadicada> {
    const res = await fetch(`${getInfraBaseUrl()}/mantenimiento/publico`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      let mensaje = 'No fue posible radicar la solicitud. Verifique los datos e intente nuevamente.';
      try {
        const errorBody = await res.json();
        if (errorBody?.message) {
          mensaje = Array.isArray(errorBody.message)
            ? errorBody.message.join(', ')
            : String(errorBody.message);
        }
      } catch {
        // ignore
      }
      throw new Error(mensaje);
    }

    return (await res.json()) as SolicitudPublicaRadicada;
  },

  async consultarCalificacionPublica(token: string): Promise<ResumenCalificacionPublica> {
    const res = await fetch(
      `${getInfraBaseUrl()}/mantenimiento/publico/calificacion?token=${encodeURIComponent(token)}`,
      { method: 'GET' },
    );

    if (!res.ok) {
      let mensaje = 'No fue posible validar el enlace de calificación.';
      try {
        const errorBody = await res.json();
        if (errorBody?.message) {
          mensaje = Array.isArray(errorBody.message)
            ? errorBody.message.join(', ')
            : String(errorBody.message);
        }
      } catch {
        // ignore
      }
      const err: any = new Error(mensaje);
      err.status = res.status;
      throw err;
    }

    return (await res.json()) as ResumenCalificacionPublica;
  },

  async registrarCalificacionPublica(payload: {
    token: string;
    calificacionServicio: 1 | 2 | 3 | 4 | 5;
    observacionesConformidad?: string;
  }): Promise<ResumenCalificacionPublica & { ok: boolean }> {
    const res = await fetch(`${getInfraBaseUrl()}/mantenimiento/publico/calificacion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      let mensaje = 'No fue posible registrar tu calificación. Intenta nuevamente.';
      try {
        const errorBody = await res.json();
        if (errorBody?.message) {
          mensaje = Array.isArray(errorBody.message)
            ? errorBody.message.join(', ')
            : String(errorBody.message);
        }
      } catch {
        // ignore
      }
      const err: any = new Error(mensaje);
      err.status = res.status;
      throw err;
    }

    return (await res.json()) as ResumenCalificacionPublica & { ok: boolean };
  },
};

export interface ResumenCalificacionPublica {
  estadoFormulario: 'DISPONIBLE' | 'YA_CALIFICADA' | 'NO_DISPONIBLE';
  puedeCalificar: boolean;
  solicitud: {
    consecutivo: string;
    estado: string;
    fechaRadicacion: string | null;
    fechaCierreTecnico: string | null;
    ubicacion: string;
    espacio: string | null;
    piso: string | null;
    descripcion: string;
    trabajoRealizado: string | null;
    responsableCierre: string | null;
    solicitanteNombre: string;
    calificacionServicio: 1 | 2 | 3 | 4 | 5 | null;
    fechaCalificacion: string | null;
    observacionesConformidad: string | null;
    resultadoConformidad: string | null;
  };
}
