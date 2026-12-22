import { IsString, IsNotEmpty, IsOptional, IsNumber, IsUUID, MinLength, MaxLength, IsIn, ArrayMinSize, ValidateNested, IsBoolean, IsEmail, Matches } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class CreateMantenimientoDto {
  @ApiPropertyOptional({ example: 'id-sede-uuid', description: 'Sede a la que pertenece la solicitud (Nivel Central Bogotá)' })
  @IsString()
  @IsOptional()
  @IsUUID()
  idSede?: string;

  @ApiPropertyOptional({ example: 1, description: 'ID de la Dirección Territorial (academic_work_plan.direccion_territorial)' })
  @IsOptional()
  idDireccionTerritorial?: number;

  @ApiPropertyOptional({ example: 12, description: 'ID del CETAP municipal (academic_work_plan.cetap)' })
  @IsOptional()
  idCetap?: number;

  @ApiPropertyOptional({ example: 'Salón 2do piso al lado de coordinación', description: 'Texto libre de ubicación cuando el CETAP no tiene inventario detallado (Fallback)' })
  @IsString()
  @IsOptional()
  ubicacionAdicionalTexto?: string;

  @ApiPropertyOptional({ example: 'id-espacio-uuid', description: 'Espacio fisico asociado (catálogo de espacios)' })
  @IsString()
  @IsOptional()
  @IsUUID()
  idEspacio?: string;

  @ApiProperty({ example: 'Dirección Académica', description: 'Nombre del area solicitante' })
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(150)
  nombreAreaSolicitante: string;

  @ApiPropertyOptional({ example: 'uuid-area', description: 'Identificador opcional de la dependencia en auth.dependencias' })
  @IsString()
  @IsOptional()
  @IsUUID()
  idAreaSolicitante?: string;

  @ApiProperty({ example: '2', description: 'Piso o nivel de la ubicación' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  piso: string;

  @ApiProperty({ example: 'Aula 204 u Oficina 301', description: 'Salon, oficina o ubicación específica' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  salon: string;

  @ApiPropertyOptional({ example: 'Frente al ascensor, edificio principal', description: 'Detalle adicional de ubicación' })
  @IsString()
  @IsOptional()
  ubicacionDetalle?: string;

  @ApiProperty({ example: 'CORRECTIVO', description: 'Tipo de mantenimiento (hasta EFDS-1732 se usa este campo)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  tipoMantenimiento: string;

  @ApiPropertyOptional({
    example: '2026-11-28',
    description: 'RF-INF-011 (EFDS-2436): Fecha programada para mantenimiento preventivo. Obligatoria cuando tipoMantenimiento es PREVENTIVO (máximo 15 días calendario hacia el futuro).',
  })
  @IsOptional()
  @IsString()
  fechaProgramada?: string;

  @ApiProperty({
    example: 'FISICA',
    description: 'Clasificación OBLIGATORIA EFDS-1731. FISICA = UMI (plomería, cerrajería). TECNOLOGICA = TI (HDMI, cómputo, impresora).',
  })
  @IsString()
  @IsNotEmpty()
  @IsIn(['FISICA', 'TECNOLOGICA'])
  tipoAtencion: 'FISICA' | 'TECNOLOGICA';

  @ApiProperty({ example: 'Falla en el sistema de aire acondicionado del Aula 204', description: 'Descripción de la solicitud' })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  descripcion: string;

  @ApiPropertyOptional({ example: 'http://storage/evidencia1.jpg', description: 'Evidencia inicial opcional (URL externa legacy)' })
  @IsString()
  @IsOptional()
  evidenciaInicialUrl?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['<uuid-evidencia1>', '<uuid-evidencia2>'],
    description: 'IDs de evidencias subidas previamente por el endpoint /mantenimiento/evidencias/upload y pendientes de ligar a la solicitud',
  })
  @IsOptional()
  @IsString({ each: true })
  @IsUUID(undefined, { each: true })
  uploadedEvidenciaIds?: string[];

  @ApiPropertyOptional({ example: 47, description: 'EFDS-1732 FASE 2 (opcional entrega 1): Identificador FK del catalogo_item (CATEGORIA_SERVICIO). Valores oficiales 47..54 (CS_001..CS_008). Obligatorio en v2 cuando se alinee la linea base 745 casos.' })
  @IsNumber()
  @IsOptional()
  idCategoria?: number;

  @ApiPropertyOptional({ example: 83, description: 'Subcategoria (opcional): idCatalogo catalogo_item con metadata.parentCodigo = CATEGORIA_PRINCIPAL.codigo del campo idCategoria. Agrega detalle sin alterar las 8 categorias oficiales.' })
  @IsNumber()
  @IsOptional()
  idSubcategoria?: number;

  @ApiPropertyOptional({ example: 'MEDIA', description: 'Prioridad: BAJA, MEDIA, ALTA, URGENTE' })
  @IsString()
  @IsOptional()
  prioridad?: string;

  @ApiPropertyOptional({ example: false, description: 'RF-INF-014: Indica si la solicitud se cataloga como emergencia crítica con riesgo estructural o humano' })
  @IsBoolean()
  @IsOptional()
  esEmergenciaCritica?: boolean;

  // ===== EFDS-1735..1739 Fase 3: Bien Asignado a Funcionario =====
  @ApiPropertyOptional({ example: false, description: 'Indica si el mantenimiento afecta un bien asignado a un funcionario específico.' })
  @IsOptional()
  esBienAsignadoFuncionario?: boolean;

  @ApiPropertyOptional({ example: 'Dr. Roberto Gómez', description: 'Nombre del funcionario al que está asignado el bien.' })
  @IsOptional()
  @IsString()
  nombreFuncionarioBienAsignado?: string;

  @ApiPropertyOptional({ example: 'ESAP-INV-2024-8891', description: 'Placa o serial de inventario del bien.' })
  @IsOptional()
  @IsString()
  placaInventarioBien?: string;

  @ApiPropertyOptional({ example: 'https://storage/soporte-autorizacion.pdf', description: 'URL del soporte o autorización del funcionario.' })
  @IsOptional()
  @IsString()
  soporteBienAsignadoUrl?: string;
}

export class CreateMantenimientoPublicoDto extends CreateMantenimientoDto {
  @ApiProperty({
    example: 'Juan Carlos Pérez Gómez',
    description: 'Nombre completo del solicitante institucional que radica sin inicio de sesión.',
  })
  @IsString()
  @IsNotEmpty({ message: 'El nombre completo del solicitante es obligatorio.' })
  @MinLength(5, { message: 'El nombre completo debe tener mínimo 5 caracteres.' })
  @MaxLength(150, { message: 'El nombre completo no puede superar 150 caracteres.' })
  solicitanteNombre: string;

  @ApiProperty({
    example: 'juan.perez@esap.edu.co',
    description: 'Correo institucional ESAP (@esap.edu.co) del solicitante.',
  })
  @IsString()
  @IsNotEmpty({ message: 'El correo institucional es obligatorio.' })
  @IsEmail({}, { message: 'Ingrese un correo electrónico válido.' })
  @MaxLength(150, { message: 'El correo institucional no puede superar 150 caracteres.' })
  @Matches(/^[a-zA-Z0-9._%+-]+@esap\.edu\.co$/i, {
    message: 'Debe ingresar un correo institucional ESAP válido (@esap.edu.co).',
  })
  solicitanteEmail: string;

  @ApiPropertyOptional({
    example: '',
    description: 'Campo trampa anti-bot (honeypot). Debe llegar vacío.',
  })
  @IsOptional()
  @IsString()
  website?: string;
}

export class RemitirATIDto {
  @ApiProperty({
    example: 'Equipo de cómputo: usuario se equivocó de clasificación física, pertenece a TI.',
    description: 'Motivo OBLIGATORIO de la remisión (min 10 caracteres). Queda en la trazabilidad para Gestión de Calidad.',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(500)
  motivo: string;

  @ApiPropertyOptional({
    example: 'INC-2026-01425',
    description: 'Consecutivo del ticket TI recibido por correo (opcional: se puede llenar después manualmente).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  consecutivoCruzadoTi?: string;

  @ApiPropertyOptional({
    example: 'EMAIL_SIN_INTEGRAR',
    description: 'Canal usado para enviar la solicitud a TI. Futuro: GRAPH_TI / MESA_SERVICIOS / WEBHOOK',
  })
  @IsOptional()
  @IsIn(['EMAIL_SIN_INTEGRAR', 'MANUAL'])
  canalRemision?: string;
}

export class UpdateMantenimientoEstadoDto {
  @ApiProperty({ example: 'EN_ANALISIS', description: 'Nuevo estado de la solicitud' })
  @IsString()
  @IsNotEmpty()
  estado: string;

  // ==========================================================================
  // EFDS-174X - OPCION A. Columna legacy temporal.
  // PREFERIR idTecnicoAsignado (UUID auth.user.id_user) por encima del string.
  // Si envian ambos, se guarda idTecnicoAsignado y este display se sobreescribe
  // con el JOIN nombre de persona del usuario.
  // ==========================================================================
  @ApiPropertyOptional({ example: 'Ing. Carlos Pérez', deprecated: true, description: 'Deprecated: usar idTecnicoAsignado UUID. Se conserva temporal para transicion FE MFE.' })
  @IsString()
  @IsOptional()
  responsableAsignado?: string;

  @ApiPropertyOptional({
    example: 'a1b2c3d4-1234-5678-9abc-def012345678',
    description:
      'FK logica a auth.user.id_user del técnico asignado para ejecutar la solicitud. Source of Truth = roles P3/P4 en auth-service. Reemplaza responsableAsignado (deprecated).',
  })
  @IsUUID('4')
  @IsOptional()
  idTecnicoAsignado?: string;

  @ApiPropertyOptional({ example: 'Se completó el cambio de gas y filtro' })
  @IsString()
  @IsOptional()
  observaciones?: string;

  @ApiPropertyOptional({ example: '2026-09-18' })
  @IsString()
  @IsOptional()
  fechaEjecucion?: string;
}

// ---------------------------------------------------------------------------
// EFDS-1735 RF-INF-006: Valoración en campo y registro de insumos
// ---------------------------------------------------------------------------

export class IniciarValoracionDto {
  // ==========================================================================
  // EFDS-174X - Legacy temporal. Preferir idTecnicoForzado UUID.
  // Si envian ambos se prioriza idTecnicoForzado y tecnicoCodigoForzado se
  // ignora o se deriva display desde JOIN persona.
  // ==========================================================================
  @ApiPropertyOptional({
    deprecated: true,
    description:
      'Deprecated: usar idTecnicoForzado UUID. Código TEC-xxx solo mantenido por compatibilidad transitoria mientras FE migra combo selector.',
  })
  @IsString()
  @IsOptional()
  tecnicoCodigoForzado?: string;

  @ApiPropertyOptional({
    example: 'a1b2c3d4-1234-5678-9abc-def012345678',
    description:
      'Opcional: si Encargado UMI inicia la valoración en nombre de un técnico, enviar id_user auth. Si no envía, usa el responsable asignado actual.',
  })
  @IsUUID('4')
  @IsOptional()
  idTecnicoForzado?: string;
}

export class ValoracionInsumoDto {
  @ApiPropertyOptional({ example: 'MAT-PLM-0042', description: 'Código opcional del catálogo maestro (si existe).' })
  @IsString()
  @IsOptional()
  codigoInsumo?: string;

  @ApiProperty({ example: 'Tubería PVC 4" (pulgada)', description: 'Nombre material o repuesto (min 2 chars).' })
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  nombre: string;

  @ApiProperty({ example: 4.0, description: 'Cantidad (mayor que 0).' })
  @IsNumber()
  @IsNotEmpty()
  cantidad: number;

  @ApiProperty({
    example: 'm',
    description: 'Unidad de medida: un (unidad), m (metro), m2, kg, L (litro), cj (caja), paq (paquete), rol, glb, otro.',
  })
  @IsString()
  @IsIn(['un', 'm', 'm2', 'kg', 'L', 'cj', 'paq', 'rol', 'glb', 'otro'])
  unidadMedida: 'un' | 'm' | 'm2' | 'kg' | 'L' | 'cj' | 'paq' | 'rol' | 'glb' | 'otro';

  @ApiProperty({ example: 32000, description: 'Costo unitario en COP (mayor o igual a 0).' })
  @IsNumber()
  @IsOptional()
  costoUnitarioCop?: number;

  @ApiProperty({
    example: 'DISPONIBLE_EN_BODEGA',
    description:
      'DISPONIBLE_EN_BODEGA = pasa a EN_PROGRESO. NO_DISPONIBLE_A_SOLICITAR = pasa a EN_ESPERA_DE_INSUMOS y extiende SLA.',
  })
  @IsString()
  @IsIn(['DISPONIBLE_EN_BODEGA', 'NO_DISPONIBLE_A_SOLICITAR'])
  disponibilidad: 'DISPONIBLE_EN_BODEGA' | 'NO_DISPONIBLE_A_SOLICITAR';

  @ApiPropertyOptional({
    example: 5,
    description:
      'OBLIGATORIO si disponibilidad = NO_DISPONIBLE_A_SOLICITAR. Días hábiles/calendario estimados para llegar el material. Extiende SLA automáticamente.',
  })
  @IsNumber()
  @IsOptional()
  tiempoAdquisicionDias?: number;
}

export class GuardarValoracionCompletaDto {
  @ApiProperty({
    example:
      'Se inspeccionó tubería lavamanos Aula 204. Fuga en codo de 1/2 pulgada por corrosión interna. Se requiere cambio completo de codo, teflón y silicona selladora.',
    description: 'Diagnóstico técnico luego de la visita de inspección (min 10 chars).',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  diagnostico: string;

  @ApiProperty({
    example:
      'Cambio de codo PVC 1/2" en lavamanos Aula 204. Prueba de hermeticidad. Limpieza del área.',
    description: 'Trabajos concretos a realizar identificados en la visita (min 10 chars).',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  alcanceIdentificado: string;

  @ApiProperty({ example: 2.5, description: 'Tiempo estimado de ejecución en horas (>= 0.25 h).' })
  @IsNumber()
  tiempoEstimadoHoras: number;

  @ApiProperty({
    example: 'BAJO',
    description: 'Riesgo detectado para la operación. CS_002/CS_008 pueden llegar a ALTO.',
  })
  @IsString()
  @IsIn(['BAJO', 'MEDIO', 'ALTO'])
  nivelRiesgo: 'BAJO' | 'MEDIO' | 'ALTO';

  @ApiPropertyOptional({
    example: false,
    description: 'Obligatorio si categoría = CS_002 Eléctricas. Si la ejecución necesita apagado de breaker.',
  })
  @IsOptional()
  requiereApagadoElectrico?: boolean | null;

  @ApiPropertyOptional({
    example:
      'No hay disponibilidad para el codo PVC 1/2 pulgada en bodega general; se solicita compra por oficina de compras.',
    description: 'Notas adicionales técnicas opcionales.',
  })
  @IsString()
  @IsOptional()
  observaciones?: string;

  @ApiPropertyOptional({
    type: [Object],
    example: [
      {
        nombreOriginal: 'IMG_20260921_094410.jpg',
        urlPresigned: 'https://minio....',
        tamanoBytes: 1425000,
      },
    ],
    description:
      'Arreglo de evidencias de la visita (0 a 5 archivos). Se sube primero por /evidencias/upload y luego se ligan aquí.',
  })
  @IsOptional()
  evidencias?: Array<Record<string, any>>;

  @ApiProperty({
    type: [ValoracionInsumoDto],
    description:
      'Listado de materiales y repuestos necesarios. Puede ser vacío (si la labor no requiere insumos, sólo mano de obra).',
  })
  @ValidateNested({ each: true })
  @Type(() => ValoracionInsumoDto)
  insumos: ValoracionInsumoDto[];

  @ApiPropertyOptional({
    example: false,
    description:
      'EFDS-2354: Indica si el técnico identificó que la atención depende de contratación externa o compras.',
  })
  @IsBoolean()
  @IsOptional()
  requiereContratacion?: boolean;

  @ApiPropertyOptional({
    example: false,
    description:
      'EFDS-1735: Indica si la solicitud debe cerrarse directamente por no disponibilidad de insumos sin alternativa viable de compra oportuna.',
  })
  @IsBoolean()
  @IsOptional()
  cerrarPorFaltaInsumos?: boolean;

  @ApiPropertyOptional({
    example: 'No se dispone de insumos en bodega ni viabilidad presupuestal para compra oportuna este año fiscal.',
    description: 'EFDS-1735: Justificación del cierre por falta de materiales.',
  })
  @IsString()
  @IsOptional()
  motivoCierreFaltaInsumos?: string;
}

export class ConfirmarRecepcionInsumosDto {
  @ApiPropertyOptional({
    example:
      'Recepción de materiales: 1 codo PVC 1/2", rollo teflón 12 m, silicona selladora neutra 280ml. Entregado proveedor Ferretería La 38.',
    description: 'Observaciones opcionales de recepción por parte del Encargado UMI.',
  })
  @IsString()
  @IsOptional()
  observaciones?: string;
}

export class NotaRecepcionInsumosTecnicoDto {
  @ApiProperty({
    enum: ['COMPLETA', 'PARCIAL', 'OBSERVADA'],
    example: 'COMPLETA',
    description: 'Resultado de la verificación de entrega de insumos por el técnico.',
  })
  @IsString()
  @IsNotEmpty()
  @IsIn(['COMPLETA', 'PARCIAL', 'OBSERVADA'])
  resultado: 'COMPLETA' | 'PARCIAL' | 'OBSERVADA';

  @ApiPropertyOptional({
    example: 'Se reciben 3 tubos de 4 solicitados. Se inicia instalación con lo disponible.',
    description: 'Observaciones técnicas del estado de los insumos entregados.',
  })
  @IsString()
  @IsOptional()
  observaciones?: string;
}

// ============================================================================
// EFDS-174X - OPCION A. Nuevos DTOs técnicos desde auth roles P3/P4.
// Reemplazan la entidad CatalogoItem TECNICO_MANTENIMIENTO que se eliminó en
// la migración 025. Source of Truth = auth.user + auth.personas + user_roles.
// ============================================================================

export class TecnicoUmiFromAuthDto {
  @ApiProperty({ example: 'a1b2c3d4-1234-5678-9abc-def012345678', description: 'PK auth.user.id_user (UUID v4). Usar como idTecnicoAsignado en mantenimiento.' })
  idUser: string;

  @ApiProperty({ example: 'd2e4f6a8-0000-0000-0000-000000000001', description: 'PK auth.personas.id_person = persona_id oficial.' })
  idPerson: string;

  @ApiProperty({ example: 'Daniel Porky Apellido' })
  nombreDisplay: string;

  @ApiProperty({ example: 'daniel.porky@esap.edu.co', description: 'IGUAL a user.username. Para contacto directo.' })
  email: string;

  @ApiPropertyOptional({ example: '+57 300 123 4567' })
  telefono?: string;

  @ApiProperty({ enum: ['P3', 'P4'], description: 'P3 = TECNICO_ELECTRICO_ESPECIALIZADO (solo categorias electricas CS_002). P4 = TECNICO_UMI_MULTIPROPOSITO (resto categorías CS_001,CS_003..). Hard constraint project_memory.' })
  roleCod: 'P3' | 'P4';

  @ApiProperty({ example: true, description: 'Estado auth.user.is_active. Si false, NO aparece en combos para asignación nueva.' })
  isActive: boolean;

  @ApiPropertyOptional({ example: 'SECCIONAL_CALI_03' })
  codigoSeccional?: string;

  @ApiPropertyOptional({ example: 'SEDE_CENTRAL' })
  codigoSede?: string;

  @ApiProperty({ example: 2, description: 'Conteo carga vigente: mantenimientos WHERE id_tecnico_asignado = idUser y estado IN (RECIBIDA, ASIGNADA, EN_PROGRESO, EN_ANALISIS).' })
  cargaVigente: number;

  @ApiProperty({ example: true, description: 'Flag operativo para licencia / vacaciones temporal (sin tocar auth.user.is_active). Si false, tecnico NO entra en motor sugerencia ni combos asignacion. Default true.' })
  isDisponibleAsignacion: boolean;
}

export class AsignarTecnicoPayload {
  @ApiPropertyOptional({
    example: 'a1b2c3d4-1234-5678-9abc-def012345678',
    description: 'UUID del técnico asignado (auth.user). Opcional si modalidadEjecutorTerritorial es PROVEEDOR_LOCAL_CONTRATADO.',
  })
  @IsOptional()
  @IsUUID('4')
  idTecnicoAsignado?: string;

  @ApiPropertyOptional({ example: 'Ing. Porky', deprecated: true, description: 'Deprecated: display legacy se calcula desde JOIN persona. Ignorado si envian idTecnicoAsignado valido.' })
  @IsOptional()
  responsableAsignadoDisplay?: string;

  @ApiPropertyOptional({ example: 'Asignacion manual P2 analista' })
  @IsOptional()
  observacionesAsignacion?: string;

  @ApiPropertyOptional({ enum: ['MENOR', 'MAYOR'], example: 'MENOR', description: 'Clasificación del mantenimiento: MENOR (directo UMI) o MAYOR (escalamiento coordinación).' })
  @IsOptional()
  @IsIn(['MENOR', 'MAYOR'])
  clasificacionMantenimiento?: 'MENOR' | 'MAYOR';

  @ApiPropertyOptional({ example: false, description: 'Indica si requiere proceso de contratación o compras centralizadas.' })
  @IsOptional()
  requiereContratacion?: boolean;

  @ApiPropertyOptional({
    enum: ['CUADRILLA_CENTRAL_COMISION', 'PROVEEDOR_LOCAL_CONTRATADO', 'PERSONAL_PLANTA_TERRITORIAL'],
    example: 'CUADRILLA_CENTRAL_COMISION',
    description: 'Modalidad de ejecución para solicitudes en Direcciones Territoriales / CETAP (RF-INF-013).',
  })
  @IsOptional()
  @IsIn(['CUADRILLA_CENTRAL_COMISION', 'PROVEEDOR_LOCAL_CONTRATADO', 'PERSONAL_PLANTA_TERRITORIAL'])
  modalidadEjecutorTerritorial?: 'CUADRILLA_CENTRAL_COMISION' | 'PROVEEDOR_LOCAL_CONTRATADO' | 'PERSONAL_PLANTA_TERRITORIAL';

  @ApiPropertyOptional({ example: 'Servicios Integrales de Urabá S.A.S.', description: 'Razón social del contratista local' })
  @IsOptional()
  @IsString()
  proveedorLocalNombre?: string;

  @ApiPropertyOptional({ example: '901.234.567-8', description: 'NIT del proveedor o contratista local' })
  @IsOptional()
  @IsString()
  proveedorLocalNit?: string;

  @ApiPropertyOptional({ example: 'OC-2026-0891 / Contrato DT-ANT-042', description: 'Número de contrato u orden de compra local' })
  @IsOptional()
  @IsString()
  ordenCompraContratoLocal?: string;

  @ApiPropertyOptional({ example: '2026-11-28', description: 'RF-INF-011: Fecha programada de ejecución (máximo 15 días a futuro)' })
  @IsOptional()
  @IsString()
  fechaProgramada?: string;
}

export class RegistrarVoBoCierreDtDto {
  @ApiPropertyOptional({ example: true, description: 'VoBo de cierre técnico aprobado (true) u observado (false) por la Dirección Territorial.' })
  @IsOptional()
  @IsBoolean()
  aprobado?: boolean;

  @ApiPropertyOptional({ example: true, description: 'VoBo de cierre técnico aprobado (true) u observado (false) (alias).' })
  @IsOptional()
  @IsBoolean()
  voboCierreDtAprobado?: boolean;

  @ApiPropertyOptional({ example: 'Trabajos ejecutados y recibidos a satisfacción en sede CETAP.', description: 'Observaciones del VoBo de cierre territorial.' })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiPropertyOptional({ example: 'Trabajos ejecutados y recibidos a satisfacción en sede CETAP.', description: 'Observaciones del VoBo de cierre territorial (alias).' })
  @IsOptional()
  @IsString()
  voboCierreDtObservaciones?: string;
}

export class RegistrarRevisionVoBoDto {
  @ApiPropertyOptional({ example: 'FAVORABLE', enum: ['FAVORABLE', 'CON_OBSERVACIONES'], description: 'Concepto técnico de la revisión previa.' })
  @IsString()
  concepto: 'FAVORABLE' | 'CON_OBSERVACIONES';

  @ApiPropertyOptional({ example: 'Se verificó el dimensionamiento de insumos y actividades según inspección en campo.', description: 'Observaciones del concepto técnico de revisión.' })
  @IsString()
  observaciones: string;
}

export class RegistrarVoBoDto {
  @ApiPropertyOptional({ example: true, description: 'Visto Bueno aprobado (true) u observado (false).' })
  @IsOptional()
  @IsBoolean()
  aprobado?: boolean;

  @ApiPropertyOptional({ example: true, description: 'Alias para compatibilidad frontend (true/false).' })
  @IsOptional()
  @IsBoolean()
  voboAprobado?: boolean;

  @ApiPropertyOptional({ example: 'Diagnóstico y alcance técnico revisados y aprobados según estándar UMI.', description: 'Observaciones de la revisión del visto bueno.' })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiPropertyOptional({ example: 'Diagnóstico y alcance técnico revisados.', description: 'Alias para observaciones.' })
  @IsOptional()
  @IsString()
  voboObservaciones?: string;

  @ApiPropertyOptional({ example: 'Aval_Contratacion_MNT_2026_0049.pdf', description: 'Nombre original del PDF o soporte documental adjunto al VoBo (opcional).' })
  @IsOptional()
  @IsString()
  anexoNombre?: string;

  @ApiPropertyOptional({ example: '/uploads/mantenimiento/aval.pdf', description: 'URL de descarga del soporte documental adjunto al VoBo (opcional).' })
  @IsOptional()
  @IsString()
  anexoUrl?: string;
}

export class VincularTramiteContractualDto {
  @ApiPropertyOptional({ example: 'ESAP-SAMC-014-2026', description: 'Número o identificador del proceso o trámite contractual.' })
  @IsOptional()
  @IsString()
  procesoContractual?: string;

  @ApiPropertyOptional({ example: '2026-ER-009845', description: 'Radicado Orfeo de remisión o documento oficial.' })
  @IsOptional()
  @IsString()
  radicadoOrfeo?: string;

  @ApiPropertyOptional({ example: 45000000, description: 'Presupuesto o costo estimado en COP.' })
  @IsOptional()
  @IsNumber()
  presupuestoEstimadoCop?: number;

  @ApiPropertyOptional({ example: 'Estudios previos y diagnóstico avalados por Coordinación GIM.', description: 'Observaciones o notas de la gestión contractual.' })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @ApiPropertyOptional({ example: 'anexo_contrato.pdf', description: 'Nombre del anexo o soporte documental.' })
  @IsOptional()
  @IsString()
  anexoNombre?: string;

  @ApiPropertyOptional({ example: 'https://...', description: 'URL del anexo o soporte documental.' })
  @IsOptional()
  @IsString()
  anexoUrl?: string;
}


export class MarcarRequiereContratacionDto {
  @ApiProperty({ example: 'Se requiere contratación externa para arreglo de tuberías de alta presión.', description: 'Justificación técnica del requerimiento de contratación o compra (mínimo 5 caracteres).' })
  @IsNotEmpty({ message: 'El motivo o justificación técnica es obligatorio.' })
  @IsString()
  motivo: string;

  @ApiPropertyOptional({ example: 'Tubería PVC presión 2 pulgadas, codos y pegamento.', description: 'Insumos o servicios requeridos.' })
  @IsOptional()
  @IsString()
  insumosRequeridos?: string;
}

export class ConfirmarEmergenciaDto {
  @ApiPropertyOptional({
    example: 'Se activó cuadrilla inmediata de mitigación y se aisló el área.',
    description: 'Notas u observaciones del acuse de recibo de la emergencia por parte del Coordinador GIM.',
  })
  @IsOptional()
  @IsString()
  notas?: string;
}
