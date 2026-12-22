/** Tipos del módulo de Contratación — HU EFDS-1146 (estudio previo, numeral 3.1). */

/**
 * Cómo se diligencia un campo.
 *
 * Los cinco primeros vienen del estudio previo. Los cuatro últimos los agrega
 * la configuración de etapas: son las formas en que se cierran las actividades
 * del resto del proceso —se adjunta algo, se fecha, se confirma, o alguien da
 * su visto bueno—. `responsable` declara que hace falta una aprobación; a quién
 * se le pide lo elige el gestor al diligenciar, porque cambia en cada proceso.
 */
export type TipoCampo =
  | 'texto'
  | 'texto_largo'
  | 'numero'
  | 'moneda'
  | 'seleccion'
  | 'archivo'
  | 'fecha'
  | 'casilla'
  | 'responsable';

/**
 * BORRADOR → EN_REVISION → APROBADO
 *                        ↘ DEVUELTO → BORRADOR (el gestor corrige y reenvía)
 */
/**
 * `NEGADO` no es `DEVUELTO` (EFDS-1183): devuelta, la actividad vuelve a
 * borrador y el área la corrige; negada, no se toca más y el proceso termina.
 */
export type EstadoActividad =
  | 'BORRADOR'
  | 'EN_REVISION'
  | 'APROBADO'
  | 'DEVUELTO'
  | 'NO_APLICA'
  | 'NEGADO';

/** El archivo que acompaña una devolución: las correcciones marcadas (migración 091). */
export interface SoporteDeDevolucion {
  nombre: string;
  descargaUrl: string | null;
  mimeType: string | null;
}

export interface RevisionEstudioPrevio {
  id: string;
  decision: 'APROBADO' | 'DEVUELTO' | 'NEGADO';
  observaciones?: string;
  versionRevisada: number;
  revisadoPor: string;
  createdAt: string;
  /** Las correcciones marcadas que acompañan una devolución (puede haber varias). */
  soportes?: SoporteDeDevolucion[];
}

/** Definición de un campo del formulario; llega del backend, no está en código. */
export interface CampoFormulario {
  id: string;
  numeral: string;
  codigo: string;
  etiqueta: string;
  ayuda?: string;
  tipo: TipoCampo;
  obligatorio: boolean;
  grupo?: string;
  orden: number;
  opciones?: string[];
  /** Se muestra pero no se edita: su valor vive en el proceso, no en el formulario. */
  soloLectura?: boolean;
}

/** Funcionario de auth.personas, para los campos que nombran a alguien. */
export interface Persona {
  id: string;
  nombre: string;
  email?: string;
  /** Cargo en auth.cargos; `null` si gestión de personas aún no se lo asignó. */
  cargo?: string | null;
}

/** Dependencia de auth.dependencias, el catálogo transversal de la ESAP. */
export interface Dependencia {
  id: string;
  nombre: string;
}

/**
 * Modalidad de selección: es la columna de la matriz de flujo, así que
 * determina qué actividades aplican al proceso. Se elige al crearlo.
 */
export interface Modalidad {
  codigo: string;
  nombre: string;
  orden: number;
}

/**
 * Desde la 103 el CDP se carga ya EXPEDIDO. SOLICITADO, VERIFICADO y RECHAZADO
 * quedan de cuando el aplicativo lo tramitaba con la Financiera.
 */
export type EstadoCdp = 'SOLICITADO' | 'VERIFICADO' | 'EXPEDIDO' | 'RECHAZADO' | 'ANULADO';

export type OrigenCdp = 'ETAPA_4' | 'SOLICITADO_EN_ETAPA_3' | 'REGISTRADO_EN_ETAPA_3';

/** El CDP visto desde el estudio previo (3.1), antes de enviarlo a revisión. */
export interface CdpDelEstudioPrevio {
  /** False en las modalidades que no comprometen gasto. */
  aplica: boolean;
  /** Si la modalidad exige el CDP cargado para enviar el estudio previo. */
  obligatorio: boolean;
  /**
   * Si la modalidad tiene etapa 4. Sin ella (Persona Natural, 165) el CDP solo
   * se carga aquí y es el que respalda el registro presupuestal.
   */
  recorreEtapa4?: boolean;
  /**
   * El CDP en curso. Desde la 103 se carga ya expedido; uno solicitado o
   * verificado solo puede venir de antes, cuando el aplicativo lo tramitaba.
   */
  cdp: Cdp | null;
  /** Todos los CDP en curso: el proceso puede llevar uno o más (152). */
  cdps?: Cdp[];
  /** Lo que suman los expedidos. */
  valorTotal?: number | null;
  cubreValorEstimado?: boolean;
  advertencia?: string | null;
  permiteRadicar: boolean;
  motivo: string | null;
  /** Si quien mira puede cargar, corregir o retirar (lo decide el backend). */
  puedeGestionar: boolean;
}

/** Configuración: si una modalidad exige el CDP antes de radicar el estudio previo. */
export interface CdpAntesDeRadicar {
  modalidad: string;
  nombre: string;
  aplicaCdp: boolean;
  obligatorio: boolean;
  fundamento: string | null;
  confirmado: boolean;
  actualizadoPor: string | null;
  updatedAt: string | null;
}

export interface Cdp {
  id: string;
  numero: string | null;
  valor: number | null;
  rubro: string | null;
  /** Por el prefijo (C inversión, A funcionamiento) o elegido y justificado (160, AJU-004). */
  tipoRubro?: 'INVERSION' | 'FUNCIONAMIENTO' | 'SERVICIO_DEUDA' | 'OTRO' | null;
  tipoRubroJustificacion?: string | null;
  /** El certificado cargado, para consultarlo o descargarlo (AJU-005). */
  soporte?: { nombre: string; descargaUrl: string | null; mimeType: string | null } | null;
  fechaExpedicion: string | null;
  vigenciaFiscal: number | null;
  estado: EstadoCdp;
  observaciones: string | null;
  documentoId: string | null;
  solicitadoPor: string | null;
  solicitadoAt?: string;
  expedidoPor: string | null;
  /**
   * De dónde salió: cargado en la 4.2 (o, antes de la 103, tramitado en la
   * etapa 4), pedido desde el estudio previo antes de la 103, o cargado por el
   * área desde el estudio previo.
   */
  origen?: OrigenCdp;
  /** Avisa si el CDP no alcanza a cubrir el valor estimado del proceso. */
  advertencia?: string | null;
  cubreValorEstimado?: boolean;
  /** Lo que suman todos los CDP expedidos del proceso (152). */
  valorTotal?: number | null;
}

export interface EstadoRespaldo {
  /** False en las modalidades que no comprometen gasto. */
  aplica: boolean;
  /** El primero expedido, para quien todavía lee uno solo. */
  cdp: Cdp | null;
  /** Todos los CDP en curso del proceso, del primero al último (152). */
  cdps?: Cdp[];
  /** Lo que suman los expedidos: es lo que respalda el gasto. */
  valorTotal?: number | null;
  cubreValorEstimado?: boolean;
  advertencia?: string | null;
  /** La 4.2 sigue en manos del área: se puede agregar otro CDP. */
  puedeAgregar?: boolean;
  /** Hay CDP cargados y la 4.2 sigue abierta: se puede enviar. */
  puedeEnviar?: boolean;
  /** Los CDP que se pueden corregir o quitar desde la 4.2 (también los de la 3.1 ya aprobada). */
  corregibles?: string[];
  /** Existe el certificado: la partida quedó apartada para el proceso. */
  expedido: boolean;
  soporteAdjunto: boolean;
  /** Lo que de verdad decide si el proceso avanza. */
  puedeAbrirse: boolean;
  motivo: string | null;
  /** Si quien mira puede cargar el CDP (4.2). Lo resuelve el backend con los roles del token. */
  puedeCargar: boolean;
  /** Si lo cargado se puede corregir: la 4.2 se retiró de aprobación o la devolvieron (BUG-001). */
  puedeCorregir?: boolean;
}

/**
 * Estado del plazo de publicidad del proyecto de pliego (EFDS-1150).
 *
 * SIN_PLAZO no es "todo bien": es que la modalidad no tiene plazo parametrizado
 * o que aún no se ha registrado la publicación. Decirlo es distinto de decir
 * que el término está vigente.
 */
export type EstadoPlazo = 'VIGENTE' | 'POR_VENCER' | 'VENCIDO' | 'SIN_PLAZO';

export interface PublicacionPliego {
  id: string;
  /** Fecha real de publicación en SECOP II. Arranca el conteo del plazo. */
  fechaPublicacion: string;
  /** Plazo vigente el día del registro, congelado. */
  plazoDiasHabiles: number | null;
  fechaVencimiento: string | null;
  secopNumero: string | null;
  secopUrl: string | null;
  /** La evidencia es obligatoria: no hay publicación registrada sin soporte. */
  documentoId: string;
  publicadoPor: string | null;
}

export interface EstadoPublicacion {
  /** False en las modalidades que no tienen pliego que publicar. */
  aplica: boolean;
  publicacion: PublicacionPliego | null;
  /** Plazo configurado para la modalidad, aunque aún no se haya publicado. */
  plazo: { diasHabiles: number; confirmado: boolean; fundamento: string | null } | null;
  /** Positivo: quedan. Cero: vence hoy. Negativo: venció hace esos días. */
  diasHabilesRestantes: number | null;
  estadoPlazo: EstadoPlazo;
  /** Por qué el plazo mostrado puede no ser de fiar. */
  advertencia: string | null;
  /** Lo resuelve el backend con los roles del token, no el cliente. */
  puedeRegistrar: boolean;
  /**
   * La llave de pruebas: dar por terminado el plazo sin esperar los días
   * hábiles. Solo llega en true a quien tiene `contratacion.plazo.terminar`
   * —hoy, el superadministrador— y solo mientras el término siga corriendo.
   */
  puedeTerminarPlazo: boolean;
}

/** Plazo de publicidad configurado para una modalidad (EFDS-1387). */
export interface PlazoModalidad {
  diasHabiles: number;
  /** De dónde sale la cifra: norma o acta que la respalda. */
  fundamento: string | null;
  /** False mientras la Dirección de Contratación no valide el número. */
  confirmado: boolean;
  actualizadoEn: string;
}

export interface ModalidadConPlazo {
  modalidad: string;
  nombre: string;
  orden: number;
  /** False cuando la modalidad no lleva proyecto de pliego que publicar. */
  aplicaPublicacion: boolean;
  motivoExclusion: string | null;
  /** Null cuando la modalidad todavía no tiene plazo configurado. */
  plazo: PlazoModalidad | null;
}

export interface PlazosPublicacion {
  /** Lo decide el backend según los roles del token, no el cliente. */
  puedeEditar: boolean;
  modalidades: ModalidadConPlazo[];
}

/** Observación de un interesado al proyecto de pliego publicado (EFDS-1151). */
export interface ObservacionPliego {
  id: string;
  /** El interesado tal como aparece en SECOP; opcional. */
  presentadoPor: string | null;
  /** Opcional: una observación anónima igual hay que responderla. */
  identificacion: string | null;
  /** Fecha en que se presentó, no la del registro. */
  fechaPresentacion: string;
  asunto: string | null;
  /** La observación general del interesado. */
  contenido: string;
  /** Congelado al registrar: llegó después de vencido el plazo de publicidad. */
  fueraDeTermino: boolean;
  documentoId: string | null;
  /** Archivos con el detalle de lo que observó. */
  soportesDocumentoIds: string[];
  /** El documento de respuestas; en una respuesta general, el mismo para todos. */
  respuestaSoportesIds: string[];
  respuestaGeneral: boolean;
  registradoPor: string | null;
  respuesta: string | null;
  respondidaPor: string | null;
  respondidaAt: string | null;
  /** Si llevó a modificar el pliego. Informativo: puede quedar sin decir. */
  modificoPliego: boolean | null;
}

export interface EstadoObservaciones {
  /** False en las modalidades sin etapa de observaciones al proyecto de pliego. */
  aplica: boolean;
  /** Sin pliego publicado no hay sobre qué observar. */
  publicado: boolean;
  observaciones: ObservacionPliego[];
  resumen: { total: number; pendientes: number; fueraDeTermino: number };
  plazoVencido: boolean;
  /** La actividad 5.6 ya está dada por cumplida. */
  cumplida: boolean;
  /** Solo con el plazo vencido y sin ninguna observación recibida. */
  puedeCerrarse: boolean;
  /** Lo resuelve el backend con los roles del token, no el cliente. */
  puedeGestionar: boolean;
  /**
   * La llave de pruebas: dar por terminado el plazo sin esperar los días
   * hábiles. Solo llega en true a quien tiene `contratacion.plazo.terminar`
   * —hoy, el superadministrador— y solo mientras el término siga corriendo.
   */
  puedeTerminarPlazo: boolean;
}

/** Manifestación de interés de una MIPYME en participar (EFDS-1151). */
export interface ManifestacionMipyme {
  id: string;
  nombre: string;
  identificacion: string;
  fechaPresentacion: string;
  documentoId: string | null;
  registradoPor: string | null;
}

/**
 * Una de las dos condiciones que habilitan la limitación.
 *
 * `cumple: null` es "no se pudo evaluar", que no es lo mismo que "no cumple":
 * no saber cuánto vale el proceso y saber que excede el tope llevan a
 * decisiones distintas.
 */
export interface CondicionMipyme {
  cumple: boolean | null;
  detalle: string;
}

export interface CondicionesMipyme {
  valor: CondicionMipyme;
  manifestaciones: CondicionMipyme;
  /** Solo true si ambas se pudieron evaluar y ambas se cumplen. */
  cumplidas: boolean;
  topeEnPesos: number | null;
}

/** Lo que la entidad resolvió, con las condiciones del día congeladas. */
export interface DecisionMipyme {
  id: string;
  limitado: boolean;
  condicionesCumplidas: boolean;
  manifestacionesContadas: number;
  valorProceso: number | null;
  topeValorAplicado: number | null;
  unidadTopeAplicada: string | null;
  /**
   * Salario con el que se convirtió el tope a pesos. Null si el tope se aplicó
   * en pesos, o si la decisión es anterior a que se empezara a guardar.
   */
  smmlvAplicado: number | null;
  minimoManifestaciones: number | null;
  /** Obligatorio cuando la decisión se aparta del cálculo. */
  motivo: string | null;
  documentoId: string | null;
  decididoPor: string | null;
  decididoAt: string;
}

/** Una de las dos condiciones configuradas de la limitación (EFDS-1393). */
export interface ParametroMipyme {
  clave: 'TOPE_VALOR' | 'MINIMO_MANIFESTACIONES';
  valor: number;
  /** Null en el mínimo de manifestaciones, que es un conteo sin unidad. */
  unidad: 'SMMLV' | 'PESOS' | null;
  descripcion: string;
  /** De dónde sale la cifra: norma o acta que la respalda. */
  fundamento: string | null;
  /** False mientras la Dirección de Contratación no valide el número. */
  confirmado: boolean;
  actualizadoEn: string;
}

export interface CondicionesMipymeConfig {
  /** Lo decide el backend según los roles del token, no el cliente. */
  puedeEditar: boolean;
  /** Tope primero, mínimo después: el orden lo fija el backend. */
  parametros: ParametroMipyme[];
  smmlvAplicado: { anio: number; valor: number; confirmado: boolean } | null;
  /** El tope llevado a pesos; null si está en SMMLV y falta el salario. */
  topeEnPesos: number | null;
  advertencia: string | null;
}

export interface EstadoMipyme {
  /** False en las modalidades que no admiten limitar la convocatoria. */
  aplica: boolean;
  manifestaciones: ManifestacionMipyme[];
  /** Null cuando la modalidad no aplica: no hay nada que evaluar. */
  condiciones: CondicionesMipyme | null;
  decision: DecisionMipyme | null;
  /** Por qué el cálculo mostrado puede no ser de fiar. */
  advertencia: string | null;
  /** Lo resuelve el backend con los roles del token, no el cliente. */
  puedeGestionar: boolean;
}

/** Actividad de la matriz, con el estado que lleva en este proceso. */
export interface ActividadProceso {
  numeral: string;
  nombre: string;
  descripcion: string | null;
  etapa: number;
  /** False cuando la matriz la marca NO para la modalidad del proceso. */
  aplica: boolean;
  estado: EstadoActividad | null;
  actualizadoEn: string | null;
  /** El cargo que Configuración le puso; si no hay, responden los roles del alcance. */
  responsableCargo?: string | null;
  /** Si de ella responde una persona del proceso y no los roles (lo dice el backend). */
  responde?: RespondeElAsignado | null;
  /** Cuándo empieza y si detiene a las siguientes, en su versión del flujo (125). */
  secuencia?: SecuenciaDelPaso | null;
}

/**
 * Cuándo empieza una actividad y si detiene a las siguientes (125): lo dice la
 * versión del flujo del proceso, por modalidad.
 */
export interface SecuenciaDelPaso {
  /** Las anteriores que tienen que terminar; null es la anterior en la matriz. */
  dependeDe: string[] | null;
  /** Si quedarse sin terminar no detiene a las siguientes. */
  noBloquea: boolean;
}

/**
 * Una actividad que no hace cualquiera con el permiso sino quien dice su regla
 * «quién la hace» (109): el ocupante de un puesto del proceso o unas personas.
 * Sale de Configuración y la resuelve el backend para cada proceso.
 */
export interface RespondeElAsignado {
  /** El puesto que la hace, o `null` si la hacen personas nombradas. */
  puesto: string | null;
  /** Quién la hace en este proceso, o `null` si el puesto está vacío. */
  persona: { nombre: string; esMio: boolean } | null;
  /** El permiso que tiene que tener para hacerla. */
  accion: Exclude<AccionAlcance, 'ver'>;
  /** Solo mientras la actividad espera decisión. */
  soloEnRevision: boolean;
  /** Un puesto se asigna en la 3.3: no se toma de una bandeja. */
  seToma: boolean;
}

export interface SmmlvAnual {
  anio: number;
  valor: number;
  confirmado: boolean;
}

export interface SalariosMinimos {
  /** Lo decide el backend según los permisos del token, no el cliente. */
  puedeEditar: boolean;
  /** Del más reciente al más antiguo. */
  salarios: SmmlvAnual[];
}

export interface ProcesoResumen {
  id: string;
  radicado: string;
  objeto: string;
  modalidad?: string | null;
  /** Nombre legible; el código crudo no se muestra nunca. */
  modalidadNombre?: string | null;
  /** Cuantía del proceso, en pesos. Es dato del proceso, no del estudio previo. */
  valorEstimado?: number | null;
  etapa: number;
  fechaRadicacion: string;
  expediente?: { numeroExpediente: string };
  /** Avance del numeral 3.1; null si el proceso aún no lo tiene instanciado. */
  estudioPrevio?: {
    estado: EstadoActividad;
    version: number;
    camposFaltantes: number;
    camposObligatorios: number;
    actualizadoEn: string;
  } | null;
  /** En el orden de la matriz, con lo que hace falta para decir a quién le toca. */
  actividades?: {
    numeral: string;
    estado: EstadoActividad;
    nombre?: string;
    etapa?: number;
    actualizadoEn?: string | null;
    responsableCargo?: string | null;
    responde?: RespondeElAsignado | null;
    /** Cuándo empieza, en la versión del flujo del proceso (125). */
    secuencia?: SecuenciaDelPaso | null;
  }[];
  /** Quién lleva el proceso y si sigue en la bandeja (EFDS-1183). */
  participacion?: ParticipacionEnLista;
  /** Quien mira radicó el proceso: es el área que redacta el estudio previo. */
  radicadoPorMi?: boolean;
  /** Desenlace: en curso, adjudicado, desierto, negado o cancelado por el PAA. */
  estado?: EstadoDelProceso;
  /** La línea del PAA de la que nació, si nació de una (migración 097). */
  paaCodigo?: string | null;
  paaAnio?: number | null;
  /** Una revisión del PAA lo tiene detenido hasta que se decida. */
  paaDetenido?: boolean;
}

export type EstadoDelProceso = 'EN_CURSO' | 'ADJUDICADO' | 'DESIERTO' | 'NEGADO' | 'CANCELADO';

/**
 * Por qué quien mira no hace una actividad del proceso (109).
 *
 * - `SIN_PERMISO`: su rol no tiene el permiso en ese punto.
 * - `SIN_ASIGNAR`: la hace un puesto del proceso que nadie ocupa todavía; se
 *   asigna en la 3.3.
 * - `NO_ES_TUYO`: la hace otra persona, la que ocupa el puesto.
 * - `EN_CADENA`: la decide el escalón que espera, y no es de quien mira.
 */
export type MotivoNoDecide = 'SIN_ASIGNAR' | 'NO_ES_TUYO' | 'SIN_PERMISO' | 'EN_CADENA';

/** Quién resuelve la 3.4 de este proceso y si le toca a quien mira. */
export interface RevisionDelProceso {
  puedeDecidir: boolean;
  /** `EN_CADENA`: la 3.1 va por una cadena y el escalón que espera no es de quien mira. */
  motivo: MotivoNoDecide | null;
  /** A quién espera la cadena, o por qué no le toca a quien mira, en una frase (101). */
  espera?: string | null;
  /** La ronda de la cadena, cuando la 3.1 se aprueba por una (101). */
  ronda?: RondaDeAprobacion | null;
  /** Lo que quien mira puede hacer ahora en el escalón que espera. */
  acciones?: AccionEscalon[];
}

// ------------------ causal de contratación · 3.6 (3.5.1 de la matriz) ------

/**
 * Por qué la 3.6 no está abierta, aparte de quién sea el que mira.
 *
 * - `NO_APLICA`: la matriz no marca la causal en la modalidad del proceso.
 * - `MODALIDAD_SIN_RATIFICAR`: la 3.1 no está aprobada, así que el área aún
 *   puede cambiar la modalidad de cuya lista sale la causal.
 * - `ETAPA_PASADA`: el proceso salió de la etapa 3 y la causal ya quedó.
 */
export type MotivoNoElige = 'NO_APLICA' | 'MODALIDAD_SIN_RATIFICAR' | 'ETAPA_PASADA';

/** Una causal del catálogo, ya filtrada por la modalidad del proceso. */
export interface CausalDisponible {
  codigo: string;
  nombre: string;
  referenciaNormativa: string;
  /** Si la Dirección de Contratación ratificó la fila del catálogo. */
  confirmada: boolean;
}

export interface EstadoCausalProceso {
  /** Si la matriz pide causal en la modalidad del proceso. */
  aplica: boolean;
  estado: EstadoActividad;
  modalidad: string | null;
  /** El texto que la matriz escribe en la celda, cuando no dice SI. */
  referenciaMatriz: string | null;
  causal: { codigo: string; nombre: string; referenciaNormativa: string } | null;
  sustento: string | null;
  /** Lo que el área adelantó en el campo libre del estudio previo. */
  propuestaDelArea: string | null;
  causales: CausalDisponible[];
  puedeElegir: boolean;
  motivoNoElige: MotivoNoElige | null;
  motivoNoDecide: MotivoNoDecide | null;
  /** Quién la elige en este proceso, si la regla «quién la hace» lo dice (109). */
  responsable: { nombre: string; usuarioNombre: string | null } | null;
  /** El puesto que la hace, si es de un puesto. */
  puesto: string | null;
}

// ----------------- comité de contratación · 3.7 (3.6 de la matriz) ---------

/**
 * Qué decidió el comité.
 *
 * Los dos «no» son distintos: observar dice qué falta y el proceso vuelve
 * corregido; rechazar dice que no sale al mercado, y ahí no hay corrección que
 * traer —niega la actividad y con ella el proceso—.
 */
export type DecisionComite =
  | 'APROBADO'
  | 'APROBADO_CON_CONDICIONES'
  | 'OBSERVADO'
  | 'RECHAZADO';

/** Por qué el proceso no pasa por comité. */
export type MotivoNoVa = 'MODALIDAD' | 'NO_SUPERA_EL_UMBRAL';

/** Una sesión ya celebrada, tal como quedó transcrita. */
export interface SesionComite {
  id: string;
  fecha: string;
  decision: DecisionComite;
  condiciones: string | null;
  observaciones: string | null;
  tieneActa: boolean;
  registradoPor: string | null;
  createdAt: string;
  /** Cuándo y quién dio por atendidos los ajustes del Comité (155). */
  ajustesAtendidosAt?: string | null;
  ajustesAtendidosPor?: string | null;
  ajustesNota?: string | null;
}

