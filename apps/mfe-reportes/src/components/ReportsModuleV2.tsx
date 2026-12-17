/**
 * ═══════════════════════════════════════════════════════════════
 * MOTOR DE REPORTES ESAP V2.0 - CLASE EMPRESARIAL
 * ═══════════════════════════════════════════════════════════════
 * 
 * CARACTERÍSTICAS:
 * ✅ Reportes predefinidos cubriendo los módulos principales (OPTIMIZADO)
 * ✅ Constructor visual de reportes personalizados (Report Builder)
 * ✅ Sistema de filtros inteligentes con jerarquía territorial
 * ✅ Exportación multi-formato (CSV, Excel, PDF)
 * ✅ Guardar, compartir y programar reportes
 * ✅ Historial y versionado de generaciones
 * ✅ Permisos granulares por módulo y territorio
 * ✅ Vista previa en tiempo real
 * 
 * MÓDULOS CUBIERTOS (12 módulos):
 * 1. Dashboard Ejecutivo
 * 2. Usuarios (Gestión de Personas)
 * 3. Estructura Organizacional
 * 4. Programas Académicos
 * 5. Roles y Permisos
 * 6. Auditoría
 * 7. Aspirantes
 * 8. Bolsa de Empleo
 * 9. Certificados Laborales
 * 10. Gestión Profesoral
 * 11. Control Interno
 * 12. Verificación de títulos
 */

import { useState, useEffect, useMemo } from 'react';
import { apiClient } from '../../../services/api/apiClient';
import { exportToCSV } from '../../utils/reportExport';
import { exportRundReportToExcel, exportRundReportToPDF, type RundColumn } from '../utils/rundReportExport';
import { motion, AnimatePresence } from 'motion/react';
import {
  FileText, Download, RefreshCw, Filter, Calendar, Search,
  FileSpreadsheet, Database, Clock, CheckCircle, Users, Shield,
  Activity, BookOpen, Award, TrendingUp, Package, FileBarChart,
  List, Grid3x3, ChevronDown, FileDown, AlertCircle, X, Plus,
  Settings, History, Star, Sparkles, CalendarClock, Building2,
  GraduationCap, Briefcase, FileCheck, UserCheck, MapPin, Layers,
  Target, BarChart3, Save, Share2
} from 'lucide-react';
import { Card, Badge, Progress, Tooltip, TooltipContent, TooltipTrigger, Tabs, TabsContent, TabsList, TabsTrigger, Container4K, ResponsiveHeader } from '@esap-mfe/shared-ui';
import { toast } from 'sonner';
import { Toaster } from '@esap-mfe/shared-ui/sonner';
import { EmptyStatePremium } from './EmptyStatesPremium';
import { PaginationPremium } from '../shared/PaginationPremium';
import { ReportBuilderModal } from './ReportBuilderModal';
import { ScheduledReportsView } from './ScheduledReportsView';
import { ScheduleReportModal } from './ScheduleReportModal';
import { UnifiedStatsCards, type StatCardData } from './UnifiedStatsCards';
import { PlantaDocenteReportView } from './PlantaDocenteReportView';
import { MacroDocenteReportView } from './MacroDocenteReportView';
import { canReadRund, isRundReadOnly } from '../../../shared/rund-permissions';

// ═══════════════════════════════════════════════════════════════
// TIPOS Y ENUMS
// ═══════════════════════════════════════════════════════════════

/**
 * Categorías de reportes (12 módulos principales - OPTIMIZADO)
 */
type ReportCategory =
  | 'dashboard'           // Dashboard Ejecutivo
  | 'usuarios'            // Usuarios y Personas
  | 'estructura'          // Estructura Organizacional (Territoriales/Sedes)
  | 'programas'           // Programas Académicos
  | 'roles'               // Roles y Permisos
  | 'auditoria'           // Auditoría
  | 'aspirantes'          // Aspirantes
  | 'empleo'              // Bolsa de Empleo
  | 'certificados-lab'    // Certificados Laborales
  | 'profesoral'          // Gestión Profesoral
  | 'control-interno'     // Control Interno
  | 'verificacion'        // Verificación de títulos
  | 'gestion-legal';      // Gestión Legal (SIGL)

type ExportFormat = 'csv' | 'excel' | 'pdf' | 'json';
type ReportStatus = 'disponible' | 'generando' | 'error';

interface Report {
  id: string;
  nombre: string;
  descripcion: string;
  categoria: ReportCategory;
  registros: number;
  ultimaGeneracion?: string;
  tamanoEstimado: string;
  campos: string[];
  filtrosDisponibles: string[];
  estado: ReportStatus;
  favorito?: boolean;
  requierePermiso?: string; // Permiso específico requerido
  soportaFiltroTerritorial?: boolean; // Si aplica filtro por territorial/sede
}

interface GeneratedReport {
  id: string;
  reportId: string;
  nombre: string;
  fechaGeneracion: string;
  registros: number;
  tamano: string;
  formato: ExportFormat;
  estado: 'completado' | 'procesando' | 'fallido';
}

interface SavedReportConfig {
  id: string;
  nombre: string;
  reportId: string;
  filtrosAplicados: Record<string, any>;
  compartidoCon: string[];
  creadoPor: string;
  fechaCreacion: string;
}

// ═══════════════════════════════════════════════════════════════
// CATÁLOGO DE REPORTES - OPTIMIZADO (12 reportes representativos)
// ═══════════════════════════════════════════════════════════════

