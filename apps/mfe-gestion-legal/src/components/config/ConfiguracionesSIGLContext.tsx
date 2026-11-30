/**
 * ConfiguracionesSIGLContext - Context API para Configuraciones Centralizadas
 * Gestiona estados, columnas y configuraciones de todos los módulos de Gestión Legal
 * IMPACTO EN TODO EL SISTEMA: Todos los tableros Kanban leen desde aquí
 */

import { createContext, useContext, useState, useRef, ReactNode, useEffect } from 'react';
import { toast } from 'sonner';
import { legalService, ocService } from '../../../../services/api/legal.service';
import { expedienteConfigService } from '../../services/api/expediente-config.service';
import { validarEntesControlPM } from './entesControlPM';

// ============ TIPOS ============

export interface EstadoKanban {
  id: string;
  nombre: string;
  color: string;
  orden: number;
  activo: boolean;
  aprobacionTipo?: 'ninguno' | 'rol' | 'usuario';
  aprobacionRol?: string;
  aprobacionUsuario?: string;
}

export interface ConfiguracionTiempo {
  id: string;
  tipo: string;
  dias: number;
  alertaDias: number;
  activo: boolean;
}

export interface TipoProcesoJudicial {
  id: string;
  nombre: string;
  descripcion: string;
  plazo: number;
  alertaDias: number;
  activo: boolean;
  rolAsociado?: string;
  horaEspecial?: string;
  camposObligatorios?: Record<string, boolean>;
  camposVisibles?: Record<string, boolean>;
  camposAdicionalesConfig?: Array<{
    id: string;
    nombre: string;
    tipo: 'texto' | 'numero' | 'fecha' | 'booleano' | 'alfanumerico' | 'unico' | 'documento' | 'opciones-multiple' | 'lista';
    obligatorio: boolean;
    paso: number;
    tiposDocumento?: string[];
    opciones?: string[];
  }>;
  unidadTermino?: 'dias' | 'horas' | 'Dias Habiles' | 'Dias Calendario' | 'Horas' | 'Ambos';
  estados?: EstadoKanban[];
}