export interface EstadoComiteContratacion {
  /** Si la matriz lleva esta modalidad al comité. */
  aplica: boolean;
  /** Si además este proceso en concreto tiene que ir. */
  va: boolean;
  motivoNoVa: MotivoNoVa | null;
  estado: EstadoActividad;
  valorEstimado: number | null;
  /** La condición de cuantía de la modalidad, con su fundamento. */
  umbral: {
    valor: number;
    unidad: 'SMMLV' | 'PESOS';
    enPesos: number | null;
    fundamento: string | null;
    confirmado: boolean;
    smmlvAplicado: { anio: number; valor: number; confirmado: boolean } | null;
  } | null;
  sesiones: SesionComite[];
  /**
   * Qué actividades anteriores puede reabrir esta sesión.
   *
   * Ya filtradas por el backend con las que este proceso tiene cerradas: la
   * pantalla no adivina cuáles están en APROBADO, porque ofrecer una que no lo
   * está es ofrecer algo que el servicio va a rechazar al enviarlo.
   */
  reabribles: string[];
  puedeRegistrar: boolean;
  puedeDejarConstancia: boolean;
  /** Si quien mira carga el acta que llegó después de la sesión (113). */
  puedeCargarActa?: boolean;
  motivoNoDecide: MotivoNoDecide | null;
  /** Quién lo registra en este proceso, si la regla «quién la hace» lo dice (109). */
  responsable: { nombre: string; usuarioNombre: string | null } | null;
  /** El puesto que lo hace, si es de un puesto. */
  puesto: string | null;
  /**
   * La última sesión recomendó contratar sujeto a ajustes que siguen
   * pendientes (155): los documentos de la 3.1 se pueden ajustar.
   */
  ajustesPendientes?: boolean;
  /** Y quien mira puede darlos por atendidos. */
  puedeAtenderAjustes?: boolean;
}

/** Un documento de la 5.1 visto desde el pliego definitivo (5.6.1, 113). */
export interface DocumentoDelPliegoDefinitivo {
  codigo: string;
  nombre: string;
  obligatorio: boolean;
  /** La versión vigente, o null si nunca se cargó. */
  vigente: DocumentoDeLaActividad['cargado'];
  /** Las versiones sustituidas, de la más nueva a la más vieja. */
  anteriores: VersionSustituida[];
  /** Si la vigente se cargó después de publicar el proyecto de pliego. */
  nuevaVersion: boolean;
}

/** Lo que el pliego definitivo lleva de un documento del estudio previo (162, AJU-007). */
export interface VersionEnElPliego {
  id: string;
  /** Falso: el mismo documento de la 3.1, reutilizado. */
  nuevaVersion: boolean;
  nombre: string;
  descargaUrl: string | null;
  mimeType: string | null;
  /** Qué cambió, en una versión nueva. */
  observacion: string | null;
  registradoPor: string | null;
  registradoAt: string;
  retiradoAt: string | null;
  retiradoPor: string | null;
}

/** Un documento cargado del estudio previo (3.1) visto desde el pliego definitivo. */
export interface DocumentoDelEstudioEnElPliego {
  codigo: string;
  nombre: string;
  /** El de la 3.1, que no cambia. */
  original: {
    nombre: string;
    descargaUrl: string | null;
    mimeType: string | null;
    subidoPor: string | null;
    cargadoAt: string;
  };
  incorporado: boolean;
  vigente: VersionEnElPliego | null;
  /** Lo que el pliego llevó antes, de lo más nuevo a lo más viejo. */
  historial: VersionEnElPliego[];
}

/** Pliego definitivo y segunda sesión del Comité — actividad 5.6.1 (113). */
export interface EstadoSegundaSesion {
  aplica: boolean;
  estado: EstadoActividad;
  /** Por cuantía no pasó por comité en la 3.7: tampoco hay segunda sesión (138). */
  sinComite?: boolean;
  cdp: { cumplido: boolean; motivo: string | null };
  /** Cuándo se registró la publicación del proyecto de pliego (5.3). */
  publicadoEl: string | null;
  documentos: DocumentoDelPliegoDefinitivo[];
  /** Los del estudio previo, reutilizados o en versión nueva (162, AJU-007). */
  documentosEstudioPrevio?: DocumentoDelEstudioEnElPliego[];
  /** Si quien mira sube versiones: le toca y el pliego no está en revisión ni aprobado. */
  puedeAjustar: boolean;
  /** Si quien mira puede retirarlo de revisión: le toca y está en revisión. */
  puedeRetirar: boolean;
  sesiones: SesionComite[];
  puedeRegistrar: boolean;
  motivoNoRegistra: string | null;
  puedeCargarActa: boolean;
  motivoNoDecide: MotivoNoDecide | null;
  responsable: { nombre: string; usuarioNombre: string | null } | null;
  puesto: string | null;
  /** Lo que la apertura (5.7) le pregunta a esta actividad. */
  apertura: { cumplido: boolean; motivo: string | null };
}

// ------------------------- quién está en el proceso (EFDS-1183) ------------

/** Una cuenta a la que se le puede dar un papel en un proceso. */
export interface CuentaCandidata {
  usuarioId: string;
  usuarioNombre: string;
  personaId: string | null;
  nombre: string;
  cargo: string | null;
  email: string | null;
}

/** Quien ocupa un papel ahora mismo. */
export interface Participante {
  id: string;
  usuarioId: string | null;
  usuarioNombre: string;
  nombre: string;
  cargo: string | null;
  email: string | null;
  asignadoPor: string | null;
  asignadoAt: string;
  /** Si le toca a quien está mirando. */
  esMio: boolean;
}

/** Uno de los que estuvieron antes, con el motivo de su salida. */
export interface ParticipacionRelevada {
  papel: 'CONTRATACION' | 'ABOGADO' | 'FINANCIERA';
  nombre: string;
  cargo: string | null;
  asignadoAt: string;
  asignadoPor: string | null;
  relevadoAt: string | null;
  relevadoPor: string | null;
  motivoRelevo: string | null;
}

export interface EstadoParticipacion {
  /** El proceso está en la bandeja y quien mira puede recibirlo. */
  puedeTomar: boolean;
  /** Quien lo tomó asigna los puestos; el Director también. */
  puedeRepartir: boolean;
  /** Quien lo lleva puede devolverle al área el estudio previo en revisión. */
  puedeDevolver: boolean;
  contratacion: Participante | null;
  /**
   * Quién tomó la solicitud de CDP antes de la 103. Desde entonces el CDP se
   * tramita por fuera y nadie lo toma: queda como historia.
   */
  financiera: Participante | null;
  historial: ParticipacionRelevada[];
}

/** Lo que la fila del listado dice sobre quién lleva el proceso. */
export interface ParticipacionEnLista {
  contratacion: { nombre: string; usuarioNombre: string; esMio: boolean } | null;
  /** Quién ocupa cada puesto del proceso (109). */
  puestos?: { puesto: string; nombre: string; esMio: boolean }[];
  /** Quién tomó la solicitud de CDP en la Financiera antes de la 103, si alguien la tomó. */
  financiera?: { nombre: string; usuarioNombre: string; esMio: boolean } | null;
  /** Llegó a la Dirección y nadie lo ha recibido. */
  enBandeja: boolean;
}

export interface EstudioPrevio {
  proceso: {
    id: string;
    radicado: string;
    objeto: string;
    modalidad?: string | null;
    modalidadNombre?: string | null;
    /** Se elige al crear el proceso; el formulario lo muestra en solo lectura. */
    valorEstimado?: number | null;
    etapa: number;
    expediente?: string;
    /** Quien mira radicó el proceso: es el área que redacta el estudio previo. */
    radicadoPorMi?: boolean;
    /** Desenlace del proceso; CANCELADO si lo canceló una revisión del PAA. */
    estado?: EstadoDelProceso;
    /** Una revisión por cambio del PAA lo tiene detenido. */
    paaDetenido?: boolean;
    /** Quien mira puede borrar el proceso: solo el superadministrador (108). */
    puedeBorrar?: boolean;
    /** Solo en la Contratación Directa (lote QA #8): natural o jurídica. */
    tipoPersona?: TipoPersonaDirecta | null;
    /** Quien mira lo puede corregir: quien creó el proceso, con la 3.1 en sus manos. */
    tipoPersonaCorregible?: boolean;
    /** Documentos vigentes del proceso: corregir el tipo de persona cambia la lista que los pide. */
    documentosCargados?: number;
  };
  estado: EstadoActividad;
  version: number;
  datos: Record<string, any>;
  definicionCampos: CampoFormulario[];
  editable: boolean;
  /**
   * Quién resuelve la 3.4 y si le toca a quien está mirando.
   *
   * Viene con el estudio previo y no en otra consulta porque la pantalla lo
   * necesita en el mismo momento en que dibuja los botones: pedirlo después
   * deja un instante en que ofrece decidir a quien no puede.
   */
  revision?: RevisionDelProceso | null;
  /**
   * Los ajustes a los que el Comité sujetó su recomendación, si siguen
   * pendientes (155): mientras tanto los documentos se pueden sustituir.
   */
  ajustesDelComite?: { fecha: string; condiciones: string | null } | null;
}

/** Campo obligatorio sin diligenciar (criterio 2 del HU). */
export interface CampoFaltante {
  codigo: string;
  etiqueta: string;
  grupo?: string;
}

export interface DocumentoExpediente {
  id: string;
  tipo: 'ADJUNTO' | 'SNAPSHOT_FORMULARIO';
  nombre: string;
  numeral?: string;
  /**
   * Código del requisito que este archivo cubre, o null si es un adjunto
   * propio de la actividad.
   *
   * Los documentos de la lista de chequeo se guardan con el numeral de la
   * actividad a la que acompañan, así que sin esto el memorando de solicitud
   * aparecería en el expediente como si fuera otro estudio previo.
   */
  requisito?: string | null;
  /** Nombre del requisito en el catálogo, para no enseñar el código. */
  requisitoNombre?: string | null;
  /** Si otro archivo lo sustituyó como soporte del requisito. */
  sustituido?: boolean;
  /**
   * Dónde va en el .ZIP (MEJ-018): su categoría («1. ANTECEDENTES»), o null
   * si va a «Sin categoría». `null` entero si no va —no es la versión
   * vigente—; ausente si no es un archivo.
   */
  enElZip?: { categoria: string | null; orden: number | null } | null;
  mimeType?: string;
  tamano?: number | null;
  hashSha256: string;
  version: number;
  subidoPor?: string;
  createdAt: string;
  contenido?: Record<string, any>;
  descargaUrl?: string;
}

export interface Expediente {
  numeroExpediente: string;
  estado: string;
  fechaApertura: string;
  documentos: DocumentoExpediente[];
}


/** Una adenda del proceso (actividad 5.13, EFDS-1154). */
export interface Adenda {
  id: string;
  /** Consecutivo dentro del proceso: las adendas se citan por su número. */
  numero: number;
  tipo: 'FONDO' | 'CRONOGRAMA';
  objeto: string;
  estado: 'EMITIDA' | 'PUBLICADA' | 'ANULADA';
  emitidaPor: string | null;
  emitidaAt: string;
  fechaPublicacion: string | null;
  publicadaPor: string | null;
  /** Solo en las de cronograma publicadas: de qué fecha a qué fecha se movió. */
  vencimientoAnterior: string | null;
  vencimientoNuevo: string | null;
  /** Hora del cierre de ofertas antes y después (HH:MM:SS); nulas si no movió un cierre. */
  horaAnterior: string | null;
  horaNueva: string | null;
  /** Fechas del cronograma de la 5.2 que mueve (139); con la anterior, una vez publicada. */
  cambiosCronograma?: CambioCronogramaAdenda[];
  motivoAnulacion: string | null;
  documento: ArchivoApertura | null;
  evidencia: ArchivoApertura | null;
}

/** Una actividad propia que sale por defecto en el cronograma (140). */
export interface PropiaPredeterminada {
  nombre: string;
  etapa: number;
}

/** Qué etapas y actividades salen por defecto en el cronograma de una modalidad (140, sin plazos desde la 144). */
export interface CronogramaPredeterminado {
  modalidad: string;
  nombre: string;
  etapas: number[];
  actividades: { numeral: string; nombre: string; etapa: number; incluida: boolean }[];
  propias: PropiaPredeterminada[];
  actualizadoPor: string | null;
}

/** Cuántas etapas y actividades salen en cada modalidad (144). */
export interface ResumenPredeterminado {
  modalidad: string;
  nombre: string;
  etapas: number;
  actividades: number;
}

/** Lo que sale por defecto en el cronograma de un proceso, según su modalidad (144). */
export interface PredeterminadoDelProceso {
  modalidad: string | null;
  modalidadNombre: string | null;
  etapas: number[];
  numerales: string[];
  propias: PropiaPredeterminada[];
}

/** Una fecha del cronograma que mueve una adenda de cronograma (139). */
export interface CambioCronogramaAdenda {
  ambito: 'ETAPA' | 'ACTIVIDAD';
  /** La etapa (5 a 10), el numeral o el id de la actividad propia. */
  clave: string;
  nombre?: string | null;
  fechaInicio?: string | null;
  fechaFin: string;
  /** Lo que había antes; se llena al publicarla. */
  antes?: { fechaInicio: string | null; fechaFin: string | null } | null;
}

/** Estado de las adendas del proceso. */
export interface EstadoAdendas {
  /** False donde la modalidad no publica pliego que modificar. */
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  /** Sin pliego publicado no hay nada que adendar. */
  publicado: boolean;
  /** Desde la 112 las adendas se emiten a partir de la apertura. */
  abierto: boolean;
  puedeEmitir: boolean;
  /** Por qué no se puede emitir: falta la apertura o ya se cerraron las ofertas. */
  motivoNoPuedeEmitir: string | null;
  /** Cerrada la recepción de ofertas solo caben las de cronograma, sin fecha que mover. */
  soloCronograma: boolean;
  motivoNoFondo: string | null;
  /** Si quien mira es el abogado dueño del proceso: los demás solo consultan. */
  puedeGestionar: boolean;
  /** Vencimiento del plazo hoy; es lo que mueve una adenda de cronograma. */
  vencimientoVigente: string | null;
  /** Hora del cierre de ofertas vigente (HH:MM:SS); nula si no hay cierre que mover. */
  horaVigente: string | null;
  /** Qué prorroga una de cronograma: el cierre de ofertas o, sin apertura, las observaciones. */
  mueve: 'CIERRE_OFERTAS' | 'PLAZO_OBSERVACIONES';
  adendas: Adenda[];
}

/** Audiencia de asignación de riesgos celebrada (actividad 5.12, EFDS-1153). */
export interface AudienciaRiesgos {
  id: string;
  fechaCelebracion: string;
  observaciones: string | null;
  registradoPor: string | null;
  registradoAt: string;
  acta: ArchivoApertura | null;
  matriz: ArchivoApertura | null;
}

/** Estado de la audiencia de riesgos del proceso. */
export interface EstadoAudienciaRiesgos {
  /** False donde la modalidad no adelanta audiencia. */
  aplica: boolean;
  motivoNoAplica: string | null;
  /** Sin ella no se cierran las ofertas; distinto de que simplemente aplique. */
  obligatoria: boolean;
  fundamento: string | null;
  /** False mientras Contratación no ratifique la regla de obligatoriedad. */
  confirmado: boolean;
  modalidad: string | null;
  modalidadNombre: string | null;
  /** Desde la 112 se celebra después de la apertura. */
  abierto: boolean;
  celebrada: boolean;
  audiencia: AudienciaRiesgos | null;
}

/** Uno de los documentos que quedaron en el expediente con la apertura. */
export interface ArchivoApertura {
  nombre: string;
  url: string;
}

/** Apertura formal registrada del proceso (actividad 5.7, EFDS-1152). */
export interface AperturaRegistrada {
  resolucionNumero: string;
  resolucionFecha: string;
  secopUrl: string | null;
  abiertoPor: string | null;
  abiertoAt: string;
  resolucion: ArchivoApertura | null;
  pliegoDefinitivo: ArchivoApertura | null;
  /** Prueba de que el pliego definitivo se publicó (EFDS-1399). */
  evidencia: ArchivoApertura | null;
}

/** Estado de la apertura del proceso y de lo que falta para poder abrirlo. */
export interface EstadoApertura {
  /** False en las modalidades sin apertura formal: directa y régimen 092. */
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  abierta: boolean;
  apertura: AperturaRegistrada | null;
  requisitos: {
    /** El CDP expedido bloquea la apertura si falta (RF-EST-05). */
    cdp: { cumplido: boolean; motivo: string | null };
    /** Informativo: la elaboración de documentos no bloquea. */
    documentos: { cumplido: boolean };
    /** La segunda sesión del comité con el pliego definitivo (5.6.1, 113). */
    comite?: { cumplido: boolean; motivo: string | null };
  };
  puedeAbrir: boolean;
}

/** Estado de la elaboración de documentos del proceso (actividad 5.1). */
export interface EstadoDocumentos {
  /** False en las modalidades que no elaboran los documentos ordinarios. */
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  iniciada: boolean;
  estado: string;
  /** Los que pide esta modalidad: aviso y pliego, o acto de justificación. */
  documentos: DocumentoDeLaActividad[];
  /** Todos los obligatorios están cargados. */
  completa: boolean;
}

// ------------------- etapa 6 · recepción de ofertas (6.1, EFDS-1155) --------

/** Una oferta recibida dentro del plazo, con su soporte. */
export interface Oferente {
  id: string;
  /** Consecutivo por orden de llegada dentro del proceso. */
  numero: number;
  nombre: string;
  identificacion: string;
  /** Instante ISO: la hora de radicación importa tanto como el día. */
  fechaRadicacion: string;
  /** Base de la evaluación económica; nulo en las ofertas anteriores a EFDS-1157. */
  valorOfertado: number | null;
  registradoPor: string | null;
  soporte: ArchivoApertura | null;
}

/** El plazo de ofertas del proceso y su cierre. */
export interface RecepcionOfertas {
  id: string;
  estado: 'ABIERTA' | 'CERRADA';
  /** Instante ISO hasta el que se reciben ofertas. */
  vencimiento: string;
  /** El mismo vencimiento como día en Bogotá, para mostrarlo sin recalcularlo. */
  vencimientoDia: string;
  /** Nulo cuando el vencimiento se fijó a mano en vez de calcularse. */
  plazoDiasHabiles: number | null;
  vencido: boolean;
  diasHabilesRestantes: number;
  estadoPlazo: 'VIGENTE' | 'POR_VENCER' | 'VENCIDO' | 'SIN_PLAZO';
  cerradaAt: string | null;
  cerradaPor: string | null;
  /** Por qué se cerró sin ninguna oferta (161, AJU-008). */
  justificacionCierre?: string | null;
}

/** Cómo va una etapa del cronograma de la 5.2 (135). */
export type EstadoEtapaCronograma = 'VENCIDO' | 'POR_VENCER' | 'VIGENTE' | 'CUMPLIDA' | 'SIN_FECHA';

/** Una etapa macro del cronograma del proceso. */
export interface EtapaCronograma {
  etapa: number;
  nombre: string;
  fechaInicio: string | null;
  /** Hasta cuándo debería estar cumplida; sin ella la etapa no alerta. */
  fechaFin: string | null;
  nota: string | null;
  actualizadoPor: string | null;
  actualizadoAt: string | null;
  /** Cumplida se deriva: el proceso ya aprobó algo de una etapa posterior, o terminó. */
  estado: EstadoEtapaCronograma;
  diasRestantes: number | null;
}

/** Cronograma por etapas macro de la 5.2: opcional, con alertas de vencimiento. */
export interface CronogramaPorEtapas {
  /** Días antes del fin en que empieza a alertar (parámetro de alertas). */
  anticipacion: number;
  etapas: EtapaCronograma[];
  /** El cronograma por actividad (138). */
  actividades?: ActividadCronograma[];
  /** Los cambios de fechas, del más reciente al primero (138). */
  historial?: CambioCronograma[];
}

/** A quién se avisa del vencimiento de una actividad del cronograma (138). */
export type DestinoCronograma = 'QUIEN_LA_HACE' | 'ABOGADO_ESTRUCTURADOR' | 'ABOGADO_REVISOR' | 'GESTOR_DE_ARCHIVO';
export type CanalCronograma = 'CAMPANA' | 'CORREO' | 'AMBOS';

/** Una actividad del cronograma con su alerta (138). */
export interface ActividadCronograma {
  /** Nulo en las propias del proceso (139), que se identifican por `id`. */
  numeral: string | null;
  /** Solo las propias; las del flujo van por su numeral. */
  id: string | null;
  /** Propia del proceso: el flujo no la tiene y se marca cumplida a mano (139). */
  propia: boolean;
  nombre: string;
  etapa: number;
  fechaInicio: string | null;
  fechaFin: string | null;
  /** Sin él rige la anticipación general del cronograma. */
  diasAntes: number | null;
  avisarA: DestinoCronograma[];
  canal: CanalCronograma;
  correos: string[];
  nota: string | null;
  /** HH:MM, opcionales (173, BUG-012 de QA). */
  horaInicio?: string | null;
  horaFin?: string | null;
  /** Quién responde por la actividad, texto libre (173). */
  responsable?: string | null;
  actualizadoPor: string | null;
  actualizadoAt: string | null;
  /** Solo en las propias, que se marcan cumplidas a mano (139). */
  cumplidaAt?: string | null;
  cumplidaPor?: string | null;
  estado: EtapaCronograma['estado'];
  diasRestantes: number | null;
}

/** Un cambio de fechas del cronograma, con la adenda que lo originó (138). */
export interface CambioCronograma {
  ambito: 'ETAPA' | 'ACTIVIDAD';
  clave: string;
  /** «Etapa 6 · …», «6.1 · …» o el nombre de la propia (139). */
  nombre?: string | null;
  antes: { fechaInicio: string | null; fechaFin: string | null };
  despues: { fechaInicio: string | null; fechaFin: string | null };
  adenda: { id: string; numero: string | null } | null;
  motivo: string | null;
  usuario: string | null;
  fecha: string;
}

/** Estado de la recepción de ofertas del proceso. */
export interface EstadoOfertas {
  /** False donde la modalidad no adelanta recepción de ofertas. */
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  etapa: number;
  /** Sin resolución de apertura no hay convocatoria a la que presentarse. */
  abierto: boolean;
  /** False cuando la modalidad no tiene plazo de ofertas parametrizado. */
  plazoParametrizado: boolean;
  /** Los plazos entraron como supuesto del equipo, sin ratificar. */
  plazoConfirmado: boolean;
  recepcion: RecepcionOfertas | null;
  puedeRegistrar: boolean;
  /** Fijar el vencimiento sí; corregir uno ya fijado, solo el super administrador. */
  puedeCorregirVencimiento: boolean;
  puedeCerrar: boolean;
  /** Donde es obligatoria, sin la audiencia de riesgos no se cierra (EFDS-1153, 112). */
  audienciaRiesgos: { cumplido: boolean; motivo: string | null };
  /** Lo que vuelve pública la lista es el cierre. */
  listaPublicada: boolean;
  /** Adendas de cronograma publicadas que extendieron el cierre (EFDS-1155). */
  prorrogas: ProrrogaDelCierre[];
  oferentes: Oferente[];
}

/** Una extensión del cierre de ofertas por adenda de cronograma. */
export interface ProrrogaDelCierre {
  adendaId: string;
  numero: number;
  fechaPublicacion: string | null;
  publicadaPor: string | null;
  vencimientoAnterior: string | null;
  horaAnterior: string | null;
  vencimientoNuevo: string;
  horaNueva: string | null;
}

// -------------------- etapa 6 · comité evaluador (6.2, EFDS-1156) -----------

/** Las tres dimensiones de la evaluación (RF-SIS-02). */
export type RolEvaluador = 'JURIDICO' | 'FINANCIERO' | 'TECNICO';

/** Un integrante del comité, con la dimensión que evalúa. */
export interface MiembroComite {
  id: string;
  /** `id_person` del directorio; es lo que enlaza al evaluador con su cuenta. */
  personaId: string;
  nombre: string;
  rol: RolEvaluador;
}

