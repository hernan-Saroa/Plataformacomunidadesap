/**
 * Parametrización exclusiva del módulo de Gestión de Infraestructura (UMI):
 *  - Umbral de alerta preventiva de consumo de tiempo ANS (70% por defecto) y parámetros de escalamiento.
 *  - Canales de notificación por grupo funcional de eventos (Correo y campana por defecto).
 *
 * Almacenado exclusivamente en "infrastructure-management".catalogo_item (catalogo = 'PARAMETRO_UMI')
 * sin alterar la configuración global de notifications-service ni otros módulos de la plataforma.
 */

export const COD_PARAM_ALERTAS_ESCALAMIENTO = 'PARAM_ALERTAS_ESCALAMIENTO_CONFIG';
export const COD_PARAM_NOTIFICACIONES_UMI = 'PARAM_NOTIFICACIONES_UMI_CONFIG';

export type CanalNotificacionUmi = 'AMBOS' | 'CORREO' | 'CAMPANA';

export type GrupoEventoNotificacionUmi =
  | 'RADICACION'
  | 'REMISION_TI'
  | 'ASIGNACION_TECNICO'
  | 'VALORACION_INSUMOS'
  | 'CONTRATACION_VOBO'
  | 'CIERRE_CONFORMIDAD'
  | 'ALERTA_ANS'
  | 'EMERGENCIA_CRITICA';

export interface AlertasAnsConfigData {
  porcentajePrealertaSla: number;
  alertaPrealertaActiva: boolean;
  horasEscalamientoPostVencimiento: number;
  rolEscalamientoVencimiento: string;
  horasConfirmacionEmergencia: number;
  rolConfirmacionEmergencia: string;
  responsableMantenimientoMayorEmail: string;
  modificadoPor?: string;
  fechaModificacion?: string;
}

export interface EventoNotificacionUmiConfig {
  activo: boolean;
  canal: CanalNotificacionUmi;
}

export interface NotificacionesUmiConfigData {
  activo: boolean;
  canalPorDefecto: CanalNotificacionUmi;
  eventos: Record<GrupoEventoNotificacionUmi, EventoNotificacionUmiConfig>;
  modificadoPor?: string;
  fechaModificacion?: string;
}

export interface EventoNotificacionUmiMeta {
  grupo: GrupoEventoNotificacionUmi;
  nombre: string;
  descripcion: string;
  destinatarios: string;
  clavesEvento: string[];
  soloCorreoExterno?: boolean;
}

export interface PoliticaNotificacionResuelta {
  enviarCorreo: boolean;
  enviarCampana: boolean;
  grupo: GrupoEventoNotificacionUmi | null;
  canalAplicado: CanalNotificacionUmi;
  motivoOmision?: string;
}

export const CANALES_VALIDOS_UMI: ReadonlyArray<CanalNotificacionUmi> = [
  'AMBOS',
  'CORREO',
  'CAMPANA',
];