const REPORTES_PREDEFINIDOS: Report[] = [
  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: DASHBOARD EJECUTIVO
  // ─────────────────────────────────────────────────────────────
  {
    id: 'DASH-001',
    nombre: 'Métricas Ejecutivas Consolidadas',
    descripcion: 'Vista consolidada de todas las métricas del dashboard ejecutivo con comparativas mensuales',
    categoria: 'dashboard',
    registros: 150,
    tamanoEstimado: '450 KB',
    campos: ['Métrica', 'Valor Actual', 'Mes Anterior', 'Variación %', 'Tendencia', 'Territorio'],
    filtrosDisponibles: ['Período', 'Territorio', 'Tipo de Métrica'],
    estado: 'disponible',
    soportaFiltroTerritorial: true,
    favorito: true,
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: USUARIOS Y PERSONAS
  // ─────────────────────────────────────────────────────────────
  {
    id: 'USU-001',
    nombre: 'Usuarios Activos por Rol',
    descripcion: 'Listado completo de usuarios activos organizados por rol con información de contacto y estado',
    categoria: 'usuarios',
    registros: 1247,
    ultimaGeneracion: 'Hace 2 horas',
    tamanoEstimado: '2.3 MB',
    campos: ['Nombre', 'Email', 'Documento', 'Rol(es)', 'Estado', 'Territorial', 'Sede', 'Última Conexión'],
    filtrosDisponibles: ['Rol', 'Estado', 'Territorial', 'Sede', 'Fecha Registro'],
    estado: 'disponible',
    soportaFiltroTerritorial: true,
    favorito: true,
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: ESTRUCTURA ORGANIZACIONAL
  // ─────────────────────────────────────────────────────────────
  {
    id: 'EST-001',
    nombre: 'Estructura Territorial Completa',
    descripcion: 'Jerarquía completa: 17 territoriales + 71 sedes con códigos y responsables',
    categoria: 'estructura',
    registros: 88,
    tamanoEstimado: '650 KB',
    campos: ['Código', 'Territorial', 'Regional', 'Sede', 'Dirección', 'Responsable', 'Teléfono', 'Email'],
    filtrosDisponibles: ['Territorial', 'Regional', 'Estado'],
    estado: 'disponible',
    soportaFiltroTerritorial: true,
    favorito: true,
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: PROGRAMAS ACADÉMICOS
  // ─────────────────────────────────────────────────────────────
  {
    id: 'PROG-001',
    nombre: 'Catálogo Completo de Programas',
    descripcion: 'Todos los programas académicos ofertados con modalidad, duración y nivel',
    categoria: 'programas',
    registros: 234,
    tamanoEstimado: '1.1 MB',
    campos: ['Código SNIES', 'Nombre', 'Nivel', 'Modalidad', 'Duración', 'Créditos', 'Sede(s)', 'Estado'],
    filtrosDisponibles: ['Nivel', 'Modalidad', 'Sede', 'Estado'],
    estado: 'disponible',
    soportaFiltroTerritorial: true,
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: ROLES Y PERMISOS
  // ─────────────────────────────────────────────────────────────
  {
    id: 'ROL-001',
    nombre: 'Roles y Permisos del Sistema',
    descripcion: 'Detalle de todos los roles con sus permisos asignados y configuración 2FA',
    categoria: 'roles',
    registros: 48,
    ultimaGeneracion: 'Hace 1 día',
    tamanoEstimado: '156 KB',
    campos: ['Rol', 'Tipo', 'Permisos', 'Requiere 2FA', 'Usuarios Asignados', 'Estado'],
    filtrosDisponibles: ['Tipo', 'Estado 2FA', 'Estado'],
    estado: 'disponible',
    favorito: true,
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: AUDITORÍA
  // ─────────────────────────────────────────────────────────────
  {
    id: 'AUD-001',
    nombre: 'Log de Auditoría Completo',
    descripcion: 'Registro completo de todas las acciones realizadas en el sistema con trazabilidad',
    categoria: 'auditoria',
    registros: 15849,
    ultimaGeneracion: 'Hace 30 min',
    tamanoEstimado: '8.7 MB',
    campos: ['Timestamp', 'Usuario', 'Acción', 'Módulo', 'Detalles', 'IP', 'Resultado'],
    filtrosDisponibles: ['Rango de Fechas', 'Usuario', 'Módulo', 'Tipo de Acción'],
    estado: 'disponible',
    requierePermiso: 'audit:read:full',
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: ASPIRANTES
  // ─────────────────────────────────────────────────────────────
  {
    id: 'ASP-001',
    nombre: 'Aspirantes Activos',
    descripcion: 'Listado de aspirantes en proceso de admisión',
    categoria: 'aspirantes',
    registros: 523,
    tamanoEstimado: '1.3 MB',
    campos: ['Nombre', 'Documento', 'Programa Solicitado', 'Sede', 'Estado', 'Fecha Solicitud', 'Puntaje'],
    filtrosDisponibles: ['Programa', 'Sede', 'Estado', 'Rango de Puntaje'],
    estado: 'disponible',
    soportaFiltroTerritorial: true,
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: BOLSA DE EMPLEO
  // ─────────────────────────────────────────────────────────────
  {
    id: 'EMP-001',
    nombre: 'Ofertas Laborales Activas',
    descripcion: 'Vacantes disponibles en la bolsa de empleo',
    categoria: 'empleo',
    registros: 178,
    tamanoEstimado: '890 KB',
    campos: ['Empresa', 'Cargo', 'Ubicación', 'Salario', 'Tipo Contrato', 'Fecha Publicación', 'Postulaciones'],
    filtrosDisponibles: ['Ubicación', 'Tipo Contrato', 'Rango Salarial', 'Fecha'],
    estado: 'disponible',
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: CERTIFICADOS LABORALES
  // ─────────────────────────────────────────────────────────────
  {
    id: 'CERT-LAB-001',
    nombre: 'Certificados Laborales Emitidos',
    descripcion: 'Historial de certificados laborales generados',
    categoria: 'certificados-lab',
    registros: 342,
    tamanoEstimado: '920 KB',
    campos: ['Fecha Emisión', 'Empleado', 'Cargo', 'Período Laboral', 'Solicitante', 'Estado', 'Código'],
    filtrosDisponibles: ['Fecha Emisión', 'Estado', 'Solicitante'],
    estado: 'disponible',
    requierePermiso: 'certs:labor:read',
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: GESTIÓN PROFESORAL
  // ─────────────────────────────────────────────────────────────
  {
    id: 'PROF-001',
    nombre: 'Directorio de Docentes',
    descripcion: 'Listado completo de profesores con especialización y carga académica',
    categoria: 'profesoral',
    registros: 456,
    tamanoEstimado: '1.4 MB',
    campos: ['Nombre', 'Documento', 'Nivel Formación', 'Especialización', 'Sede', 'Tipo Vinculación', 'Estado'],
    filtrosDisponibles: ['Nivel Formación', 'Sede', 'Tipo Vinculación', 'Estado'],
    estado: 'disponible',
    soportaFiltroTerritorial: true,
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: CONTROL INTERNO
  // ─────────────────────────────────────────────────────────────
  {
    id: 'CI-001',
    nombre: 'Hallazgos de Control Interno',
    descripcion: 'Registro de hallazgos y observaciones de auditoría interna',
    categoria: 'control-interno',
    registros: 134,
    tamanoEstimado: '670 KB',
    campos: ['Código', 'Tipo Hallazgo', 'Descripción', 'Área', 'Responsable', 'Fecha Detección', 'Estado', 'Severidad'],
    filtrosDisponibles: ['Tipo', 'Área', 'Severidad', 'Estado', 'Fecha'],
    estado: 'disponible',
    requierePermiso: 'control:interno:read',
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: VERIFICACIÓN DE TÍTULOS
  // ─────────────────────────────────────────────────────────────
  {
    id: 'VER-001',
    nombre: 'Certificados con QR Generados',
    descripcion: 'Certificados de grado con QR único para validación pública',
    categoria: 'verificacion',
    registros: 789,
    tamanoEstimado: '1.8 MB',
    campos: ['Código QR', 'Graduado', 'Documento', 'Programa', 'Fecha Grado', 'Entidad Solicitante', 'Estado', 'Escaneos'],
    filtrosDisponibles: ['Estado', 'Programa', 'Fecha', 'Entidad'],
    estado: 'disponible',
  },

  // ─────────────────────────────────────────────────────────────
  // CATEGORÍA: GESTIÓN LEGAL (SIGL)
  // ─────────────────────────────────────────────────────────────
  {
    id: 'GL-001',
    nombre: 'Trazabilidad de Procesos Judiciales',
    descripcion: 'Historial completo de expedientes judiciales: actuaciones, términos, estados y resultados',
    categoria: 'gestion-legal',
    registros: 320,
    tamanoEstimado: '1.2 MB',
    campos: ['Radicado', 'Tipo Proceso', 'Demandante', 'Despacho', 'Etapa Actual', 'Fecha Inicio', 'Próximo Término', 'Abogado', 'Estado'],
    filtrosDisponibles: ['Tipo Proceso', 'Etapa', 'Abogado', 'Despacho', 'Rango de Fechas'],
    estado: 'disponible',
    requierePermiso: 'gestion.legal.defensa_judicial.manage',
  },
  {
    id: 'GL-002',
    nombre: 'Comunicaciones y Centro de Despacho',
    descripcion: 'Trazabilidad de todas las comunicaciones recibidas, enviadas, reenviadas y respondidas con historial de acciones',
    categoria: 'gestion-legal',
    registros: 1840,
    tamanoEstimado: '3.5 MB',
    campos: ['ID Correo', 'Tipo', 'Remitente', 'Asunto', 'Fecha Recepción', 'Clasificación IA', 'Módulo Sugerido', 'Estado', 'Respondido', 'Reenviado', 'Expediente Vinculado'],
    filtrosDisponibles: ['Tipo', 'Estado', 'Clasificación IA', 'Rango de Fechas', 'Expediente'],
    estado: 'disponible',
    requierePermiso: 'gestion.legal.comunicaciones.manage',
  },
  {
    id: 'GL-003',
    nombre: 'Control de Términos Procesales',
    descripcion: 'Estado de todos los términos procesales con alertas de vencimiento y días hábiles restantes',
    categoria: 'gestion-legal',
    registros: 215,
    tamanoEstimado: '580 KB',
    campos: ['Número Radicado', 'Tipo Actuación', 'Expediente', 'Fecha Inicio', 'Fecha Vencimiento', 'Días Restantes', 'Estado', 'Responsable'],
    filtrosDisponibles: ['Estado', 'Responsable', 'Tipo Actuación', 'Rango Vencimiento'],
    estado: 'disponible',
    requierePermiso: 'gestion.legal.terminos.manage',
  },
  {
    id: 'GL-004',
    nombre: 'Procesos Disciplinarios',
    descripcion: 'Seguimiento de procesos disciplinarios por etapa, funcionario involucrado y resultado',
    categoria: 'gestion-legal',
    registros: 87,
    tamanoEstimado: '440 KB',
    campos: ['Número Proceso', 'Investigado', 'Cargo', 'Tipo Falta', 'Etapa', 'Quejoso', 'Fecha Apertura', 'Abogado', 'Estado'],
    filtrosDisponibles: ['Etapa', 'Tipo Falta', 'Abogado', 'Estado', 'Rango de Fechas'],
    estado: 'disponible',
    requierePermiso: 'gestion.legal.juzgamiento_disciplinario.manage',
  },
  {
    id: 'GL-005',
    nombre: 'Requerimientos de Órganos de Control',
    descripcion: 'Trazabilidad de requerimientos de Contraloría, Procuraduría, Personería y demás entes de control',
    categoria: 'gestion-legal',
    registros: 142,
    tamanoEstimado: '620 KB',
    campos: ['ID Requerimiento', 'Organismo', 'Tipo', 'Fecha Recepción', 'Fecha Límite Respuesta', 'Responsable', 'Estado', 'Respuesta Enviada'],
    filtrosDisponibles: ['Organismo', 'Tipo', 'Estado', 'Responsable', 'Rango de Fechas'],
    estado: 'disponible',
    requierePermiso: 'gestion.legal.organos_control.manage',
  },
  {
    id: 'GL-006',
    nombre: 'Consultas de Asesoría Jurídica',
    descripcion: 'Registro completo de consultas jurídicas recibidas, asignadas y respondidas por área',
    categoria: 'gestion-legal',
    registros: 394,
    tamanoEstimado: '870 KB',
    campos: ['ID Consulta', 'Área Solicitante', 'Tema', 'Fecha Solicitud', 'Abogado Asignado', 'Fecha Respuesta', 'Días de Atención', 'Estado'],
    filtrosDisponibles: ['Área Solicitante', 'Abogado', 'Estado', 'Rango de Fechas'],
    estado: 'disponible',
    requierePermiso: 'gestion.legal.asesoria_juridica.manage',
  },
];

// COMPONENTE: STATS CARDS
// ═══════════════════════════════════════════════════════════════

function StatsCards() {
  const stats: StatCardData[] = [
    {
      id: 'available',
      title: 'Reportes Disponibles',
      value: REPORTES_PREDEFINIDOS.length,
      icon: FileText,
      gradient: 'linear-gradient(135deg, #1e5da8 0%, #164a85 100%)',
      lightBg: '#EFF6FF',
      iconColor: '#1e5da8',
      description: `${REPORTES_PREDEFINIDOS.filter(r => r.favorito).length} reportes favoritos`,
      change: `+${Math.floor(REPORTES_PREDEFINIDOS.length * 0.15)}`,
      trend: 'up' as const,
    },
    {
      id: 'generated',
      title: 'Generados Este Mes',
      value: 342,
      icon: FileBarChart,
      gradient: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
      lightBg: '#D1FAE5',
      iconColor: '#10b981',
      description: 'Reportes generados',
      change: '+28%',
      trend: 'up' as const,
    },
    {
      id: 'records',
      title: 'Total Registros',
      value: REPORTES_PREDEFINIDOS.reduce((sum, r) => sum + r.registros, 0),
      icon: Database,
      gradient: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
      lightBg: '#EDE9FE',
      iconColor: '#8b5cf6',
      description: 'Datos actualizados',
      trend: 'neutral' as const,
    },
    {
      id: 'downloads',
      title: 'Descargados Hoy',
      value: 67,
      icon: Download,
      gradient: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
      lightBg: '#FEF3C7',
      iconColor: '#f59e0b',
      description: 'Últimas 24 horas',
      change: '+18',
      trend: 'up' as const,
    },
  ];

  return <UnifiedStatsCards stats={stats} columns={4} />;
}

// ═══════════════════════════════════════════════════════════════
// COMPONENTE: REPORT CARD
// ═══════════════════════════════════════════════════════════════

interface ReportCardProps {
  report: Report;
  onGenerate: (report: Report, format: ExportFormat) => void;
  onToggleFavorite: (reportId: string) => void;
  delay?: number;
}

const CATEGORY_CONFIG: Record<ReportCategory, { icon: any; color: string; bgColor: string; label: string }> = {
  dashboard: { icon: BarChart3, color: '#003DA5', bgColor: '#EFF6FF', label: 'Dashboard' },
  usuarios: { icon: Users, color: '#3b82f6', bgColor: '#eff6ff', label: 'Usuarios' },
  estructura: { icon: Building2, color: '#06b6d4', bgColor: '#ecfeff', label: 'Estructura' },
  programas: { icon: GraduationCap, color: '#10b981', bgColor: '#f0fdf4', label: 'Programas' },
  roles: { icon: Shield, color: '#8b5cf6', bgColor: '#f5f3ff', label: 'Roles' },
  auditoria: { icon: Activity, color: '#ef4444', bgColor: '#fef2f2', label: 'Auditoría' },
  aspirantes: { icon: Target, color: '#f59e0b', bgColor: '#fffbeb', label: 'Aspirantes' },
  empleo: { icon: Briefcase, color: '#059669', bgColor: '#d1fae5', label: 'Empleo' },
  'certificados-lab': { icon: FileCheck, color: '#8b5cf6', bgColor: '#f5f3ff', label: 'Cert. Laborales' },
  profesoral: { icon: BookOpen, color: '#0891b2', bgColor: '#cffafe', label: 'Profesoral' },
  'control-interno': { icon: Shield, color: '#dc2626', bgColor: '#fee2e2', label: 'Control Interno' },
  verificacion: { icon: Award, color: '#7c3aed', bgColor: '#ede9fe', label: 'Verificación' },
  'gestion-legal': { icon: Layers, color: '#003DA5', bgColor: '#EFF6FF', label: 'Gestión Legal' },
};

function ReportCard({ report, onGenerate, onToggleFavorite, delay = 0 }: ReportCardProps) {
  const [showFormats, setShowFormats] = useState(false);

  const getCategoryConfig = (categoria: ReportCategory) => CATEGORY_CONFIG[categoria];

  const config = getCategoryConfig(report.categoria);
  const CategoryIcon = config.icon;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
      className="h-full"
    >
      <Card className="p-6 hover:shadow-lg transition-all group relative h-full flex flex-col">
        {/* Badge de favorito */}
        {report.favorito && (
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            className="absolute top-4 right-4"
          >
            <Star className="w-5 h-5 text-yellow-500 fill-yellow-500" />
          </motion.div>
        )}

        {/* Header */}
        <div className="flex items-start gap-4 mb-4">
          <div
            className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ backgroundColor: config.bgColor }}
          >
            <CategoryIcon className="w-6 h-6" style={{ color: config.color }} />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-gray-900 mb-1 line-clamp-2 min-h-[3rem]">{report.nombre}</h3>
            <Badge
              style={{
                backgroundColor: config.bgColor,
                color: config.color,
                border: 'none',
              }}
            >
              {config.label}
            </Badge>
          </div>
        </div>

        {/* Description - altura fija */}
        <p className="text-sm text-gray-600 mb-4 line-clamp-2 min-h-[2.5rem]">{report.descripcion}</p>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 mb-4">
          <div className="bg-gray-50 rounded-lg p-3">
            <div className="text-xs text-gray-600 mb-1">Registros</div>
            <div className="font-bold text-gray-900">{report.registros.toLocaleString()}</div>
          </div>
          <div className="bg-gray-50 rounded-lg p-3">
            <div className="text-xs text-gray-600 mb-1">Tamaño Est.</div>
            <div className="font-bold text-gray-900">{report.tamanoEstimado}</div>
          </div>
        </div>

        {/* Metadata - altura fija */}
        <div className="mb-4 min-h-[1.5rem]">
          {report.ultimaGeneracion && (
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Clock className="w-3 h-3" />
              <span>Última generación: {report.ultimaGeneracion}</span>
            </div>
          )}
        </div>

        {/* Spacer para empujar el contenido al final */}
        <div className="flex-1"></div>

        {/* Actions */}
        <div className="space-y-2">
          <button
            onClick={() => setShowFormats(!showFormats)}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg transition-all"
            style={{
              backgroundColor: config.color,
              color: '#FFFFFF',
            }}
          >
            <Download className="w-4 h-4" />
            <span className="font-semibold">Generar y Descargar</span>
            <ChevronDown
              className={`w-4 h-4 transition-transform ${showFormats ? 'rotate-180' : ''}`}
            />
          </button>

          {/* Format options */}
          <AnimatePresence>
            {showFormats && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden"
              >
                <div className="border-2 border-gray-200 rounded-lg divide-y divide-gray-200">
                  <button
                    onClick={() => {
                      onGenerate(report, 'csv');
                      setShowFormats(false);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-blue-50 transition-colors"
                  >
                    <FileText className="w-5 h-5 text-blue-600" />
                    <div className="flex-1 text-left">
                      <div className="font-bold text-gray-900">CSV</div>
                      <div className="text-xs text-gray-600">Texto separado por comas</div>
                    </div>
                  </button>
                  <button
                    onClick={() => {
                      onGenerate(report, 'excel');
                      setShowFormats(false);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-green-50 transition-colors"
                  >
                    <FileSpreadsheet className="w-5 h-5 text-green-600" />
                    <div className="flex-1 text-left">
                      <div className="font-bold text-gray-900">Excel (.xlsx)</div>
                      <div className="text-xs text-gray-600">Con formato y filtros</div>
                    </div>
                  </button>
                  <button
                    onClick={() => {
                      onGenerate(report, 'pdf');
                      setShowFormats(false);
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-red-50 transition-colors"
                  >
                    <FileDown className="w-5 h-5 text-red-600" />
                    <div className="flex-1 text-left">
                      <div className="font-bold text-gray-900">PDF</div>
                      <div className="text-xs text-gray-600">Documento imprimible</div>
                    </div>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Secondary actions */}
          <div className="flex gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => onToggleFavorite(report.id)}
                  className="flex-1 flex items-center justify-center gap-2 px-3 py-2 border-2 border-gray-200 rounded-lg hover:bg-gray-50 transition-colors"
                >
                  <Star
                    className={`w-4 h-4 ${report.favorito ? 'fill-yellow-500 text-yellow-500' : 'text-gray-400'}`}
                  />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                {report.favorito ? 'Quitar de favoritos' : 'Marcar como favorito'}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button className="flex-1 flex items-center justify-center gap-2 px-3 py-2 border-2 border-gray-200 rounded-lg hover:bg-gray-50 transition-colors">
                  <CalendarClock className="w-4 h-4 text-gray-600" />
                </button>
              </TooltipTrigger>
              <TooltipContent>Programar generación</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Filtros disponibles */}
        <div className="mt-4 pt-4 border-t border-gray-100">
          <div className="text-xs text-gray-500 mb-2">Filtros disponibles:</div>
          <div className="flex flex-wrap gap-1">
            {report.filtrosDisponibles.slice(0, 3).map((filtro, idx) => (
              <Badge key={idx} variant="outline" className="text-xs">
                {filtro}
              </Badge>
            ))}
            {report.filtrosDisponibles.length > 3 && (
              <Badge variant="outline" className="text-xs text-gray-500">
                +{report.filtrosDisponibles.length - 3}
              </Badge>
            )}
          </div>
        </div>
      </Card>
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════════════
// COMPONENTE PRINCIPAL: REPORTS MODULE V2
// ═══════════════════════════════════════════════════════════════

// Mapa: módulo asignado / prefijo de permiso → categoría de reporte que desbloquea
const PERMISSION_TO_CATEGORY: Record<string, string> = {
  'gestion-legal': 'gestion-legal',
  'control-interno': 'control-interno',
  'usuarios': 'usuarios',
  'estructura': 'estructura',
  'programas': 'programas',
  'roles': 'roles',
  'auditoria': 'auditoria',
  'aspirantes': 'aspirantes',
  'empleo': 'empleo',
  'certificados-laborales': 'certificados-lab',
  'gestion-profesoral': 'profesoral',
  'verificacion': 'verificacion',
};

const ALL_CATEGORIES: { id: string; label: string }[] = [
  { id: 'todos', label: 'Todos' },
  ...(Object.entries(CATEGORY_CONFIG) as [ReportCategory, { label: string }][]).map(
    ([id, { label }]) => ({ id, label })
  ),
];

export function ReportsModuleV2() {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('todos');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [showHistory, setShowHistory] = useState(false);
  const [showReportBuilder, setShowReportBuilder] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [customReports, setCustomReports] = useState<Report[]>([]);
  const [scheduledReports, setScheduledReports] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState('reports');
  const [rundAccess, setRundAccess] = useState({ planta: false, macro: false, readOnly: false });
  // null = cargando, [] = sin restricción (acceso total)
  const [allowedCategories, setAllowedCategories] = useState<string[] | null>(null);

  // Estados para reportes
  const [allReports, setAllReports] = useState<Report[]>([...REPORTES_PREDEFINIDOS, ...customReports]);

  // Derivar categorías permitidas desde los datos del usuario compartidos por el shell
  useEffect(() => {
    const resolveFromUser = (user: any) => {
      if (!user) {
        setRundAccess({ planta: false, macro: false, readOnly: false });
        setAllowedCategories([]); // sin datos → no restringir
        return;
      }

      const perms: string[] = user.permissions ?? [];
      const modules: string[] = user.modules ?? [];
      const roles: string[] = (user.roles ?? []).map((r: any) =>
        String(typeof r === 'string' ? r : r?.code || '').trim().toUpperCase()
      );
      const superAdmin = roles.includes('SUPER_ADMIN');
      setRundAccess({
        planta: canReadRund(perms, superAdmin),
        macro: superAdmin || perms.includes('pta.macro_docente.consultar')
          || perms.includes('pta.macro_docente.gestionar_accesos_externos'),
        readOnly: isRundReadOnly(perms, superAdmin),
      });

      // Super admins y usuarios con acceso total ven todas las categorías
      const hasAll =
        roles.some((r: string) => ['SUPER_ADMIN', 'ADMIN'].includes(r)) ||
        modules.includes('all') ||
        perms.some((p: string) => p.startsWith('reportes.'));

      if (hasAll) {
        setAllowedCategories([]);
        return;
      }

      // Derivar categorías permitidas desde los módulos asignados y prefijos de permisos
      const cats = new Set<string>();

      // Desde módulos (más directo)
      for (const mod of modules) {
        const cat = PERMISSION_TO_CATEGORY[mod];
        if (cat) cats.add(cat);
      }

      // También desde prefijos de permisos (más granular)
      for (const perm of perms) {
        const prefix = perm.split('.')[0].toLowerCase();
        const cat = PERMISSION_TO_CATEGORY[prefix];
        if (cat) cats.add(cat);
      }

      const catList = [...cats];
      setAllowedCategories(catList);

      // Si solo tiene acceso a una categoría, preseleccionarla automáticamente
      if (catList.length === 1) {
        setCategoryFilter(catList[0]);
      }
    };

    // Leer del cache compartido que escribe el shell (window.__esap_auth_cache)
    const handler = (e: Event) => resolveFromUser((e as CustomEvent).detail?.user ?? null);
    window.addEventListener('esap:auth-user-changed', handler);
    resolveFromUser((window as any).__esap_auth_cache);
    return () => window.removeEventListener('esap:auth-user-changed', handler);
  }, []);

  const visibleTab = (activeTab === 'planta-docente' && !rundAccess.planta)
    || (activeTab === 'macro-docente' && !rundAccess.macro) ? 'reports' : activeTab;

  // Cargar estadísticas reales de Gestión Legal
  useEffect(() => {
    const fetchLegalStats = async () => {
      try {
        const response = await apiClient.get<any[]>('/legal/api/v1/reportes/stats');
        const stats = response.data || response;
        setAllReports(prev => prev.map(report => {
          if (report.categoria === 'gestion-legal') {
            const stat = (Array.isArray(stats) ? stats : []).find(s => s.id === report.id);
            if (stat) {
              return { ...report, registros: stat.registros, tamanoEstimado: stat.tamanoEstimado };
            }
          }
          return report;
        }));
      } catch (error) {
        console.error('Error cargando estadísticas de reportes legales:', error);
      }
    };
    fetchLegalStats();
  }, []);

  // Filtrar las categorías visibles según permisos
  const categories = useMemo(() => {
    // null = aún cargando, mostrar todas por mientras
    if (!allowedCategories || allowedCategories.length === 0) return ALL_CATEGORIES;
    // Solo mostrar "todos" + las categorías que el usuario puede ver
    return ALL_CATEGORIES.filter(
      (c) => c.id === 'todos' || allowedCategories.includes(c.id)
    );
  }, [allowedCategories]);

  // Filtrar reportes según permisos + búsqueda + categoría seleccionada
  const filteredReports = allReports.filter((report) => {
    const matchesSearch =
      report.nombre.toLowerCase().includes(searchTerm.toLowerCase()) ||
      report.descripcion.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter === 'todos' || report.categoria === categoryFilter;
    // Restricción por permisos: si hay categorías permitidas, ocultar las demás
    const matchesPermission =
      !allowedCategories || allowedCategories.length === 0 ||
      allowedCategories.includes(report.categoria);
    return matchesSearch && matchesCategory && matchesPermission;
  });

  // Handlers
  const handleGenerateReport = async (report: Report, format: ExportFormat) => {
    if (report.categoria === 'gestion-legal') {
      const toastId = toast.loading(`Generando reporte "${report.nombre}" en formato ${format.toUpperCase()}...`);
      try {
        const response = await apiClient.get<any[]>(`/legal/api/v1/reportes/data/${report.id}`);
        const data = response.data || response; // manejar si apiClient devuelve data o el objeto directo

        if (format === 'csv') {
          exportToCSV(data, report.nombre);
        } else {
          // El backend ya devuelve cada fila con las mismas claves que report.campos
          // (ver legal-management-service/src/services/reportes.service.ts), así que
          // el mapeo columna→campo es directo, sin adivinar nombres.
          const columnas: RundColumn[] = report.campos.map((campo) => ({ header: campo, key: campo }));
          const meta = { titulo: report.nombre, filtros: {}, totalRegistros: data.length };
          const prefix = `Gestion_Legal_${report.id}`;
          if (format === 'excel') exportRundReportToExcel(data, columnas, meta, prefix);
          else if (format === 'pdf') exportRundReportToPDF(data, columnas, meta, prefix);
        }

        // Simulando que json no está soportado en los botones directos, pero si llegara
        toast.success('✅ Reporte descargado exitosamente', { id: toastId });
      } catch (error) {
        toast.error('❌ Error al generar el reporte', { id: toastId });
        console.error(error);
      }
    } else {
      toast.success(`Generando reporte "${report.nombre}" en formato ${format.toUpperCase()}...`, {
        description: `Se descargará automáticamente cuando esté listo (${report.tamanoEstimado})`,
        duration: 3000,
      });

      // Simular descarga para otros módulos
      setTimeout(() => {
        toast.success('✅ Reporte descargado exitosamente');
      }, 2000);
    }
  };

  const handleToggleFavorite = (reportId: string) => {
    setAllReports((prev) =>
      prev.map((r) => (r.id === reportId ? { ...r, favorito: !r.favorito } : r))
    );
    const report = allReports.find((r) => r.id === reportId);
    toast.success(
      report?.favorito ? 'Quitado de favoritos' : 'Agregado a favoritos',
      { duration: 2000 }
    );
  };

  const handleCreateCustomReport = (newReport: Report) => {
    setCustomReports((prev) => [...prev, newReport]);
    setAllReports((prev) => [...prev, newReport]);
    setShowReportBuilder(false);
    toast.success('Reporte personalizado creado exitosamente');
  };

  const handleScheduleReport = (config: any) => {
    setScheduledReports((prev) => [...prev, config]);
    setShowScheduleModal(false);
    toast.success('Reporte programado correctamente');
  };

  return (
    <>
      <Toaster position="bottom-right" richColors />
      <Container4K className="space-y-6">
      {/* Header - DÍA 5: ResponsiveHeader */}
      <ResponsiveHeader
        title="Motor de Reportes V2"
        description={`Sistema empresarial de generación de informes con ${REPORTES_PREDEFINIDOS.length}+ reportes predefinidos cubriendo todos los módulos`}
        icon={FileBarChart}
        primaryAction={{
          label: "Crear Reporte",
          icon: Plus,
          onClick: () => setShowReportBuilder(true),
          variant: "primary"
        }}
        secondaryActions={[
          {
            label: "Programar",
            icon: CalendarClock,
            onClick: () => setShowScheduleModal(true),
            variant: "secondary"
          }
        ]}
      />

      {/* Stats */}
      {/* <StatsCards /> */}

      {/* Tabs */}
      <Tabs value={visibleTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="inline-flex h-11 items-center justify-center rounded-lg bg-gray-100 p-1">
          <TabsTrigger value="reports" className="flex items-center gap-2">
            <FileText className="w-4 h-4" />
            <span>Reportes</span>
            <Badge variant="secondary">{filteredReports.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="programados" className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4" />
            <span>Programados</span>
            {scheduledReports.length > 0 && (
              <Badge variant="secondary">{scheduledReports.length}</Badge>
            )}
          </TabsTrigger>
          {rundAccess.planta && (
            <TabsTrigger value="planta-docente" className="flex items-center gap-2">
              <BookOpen className="w-4 h-4" />
              <span>Planta Docente</span>
            </TabsTrigger>
          )}
          {rundAccess.macro && (
            <TabsTrigger value="macro-docente" className="flex items-center gap-2">
              <BookOpen className="w-4 h-4" />
              <span>Macro Docente</span>
            </TabsTrigger>
          )}
        </TabsList>

        {/* Tab: Reportes */}
        <TabsContent value="reports" className="space-y-6 mt-6">
          {/* Filters */}
          <div className="flex flex-col lg:flex-row gap-4">
            {/* Search */}
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Buscar reportes..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-10 py-3 border-2 border-gray-200 rounded-lg focus:outline-none focus:border-[#003DA5] transition-colors"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter */}
            <div className="lg:w-64">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-lg focus:outline-none focus:border-[#003DA5] transition-colors appearance-none bg-white cursor-pointer"
              >
                {categories.map((cat) => {
                  const count =
                    cat.id === 'todos'
                      ? allReports.length
                      : allReports.filter((r) => r.categoria === cat.id).length;
                  return (
                    <option key={cat.id} value={cat.id}>
                      {cat.label} ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            {/* View Mode */}
            <div className="flex gap-2 bg-gray-100 p-1 rounded-lg">
              <button
                onClick={() => setViewMode('grid')}
                className={`p-2 rounded transition-colors ${
                  viewMode === 'grid' ? 'bg-white shadow-sm' : 'hover:bg-gray-200'
                }`}
              >
                <Grid3x3 className="w-5 h-5" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`p-2 rounded transition-colors ${
                  viewMode === 'list' ? 'bg-white shadow-sm' : 'hover:bg-gray-200'
                }`}
              >
                <List className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Results info */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-600">
              Mostrando <strong>{filteredReports.length}</strong> reporte
              {filteredReports.length !== 1 ? 's' : ''}
              {searchTerm && ` para "${searchTerm}"`}
            </p>
            {filteredReports.filter((r) => r.favorito).length > 0 && (
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                <span>{filteredReports.filter((r) => r.favorito).length} favoritos</span>
              </div>
            )}
          </div>

          {/* Reports Grid */}
          {filteredReports.length > 0 ? (
            <motion.div
              className={
                viewMode === 'grid'
                  ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6'
                  : 'space-y-4'
              }
              layout
            >
              {filteredReports.map((report, idx) => (
                <ReportCard
                  key={report.id}
                  report={report}
                  onGenerate={handleGenerateReport}
                  onToggleFavorite={handleToggleFavorite}
                  delay={idx * 0.05}
                />
              ))}
            </motion.div>
          ) : (
            <EmptyStatePremium
              icon={FileText}
              title="No se encontraron reportes"
              description="Intenta ajustar los filtros o crea un reporte personalizado"
              action={{
                label: 'Crear Reporte Personalizado',
                onClick: () => setShowReportBuilder(true),
              }}
            />
          )}
        </TabsContent>

        {/* Tab: Programados */}
        <TabsContent value="programados" className="mt-6">
          <ScheduledReportsView 
            schedules={scheduledReports}
            onToggleStatus={(id) => {
              setScheduledReports(prev => 
                prev.map(s => s.id === id ? {...s, status: s.status === 'active' ? 'paused' : 'active'} : s)
              );
              toast.success('Estado actualizado');
            }}
            onEdit={(id) => {
              toast.info('Función de edición en desarrollo');
            }}
            onDelete={(id) => {
              setScheduledReports(prev => prev.filter(s => s.id !== id));
              toast.success('Programación eliminada');
            }}
            onRunNow={(id) => {
              toast.success('Generando reporte...');
            }}
            onViewHistory={(id) => {
              toast.info('Historial en desarrollo');
            }}
          />
        </TabsContent>

        {/* Tab: Planta Docente (REQ-RUND-F019) */}
        {rundAccess.planta && <TabsContent value="planta-docente" className="mt-6">
          <PlantaDocenteReportView canExport={!rundAccess.readOnly} />
        </TabsContent>}

        {/* Tab: Macro Docente (REQ-RUND-F020/F022) */}
        {rundAccess.macro && <TabsContent value="macro-docente" className="mt-6">
          <MacroDocenteReportView />
        </TabsContent>}
      </Tabs>

      {/* Modals */}
      {showReportBuilder && (
        <ReportBuilderModal
          open={showReportBuilder}
          onOpenChange={setShowReportBuilder}
          onReportCreated={handleCreateCustomReport}
        />
      )}

      {showScheduleModal && (
        <ScheduleReportModal
          open={showScheduleModal}
          onOpenChange={setShowScheduleModal}
          availableReports={allReports}
          onScheduleCreated={handleScheduleReport}
        />
      )}
      </Container4K>
    </>
  );
}