/** La designación vigente, con el memorando que la soporta. */
export interface ComiteDesignado {
  id: string;
  /** La del memorando: nula mientras el memorando no llega (117). */
  fechaDesignacion: string | null;
  designadoPor: string | null;
  designadoAt: string;
  memorando: ArchivoApertura | null;
  /** Si al comité vigente le falta el memorando y se puede cargar ahora. */
  puedeCargarMemorando?: boolean;
}

/** Estado del comité evaluador del proceso. */
export interface EstadoComite {
  /** False donde la modalidad no evalúa por comité. */
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  /** Si quien consulta evalúa en este proceso, y en qué dimensiones. */
  soyEvaluador: boolean;
  misDimensiones: RolEvaluador[];
  /** Las dos condiciones para designar, por separado, para poder decir cuál falta. */
  recepcionCerrada: boolean;
  totalOferentes: number;
  designado: boolean;
  puedeDesignar: boolean;
  comite: ComiteDesignado | null;
  miembros: MiembroComite[];
}

/** Un miembro todavía sin designar, mientras se arma la lista en pantalla. */
export interface MiembroPropuesto {
  personaId: string;
  nombre: string;
  rol: RolEvaluador;
}

/** Error 422 del envío: trae la lista de campos que faltan. */
export class CamposFaltantesError extends Error {
  constructor(
    public readonly camposFaltantes: CampoFaltante[],
    /** El estudio previo firmado no se ha adjuntado. */
    public readonly documentoFaltante = false,
    mensaje = 'Faltan datos obligatorios',
    /**
     * Lo que falta del paquete con el que se radica en la Dirección.
     *
     * Tercera cosa que puede faltar, junto a los campos y al estudio previo, y
     * la única que no se ve en el formulario: sin nombrarla, el envío se
     * rechazaría sin que el área supiera dónde mirar.
     */
    public readonly documentosDeLaLista: { codigo: string; nombre: string }[] = [],
  ) {
    super(mensaje);
    this.name = 'CamposFaltantesError';
  }
}

/**
 * Error 400 de la carga del PAA: el archivo no se pudo ni guardar como versión.
 *
 * Pasa cuando no se sabe de qué territorio es —ninguna descripción trae el
 * prefijo de su región—. Trae los hallazgos completos, fila por fila, para
 * mostrarlos con el mismo detalle que los de una versión inválida.
 */
export class ArchivoPaaRechazadoError extends Error {
  constructor(
    mensaje: string,
    public readonly hallazgos: HallazgoPaa[],
    public readonly advertencias: HallazgoPaa[] = [],
  ) {
    super(mensaje);
    this.name = 'ArchivoPaaRechazadoError';
  }
}

/** Error 409: otra sesión guardó cambios, o la actividad ya fue enviada. */
export class ConflictoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictoError';
  }
}

// ------------------------------------ Configuración de etapas (EFDS-1187) --

/** Una de las 63 actividades de la matriz de flujo. */
/**
 * Formato institucional del Sistema Integrado de Gestión.
 *
 * Los documentos del proceso no se redactan en el sistema: la ESAP tiene
 * formatos aprobados que se diligencian en Word y se firman. Aquí se registra
 * cuál corresponde a cada actividad y modalidad.
 */
/** Un documento entregado en la actividad. */
export interface DocumentoCargado {
  id: string;
  nombre: string;
  descargaUrl: string | null;
  /** El tipo del archivo, para que el visor sepa si puede mostrarlo. */
  mimeType?: string | null;
  subidoPor: string | null;
  cargadoAt: string;
}

/**
 * Por qué un documento de la lista traba la actividad (169): un obligatorio
 * sin cargar, uno vencido o un opcional ni cargado ni marcado «No aplica».
 */
export type MotivoPendiente = 'SIN_CARGAR' | 'VENCIDO' | 'SIN_RESOLVER';

/**
 * Un documento que la actividad pide, con lo que se haya entregado de él
 * (EFDS-2066).
 *
 * Es un ítem de la lista de chequeo de la actividad: sale del catálogo que
 * Configuración administra, no del código, y sirve igual para la 3.1, la 5.1
 * o cualquier otra de las sesenta y tres.
 */
export interface DocumentoDeLaActividad {
  requisitoId: string;
  codigo: string;
  nombre: string;
  /** Qué debe contener o para qué sirve. */
  descripcion: string | null;
  /** Los opcionales se ofrecen, pero no traban el avance. */
  obligatorio: boolean;
  /** Solo de consulta: se descarga su plantilla y no se carga nada. */
  informativo: boolean;
  /**
   * Si la exigencia es decisión del área o lectura del procedimiento que el
   * equipo aún no ha contrastado con el formato oficial.
   */
  confirmado: boolean;
  estado: 'PENDIENTE' | 'CARGADO' | 'NO_APLICA';
  /** Si controla vigencia (169): cuántos días vale y cómo se cuentan. */
  vigencia?: { dias: number; tipo: 'HABILES' | 'CALENDARIO' } | null;
  /** Su categoría (168): la lista los agrupa bajo ella (MEJ-018). */
  categoria?: { nombre: string; orden: number } | null;
  /** El «No aplica» de un opcional (169), con su justificación. */
  noAplica?: { justificacion: string; marcadoPor: string | null; marcadoAt: string } | null;
  /** Si traba la actividad y por qué (169); null si está resuelto. */
  pendiente?: MotivoPendiente | null;
  /** La plantilla en blanco; null si el documento no tiene. */
  plantilla: {
    codigo: string;
    nombre: string;
    version: string;
    /** Null mientras Contratación no suba el archivo a la biblioteca. */
    descargaUrl: string | null;
  } | null;
  cargado: {
    /** La entrega: es lo que se anula para sustituirla. */
    id: string;
    documentoId: string;
    nombre: string;
    descargaUrl: string | null;
    mimeType?: string | null;
    subidoPor: string | null;
    cargadoAt: string;
    /** Fecha de expedición y hasta cuándo vale, si controla vigencia (169). */
    fechaExpedicion?: string | null;
    venceEl?: string | null;
    vencido?: boolean;
  } | null;
  /** Las versiones que se sustituyeron, de la más reciente a la más vieja. */
  anteriores?: VersionSustituida[];
}

/** Una entrega de un documento que se reemplazó por otra. */
export interface VersionSustituida {
  id: string;
  documentoId: string;
  nombre: string;
  descargaUrl: string | null;
  mimeType?: string | null;
  subidoPor: string | null;
  cargadoAt: string;
  sustituidoAt: string;
  sustituidoPor: string | null;
}

/**
 * Un archivo que adjuntó quien devolvió la actividad: son sus observaciones,
 * no un anexo del gestor.
 */
export interface SoporteDelRevisor {
  id: string;
  nombre: string;
  descargaUrl: string | null;
  mimeType?: string | null;
  revisadoPor: string;
  devueltaAt: string;
  /** De qué decisión es: una devolución o, desde la 113, una aprobación. */
  decision?: string;
}

/**
 * Lo entregado para un requisito que el proceso ya no pide, porque el área
 * cambió la modalidad en la 3.1. No cuenta ni se exige, pero no se pierde.
 */
export interface DocumentoDeOtraModalidad {
  id: string;
  documentoId: string;
  /** El requisito que cubría con la modalidad anterior. */
  requisito: string;
  nombre: string;
  descargaUrl: string | null;
  mimeType?: string | null;
  subidoPor: string | null;
  cargadoAt: string;
}

/**
 * Qué pide una actividad y qué se ha entregado ya.
 *
 * `documentos` es la lista de chequeo de la actividad. `adicionales` son los
 * anexos que nadie exigió pero que el gestor consideró parte del expediente.
 */
export interface EstadoDocumentosActividad {
  numeral: string;
  modalidad: string | null;
  tipologia: string | null;
  documentos: DocumentoDeLaActividad[];
  adicionales: DocumentoCargado[];
  /** Lo que adjuntó quien devolvió la actividad, aparte de lo del gestor. */
  soportesDelRevisor?: SoporteDelRevisor[];
  /** Lo que se cargó para la modalidad anterior y la lista de ahora no pide. */
  deOtraModalidad?: DocumentoDeOtraModalidad[];
  /** Los obligatorios que todavía no están. */
  faltantes: { codigo: string; nombre: string; motivo?: MotivoPendiente }[];
  completo: boolean;
  /** Si quien mira puede cargar y retirar; lo resuelve el servidor. */
  puedeCargar: boolean;
}

/**
 * Un documento que una actividad pide, como lo administra Configuración
 * (EFDS-2066).
 */
export interface DocumentoRequeridoConfig {
  id: string;
  numeral: string;
  /** Lo arma el sistema al crearlo y ya no cambia: las entregas lo citan. */
  codigo: string;
  nombre: string;
  descripcion: string | null;
  obligatorio: boolean;
  /** Solo de consulta: el gestor lo descarga y no carga nada. */
  informativo: boolean;
  /** Modalidades a las que se pide; vacío = todas. */
  modalidades: string[];
  /** Tipologías contractuales (3.1) a las que se pide; vacío = todas. */
  tipologias: string[];
  /** Solo en la 9.5: tipos de modificación a los que se pide (150); vacío = todos. */
  tiposModificacion?: string[];
  /** Solo en la 10.2: a cuál trámite se pide (151); null = a los dos. */
  tramiteLiquidacion?: 'LIQUIDACION' | 'CIERRE' | null;
  /** Solo en la 9.5 y la 10.2: a qué contratos se pide (156). */
  contratoPasado?: AlcanceContratoPasado;
  /** Categoría (168): la carpeta en la que va en el .ZIP del expediente. */
  categoriaId?: string | null;
  /** Vigencia (169): al cargarlo se pide la fecha de expedición. */
  controlaVigencia?: boolean;
  vigenciaDias?: number | null;
  vigenciaTipoDias?: 'HABILES' | 'CALENDARIO' | null;
  orden: number;
  activo: boolean;
  confirmado: boolean;
  notaFuente: string | null;
  /** Código del formato de la biblioteca que se descarga para diligenciarlo. */
  plantillaCodigo: string | null;
  /** La versión que se ofrece hoy; null si el código no tiene ninguna activa. */
  plantilla: {
    id: string;
    codigo: string;
    nombre: string;
    version: string;
    tieneArchivo: boolean;
  } | null;
}

/** Categoría de documentos (168): una carpeta del .ZIP del expediente, «1. ANTECEDENTES». */
export interface CategoriaDocumento {
  id: string;
  nombre: string;
  orden: number;
  activa: boolean;
  /** La carpeta del soporte de cada CDP en el .ZIP (174, MEJ-017). A lo sumo una. */
  guardaCdp?: boolean;
}

/** Lo que se envía al crear o corregir un documento requerido. */
export interface DatosDocumentoRequerido {
  numeral?: string;
  nombre?: string;
  descripcion?: string | null;
  plantillaCodigo?: string | null;
  obligatorio?: boolean;
  informativo?: boolean;
  modalidades?: string[];
  tipologias?: string[];
  tiposModificacion?: string[];
  tramiteLiquidacion?: 'LIQUIDACION' | 'CIERRE' | null;
  contratoPasado?: AlcanceContratoPasado;
  orden?: number;
  activo?: boolean;
  categoriaId?: string | null;
  controlaVigencia?: boolean;
  vigenciaDias?: number | null;
  vigenciaTipoDias?: 'HABILES' | 'CALENDARIO' | null;
}

export interface PlantillaFormato {
  id: string;
  /** Código del SIG, p. ej. BS-FO-047. */
  codigo: string;
  nombre: string;
  numeral: string;
  version: string;
  fechaAprobacion?: string | null;
  /** Modalidades a las que aplica; vacío = todas. */
  modalidades: string[];
  /** Ruta de descarga; null mientras no se haya subido el archivo. */
  archivoUrl?: string | null;
  activo: boolean;
  /**
   * Actividades cuyos documentos requeridos citan este formato (EFDS-2066).
   * Un formato no pertenece a una actividad: lo usan las que lo piden.
   */
  usadaEn?: string[];
}

export interface ActividadCatalogo {
  numeral: string;
  etapa: number;
  nombre: string;
  descripcion?: string | null;
  orden: number;
  activa: boolean;
  /** Días hábiles previstos para completarla. Nulo = sin plazo definido. */
  plazoDias?: number | null;
  /** Cargo que responde por ella, no la persona que hoy lo ocupa. */
  responsableCargo?: string | null;
  /** Cuántos días antes del vencimiento avisar. Nulo = sin aviso. */
  alertaDiasAntes?: number | null;
}

/** La misma actividad, ya resuelta contra una modalidad. */
export interface ActividadAplicable extends ActividadCatalogo {
  aplica: boolean;
  /** Por qué la actividad no aplica a esta modalidad. */
  motivo?: string | null;
  /** La actividad aplica, pero la matriz le pone una condición ("si*"). */
  salvedad?: string | null;
  /** Lo que la matriz escribió en la celda: "TVEC", "Comunicación de aceptación". */
  variante?: string | null;
  /** Reglas vigentes que le aplican a esta modalidad. */
  reglas?: number;
  /** De esas, cuantas son propias de la modalidad. */
  reglasPropias?: number;
  /** Campos del formulario; 0 = la actividad no tiene formulario todavia. */
  campos?: number;
}

export interface EtapaConActividades {
  etapa: number;
  actividades: ActividadCatalogo[];
}

export type TipoRegla =
  | 'CAMPO_OBLIGATORIO'
  | 'DOCUMENTO_REQUERIDO'
  | 'RANGO_VALOR'
  | 'PLAZO_MINIMO'
  | 'BLOQUEA_AVANCE'
  | 'REGLA_DERIVADA';

/** Condición que debe cumplirse para dar por terminada una actividad. */
export interface ReglaActividad {
  id: string;
  numeral: string;
  /** null = aplica a todas las modalidades. */
  modalidad: string | null;
  tipo: TipoRegla;
  config: Record<string, any>;
  mensaje?: string | null;
  orden: number;
  vigenteDesde: string;
  vigenteHasta?: string | null;
  condiciones?: Condicion[];
  acciones?: Accion[];
  conector?: 'AND' | 'OR';
  /** Frase legible que arma el backend. */
  descripcion?: string;
}

/** Lo que se envia al crear o reemplazar una regla. */
export interface GuardarRegla {
  /** Vacio = aplica a todas las modalidades. */
  modalidad?: string | null;
  tipo: TipoRegla;
  config: Record<string, any>;
  mensaje?: string;
  orden?: number;
  condiciones?: Condicion[];
  acciones?: Accion[];
  conector?: 'AND' | 'OR';
}

/** Estado de una celda de la matriz de cobertura. */
export type EstadoCelda = 'GLOBAL' | 'ESPECIFICA' | 'SIN_REGLA' | 'NO_APLICA';

export interface CeldaCobertura {
  modalidad: string;
  estado: EstadoCelda;
  reglaId?: string;
}

export interface FilaCobertura {
  clave: string;
  tipo: TipoRegla;
  /** El campo, el documento o el tipo: lo que identifica la condicion. */
  etiqueta: string;
  /** Codigo interno, solo como referencia. */
  codigo?: string;
  alcance: 'GLOBAL' | 'ESPECIFICA';
  reglaGlobalId: string | null;
  mensaje: string | null;
  celdas: CeldaCobertura[];
}

export interface Cobertura {
  numeral: string;
  nombre: string;
  modalidades: { codigo: string; nombre: string; aplica: boolean; motivo: string | null }[];
  filas: FilaCobertura[];
}

/**
 * Estado de una celda de la matriz general.
 *
 * Distingue lo que la matriz del Excel distingue y la pantalla no distinguía:
 * `CON_SALVEDAD` son las celdas que decían "si*" o traían texto propio.
 */
export type EstadoMatriz =
  | 'APLICA'
  | 'CON_EXCEPCION'
  | 'CON_SALVEDAD'
  | 'SIN_REGLAS'
  | 'SIN_FORMULARIO'
  | 'NO_APLICA';

export interface CeldaMatriz {
  modalidad: string;
  estado: EstadoMatriz;
  /** Por qué no aplica, o la condición que la matriz marca sin redactar. */
  motivo: string | null;
  /** El texto de la celda cuando la matriz no dice SI a secas. */
  variante: string | null;
  reglas: number;
  reglasPropias: number;
}

export interface FilaMatriz {
  numeral: string;
  etapa: number;
  nombre: string;
  descripcion: string | null;
  /** Días hábiles para hacerla, contados desde que le toca a alguien. */
  plazoDias?: number | null;
  /** Cuántos días hábiles antes del plazo empieza a avisar. */
  alertaDiasAntes?: number | null;
  campos: number;
  celdas: CeldaMatriz[];
}

export interface Matriz {
  modalidades: Modalidad[];
  filas: FilaMatriz[];
}

export interface ActividadDeFlujo {
  numeral: string;
  nombre: string;
  descripcion: string | null;
  aplica: boolean;
  motivo: string | null;
  campos: number;
  reglas: number;
  reglasPropias: number;
  salvedad: string | null;
  variante: string | null;
}

export interface EtapaDeFlujo {
  etapa: number;
  /** Ninguna de sus actividades aplica: el proceso pasa de largo. */
  seSalta: boolean;
  total: number;
  aplican: number;
  actividades: ActividadDeFlujo[];
}

export interface FlujoModalidad {
  modalidad: string;
  etapas: EtapaDeFlujo[];
}

export interface CampoConfigurable {
  id: string;
  numeral: string;
  codigo: string;
  etiqueta: string;
  ayuda?: string | null;
  tipo: string;
  obligatorio: boolean;
  grupo?: string | null;
  orden: number;
  activo: boolean;
  soloLectura: boolean;
  /** Las opciones de un campo de selección, en el orden en que se ofrecen. */
  opciones?: string[] | null;
}

export type Operador = 'ES' | 'NO_ES' | 'MAYOR_QUE' | 'MENOR_QUE' | 'ESTA_VACIO' | 'TIENE_VALOR';

export type TipoAccion =
  | 'EXIGIR_CAMPO'
  | 'MOSTRAR_CAMPO'
  | 'OCULTAR_CAMPO'
  | 'EXIGIR_DOCUMENTO'
  | 'BLOQUEAR_AVANCE';

export interface Condicion {
  /** Codigo del campo, o `modalidad` para condicionar por la del proceso. */
  campo: string;
  operador: Operador;
  valor?: any;
}

export interface Accion {
  accion: TipoAccion;
  objetivo: string;
  valor?: any;
}

/** Un campo tal como queda tras aplicar las reglas. */
export interface CampoSimulado {
  codigo: string;
  etiqueta: string;
  tipo: string;
  ayuda?: string | null;
  visible: boolean;
  obligatorio: boolean;
  /** Que reglas lo dejaron asi. */
  porque: string[];
}

export interface SimulacionFormulario {
  numeral: string;
  modalidad: string;
  campos: CampoSimulado[];
  reglasEvaluadas: number;
}

// ------------------------------------------- evaluación de ofertas (6.3) ---

/**
 * La evaluación se hace por fuera (EFDS-1157).
 *
 * El comité califica con sus propios formatos y su cuadro comparativo, y elige
 * la ganadora; la plataforma recibe la decisión ya tomada con el informe que la
 * sustenta. Por eso aquí no hay criterios, ni puntajes por dimensión, ni
 * consolidación: nada de eso se calcula en la aplicación.
 */

/** Vigente hasta que se rectifique: corregir no borra el resultado anterior. */
export type EstadoResultado = 'VIGENTE' | 'RECTIFICADO';

/** Una oferta de la lista publicada, como se ve al elegir la ganadora. */
export interface OfertaEvaluable {
  id: string;
  numero: number;
  nombre: string;
  identificacion: string;
  valorOfertado: number | null;
}

/** Un documento con que el comité sustenta lo que decidió. */
export interface EvidenciaEvaluacion {
  id: string;
  descripcion: string;
  cargadaPor: string | null;
  cargadaAt: string;
  /** El nombre del archivo tal como se subió. */
  nombre?: string | null;
  archivoUrl: string | null;
}

export interface ResultadoEvaluacion {
  id: string;
  estado: EstadoResultado;
  /**
   * Nula desde la 120: la evaluación de la 6.3 es preliminar y no nombra
   * ganadora; se decide en el informe definitivo (7.2). Los resultados de antes
   * la conservan, igual que los puntajes.
   */
  ganadora: OfertaEvaluable | null;
  puntajeObtenido: number | null;
  puntajeMaximo: number | null;
  valorEvaluado: number | null;
  /** Observación del informe preliminar, opcional. */
  justificacion: string | null;
  informe: { id: string; nombre: string; archivoUrl: string } | null;
  registradoPor: string | null;
  registradoAt: string;
  rectificadoPor: string | null;
  rectificadoAt: string | null;
  motivoRectificacion: string | null;
  evidencias: EvidenciaEvaluacion[];
}

export interface EstadoEvaluacion {
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  recepcionCerrada: boolean;
  comiteDesignado: boolean;
  /** En qué dimensiones integra el comité quien consulta. Vacío: solo mira. */
  misDimensiones: RolEvaluador[];
  esMiembroDelComite: boolean;
  puedeRegistrar: boolean;
  /** Si se puede volver a cargar el informe vigente (EFDS-1157). */
  puedeActualizar?: boolean;
  ofertas: OfertaEvaluable[];
  resultado: ResultadoEvaluacion | null;
  /** Los rectificados se muestran: explican que haya dos informes. */
  rectificados: ResultadoEvaluacion[];
}

/** De qué es cada archivo del informe preliminar (EFDS-1157). */
export type DimensionInforme = 'CONSOLIDADO' | 'JURIDICO' | 'TECNICO' | 'FINANCIERO';

/**
 * El informe de evaluación preliminar que carga el comité (EFDS-1157): uno o
 * varios archivos, sin puntajes ni ganadora.
 */
export interface RegistrarResultado {
  observacion?: string;
  /** Una por archivo, en el mismo orden. */
  dimensiones?: DimensionInforme[];
  firma?: EvidenciaFirmaOtp;
}

/* ---------------------------------------------------------------------------
 * Traslado del informe de evaluación y subsanaciones — actividades 6.4 a 6.6
 * (EFDS-1158).
 *
 * Evaluadas las ofertas, la entidad publica el informe preliminar, lo traslada
 * y abre el término para que los oferentes subsanen y observen. Es el debido
 * proceso previo a la adjudicación.
 * ------------------------------------------------------------------------- */

/**
 * Borrador es el informe generado y no publicado; trasladado, el que ya se
 * notificó y tiene término corriendo; cerrado, el que lo agotó. Anulado no se
 * borra: explica por qué hubo que rehacerlo.
 */
export type EstadoInforme = 'BORRADOR' | 'TRASLADADO' | 'CERRADO' | 'ANULADO';

/** Una oferta recibida, como quedó congelada en el informe. */
export interface OfertaEnInforme {
  oferenteId: string;
  numero: number;
  nombre: string;
  identificacion: string | null;
  valorOfertado: number | null;
  ganadora: boolean;
}

/**
 * El resultado del comité tal como estaba el día del traslado.
 *
 * Copia y no referencia: si el comité rectifica después, el informe que recibió
 * el oferente tiene que seguir leyéndose igual.
 */
export interface ResultadoCongelado {
  modalidad: string | null;
  resultadoId: string;
  /** Nula en el preliminar desde la 120; el definitivo siempre la lleva (EFDS-1157). */
  ganadora: { oferenteId: string; nombre: string; identificacion: string | null } | null;
  puntajeObtenido: number | null;
  puntajeMaximo: number | null;
  valorEvaluado: number | null;
  justificacion: string | null;
  informeDocumentoId: string;
  evidencias: { documentoId: string; descripcion: string }[];
  ofertas: OfertaEnInforme[];
}

export interface InformeEvaluacion {
  id: string;
  numero: number;
  estado: EstadoInforme;
  resultadoId: string;
  resultado: ResultadoCongelado;
  /** Recibidas, no habilitadas: quién queda habilitado lo decide el comité. */
  ofertasRecibidas: number;
  observacionEntidad: string | null;
  informe: { id: string; nombre: string; archivoUrl: string } | null;
  evidencia: { id: string; nombre: string; archivoUrl: string } | null;
  generadoPor: string | null;
  generadoAt: string;
  trasladadoPor: string | null;
  trasladadoAt: string | null;
  /** Registro informativo de la 6.4 (138). */
  medioPublicacion?: string | null;
  enlaceProceso?: string | null;
  observacionesTraslado?: string | null;
  plazoDiasHabiles: number | null;
  venceEl: string | null;
  diasRestantes: number | null;
  estadoPlazo: EstadoPlazo;
  cerradoPor: string | null;
  cerradoAt: string | null;
  anuladoAt: string | null;
  motivoAnulacion: string | null;
}