export const CATALOGO_EVENTOS_NOTIFICACION_UMI: ReadonlyArray<EventoNotificacionUmiMeta> = [
  {
    grupo: 'RADICACION',
    nombre: 'Radicación de nueva solicitud',
    descripcion: 'Confirmación al solicitante con número de radicado y aviso a encargados UMI.',
    destinatarios: 'Solicitante y Encargados UMI',
    clavesEvento: ['SOLICITUD_RADICADA', 'SOLICITUD_RADICADA_ENCARGADO'],
  },
  {
    grupo: 'REMISION_TI',
    nombre: 'Enrutamiento / Remisión a TI (OTIC)',
    descripcion: 'Aviso al solicitante y despacho al buzón de la Oficina de Tecnologías de la Información.',
    destinatarios: 'Solicitante y Buzón OTIC',
    clavesEvento: [
      'UMI_OTIC_SOLICITUD_RADICADA',
      'UMI_OTIC_REMITIDA_TI',
      'SOLICITUD_REMITIDA_TI',
    ],
  },
  {
    grupo: 'ASIGNACION_TECNICO',
    nombre: 'Asignación y redistribución de técnico',
    descripcion: 'Notificación de asignación inicial, aprobación con técnico o redistribución de carga.',
    destinatarios: 'Solicitante y Técnico asignado',
    clavesEvento: [
      'SOLICITUD_ASIGNADA',
      'SOLICITUD_ASIGNADA_TECNICO',
      'SOLICITUD_REDISTRIBUIDA_TECNICO',
      'SOLICITUD_REASIGNADA_TECNICO',
    ],
  },
  {
    grupo: 'VALORACION_INSUMOS',
    nombre: 'Valoración técnica, ejecución e insumos',
    descripcion: 'Inicio de atención en campo, espera de insumos, recepción confirmada y novedades de verificación.',
    destinatarios: 'Solicitante, Técnico y Encargados UMI',
    clavesEvento: [
      'UMI_SOLICITUD_EN_PROGRESO',
      'UMI_VALORACION_INICIO_EJECUCION',
      'UMI_VALORACION_REQUIERE_INSUMOS',
      'SOLICITUD_EN_ESPERA_INSUMOS',
      'RECEPCION_INSUMOS_CONFIRMADA',
      'RECEPCION_INSUMOS_CONFIRMADA_TECNICO',
      'UMI_INSUMOS_VERIFICACION_NOVEDAD',
      'SOLICITUD_CERRADA_SIN_INSUMOS',
    ],
  },
  {
    grupo: 'CONTRATACION_VOBO',
    nombre: 'Visto Bueno (VoBo) y trámite contractual',
    descripcion: 'Avisos de mantenimiento mayor que requiere contratación, avales VoBo y vinculación contractual.',
    destinatarios: 'Solicitante y Encargados UMI / Coordinación GIM',
    clavesEvento: [
      'UMI_VALORACION_REQUIERE_CONTRATACION',
      'SOLICITUD_TRAMITE_CONTRACTUAL',
      'UMI_VOBO_EMITIDO',
      'UMI_VOBO_REVISADO',
    ],
  },
  {
    grupo: 'CIERRE_CONFORMIDAD',
    nombre: 'Cierre técnico, conformidad y cierre automático',
    descripcion: 'Solicitud de confirmación de cierre, confirmación/rechazo con reapertura y cierre por vencimiento.',
    destinatarios: 'Solicitante, Técnico y Encargados UMI',
    clavesEvento: [
      'UMI_CONFORMIDAD_CIERRE_TECNICO_PENDIENTE',
      'UMI_CIERRE_TECNICO_REGISTRADO_ENCARGADO',
      'UMI_CONFORMIDAD_CONFIRMADA_SOLICITANTE',
      'UMI_CONFORMIDAD_CONFIRMADA_TECNICO',
      'UMI_CONFORMIDAD_CONFIRMADA_ENCARGADO',
      'UMI_CONFORMIDAD_RECHAZADA_Y_REABIERTA_SOLICITANTE',
      'UMI_CONFORMIDAD_RECHAZADA_Y_REABIERTA_TECNICO',
      'UMI_CONFORMIDAD_RECHAZADA_ENCARGADO',
      'UMI_CONFORMIDAD_SIN_RESPUESTA_SOLICITANTE',
    ],
  },
  {
    grupo: 'ALERTA_ANS',
    nombre: 'Alerta preventiva de consumo ANS',
    descripcion: 'Aviso preventivo al alcanzar el porcentaje configurado de consumo del tiempo límite ANS.',
    destinatarios: 'Encargados UMI y Técnico asignado',
    clavesEvento: ['UMI_ALERTA_70_ANS', 'UMI_ALERTA_70_ANS_TECNICO'],
  },
  {
    grupo: 'EMERGENCIA_CRITICA',
    nombre: 'Emergencia crítica y confirmación inmediata',
    descripcion: 'Alertas prioritarias ante incidentes urgentes/críticos y confirmación de atención al solicitante.',
    destinatarios: 'Encargados UMI / Coordinación GIM y Solicitante',
    clavesEvento: ['UMI_EMERGENCIA_CRITICA', 'EMERGENCIA_CONFIRMADA_SOLICITANTE'],
  },
];

const MAPA_CLAVE_A_GRUPO: ReadonlyMap<string, GrupoEventoNotificacionUmi> = (() => {
  const m = new Map<string, GrupoEventoNotificacionUmi>();
  for (const item of CATALOGO_EVENTOS_NOTIFICACION_UMI) {
    for (const clave of item.clavesEvento) {
      m.set(clave.toUpperCase(), item.grupo);
    }
  }
  return m;
})();