export interface TipoAuto {
  id: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

export interface EjeEstrategico {
  id: string;
  nombre: string;
  icono: string;
  descripcion: string;
  color: string;
  activo: boolean;
  orden: number;
}

export interface TipoIndicador {
  id: string;
  nombre: string;
  icono: string;
  descripcion: string;
  color: string;
  activo: boolean;
  orden: number;
}

export interface TipoRequerimiento {
  id: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
  orden: number;
}

export interface TipoActuacion {
  id: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
  orden: number;
}

export interface MedioControl {
  id: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
  orden: number;
}

export interface TipoExcepcionProcesal {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  activo: boolean;
  orden: number;
}

export interface CausalEspecifica {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  activo: boolean;
  orden: number;
}

export interface OrganismoControl {
  id: string;
  nombre: string;
  descripcion: string;
  correos: string[];
  activo: boolean;
}

// Destinatarios configurables para el módulo de Términos e Informes
export interface DestinatarioInforme {
  id: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

// Entes solicitantes configurables para el módulo de Términos e Informes
export interface EnteSolicitanteInforme {
  id: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

// Tipos de fuente normativa configurables para el módulo de Términos e Informes
export interface TipoFuenteNormativa {
  id: string;
  nombre: string;
  descripcion: string;
  activo: boolean;
}

// Roles cuyos usuarios pueden ser "Responsable" de un término/informe. Cada entrada es la
// clave del rol: su `code` (o su `id` si no tiene code). Es una lista de claves y no de
// usuarios a propósito: cualquier usuario activo que reciba uno de estos roles aparece solo.
export type ClaveRolResponsableTermino = string;

// Roles de Gestión Legal cuyos usuarios activos pueden ser "Responsable del Indicador"
// en Plan de Acción (Configuración → Plan de Acción).
export type ClaveRolResponsableIndicador = string;

// Entes de control dedicados para Planes de Mejoramiento
export interface EnteControlPM {
  id: string;
  nombre: string;
  descripcion: string;
  icono: string;
  color: string;
  activo: boolean;
}

// Categorías de Documentos Configurables
export interface CategoriaDocumento {
  id: string;
  nombre: string;
  icono: string;
  color: string;
  activo: boolean;
  orden: number;
}

export interface Dependencia {
  id: string;
  nombre: string;
  activo: boolean;
}

export interface ConfiguracionModulo {
  id: string;
  nombre: string;
  estados: EstadoKanban[];
  tiempos: ConfiguracionTiempo[];
  tiposProcesos?: TipoProcesoJudicial[];
  tiposAutos?: TipoAuto[];
  tiposActuaciones?: TipoActuacion[];
  mediosControl?: MedioControl[];
  tiposExcepcionesProcesal?: TipoExcepcionProcesal[];
  causalesEspecificas?: CausalEspecifica[];
  dependencias?: Dependencia[];
}

// ============ DATOS DE CASOS POR ESTADO ============
// ⚠️ TODO: Implementar conteo dinámico desde API en lugar de datos estáticos
// Por ahora, inicializamos en 0 y esperamos que se actualice dinámicamente
// Los IDs deben coincidir con los estados definidos en configuracionesIniciales
export const casosPorEstado: Record<string, Record<string, number>> = {
  'defensa-judicial': {
    'NOTIFICADA': 0,
    'CONTESTACIÓN': 0,
    'PROBATORIA': 0,
    'ALEGATOS': 0,
    'SENTENCIA': 0,
    'APELACIÓN': 0,
    'CUMPLIMIENTO': 0,
  },
  'juzgamiento': {
    'E1_AVOCAMIENTO': 0,
    'E2_DESCARGOS': 0,
    'E3_PRUEBAS': 0,
    'E4_ALEGATOS': 0,
    'E5_FALLO_1I': 0,
    'E6_APELACIÓN': 0,
    'E7_FALLO_2I': 0,
  },
  'asesoria-juridica': {
    'en_radicacion': 0,
    'asignado': 0,
    'en_analisis': 0,
    'en_revision': 0,
    'pendiente_revision_jefe': 0,
    'devuelta_por_jefe': 0,
    'respondido': 0,
  },
};

// ============ CONFIGURACIONES INICIALES ============

const configuracionesIniciales: ConfiguracionModulo[] = [
  {
    id: 'defensa-judicial',
    nombre: 'Defensa Judicial',
    estados: [
      { id: 'NOTIFICADA', nombre: 'Notificada', color: '#3B82F6', orden: 1, activo: true },
      { id: 'CONTESTACIÓN', nombre: 'Contestación', color: '#8B5CF6', orden: 2, activo: true },
      { id: 'PROBATORIA', nombre: 'Probatoria', color: '#06B6D4', orden: 3, activo: true },
      { id: 'ALEGATOS', nombre: 'Alegatos', color: '#EC4899', orden: 4, activo: true },
      { id: 'SENTENCIA', nombre: 'Sentencia', color: '#10B981', orden: 5, activo: true },
      { id: 'APELACIÓN', nombre: 'Apelación', color: '#F59E0B', orden: 6, activo: true },
      { id: 'FALLO_2A_INSTANCIA', nombre: 'Fallo 2ª Instancia', color: '#EF4444', orden: 7, activo: true },
      { id: 'CUMPLIMIENTO', nombre: 'Cumplimiento', color: '#6B7280', orden: 8, activo: true },
    ],
    tiempos: [
      { id: 'estudio-inicial', tipo: 'Estudio Inicial', dias: 5, alertaDias: 2, activo: true },
      { id: 'contestacion-demanda', tipo: 'Contestación Demanda', dias: 30, alertaDias: 7, activo: true },
      { id: 'presentacion-pruebas', tipo: 'Presentación Pruebas', dias: 20, alertaDias: 5, activo: true },
      { id: 'alegatos-conclusion', tipo: 'Alegatos de Conclusión', dias: 15, alertaDias: 3, activo: true },
    ],
    tiposProcesos: [
      { id: 'reparacion-directa', nombre: 'Reparación Directa', descripcion: 'Acción para obtener indemnización de perjuicios causados por hecho, omisión, operación administrativa u ocupación temporal o permanente de inmueble.', plazo: 30, alertaDias: 7, activo: true },
      { id: 'nulidad-restablecimiento', nombre: 'Nulidad y Restablecimiento del Derecho', descripcion: 'Acción para declarar la nulidad de un acto administrativo y restablecer el derecho afectado.', plazo: 20, alertaDias: 5, activo: true },
      { id: 'accion-grupo', nombre: 'Acción de Grupo', descripcion: 'Acción interpuesta por un grupo de personas para obtener el reconocimiento y pago de indemnización de perjuicios.', plazo: 40, alertaDias: 10, activo: true },
      { id: 'accion-popular', nombre: 'Acción Popular', descripcion: 'Acción para la protección de los derechos e intereses colectivos.', plazo: 25, alertaDias: 5, activo: true },
      { id: 'controversias-contractuales', nombre: 'Controversias Contractuales', descripcion: 'Acción para resolver controversias surgidas de contratos estatales.', plazo: 35, alertaDias: 7, activo: true },
      { id: 'tutela', nombre: 'Tutela', descripcion: 'Acción para la protección inmediata de derechos fundamentales.', plazo: 10, alertaDias: 2, activo: true, camposAdicionalesConfig: [
        {
          id: 'derecho-fundamental-principal',
          nombre: 'Derecho Fundamental Principal',
          tipo: 'lista' as const,
          obligatorio: true,
          paso: 7,
          opciones: [
            'Derecho a la vida',
            'Prohibición de desaparición forzada, torturas, tratos crueles, inhumanos o degradantes',
            'Prohibición de la esclavitud, servidumbre y trata de seres humanos',
            'Derecho a la igualdad y no discriminación',
            'Reconocimiento de la personalidad jurídica',
            'Derecho a la intimidad personal y familiar, buen nombre y habeas data',
            'Libre desarrollo de la personalidad',
            'Derecho a la honra',
            'Libertad de conciencia',
            'Libertad de cultos',
            'Libertad de expresión, información y rectificación',
            'Libertad de circulación y residencia',
            'Libertad de escoger profesión u oficio',
            'Libertad de enseñanza, aprendizaje, investigación y cátedra',
            'Libertad personal (no ser molestado en su persona o familia)',
            'Debido proceso y derecho de defensa',
            'Habeas corpus',
            'Doble instancia',
            'No autoincriminación',
            'Prohibición de penas de destierro, prisión perpetua y confiscación',
            'Derecho a la paz',
            'Derecho de petición',
            'Derecho al trabajo',
            'Derecho de reunión y manifestación pública',
            'Derecho de libre asociación',
            'Derecho de sindicalización',
            'Derechos políticos y de participación',
            'Otro'
          ]
        },
        {
          id: 'otros-derechos-vulnerados',
          nombre: 'Otros Derechos que Pueden ser Vulnerados',
          tipo: 'opciones-multiple' as const,
          obligatorio: false,
          paso: 7,
          opciones: [
            'Derecho a la vida',
            'Prohibición de desaparición forzada, torturas, tratos crueles, inhumanos o degradantes',
            'Prohibición de la esclavitud, servidumbre y trata de seres humanos',
            'Derecho a la igualdad y no discriminación',
            'Reconocimiento de la personalidad jurídica',
            'Derecho a la intimidad personal y familiar, buen nombre y habeas data',
            'Libre desarrollo de la personalidad',
            'Derecho a la honra',
            'Libertad de conciencia',
            'Libertad de cultos',
            'Libertad de expresión, información y rectificación',
            'Libertad de circulación y residencia',
            'Libertad de escoger profesión u oficio',
            'Libertad de enseñanza, aprendizaje, investigación y cátedra',
            'Libertad personal (no ser molestado en su persona o familia)',
            'Debido proceso y derecho de defensa',
            'Habeas corpus',
            'Doble instancia',
            'No autoincriminación',
            'Prohibición de penas de destierro, prisión perpetua y confiscación',
            'Derecho a la paz',
            'Derecho de petición',
            'Derecho al trabajo',
            'Derecho de reunión y manifestación pública',
            'Derecho de libre asociación',
            'Derecho de sindicalización',
            'Derechos políticos y de participación',
            'Otro'
          ]
        }
      ] },
      { id: 'proceso-ejecutivo', nombre: 'Proceso Ejecutivo', descripcion: 'Proceso para el cobro de obligaciones claras, expresas y exigibles.', plazo: 20, alertaDias: 5, activo: true },
      { id: 'proceso-penal', nombre: 'Proceso Penal', descripcion: 'Proceso de naturaleza penal relacionado con la entidad, incluyendo delitos contra la administración pública y/o conductas que afecten el patrimonio público.', plazo: 30, alertaDias: 7, activo: true, camposAdicionalesConfig: [{ id: 'clasificacion-penal', nombre: 'Clasificación Penal', tipo: 'opciones-multiple' as const, obligatorio: true, paso: 1, opciones: ['Delitos contra la Administración Pública', 'Conductas que afectan el Patrimonio Público', 'Otros'] }] },
      { id: 'otro', nombre: 'Otro', descripcion: 'Otros tipos de procesos judiciales no categorizados.', plazo: 15, alertaDias: 3, activo: true },
    ],
    tiposAutos: [
      { id: 'auto-admisorio', nombre: 'Auto Admisorio', descripcion: 'Auto que admite la demanda y ordena correr traslado al demandado', activo: true },
      { id: 'auto-pruebas', nombre: 'Auto de Pruebas', descripcion: 'Auto que decreta o niega las pruebas solicitadas por las partes', activo: true },
      { id: 'auto-traslado', nombre: 'Auto de Traslado', descripcion: 'Auto que ordena dar traslado a la parte contraria', activo: true },
      { id: 'auto-archivo', nombre: 'Auto de Archivo', descripcion: 'Auto que ordena el archivo del proceso', activo: true },
      { id: 'auto-nulidad', nombre: 'Auto de Nulidad', descripcion: 'Auto que declara la nulidad de actuaciones procesales', activo: true },
      { id: 'auto-correccion', nombre: 'Auto de Corrección', descripcion: 'Auto que corrige errores aritméticos o de transcripción', activo: true },
      { id: 'auto-interlocutorio', nombre: 'Auto Interlocutorio', descripcion: 'Auto que resuelve incidentes o cuestiones de trámite', activo: true },
      { id: 'auto-sustanciacion', nombre: 'Auto de Sustanciación', descripcion: 'Auto que impulsa el proceso y ordena trámites', activo: true },
    ],
    tiposActuaciones: [
      { id: 'aporte-pruebas', nombre: 'Aporte de Pruebas', descripcion: 'Presentación de pruebas documentales o testimoniales.', activo: true, orden: 1 },
      { id: 'contestacion', nombre: 'Contestación', descripcion: 'Contestación a requerimientos o demandas.', activo: true, orden: 2 },
      { id: 'asignacion', nombre: 'Asignación', descripcion: 'Asignación de roles o expedientes.', activo: true, orden: 3 },
      { id: 'auto-interlocutorio', nombre: 'Auto Interlocutorio', descripcion: 'Decisión sobre cuestiones de trámite.', activo: true, orden: 4 },
      { id: 'sentencia', nombre: 'Sentencia', descripcion: 'Decisión final del proceso.', activo: true, orden: 5 },
      { id: 'traslado', nombre: 'Traslado', descripcion: 'Comunicación de documentos a otra parte.', activo: true, orden: 6 },
      { id: 'notificacion', nombre: 'Notificación', descripcion: 'Comunicación formal de un acto.', activo: true, orden: 7 },
      { id: 'recurso', nombre: 'Recurso', descripcion: 'Interposición de recurso legal.', activo: true, orden: 8 },
      { id: 'memorial', nombre: 'Memorial', descripcion: 'Escrito presentado por las partes.', activo: true, orden: 9 },
      { id: 'audiencia', nombre: 'Audiencia', descripcion: 'Diligencia oral y pública.', activo: true, orden: 10 },
      { id: 'inspeccion-judicial', nombre: 'Inspección Judicial', descripcion: 'Revisión directa por parte del juez.', activo: true, orden: 11 },
      { id: 'prueba-testimonial', nombre: 'Prueba Testimonial', descripcion: 'Declaración de testigos.', activo: true, orden: 12 },
      { id: 'diligencia', nombre: 'Diligencia', descripcion: 'Actuación procedimental diversa.', activo: true, orden: 13 },
      { id: 'otro', nombre: 'Otro', descripcion: 'Otras actuaciones no categorizadas.', activo: true, orden: 14 }
    ],
    mediosControl: [
      { id: 'reparacion-directa', nombre: 'Reparación Directa', descripcion: 'Acción para obtener indemnización por daño antijurídico', activo: true, orden: 1 },
      { id: 'nulidad-restablecimiento', nombre: 'Nulidad y Restablecimiento', descripcion: 'Acción contra actos administrativos', activo: true, orden: 2 },
      { id: 'accion-grupo', nombre: 'Acción de Grupo', descripcion: 'Acción para protección de derechos colectivos de grupos', activo: true, orden: 3 },
      { id: 'accion-popular', nombre: 'Acción Popular', descripcion: 'Acción para protección de derechos e intereses colectivos', activo: true, orden: 4 },
      { id: 'controversias-contractuales', nombre: 'Controversias Contractuales', descripcion: 'Acción para resolver controversias de contratos estatales', activo: true, orden: 5 },
      { id: 'tutela', nombre: 'Tutela', descripcion: 'Acción para protección inmediata de derechos fundamentales', activo: true, orden: 6 },
      { id: 'otro', nombre: 'Otro', descripcion: 'Otros medios de control no categorizados', activo: true, orden: 7 },
    ],
    dependencias: [
      { id: 'legal', nombre: 'Legal', activo: true },
    ],
  },
  {
    id: 'juzgamiento',
    nombre: 'Juzgamiento Disciplinario',
    estados: [
      { id: 'E1_AVOCAMIENTO', nombre: 'Avocamiento', color: '#3B82F6', orden: 1, activo: true },
      { id: 'E2_DESCARGOS', nombre: 'Descargos', color: '#8B5CF6', orden: 2, activo: true },
      { id: 'E3_PRUEBAS', nombre: 'Pruebas', color: '#06B6D4', orden: 3, activo: true },
      { id: 'E4_ALEGATOS', nombre: 'Alegatos', color: '#EC4899', orden: 4, activo: true },
      { id: 'E5_FALLO_1I', nombre: 'Fallo 1ª Instancia', color: '#10B981', orden: 5, activo: true },
      { id: 'E6_APELACIÓN', nombre: 'Apelación', color: '#F59E0B', orden: 6, activo: true },
      { id: 'E7_FALLO_2I', nombre: 'Fallo 2ª Instancia', color: '#6B7280', orden: 7, activo: true },
    ],
    tiempos: [
      { id: 'indagacion-preliminar', tipo: 'Indagación Preliminar', dias: 6, alertaDias: 2, activo: true },
      { id: 'descargos-investigado', tipo: 'Descargos Investigado', dias: 10, alertaDias: 3, activo: true },
      { id: 'fallo-primera-instancia', tipo: 'Fallo Primera Instancia', dias: 30, alertaDias: 7, activo: true },
    ],
    tiposActuaciones: [
      { id: 'auto-apertura', nombre: 'Auto de Apertura', descripcion: 'Auto que da inicio formal a la investigación disciplinaria', activo: true, orden: 1 },
      { id: 'notificacion', nombre: 'Notificación', descripcion: 'Comunicación oficial de actuaciones procesales al investigado', activo: true, orden: 2 },
      { id: 'solicitud-informes', nombre: 'Solicitud de Informes', descripcion: 'Requerimiento de información a dependencias o terceros', activo: true, orden: 3 },
      { id: 'recepcion-pruebas', nombre: 'Recepción de Pruebas', descripcion: 'Incorporación de elementos probatorios al expediente', activo: true, orden: 4 },
      { id: 'auto-descargos', nombre: 'Auto de Descargos', descripcion: 'Auto que otorga traslado al investigado para presentar descargos', activo: true, orden: 5 },
      { id: 'audiencia', nombre: 'Audiencia', descripcion: 'Diligencia procesal para práctica de pruebas o alegatos', activo: true, orden: 6 },
      { id: 'auto-practica-pruebas', nombre: 'Auto de Práctica de Pruebas', descripcion: 'Auto que ordena la práctica de pruebas solicitadas', activo: true, orden: 7 },
      { id: 'alegatos-conclusion', nombre: 'Alegatos de Conclusión', descripcion: 'Presentación de argumentos finales antes del fallo', activo: true, orden: 8 },
      { id: 'auto-cierre', nombre: 'Auto de Cierre', descripcion: 'Auto que cierra la etapa probatoria', activo: true, orden: 9 },
      { id: 'fallo-primera-instancia', nombre: 'Fallo de Primera Instancia', descripcion: 'Decisión de fondo que resuelve el proceso disciplinario', activo: true, orden: 10 },
      { id: 'recurso-apelacion', nombre: 'Recurso de Apelación', descripcion: 'Impugnación del fallo de primera instancia', activo: true, orden: 11 },
      { id: 'fallo-segunda-instancia', nombre: 'Fallo de Segunda Instancia', descripcion: 'Decisión que resuelve el recurso de apelación', activo: true, orden: 12 },
      { id: 'archivo-proceso', nombre: 'Archivo del Proceso', descripcion: 'Actuación que ordena el archivo definitivo del expediente', activo: true, orden: 13 },
      { id: 'otro', nombre: 'Otro', descripcion: 'Otras actuaciones procesales no categorizadas', activo: true, orden: 14 },
    ],
    tiposExcepcionesProcesal: [
      { id: 'prescripcion', nombre: 'Prescripción', descripcion: 'Pérdida ejecutoria o derecho legal para juzgar', icono: '📋', activo: true, orden: 1 },
      { id: 'otra-excepcion', nombre: 'Otra Excepción Previa', descripcion: 'Según el Código General del Proceso', icono: '📄', activo: true, orden: 2 },
    ],
    causalesEspecificas: [
      { id: 'impedimento', nombre: 'Impedimento', descripcion: 'Si existe relación de afinidad', icono: '🚫', activo: true, orden: 1 },
      { id: 'falta-competencia', nombre: 'Falta de Competencia', descripcion: 'El funcionario no tiene competencia para conocer el asunto', icono: '⚖️', activo: true, orden: 2 },
      { id: 'falta-jurisdiccion', nombre: 'Falta de Jurisdicción', descripcion: 'El asunto no corresponde a la jurisdicción disciplinaria', icono: '🏛️', activo: true, orden: 3 },
      { id: 'caducidad', nombre: 'Caducidad', descripcion: 'Término perentorio para iniciar el proceso', icono: '⏰', activo: true, orden: 4 },
      { id: 'cosa-juzgada', nombre: 'Cosa Juzgada', descripcion: 'Ya existe una decisión en firme sobre el mismo asunto', icono: '✓', activo: true, orden: 5 },
      { id: 'indebida-representacion', nombre: 'Indebida Representación', descripcion: 'Problemas con la representación legal', icono: '👤', activo: true, orden: 6 },
      { id: 'otra', nombre: 'Otra', descripcion: 'Otras causales específicas', icono: '📝', activo: true, orden: 7 },
    ],
  },
  {
    id: 'asesoria-juridica',
    nombre: 'Asesoría Jurídica',
    estados: [
      { id: 'en_radicacion', nombre: 'Radicada', color: '#3B82F6', orden: 1, activo: true },
      { id: 'asignado', nombre: 'Asignado', color: '#8B5CF6', orden: 2, activo: true },
      { id: 'en_analisis', nombre: 'En Análisis', color: '#06B6D4', orden: 3, activo: true },
      { id: 'en_revision', nombre: 'En Revisión', color: '#F59E0B', orden: 4, activo: true },
      { id: 'pendiente_revision_jefe', nombre: 'Pendiente Revisión Jefe', color: '#8B5CF6', orden: 5, activo: true },
      { id: 'devuelta_por_jefe', nombre: 'Devuelta por Jefe', color: '#EF4444', orden: 6, activo: true },
      { id: 'respondido', nombre: 'Respondido', color: '#10B981', orden: 7, activo: true },
    ],
    tiempos: [
      { id: 'analisis-inicial', tipo: 'Análisis Inicial', dias: 3, alertaDias: 1, activo: true },
      { id: 'emision-concepto', tipo: 'Emisión Concepto', dias: 10, alertaDias: 3, activo: true },
      { id: 'revision-superior', tipo: 'Revisión Superior', dias: 5, alertaDias: 2, activo: true },
    ],
  },
];

// ============ EJES ESTRATÉGICOS INICIALES ============

const ejesEstrategicosIniciales: EjeEstrategico[] = [
  {
    id: 'GESTION_INSTITUCIONAL',
    nombre: 'Gestión Institucional',
    icono: '🏛️',
    descripcion: 'Procesos y acciones relacionadas con la administración y gestión institucional',
    color: '#003DA5',
    activo: true,
    orden: 1
  },
  {
    id: 'TALENTO_HUMANO',
    nombre: 'Talento Humano',
    icono: '👥',
    descripcion: 'Desarrollo, bienestar y gestión del talento humano',
    color: '#2962FF',
    activo: true,
    orden: 2
  },
  {
    id: 'TRANSPARENCIA',
    nombre: 'Transparencia',
    icono: '🔍',
    descripcion: 'Transparencia, acceso a la información y rendición de cuentas',
    color: '#10B981',
    activo: true,
    orden: 3
  },
  {
    id: 'TECNOLOGIA',
    nombre: 'Tecnología',
    icono: '💻',
    descripcion: 'Innovación tecnológica y transformación digital',
    color: '#7C3AED',
    activo: true,
    orden: 4
  }
];

// ============ TIPOS DE INDICADORES INICIALES ============

const tiposIndicadoresIniciales: TipoIndicador[] = [
  {
    id: 'EFICACIA',
    nombre: 'Eficacia',
    icono: '🎯',
    descripcion: 'Mide el grado de cumplimiento de los objetivos planteados',
    color: '#10B981',
    activo: true,
    orden: 1
  },
  {
    id: 'EFICIENCIA',
    nombre: 'Eficiencia',
    icono: '⚡',
    descripcion: 'Mide la relación entre los resultados obtenidos y los recursos utilizados',
    color: '#2962FF',
    activo: true,
    orden: 2
  },
  {
    id: 'EFECTIVIDAD',
    nombre: 'Efectividad',
    icono: '✅',
    descripcion: 'Mide el impacto o efecto de las acciones sobre la población objetivo',
    color: '#7C3AED',
    activo: true,
    orden: 3
  },
  {
    id: 'CALIDAD',
    nombre: 'Calidad',
    icono: '⭐',
    descripcion: 'Mide los atributos, propiedades o características de los servicios',
    color: '#F59E0B',
    activo: true,
    orden: 4
  }
];

// ============ TIPOS DE REQUERIMIENTOS INICIALES ============

const tiposRequerimientosIniciales: TipoRequerimiento[] = [
  {
    id: 'DOCUMENTOS',
    nombre: 'Documentos',
    descripcion: 'Requerimientos relacionados con la entrega de documentos',
    activo: true,
    orden: 1
  },
  {
    id: 'INFORMES',
    nombre: 'Informes',
    descripcion: 'Requerimientos relacionados con la entrega de informes',
    activo: true,
    orden: 2
  },
  {
    id: 'CERTIFICADOS',
    nombre: 'Certificados',
    descripcion: 'Requerimientos relacionados con la entrega de certificados',
    activo: true,
    orden: 3
  },
  {
    id: 'OTROS',
    nombre: 'Otros',
    descripcion: 'Otros tipos de requerimientos',
    activo: true,
    orden: 4
  }
];

// ============ ORGANISMOS DE CONTROL INICIALES ============

const organismosControlIniciales: OrganismoControl[] = [
  {
    id: 'CONTRALORIA',
    nombre: 'Contraloría General de la República',
    descripcion: 'Máximo órgano de control fiscal del Estado',
    correos: [],
    activo: true
  },
  {
    id: 'PROCURADURIA',
    nombre: 'Procuraduría General de la Nación',
    descripcion: 'Entidad encargada de investigar, sancionar, intervenir y prevenir las irregularidades cometidas por los gobernantes, los funcionarios públicos, los particulares que ejercen funciones públicas y las agencias del Estado',
    correos: [],
    activo: true
  },
  {
    id: 'FISCALIA',
    nombre: 'Fiscalía General de la Nación',
    descripcion: 'Entidad de la rama judicial del poder público con plena autonomía administrativa y presupuestal',
    correos: [],
    activo: true
  },
  {
    id: 'PERSONERIA',
    nombre: 'Personería Distrital',
    descripcion: 'Órgano de control del Distrito Capital',
    correos: [],
    activo: true
  },
  {
    id: 'DEFENSORIA',
    nombre: 'Defensoría del Pueblo',
    descripcion: 'Institución del Estado encargada de velar por la promoción, el ejercicio y la divulgación de los derechos humanos',
    correos: [],
    activo: true
  }
];

// ============ DESTINATARIOS DE INFORMES INICIALES ============

const destinatariosInformeIniciales: DestinatarioInforme[] = [
  {
    id: 'OFICINA_PLANEACION',
    nombre: 'Oficina de Planeación',
    descripcion: 'Oficina Asesora de Planeación de la entidad',
    activo: true
  },
  {
    id: 'CONTRALORIA',
    nombre: 'Contraloría General de la República',
    descripcion: 'Máximo órgano de control fiscal del Estado',
    activo: true
  },
  {
    id: 'PROCURADURIA',
    nombre: 'Procuraduría General de la Nación',
    descripcion: 'Entidad encargada de investigar, sancionar, intervenir y prevenir las irregularidades cometidas por los gobernantes, los funcionarios públicos y los particulares que ejercen funciones públicas',
    activo: true
  },
  {
    id: 'CONTROL_INTERNO',
    nombre: 'Oficina de Control Interno',
    descripcion: 'Control interno institucional',
    activo: true
  }
];

// ============ ENTES SOLICITANTES DE INFORMES INICIALES ============

const entesSolicitantesInformeIniciales: EnteSolicitanteInforme[] = [
  {
    id: 'CONTRALORIA',
    nombre: 'Contraloría General de la República',
    descripcion: 'Máximo órgano de control fiscal del Estado',
    activo: true
  },
  {
    id: 'PROCURADURIA',
    nombre: 'Procuraduría General de la Nación',
    descripcion: 'Entidad encargada de investigar, sancionar, intervenir y prevenir las irregularidades cometidas por los gobernantes, los funcionarios públicos y los particulares que ejercen funciones públicas',
    activo: true
  },
  {
    id: 'CIUDADANO',
    nombre: 'Ciudadano',
    descripcion: 'Solicitud presentada directamente por un ciudadano',
    activo: true
  },
  {
    id: 'ENTIDAD_INTERNA',
    nombre: 'Entidad Interna',
    descripcion: 'Dependencia interna de la entidad que solicita el informe',
    activo: true
  }
];

// ============ TIPOS DE FUENTE NORMATIVA INICIALES ============

const tiposFuenteNormativaIniciales: TipoFuenteNormativa[] = [
  { id: 'ley', nombre: 'Ley', descripcion: 'Ley expedida por el Congreso de la República', activo: true },
  { id: 'decreto', nombre: 'Decreto', descripcion: 'Decreto reglamentario o con fuerza de ley', activo: true },
  { id: 'resolucion', nombre: 'Resolución', descripcion: 'Resolución expedida por una entidad u organismo de control', activo: true },
  { id: 'circular', nombre: 'Circular', descripcion: 'Circular externa o interna', activo: true },
  { id: 'acuerdo', nombre: 'Acuerdo', descripcion: 'Acuerdo del organismo competente', activo: true },
  { id: 'otro', nombre: 'Otro', descripcion: 'Otro tipo de fuente normativa', activo: true }
];

const entesControlPMIniciales: EnteControlPM[] = [
  { id: 'CONTRALORIA', nombre: 'Contraloría General', descripcion: 'Máximo órgano de control fiscal del Estado', icono: '🏛️', color: '#DC2626', activo: true },
  { id: 'PROCURADURIA', nombre: 'Procuraduría General', descripcion: 'Órgano de vigilancia de la conducta oficial de servidores públicos', icono: '⚖️', color: '#059669', activo: true },
  { id: 'OCI', nombre: 'Oficina Control Interno', descripcion: 'Control interno institucional', icono: '🔍', color: '#2962FF', activo: true },
  { id: 'AUDITORIA_EXTERNA', nombre: 'Auditoría Externa', descripcion: 'Revisiones de firmas de auditoría externas', icono: '📊', color: '#9C27B0', activo: true },
];

// ============ CATEGORÍAS DE DOCUMENTOS INICIALES ============

const categoriasDocumentosIniciales: CategoriaDocumento[] = [
  { id: 'todos', nombre: 'Todos', icono: 'FolderOpen', color: '#003DA5', activo: true, orden: 1 },
  { id: 'actas', nombre: 'Actas', icono: 'BookOpen', color: '#7C3AED', activo: true, orden: 2 },
  { id: 'evidencias', nombre: 'Evidencias', icono: 'Shield', color: '#059669', activo: true, orden: 3 },
  { id: 'oficios', nombre: 'Oficios', icono: 'Mail', color: '#D97706', activo: true, orden: 4 },
  { id: 'autos', nombre: 'Autos', icono: 'Stamp', color: '#DC2626', activo: true, orden: 5 },
  { id: 'pruebas', nombre: 'Pruebas', icono: 'Eye', color: '#0891B2', activo: true, orden: 6 },
  { id: 'comunicaciones', nombre: 'Comunicaciones', icono: 'Share2', color: '#4F46E5', activo: true, orden: 7 },
  { id: 'notificaciones', nombre: 'Notificaciones', icono: 'Bell', color: '#EA580C', activo: true, orden: 8 },
  { id: 'documentos', nombre: 'Documentos Generales', icono: 'File', color: '#6B7280', activo: true, orden: 9 },
];

// ============ ROLES RESPONSABLES DE TÉRMINOS INICIALES ============
// Semilla para instalaciones nuevas: conserva el comportamiento histórico (solo
// "Resuelve Gestión Legal"). A partir de ahí el administrador decide en Configuración.

const rolesResponsablesTerminoIniciales: ClaveRolResponsableTermino[] = ['RESUELVE_GESTION_LEGAL'];
const rolesResponsablesIndicadorIniciales: ClaveRolResponsableIndicador[] = [
  'JEFE_GESTION_LEGAL',
  'RESUELVE_GESTION_LEGAL',
];

// ============ CONTEXT TYPE ============

interface ConfiguracionesSIGLContextType {
  configuraciones: ConfiguracionModulo[];
  ejesEstrategicos: EjeEstrategico[];
  tiposIndicadores: TipoIndicador[];
  tiposRequerimientos: TipoRequerimiento[];
  organismosControl: OrganismoControl[];
  entesControlPM: EnteControlPM[];
  categoriasDocumentos: CategoriaDocumento[];
  destinatariosInforme: DestinatarioInforme[];
  entesSolicitantesInforme: EnteSolicitanteInforme[];
  tiposFuenteNormativa: TipoFuenteNormativa[];
  rolesResponsablesTermino: ClaveRolResponsableTermino[];
  rolesResponsablesIndicador: ClaveRolResponsableIndicador[];
  cambiosPendientes: boolean;
  getConfiguracionModulo: (moduloId: string) => ConfiguracionModulo | undefined;
  getEstadosActivos: (moduloId: string) => EstadoKanban[];
  getTiposProcesosActivos: (moduloId: string) => TipoProcesoJudicial[];
  getTiposAutosActivos: (moduloId: string) => TipoAuto[];
  getTiposActuacionesActivos: (moduloId: string) => TipoActuacion[];
  getMediosControlActivos: (moduloId: string) => MedioControl[];
  getTiposExcepcionesActivos: (moduloId: string) => TipoExcepcionProcesal[];
  getCausalesEspecificasActivas: (moduloId: string) => CausalEspecifica[];
  getDependenciasActivas: (moduloId: string) => Dependencia[];
  getEjesEstrategicosActivos: () => EjeEstrategico[];
  getTiposIndicadoresActivos: () => TipoIndicador[];
  getTiposRequerimientosActivos: () => TipoRequerimiento[];
  getOrganismosControlActivos: () => OrganismoControl[];
  getEntesControlPMActivos: () => EnteControlPM[];
  getCategoriasDocumentosActivas: () => CategoriaDocumento[];
  getDestinatariosInformeActivos: () => DestinatarioInforme[];
  getEntesSolicitantesInformeActivos: () => EnteSolicitanteInforme[];
  getTiposFuenteNormativaActivos: () => TipoFuenteNormativa[];
  getRolesResponsablesTermino: () => ClaveRolResponsableTermino[];
  getRolesResponsablesIndicador: () => ClaveRolResponsableIndicador[];
  actualizarConfiguraciones: (nuevasConfigs: ConfiguracionModulo[]) => void;
  actualizarEjesEstrategicos: (nuevosEjes: EjeEstrategico[]) => void;
  actualizarTiposIndicadores: (nuevosTipos: TipoIndicador[]) => void;
  actualizarTiposRequerimientos: (nuevosTipos: TipoRequerimiento[]) => void;
  actualizarOrganismosControl: (nuevosOrganismos: OrganismoControl[]) => void;
  actualizarEntesControlPM: (nuevosEntes: EnteControlPM[]) => void;
  actualizarCategoriasDocumentos: (nuevasCategorias: CategoriaDocumento[]) => void;
  actualizarDestinatariosInforme: (nuevosDestinatarios: DestinatarioInforme[]) => void;
  actualizarEntesSolicitantesInforme: (nuevosEntes: EnteSolicitanteInforme[]) => void;
  actualizarTiposFuenteNormativa: (nuevosTipos: TipoFuenteNormativa[]) => void;
  actualizarRolesResponsablesTermino: (nuevosRoles: ClaveRolResponsableTermino[]) => void;
  actualizarRolesResponsablesIndicador: (nuevosRoles: ClaveRolResponsableIndicador[]) => void;
  guardarConfiguraciones: (silencioso?: boolean) => Promise<void>;
  restablecerDefecto: () => void;
  setCambiosPendientes: (value: boolean) => void;
  savingStatus: 'idle' | 'saving' | 'saved' | 'error';
}

// ============ CONTEXT ============

const ConfiguracionesSIGLContext = createContext<ConfiguracionesSIGLContextType | undefined>(undefined);

// ============ LISTAS GLOBALES DE TÉRMINOS E INFORMES ============
// Estas listas alimentan los desplegables del módulo Términos e Informes
// (ModalNuevoTermino). Se persisten en el backend (system_configurations) para
// que apliquen a todos los usuarios; localStorage queda solo como caché local
// de respaldo cuando el backend no responde.
const CLAVES_LISTAS_TERMINOS_INFORMES = {
  destinatariosInforme: 'sigl-destinatarios-informe',
  entesSolicitantesInforme: 'sigl-entes-solicitantes-informe',
  tiposFuenteNormativa: 'sigl-tipos-fuente-normativa',
  rolesResponsablesTermino: 'sigl-roles-responsables-termino',
} as const;

// Los ejes estratégicos del PEI alimentan el formulario de Nuevo Indicador. Igual que
// las listas anteriores, viven en el backend para que apliquen a todos los usuarios y
// se reutiliza la misma clave de la caché local.
const CLAVE_EJES_ESTRATEGICOS = 'sigl-ejes-estrategicos';

// Los entes de control de Planes de Mejoramiento alimentan el formulario "Nuevo Plan".
// Igual que los ejes, viven en el backend (aplican a todos los usuarios y ambientes);
// la misma clave se usa como caché local. El backend rechaza eliminar un ente que ya
// tiene planes asociados.
const CLAVE_ENTES_CONTROL_PM = 'sigl-entes-control-pm';
// Roles de Gestión Legal habilitados como Responsable del Indicador en Plan de Acción.
export const CLAVE_ROLES_RESPONSABLES_INDICADOR = 'sigl-roles-responsables-indicador';

// Lee una lista de caché local. Devuelve null si no existe o está corrupta.
function leerListaLocal<T>(clave: string): T[] | null {
  const guardado = localStorage.getItem(clave);
  if (!guardado) return null;
  try {
    const parsed = JSON.parse(guardado);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch (error) {
    console.error(`❌ Error al leer ${clave} de localStorage:`, error);
    return null;
  }
}

// Resultado de leer una lista del backend. Distingue los tres casos que importan:
//   ok        → el servidor devolvió la lista guardada.
//   sin-fila  → la clave todavía no existe (instalación nueva): hay que sembrarla.
//   error     → no se pudo saber qué hay guardado (red caída, 500, sesión que
//               acababa de renovarse...).
//
// Confundir "error" con "sin-fila" era lo que borraba la configuración: al fallar
// la lectura se sembraban los valores de fábrica y se escribían ENCIMA de lo que el
// administrador ya tenía guardado. Como el logout hace localStorage.clear(), en la
// siguiente sesión no quedaba ni la caché local y la parametrización se perdía.
type LecturaLista<T> =
  | { estado: 'ok'; lista: T[] }
  | { estado: 'sin-fila' }
  | { estado: 'error' };

// Foto de todo lo parametrizable en pantalla; sirve para que Restablecer devuelva la
// configuración al último estado guardado.
interface EstadoConfiguraciones {
  configuraciones: ConfiguracionModulo[];
  ejesEstrategicos: EjeEstrategico[];
  tiposIndicadores: TipoIndicador[];
  tiposRequerimientos: TipoRequerimiento[];
  organismosControl: OrganismoControl[];
  entesControlPM: EnteControlPM[];
  categoriasDocumentos: CategoriaDocumento[];
  destinatariosInforme: DestinatarioInforme[];
  entesSolicitantesInforme: EnteSolicitanteInforme[];
  tiposFuenteNormativa: TipoFuenteNormativa[];
  rolesResponsablesTermino: ClaveRolResponsableTermino[];
  rolesResponsablesIndicador: ClaveRolResponsableIndicador[];
}

const REINTENTOS_LECTURA_LISTA = 2;
const ESPERA_REINTENTO_MS = 400;

const esperar = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// Lee una lista del backend, reintentando ante fallos transitorios (el arranque del
// servicio o la renovación de la cookie justo después de iniciar sesión pueden tumbar
// la primera petición).
async function leerListaBackend<T>(clave: string): Promise<LecturaLista<T>> {
  for (let intento = 0; ; intento++) {
    try {
      const res = await legalService.getConfiguration(clave);
      const value = res?.value;
      return Array.isArray(value) ? { estado: 'ok', lista: value as T[] } : { estado: 'sin-fila' };
    } catch (error: any) {
      // Un 404 sí es una respuesta: la clave no está configurada todavía.
      if (error?.statusCode === 404 || error?.status === 404) {
        return { estado: 'sin-fila' };
      }
      if (intento >= REINTENTOS_LECTURA_LISTA) {
        console.warn(`⚠️ No se pudo leer ${clave} del backend tras ${intento + 1} intentos.`, error);
        return { estado: 'error' };
      }
      await esperar(ESPERA_REINTENTO_MS * (intento + 1));
    }
  }
}

// ============ PROVIDER ============

export function ConfiguracionesSIGLProvider({ children }: { children: ReactNode }) {
  const [configuraciones, setConfiguraciones] = useState<ConfiguracionModulo[]>(configuracionesIniciales);
  // Tracks the last-saved { nombre, plazo } per tipoProceso id so we can detect name/plazo changes on save
  const savedTiposRef = useRef<Record<string, { nombre: string; plazo: number }>>({});
  const [ejesEstrategicos, setEjesEstrategicos] = useState<EjeEstrategico[]>(ejesEstrategicosIniciales);
  const [tiposIndicadores, setTiposIndicadores] = useState<TipoIndicador[]>(tiposIndicadoresIniciales);
  const [tiposRequerimientos, setTiposRequerimientos] = useState<TipoRequerimiento[]>(tiposRequerimientosIniciales);
  const [organismosControl, setOrganismosControl] = useState<OrganismoControl[]>(organismosControlIniciales);
  const [entesControlPM, setEntesControlPM] = useState<EnteControlPM[]>(entesControlPMIniciales);
  const [categoriasDocumentos, setCategoriasDocumentos] = useState<CategoriaDocumento[]>(categoriasDocumentosIniciales);
  const [destinatariosInforme, setDestinatariosInforme] = useState<DestinatarioInforme[]>(destinatariosInformeIniciales);
  const [entesSolicitantesInforme, setEntesSolicitantesInforme] = useState<EnteSolicitanteInforme[]>(entesSolicitantesInformeIniciales);
  const [tiposFuenteNormativa, setTiposFuenteNormativa] = useState<TipoFuenteNormativa[]>(tiposFuenteNormativaIniciales);
  const [rolesResponsablesTermino, setRolesResponsablesTermino] = useState<ClaveRolResponsableTermino[]>(rolesResponsablesTerminoIniciales);
  const [rolesResponsablesIndicador, setRolesResponsablesIndicador] = useState<ClaveRolResponsableIndicador[]>(rolesResponsablesIndicadorIniciales);
  const [cambiosPendientes, setCambiosPendientes] = useState(false);
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  // true en cuanto el usuario toca cualquier configuración. La carga inicial del
  // backend es asíncrona: sin esta bandera, una respuesta lenta pisaría lo que el
  // usuario ya editó.
  const usuarioEditoRef = useRef(false);
  // Claves de Términos e Informes cuya lectura inicial falló: no sabemos qué hay
  // guardado en el servidor, así que NO se escriben (ni la semilla de fábrica ni las
  // ediciones posteriores) para no pisar la parametrización existente.
  const listasNoCargadasRef = useRef<Set<string>>(new Set());
  // Carga inicial de esas listas. Guardar antes de que termine dejaría el bloqueo de
  // escritura sin efecto, así que el guardado la espera.
  const cargaListasRef = useRef<Promise<void> | null>(null);
  const avisoListasNoCargadasRef = useRef(false);
  // Evita repetir el aviso de autoguardado fallido en cada rebote del debounce; se
  // rearma en cuanto un guardado vuelve a salir bien.
  const avisoAutoguardadoFallidoRef = useRef(false);
  // Último estado guardado de todas las secciones; null mientras no hay ediciones pendientes.
  const ultimoGuardadoRef = useRef<EstadoConfiguraciones | null>(null);
  // Secciones modificadas desde el último guardado exitoso: evita reenviar las 9 claves
  // en bloque cuando solo cambió una (ej. Entes de Control PM) y limpia Auditoría.
  const clavesModificadasRef = useRef<Set<string>>(new Set());
  // Timer del autoguardado para poder cancelarlo ante guardado manual o Restablecer.
  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Avisa una sola vez de que parte de la configuración (Términos e Informes o Ejes
  // Estratégicos) no se pudo leer y que, por seguridad, no se está guardando.
  const avisarListasNoCargadas = () => {
    if (avisoListasNoCargadasRef.current) return;
    avisoListasNoCargadasRef.current = true;
    toast.error('No se pudo cargar parte de la configuración (Términos e Informes, Ejes Estratégicos o Entes de Control)', {
      description: 'Para no sobrescribir lo ya parametrizado, los cambios de las secciones afectadas no se guardarán. Recarga la página e inténtalo de nuevo.',
      duration: 8000,
    });
  };

  // Cargar configuraciones desde API
  useEffect(() => {
    const loadConfig = async () => {
      try {
        console.log('🔄 Cargando configuraciones desde API...');
        const keys = ['defensa-judicial', 'juzgamiento', 'asesoria-juridica'];

        // Cargar todas las configuraciones en paralelo
        const responses = await Promise.all(
          keys.map(key =>
            legalService.getConfiguration(key)
              .then(res => res?.value || null) // Asegurar que devolvemos null si no hay valor
              .catch(err => {
                console.warn(`⚠️ Config no encontrada para ${key}, usando defecto.`, err);
                return null;
              })
          )
        );

        // Mapear respuestas a ConfiguracionModulo: filtrar null Y undefined
        const configsCargadas = responses.filter(c => c !== null && c !== undefined) as ConfiguracionModulo[];

        if (configsCargadas.length > 0) {
          // Fusionar con las iniciales para asegurar que existen todos los módulos
          const mergedConfigs = configuracionesIniciales.map(inicial => {
            // Buscar si existe configuración cargada para este módulo
            const cargada = configsCargadas.find(c => c && c.id === inicial.id);
            if (cargada) {
              // Para tiposProcesos: merge por id para no perder tipos del default que el backend no tenga (ej: Proceso Penal)
              // Para todo lo demás (estados, mediosControl, etc.): el backend manda, comportamiento original
              const mergeTiposProcesos = (base: TipoProcesoJudicial[] = [], override: TipoProcesoJudicial[] = []): TipoProcesoJudicial[] => {
                const map = new Map(base.map(item => [item.id, item]));
                override.forEach(item => {
                  const baseItem = map.get(item.id);
                  // Si el backend no tiene camposAdicionalesConfig (undefined) pero el default sí, usar el del default
                  // Si el backend tiene [] vacío, es decisión del usuario → respetar
                  if (baseItem && item.camposAdicionalesConfig === undefined && baseItem.camposAdicionalesConfig) {
                    map.set(item.id, { ...item, camposAdicionalesConfig: baseItem.camposAdicionalesConfig });
                  } else {
                    map.set(item.id, item);
                  }
                });
                return Array.from(map.values());
              };
              return {
                ...inicial,
                ...cargada,
                tiposProcesos: mergeTiposProcesos(inicial.tiposProcesos, cargada.tiposProcesos),
              };
            }
            return inicial;
          });

          setConfiguraciones(mergedConfigs);

          // Snapshot loaded tipos so guardarConfiguraciones can detect name/plazo changes later
          const tiposSnapshot: Record<string, { nombre: string; plazo: number }> = {};
          mergedConfigs.forEach(m => m.tiposProcesos?.forEach(tp => { tiposSnapshot[tp.id] = { nombre: tp.nombre, plazo: tp.plazo }; }));
          savedTiposRef.current = tiposSnapshot;

          console.log('✅ Configuraciones mezcladas exitosamente (Backend + Defaults):', mergedConfigs.length);
        } else {
          console.log('⚠️ No se encontraron configuraciones en backend, usando defaults completos.');
          // Snapshot defaults so initial save treats them as baseline
          const tiposSnapshot: Record<string, { nombre: string; plazo: number }> = {};
          configuracionesIniciales.forEach(m => m.tiposProcesos?.forEach(tp => { tiposSnapshot[tp.id] = { nombre: tp.nombre, plazo: tp.plazo }; }));
          savedTiposRef.current = tiposSnapshot;
        }
      } catch (error) {
        console.error('❌ Error general al cargar configuraciones:', error);
        // No mostrar toast de error para no alarmar al usuario en primera carga si falla
        console.warn('Usando configuraciones por defecto debido a error de conexión.');
      }
    };
    loadConfig();

    // Ejes Estratégicos: caché local para pintar de inmediato; el backend (más abajo)
    // es la fuente de verdad.
    const ejesLocales = leerListaLocal<EjeEstrategico>(CLAVE_EJES_ESTRATEGICOS);
    if (ejesLocales) setEjesEstrategicos(ejesLocales);

    const indicadoresGuardados = localStorage.getItem('sigl-tipos-indicadores');
    if (indicadoresGuardados) {
      try {
        const parsed = JSON.parse(indicadoresGuardados);
        setTiposIndicadores(parsed);
        console.log('✅ Tipos de Indicadores cargados desde localStorage');
      } catch (error) {
        console.error('❌ Error al cargar tipos de indicadores:', error);
      }
    }

    const requerimientosGuardados = localStorage.getItem('sigl-tipos-requerimientos');
    if (requerimientosGuardados) {
      try {
        const parsed = JSON.parse(requerimientosGuardados);
        setTiposRequerimientos(parsed);
        console.log('✅ Tipos de Requerimientos cargados desde localStorage');
      } catch (error) {
        console.error('❌ Error al cargar tipos de requerimientos:', error);
      }
    }

    const organismosGuardados = localStorage.getItem('sigl-organismos-control');
    if (organismosGuardados) {
      try {
        const parsed = JSON.parse(organismosGuardados);
        setOrganismosControl(parsed);
        console.log('✅ Organismos de Control cargados desde localStorage');
      } catch (error) {
        console.error('❌ Error al cargar organismos de control:', error);
      }
    }

    // Entes de Control PM: caché local para pintar de inmediato; el backend (más abajo)
    // es la fuente de verdad.
    const entesPMLocales = leerListaLocal<EnteControlPM>(CLAVE_ENTES_CONTROL_PM);
    if (entesPMLocales) setEntesControlPM(entesPMLocales);

    const categoriasDocsGuardadas = localStorage.getItem('sigl-categorias-documentos');
    if (categoriasDocsGuardadas) {
      try {
        const parsed = JSON.parse(categoriasDocsGuardadas);
        setCategoriasDocumentos(parsed);
        console.log('✅ Categorías de Documentos cargadas desde localStorage');
      } catch (error) {
        console.error('❌ Error al cargar categorías de documentos:', error);
      }
    }

    // Listas de Términos e Informes: primero la caché local (pintado inmediato),
    // luego el backend, que es la fuente de verdad compartida entre usuarios.
    const destinatariosLocales = leerListaLocal<DestinatarioInforme>(CLAVES_LISTAS_TERMINOS_INFORMES.destinatariosInforme);
    if (destinatariosLocales) setDestinatariosInforme(destinatariosLocales);

    const entesSolicitantesLocales = leerListaLocal<EnteSolicitanteInforme>(CLAVES_LISTAS_TERMINOS_INFORMES.entesSolicitantesInforme);
    if (entesSolicitantesLocales) setEntesSolicitantesInforme(entesSolicitantesLocales);

    const fuentesLocales = leerListaLocal<TipoFuenteNormativa>(CLAVES_LISTAS_TERMINOS_INFORMES.tiposFuenteNormativa);
    if (fuentesLocales) setTiposFuenteNormativa(fuentesLocales);

    const rolesResponsablesLocales = leerListaLocal<ClaveRolResponsableTermino>(CLAVES_LISTAS_TERMINOS_INFORMES.rolesResponsablesTermino);
    if (rolesResponsablesLocales) setRolesResponsablesTermino(rolesResponsablesLocales);

    const rolesResponsablesIndicadorLocales = leerListaLocal<ClaveRolResponsableIndicador>(CLAVE_ROLES_RESPONSABLES_INDICADOR);
    if (rolesResponsablesIndicadorLocales) setRolesResponsablesIndicador(rolesResponsablesIndicadorLocales);

    // Resuelve una lista contra las tres fuentes posibles, en orden de autoridad.
    //
    // La clave está en distinguir "nunca se configuró" de "se configuró y quedó vacía":
    // los valores por defecto son una semilla inicial, NO un respaldo permanente. Antes,
    // al no existir fila en el backend se re-mostraban los 4 destinatarios de fábrica, y
    // el autoguardado los reescribía; por eso, si el usuario los borraba todos, volvían
    // a aparecer solos. Ahora se siembran UNA vez y a partir de ahí el backend manda,
    // incluso cuando lo que dice es "esta lista está vacía".
    const resolverLista = <T,>(
      lectura: LecturaLista<T>,
      local: T[] | null,
      iniciales: T[],
      clave: string,
      aplicar: (valor: T[]) => void,
    ) => {
      if (lectura.estado === 'ok') {
        aplicar(lectura.lista);
        localStorage.setItem(clave, JSON.stringify(lectura.lista));
        return;
      }

      if (lectura.estado === 'error') {
        // No se pudo leer: lo guardado en el servidor sigue siendo la verdad, pero no
        // sabemos cuál es. Se pinta la caché local si existe (solo para no dejar la
        // pantalla vacía) y se bloquea la escritura de esta clave.
        listasNoCargadasRef.current.add(clave);
        if (local) aplicar(local);
        return;
      }

      // Sin fila en el backend. Si hay caché local se respeta (puede ser una lista que el
      // usuario vació a propósito); si no hay nada, es una instalación nueva y se siembra.
      const semilla = local ?? iniciales;
      aplicar(semilla);
      localStorage.setItem(clave, JSON.stringify(semilla));
      legalService.saveConfiguration(clave, semilla).catch(err => {
        console.warn(`⚠️ No se pudo sembrar ${clave} en el backend:`, err);
      });
    };

    const loadListasTerminosInformes = async () => {
      const [
        lecturaDestinatarios,
        lecturaEntes,
        lecturaFuentes,
        lecturaRolesResponsables,
        lecturaRolesIndicador,
        lecturaEjes,
        lecturaEntesPM,
      ] = await Promise.all([
        leerListaBackend<DestinatarioInforme>(CLAVES_LISTAS_TERMINOS_INFORMES.destinatariosInforme),
        leerListaBackend<EnteSolicitanteInforme>(CLAVES_LISTAS_TERMINOS_INFORMES.entesSolicitantesInforme),
        leerListaBackend<TipoFuenteNormativa>(CLAVES_LISTAS_TERMINOS_INFORMES.tiposFuenteNormativa),
        leerListaBackend<ClaveRolResponsableTermino>(CLAVES_LISTAS_TERMINOS_INFORMES.rolesResponsablesTermino),
        leerListaBackend<ClaveRolResponsableIndicador>(CLAVE_ROLES_RESPONSABLES_INDICADOR),
        leerListaBackend<EjeEstrategico>(CLAVE_EJES_ESTRATEGICOS),
        leerListaBackend<EnteControlPM>(CLAVE_ENTES_CONTROL_PM),
      ]);

      // El bloqueo de escritura se marca aunque el usuario ya esté editando: si no sabemos
      // qué hay guardado, tampoco podemos dejar que el autoguardado lo reemplace.
      const claves = [
        [lecturaDestinatarios, CLAVES_LISTAS_TERMINOS_INFORMES.destinatariosInforme],
        [lecturaEntes, CLAVES_LISTAS_TERMINOS_INFORMES.entesSolicitantesInforme],
        [lecturaFuentes, CLAVES_LISTAS_TERMINOS_INFORMES.tiposFuenteNormativa],
        [lecturaRolesResponsables, CLAVES_LISTAS_TERMINOS_INFORMES.rolesResponsablesTermino],
        [lecturaRolesIndicador, CLAVE_ROLES_RESPONSABLES_INDICADOR],
        [lecturaEjes, CLAVE_EJES_ESTRATEGICOS],
        [lecturaEntesPM, CLAVE_ENTES_CONTROL_PM],
      ] as const;
      claves.forEach(([lectura, clave]) => {
        if (lectura.estado === 'error') listasNoCargadasRef.current.add(clave);
      });
      if (listasNoCargadasRef.current.size > 0) avisarListasNoCargadas();

      // Si el usuario ya empezó a editar, la respuesta del backend llegó tarde: descartarla.
      if (usuarioEditoRef.current) return;

      resolverLista(lecturaDestinatarios, destinatariosLocales, destinatariosInformeIniciales,
        CLAVES_LISTAS_TERMINOS_INFORMES.destinatariosInforme, setDestinatariosInforme);
      resolverLista(lecturaEntes, entesSolicitantesLocales, entesSolicitantesInformeIniciales,
        CLAVES_LISTAS_TERMINOS_INFORMES.entesSolicitantesInforme, setEntesSolicitantesInforme);
      resolverLista(lecturaFuentes, fuentesLocales, tiposFuenteNormativaIniciales,
        CLAVES_LISTAS_TERMINOS_INFORMES.tiposFuenteNormativa, setTiposFuenteNormativa);
      resolverLista(lecturaRolesResponsables, rolesResponsablesLocales, rolesResponsablesTerminoIniciales,
        CLAVES_LISTAS_TERMINOS_INFORMES.rolesResponsablesTermino, setRolesResponsablesTermino);
      resolverLista(lecturaRolesIndicador, rolesResponsablesIndicadorLocales, rolesResponsablesIndicadorIniciales,
        CLAVE_ROLES_RESPONSABLES_INDICADOR, setRolesResponsablesIndicador);
      resolverLista(lecturaEjes, ejesLocales, ejesEstrategicosIniciales,
        CLAVE_EJES_ESTRATEGICOS, setEjesEstrategicos);
      resolverLista(lecturaEntesPM, entesPMLocales, entesControlPMIniciales,
        CLAVE_ENTES_CONTROL_PM, setEntesControlPM);

      if (listasNoCargadasRef.current.size === 0) {
        console.log('✅ Listas de Términos e Informes y Ejes Estratégicos sincronizados desde backend');
      }
    };
    cargaListasRef.current = loadListasTerminosInformes();
  }, []);

  // Obtener configuración de un módulo específico
  const getConfiguracionModulo = (moduloId: string): ConfiguracionModulo | undefined => {
    return configuraciones.find(m => m.id === moduloId);
  };

  // Obtener solo los estados activos de un módulo
  const getEstadosActivos = (moduloId: string): EstadoKanban[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.estados.filter(e => e.activo).sort((a, b) => a.orden - b.orden) || [];
  };

  // Obtener solo los tipos de procesos activos
  const getTiposProcesosActivos = (moduloId: string): TipoProcesoJudicial[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.tiposProcesos?.filter(t => t.activo) || [];
  };

  // Obtener solo los tipos de autos activos
  const getTiposAutosActivos = (moduloId: string): TipoAuto[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.tiposAutos?.filter(t => t.activo) || [];
  };

  // ✅ Obtener solo los tipos de actuaciones activos
  const getTiposActuacionesActivos = (moduloId: string): TipoActuacion[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.tiposActuaciones?.filter(t => t.activo).sort((a, b) => a.orden - b.orden) || [];
  };

  // ✅ Obtener solo los medios de control activos
  const getMediosControlActivos = (moduloId: string): MedioControl[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.mediosControl?.filter(t => t.activo).sort((a, b) => a.orden - b.orden) || [];
  };

  // ✅ Obtener solo los tipos de excepciones activos
  const getTiposExcepcionesActivos = (moduloId: string): TipoExcepcionProcesal[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.tiposExcepcionesProcesal?.filter(t => t.activo).sort((a, b) => a.orden - b.orden) || [];
  };

  // ✅ Obtener solo las causales específicas activas
  const getCausalesEspecificasActivas = (moduloId: string): CausalEspecifica[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.causalesEspecificas?.filter(t => t.activo).sort((a, b) => a.orden - b.orden) || [];
  };

  // ✅ Obtener dependencias activas del módulo
  const getDependenciasActivas = (moduloId: string): Dependencia[] => {
    const modulo = getConfiguracionModulo(moduloId);
    return modulo?.dependencias?.filter(d => d.activo) || [];
  };

  // Obtener solo los ejes estratégicos activos
  const getEjesEstrategicosActivos = (): EjeEstrategico[] => {
    return ejesEstrategicos.filter(e => e.activo).sort((a, b) => a.orden - b.orden);
  };

  // Obtener solo los tipos de indicadores activos
  const getTiposIndicadoresActivos = (): TipoIndicador[] => {
    return tiposIndicadores.filter(e => e.activo).sort((a, b) => a.orden - b.orden);
  };

  // Obtener solo los tipos de requerimientos activos
  // Obtener solo los tipos de requerimientos activos
  const getTiposRequerimientosActivos = (): TipoRequerimiento[] => {
    return tiposRequerimientos.filter(e => e.activo).sort((a, b) => a.orden - b.orden);
  };

  // Obtener solo los organismos de control activos
  const getOrganismosControlActivos = (): OrganismoControl[] => {
    return organismosControl.filter(e => e.activo);
  };

  const getEntesControlPMActivos = (): EnteControlPM[] => {
    return entesControlPM.filter(e => e.activo);
  };

  const getCategoriasDocumentosActivas = (): CategoriaDocumento[] => {
    return categoriasDocumentos.filter(e => e.activo).sort((a, b) => a.orden - b.orden);
  };

  const getDestinatariosInformeActivos = (): DestinatarioInforme[] => {
    return destinatariosInforme.filter(d => d.activo);
  };

  const getEntesSolicitantesInformeActivos = (): EnteSolicitanteInforme[] => {
    return entesSolicitantesInforme.filter(e => e.activo);
  };

  const getTiposFuenteNormativaActivos = (): TipoFuenteNormativa[] => {
    return tiposFuenteNormativa.filter(t => t.activo);
  };

  const getRolesResponsablesTermino = (): ClaveRolResponsableTermino[] => rolesResponsablesTermino;
  const getRolesResponsablesIndicador = (): ClaveRolResponsableIndicador[] => rolesResponsablesIndicador;

  // Foto del estado ya guardado (o cargado) justo antes de la primera edición pendiente.
  // "Restablecer" vuelve a ella. Se descarta al guardar bien y se conserva si el guardado
  // falla, para poder deshacer lo que no llegó al servidor.
  const capturarUltimoGuardado = () => {
    if (ultimoGuardadoRef.current) return;
    ultimoGuardadoRef.current = {
      configuraciones, ejesEstrategicos, tiposIndicadores, tiposRequerimientos,
      organismosControl, entesControlPM, categoriasDocumentos, destinatariosInforme,
      entesSolicitantesInforme, tiposFuenteNormativa, rolesResponsablesTermino,
      rolesResponsablesIndicador,
    };
  };

  const marcarEdicion = (claveSeccion?: string) => {
    capturarUltimoGuardado();
    usuarioEditoRef.current = true;
    clavesModificadasRef.current.add(claveSeccion ?? '__all__');
    setCambiosPendientes(true);
  };

  // Versión expuesta de setCambiosPendientes: marcar cambios sin pasar por un
  // actualizar* también debe poder deshacerse con Restablecer.
  const marcarCambiosPendientes = (valor: boolean) => {
    if (valor) {
      capturarUltimoGuardado();
      clavesModificadasRef.current.add('__all__');
    }
    setCambiosPendientes(valor);
  };

  // Actualizar configuraciones
  const actualizarConfiguraciones = (nuevasConfig: ConfiguracionModulo[]) => {
    setConfiguraciones(nuevasConfig);
    marcarEdicion('__modulos__');
  };

  // Actualizar ejes estratégicos
  const actualizarEjesEstrategicos = (nuevosEjes: EjeEstrategico[]) => {
    setEjesEstrategicos(nuevosEjes);
    marcarEdicion(CLAVE_EJES_ESTRATEGICOS);
  };

  // Actualizar tipos de indicadores
  const actualizarTiposIndicadores = (nuevosIndicadores: TipoIndicador[]) => {
    setTiposIndicadores(nuevosIndicadores);
    marcarEdicion('__all__');
  };

  // Actualizar tipos de requerimientos
  // Actualizar tipos de requerimientos
  const actualizarTiposRequerimientos = (nuevosRequerimientos: TipoRequerimiento[]) => {
    setTiposRequerimientos(nuevosRequerimientos);
    marcarEdicion('__all__');
  };

  // Actualizar organismos de control
  const actualizarOrganismosControl = (nuevosOrganismos: OrganismoControl[]) => {
    setOrganismosControl(nuevosOrganismos);
    marcarEdicion('__organismos__');
  };

  const actualizarEntesControlPM = (nuevosEntes: EnteControlPM[]) => {
    setEntesControlPM(nuevosEntes);
    marcarEdicion(CLAVE_ENTES_CONTROL_PM);
  };

  const actualizarCategoriasDocumentos = (nuevasCategorias: CategoriaDocumento[]) => {
    setCategoriasDocumentos(nuevasCategorias);
    marcarEdicion('__all__');
  };

  const actualizarDestinatariosInforme = (nuevosDestinatarios: DestinatarioInforme[]) => {
    setDestinatariosInforme(nuevosDestinatarios);
    marcarEdicion('__all__');
  };

  const actualizarEntesSolicitantesInforme = (nuevosEntes: EnteSolicitanteInforme[]) => {
    setEntesSolicitantesInforme(nuevosEntes);
    marcarEdicion('__all__');
  };

  const actualizarTiposFuenteNormativa = (nuevosTipos: TipoFuenteNormativa[]) => {
    setTiposFuenteNormativa(nuevosTipos);
    marcarEdicion('__all__');
  };

  const actualizarRolesResponsablesTermino = (nuevosRoles: ClaveRolResponsableTermino[]) => {
    setRolesResponsablesTermino(nuevosRoles);
    marcarEdicion('__all__');
  };

  const actualizarRolesResponsablesIndicador = (nuevosRoles: ClaveRolResponsableIndicador[]) => {
    setRolesResponsablesIndicador(nuevosRoles);
    marcarEdicion(CLAVE_ROLES_RESPONSABLES_INDICADOR);
  };

  // Guardar configuraciones
  const guardarConfiguraciones = async (silencioso: boolean = false): Promise<void> => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    const modificadas = clavesModificadasRef.current;
    const guardarTodo = modificadas.size === 0 || modificadas.has('__all__');
    const guardarModulos = guardarTodo || modificadas.has('__modulos__');
    const guardarOrganismos = guardarTodo || modificadas.has('__organismos__');
    const guardarEntesPM = guardarTodo || modificadas.has(CLAVE_ENTES_CONTROL_PM);

    if (guardarEntesPM && !listasNoCargadasRef.current.has(CLAVE_ENTES_CONTROL_PM)) {
      const errorEntes = validarEntesControlPM(entesControlPM);
      if (errorEntes) {
        if (silencioso) {
          setSavingStatus('idle');
          return;
        }
        setSavingStatus('error');
        toast.error('Revisa los entes de control antes de guardar', {
          description: errorEntes,
        });
        throw new Error(errorEntes);
      }
    }

    // El guardado automático ya maneja su propio indicador; el manual lo muestra aquí.
    if (!silencioso) setSavingStatus('saving');
    // Esperar la lectura inicial: hasta que termine no se sabe qué claves son seguras
    // de escribir. En la práctica ya está resuelta salvo que el usuario guarde en el
    // primer segundo tras abrir la pantalla.
    try {
      await cargaListasRef.current;
    } catch (error) {
      console.warn('⚠️ La carga inicial de las listas de Términos e Informes no terminó bien:', error);
    }

    // Listas de Términos e Informes que sí se pueden escribir: las que se leyeron bien
    // al arrancar. Si una lectura falló, guardar lo que hay en pantalla (los valores de
    // fábrica) borraría la parametrización real que sigue en la base de datos.
    const listasTerminosInformes: [string, any][] = [
      [CLAVES_LISTAS_TERMINOS_INFORMES.destinatariosInforme, destinatariosInforme],
      [CLAVES_LISTAS_TERMINOS_INFORMES.entesSolicitantesInforme, entesSolicitantesInforme],
      [CLAVES_LISTAS_TERMINOS_INFORMES.tiposFuenteNormativa, tiposFuenteNormativa],
      [CLAVES_LISTAS_TERMINOS_INFORMES.rolesResponsablesTermino, rolesResponsablesTermino],
      [CLAVE_ROLES_RESPONSABLES_INDICADOR, rolesResponsablesIndicador],
      [CLAVE_EJES_ESTRATEGICOS, ejesEstrategicos],
      [CLAVE_ENTES_CONTROL_PM, entesControlPM],
    ];
    const listasGuardables = listasTerminosInformes.filter(
      ([clave]) => !listasNoCargadasRef.current.has(clave) && (guardarTodo || modificadas.has(clave)),
    );
    const listasBloqueadas = listasTerminosInformes.filter(
      ([clave]) => listasNoCargadasRef.current.has(clave) && (guardarTodo || modificadas.has(clave)),
    );
    if (listasBloqueadas.length > 0) {
      avisarListasNoCargadas();
    }

    // Persistir en localStorage ANTES de cualquier await: si el backend falla, el
    // usuario no pierde lo que acaba de editar (antes estas escrituras estaban al
    // final y una sola petición fallida se llevaba por delante todos los cambios).
    try {
      localStorage.setItem('sigl-configuraciones', JSON.stringify(configuraciones));
      localStorage.setItem('sigl-tipos-indicadores', JSON.stringify(tiposIndicadores));
      localStorage.setItem('sigl-tipos-requerimientos', JSON.stringify(tiposRequerimientos));
      localStorage.setItem('sigl-organismos-control', JSON.stringify(organismosControl));
      localStorage.setItem('sigl-categorias-documentos', JSON.stringify(categoriasDocumentos));
      listasGuardables.forEach(([clave, valor]) => localStorage.setItem(clave, JSON.stringify(valor)));
    } catch (error) {
      console.warn('⚠️ No se pudo escribir la caché local de configuraciones:', error);
    }

    try {
      console.log('💾 Guardando configuraciones en backend...');

      // Detectar cambios de nombre y plazo en tiposProcesos
      const nombreCambios: { nombreAnterior: string; nombreNuevo: string }[] = [];
      const plazoCambios: { nombreAnterior: string; deltaDias: number }[] = [];
      if (guardarModulos) {
        configuraciones.forEach(modulo => {
          modulo.tiposProcesos?.forEach(tp => {
            const anterior = savedTiposRef.current[tp.id];
            if (anterior === undefined) return;
            if (anterior.nombre !== tp.nombre) {
              nombreCambios.push({ nombreAnterior: anterior.nombre, nombreNuevo: tp.nombre });
            }
            if (anterior.plazo !== tp.plazo) {
              // Usar el nombre ANTERIOR para encontrar los expedientes en BD
              plazoCambios.push({ nombreAnterior: anterior.nombre, deltaDias: tp.plazo - anterior.plazo });
            }
          });
        });
      }

      // Guardar únicamente las secciones modificadas en el backend (evita fallos
      // colaterales de otras claves y registros espurios en Auditoría).
      await Promise.all([
        ...(guardarModulos
          ? configuraciones.map(config => legalService.saveConfiguration(config.id, config))
          : []),
        ...listasGuardables.map(([clave, valor]) => legalService.saveConfiguration(clave, valor)),
      ]);

      // Renombrar tipoProceso en expedientes afectados
      if (nombreCambios.length > 0) {
        await Promise.allSettled(
          nombreCambios.map(({ nombreAnterior, nombreNuevo }) =>
            expedienteConfigService.renombrarTipoProceso(nombreAnterior, nombreNuevo)
          )
        );
        console.log(`✏️ Renombrados tipos de proceso en expedientes: ${nombreCambios.map(c => `"${c.nombreAnterior}" → "${c.nombreNuevo}"`).join(', ')}`);
      }

      // Recalcular fechas de vencimiento para expedientes con plazo modificado
      if (plazoCambios.length > 0) {
        const resultados = await Promise.allSettled(
          plazoCambios.map(({ nombreAnterior, deltaDias }) =>
            expedienteConfigService.recalcularPlazosPorTipoProceso(nombreAnterior, deltaDias)
          )
        );
        const totalActualizados = resultados.reduce((sum, r) => {
          return sum + (r.status === 'fulfilled' ? (r.value?.updated ?? 0) : 0);
        }, 0);
        if (totalActualizados > 0) {
          console.log(`🔄 Recalculados ${totalActualizados} expedientes por cambio de plazos`);
        }
      }

      // Actualizar snapshot con estado actual
      if (guardarModulos) {
        const nuevoSnapshot: Record<string, { nombre: string; plazo: number }> = {};
        configuraciones.forEach(m => m.tiposProcesos?.forEach(tp => { nuevoSnapshot[tp.id] = { nombre: tp.nombre, plazo: tp.plazo }; }));
        savedTiposRef.current = nuevoSnapshot;
      }

      // Sincronizar organismos de control al backend solo cuando cambiaron
      if (guardarOrganismos) {
        try {
          await ocService.syncOrganismosControl(
            organismosControl.map(o => ({
              ...o,
              correos: o.correos ?? [],
            }))
          );
        } catch (err) {
          console.warn('⚠️ No se pudo sincronizar organismos al backend:', err);
        }
      }

      // La caché local ya se escribió al inicio de esta función.
      usuarioEditoRef.current = false;
      avisoAutoguardadoFallidoRef.current = false;
      ultimoGuardadoRef.current = null;
      clavesModificadasRef.current.clear();
      setCambiosPendientes(false);

      if (!silencioso) {
        setSavingStatus('saved');
        toast.success('Configuraciones guardadas correctamente', {
          description: 'Los cambios se han aplicado a todos los módulos',
          duration: 3000
        });
      }

      console.log('✅ Configuraciones sincronizadas con servidor');
    } catch (error) {
      console.error('❌ Error al guardar configuraciones:', error);
      if (!silencioso) {
        setSavingStatus('error');
        const motivo = error instanceof Error && error.message ? `${error.message}. ` : '';
        toast.error('Error al guardar configuraciones en el servidor', {
          description: `${motivo}Los cambios siguen en pantalla: vuelve a pulsar "Guardar Cambios" para reintentar.`,
        });
      }
      throw error;
    }
  };

  // Guardado automático debil de cambios con debouncing
  useEffect(() => {
    if (!cambiosPendientes) return;

    // Si el usuario dejó un ente sin nombre mientras edita, no disparar autoguardado
    // (evita enviar un 400 al backend y mostrar un error mientras termina de escribir).
    if (
      (clavesModificadasRef.current.has(CLAVE_ENTES_CONTROL_PM) || clavesModificadasRef.current.has('__all__')) &&
      validarEntesControlPM(entesControlPM) !== null
    ) {
      setSavingStatus('idle');
      return;
    }

    setSavingStatus('saving');

    const timer = setTimeout(async () => {
      autosaveTimerRef.current = null;
      try {
        console.log('🔄 Iniciando guardado automático...');
        await guardarConfiguraciones(true);
        setSavingStatus('saved');
      } catch (err) {
        console.error('❌ Error en guardado automático:', err);
        setSavingStatus('error');
        // El autoguardado era mudo: la configuración se veía bien toda la sesión
        // (venía de la caché local) y solo al volver a entrar se descubría que nunca
        // había llegado al servidor. Ahora se avisa en el momento.
        if (!avisoAutoguardadoFallidoRef.current) {
          avisoAutoguardadoFallidoRef.current = true;
          const motivo = err instanceof Error && err.message ? `${err.message}. ` : '';
          toast.error('No se pudieron guardar las configuraciones en el servidor', {
            description: `${motivo}Los cambios siguen en pantalla: revisa la conexión y pulsa "Guardar Cambios".`,
            duration: 8000,
          });
        }
      }
    }, 1500); // 1.5s debounce
    autosaveTimerRef.current = timer;

    return () => {
      clearTimeout(timer);
      if (autosaveTimerRef.current === timer) {
        autosaveTimerRef.current = null;
      }
    };
    // `cambiosPendientes` y `categoriasDocumentos` deben estar aquí: sin ellos el
    // efecto no se re-ejecutaba al editar categorías de documentos (no se
    // autoguardaban) ni al marcar cambios sin que mutara ninguna otra lista.
  }, [cambiosPendientes, configuraciones, ejesEstrategicos, tiposIndicadores, tiposRequerimientos, organismosControl, entesControlPM, categoriasDocumentos, destinatariosInforme, entesSolicitantesInforme, tiposFuenteNormativa, rolesResponsablesTermino]);

  // Limpiar estado 'saved' / 'error' de vuelta a 'idle' después de unos segundos
  useEffect(() => {
    if (savingStatus === 'saved' || savingStatus === 'error') {
      const timer = setTimeout(() => {
        setSavingStatus('idle');
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [savingStatus]);

  // Restablecer: devuelve la configuración al último estado guardado (no a los valores de
  // fábrica). Descarta lo que quedó sin guardar, por ejemplo tras un autoguardado fallido.
  const restablecerDefecto = () => {
    const guardado = ultimoGuardadoRef.current;
    if (!guardado) {
      toast.info('No hay cambios sin guardar', {
        description: 'La configuración ya está en su último estado guardado',
        duration: 3000
      });
      return;
    }

    setConfiguraciones(guardado.configuraciones);
    setEjesEstrategicos(guardado.ejesEstrategicos);
    setTiposIndicadores(guardado.tiposIndicadores);
    setTiposRequerimientos(guardado.tiposRequerimientos);
    setOrganismosControl(guardado.organismosControl);
    setEntesControlPM(guardado.entesControlPM);
    setCategoriasDocumentos(guardado.categoriasDocumentos);
    setDestinatariosInforme(guardado.destinatariosInforme);
    setEntesSolicitantesInforme(guardado.entesSolicitantesInforme);
    setTiposFuenteNormativa(guardado.tiposFuenteNormativa);
    setRolesResponsablesTermino(guardado.rolesResponsablesTermino);
    setRolesResponsablesIndicador(guardado.rolesResponsablesIndicador);

    // Una escritura fallida deja la edición en la caché local (se guarda antes de llamar
    // al backend): hay que devolverla al estado restaurado o reaparecería al recargar.
    try {
      localStorage.setItem('sigl-configuraciones', JSON.stringify(guardado.configuraciones));
      localStorage.setItem(CLAVE_EJES_ESTRATEGICOS, JSON.stringify(guardado.ejesEstrategicos));
      localStorage.setItem('sigl-tipos-indicadores', JSON.stringify(guardado.tiposIndicadores));
      localStorage.setItem('sigl-tipos-requerimientos', JSON.stringify(guardado.tiposRequerimientos));
      localStorage.setItem('sigl-organismos-control', JSON.stringify(guardado.organismosControl));
      localStorage.setItem(CLAVE_ENTES_CONTROL_PM, JSON.stringify(guardado.entesControlPM));
      localStorage.setItem('sigl-categorias-documentos', JSON.stringify(guardado.categoriasDocumentos));
      localStorage.setItem(CLAVES_LISTAS_TERMINOS_INFORMES.destinatariosInforme, JSON.stringify(guardado.destinatariosInforme));
      localStorage.setItem(CLAVES_LISTAS_TERMINOS_INFORMES.entesSolicitantesInforme, JSON.stringify(guardado.entesSolicitantesInforme));
      localStorage.setItem(CLAVES_LISTAS_TERMINOS_INFORMES.tiposFuenteNormativa, JSON.stringify(guardado.tiposFuenteNormativa));
      localStorage.setItem(CLAVES_LISTAS_TERMINOS_INFORMES.rolesResponsablesTermino, JSON.stringify(guardado.rolesResponsablesTermino));
      localStorage.setItem(CLAVE_ROLES_RESPONSABLES_INDICADOR, JSON.stringify(guardado.rolesResponsablesIndicador));
    } catch (error) {
      console.warn('⚠️ No se pudo actualizar la caché local de configuraciones:', error);
    }

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    ultimoGuardadoRef.current = null;
    usuarioEditoRef.current = false;
    avisoAutoguardadoFallidoRef.current = false;
    clavesModificadasRef.current.clear();
    setCambiosPendientes(false);
    setSavingStatus('idle');
    toast.success('Configuraciones restablecidas', {
      description: 'Se restauró el último estado guardado',
      duration: 3000
    });
  };

  const value: ConfiguracionesSIGLContextType = {
    configuraciones,
    ejesEstrategicos,
    tiposIndicadores,
    tiposRequerimientos,
    organismosControl,
    entesControlPM,
    categoriasDocumentos,
    destinatariosInforme,
    entesSolicitantesInforme,
    tiposFuenteNormativa,
    rolesResponsablesTermino,
    rolesResponsablesIndicador,
    cambiosPendientes,
    getConfiguracionModulo,
    getEstadosActivos,
    getTiposProcesosActivos,
    getTiposAutosActivos,
    getTiposActuacionesActivos,
    getMediosControlActivos,
    getTiposExcepcionesActivos,
    getCausalesEspecificasActivas,
    getDependenciasActivas,
    getEjesEstrategicosActivos,
    getTiposIndicadoresActivos,
    getTiposRequerimientosActivos,
    getOrganismosControlActivos,
    getEntesControlPMActivos,
    getCategoriasDocumentosActivas,
    getDestinatariosInformeActivos,
    getEntesSolicitantesInformeActivos,
    getTiposFuenteNormativaActivos,
    getRolesResponsablesTermino,
    getRolesResponsablesIndicador,
    actualizarConfiguraciones,
    actualizarEjesEstrategicos,
    actualizarTiposIndicadores,
    actualizarTiposRequerimientos,
    actualizarOrganismosControl,
    actualizarEntesControlPM,
    actualizarCategoriasDocumentos,
    actualizarDestinatariosInforme,
    actualizarEntesSolicitantesInforme,
    actualizarTiposFuenteNormativa,
    actualizarRolesResponsablesTermino,
    actualizarRolesResponsablesIndicador,
    guardarConfiguraciones,
    restablecerDefecto,
    setCambiosPendientes: marcarCambiosPendientes,
    savingStatus,
  };

  return (
    <ConfiguracionesSIGLContext.Provider value={value}>
      {children}
    </ConfiguracionesSIGLContext.Provider>
  );
}

// ============ HOOK PERSONALIZADO ============

export function useConfiguracionesSIGL() {
  const context = useContext(ConfiguracionesSIGLContext);
  // Debug log
  if (context === undefined) {
    console.error('❌ useConfiguracionesSIGL: Context is undefined. Provider missing or module mismatch?');
  }
  if (context === undefined) {
    throw new Error('useConfiguracionesSIGL debe ser usado dentro de ConfiguracionesSIGLProvider');
  }
  return context;
}

export function useConfiguracionesSIGLOpcional() {
  return useContext(ConfiguracionesSIGLContext);
}

// ============ HOOK PARA MÓDULO ESPECÍFICO ============

export function useConfiguracionModulo(moduloId: string) {
  const { getConfiguracionModulo, getEstadosActivos, getTiposProcesosActivos, getTiposAutosActivos, getTiposActuacionesActivos, getMediosControlActivos, getTiposExcepcionesActivos, getCausalesEspecificasActivas, getDependenciasActivas } = useConfiguracionesSIGL();

  return {
    configuracion: getConfiguracionModulo(moduloId),
    estadosActivos: getEstadosActivos(moduloId),
    tiposProcesosActivos: getTiposProcesosActivos(moduloId),
    tiempos: getConfiguracionModulo(moduloId)?.tiempos || [],
    tiposAutosActivos: getTiposAutosActivos(moduloId),
    tiposActuacionesActivos: getTiposActuacionesActivos(moduloId),
    mediosControlActivos: getMediosControlActivos(moduloId),
    tiposExcepcionesActivos: getTiposExcepcionesActivos(moduloId),
    causalesEspecificasActivas: getCausalesEspecificasActivas(moduloId),
    dependenciasActivas: getDependenciasActivas(moduloId),
  };
}