export interface EstadoTraslado {
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  /** Sin fila no se inventa un término: la pantalla lo dice y bloquea. */
  plazo: { diasHabiles: number; fundamento: string | null; confirmado: boolean } | null;
  hayResultado: boolean;
  puedeGenerar: boolean;
  puedeTrasladar: boolean;
  informe: InformeEvaluacion | null;
  anulados: InformeEvaluacion[];
}

/** Aporta lo que faltaba, o cuestiona la evaluación. No se responden igual. */
export type TipoSubsanacion = 'SUBSANACION' | 'OBSERVACION';

export interface Subsanacion {
  id: string;
  tipo: TipoSubsanacion;
  oferta: { id: string; numero: number; nombre: string } | null;
  presentadoPor: string;
  identificacion: string | null;
  fechaPresentacion: string;
  /** Extemporáneo no es rechazado: quien decide si lo acepta es la entidad. */
  extemporanea: boolean;
  asunto: string;
  /** Solo en los escritos registrados antes de que se dejara de transcribir (EFDS-1158). */
  contenido: string | null;
  /** El escrito del oferente, en el orden en que se adjuntaron sus archivos. */
  soportes: { id: string; nombre: string; archivoUrl: string }[];
  respuesta: string | null;
  respuestaDocumento: { id: string; nombre: string; archivoUrl: string } | null;
  aceptada: boolean | null;
  respondidaPor: string | null;
  respondidaAt: string | null;
  registradoPor: string | null;
  registradoAt: string;
}

export interface EstadoSubsanaciones {
  aplica: boolean;
  motivoNoAplica: string | null;
  trasladado: boolean;
  informeId?: string;
  venceEl: string | null;
  enTermino: boolean;
  puedeRegistrar: boolean;
  pendientesDeRespuesta?: number;
  terminoVencido?: boolean;
  puedeCerrar?: boolean;
  /** Si el parámetro de solo pruebas está saltando el plazo de espera (EFDS-2064). */
  plazosSaltados?: boolean;
  /**
   * La llave de pruebas: dar por terminado el plazo sin esperar los días
   * hábiles. Solo llega en true a quien tiene `contratacion.plazo.terminar`
   * —hoy, el superadministrador— y solo mientras el término siga corriendo.
   *
   * Opcional como sus vecinas de este bloque, que el backend solo manda cuando
   * hay informe en juego.
   */
  puedeTerminarPlazo?: boolean;

  /** Una subsanación aceptada puede obligar al comité a rectificar (6.3). */
  requiereRectificacion?: boolean;
  subsanaciones: Subsanacion[];
}

/** Lo que el gestor transcribe de lo que presentó un oferente. */
export interface RegistrarSubsanacion {
  oferenteId: string;
  tipo: TipoSubsanacion;
  fechaPresentacion: string;
  asunto: string;
}

/* ---------------------------------------------------------------------------
 * Adjudicación — etapa 7, actividades 7.1 a 7.3, con la 7.1.1 (EFDS-1159).
 *
 * Cerrado el traslado, la entidad celebra la audiencia —donde en obra pública
 * se abre el sobre económico—, produce el informe definitivo y adjudica por
 * acto del Ordenador del Gasto. Es el desenlace del proceso.
 * ------------------------------------------------------------------------- */

export type EstadoAudiencia = 'CELEBRADA' | 'ANULADA';

/** Una grabación no se lee como una respuesta: el tipo evita adivinar. */
export type TipoPiezaAudiencia = 'GRABACION' | 'OBSERVACION' | 'ANEXO';

export interface PiezaAudiencia {
  id: string;
  tipo: TipoPiezaAudiencia;
  descripcion: string;
  cargadaPor: string | null;
  cargadaAt: string;
  archivoUrl: string | null;
}

export interface SobreEconomico {
  id: string;
  oferta: { id: string; numero: number; nombre: string } | null;
  /** Lo que traía el sobre. */
  valorOfertado: number;
  /** Lo que la oferta había declarado al presentarse. */
  valorDeclarado: number | null;
  /** El hecho por el que el sobre se abre delante de todos. */
  coincideConLoDeclarado: boolean | null;
  observacion: string | null;
  abiertoPor: string | null;
  abiertoAt: string;
  evidenciaUrl: string | null;
}

export interface AudienciaAdjudicacion {
  id: string;
  estado: EstadoAudiencia;
  celebradaAt: string;
  presididaPor: string;
  resumen: string | null;
  acta: { id: string; nombre: string; archivoUrl: string } | null;
  registradaPor: string | null;
  registradaAt: string;
  anuladaAt: string | null;
  motivoAnulacion: string | null;
  piezas: PiezaAudiencia[];
  sobres: SobreEconomico[];
}

export interface EstadoAudienciaAdjudicacion {
  aplica: boolean;
  motivoNoAplica: string | null;
  modalidad: string | null;
  modalidadNombre: string | null;
  trasladoCerrado: boolean;
  aplicaSobreEconomico: boolean;
  motivoNoAplicaSobre: string | null;
  puedeCelebrar: boolean;
  audiencia: AudienciaAdjudicacion | null;
  anuladas: AudienciaAdjudicacion[];
  ofertas: OfertaEvaluable[];
}

export type EstadoInformeDefinitivo = 'BORRADOR' | 'PUBLICADO' | 'ANULADO';

/** Qué cambió entre lo que se notificó y lo que se va a adjudicar. */
export interface CambiosDelDefinitivo {
  huboRectificacion: boolean;
  motivoRectificacion: string | null;
  cambioLaGanadora: boolean;
  subsanacionesAceptadas: { id: string; oferente: string; asunto: string }[];
  escritosPresentados: number;
}

export interface InformeDefinitivo {
  id: string;
  estado: EstadoInformeDefinitivo;
  informePreliminarId: string;
  resultadoId: string;
  resultado: ResultadoCongelado;
  cambios: CambiosDelDefinitivo;
  ofertasRecibidas: number;
  informe: { id: string; nombre: string; archivoUrl: string } | null;
  evidencia: { id: string; nombre: string; archivoUrl: string } | null;
  /** Enlace de la publicación en SECOP (119). */
  enlacePublicacion?: string | null;
  /** Documentos adicionales del informe (138). */
  anexos?: { id: string; nombre: string; archivoUrl: string }[];
  /** Por qué el definitivo cambia frente al preliminar (138). */
  justificacionCambios?: string | null;
  /** Cada versión generada, en orden; la última es la vigente (119). */
  versiones?: VersionInformeDefinitivo[];
  generadoPor: string | null;
  generadoAt: string;
  publicadoPor: string | null;
  publicadoAt: string | null;
  anuladoAt: string | null;
  motivoAnulacion: string | null;
}

/** Una versión del informe definitivo, con su motivo y su publicación (EFDS-1159). */
export interface VersionInformeDefinitivo {
  numero: number;
  generadoAt: string;
  generadoPor: string | null;
  motivo: string | null;
  informe: { id: string; nombre: string; archivoUrl: string } | null;
  evidencia: { id: string; nombre: string; archivoUrl: string } | null;
  enlacePublicacion: string | null;
  publicadoAt: string | null;
  publicadoPor: string | null;
}

export interface EstadoInformeDefinitivoProceso {
  aplica: boolean;
  motivoNoAplica: string | null;
  trasladoCerrado: boolean;
  audienciaPendiente: boolean;
  hayResultado: boolean;
  puedeGenerar: boolean;
  /** Si generar otra vez es actualizar: entonces pide motivo. */
  actualizarPideMotivo?: boolean;
  puedePublicar: boolean;
  informe: InformeDefinitivo | null;
  anulados: InformeDefinitivo[];
}

export type EstadoActo = 'VIGENTE' | 'REVOCADO';

export interface ActoAdjudicacion {
  id: string;
  estado: EstadoActo;
  informeDefinitivoId: string;
  adjudicatario: OfertaEvaluable | null;
  numeroActo: string;
  fechaActo: string;
  valorAdjudicado: number;
  correoContratista: string | null;
  acto: { id: string; nombre: string; archivoUrl: string } | null;
  evidencia: { id: string; nombre: string; archivoUrl: string } | null;
  notificadoAt: string | null;
  publicadoAt: string | null;
  emitidoPor: string | null;
  emitidoAt: string;
  revocadoPor: string | null;
  revocadoAt: string | null;
  motivoRevocacion: string | null;
}

export interface EstadoAdjudicacion {
  aplica: boolean;
  motivoNoAplica: string | null;
  /** Directa: sin ofertas ni informe definitivo, el acto trae al contratista. */
  sinConvocatoria: boolean;
  informeDefinitivoPublicado: boolean;
  /** La ganadora que propone el informe: el acto puede apartarse, con motivo. */
  ganadoraPropuesta: { oferenteId: string; nombre: string; valorEvaluado: number | null } | null;
  puedeAdjudicar: boolean;
  acto: ActoAdjudicacion | null;
  revocados: ActoAdjudicacion[];
  ofertas: OfertaEvaluable[];
}

// ------------------------------------------ declaratoria desierta (EFDS-1160) --

/**
 * Por qué el proceso no terminó en contrato.
 *
 * Dos caminos distintos del expediente: que no se presentara nadie y que se
 * presentaran y ninguna quedara habilitada. La segunda exige el informe del
 * comité, que es lo único que sustenta ese veredicto.
 */
export type CausalDesierta = 'SIN_OFERTAS' | 'SIN_OFERTAS_HABILITADAS';

export type EstadoDesierta = 'VIGENTE' | 'REVOCADA';

export interface DeclaratoriaDesierta {
  id: string;
  estado: EstadoDesierta;
  causal: CausalDesierta;
  motivo: string;
  numeroActo: string;
  fechaActo: string;
  ofertasRecibidas: number;
  /** La declaratoria se apartó de una ganadora que el comité ya había nombrado. */
  seApartaDelResultado: boolean;
  acto: { id: string; nombre: string; archivoUrl: string } | null;
  informeComite: { id: string; nombre: string; archivoUrl: string } | null;
  evidencia: { id: string; nombre: string; archivoUrl: string } | null;
  notificadaAt: string | null;
  publicadaAt: string | null;
  declaradaPor: string | null;
  declaradaAt: string;
  revocadaPor: string | null;
  revocadaAt: string | null;
  motivoRevocacion: string | null;
}

export interface EstadoDeclaratoriaDesierta {
  aplica: boolean;
  motivoNoAplica: string | null;
  recepcionCerrada: boolean;
  ofertasRecibidas: number;
  /** Qué causal cabe según lo que el expediente muestra; la pantalla no ofrece otra. */
  causalesPosibles: CausalDesierta[];
  adjudicado: boolean;
  /** Sin acto en la modalidad (TVEC), adjudica el definitivo publicado: se anula en la 7.2. */
  adjudicadoPorDefinitivo?: boolean;
  /** Si el comité nombró una ganadora, declarar desierto se aparta de él. */
  ganadoraDelComite: { oferenteId: string; numero: number; nombre: string } | null;
  /** Con el informe preliminar de la 6.3 cargado, ese es el del comité (EFDS-1157). */
  informePreliminarCargado?: boolean;
  puedeDeclarar: boolean;
  declaratoria: DeclaratoriaDesierta | null;
  revocadas: DeclaratoriaDesierta[];
}

/** Lo que se firma para cerrar el proceso sin contrato. */
export interface DeclararDesierto {
  causal: CausalDesierta;
  motivo: string;
  numeroActo: string;
  fechaActo: string;
  /** Obligatoria solo si el comité ya había registrado una ganadora. */
  justificacion?: string;
}

/** Lo que el Ordenador del Gasto firma. */
export interface Adjudicar {
  /** Con convocatoria. Sin ella van los tres campos del contratista (122). */
  oferenteId?: string;
  contratistaNombre?: string;
  contratistaDocumento?: string;
  contratistaTipo?: TipoPersonaContratista;
  numeroActo: string;
  fechaActo: string;
  valorAdjudicado: number;
  /** Para notificarle desde la plataforma: el contratista no tiene cuenta (088). */
  correoContratista?: string;
  /** Obligatoria solo si el adjudicatario no es la ganadora del informe. */
  justificacion?: string;
  firma?: EvidenciaFirmaOtp;
}

// ---------------------------- etapa 8 · contrato electronico (8.1) ---------

/** Determina si la legalizacion exigira ARL (EFDS-1164, criterio 2). */
export type TipoPersonaContratista = 'NATURAL' | 'JURIDICA';

export type EstadoContrato =
  | 'GENERADO'
  | 'ACEPTADO'
  | 'RECHAZADO'
  | 'PERFECCIONADO'
  | 'LEGALIZADO';

/** Las dos partes que suscriben el contrato (EFDS-1162). */
export type ParteFirmante = 'ORDENADOR' | 'CONTRATISTA';

export interface FirmaContrato {
  parte: ParteFirmante;
  firmanteNombre: string;
  firmanteDocumento: string | null;
  fechaFirma: string;
  registradaPor: string | null;
}

/** Lo que la pantalla envia para registrar una firma. */
export interface DatosFirma {
  parte: ParteFirmante;
  firmanteNombre: string;
  firmanteDocumento?: string;
  fechaFirma: string;
}

/** Las partes que firman con una sola evidencia (AJU-001): la que no se nombra no firma. */
export interface DatosFirmas {
  ordenadorNombre?: string;
  ordenadorDocumento?: string;
  contratistaNombre?: string;
  contratistaDocumento?: string;
  fechaFirma: string;
}

export interface TipologiaContrato {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  exigeGarantias: boolean;
}

/** Formato del SIG del que sale la minuta, ofrecido para descarga. */
export interface FormatoContrato {
  id: string;
  codigo: string;
  nombre: string;
  version: string;
  archivoUrl: string | null;
}

/** En qué se pacta el plazo del contrato (138). */
export type UnidadPlazo = 'DIAS' | 'MESES' | 'ANIOS';

export interface ContratoDelProceso {
  id: string;
  tipologia: string;
  tipologiaNombre: string;
  numero: string;
  objeto: string;
  valor: number;
  plazoDias: number | null;
  /** El plazo como se pactó (138): número con su unidad o fecha cierta. */
  plazoUnidad?: UnidadPlazo | null;
  plazoCantidad?: number | null;
  plazoFechaFin?: string | null;
  /** «6 meses», «hasta el 2026-12-31». */
  plazoTexto?: string | null;
  contratista: {
    documento: string;
    nombre: string;
    tipo: TipoPersonaContratista;
  };
  estado: EstadoContrato;
  generadoPor: string | null;
  generadoAt: string;
  aceptadoPor: string | null;
  aceptadoAt: string | null;
  aceptadoObservacion: string | null;
  perfeccionadoAt: string | null;
  minuta: { nombre: string; url: string | null } | null;
}

export interface EstadoContratoProceso {
  /** Las dos condiciones por separado, para poder decir cual falta. */
  adjudicado: boolean;
  motivoNoAdjudicado: string | null;
  /** Hay declaratoria desierta vigente: el proceso terminó sin contrato. */
  desierto?: boolean;
  /** Lo que fija el acto vigente de la 7.3: el contrato no puede apartarse. */
  adjudicacion: {
    /** De dónde sale: «el acto RES-1», «el informe definitivo (7.2)» o «el estudio previo» (Persona Natural). */
    fuente: string;
    /** Tope del contrato; nulo si nada lo fija. */
    valor: number | null;
    contratista: {
      nombre: string;
      documento: string | null;
      tipo: TipoPersonaContratista | null;
    };
  } | null;
  puedeGenerar: boolean;
  tipologias: TipologiaContrato[];
  formatos: FormatoContrato[];
  contrato: ContratoDelProceso | null;
  /** La suscripcion: quien firmo y cual parte falta (EFDS-1162). */
  puedeFirmar: boolean;
  perfeccionado: boolean;
  firmas: FirmaContrato[];
  partesPendientes: ParteFirmante[];
}

// ------------------------ etapa 8 · polizas, garantias y ARL (8.4/8.5) ----

export type EstadoGarantia = 'CARGADA' | 'APROBADA' | 'RECHAZADA';

export interface TipoAmparoCatalogo {
  codigo: string;
  nombre: string;
  /** Tipos de póliza en los que se ofrece; vacío = en todos (145). */
  tiposPoliza: string[];
}

export interface TipoPolizaCatalogo {
  codigo: string;
  nombre: string;
}

export interface AmparoDeGarantia {
  tipo: string;
  /** El nombre con que se registró, aunque el catálogo cambie después (AJU-002). */
  tipoNombre?: string;
  valorAsegurado: number;
  vigenciaDesde: string;
  vigenciaHasta: string;
}

export interface GarantiaDelContrato {
  id: string;
  aseguradora: string;
  numeroPoliza: string;
  /** Qué clase de garantía es (145); nula en las registradas antes. */
  tipoPoliza?: string | null;
  tipoPolizaNombre?: string | null;
  estado: EstadoGarantia;
  cargadaPor: string | null;
  revisadaPor: string | null;
  revisadaAt: string | null;
  motivoRechazo: string | null;
  /** La aprobación que se dio en SECOP II (revisión de QA de EFDS-1164). */
  fechaAprobacionSecop?: string | null;
  /** Ordenados por vencimiento: el primero es el que hay que vigilar. */
  amparos: AmparoDeGarantia[];
}

export interface AfiliacionArlRegistro {
  afiliadoPor: 'ENTIDAD' | 'CONTRATISTA';
  administradora: string;
  numeroAfiliacion: string | null;
  fechaAfiliacion: string;
  registradaPor: string | null;
}

export interface EstadoLegalizacion {
  suscrito: boolean;
  motivoNoSuscrito: string | null;
  contratista?: { nombre: string; tipo: TipoPersonaContratista };
  requiereArl: boolean;
  tiposPoliza: TipoPolizaCatalogo[];
  tiposAmparo: TipoAmparoCatalogo[];
  garantias: GarantiaDelContrato[];
  arl: AfiliacionArlRegistro | null;
  legalizado: boolean;
  /** Que falta, dicho por el servidor en palabras. */
  pendientes: string[];
  /** Que puede hacer quien consulta; sin esto la pantalla ofreceria un 403. */
  puedeCargar: boolean;
  puedeAprobar: boolean;
}

/** Lo que la pantalla envia al cargar una garantia. */
export interface DatosGarantia {
  aseguradora: string;
  numeroPoliza: string;
  tipoPoliza: string;
  amparos: AmparoDeGarantia[];
  /** Cuándo se aprobó en SECOP II: con ella la póliza entra aprobada. */
  fechaAprobacionSecop: string;
}

/** Lo que la pantalla envia al registrar la ARL. */
export interface DatosArl {
  afiliadoPor: 'ENTIDAD' | 'CONTRATISTA';
  administradora: string;
  numeroAfiliacion?: string;
  fechaAfiliacion: string;
  firma?: EvidenciaFirmaOtp;
}

/** Lo que la pantalla envia para generar el contrato. */
export interface DatosContrato {
  tipologia: string;
  numero: string;
  objeto: string;
  valor: number;
  plazoDias?: number;
  plazoUnidad?: UnidadPlazo;
  plazoCantidad?: number;
  plazoFechaFin?: string;
  contratistaDocumento: string;
  contratistaNombre: string;
  contratistaTipo: TipoPersonaContratista;
  plantillaId?: string;
}

/** Tipologia de contrato configurable (EFDS-1161). */
export interface TipologiaConfigurable {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  numeralFormato: string;
  exigeGarantias: boolean;
  activo: boolean;
  orden: number;
}

/** Lo que la pantalla envia al crear o ajustar una tipologia. */
export interface GuardarTipologia {
  codigo: string;
  nombre: string;
  descripcion?: string;
  exigeGarantias?: boolean;
  activo?: boolean;
  orden?: number;
}

/** Tipo de póliza configurable (145). */
export interface TipoPolizaConfigurable {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  activo: boolean;
  orden: number;
}

/** Tipo de amparo (cobertura) configurable (145). */
export interface TipoAmparoConfigurable extends TipoPolizaConfigurable {
  /** Tipos de póliza en los que se ofrece; vacío = en todos. */
  tiposPoliza: string[];
  /** Sigue amparando tras liquidar el contrato: el cierre definitivo lo espera. */
  amparaTrasElContrato: boolean;
}

export interface GuardarTipoPoliza {
  codigo: string;
  nombre: string;
  descripcion?: string;
  activo?: boolean;
  orden?: number;
}

export interface GuardarTipoAmparo extends GuardarTipoPoliza {
  tiposPoliza?: string[];
  amparaTrasElContrato?: boolean;
}

// ---------------------- etapa 8 · supervision del contrato (8.2) -----------

/** El supervisor como lo dice el acto: no entra a la aplicación (136). */
/** Frente en el que una persona apoya al supervisor (171). */
export type TipoApoyoSupervision = 'JURIDICO' | 'TECNICO' | 'FINANCIERO';

/** Apoyo a la supervisión que asigna el ordenador del gasto (171). Opcional. */
export interface ApoyoSupervision {
  tipo: TipoApoyoSupervision;
  nombre: string;
  cargo?: string | null;
  email?: string | null;
}

export interface SupervisorContrato {
  id: string;
  nombre: string;
  cargo: string | null;
  email: string | null;
  fechaDesignacion: string;
  designadoPor: string | null;
  /** Nulo mientras no quede constancia de que se le aviso (matriz 8.2). */
  alertaEnviadaAt: string | null;
  acto: { nombre: string; url: string | null } | null;
  /** Lo que se le mandó en el correo además del acto (124). */
  anexos?: { nombre: string; url: string | null }[];
  mensajeCorreo?: string | null;
  /** El soporte de que se le notificó por fuera, si el correo no salió (138). */
  evidenciaAviso?: { nombre: string; url: string } | null;
  /** Apoyos jurídico, técnico y financiero (171). */
  apoyos?: ApoyoSupervision[];
}

/** Si salió el correo de la designación (124) y, si no, por qué. */
export interface ResultadoCorreoSupervisor {
  enviado: boolean;
  para: string | null;
  /** A quién más le salió copia: abogado revisor y correo general de Contratación. */
  copias?: string[];
  adjuntos: string[];
  /** Los que no cupieron en el correo: quedan en el expediente. */
  quedanFuera: string[];
  motivo: string | null;
}

/** Quien supervisO antes; se conserva porque respondiO por ese periodo. */
export interface SupervisionRelevada {
  nombre: string;
  cargo: string | null;
  fechaDesignacion: string;
  relevadoAt: string | null;
  motivoRelevo: string | null;
  /** El memorando que lo designó, para abrirlo desde el historial. */
  acto?: { nombre: string; url: string | null } | null;
  /** Los apoyos que tenía mientras fue supervisor (171). */
  apoyos?: ApoyoSupervision[];
}

export interface EstadoSupervision {
  /**
   * Si el contrato ya admite supervisor. La matriz sitúa la designación en el
   * puesto 2 de la etapa, así que basta con que esté perfeccionado: no se
   * espera a las garantías, que van en 8.4.
   */
  admiteSupervisor: boolean;
  motivoNoAdmite: string | null;
  contrato?: { numero: string; objeto: string };
  puedeDesignar?: boolean;
  supervisor: SupervisorContrato | null;
  /** El aviso que pide la matriz sigue pendiente. */
  avisoPendiente: boolean;
  historial: SupervisionRelevada[];
  /** Solo en la respuesta de designar, reasignar o reenviar: cómo le fue al correo. */
  correo?: ResultadoCorreoSupervisor;
}

/** Lo que la pantalla envia al designar. */
export interface DatosSupervisor {
  /** Como figura en el acto: el supervisor no tiene cuenta (136). */
  nombre: string;
  cargo?: string;
  /** A donde le llega el acto (124). */
  email?: string;
  fechaDesignacion: string;
  /** Lo que se le escribe en el correo de la designación (124). */
  mensaje?: string;
  firma?: EvidenciaFirmaOtp;
}

/** Relevar al supervisor vigente y designar al nuevo en un solo acto (EFDS-1169). */
export interface DatosReasignacion extends DatosSupervisor {
  motivo: string;
}