export const DEFAULT_ALERTAS_ANS_CONFIG: AlertasAnsConfigData = {
  porcentajePrealertaSla: 70,
  alertaPrealertaActiva: true,
  horasEscalamientoPostVencimiento: 72,
  rolEscalamientoVencimiento: 'ADMINISTRADOR_FUNCIONAL_INFRA',
  horasConfirmacionEmergencia: 2,
  rolConfirmacionEmergencia: 'ADMINISTRADOR_FUNCIONAL_INFRA',
  responsableMantenimientoMayorEmail: 'ivan.cespedes@esap.edu.co',
};

export function construirEventosNotificacionPorDefecto(
  canal: CanalNotificacionUmi = 'AMBOS',
): Record<GrupoEventoNotificacionUmi, EventoNotificacionUmiConfig> {
  return {
    RADICACION: { activo: true, canal },
    REMISION_TI: { activo: true, canal },
    ASIGNACION_TECNICO: { activo: true, canal },
    VALORACION_INSUMOS: { activo: true, canal },
    CONTRATACION_VOBO: { activo: true, canal },
    CIERRE_CONFORMIDAD: { activo: true, canal },
    ALERTA_ANS: { activo: true, canal },
    EMERGENCIA_CRITICA: { activo: true, canal },
  };
}

export const DEFAULT_NOTIFICACIONES_UMI_CONFIG: NotificacionesUmiConfigData = {
  activo: true,
  canalPorDefecto: 'AMBOS',
  eventos: construirEventosNotificacionPorDefecto('AMBOS'),
};

export function normalizarCanalNotificacionUmi(
  valor: unknown,
  fallback: CanalNotificacionUmi = 'AMBOS',
): CanalNotificacionUmi {
  const txt = String(valor ?? '').trim().toUpperCase();
  if (txt === 'AMBOS' || txt === 'CORREO' || txt === 'CAMPANA') {
    return txt;
  }
  return fallback;
}

export function normalizarAlertasAnsConfig(raw: any): AlertasAnsConfigData {
  const meta = raw && typeof raw === 'object' ? raw : {};
  const pctRaw = Number(meta.porcentajePrealertaSla ?? DEFAULT_ALERTAS_ANS_CONFIG.porcentajePrealertaSla);
  const porcentajePrealertaSla = Number.isFinite(pctRaw)
    ? Math.min(99, Math.max(10, Math.round(pctRaw)))
    : DEFAULT_ALERTAS_ANS_CONFIG.porcentajePrealertaSla;

  const escRaw = Number(
    meta.horasEscalamientoPostVencimiento ?? DEFAULT_ALERTAS_ANS_CONFIG.horasEscalamientoPostVencimiento,
  );
  const horasEscalamientoPostVencimiento = Number.isFinite(escRaw)
    ? Math.min(720, Math.max(1, Math.round(escRaw)))
    : DEFAULT_ALERTAS_ANS_CONFIG.horasEscalamientoPostVencimiento;

  const emRaw = Number(
    meta.horasConfirmacionEmergencia ?? DEFAULT_ALERTAS_ANS_CONFIG.horasConfirmacionEmergencia,
  );
  const horasConfirmacionEmergencia = Number.isFinite(emRaw)
    ? Math.min(72, Math.max(1, Math.round(emRaw)))
    : DEFAULT_ALERTAS_ANS_CONFIG.horasConfirmacionEmergencia;

  const emailMayor = String(
    meta.responsableMantenimientoMayorEmail ?? DEFAULT_ALERTAS_ANS_CONFIG.responsableMantenimientoMayorEmail,
  ).trim();

  return {
    porcentajePrealertaSla,
    alertaPrealertaActiva:
      meta.alertaPrealertaActiva !== undefined
        ? Boolean(meta.alertaPrealertaActiva)
        : DEFAULT_ALERTAS_ANS_CONFIG.alertaPrealertaActiva,
    horasEscalamientoPostVencimiento,
    rolEscalamientoVencimiento:
      String(meta.rolEscalamientoVencimiento ?? DEFAULT_ALERTAS_ANS_CONFIG.rolEscalamientoVencimiento).trim() ||
      DEFAULT_ALERTAS_ANS_CONFIG.rolEscalamientoVencimiento,
    horasConfirmacionEmergencia,
    rolConfirmacionEmergencia:
      String(meta.rolConfirmacionEmergencia ?? DEFAULT_ALERTAS_ANS_CONFIG.rolConfirmacionEmergencia).trim() ||
      DEFAULT_ALERTAS_ANS_CONFIG.rolConfirmacionEmergencia,
    responsableMantenimientoMayorEmail: emailMayor || DEFAULT_ALERTAS_ANS_CONFIG.responsableMantenimientoMayorEmail,
    ...(meta.modificadoPor ? { modificadoPor: String(meta.modificadoPor) } : {}),
    ...(meta.fechaModificacion ? { fechaModificacion: String(meta.fechaModificacion) } : {}),
  };
}