// ---------------------- etapa 8 · registro presupuestal (8.3) --------------

/** Mismo ciclo que el CDP: es el mismo tramite en otro momento. */
export type EstadoRp = 'SOLICITADO' | 'VERIFICADO' | 'EXPEDIDO' | 'RECHAZADO' | 'ANULADO';

export interface RegistroPresupuestal {
  id: string;
  numero: string | null;
  valor: number | null;
  rubro: string | null;
  fechaExpedicion: string | null;
  vigenciaFiscal: number | null;
  estado: EstadoRp;
  observaciones: string | null;
  solicitadoPor: string | null;
  expedidoPor: string | null;
}

export interface EstadoRegistroPresupuestal {
  suscrito: boolean;
  motivoNoSuscrito: string | null;
  contrato?: { numero: string; valor: number };
  puedeSolicitar?: boolean;
  /** Si se puede cargar el RP expedido (o completar un trámite viejo). */
  puedeCargar?: boolean;
  rp: RegistroPresupuestal | null;
  expedido: boolean;
  /** Avisa si el RP no alcanza a cubrir el valor del contrato. */
  advertencia: string | null;
  /** Los correos de la 8.3 (lote QA #8): solicitud a Presupuesto y aviso de inicio. */
  correos?: CorreosDelRp;
  /** Lo que acaba de salir, tras enviar uno. */
  envio?: ResultadoEnvioRp;
}

/** Lo que la 8.3 propone en cada correo y lo que ya se envió (lote QA #8, EFDS-1163). */
export interface CorreosDelRp {
  puedeSolicitar: boolean;
  /** El buzón de Presupuesto de Configuración, si está. */
  presupuesto: string | null;
  mensajeSugerido: string;
  /** Solo en Contratación Directa – Persona Natural. */
  avisoInicio: boolean;
  puedeAvisar: boolean;
  publicador: string | null;
  /** El del acto de la 7.3, si lo trae. */
  contratista: string | null;
  envios: EnvioDelRp[];
}

export interface EnvioDelRp {
  tipo: 'PRESUPUESTO' | 'PUBLICADOR';
  fecha: string;
  usuario: string | null;
  para: string[];
  noSalio: string[];
  documentos: string[];
  quedanFuera: string[];
  fechaInicio: string | null;
}

export interface ResultadoEnvioRp {
  enviado: boolean;
  para: string[];
  noSalio: string[];
  adjuntos: string[];
  quedanFuera: string[];
}

export interface SolicitudRpPorCorreo {
  para: string;
  mensaje: string;
  documentoIds: string[];
}

export interface AvisoInicioContrato {
  publicador: string;
  contratista?: string;
  otros?: string;
  fechaInicio: string;
  mensaje?: string;
}

export interface DatosSolicitudRp {
  rubro?: string;
  valor?: number;
  vigenciaFiscal?: number;
}

export interface DatosExpedicionRp {
  numero: string;
  valor: number;
  fechaExpedicion: string;
  rubro?: string;
  vigenciaFiscal?: number;
  firma?: EvidenciaFirmaOtp;
}

// ---------------------- etapa 8 · publicacion del contrato (8.8) -----------

/** La historia dice SECOP II y la matriz la pagina web: se registra cual. */
export type DestinoPublicacion = 'SECOP_II' | 'WEB_ESAP';

export interface PublicacionDelContrato {
  id: string;
  destino: DestinoPublicacion;
  fechaPublicacion: string;
  fechaLimite: string | null;
  plazoDiasHabiles: number | null;
  secopNumero: string | null;
  secopUrl: string | null;
  publicadoPor: string | null;
  /** Si llego dentro del plazo; publicar tarde es un hallazgo. */
  aTiempo: boolean | null;
  diasHabilesRestantes: number | null;
  estadoPlazo: EstadoPlazo;
}

export interface EstadoPublicacionContrato {
  /** Firmado por las dos partes: desde ahí corre el plazo de publicación. */
  suscrito: boolean;
  motivoNoSuscrito: string | null;
  contrato?: { numero: string; objeto: string };
  plazo: { diasHabiles: number; fundamento: string | null; confirmado: boolean };
  publicaciones: PublicacionDelContrato[];
  /** Que destinos faltan, dicho por el servidor. */
  pendientes: DestinoPublicacion[];
}

/** Lo que la pantalla envia al registrar la publicacion. */
export interface DatosPublicacionContrato {
  destino: DestinoPublicacion;
  fechaPublicacion: string;
  secopNumero?: string;
  secopUrl?: string;
  firma?: EvidenciaFirmaOtp;
}

// ---------------------- etapa 9 · reunión y acta de inicio (9.1) ----------

/** La reunión que da comienzo formal a la ejecución (EFDS-1167). */
/** El plazo pactado del contrato (8.1), como lo manda el servidor (170). */
export interface PlazoDelContrato {
  dias: number | null;
  unidad: 'DIAS' | 'MESES' | 'ANIOS' | null;
  cantidad: number | null;
  fechaFin: string | null;
}

export interface ReunionDeInicio {
  id: string;
  fechaInicio: string;
  /** El último día de ejecución registrado con la reunión (170, MEJ-016). */
  fechaFinEjecucion?: string | null;
  temasTratados: string;
  asistentes: string | null;
  /** Si el contrato la pactó; de eso dependía que el acta fuera exigible. */
  actaPactada: boolean;
  registradoPor: string | null;
  createdAt: string;
}

export interface EstadoActaInicio {
  /** El contrato tiene sus coberturas en firme. */
  legalizado: boolean;
  tieneSupervisor: boolean;
  /** El RP expedido (8.3): requisito de ejecución con la garantía aprobada. */
  tieneRp?: boolean;
  puedeIniciar: boolean;
  /** Qué falta, dicho por el servidor y no deducido en pantalla. */
  motivoNoPuede: string | null;
  /** Si este contrato exige ARL: solo persona natural (EFDS-1164). */
  requiereArl: boolean;
  contrato?: {
    numero: string;
    objeto: string;
    enEjecucion: boolean;
    ejecucionDesde: string | null;
    /** El plazo pactado en la 8.1, para proponer el último día (170). */
    plazo?: PlazoDelContrato;
    /** El último día de ejecución hoy, con las prórrogas que haya (170). */
    terminaEl?: string | null;
  };
  supervisor: { nombre: string; cargo: string | null } | null;
  acta: ReunionDeInicio | null;
  /** Si la modalidad suscribe acta de inicio: lo dice la matriz para la 8.7. */
  actaAplica: boolean;
  /** El acta suscrita en la 8.7, que la reunión toma sin volver a pedirla. */
  suscripcion: ActaSuscrita | null;
}

/** El acta de inicio firmada por las dos partes (actividad 8.7, migración 089). */
export interface ActaSuscrita {
  fechaSuscripcion: string;
  registradoPor: string | null;
  createdAt: string;
  documento: { nombre: string; url: string; mimeType: string | null } | null;
}

/** Lo que la 8.7 sabe del acta de inicio del contrato. */
export interface EstadoSuscripcionActa {
  /** Si la modalidad la suscribe, según la matriz. */
  aplica: boolean;
  puedeRegistrar: boolean;
  motivoNoPuede: string | null;
  legalizado: boolean;
  requiereArl: boolean;
  suscripcion: ActaSuscrita | null;
}

/** Lo que la pantalla envia al registrar la reunion. */
export interface DatosActaInicio {
  fechaInicio: string;
  /** Fecha de finalización de ejecución del contrato (170, MEJ-016). */
  fechaFinEjecucion?: string;
  temasTratados: string;
  asistentes?: string;
  actaPactada?: boolean;
  firma?: EvidenciaFirmaOtp;
}

// ---------------------- etapa 9 · seguimiento de la ejecución (9.2) -------

export type TipoSeguimiento = 'INFORME' | 'ACTA' | 'SOPORTE';

/** Un soporte de la ejecución con el periodo que cubre (EFDS-1168). */
export interface SoporteSeguimiento {
  id: string;
  tipo: TipoSeguimiento;
  descripcion: string;
  fechaSoporte: string;
  periodoDesde: string | null;
  periodoHasta: string | null;
  registradoPor: string | null;
  createdAt: string;
  documento: { nombre: string; url: string | null } | null;
}

export interface EstadoSeguimiento {
  enEjecucion: boolean;
  puedeCargar: boolean;
  /** Qué falta, dicho por el servidor y no deducido en pantalla. */
  motivoNoPuede: string | null;
  contrato: {
    numero: string;
    objeto: string;
    estado: string;
    valor: number | null;
    ejecucionDesde: string | null;
    /** El último día de ejecución, con las prórrogas (170, MEJ-016). */
    terminaEl?: string | null;
    perfeccionadoAt: string | null;
    legalizadoAt: string | null;
  } | null;
  /** Quién responde por qué, que es el segundo criterio de la historia. */
  responsables: {
    contratista: { nombre: string; tipo: string };
    supervisor: {
      nombre: string;
      cargo: string | null;
      email: string | null;
      desde: string;
    } | null;
    inicioRegistradoPor: string | null;
  } | null;
  soportes: SoporteSeguimiento[];
  resumen?: {
    total: number;
    informes: number;
    actas: number;
    /** Desde cuándo no se reporta nada. */
    ultimoSoporte: string | null;
  };
}

/** Lo que la pantalla envia al cargar un soporte. */
export interface DatosSeguimiento {
  tipo: TipoSeguimiento;
  descripcion: string;
  fechaSoporte: string;
  periodoDesde?: string;
  periodoHasta?: string;
}

// ----------------------- etapa 9 · tramite de pagos (9.4) ------------------

export type EstadoPago = 'RADICADO' | 'AVALADO' | 'DEVUELTO' | 'TRAMITADO' | 'ANULADO';

/**
 * Lo que acompana a la cuenta de cobro.
 *
 * Los dos primeros son los que la integracion con Click evitaria pedir.
 * Mientras no exista se cargan a mano.
 */
export type TipoSoportePago =
  | 'SEGURIDAD_SOCIAL'
  | 'RUT'
  | 'CERTIFICACION_BANCARIA'
  | 'OTRO'
  /** El aval firmado del supervisor (136): entra al avalar, no como soporte suelto. */
  | 'AVAL_SUPERVISOR';

export interface SoportePago {
  id: string;
  tipo: TipoSoportePago;
  descripcion: string | null;
  documento: { nombre: string; url: string } | null;
}

export interface PagoContrato {
  id: string;
  /** Consecutivo dentro del contrato: «el pago 3». */
  numero: number;
  periodoDesde: string;
  periodoHasta: string;
  valor: number;
  estado: EstadoPago;
  radicadoAt: string;
  radicadoPor: string | null;
  avaladoAt: string | null;
  avaladoPor: string | null;
  observacionAval: string | null;
  devueltoAt: string | null;
  motivoDevolucion: string | null;
  tramitadoAt: string | null;
  referenciaPago: string | null;
  motivoAnulacion: string | null;
  factura: { nombre: string; url: string } | null;
  informe: { nombre: string; url: string } | null;
  soportes: SoportePago[];
}

export interface EstadoPagos {
  /** Solo el contrato en ejecucion admite cuentas de cobro (EFDS-1167). */
  admitePagos: boolean;
  motivoNoAdmite: string | null;
  contrato: {
    numero: string;
    objeto: string;
    estado: string;
    valor: number;
    fechaInicio: string | null;
  } | null;
  supervisor: { nombre: string; cargo: string | null; email: string | null } | null;
  puedeRadicar: boolean;
  /**
   * Si quien consulta puede cargar el aval del supervisor (aprobar la 9.4). El
   * supervisor no entra a la aplicación (136): su aval firmado lo carga otro.
   */
  puedeAvalar: boolean;
  /** Si puede registrar el trámite del pago (decidir la 9.4). */
  puedeTramitar: boolean;
  /** Mientras sea falso, los soportes se cargan a mano. */
  integracionClick: boolean;
  pagos: PagoContrato[];
  resumen: {
    cobrado: number;
    tramitado: number;
    saldo: number;
    advertencia: string | null;
  };
}

/** Lo que la pantalla envia al radicar una cuenta. */
export interface DatosPago {
  periodoDesde: string;
  periodoHasta: string;
  valor: number;
}

// -------------------- etapa 10 · informe final de ejecucion (10.1) ---------

/** La fotografia de la ejecucion el dia en que se firmo el informe. */
export interface BalanceEjecucion {
  valorContrato: number;
  /** Lo tramitado, que no siempre es lo cobrado. */
  valorPagado: number;
  saldo: number;
  cuentasTramitadas: number;
  cuentasPendientes: number;
  fechaInicio: string | null;
}

export interface EntregableInforme {
  id: string;
  descripcion: string;
  /** Nula cuando el entregable se pacto y no se cumplio. */
  fechaEntrega: string | null;
  observacion: string | null;
  documento: { nombre: string; url: string } | null;
}

export interface InformeFinalVigente {
  id: string;
  fechaElaboracion: string;
  conclusion: string;
  /** Congelado: no cambia aunque despues entren pagos. */
  balance: BalanceEjecucion;
  elaboradoPor: string | null;
  documento: { nombre: string; url: string } | null;
  entregables: EntregableInforme[];
}

export interface InformeFinalAnulado {
  fechaElaboracion: string;
  balance: BalanceEjecucion;
  anuladoAt: string | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
}

export interface EstadoInformeFinal {
  /** Solo el contrato en ejecucion admite informe final. */
  admiteInforme: boolean;
  motivoNoAdmite: string | null;
  contrato: { numero: string; objeto: string; estado: string; valor: number } | null;
  supervisor: { nombre: string; cargo: string | null; email: string | null } | null;
  /** Si quien consulta puede cargar el informe firmado del supervisor (editar la 10.1, 136). */
  puedeRegistrar: boolean;
  puedeElaborar: boolean;
  /** El balance de hoy, para ver contra que se va a firmar. */
  balanceActual: BalanceEjecucion | null;
  advertencia: string | null;
  informe: InformeFinalVigente | null;
  historial: InformeFinalAnulado[];
}

/** Lo que la pantalla envia al elaborar el informe. */
export interface DatosInformeFinal {
  fechaElaboracion: string;
  conclusion: string;
  firma?: EvidenciaFirmaOtp;
}

/** Lo que la pantalla envia al sumar un entregable. */
export interface DatosEntregable {
  descripcion: string;
  fechaEntrega?: string;
  observacion?: string;
}

// --------------------- etapa 10 · acta de liquidacion (10.2) ---------------

export type TipoLiquidacion = 'BILATERAL' | 'UNILATERAL';

/** En que punto del plazo legal esta el contrato. */
export type MomentoDelPlazo = 'BILATERAL' | 'UNILATERAL' | 'VENCIDO';

export interface VentanaLiquidacion {
  /** La terminacion del contrato: desde ahi corre todo. */
  fechaTerminacion: string;
  bilateralHasta: string;
  unilateralHasta: string;
}

/** La alerta de RF-SIS-03, resuelta en el servidor. */
export interface AlertaPlazo {
  momento: MomentoDelPlazo;
  /** Dias hasta el fin de la ventana en curso. Negativo si vencio. */
  dias: number;
  mensaje: string;
}

export interface BalanceLiquidacion {
  valorContrato: number;
  valorPagado: number;
  /** Positivo: quedo plata sin ejecutar. Negativo: se pago de mas. */
  saldo: number;
  cuentasTramitadas: number;
  cuentasPendientes: number;
}

export interface ActaLiquidacionVigente {
  id: string;
  tipo: TipoLiquidacion;
  fechaActa: string;
  balance: BalanceLiquidacion;
  pazYSalvo: boolean;
  observaciones: string | null;
  fechaTerminacion: string | null;
  bilateralHasta: string | null;
  unilateralHasta: string | null;
  /** Congelado: explica que una liquidacion tardia se aceptara. */
  momentoDelPlazo: MomentoDelPlazo | null;
  liquidadoPor: string | null;
  documento: { nombre: string; url: string } | null;
  pazYSalvoDocumento: { nombre: string; url: string } | null;
}

export interface ActaLiquidacionAnulada {
  tipo: TipoLiquidacion;
  fechaActa: string;
  momentoDelPlazo: MomentoDelPlazo | null;
  anuladoAt: string | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
}

export interface EstadoLiquidacion {
  admiteLiquidacion: boolean;
  motivoNoAdmite: string | null;
  contrato: { numero: string; objeto: string; estado: string; valor: number } | null;
  /** Sin informe final no hay nada que liquidar (10.1). */
  tieneInformeFinal: boolean;
  /** Falso si el flujo dejó la 10.1 opcional: basta el acta de recibo (EFDS-1171). */
  exigeInformeFinal?: boolean;
  ventana: VentanaLiquidacion | null;
  alerta: AlertaPlazo | null;
  puedeLiquidarBilateral: boolean;
  puedeLiquidarUnilateral: boolean;
  /** Desde cuando estara disponible la unilateral, si todavia no lo esta. */
  motivoNoUnilateral: string | null;
  /** Dentro del plazo del acuerdo la unilateral se advierte, no se impide (EFDS-1172). */
  advertenciaUnilateral?: string | null;
  balanceActual: BalanceLiquidacion | null;
  acta: ActaLiquidacionVigente | null;
  historial: ActaLiquidacionAnulada[];
}

/** Lo que la pantalla envia al liquidar. */
export interface DatosLiquidacion {
  tipo: TipoLiquidacion;
  fechaActa: string;
  pazYSalvo?: boolean;
  observaciones?: string;
  firma?: EvidenciaFirmaOtp;
}

// ------------------- etapa 10 · cierre financiero (10.3) -------------------

/** El cuadre del contrato contra su respaldo presupuestal. */
export interface CuadrePresupuestal {
  valorRp: number;
  /** Lo efectivamente tramitado, no lo cobrado. */
  valorPagado: number;
  /** Lo que vuelve al presupuesto. Nunca negativo. */
  valorLiberado: number;
  /** Cuanto se pago por encima del RP, si paso. */
  sobrepago: number;
  advertencia: string | null;
}

export interface CierreFinancieroVigente {
  id: string;
  referenciaPagoFinal: string;
  fechaPagoFinal: string;
  valorRp: number;
  valorPagado: number;
  /** Congelado: lo que se reintegro ese dia. */
  valorLiberado: number;
  observaciones: string | null;
  cerradoPor: string | null;
  soporte: { nombre: string; url: string } | null;
}

export interface CierreFinancieroRevertido {
  referenciaPagoFinal: string;
  fechaPagoFinal: string;
  valorLiberado: number;
  revertidoAt: string | null;
  revertidoPor: string | null;
  motivoReversion: string | null;
}

export interface EstadoCierreFinanciero {
  contrato: { numero: string; objeto: string; estado: string; valor: number } | null;
  /** Sin acta de liquidacion no hay cierre financiero (10.2). */
  tieneLiquidacion: boolean;
  rp: { numero: string | null; valor: number | null; fechaExpedicion: string | null } | null;
  puedeCerrar: boolean;
  /** Cual de las dos cosas falta. */
  motivoNoPuede: string | null;
  cuadre: CuadrePresupuestal | null;
  cierre: CierreFinancieroVigente | null;
  historial: CierreFinancieroRevertido[];
}

/** Lo que la pantalla envia al cerrar. */
export interface DatosCierreFinanciero {
  referenciaPagoFinal: string;
  fechaPagoFinal: string;
  observaciones?: string;
  firma?: EvidenciaFirmaOtp;
}

// ------------------- etapa 10 · publicacion y archivo (10.4) ----------------

/** Donde quedo publicada el acta de liquidacion. */
export type DestinoPublicacionActa = 'SECOP_II' | 'WEB_ESAP';

/** Una publicacion registrada, con su control de plazo. */
export interface PublicacionActaRegistrada {
  id: string;
  destino: DestinoPublicacionActa;
  fechaPublicacion: string;
  fechaLimite: string | null;
  plazoDiasHabiles: number | null;
  secopNumero: string | null;
  secopUrl: string | null;
  publicadoPor: string | null;
  /** Publicar tarde es un hallazgo, no un detalle: el servidor lo dice. */
  aTiempo: boolean | null;
  diasHabilesRestantes: number | null;
  estadoPlazo: string | null;
}

/** Una entrada del indice congelado: lleva el hash, no solo el nombre. */
export interface EntradaIndiceDocumental {
  id: string;
  nombre: string;
  numeral: string | null;
  hashSha256: string;
  createdAt: string;
}

/** Lo que el expediente contenia el dia en que se archivo. */
export interface IndiceDocumental {
  generadoAt: string;
  totalDocumentos: number;
  documentos: EntradaIndiceDocumental[];
}

export interface ExpedienteArchivado {
  id: string;
  numeroExpediente: string;
  estado: 'ABIERTO' | 'ARCHIVADO';
  fechaApertura: string | null;
  archivadoAt: string | null;
  archivadoPor: string | null;
  radicadoActiveDocument: string | null;
  observacionesArchivo: string | null;
  indiceDocumental: IndiceDocumental | null;
  reabiertoAt: string | null;
  reabiertoPor: string | null;
  motivoReapertura: string | null;
}

export interface EstadoArchivoExpediente {
  contrato: { numero: string; objeto: string; estado: string } | null;
  acta: { id: string; tipo: string; fechaActa: string | null } | null;
  plazo: { diasHabiles: number; fundamento: string | null; confirmado: boolean };
  publicaciones: PublicacionActaRegistrada[];
  /** Que destinos faltan, dicho por el servidor. */
  pendientesPublicacion: DestinoPublicacionActa[];
  expediente: ExpedienteArchivado | null;
  puedeArchivar: boolean;
  /** Que falta antes de poder archivar, en el orden en que hay que resolverlo. */
  pendientesArchivo: string[];
}

/** Lo que la pantalla envia al registrar la publicacion. */
export interface DatosPublicacionActa {
  destino: DestinoPublicacionActa;
  fechaPublicacion: string;
  secopNumero?: string;
  secopUrl?: string;
}

/** Lo que la pantalla envia al archivar. */
export interface DatosArchivoExpediente {
  radicadoActiveDocument?: string;
  observaciones?: string;
  firma?: EvidenciaFirmaOtp;
}

// ---------------------- etapa 10 · cierre definitivo -----------------------

/** Un amparo de estabilidad o calidad tal como lo ve el cierre. */
export interface AmparoVerificado {
  tipo: string;
  nombre: string;
  numeroPoliza: string;
  vigenciaHasta: string;
  vencido: boolean;
}

export interface EstadoDeAmparos {
  verificados: AmparoVerificado[];
  /** Los que todavia amparan, que son los que impiden cerrar. */
  pendientes: AmparoVerificado[];
  ultimoVencimiento: string | null;
  puedeCerrar: boolean;
  motivo: string | null;
  /** El contrato no quedo amparado mas alla de la ejecucion. */
  sinAmparos: boolean;
}

export interface CierreDefinitivoVigente {
  id: string;
  fechaCierre: string;
  ultimoVencimiento: string | null;
  amparosVerificados: AmparoVerificado[];
  observaciones: string | null;
  cerradoPor: string | null;
  soporte: { nombre: string; url: string } | null;
}

export interface CierreDefinitivoRevertido {
  fechaCierre: string;
  ultimoVencimiento: string | null;
  revertidoAt: string | null;
  revertidoPor: string | null;
  motivoReversion: string | null;
}

export interface EstadoCierreDefinitivo {
  contrato: { numero: string; objeto: string; estado: string; valor: number } | null;
  tieneLiquidacion: boolean;
  amparos: EstadoDeAmparos | null;
  puedeCerrar: boolean;
  motivoNoPuede: string | null;
  /** Lo que conviene resolver antes, sin impedir el cierre. */
  advertencias: string[];
  cierre: CierreDefinitivoVigente | null;
  historial: CierreDefinitivoRevertido[];
}

/** Lo que la pantalla envia al cerrar definitivamente. */
export interface DatosCierreDefinitivo {
  fechaCierre: string;
  observaciones?: string;
}

// --------- actividades sin historia · registro con soporte (migracion 051) ---

/** Un registro que se anulo, con el motivo que lo explica. */
export interface RegistroActividadAnulado {
  fecha: string;
  nota: string;
  anuladoAt: string | null;
  anuladoPor: string | null;
  motivoAnulacion: string | null;
}

export interface RegistroActividadVigente {
  id: string;
  /** Cuando ocurrio el hecho, no cuando se transcribio. */
  fecha: string;
  nota: string;
  datos: Record<string, any>;
  registradoPor: string | null;
  registradoAt: string;
  soporte: { nombre: string; url: string } | null;
}

export interface EstadoRegistroActividad {
  numeral: string;
  etapa: number;
  exigeSoporte: boolean;
  /**
   * Si la actividad tiene formatos asignados en la biblioteca.
   *
   * Donde los hay, el soporte se carga en el bloque de documentos y no en el
   * formulario: los dos escriben el mismo adjunto, y ofrecer los dos era pedir
   * el documento dos veces.
   */
  tieneFormatos: boolean;
  /** Si la exigencia sale de la matriz o es suposicion del equipo. */
  exigenciaConfirmada: boolean;
  /** Lo que la matriz dice de esta actividad, para mostrarlo en la pantalla. */
  notaFuente: string | null;
  /** Hay modalidades que no adelantan la actividad; la subasta es el caso. */
  aplica: boolean;
  motivoNoAplica: string | null;
  registro: RegistroActividadVigente | null;
  historial: RegistroActividadAnulado[];
  /** Si el área configuró que quien registra deba firmar con el token institucional (EFDS-2070). */
  exigeFirma: boolean;
}

/** Lo que la pantalla envia al dejar constancia. */
export interface DatosRegistroActividad {
  fecha: string;
  nota: string;
  datos?: Record<string, any>;
  firma?: EvidenciaFirmaOtp;
}

/**
 * Comprobante de la firma con el token institucional (EFDS-2070).
 *
 * No es `DatosFirma`: esa es la firma física/de evidencia de la suscripción
 * del contrato (etapa 8), con parte y documento. Esta es la firma electrónica
 * por OTP al correo, que el auth-service verifica bajo la sesión de quien
 * registra la actividad.
 */
export interface EvidenciaFirmaOtp {
  id: string;
  fechaFirma: string;
  metodo: 'OTP_EMAIL';
}

// ------------------ etapa 9 · modificaciones contractuales (9.5) -----------

/** Los siete tipos que lista la matriz, todos con tramite desde EFDS-1178. */
export type TipoModificacion =
  | 'ADICION'
  | 'PRORROGA'
  | 'CESION'
  | 'ACLARATORIO'
  | 'SUSPENSION'
  | 'REANUDACION'
  | 'TERMINACION_ANTICIPADA'
  /** Con descripción libre: por ejemplo, modificar los anexos técnicos (138). */
  | 'OTRO';

export type EstadoModificacion = 'EN_TRAMITE' | 'APROBADA' | 'RECHAZADA' | 'REVOCADA';

/**
 * Por que se termina el contrato antes de tiempo.
 *
 * Las dos que define la fuente: «por mutuo acuerdo o decision unilateral
 * motivada». El incumplimiento no esta aqui: es el proceso sancionatorio.
 */
export type CausalTerminacion = 'MUTUO_ACUERDO' | 'UNILATERAL';

/** El CDP o el RP que respalda una adicion, con su estado del ciclo. */
export interface RespaldoDeAdicion {
  id: string;
  numero: string | null;
  valor: number | null;
  estado: string;
  rubro: string | null;
}

export interface ModificacionRegistrada {
  id: string;
  tipo: TipoModificacion;
  estado: EstadoModificacion;
  numero: string | null;
  fechaSuscripcion: string | null;
  justificacion: string;
  /** Qué se modifica, en el tipo «Otro» (138). */
  descripcion?: string | null;
  /** El objeto sobre el que se tramito, congelado al solicitar (RF-MOD-04). */
  objetoContrato: string | null;
  valorAdicionado: number | null;
  valorContratoAntes: number | null;
  valorContratoDespues: number | null;
  topePorcentaje: number | null;
  solicitadaPor: string | null;
  aprobadaPor: string | null;
  aprobadaAt: string | null;
  revocadaAt: string | null;
  revocadaPor: string | null;
  motivoRevocacion: string | null;
  // Lo propio de cada tipo (EFDS-1177 y EFDS-1178). Viene siempre, nulo donde
  // no aplica: una respuesta con forma distinta por tipo obligaria a la
  // pantalla a adivinar cual lee.
  diasProrroga: number | null;
  plazoDiasAntes: number | null;
  plazoDiasDespues: number | null;
  suspensionDesde: string | null;
  suspensionHasta: string | null;
  reanudaModificacionId: string | null;
  reanudadaEl: string | null;
  terminacionCausal: CausalTerminacion | null;
  terminacionEl: string | null;
  /** El estado al que vuelve el contrato si la terminacion se revoca. */
  estadoContratoAntes: string | null;
  cedenteNombre: string | null;
  cedenteDocumento: string | null;
  cesionarioNombre: string | null;
  cesionarioDocumento: string | null;
  cesionarioTipo: string | null;
  documento: { nombre: string; url: string } | null;
  cdp: RespaldoDeAdicion | null;
  rp: RespaldoDeAdicion | null;
  publicacion: {
    fechaPublicacion: string;
    secopNumero: string | null;
    secopUrl: string | null;
    publicadaPor: string | null;
  } | null;
}

/** Cuanto cabe todavia contra el tope legal. */
export interface MargenDeAdicion {
  valorInicial: number;
  yaAdicionado: number;
  topePorcentaje: number;
  topeValor: number;
  margenDisponible: number;
  cabe: boolean;
  motivo: string | null;
}

/** Que tipo cabe ahora y por que no el resto; lo resuelve el servidor. */
export interface TipoDisponible {
  tipo: TipoModificacion;
  nombre: string;
  puede: boolean;
  motivo: string | null;
}

export interface EstadoModificaciones {
  contrato: {
    numero: string;
    objeto: string;
    estado: string;
    valor: number;
    plazoDias: number | null;
    contratistaNombre: string;
    contratistaDocumento: string;
  } | null;
  tope: { porcentaje: number; fundamento: string | null; confirmado: boolean };
  margen: MargenDeAdicion | null;
  /** El salario mínimo del año, para decir el tope en SMMLV (138). */
  smmlv?: { anio: number; valor: number; confirmado: boolean } | null;
  tipos: TipoDisponible[];
  /** La suspension sin levantar, que es la que la reanudacion nombra. */
  suspension: {
    id: string;
    numero: string | null;
    desde: string | null;
    hastaPrevista: string | null;
  } | null;
  puedeSolicitar: boolean;
  /** Si quien consulta puede aprobar la 9.5; el supervisor solicita pero no decide. */
  puedeAprobar?: boolean;
  motivoNoPuede: string | null;
  modificaciones: ModificacionRegistrada[];
}

/** Lo que la pantalla envia al solicitar una adicion. */
export interface DatosAdicion {
  valorAdicionado: number;
  justificacion: string;
}

/** Lo que la pantalla envia al solicitar una prorroga (EFDS-1177). */
export interface DatosProrroga {
  diasProrroga: number;
  justificacion: string;
}

/** Lo que la pantalla envia al solicitar una cesion (EFDS-1178). */
export interface DatosCesion {
  cesionarioDocumento: string;
  cesionarioNombre: string;
  cesionarioTipo: 'NATURAL' | 'JURIDICA';
  justificacion: string;
}

/** Lo que la pantalla envia al solicitar un aclaratorio (EFDS-1178). */
export interface DatosAclaratorio {
  justificacion: string;
}

/** Lo que la pantalla envia al solicitar otra modificación (138). */
export interface DatosOtraModificacion {
  descripcion: string;
  justificacion: string;
}

/** Lo que la pantalla envia al suspender el contrato (EFDS-1178). */
export interface DatosSuspension {
  suspensionDesde: string;
  /** Se omite si la suspension es indefinida. */
  suspensionHasta?: string;
  justificacion: string;
}

/** Lo que la pantalla envia al reanudar (EFDS-1178). */
export interface DatosReanudacion {
  reanudadaEl: string;
  justificacion: string;
}

/** Lo que la pantalla envia al terminar el contrato anticipadamente (EFDS-1178). */
export interface DatosTerminacion {
  terminacionCausal: CausalTerminacion;
  /** Desde cuando deja de ejecutarse; no es la fecha de la firma. */
  terminacionEl: string;
  justificacion: string;
}

/** Lo que la pantalla envia al aprobar la modificacion. */
export interface DatosAprobacionModificacion {
  numero: string;
  fechaSuscripcion: string;
}

/** Lo que la pantalla envia al expedir el CDP o el RP de la adicion. */
export interface DatosRespaldoAdicion {
  numero: string;
  valor: number;
  fechaExpedicion: string;
  vigenciaFiscal?: number;
}

// ------------------------- presunto incumplimiento (transversal) ----------

/**
 * En qué punto va el caso.
 *
 * `REPORTADO` lo abre el supervisor (EFDS-1180); los otros tres los mueve el
 * trámite sancionatorio del área jurídica (EFDS-1181). `ARCHIVADO` y
 * `DECIDIDO` son dos desenlaces distintos: el expediente tiene que poder
 * distinguir el incumplimiento que se declaró del que se examinó y no
 * prosperó.
 */
export type EstadoCasoIncumplimiento = 'REPORTADO' | 'EN_TRAMITE' | 'DECIDIDO' | 'ARCHIVADO';

/** En qué quedó la audiencia (EFDS-1181). */
export type EstadoAudienciaSancionatoria = 'CITADA' | 'CELEBRADA' | 'SUSPENDIDA' | 'CANCELADA';

/** Los dos actos del trámite: el que lo abre y el que lo decide. */
export type TipoResolucionSancionatoria = 'APERTURA' | 'DECISION';

/** Qué resolvió la decisión (EFDS-1181). */
export type SentidoResolucion = 'DECLARA_INCUMPLIMIENTO' | 'DECLARA_CADUCIDAD' | 'ARCHIVA';

/** Una audiencia del trámite sancionatorio (EFDS-1181). */
export interface AudienciaSancionatoria {
  id: string;
  /** Con hora: a una audiencia se comparece a una hora concreta. */
  citadaPara: string;
  objeto: string | null;
  estado: EstadoAudienciaSancionatoria;
  celebradaEl: string | null;
  resumen: string | null;
  /** Por qué no se celebró, cuando no se celebró. */
  motivo: string | null;
  citadaPor: string | null;
  citacion: { nombre: string; url: string | null } | null;
  acta: { nombre: string; url: string | null } | null;
}

/** Una resolución del trámite sancionatorio (EFDS-1181). */
export interface ResolucionSancionatoria {
  id: string;
  tipo: TipoResolucionSancionatoria;
  numero: string;
  fechaExpedicion: string;
  sentido: SentidoResolucion | null;
  valorSancion: number | null;
  notificadaEl: string | null;
  firmeEl: string | null;
  expedidaPor: string | null;
  revocadaAt: string | null;
  revocadaPor: string | null;
  motivoRevocacion: string | null;
  documento: { nombre: string; url: string | null } | null;
}

/**
 * Lo actuado en el caso y qué se puede hacer con él.
 *
 * Cada poder viene con su motivo: la pantalla dice qué falta y no solo que la
 * acción no está disponible. Los calcula el servidor con las reglas del
 * trámite, para que el panel no ofrezca un botón que el servidor rechaza.
 */
export interface TramiteSancionatorio {
  audiencias: AudienciaSancionatoria[];
  resoluciones: ResolucionSancionatoria[];
  audienciasCelebradas: number;
  /** La citada que espera que se registre qué pasó, si la hay. */
  audienciaPendiente: { id: string; citadaPara: string } | null;

  puedeAbrir: boolean;
  motivoNoAbrir: string | null;
  puedeCitar: boolean;
  motivoNoCitar: string | null;
  /** Declarar el incumplimiento o la caducidad: exige haber oído al contratista. */
  puedeSancionar: boolean;
  motivoNoSancionar: string | null;
  /** Archivar es la única salida que no exige audiencia. */
  puedeArchivar: boolean;
  motivoNoArchivar: string | null;
  /** Por qué el contrato no admite la caducidad hoy, si no la admite. */
  motivoNoCaducar: string | null;
}

/** Un caso de presunto incumplimiento abierto sobre el contrato (EFDS-1180). */
export interface CasoIncumplimiento {
  id: string;
  motivo: string;
  /** La del hecho, no la del reporte. */
  fechaHecho: string;
  estado: EstadoCasoIncumplimiento;
  reportadoPor: string | null;
  createdAt: string;
  /** Opcional: se puede reportar lo observado sin documento a la mano. */
  soporte: { nombre: string; url: string | null } | null;
  /** El trámite del área jurídica sobre este caso (EFDS-1181). */
  tramite: TramiteSancionatorio;
}

export interface EstadoIncumplimiento {
  enEjecucion: boolean;
  puedeReportar: boolean;
  /** Qué falta, dicho por el servidor y no deducido en pantalla. */
  motivoNoPuede: string | null;
  contrato: {
    numero: string;
    estado: string;
  } | null;
  casos: CasoIncumplimiento[];
}

/** Lo que la pantalla envia al reportar. */
export interface DatosIncumplimiento {
  motivo: string;
  fechaHecho: string;
}

/** Lo comun a las dos resoluciones del tramite (EFDS-1181). */
export interface DatosResolucion {
  numero: string;
  fechaExpedicion: string;
}

/** Lo que la pantalla envia al decidir el caso (EFDS-1181). */
export interface DatosDecision extends DatosResolucion {
  sentido: SentidoResolucion;
  /** La multa o la clausula penal, cuando la decision las impone. */
  valorSancion?: number;
}

/** Lo que la pantalla envia al citar a audiencia (EFDS-1181). */
export interface DatosCitacion {
  /** Fecha y hora: es lo unico del modulo que mira adelante. */
  citadaPara: string;
  objeto?: string;
}

/** Lo que la pantalla envia al registrar la audiencia celebrada. */
export interface DatosAudienciaCelebrada {
  celebradaEl: string;
  resumen: string;
}

/** Lo que la pantalla envia al notificar una resolucion (EFDS-1181). */
export interface DatosNotificacion {
  notificadaEl: string;
  /** Se omite mientras la resolucion no este en firme. */
  firmeEl?: string;
}

/** Vencimiento próximo o ya cumplido (EFDS-1185). */
export interface AlertaVencimiento {
  tipo:
    | 'AMPARO'
    | 'CDP'
    | 'REGISTRO_PRESUPUESTAL'
    | 'LIQUIDACION'
    | 'APROBACION_PENDIENTE'
    | 'DEVUELTA_PARA_CORREGIR'
    /** Recibido en la Dirección con un puesto obligatorio vacío: lo que hace, nadie lo hace. */
    | 'SIN_RESPONSABLE'
    /** Una actividad con plazo por vencer o vencido; sus días son hábiles. */
    | 'PLAZO_ACTIVIDAD'
    /** Una sesión del comité (3.7 o 5.6.1) que sigue sin acta (113). */
    | 'ACTA_COMITE_PENDIENTE'
    | 'MEMORANDO_COMITE_PENDIENTE'
    /** Una etapa del cronograma de la 5.2 por vencer o vencida sin cumplirse (135). */
    | 'CRONOGRAMA_ETAPA'
    /** Una actividad del cronograma por vencer o vencida (138). */
    | 'CRONOGRAMA_ACTIVIDAD';
  procesoId: string;
  radicado: string | null;
  contrato: string | null;
  descripcion: string;
  vence: string;
  /** Negativo cuando ya venció. */
  diasRestantes: number;
  estado: 'VENCIDO' | 'POR_VENCER' | 'VIGENTE';
  responsable: string | null;
  responsableEmail: string | null;
}

/**
 * Estadísticas y reportes de gestión (EFDS-1189, numeral 3.1.a).
 *
 * Los cinco estados que informa no son los diez del ciclo del contrato: son el
 * vocabulario con el que la entidad rinde cuentas. Quien pide el reporte
 * pregunta cuántos contratos se suscribieron, no cuántos están perfeccionados
 * y cuántos legalizados.
 */
export type EstadoDeGestion =
  | 'SUSCRITO'
  | 'EJECUCION'
  | 'TERMINADO'
  | 'LIQUIDADO'
  | 'CERRADO';

/** Cuántos y por cuánto. Es la forma de todos los cortes del reporte. */
export interface ConteoValor {
  /** Código con el que se agrupó: el estado, la modalidad o la tipología. */
  clave: string;
  /** Cómo se llama en la pantalla y en el archivo descargable. */
  etiqueta: string;
  cuantos: number;
  valor: number;
}

/** Lo que hay que mirar de un contrato; el informe las cuenta, no avisa. */
export type SituacionContrato =
  | 'POR_VENCER'
  | 'PLAZO_VENCIDO'
  | 'SUSPENDIDO'
  | 'SIN_SUPERVISOR'
  | 'POR_LIQUIDAR'
  | 'LIQUIDACION_VENCIDA';

/** Una fila del listado de contratos del reporte. */
export interface ContratoDelReporte {
  procesoId: string;
  radicado: string;
  numero: string;
  objeto: string;
  contratista: string;
  tipoPersona: string;
  modalidad: string | null;
  tipologia: string | null;
  estado: EstadoDeGestion;
  estadoCiclo: string;
  /** Valor actual, con las adiciones aprobadas. */
  valor: number;
  valorInicial: number;
  pagado: number;
  porcentajePagado: number;
  suscritoEl: string | null;
  inicioEl: string | null;
  plazoDias: number | null;
  finDelPlazo: string | null;
  diasParaVencer: number | null;
  modificaciones: number;
  supervisor: string | null;
  situaciones: SituacionContrato[];
}

/** Cuánto tarda un tramo del ciclo, en días calendario. */
export interface ResumenDias {
  promedio: number | null;
  mediana: number | null;
  muestras: number;
}

export interface FiltrosEstadisticas {
  vigencia: number | null;
  modalidad: string | null;
  tipologia: string | null;
}

export interface EstadisticasGestion {
  /** Momento del corte: un informe sin fecha no se puede citar. */
  generadoEn: string;
  filtros: FiltrosEstadisticas;
  contratos: {
    total: number;
    valorTotal: number;
    valorInicial: number;
    valorPromedio: number;
    porEstado: ConteoValor[];
    porModalidad: ConteoValor[];
    porTipologia: ConteoValor[];
    porTipoPersona: ConteoValor[];
    /** Suscripciones por mes, cronológicas. La clave es `AAAA-MM`. */
    porMes: ConteoValor[];
    contratistasDistintos: number;
    principalesContratistas: ConteoValor[];
  };
  procesos: {
    total: number;
    valorEstimado: number;
    porDesenlace: ConteoValor[];
    porModalidad: ConteoValor[];
    enCursoPorEtapa: ConteoValor[];
  };
  presupuesto: {
    contratado: number;
    pagado: number;
    porPagar: number;
    /** Porcentaje de lo contratado que ya se pagó, con un decimal. */
    porcentajeEjecutado: number;
    /** Cuentas radicadas o avaladas: plata que está por salir. */
    enTramite: number;
    cuentasPorEstado: ConteoValor[];
  };
  modificaciones: {
    total: number;
    contratosModificados: number;
    porTipo: ConteoValor[];
    valorAdicionado: number;
    porcentajeAdicionado: number;
    diasProrrogados: number;
  };
  seguimiento: {
    porSituacion: ConteoValor[];
    /** Solo el número: el detalle del incumplimiento está bajo reserva (EFDS-1182). */
    incumplimientosAbiertos: number;
    contratosConIncumplimiento: number;
    diasDeAnticipacion: number;
  };
  tiempos: {
    radicacionASuscripcion: ResumenDias;
    suscripcionAInicio: ResumenDias;
  };
  contratosDelReporte: ContratoDelReporte[];
  /** Los años en que hay contratos, para que la pantalla ofrezca solo esos. */
  vigenciasDisponibles: number[];
}

/**
 * Expediente completo del proceso para auditoría (EFDS-1186).
 *
 * Del incumplimiento solo llega el conteo: el detalle está bajo reserva legal
 * (EFDS-1182) y se consulta con su propio permiso.
 */
export interface ExpedienteAuditoria {
  proceso: {
    id: string;
    radicado: string;
    objeto: string;
    modalidad: string | null;
    valor_estimado: string | null;
    etapa: number;
    fecha_radicacion: string;
    created_by: string | null;
    created_at: string;
  } | null;
  contrato: {
    numero: string;
    objeto: string;
    estado: string;
    valor: string | null;
    plazo_dias: number | null;
    contratista_nombre: string | null;
    perfeccionado_at: string | null;
    legalizado_at: string | null;
    ejecucion_desde: string | null;
  } | null;
  actividades: {
    numeral: string;
    nombre: string;
    etapa: number;
    estado: string | null;
    enviado_por: string | null;
    updated_at: string | null;
  }[];
  documentos: {
    id: string;
    numeral: string | null;
    tipo: string;
    nombre: string;
    archivo_nombre_original: string | null;
    /** Null en los SNAPSHOT_FORMULARIO: son contenido, no archivo descargable. */
    archivo_url: string | null;
    archivo_mime_type: string | null;
    archivo_tamano: number | string | null;
    /** Permite verificar que el archivado es el mismo que se subió. */
    hash_sha256: string | null;
    subido_por: string | null;
    created_at: string;
  }[];
  supervisiones: {
    nombre: string;
    cargo: string | null;
    estado: string;
    fecha_designacion: string;
    designado_por: string | null;
    relevado_at: string | null;
    motivo_relevo: string | null;
  }[];
  modificaciones: {
    tipo: string;
    estado: string;
    justificacion: string;
    dias_prorroga: number | null;
    fecha_efecto: string;
    plazo_anterior_dias: number | null;
    solicitada_por: string | null;
    resuelta_por: string | null;
    resuelta_at: string | null;
  }[];
  casosIncumplimiento: number;
  /**
   * Cada vuelta que dio la aprobación de cada actividad.
   *
   * La lista de actividades solo dice en qué estado quedó cada una: sin esto,
   * una aprobada a la primera y otra devuelta tres veces se ven idénticas.
   *
   * Opcional a propósito: es un campo nuevo, y un servidor que todavía no se
   * ha reiniciado responde sin él. Marcarlo obligatorio hacía que la pantalla
   * lo diera por seguro y se cayera entera al pedirle el `length`.
   */
  revisiones?: {
    numeral: string;
    decision: 'APROBADO' | 'DEVUELTO';
    observaciones: string | null;
    version_revisada: number;
    revisado_por: string;
    created_at: string;
  }[];
  trazabilidad: {
    accion: string;
    entidad: string;
    usuario_nombre: string | null;
    detalle: Record<string, unknown> | null;
    created_at: string;
  }[];
}

// ------------------------------------- permisos por etapa, punto y acción (083)

/** Lo que se puede hacer en un lugar del proceso. */
export type AccionAlcance = 'ver' | 'editar' | 'aprobar' | 'decidir';

/** Una acción en un lugar: 'TODO', una etapa ('E3'), un punto ('7.2') o un trámite ('INC.1'). */
export interface AlcanceVista {
  accion: AccionAlcance;
  lugar: string;
  /** Si lo decidió una persona o viene de la siembra sin ratificar. */
  confirmado?: boolean;
}

/** Lo que puede hacer quien está mirando la pantalla, y dónde. */
export interface AlcanceMio {
  alcances: AlcanceVista[];
  /** Los permisos que no son de ninguna etapa: configurar, informes, ver todos… */
  transversales: string[];
}

/** Algo que espera la decisión de quien mira: la bandeja «Por revisar». */
export interface ElementoPorRevisar {
  /**
   * Qué se decide. El estudio previo y la modalidad los decide el abogado; la
   * actividad, quien nombra su regla de aprobación; y las pólizas, las
   * modificaciones y las cuentas de cobro se deciden una por una.
   */
  tipo: 'ESTUDIO_PREVIO' | 'ACTIVIDAD' | 'GARANTIA' | 'MODIFICACION' | 'PAGO' | 'REVISION_PAA';
  /** Cuál de ellas, cuando la actividad tiene varias: «Póliza 123 · Seguros X». */
  detalle: string | null;
  /** La revisión del PAA que se abre, cuando el proceso y el numeral no bastan. */
  referencia?: string | null;
  procesoId: string;
  radicado: string | null;
  objeto: string;
  modalidad: string | null;
  numeral: string;
  actividad: string;
  etapa: number;
  version: number | null;
  enviadoPor: string | null;
  desde: string;
  diasEsperando: number;
  /** En qué escalón espera, cuando se aprueba por una cadena (migración 101). */
  escalon?: { orden: number; de: number; nombre: string } | null;
}