export function normalizarNotificacionesUmiConfig(raw: any): NotificacionesUmiConfigData {
  const meta = raw && typeof raw === 'object' ? raw : {};
  const canalPorDefecto = normalizarCanalNotificacionUmi(meta.canalPorDefecto, 'AMBOS');
  const eventosRaw = meta.eventos && typeof meta.eventos === 'object' ? meta.eventos : {};
  const eventosBase = construirEventosNotificacionPorDefecto(canalPorDefecto);

  for (const item of CATALOGO_EVENTOS_NOTIFICACION_UMI) {
    const ev = eventosRaw[item.grupo];
    if (ev && typeof ev === 'object') {
      eventosBase[item.grupo] = {
        activo: ev.activo !== undefined ? Boolean(ev.activo) : true,
        canal: normalizarCanalNotificacionUmi(ev.canal, canalPorDefecto),
      };
    }
  }

  return {
    activo: meta.activo !== undefined ? Boolean(meta.activo) : true,
    canalPorDefecto,
    eventos: eventosBase,
    ...(meta.modificadoPor ? { modificadoPor: String(meta.modificadoPor) } : {}),
    ...(meta.fechaModificacion ? { fechaModificacion: String(meta.fechaModificacion) } : {}),
  };
}

export function resolverGrupoEventoNotificacionUmi(
  tipoEvento: string | undefined | null,
): GrupoEventoNotificacionUmi | null {
  const key = String(tipoEvento ?? '').trim().toUpperCase();
  if (!key) return null;
  const directo = MAPA_CLAVE_A_GRUPO.get(key);
  if (directo) return directo;

  // Fallback heurístico para eventos futuros dentro de Infraestructura
  if (key.includes('OTIC') || key.includes('REMITIDA_TI')) return 'REMISION_TI';
  if (key.includes('ALERTA_70') || key.includes('ANS')) return 'ALERTA_ANS';
  if (key.includes('EMERGENCIA')) return 'EMERGENCIA_CRITICA';
  if (key.includes('CONFORMIDAD') || key.includes('CIERRE_TECNICO')) return 'CIERRE_CONFORMIDAD';
  if (key.includes('VOBO') || key.includes('CONTRACTUAL') || key.includes('CONTRATACION')) return 'CONTRATACION_VOBO';
  if (key.includes('ASIGNADA') || key.includes('REDISTRIB') || key.includes('REASIGN')) return 'ASIGNACION_TECNICO';
  if (key.includes('INSUMOS') || key.includes('VALORACION') || key.includes('PROGRESO')) return 'VALORACION_INSUMOS';
  if (key.includes('RADICAD')) return 'RADICACION';
  return null;
}

export function resolverPoliticaNotificacionUmi(
  config: NotificacionesUmiConfigData,
  tipoEvento: string | undefined | null,
): PoliticaNotificacionResuelta {
  const grupo = resolverGrupoEventoNotificacionUmi(tipoEvento);

  if (config.activo === false) {
    return {
      enviarCorreo: false,
      enviarCampana: false,
      grupo,
      canalAplicado: config.canalPorDefecto,
      motivoOmision: 'notificaciones_infra_desactivadas',
    };
  }

  const eventoCfg = grupo ? config.eventos[grupo] : undefined;
  if (eventoCfg && eventoCfg.activo === false) {
    return {
      enviarCorreo: false,
      enviarCampana: false,
      grupo,
      canalAplicado: eventoCfg.canal,
      motivoOmision: `evento_${grupo}_desactivado`,
    };
  }

  const canal = normalizarCanalNotificacionUmi(eventoCfg?.canal, config.canalPorDefecto);
  return {
    enviarCorreo: canal === 'AMBOS' || canal === 'CORREO',
    enviarCampana: canal === 'AMBOS' || canal === 'CAMPANA',
    grupo,
    canalAplicado: canal,
  };
}