/** Una actividad cuyo plazo está por vencer o ya venció; los días son hábiles. */
export interface PlazoDeActividad {
  procesoId: string;
  radicado: string | null;
  numeral: string;
  nombre: string;
  vence: string;
  /** Negativo cuando ya venció. */
  restantes: number;
  estado: 'VENCIDO' | 'POR_VENCER';
}

/** Un rol que puede trabajar, aprobar o decidir en un lugar del módulo. */
export interface ResponsableDeLugar {
  rol: string;
  accion: Exclude<AccionAlcance, 'ver'>;
  lugar: string;
}

/** Un rol en la matriz de permisos por etapa. */
export interface RolConAlcance {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  /** Las acciones cuyo permiso le dio el backoffice de roles. */
  acciones: AccionAlcance[];
  transversales: string[];
  alcances: AlcanceVista[];
  /** Las cuentas activas que tienen el rol hoy. Opcional: un backend viejo no lo manda. */
  personas?: PersonaDelRol[];
}

/** Una cuenta activa con un rol. */
export interface PersonaDelRol {
  id: string;
  nombre: string;
  correo: string | null;
}

// ------------------------------------------ los plazos de las alertas (EFDS-1183)

/** Un plazo de las alertas, con los límites que admite. */
/** Un buzón de la entidad que recibe copia de los correos del módulo (138). */
export interface CorreoInstitucional {
  clave: string;
  correo: string | null;
  descripcion: string;
}

export interface ParametroAlerta {
  clave: string;
  valor: number;
  minimo: number;
  maximo: number;
  descripcion: string;
}

/** Una modalidad con umbral propio para ir al Comité de Contratación (071). */
export interface UmbralComitePorModalidad {
  modalidad: string;
  modalidadNombre: string;
  valor: number;
  unidad: 'SMMLV' | 'PESOS';
  fundamento: string | null;
  confirmado: boolean;
}

/** Lo que Configuración necesita para explicar dónde no rige la cuantía general. */
export interface UmbralesComite {
  smmlv: { anio: number; valor: number; confirmado: boolean } | null;
  umbrales: UmbralComitePorModalidad[];
}

// ---------------------------------------------- avisos a la campana (EFDS-1183)

/** Lo que puede pasar en un proceso y merece un aviso. */
export type EventoAviso =
  | 'HABILITADA'
  | 'VENCE_PLAZO'
  | 'DEVUELTA'
  | 'ENVIADA_A_APROBACION'
  | 'APROBADA'
  | 'RECIBIDO_EN_CONTRATACION'
  | 'PROCESO_RADICADO'
  | 'DOCUMENTO_ADJUNTO'
  | 'REVISION_PAA'
  | 'PROCESO_CANCELADO';

/** El papel que alguien cumple en un proceso concreto. */
export type PapelAviso =
  | 'QUIEN_ENVIO'
  | 'QUIEN_APRUEBA'
  | 'QUIEN_LA_HACE'
  /** Quien ocupa ese puesto del proceso (109). */
  | `PUESTO:${string}`
  | 'DECIDE_REVISION_PAA'
  | 'CONTRATACION'
  | 'RADICADOR'
  | 'BANDEJA_CONTRATACION'
  | 'EQUIPO_FINANCIERO'
  | 'COMITE_EVALUADOR'
  | 'SUPERVISOR'
  | 'REPARTE_PROCESOS'
  | 'DESIGNA_COMITE_Y_SUPERVISOR'
  | 'REASIGNA_SUPERVISION'
  | 'ARCHIVA_EXPEDIENTE';

/** Un aviso de una actividad: cuándo sale, si está encendido y a quién le llega. */
export interface AvisoEvento {
  evento: EventoAviso;
  nombre: string;
  ayuda: string;
  /** Si alguien lo cambió; si no, rige lo sugerido. */
  personalizado: boolean;
  activo: boolean;
  papeles: PapelAviso[];
  roles: { code: string; name: string }[];
  /** Personas nombradas una a una, como en Aprobación. */
  personas: { id: string; nombre: string }[];
  /** Dependencias de la plataforma: el aviso llega a toda su gente. */
  dependencias: { id: string; nombre: string }[];
  /** Texto propio con variables; `null` es el de siempre. */
  titulo: string | null;
  mensaje: string | null;
  /** Cómo sale el de siempre, con datos de ejemplo. */
  textoDeSiempre: { titulo: string; mensaje: string };
  /** Correos de fuera de la plataforma: les llega solo por correo. */
  correosExternos: string[];
  /** Si llega también al correo del contratista del acto de adjudicación. */
  alContratista: boolean;
}

/** Lo que se puede cambiar de un aviso; lo que no se manda se conserva. */
export interface CambiosAviso {
  activo?: boolean;
  roles?: string[];
  personas?: string[];
  dependencias?: string[];
  titulo?: string | null;
  mensaje?: string | null;
  correosExternos?: string[];
  alContratista?: boolean;
}

/** Un aviso que sale siempre y no se configura, con a quién le llega. */
export interface AvisoSiempre {
  evento: EventoAviso;
  nombre: string;
  ayuda: string;
  aQuien: string[];
}

export interface ConfiguracionAvisos {
  papeles: { codigo: PapelAviso; nombre: string }[];
  requiereAprobacion: boolean;
  /** Si los avisos de la actividad llegan también al correo. */
  porCorreo: boolean;
  siempre: AvisoSiempre[];
  /** Lo que se puede escribir entre llaves en el texto de un aviso. */
  variables: { clave: string; descripcion: string }[];
  avisos: AvisoEvento[];
}


// ================================================ Plan Anual de Adquisiciones --
//
// Migración 097: los procesos nacen de una línea del PAA, que se carga en Excel
// por vigencia, se versiona y se compara antes de activarse.

export interface RegionPaa {
  id: string;
  /** En qué Excel vienen sus líneas: el suyo, o el de otro territorio (Chocó → Sede Central). */
  documentoId: string;
  codigo: string;
  nombre: string;
  prefijoLinea: string;
  unidadContratacion: string;
  activa: boolean;
}

export type EstadoVersionPaa = 'INVALIDA' | 'VALIDADA' | 'ACTIVA' | 'REEMPLAZADA' | 'DESCARTADA';

/** Un mensaje de validación que señala dónde está el problema. */
export interface HallazgoPaa {
  fila: number | null;
  columna: string | null;
  valor: string | null;
  mensaje: string;
}

export interface ResumenVersionPaa {
  id: string;
  numero: number;
  estado: EstadoVersionPaa;
  nombreArchivo: string;
  totalLineas: number;
  errores: number;
  advertencias: number;
  cargadaPor: string | null;
  cargadaAt: string;
  activadaPor: string | null;
  activadaAt: string | null;
  descartadaPor: string | null;
  descartadaAt: string | null;
  motivoDescarte: string | null;
  reemplazadaAt: string | null;
}

/** El Excel del PAA que publica un territorio, con las regiones que trae y sus años. */
export interface DocumentoPaa {
  id: string;
  codigo: string;
  nombre: string;
  regiones: RegionPaa[];
  vigencias: VigenciaPaa[];
}

export interface VigenciaPaa {
  id: string;
  documentoId: string;
  anio: number;
  vigente: boolean;
  declaradaVigentePor: string | null;
  declaradaVigenteAt: string | null;
  activa: ResumenVersionPaa | null;
  versiones: ResumenVersionPaa[];
}

export interface ResumenComparacionPaa {
  nuevas: number;
  eliminadas: number;
  modificadas: number;
  sinCambios: number;
  columnasNuevas: number;
  columnasRetiradas: number;
  porRegion: Record<string, { nuevas: number; eliminadas: number; modificadas: number }>;
}

export interface CambioDeLineaPaa {
  campo: string;
  etiqueta: string;
  antes: string | number | null;
  despues: string | number | null;
}

export interface LineaResumidaPaa {
  codigo: string;
  regionId: string;
  objeto: string | null;
}

export interface ComparacionPaa {
  id: string;
  tipo: 'MISMA_VIGENCIA' | 'CAMBIO_VIGENCIA';
  confiable: boolean;
  resumen: ResumenComparacionPaa;
  detalle: {
    nuevas: LineaResumidaPaa[];
    eliminadas: LineaResumidaPaa[];
    modificadas: (LineaResumidaPaa & { cambios: CambioDeLineaPaa[] })[];
    columnasNuevas: string[];
    columnasRetiradas: string[];
    avisos: string[];
  };
  base: { id: string; numero: number; anio: number } | null;
  regiones: { id: string; nombre: string }[];
}

export interface VersionPaa extends Omit<ResumenVersionPaa, 'errores' | 'advertencias'> {
  vigenciaId: string;
  documento: { id: string; nombre: string };
  anio: number;
  vigente: boolean;
  errores: HallazgoPaa[];
  advertencias: HallazgoPaa[];
  porRegion: { id: string; nombre: string; lineas: number }[];
  comparacion: {
    id: string;
    tipo: ComparacionPaa['tipo'];
    confiable: boolean;
    resumen: ResumenComparacionPaa;
    avisos: string[];
    base: { id: string; numero: number; anio: number } | null;
  } | null;
}

/** Un campo que el PAA cambió en el proceso, o que habría cambiado. */
export interface CampoAplicadoPaa {
  campo: string;
  etiqueta: string;
  antes: unknown;
  despues: unknown;
  aplicado: boolean;
  motivo?: string;
}

export type TipoRevisionPaa = 'MODIFICACION' | 'ELIMINACION' | 'CAMBIO_VIGENCIA';
export type DecisionRevisionPaa = 'CONTINUAR' | 'DEVOLVER' | 'MIGRAR' | 'CANCELAR';

export interface ProcesoAfectadoPaa {
  procesoId: string;
  radicado: string;
  objeto: string;
  etapa: number;
  codigo: string;
  tratamiento: 'SIN_CAMBIOS' | 'ACTUALIZADO' | 'MODIFICADA_SIN_EFECTO' | 'ELIMINADA';
  revision: { tipo: TipoRevisionPaa; bloquea: boolean } | null;
  cambios: { linea: CambioDeLineaPaa[]; proceso: CampoAplicadoPaa[] };
  lineaNuevaId: string | null;
}

export interface ResumenAfectadosPaa {
  procesos: number;
  sinCambios: number;
  actualizados: number;
  modificadosSinEfecto: number;
  eliminados: number;
  revisiones: number;
  bloqueados: number;
}

export interface AfectadosPaa {
  version: { id: string; numero: number; estado: EstadoVersionPaa };
  anio: number;
  versionActiva: { id: string; numero: number } | null;
  resumen: ResumenAfectadosPaa;
  procesos: ProcesoAfectadoPaa[];
}

export interface AfectadosPorCambioDeVigencia {
  anio: number;
  version: { id: string; numero: number } | null;
  vigenteActual: { id: string; anio: number } | null;
  procesos: {
    procesoId: string;
    radicado: string;
    objeto: string;
    etapa: number;
    codigo: string | null;
    anio: number | null;
  }[];
}

export interface CampoFormularioPaa {
  clave: string;
  etiquetaFormato: string;
  etiqueta: string;
  /** Si se ve al elegir la línea al crear el proceso. */
  visible: boolean;
  /** Si sale en el bloque «Datos del PAA» de la 3.1. */
  enEstudioPrevio: boolean;
  /** El campo de la 3.1 que ya llena, si llena alguno. */
  yaEnEstudioPrevio: string | null;
  orden: number;
  uso: 'identificador' | 'proceso' | 'informativo';
  siempreVisible: boolean;
  estado: 'normal' | 'nueva' | 'huerfana';
}

/** El bloque «Datos del PAA» de la 3.1: las columnas que la región marcó, con los valores de la versión aplicada. */
export interface DatosDelPaaEnEstudioPrevio {
  tieneOrigen: boolean;
  linea: { codigo: string; region: string; anio: number; version: number } | null;
  campos: { clave: string; etiqueta: string; valor: string | number | null }[];
}

export interface CamposDelFormularioPaa {
  region: RegionPaa;
  vigencia: { id: string; anio: number; vigente: boolean };
  origen: 'guardada' | 'vigencia_anterior' | 'formato';
  campos: CampoFormularioPaa[];
}

/** Una región con el PAA del que saldría el proceso: el vigente de su documento. */
export interface RegionParaCrearPaa extends RegionPaa {
  documento: string | null;
  vigente: { id: string; anio: number; versionId: string; versionNumero: number } | null;
  /** Por qué no se puede crear desde ella, si no tiene PAA vigente. */
  motivo: string | null;
}

export interface OpcionesDeCreacionPaa {
  regiones: RegionParaCrearPaa[];
  /** Si al menos una región tiene PAA vigente. */
  listo: boolean;
  motivo: string | null;
}

export interface LineaEncontradaPaa {
  id: string;
  codigo: string;
  objeto: string | null;
  modalidad: string | null;
  valorTotal: number | null;
  enUso: { procesoId: string; radicado: string } | null;
}

export interface BusquedaLineasPaa {
  vigencia: { id: string; anio: number };
  version: { id: string; numero: number };
  total: number;
  pagina: number;
  porPagina: number;
  lineas: LineaEncontradaPaa[];
}

/** Natural o jurídica: decide entre la Directa de persona natural y la general (lote QA #8). */
export type TipoPersonaDirecta = 'NATURAL' | 'JURIDICA';

export interface DetalleLineaPaa {
  id: string;
  codigo: string;
  region: { id: string; nombre: string };
  vigencia: { id: string; anio: number; vigente: boolean };
  version: { id: string; numero: number; estado: EstadoVersionPaa };
  campos: { clave: string; etiqueta: string; valor: string | number | null }[];
  enUso: { procesoId: string; radicado: string } | null;
  /** La línea es de Contratación Directa: al crear se elige el tipo de persona. */
  directa?: boolean;
  /** El PAA ya dice persona natural: se ofrece marcada. */
  tipoPersonaSugerido?: TipoPersonaDirecta | null;
}

export interface RevisionPaa {
  id: string;
  procesoId: string;
  radicado: string;
  objeto: string;
  etapa: number;
  estadoProceso: EstadoDelProceso;
  region: string | null;
  regionId: string | null;
  codigo: string;
  tipo: TipoRevisionPaa;
  porCambioAnual: boolean;
  versionAnterior: { numero: number; anio: number };
  versionNueva: { numero: number; anio: number };
  cambios: { linea: CambioDeLineaPaa[]; proceso: CampoAplicadoPaa[] };
  motivo: string;
  bloquea: boolean;
  responsable: { id: string | null; nombre: string; usuario: string } | null;
  estado: 'PENDIENTE' | 'RESUELTA';
  decision: DecisionRevisionPaa | null;
  justificacion: string | null;
  decididaPor: string | null;
  decididaAt: string | null;
  createdAt: string;
}

export interface DetalleRevisionPaa extends RevisionPaa {
  decisiones: { decision: DecisionRevisionPaa; disponible: boolean; motivo: string | null }[];
  puedeDecidir: boolean;
}

export interface OrigenPaaDelProceso {
  tieneOrigen: boolean;
  linea: {
    id: string;
    codigo: string;
    fila: number;
    objeto: string | null;
    region: string;
    anio: number;
    vigente: boolean;
    version: { id: string; numero: number; estado: EstadoVersionPaa };
  } | null;
  aplicaciones: {
    id: string;
    tipo: 'CREACION' | 'ACTUALIZACION' | 'MIGRACION';
    campos: CampoAplicadoPaa[];
    aplicadoPor: string | null;
    aplicadoAt: string;
    codigoOrigen: string | null;
    versionOrigen: number | null;
    anioOrigen: number | null;
    codigoDestino: string;
    versionDestino: number;
    anioDestino: number;
  }[];
  revisiones: RevisionPaa[];
  bloqueado: boolean;
}


// ================================================= aprobación por escalones --
//
// Migración 101: una actividad puede aprobarse por una cadena de escalones que
// deciden en orden. Toda devolución regresa a quien la envió y el reenvío abre
// una ronda nueva desde el escalón 1.

export type AccionEscalon = 'APROBAR' | 'DEVOLVER' | 'NEGAR';
export type ReglaDecision = 'UNO' | 'TODOS';
/** Papeles del proceso en un escalón. El abogado ya no es un papel: es un puesto (109). */
export type PapelEscalon = 'CONTRATACION' | 'SUPERVISOR';
export type EstadoEscalon = 'BLOQUEADO' | 'PENDIENTE' | 'APROBADO' | 'DEVUELTO' | 'NEGADO' | 'ANULADO';

/** Un escalón tal como se configura en la plantilla. */
export interface EscalonConfigurado {
  nombre: string;
  roles: string[];
  /** Ids de persona del directorio. */
  personas: string[];
  papeles: PapelEscalon[];
  /** Puestos del proceso (109): lo decide quien ocupe alguno. */
  puestos?: string[];
  reglaDecision: ReglaDecision;
  acciones: AccionEscalon[];
  /** Qué puede corregir mientras revisa (149). Sin dato: nada. */
  edicion?: EdicionEscalon;
  /** Si puede devolver a quien envió (149). Sin dato: sí. */
  devuelveAlArea?: boolean;
  /** A qué escalones anteriores puede devolver, por orden (149). */
  devuelveAEscalones?: number[];
}

/**
 * Qué corrige un escalón mientras revisa (149). Los datos son los campos del
 * formulario, que hoy solo tiene el estudio previo.
 */
export type EdicionEscalon = 'NO' | 'DOCUMENTOS' | 'DOCUMENTOS_Y_DATOS';

/** Tras corregir lo devuelto dentro de la cadena (149). */
export type AlCorregir = 'DIRECTO' | 'EN_ORDEN';

/** Un cambio anotado en una corrección hecha en la revisión (149). */
export interface CambioDeCorreccion {
  accion: 'CARGAR' | 'ANULAR' | 'RETIRAR' | 'REEMPLAZAR' | 'DATOS' | 'NO_APLICA' | 'QUITAR_NO_APLICA';
  documento?: string | null;
  archivo?: string | null;
  at: string;
}

/** Una corrección hecha por un escalón mientras revisaba (149). */
export interface CorreccionDeLaRonda {
  id: string;
  escalon: number;
  escalonNombre: string;
  nota: string;
  abiertaPor: string | null;
  fecha: string;
  cambios: CambioDeCorreccion[];
  cerrada: boolean;
}

/** Una plantilla de cadena, como la lista Configuración. */
export interface CadenaDeAprobacion {
  id: string;
  nombre: string;
  descripcion: string | null;
  permiteMismoAprobador: boolean;
  /** Tras corregir lo devuelto dentro de la cadena (149). */
  alCorregir?: AlCorregir;
  escalones: (EscalonConfigurado & {
    nombresRoles: string[];
    nombresPersonas: string[];
    nombresPapeles: string[];
    nombresPuestos?: string[];
  })[];
  /** Las actividades que la exigen hoy. */
  usadaEn: { numeral: string; nombre: string }[];
  /** Los trámites que la usan (157): la revisión o el visto bueno de modificaciones o liquidación. */
  usadaEnTramites?: { tramite: string; nombre: string }[];
  /** Escalones que nombran roles que ya no existen o están inactivos. */
  problemas?: string[];
  updatedAt: string;
  updatedBy: string | null;
}

/** Un escalón dentro de la ronda de una actividad. */
export interface EscalonDeRonda {
  orden: number;
  nombre: string;
  estado: EstadoEscalon;
  reglaDecision: ReglaDecision;
  acciones: AccionEscalon[];
  /** Nombres legibles: roles, personas y papeles del proceso. */
  responsables: string[];
  activadoAt: string | null;
  resueltoAt: string | null;
  /** Qué corrige mientras revisa (149). */
  edicion?: EdicionEscalon;
  /** Cuántas veces le ha tocado en la ronda: más de una si se lo devolvieron (149). */
  vuelta?: number;
  decisiones: {
    decision: 'APROBADO' | 'DEVUELTO' | 'NEGADO';
    revisadoPor: string;
    fecha: string;
    /** A qué escalón se devolvió dentro de la cadena (149); null: a quien envió. */
    devueltoA?: number | null;
    /** Si sigue valiendo, o una devolución interna la dejó atrás (149). */
    vigente?: boolean;
  }[];
}

/** La ronda en curso de una actividad, o la última si ya se cerró. */
export interface RondaDeAprobacion {
  id: string;
  ronda: number;
  nombre: string | null;
  estado: 'EN_CURSO' | 'APROBADA' | 'DEVUELTA' | 'NEGADA' | 'RETIRADA' | 'CANCELADA';
  escalonActual: number | null;
  iniciadaPor: string | null;
  iniciadaAt: string;
  cerradaAt: string | null;
  /** Lo que quien mira puede hacer ahora, ya resuelto en el servidor. */
  acciones: AccionEscalon[];
  /** Por qué no puede aprobar, cuando es responsable pero algo se lo impide. */
  motivo: string | null;
  escalones: EscalonDeRonda[];
  alCorregir?: AlCorregir;
  /** A dónde puede devolver quien mira (149); `escalon: null` es quien envió. */
  destinos?: { escalon: number | null; nombre: string }[];
  /**
   * Quién decide si el escalón que espera aprueba (149): tras una devolución
   * interna es quien la devolvió, no el siguiente por número. Null: aprobar
   * ahí es la aprobación definitiva.
   */
  siguiente?: { orden: number; nombre: string } | null;
  /** Qué puede corregir quien mira mientras revisa (149). */
  corregir?: { documentos: boolean; datos: boolean };
  /** La corrección que quien mira tiene abierta, si la tiene (149). */
  correccionAbierta?: { id: string; nota: string; cambios: CambioDeCorreccion[] } | null;
  /** Si al escalón que espera se la devolvió otro de la cadena (149). */
  devueltaPor?: { escalon: number; revisadoPor: string; observaciones: string | null; fecha: string } | null;
  correcciones?: CorreccionDeLaRonda[];
}

/**
 * Un puesto del proceso (109): un lugar que ocupa una persona en cada proceso
 * —Abogado, Segundo abogado, Jefe—. Lo crea la Dirección en Configuración y se
 * ocupa en la 3.3.
 */
export interface Puesto {
  id: string;
  nombre: string;
  descripcion: string | null;
  obligatorio: boolean;
  orden: number;
  activo: boolean;
  /** Lo que hace o aprueba, de la configuración de cada actividad. */
  usos: UsoDePuesto[];
  /** El rol que suele ocuparlo (143). De referencia: no filtra candidatos. */
  rolId?: string | null;
  rol?: { id: string; nombre: string } | null;
  /** Lo que le falta a ese rol para hacer lo que el puesto hace. */
  permisosDelRol?: PermisosDelRolDelPuesto | null;
  /** Se ocupa en los procesos, en la 3.3 (157). */
  enProcesos?: boolean;
  /** Se ocupa en los trámites de modificación, liquidación y cierre (157). */
  enTramites?: boolean;
}

/** Lo que el rol de un puesto no tiene de lo que el puesto pide (143). */
export interface PermisosDelRolDelPuesto {
  /** Permisos por etapa que se completan desde el puesto. */
  faltan: { accion: Exclude<AccionAlcance, 'ver'>; numeral: string; nombreActividad: string }[];
  /** Acciones sin el permiso general de la plataforma: eso se da en la administración de roles. */
  sinPermisoGeneral: Exclude<AccionAlcance, 'ver'>[];
}

/** Lo que hizo «Completar permisos». */
export interface PermisosCompletados {
  rol: string | null;
  agregados: string[];
  pendientes: string[];
}

export interface UsoDePuesto {
  numeral: string;
  nombreActividad: string;
  modalidad?: string | null;
  como: 'HACE' | 'APRUEBA';
  accion?: Exclude<AccionAlcance, 'ver'>;
}

/** Un puesto en un proceso, con quién lo ocupa. */
export interface PuestoEnProceso {
  id: string;
  nombre: string;
  descripcion: string | null;
  obligatorio: boolean;
  usos: UsoDePuesto[];
  ocupante: {
    usuarioId: string;
    usuarioNombre: string;
    nombre: string;
    asignadoAt: string;
    asignadoPor: string | null;
    esMio: boolean;
  } | null;
  /** Lo que le impide actuar a quien lo ocupa: perdió un permiso. */
  problema: string | null;
}

export interface PuestosDelProceso {
  puedeAsignar: boolean;
  puestos: PuestoEnProceso[];
  historial: {
    puesto: string;
    nombre: string;
    asignadoAt: string;
    relevadoAt: string | null;
    relevadoPor: string | null;
    motivoRelevo: string | null;
  }[];
}

/** Una cuenta que puede ocupar un puesto. */
export interface CandidatoAPuesto {
  usuarioId: string;
  usuarioNombre: string;
  personaId: string | null;
  nombre: string;
  email: string | null;
  /** Cuántos procesos en curso lleva ya en ese puesto. */
  procesosEnElPuesto: number;
}

/** Quién hace una actividad, en Configuración (109, 111). */
export interface LaHaceConfig {
  tipo: 'PERMISO' | 'PUESTO' | 'PERSONAS';
  puesto: { id: string; nombre: string; activo: boolean } | null;
  personas: { id: string; nombre: string }[];
  /** Qué versión del flujo se está mostrando: el borrador si lo hay. */
  editando?: 'BORRADOR' | 'ACTIVA';
  /** En una modalidad, si lo hereda de la general. */
  heredada?: boolean;
}

// ------------------------------------------ versiones del flujo (111) ------

/** Una versión del flujo: quién hace y quién aprueba cada actividad. */
export interface VersionFlujo {
  id: string;
  numero: number;
  estado: 'BORRADOR' | 'ACTIVA' | 'RETIRADA';
  nota: string | null;
  creadaPor: string | null;
  createdAt: string;
  activadaPor: string | null;
  activadaAt: string | null;
  procesosEnCurso: number;
}

/** Algo que corregir antes de activar el flujo. */
export interface ProblemaFlujo {
  numeral: string;
  nombre: string;
  etapa: number;
  modalidad: string | null;
  parte: 'HACE' | 'APRUEBA' | 'SECUENCIA';
  gravedad: 'ERROR' | 'AVISO';
  mensaje: string;
  /** Las modalidades donde pasa, cuando se validan todas. */
  modalidades?: string[];
}

/** Cómo se asigna quien hace la actividad. */
export type ModoAsignacion = 'ROL' | 'PERSONA' | 'AL_EJECUTAR';

/** Una actividad en el diagrama del flujo. */
export interface NodoFlujo {
  numeral: string;
  nombre: string;
  etapa: number;
  /** Si la modalidad la hace; si no, se la salta. */
  aplica: boolean;
  /** Si se hace en la plataforma; si no, pasa fuera y el flujo la salta. */
  enLaPlataforma: boolean;
  /** Si en ella se asigna gente al proceso, qué se asigna. */
  asigna: string | null;
  /** De cuáles depende (125); null es la anterior. */
  dependeDe: string[] | null;
  /** Si quedarse sin terminar no detiene a las siguientes (125). */
  noBloquea?: boolean;
  /** Si la secuencia es propia de la modalidad. */
  secuenciaPropia?: boolean;
  hace: { modo: ModoAsignacion; accion: string; propia: boolean; quien: string | null };
  aprueba: {
    tipo: 'NINGUNA' | 'CADENA' | 'ESCALON';
    propia: boolean;
    cadena: string | null;
    escalones: { nombre: string; quienes: { tipo: 'PUESTO' | 'ROL' | 'PERSONA' | 'PAPEL'; nombre: string }[] }[];
  };
  estado: 'OK' | 'ERROR' | 'AVISO';
  problemas: { parte: 'HACE' | 'APRUEBA' | 'SECUENCIA'; gravedad: 'ERROR' | 'AVISO'; mensaje: string }[];
}

/** Lo que rige en una actividad de la versión que se edita (111, 125). */
export interface AsignacionFlujo {
  secuencia: SecuenciaDelPaso;
  propiaDeLaModalidad: { laHace: boolean; aprobacion: boolean; secuencia: boolean };
  general: { secuencia: SecuenciaDelPaso };
  editando: 'BORRADOR' | 'ACTIVA';
}

export interface DiagramaFlujo {
  version: { id: string; numero: number; estado: 'BORRADOR' | 'ACTIVA' | 'RETIRADA' };
  modalidad: string | null;
  modalidades: { codigo: string; nombre: string }[];
  etapas: { etapa: number; actividades: NodoFlujo[] }[];
  problemas: ProblemaFlujo[];
}

/** Con qué versión del flujo corre un proceso. */
export interface FlujoDelProceso {
  version: number | null;
  activa: number | null;
  desactualizado: boolean;
  puedeActualizar: boolean;
}

/** Lo que dejó activar una versión del flujo: los procesos vivos pasan a ella. */
export interface ResultadoActivacionFlujo {
  activada: true;
  version: number;
  procesosActualizados: number;
}

/** Lo que dejó cambiar si una actividad aplica a una modalidad. */
export interface CambioDeAplicabilidad {
  numeral: string;
  modalidad: string;
  aplica: boolean;
  motivo?: string | null;
  procesos: {
    /** Procesos vivos de la modalidad cuyo riel cambió. */
    actualizados: number;
    /** Radicados que ya iban más adelante: la actividad no se les reabre. */
    yaLaPasaron: string[];
  };
}

/** Lo que la configuración deja sin salida. */
export interface ProblemaDePuestos {
  puestoId: string | null;
  numeral: string | null;
  mensaje: string;
}

// ------------------------------------------ módulo de Modificaciones (150) --

export type EfectoModificacion =
  | 'ADICION'
  | 'PRORROGA'
  | 'CESION'
  | 'ACLARATORIO'
  | 'SUSPENSION'
  | 'REANUDACION'
  | 'TERMINACION_ANTICIPADA'
  | 'OTRO';

/** Un tipo del catálogo de Configuración › Tipos de modificación. */
export interface TipoModificacionConfigurable {
  codigo: string;
  nombre: string;
  descripcion: string | null;
  efecto: EfectoModificacion;
  /** No se combina con otros cambios en la misma modificación. */
  vaSola: boolean;
  activo: boolean;
  orden: number;
  confirmado: boolean;
}

export interface GuardarTipoModificacion {
  codigo: string;
  nombre: string;
  descripcion?: string;
  efecto: EfectoModificacion;
  vaSola?: boolean;
  activo?: boolean;
}

export type FaseCadenaModificacion = 'REVISION' | 'VISTO_BUENO';
export type AccionModificacion = 'APROBAR' | 'DEVOLVER' | 'NEGAR';

// --------------------- cadenas en los trámites de modificación y liquidación (157) --

/** Una decisión de un escalón dentro de una ronda de un trámite. */
export interface DecisionEnTramite {
  decision: 'APROBADO' | 'DEVUELTO' | 'NEGADO';
  vuelta: number;
  por: string;
  at: string;
  devueltoA?: number | null;
  observaciones?: string | null;
}

/** Un escalón de una ronda de un trámite: la copia de la plantilla más lo que pasó. */
export interface EscalonEnRondaTramite {
  orden: number;
  nombre: string;
  roles: string[];
  puestos: string[];
  acciones: AccionModificacion[];
  edicion?: 'NO' | 'DOCUMENTOS' | 'DOCUMENTOS_Y_DATOS';
  devuelveAlArea?: boolean;
  devuelveAEscalones?: number[];
  estado: 'BLOQUEADO' | 'PENDIENTE' | 'APROBADO' | 'DEVUELTO' | 'NEGADO' | 'ANULADO';
  vuelta?: number;
  decisiones?: DecisionEnTramite[];
}

export interface RondaDeTramite {
  id: string;
  fase: 'REVISION' | 'VISTO_BUENO';
  ronda: number;
  estado: string;
  escalonActual: number | null;
  cadenaNombre?: string | null;
  escalones: EscalonEnRondaTramite[];
  iniciadaAt: string;
  cerradaAt: string | null;
}

/** Quién ocupa un puesto en el trámite. */
export interface PuestoOcupado {
  puestoId: string;
  puesto: string;
  usuarioId: string;
  nombre: string;
}

/** Lo que pide la asignación: los puestos del trámite y quiénes pueden ocuparlos. */
export interface ParaAsignarTramite {
  elaboraId: string;
  puestos: { id: string; nombre: string }[];
  /** `carga`: cuántos puestos ocupa en trámites en curso (BUG-017). */
  candidatos: { id: string; nombre: string; carga?: number }[];
}

/** Quién ocupa hoy un puesto en el proceso del que sale el trámite (MEJ-019). */
export interface PuestoDelProceso {
  puestoId: string;
  puesto: string;
  usuarioId: string;
  nombre: string;
}

/** Cambiar a quien ocupa un puesto del trámite (BUG-017). */
export interface ReasignacionDePuesto {
  puestoId: string;
  usuarioId: string;
  motivo: string;
}

/** Lo que el escalón que espera puede hacer, además de sus acciones. */
export interface AccionesDeCadena {
  devuelveAlQueEnvio?: boolean;
  devuelveAEscalones?: { orden: number; nombre: string }[];
  corregirEnRevision?: boolean;
}

export type TramiteConCadenas = 'MOD' | 'LIQ' | 'CIE';

/** Un escalón de una plantilla, en palabras, para ver el recorrido de un trámite. */
export interface EscalonDePlantilla {
  nombre: string;
  /** Quién lo decide: puestos, roles o personas, por nombre. */
  quien: string[];
  /** Los puestos que nombra, por nombre. */
  puestos: string[];
  todos: boolean;
  acciones: AccionModificacion[];
  devuelveAlQueEnvio: boolean;
  devuelveAEscalones: number[];
  corrige: boolean;
}

/** Configuración › Trámites. */
export interface ConfiguracionDeTramites {
  tramites: {
    tramite: TramiteConCadenas;
    nombre: string;
    conCadenas: boolean;
    cadenaRevision: { id: string; nombre: string; activa: boolean } | null;
    cadenaVistoBueno: { id: string; nombre: string; activa: boolean } | null;
    puestoElabora: { id: string; nombre: string } | null;
    puestosQuePide: { id: string; nombre: string }[];
    confirmado: boolean;
    problemas: string[];
    updatedBy: string | null;
    updatedAt: string | null;
  }[];
  plantillas: { id: string; nombre: string; escalones: EscalonDePlantilla[]; problemasPorTramite: Record<string, string[]> }[];
  puestos: { id: string; nombre: string }[];
}

export interface RequisitoModificacion {
  id: string;
  nombre: string;
  descripcion: string | null;
  obligatorio: boolean;
  plantillaCodigo: string | null;
  tiposModificacion: string[];
  contratoPasado?: AlcanceContratoPasado;
}

// ------------------------------------------------ contratos pasados (156) --

/** A qué contratos se pide un documento de la 9.5 o la 10.2. */
export type AlcanceContratoPasado = 'AMBOS' | 'PLATAFORMA' | 'PASADO';

export type TipoCampoContratoPasado = 'TEXTO' | 'PARRAFO' | 'NUMERO' | 'MONEDA' | 'FECHA' | 'ENLACE';

/** Un dato que se pide de un contrato anterior a la plataforma. */
export interface CampoContratoPasado {
  codigo: string;
  etiqueta: string;
  ayuda: string | null;
  tipo: TipoCampoContratoPasado;
  obligatorio: boolean;
}

/** Tal como se administra en Configuración › Contratos pasados. */
export interface CampoContratoPasadoConfig extends CampoContratoPasado {
  enModificacion: boolean;
  enLiquidacion: boolean;
  activo: boolean;
  orden: number;
  confirmado: boolean;
}

/** Un contrato de la plataforma buscado por número para liquidarlo o cerrarlo desde la bandeja. */
export type ContratoBuscadoLiquidacion =
  | { encontrado: false; numero: string }
  | {
      encontrado: true;
      numero: string;
      contrato: {
        id: string;
        numero: string;
        objeto: string;
        estado: string;
        valor: number;
        contratistaNombre: string;
        procesoId: string;
        radicadoProceso: string | null;
      };
    };

export interface ParaRadicarLiquidacionPasado {
  clase: ClaseTramiteLiquidacion;
  campos: CampoContratoPasado[];
  requisitos: RequisitoTramiteLiquidacion[];
}

export interface ParaRadicarModificacion {
  /** Lo que se pide de un contrato pasado (156). */
  campos: CampoContratoPasado[];
  tipos: Pick<TipoModificacionConfigurable, 'codigo' | 'nombre' | 'descripcion' | 'efecto' | 'vaSola'>[];
  requisitos: RequisitoModificacion[];
}

/** Un contrato de la plataforma que admite modificaciones, para elegirlo en la lista. */
export interface ContratoModificable {
  id: string;
  numero: string;
  objeto: string;
  estado: string;
  valor: number;
  contratistaNombre: string;
  contratistaDocumento: string;
  radicadoProceso: string | null;
}

export type ContratoBuscado =
  | { encontrado: false; numero: string }
  | {
      encontrado: true;
      numero: string;
      contrato: {
        id: string;
        numero: string;
        objeto: string;
        estado: string;
        valor: number;
        plazoDias: number | null;
        contratistaNombre: string;
        contratistaDocumento: string;
        procesoId: string;
        radicadoProceso: string | null;
        suspendido: boolean;
      };
      tipos: { codigo: string; puede: boolean; motivo: string | null }[];
    };

export type EstadoTramiteModificacion =
  | 'RADICADA'
  | 'RECIBIDA'
  | 'NO_VALIDA'
  | 'EN_REVISION'
  | 'DEVUELTA'
  | 'MINUTA'
  | 'EN_VISTO_BUENO'
  | 'EN_FIRMA'
  | 'PERFECCIONADA'
  | 'PUBLICADA'
  | 'DESISTIDA'
  | 'NEGADA';

export interface TramiteModificacionResumen {
  id: string;
  radicado: string;
  contratoNumero: string;
  vinculada: boolean;
  procesoId: string | null;
  tipos: { codigo: string; nombre: string }[];
  estado: EstadoTramiteModificacion;
  estadoNombre: string;
  abogadoNombre: string | null;
  revisorNombre: string | null;
  numeroModificacion: string | null;
  fechaSuscripcion: string | null;
  fechaPublicacion: string | null;
  secopNumero: string | null;
  secopUrl: string | null;
  notaRecibido: string | null;
  recibidaPor?: string | null;
  recibidaAt?: string | null;
  motivoCierre: string | null;
  radicadaPor: string | null;
  radicadaAt: string;
  updatedAt: string;
  meToca?: boolean;
}

export interface DocumentoTramiteModificacion {
  id: string;
  clase: 'REQUISITO' | 'MINUTA' | 'MINUTA_FIRMADA' | 'EVIDENCIA_SECOP' | 'OTRO' | 'SOPORTE';
  /** Solo en un adicional (OTRO): si quien mira lo puede retirar, porque lo cargó (MEJ-006). */
  retirable?: boolean;
  requisitoId: string | null;
  nombre: string;
  archivoUrl: string;
  archivoNombreOriginal: string | null;
  mimeType?: string | null;
  version: number;
  vigente: boolean;
  subidoPor: string | null;
  createdAt: string;
}


export interface CambioDeTramite {
  id: string;
  tipoCodigo: string | null;
  tipoNombre: string;
  efecto: EfectoModificacion;
  estado: string;
  valorAdicionado: number | null;
  cdp: { numero: string | null; valor: number | null; estado: string } | null;
  diasProrroga: number | null;
  cesionarioNombre: string | null;
  cesionarioDocumento: string | null;
  suspensionDesde: string | null;
  suspensionHasta: string | null;
  reanudadaEl: string | null;
  terminacionCausal: string | null;
  terminacionEl: string | null;
  descripcion: string | null;
  valorAntes: number | null;
  valorDespues: number | null;
  plazoAntes: number | null;
  plazoDespues: number | null;
}

export interface TramiteModificacionDetalle extends TramiteModificacionResumen {
  justificacion: string;
  datosContrato: Record<string, string | number | undefined>;
  /** Etiquetas de los datos de un contrato pasado. */
  camposContrato?: { codigo: string; etiqueta: string; tipo: TipoCampoContratoPasado }[];
  contrato: {
    id: string;
    numero: string;
    objeto: string;
    estado: string;
    valor: number;
    plazoDias: number | null;
    contratistaNombre: string;
    procesoId: string;
  } | null;
  cambios: CambioDeTramite[];
  requisitos: (Omit<RequisitoModificacion, 'tiposModificacion'> & { documento: DocumentoTramiteModificacion | null })[];
  documentos: DocumentoTramiteModificacion[];
  puestos?: PuestoOcupado[];
  /** Quién ocupa cada puesto en el proceso original: el aviso de MEJ-019. */
  puestosDelProceso?: PuestoDelProceso[];
  rondas: RondaDeTramite[];
  eventos: { id: string; accion: string; observaciones: string | null; detalle: Record<string, unknown>; por: string | null; at: string }[];
  acciones: AccionesDeCadena & {
    recibir: boolean;
    /** Rechazar la de un contrato pasado: proceso no válido (156). */
    rechazar?: boolean;
    asignar: boolean;
    /** Cambiar a quien ocupa un puesto, con el trámite asignado y en curso (BUG-017). */
    reasignar?: boolean;
    decidir: AccionModificacion[];
    escalonPendiente: { nombre: string; fase: FaseCadenaModificacion } | null;
    corregirDocumentos: boolean;
    reenviar: boolean;
    enviarMinuta: boolean;
    perfeccionar: boolean;
    pideRp: boolean;
    publicar: boolean;
    desistir: boolean;
    /** Adjuntar documentos adicionales: quien participa, con el trámite en curso (MEJ-006). */
    adjuntar?: boolean;
  };
}

/** Un cambio tal como se radica. */
export interface CambioARadicar {
  tipo: string;
  valorAdicionado?: number;
  cdp?: { numero: string; valor: number; fechaExpedicion: string; rubro: string };
  diasProrroga?: number;
  cesionario?: { documento: string; nombre: string; tipo: 'NATURAL' | 'JURIDICA' };
  suspensionDesde?: string;
  suspensionHasta?: string;
  reanudadaEl?: string;
  terminacionCausal?: 'MUTUO_ACUERDO' | 'UNILATERAL';
  terminacionEl?: string;
  descripcion?: string;
}

export interface RadicarModificacion {
  contratoNumero: string;
  contratoId?: string;
  cambios: CambioARadicar[];
  justificacion: string;
  /** Contrato anterior a la plataforma (156). */
  contratoPasado?: boolean;
  datosContrato?: Record<string, string | number>;
  /** Qué son los documentos adicionales (BUG-018): su nombre en el trámite. */
  descripcionAdicionales?: string;
}

// ------------------------------------- trámite de liquidación y cierre (151) --

export type ClaseTramiteLiquidacion = 'LIQUIDACION' | 'CIERRE';

export type EstadoTramiteLiquidacion =
  | 'RADICADA'
  | 'RECIBIDA'
  | 'NO_VALIDA'
  | 'EN_REVISION'
  | 'DEVUELTA'
  | 'ACTA'
  | 'EN_VISTO_BUENO'
  | 'EN_FIRMA'
  | 'PERFECCIONADA'
  | 'PUBLICADA'
  | 'CERRADA'
  | 'DESISTIDA';

/** Un proceso en la etapa 9 que todavía no radicó su liquidación o cierre. */
export interface ProcesoPorLiquidar {
  procesoId: string;
  radicadoProceso: string | null;
  objeto: string | null;
  contratoNumero: string | null;
  contratistaNombre: string | null;
  clase: 'LIQUIDACION' | 'CIERRE';
  claseNombre: string;
  /** Sin nada pendiente: se puede radicar ya. */
  listo: boolean;
  faltan: string[];
}

export interface TramiteLiquidacionResumen {
  id: string;
  radicado: string;
  clase: ClaseTramiteLiquidacion;
  claseNombre: string;
  /** null en un contrato pasado (156). */
  procesoId: string | null;
  contratoId: string | null;
  contratoPasado?: boolean;
  notaRecibido?: string | null;
  recibidaPor?: string | null;
  recibidaAt?: string | null;
  estado: EstadoTramiteLiquidacion;
  estadoNombre: string;
  abogadoNombre: string | null;
  liderNombre: string | null;
  fechaPublicacion: string | null;
  secopNumero: string | null;
  secopUrl: string | null;
  motivoCierre: string | null;
  radicadaPor: string | null;
  radicadaAt: string;
  updatedAt: string;
  /** Solo en la bandeja. */
  radicadoProceso?: string | null;
  contratoNumero?: string | null;
  contratistaNombre?: string | null;
  meToca?: boolean;
}

export interface DocumentoTramiteLiquidacion {
  id: string;
  clase: 'REQUISITO' | 'ACTA' | 'ACTA_FIRMADA' | 'PAZ_Y_SALVO' | 'EVIDENCIA_SECOP' | 'SOPORTE';
  requisitoId: string | null;
  nombre: string;
  archivoUrl: string;
  archivoNombreOriginal: string | null;
  mimeType?: string | null;
  version: number;
  vigente: boolean;
  subidoPor: string | null;
  createdAt: string;
}

export interface RequisitoTramiteLiquidacion {
  id: string;
  nombre: string;
  descripcion: string | null;
  obligatorio: boolean;
  plantillaCodigo: string | null;
  documento?: DocumentoTramiteLiquidacion | null;
}

/** Desde la 157 los escalones de la liquidación son los de cualquier trámite. */
export type EscalonLiquidacionEnRonda = EscalonEnRondaTramite;

export interface TramiteLiquidacionDetalle extends TramiteLiquidacionResumen {
  observaciones: string | null;
  tipoActa: 'BILATERAL' | 'UNILATERAL' | null;
  fechaActa: string | null;
  datosContrato?: Record<string, string | number | undefined>;
  camposContrato?: { codigo: string; etiqueta: string; tipo: TipoCampoContratoPasado }[];
  proceso: { id: string; radicado: string; objeto: string } | null;
  contrato: {
    id: string;
    numero: string;
    objeto: string;
    estado: string;
    valor: number;
    contratistaNombre: string;
  } | null;
  requisitos: RequisitoTramiteLiquidacion[];
  documentos: DocumentoTramiteLiquidacion[];
  puestos?: PuestoOcupado[];
  /** Quién ocupa cada puesto en el proceso original: el aviso de MEJ-019. */
  puestosDelProceso?: PuestoDelProceso[];
  rondas: RondaDeTramite[];
  eventos: { id: string; accion: string; observaciones: string | null; detalle: Record<string, unknown>; por: string | null; at: string }[];
  acciones: AccionesDeCadena & {
    /** Solo en un contrato pasado (156). */
    recibir?: boolean;
    rechazar?: boolean;
    asignar: boolean;
    /** Cambiar a quien ocupa un puesto, con el trámite asignado y en curso (BUG-017). */
    reasignar?: boolean;
    devolverAlArea: boolean;
    decidir: AccionModificacion[];
    escalonPendiente: { nombre: string; fase: 'REVISION' | 'VISTO_BUENO' } | null;
    corregirDocumentos: boolean;
    reenviar: boolean;
    enviarActa: boolean;
    perfeccionar: boolean;
    publicar: boolean;
    cerrarEnSecop: boolean;
    desistir: boolean;
    /** Adjuntar documentos adicionales (BUG-018): quien participa, con el trámite en curso. */
    adjuntar?: boolean;
  };
}

/** Lo que el proceso sabe del trámite: qué clase le toca, si se puede radicar y el vivo. */
export interface SituacionTramiteLiquidacion {
  clase: ClaseTramiteLiquidacion | null;
  claseNombre: string | null;
  puedeRadicar: boolean;
  motivoNoPuede: string | null;
  faltan: string[];
  requisitos: RequisitoTramiteLiquidacion[];
  /** La etapa 10 se abre al radicar (151). */
  etapa10Abierta: boolean;
  tramite: TramiteLiquidacionDetalle | null;
  anteriores: TramiteLiquidacionResumen[];
}

export interface EvidenciaSecop {
  fecha: string;
  secopNumero?: string;
  secopUrl?: string;
  observaciones?: string;
}

/** Una actividad que se puede reabrir, o cuya reapertura se puede deshacer (153). */
export interface ActividadReabrible {
  numeral: string;
  nombre: string;
  etapa: number;
  estado: string;
  reapertura: { motivo: string; por: string; porId: string | null; at: string } | null;
  /** Lo que reabrirla arrastra además de devolverla (la 6.1 reabre la recepción). */
  aviso?: string | null;
}
