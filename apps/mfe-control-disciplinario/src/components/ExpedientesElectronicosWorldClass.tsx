/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║  EXPEDIENTE ELECTRÓNICO - CONTROL INTERNO DISCIPLINARIO     ║
 * ║  🎯 Vista Principal: Cronológica | Vista Auxiliar: Carpetas ║
 * ║  📋 HOJA DE CONTROL: Índice Electrónico con 10 campos      ║
 * ║  🖥️  DISEÑO WORLD-CLASS: Desktop-First 1366px-1920px       ║
 * ╚══════════════════════════════════════════════════════════════╝
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  FolderOpen, Search, Download, Upload, ChevronRight, ChevronDown, FileText,
  Eye, EyeOff, Calendar, User, AlertCircle, Trash2,
  FileCheck, FileWarning, Scale, Gavel, AlertTriangle, Shield,
  MessageSquare, Bell, X, Clock, Folders,
  ArrowUp, ArrowDown, History, Info,
  Paperclip, Send, FileSpreadsheet, List, Printer, Share2, Loader2, Play, ExternalLink,
  Lock
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import { ModalCompartirExpediente } from './ModalCompartirExpediente';
import { ModalCompartirFuid } from './ModalCompartirFuid';
import { ModalSubirDocumento } from './ModalSubirDocumento';
import { disciplinaryService } from '../../../services/api/disciplinary.service';
import { apiClient } from '../../../services/api/apiClient';
import { buildApiUrl, API_MODE } from '../../../config/environment';
import { toast } from 'sonner';
import * as mammoth from 'mammoth';
import { authService } from '../../../services/api/authService';
import { Permissions } from '@esap-mfe/shared-types/permissions';

// ✅ Helper para limpiar identificadores únicos (timestamp_uuid_) de nombres de archivos
const limpiarNombreArchivo = (nombre?: string | null): string => {
  if (!nombre || typeof nombre !== 'string') return '';
  let limpio = nombre.trim();
  if (limpio.includes('/') || limpio.includes('\\')) {
    const lastPart = limpio.split(/[\/\\]/).pop();
    if (lastPart && lastPart.includes('.')) {
      limpio = lastPart;
    }
  }
  limpio = limpio.replace(/^\d{10,}_(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{32})_/, '');
  limpio = limpio.replace(/^(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|[0-9a-fA-F]{32})_/, '');
  limpio = limpio.replace(/^\d{10,14}_/, '');
  return limpio;
};

// ============ INTERFACES ============

interface TipoDocumento {
  id: string;
  nombre: string;
  descripcion: string;
  icon: typeof FileText;
  color: string;
  colorBg: string;
}

/**
 * ✅ ESTRUCTURA COMPLETA DE DOCUMENTO - HOJA DE CONTROL (10 CAMPOS)
 * Basado en estándar de archivo electrónico para procesos disciplinarios
 */
interface Documento {
  id: string;
  // 1. DESCRIPCIÓN DEL DOCUMENTO PRINCIPAL
  descripcionPrincipal: string;
  // 2. TIPOLOGÍA DOCUMENTAL
  tipologiaDocumental: string;
  // 3. ANEXOS DEL DOCUMENTO PRINCIPAL
  anexos: string;
  // 4. FECHA DE CREACIÓN DEL DOCUMENTO
  fechaCreacion: string; // Formato: YYYYMMDD
  // 5. FECHA DE INCORPORACIÓN AL EXPEDIENTE
  fechaIncorporacion: string; // Formato: YYYYMMDD
  // 6. IMAGEN / PÁGINA DE INICIO
  paginaInicio: number;
  // 7. IMAGEN / PÁGINA FINAL
  paginaFinal: number;
  // 8. FORMATO
  formato: string; // PDF, DOCX, JPG, etc.
  // 9. TAMAÑO EN KILOBYTES
  tamanoKB: string;
  // 10. ACCESO (nombre del archivo)
  archivoAcceso: string;
  
// Campos adicionales para la aplicación
   tipo: string; // ID del tipo de documento
   tipoNombre: string;
   fechaSubida: string; // ISO format para ordenamiento
   subidoPor: string;
   expedienteId: string;
   radicado: string;
   downloadUrl?: string; // URL de descarga directa (para documentos de noticia)
   urlExterna?: string | null; // URL externa directa si aplica
   descripcionDetallada?: string; // Descripción complementaria del documento
   etapa?: string; // Etapa procesal del documento
   esAnexo?: boolean;
   esAdjuntoNoticia?: boolean;
   processId?: string; // ID del proceso (opcional, puede ser null para documentos de noticia)
   fileType?: string;
   fileSize?: number;
   versiones?: any[];
   metadatos?: any;
 }

interface ExpedienteElectronico {
  id: string;
  radicado: string;
  radicadoNoticia?: string;
  estado: 'radicada' | 'valoracion' | 'indagacion' | 'investigacion' | 'juzgamiento' | 'finalizado';
  nombreDisciplinado: string;
  tipoProceso: string;
  responsable: string;
  fechaInicio: string;
  totalDocumentos: number;
  documentosPorTipo: Record<string, number>;
}

// ============ DATOS DE EJEMPLO ============

const TIPOS_DOCUMENTO: TipoDocumento[] = [
  { id: 'queja', nombre: 'Quejas y Denuncias', descripcion: 'Denuncias presentadas contra funcionarios', icon: FileWarning, color: '#EF4444', colorBg: '#FEE2E2' },
  { id: 'apertura', nombre: 'Auto de Apertura', descripcion: 'Autos de apertura de procesos disciplinarios', icon: FileCheck, color: '#3B82F6', colorBg: '#DBEAFE' },
  { id: 'pruebas', nombre: 'Pruebas y Testimonios', descripcion: 'Documentos probatorios, evidencias, anexos', icon: Paperclip, color: '#10B981', colorBg: '#D1FAE5' },
  { id: 'informes', nombre: 'Informes de Investigación', descripcion: 'Informes técnicos y de investigación', icon: FileText, color: '#8B5CF6', colorBg: '#EDE9FE' },
  { id: 'pliego', nombre: 'Pliego de Cargos', descripcion: 'Pliegos de cargos formulados', icon: Scale, color: '#F59E0B', colorBg: '#FEF3C7' },
  { id: 'descargos', nombre: 'Descargos', descripcion: 'Contestaciones y respuestas al pliego', icon: MessageSquare, color: '#06B6D4', colorBg: '#CFFAFE' },
  { id: 'fallos', nombre: 'Fallos y Decisiones', descripcion: 'Sentencias, fallos, providencias judiciales', icon: Gavel, color: '#EC4899', colorBg: '#FCE7F3' },
  { id: 'recursos', nombre: 'Recursos', descripcion: 'Recursos de apelación, reposición, súplica', icon: AlertTriangle, color: '#F97316', colorBg: '#FFEDD5' },
  { id: 'notificaciones', nombre: 'Notificaciones', descripcion: 'Oficios, notificaciones, comunicaciones', icon: Bell, color: '#64748B', colorBg: '#F1F5F9' },
  { id: 'oficios', nombre: 'Oficios', descripcion: 'Oficios internos y externos', icon: Send, color: '#0891B2', colorBg: '#CFFAFE' }
];

const EXPEDIENTES_EJEMPLO: ExpedienteElectronico[] = [
   {
     id: 'exp-001',
     radicado: 'CD-2025-001',
     estado: 'investigacion',
     nombreDisciplinado: 'Carlos Ramírez Gómez',
     tipoProceso: 'Presunta Irregularidad Administrativa',
     responsable: 'Dra. María González Pérez',
     fechaInicio: '2024-10-15',
     totalDocumentos: 15,
     documentosPorTipo: { queja: 1, apertura: 1, pruebas: 8, informes: 2, pliego: 1, descargos: 1, fallos: 0, recursos: 0, notificaciones: 1, oficios: 0 }
   },
   {
     id: 'exp-002',
     radicado: 'CD-2025-002',
     estado: 'indagacion',
     nombreDisciplinado: 'Ana Lucía Torres Díaz',
     tipoProceso: 'Presunto Incumplimiento de Deberes',
     responsable: 'Dr. Juan Pérez López',
     fechaInicio: '2024-11-20',
     totalDocumentos: 6,
     documentosPorTipo: { queja: 1, apertura: 1, pruebas: 3, informes: 1, pliego: 0, descargos: 0, fallos: 0, recursos: 0, notificaciones: 0, oficios: 0 }
   },
   {
     id: 'exp-003',
     radicado: 'CD-2024-087',
     estado: 'finalizado',
     nombreDisciplinado: 'Roberto Méndez Suárez',
     tipoProceso: 'Presunto Abuso de Autoridad',
     responsable: 'Dra. Patricia Rodríguez',
     fechaInicio: '2024-03-10',
     totalDocumentos: 22,
     documentosPorTipo: { queja: 1, apertura: 1, pruebas: 12, informes: 3, pliego: 1, descargos: 1, fallos: 1, recursos: 1, notificaciones: 1, oficios: 1 }
   },
   {
     id: 'exp-004',
     radicado: 'CD-2025-003',
     estado: 'valoracion',
     nombreDisciplinado: 'Sandra Jiménez Castro',
     tipoProceso: 'Presunta Negligencia',
     responsable: 'Dr. Miguel Ángel Sánchez',
     fechaInicio: '2025-01-08',
     totalDocumentos: 3,
     documentosPorTipo: { queja: 1, apertura: 0, pruebas: 2, informes: 0, pliego: 0, descargos: 0, fallos: 0, recursos: 0, notificaciones: 0, oficios: 0 }
   },
   {
     id: 'exp-005',
     radicado: 'CD-2025-004',
     estado: 'radicada',
     nombreDisciplinado: 'Luis Fernando Herrera',
     tipoProceso: 'Presunto Falta al Servicio',
     responsable: 'Dra. Laura Martínez',
     fechaInicio: '2025-02-15',
     totalDocumentos: 2,
     documentosPorTipo: { queja: 1, apertura: 0, pruebas: 1, informes: 0, pliego: 0, descargos: 0, fallos: 0, recursos: 0, notificaciones: 0, oficios: 0 }
   }
 ];

/**
 * ✅ DOCUMENTOS CON HOJA DE CONTROL COMPLETA (10 CAMPOS)
 */
const DOCUMENTOS_CRONOLOGICOS: Documento[] = [
   {
     id: 'doc-001',
     descripcionPrincipal: 'AUTO No. 178 del 15/01/2025, por el cual se ordena la apertura de investigación disciplinaria contra el funcionario Carlos Ramírez Gómez',
     tipologiaDocumental: 'Auto de Apertura',
     anexos: 'PDF',
     fechaCreacion: '20250115',
     fechaIncorporacion: '20250115',
     paginaInicio: 1,
     paginaFinal: 5,
     formato: 'PDF',
     tamanoKB: '245 KB',
     archivoAcceso: '20250115_AutAbrInv001.pdf',
     tipo: 'apertura',
     tipoNombre: 'Auto de Apertura',
     fechaSubida: '2025-01-15T09:30:00',
     subidoPor: 'Dra. María González',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-002',
     descripcionPrincipal: 'QUEJA CIUDADANA radicada el 14/01/2025, presentada por Pedro Sánchez Ruiz, denunciando presuntas irregularidades administrativas',
     tipologiaDocumental: 'Queja',
     anexos: 'PDF con anexos fotográficos',
     fechaCreacion: '20250114',
     fechaIncorporacion: '20250114',
     paginaInicio: 1,
     paginaFinal: 8,
     formato: 'PDF',
     tamanoKB: '1245 KB',
     archivoAcceso: '20250114_QuejaCiu001.pdf',
     tipo: 'queja',
     tipoNombre: 'Quejas y Denuncias',
     fechaSubida: '2025-01-14T14:20:00',
     subidoPor: 'Sistema Web',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-003',
     descripcionPrincipal: 'PRUEBA DOCUMENTAL - Intercambio de correos electrónicos del periodo 01/11/2024 al 30/11/2024',
     tipologiaDocumental: 'Pruebas y Testimonios',
     anexos: 'PDF',
     fechaCreacion: '20250116',
     fechaIncorporacion: '20250116',
     paginaInicio: 1,
     paginaFinal: 15,
     formato: 'PDF',
     tamanoKB: '567 KB',
     archivoAcceso: '20250116_PrueCorreos.pdf',
     tipo: 'pruebas',
     tipoNombre: 'Pruebas y Testimonios',
     fechaSubida: '2025-01-16T11:45:00',
     subidoPor: 'Dr. Juan Pérez',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-004',
     descripcionPrincipal: 'TESTIMONIO rendido por María López Díaz (Testigo 1) el día 17/01/2025 ante el Despacho de Control Interno Disciplinario',
     tipologiaDocumental: 'Pruebas y Testimonios',
     anexos: 'PDF',
     fechaCreacion: '20250117',
     fechaIncorporacion: '20250117',
     paginaInicio: 1,
     paginaFinal: 12,
     formato: 'PDF',
     tamanoKB: '890 KB',
     archivoAcceso: '20250117_TestTes1.pdf',
     tipo: 'pruebas',
     tipoNombre: 'Pruebas y Testimonios',
     fechaSubida: '2025-01-17T08:15:00',
     subidoPor: 'Dra. María González',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-005',
     descripcionPrincipal: 'INFORME PRELIMINAR de investigación disciplinaria, donde se analizan las conductas presuntamente irregulares',
     tipologiaDocumental: 'Informes de Investigación',
     anexos: 'PDF con anexos técnicos',
     fechaCreacion: '20250118',
     fechaIncorporacion: '20250118',
     paginaInicio: 1,
     paginaFinal: 28,
     formato: 'PDF',
     tamanoKB: '2150 KB',
     archivoAcceso: '20250118_InfPrelim.pdf',
     tipo: 'informes',
     tipoNombre: 'Informes de Investigación',
     fechaSubida: '2025-01-18T16:30:00',
     subidoPor: 'Dra. María González',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-006',
     descripcionPrincipal: 'PLIEGO DE CARGOS formulado contra Carlos Ramírez Gómez por presunta violación al régimen disciplinario',
     tipologiaDocumental: 'Pliego de Cargos',
     anexos: 'PDF',
     fechaCreacion: '20250120',
     fechaIncorporacion: '20250120',
     paginaInicio: 1,
     paginaFinal: 22,
     formato: 'PDF',
     tamanoKB: '1845 KB',
     archivoAcceso: '20250120_PliegCarg.pdf',
     tipo: 'pliego',
     tipoNombre: 'Pliego de Cargos',
     fechaSubida: '2025-01-20T10:00:00',
     subidoPor: 'Dra. María González',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-007',
     descripcionPrincipal: 'NOTIFICACIÓN PERSONAL del Pliego de Cargos realizada el 21/01/2025 al investigado',
     tipologiaDocumental: 'Notificaciones',
     anexos: 'PDF con constancia de recibido',
     fechaCreacion: '20250121',
     fechaIncorporacion: '20250121',
     paginaInicio: 1,
     paginaFinal: 3,
     formato: 'PDF',
     tamanoKB: '156 KB',
     archivoAcceso: '20250121_NotifPlieg.pdf',
     tipo: 'notificaciones',
     tipoNombre: 'Notificaciones',
     fechaSubida: '2025-01-21T09:00:00',
     subidoPor: 'Sistema',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-008',
     descripcionPrincipal: 'ESCRITO DE DESCARGOS presentado por Carlos Ramírez Gómez el 25/01/2025, en el cual controvierte los cargos formulados',
     tipologiaDocumental: 'Descargos',
     anexos: 'PDF con pruebas documentales',
     fechaCreacion: '20250125',
     fechaIncorporacion: '20250125',
     paginaInicio: 1,
     paginaFinal: 35,
     formato: 'PDF',
     tamanoKB: '3280 KB',
     archivoAcceso: '20250125_Descargos.pdf',
     tipo: 'descargos',
     tipoNombre: 'Descargos',
     fechaSubida: '2025-01-25T15:45:00',
     subidoPor: 'Carlos Ramírez',
     expedienteId: 'exp-001',
     radicado: 'CD-2025-001'
   },
   {
     id: 'doc-009',
     descripcionPrincipal: 'QUEJA INTERNA presentada por el Jefe Inmediato el 10/01/2025 por presunto incumplimiento de deberes',
     tipologiaDocumental: 'Queja',
     anexos: 'PDF',
     fechaCreacion: '20250110',
     fechaIncorporacion: '20250110',
     paginaInicio: 1,
     paginaFinal: 6,
     formato: 'PDF',
     tamanoKB: '678 KB',
     archivoAcceso: '20250110_QuejaInt002.pdf',
     tipo: 'queja',
     tipoNombre: 'Quejas y Denuncias',
     fechaSubida: '2025-01-10T10:30:00',
     subidoPor: 'Jefe Directo',
     expedienteId: 'exp-002',
     radicado: 'CD-2025-002'
   },
   {
     id: 'doc-010',
     descripcionPrincipal: 'AUTO No. 185 del 12/01/2025, por el cual se ordena la apertura de indagación preliminar',
     tipologiaDocumental: 'Auto de Apertura',
     anexos: 'PDF',
     fechaCreacion: '20250112',
     fechaIncorporacion: '20250112',
     paginaInicio: 1,
     paginaFinal: 4,
     formato: 'PDF',
     tamanoKB: '234 KB',
     archivoAcceso: '20250112_AutAbrInd002.pdf',
     tipo: 'apertura',
     tipoNombre: 'Auto de Apertura',
     fechaSubida: '2025-01-12T11:00:00',
     subidoPor: 'Dr. Juan Pérez',
     expedienteId: 'exp-002',
     radicado: 'CD-2025-002'
   },
   {
     id: 'doc-011',
     descripcionPrincipal: 'QUEJA CIUDADANA presentada por Carlos Méndez el 14/02/2025, denunciando presunta falta al servicio por parte de Luis Fernando Herrera',
     tipologiaDocumental: 'Queja',
     anexos: 'PDF con testimonios',
     fechaCreacion: '20250214',
     fechaIncorporacion: '20250214',
     paginaInicio: 1,
     paginaFinal: 5,
     formato: 'PDF',
     tamanoKB: '890 KB',
     archivoAcceso: '20250214_QuejaCiu002.pdf',
     tipo: 'queja',
     tipoNombre: 'Quejas y Denuncias',
     fechaSubida: '2025-02-14T16:20:00',
     subidoPor: 'Sistema Web',
     expedienteId: 'exp-005',
     radicado: 'CD-2025-004'
   },
   {
     id: 'doc-012',
     descripcionPrincipal: 'PRUEBA DOCUMENTAL - Registro de entrada y salida del edificio correspondiente al periodo 01/02/2025 al 28/02/2025',
     tipologiaDocumental: 'Pruebas y Testimonios',
     anexos: 'PDF',
     fechaCreacion: '20250215',
     fechaIncorporacion: '20250215',
     paginaInicio: 1,
     paginaFinal: 10,
     formato: 'PDF',
     tamanoKB: '1240 KB',
     archivoAcceso: '20250215_PrueRegistro.pdf',
     tipo: 'pruebas',
     tipoNombre: 'Pruebas y Testimonios',
     fechaSubida: '2025-02-15T09:00:00',
     subidoPor: 'Auxiliar de Servicios',
     expedienteId: 'exp-005',
     radicado: 'CD-2025-004'
   }
 ];

// ============ COMPONENTE PRINCIPAL ============

export const getFechaHoyYYYYMMDD = (fechaBase: Date = new Date()): string => {
  const yyyy = fechaBase.getFullYear();
  const mm = String(fechaBase.getMonth() + 1).padStart(2, '0');
  const dd = String(fechaBase.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const cumpleFiltroPeriodo = (
  fechaExpediente?: string | null,
  fechaInicioFuid?: string,
  fechaFinFuid?: string
): boolean => {
  if (!fechaExpediente) return true;
  const f = fechaExpediente.split('T')[0];
  if (fechaInicioFuid && f < fechaInicioFuid) return false;
  if (fechaFinFuid && f > fechaFinFuid) return false;
  return true;
};

/**
 * Normaliza la tipología documental a denominaciones uniformes conforme a EI-FO-020 v01.
 */
export const normalizarTipologiaDocumentalUi = (
  tipologia?: string | null,
  descripcion?: string | null,
  metadatos?: { esAutoDigital?: boolean; tipoAuto?: string; esAdjuntoNoticia?: boolean; esAnexo?: boolean } | null
): string => {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  if (metadatos?.esAutoDigital) {
    return norm(metadatos.tipoAuto || '').includes('fallo') ? 'Fallo' : 'Auto';
  }

  const clasificar = (texto: string): string | null => {
    if (!texto) return null;
    if (/\b(fallo|sancion|decision|resolucion)\b/.test(texto)) return 'Fallo';
    if (/\b(recurso|apelacion|reposicion)\b/.test(texto)) return 'Recurso';
    if (/\b(descargo|descargos|alegato|alegatos)\b/.test(texto)) return 'Descargos';
    if (/\b(auto|apertura|pliego|inhibitorio)\b/.test(texto)) return 'Auto';
    if (/\b(acta|actas|diligencia|audiencia|declaracion|testimonio)\b/.test(texto)) return 'Acta';
    if (/\b(informe|informes|reporte|concepto|evaluacion)\b/.test(texto)) return 'Informe';
    if (/\b(queja|quejas|denuncia|denuncias|noticia|peticion)\b/.test(texto)) return 'Queja';
    if (/\b(notificacion|notificaciones|edicto|aviso|citacion)\b/.test(texto)) return 'Notificación';
    if (/\b(oficio|oficios|memorando|comunicacion|remision|respuesta)\b/.test(texto)) return 'Oficio';
    if (/\b(evidencia|evidencias|prueba|pruebas|soporte|soportes)\b/.test(texto)) return 'Prueba documental';
    if (/\b(anexo|anexos|adjunto|adjuntos)\b/.test(texto)) return 'Anexo';
    return null;
  };

  const rawNorm = norm(String(tipologia || ''));
  const esGenerica = !rawNorm || ['otro', 'otros', 'documento', 'documentos', 'general', 'n/a'].includes(rawNorm);
  if (!esGenerica) {
    const m = clasificar(rawNorm);
    if (m) return m;
  }

  const descMatch = clasificar(norm(String(descripcion || '')));
  if (descMatch) return descMatch;
  if (metadatos?.esAnexo) return 'Anexo';
  if (metadatos?.esAdjuntoNoticia) return 'Queja';
  return 'Prueba documental';
};

interface ExpedientesElectronicosProps {
  initialExpedienteId?: string;
  initialRadicado?: string;
}

export function ExpedientesElectronicosWorldClass({
  initialExpedienteId,
  initialRadicado,
}: ExpedientesElectronicosProps = {}) {
  const hasAccess = authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_EXPIDENTE_ELECTRONICO_MANAGE);

  if (!hasAccess) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center bg-white rounded-2xl shadow-sm border m-8">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mb-4">
          <Lock className="w-8 h-8 text-red-600" />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-2">Acceso Denegado</h2>
        <p className="text-gray-600 max-w-md">
          No tiene los permisos necesarios para acceder al módulo de expedientes electrónicos.
          Por favor, contacte al administrador del sistema si cree que esto es un error.
        </p>
      </div>
    );
  }

  // ✅ Estados para datos del backend
  const [expedientes, setExpedientes] = useState<ExpedienteElectronico[]>([]);
  const [documentos, setDocumentos] = useState<Documento[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expedienteSeleccionado, setExpedienteSeleccionado] = useState<string | null>(null);
  const [filtroEstado, setFiltroEstado] = useState<string>('todos');
  const [busqueda, setBusqueda] = useState('');
  const [showModalSubirDocumento, setShowModalSubirDocumento] = useState(false);
  const [showModalHojaControl, setShowModalHojaControl] = useState(false);
  const [documentoHojaControl, setDocumentoHojaControl] = useState<Documento | null>(null);
  const [tipoDocumentoSeleccionado, setTipoDocumentoSeleccionado] = useState<string>('');
  // const [vistaActual, setVistaActual] = useState<'cronologica' | 'carpetas'>('cronologica');
  const [vistaActual, setVistaActual] = useState<'cronologica'>('cronologica');
  const [ordenCronologico, setOrdenCronologico] = useState<'desc' | 'asc'>('desc');
  const [filtroTipoDoc, setFiltroTipoDoc] = useState<string>('todos');
  const [expedientesExpandidos, setExpedientesExpandidos] = useState<Set<string>>(new Set());
  
  // ✅ NUEVO: Estado para modal de compartir expediente
  const [showModalCompartir, setShowModalCompartir] = useState(false);
  const [expedienteParaCompartir, setExpedienteParaCompartir] = useState<ExpedienteElectronico | null>(null);
  const [fuidParaCompartir, setFuidParaCompartir] = useState<{ items: any[]; header: any; filename: string } | null>(null);

  // ✅ NUEVO: Expediente destino al subir un documento adicional desde la vista cronológica
  const [expedienteParaSubir, setExpedienteParaSubir] = useState<ExpedienteElectronico | null>(null);

  // ✅ NUEVO: Estado para modal de visor de documentos
  const [showModalVisor, setShowModalVisor] = useState(false);
  const [documentoParaVer, setDocumentoParaVer] = useState<Documento | null>(null);
  const [documentoUrl, setDocumentoUrl] = useState<string | null>(null);
  const [cargandoDocumento, setCargandoDocumento] = useState(false);
  const [esDocumentoConvertido, setEsDocumentoConvertido] = useState(false);

  // ✅ NUEVO: Estados para Selección múltiple y Filtros FUID (EI-FO-003)
  const [expedientesSeleccionados, setExpedientesSeleccionados] = useState<Set<string>>(new Set());
  const [filtroEstadoFuid, setFiltroEstadoFuid] = useState<'todos' | 'finalizados'>('todos');
  const [fechaInicioFuid, setFechaInicioFuid] = useState<string>('');
  const [fechaFinFuid, setFechaFinFuid] = useState<string>(getFechaHoyYYYYMMDD);
  const [exportandoFuid, setExportandoFuid] = useState<boolean>(false);
  const [documentoParaEliminar, setDocumentoParaEliminar] = useState<Documento | null>(null);
  const [eliminandoDocumento, setEliminandoDocumento] = useState(false);

   // ✅ Función para cargar datos del backend
   const cargarDatos = useCallback(async () => {
     setLoading(true);
     setError(null);
     try {
       // ✅ Filtrar procesos según rol: Jefe/Radicador ven todos, Profesional solo los suyos
       const esJefe = authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_ROL_ES_JEFE_OCID) || authService.isSuperAdmin();
       const canViewAll = authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_PROCESOS_VIEW_ALL);
       const canViewMine = authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_PROCESOS_VIEW_MINE);
       const currentUserId = authService.getCurrentUser()?.id;
       const procesosBackend = (esJefe || canViewAll)
         ? await disciplinaryService.getAllProcesos()
         : canViewMine ? await disciplinaryService.getMisProcesos(currentUserId as string)
         : [];
       
       // Obtener noticias radicadas del backend (manejo individual de errores)
       // ✅ Las noticias radicadas aún no tienen profesional asignado: solo Jefe/Radicador las ven
       let noticiasRadicadasBackend: any[] = [];
       if (esJefe || canViewAll) {
         try {
           noticiasRadicadasBackend = await apiClient.get<any[]>('/control-disciplinario/api/v1/disciplinary-processes/radicated-news');
         } catch (newsError) {
           console.warn('Error cargando noticias radicadas, continuando solo con procesos:', newsError);
           // Continuamos con un array vacío de noticias para no fallar completamente
           noticiasRadicadasBackend = [];
         }
       }
       
       // Transformar datos del backend al formato del componente
       const procesosTransformados: ExpedienteElectronico[] = procesosBackend.map((proceso: any) => {
         // Mapear etapas del backend a estados del componente
         const estadoMap: Record<string, ExpedienteElectronico['estado']> = {
           'VALORACION': 'valoracion',
           'INDAGACION_PREVIA': 'indagacion',
           'INDAGACION': 'indagacion',
           'INVESTIGACION': 'investigacion',
           'EVALUACION': 'investigacion',
           'JUZGAMIENTO': 'juzgamiento',
           'FALLO': 'finalizado',
           'SEGUNDA_INSTANCIA': 'finalizado'
         };
         
         return {
           id: proceso.id,
           radicado: proceso.radicadoProceso,
           radicadoNoticia: proceso.news?.radicado || undefined,
           estado: (proceso.estado === 'ARCHIVADO' || proceso.estado === 'CERRADO')
             ? 'finalizado'
             : estadoMap[proceso.etapaActual] || 'valoracion',
           nombreDisciplinado: (() => { const d = proceso.news?.disciplinable; return (Array.isArray(d) ? d[0]?.nombre : d?.nombre) || 'Sin nombre'; })(),
           tipoProceso: proceso.news?.conductas?.[0] || proceso.news?.conducta || 'Proceso Disciplinario',
           responsable: proceso.abogadoAsignado?.nombre || proceso.abogadoAsignadoNombre || 'Sin asignar',
           fechaInicio: proceso.createdAt ? new Date(proceso.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
           codigoDependencia: proceso.codigoDependencia,
           nombreDependencia: proceso.nombreDependencia,
           codigoSerie: proceso.codigoSerie,
           nombreSerie: proceso.nombreSerie,
           codigoSubserie: proceso.codigoSubserie,
           nombreSubserie: proceso.nombreSubserie,
           trdVersion: proceso.trdVersion,
           codigoIdentificacionExpediente: proceso.codigoIdentificacionExpediente,
           fechaHechos: proceso.news?.fechaHechos || proceso.fechaHechos,
           totalDocumentos: 0, // Se actualizará al cargar documentos
           documentosPorTipo: {}
         };
       });
       
       const noticiasTransformadas: ExpedienteElectronico[] = noticiasRadicadasBackend.map((noticia: any) => {
         return {
           id: noticia.id,
           radicado: noticia.radicadoProceso,
           estado: 'radicada',
           nombreDisciplinado: (() => { const d = noticia.news?.disciplinable; return (Array.isArray(d) ? d[0]?.nombre : d?.nombre) || 'Sin nombre'; })(),
           tipoProceso: noticia.news?.conductas?.[0] || noticia.news?.conducta || 'Noticia Disciplinaria Inicial',
           responsable: noticia.abogadoAsignadoNombre || 'Sin asignar',
           fechaInicio: noticia.createdAt ? new Date(noticia.createdAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
           totalDocumentos: 0,
           documentosPorTipo: {}
         };
       });
       
       setExpedientes([...procesosTransformados, ...noticiasTransformadas]);
       
       // Helper reutilizable para mapear un documento crudo del backend al modelo UI/EI-FO-020
       const mapBackendDocToDocumento = (doc: any, expedienteId: string, radicado: string, esNoticiaRadicada = false): Documento => {
         const tipoMap: Record<string, string> = {
           'auto': 'apertura',
           'evidencia': 'pruebas',
           'oficio': 'oficios',
           'notificacion': 'notificaciones',
           'acta': 'informes',
           'queja': 'queja',
           'anexo': 'pruebas',
           'otro': 'informes',
         };
         const nombreBase = esNoticiaRadicada
           ? (doc.nombre || doc.descripcion || 'Documento sin descripción')
           : (doc.nombre || doc.descripcion || 'Documento sin descripción');
         const descPrincipal = limpiarNombreArchivo(nombreBase);
         const esAdjuntoNoticia = Boolean(
           esNoticiaRadicada ||
           doc.metadatos?.esAdjuntoNoticia ||
           (doc.id && String(doc.id).startsWith('adj-noticia-'))
         );
         const esAnexo = Boolean(doc.metadatos?.esAnexo || String(doc.tipo || '').toLowerCase() === 'anexo');
         const tipologiaNorm = normalizarTipologiaDocumentalUi(
           doc.tipo,
           `${descPrincipal} ${doc.descripcion || ''} ${doc.archivoNombre || ''}`,
           {
             esAutoDigital: doc.metadatos?.esAutoDigital,
             tipoAuto: doc.metadatos?.tipoAuto,
             esAdjuntoNoticia,
             esAnexo,
           }
         );
         const parsedSizeNum = doc.tamaño ? parseInt(String(doc.tamaño).replace(/[^0-9]/g, ''), 10) : NaN;
         const pagFin = !isNaN(parsedSizeNum) && parsedSizeNum > 0 ? Math.max(1, Math.ceil(parsedSizeNum / 50)) : 1;
         const fechaBase = doc.fechaCarga
           ? new Date(doc.fechaCarga).toISOString().replace(/[-:]/g, '').split('T')[0]
           : new Date().toISOString().replace(/[-:]/g, '').split('T')[0];

         return {
           id: doc.id,
           descripcionPrincipal: descPrincipal,
           descripcionDetallada: doc.descripcion || '',
           tipologiaDocumental: tipologiaNorm,
           anexos: doc.metadatos?.rejectionDocumentName ? doc.metadatos.rejectionDocumentName : 'No aplica',
           fechaCreacion: fechaBase,
           fechaIncorporacion: fechaBase,
           paginaInicio: 1,
           paginaFinal: esNoticiaRadicada ? 1 : pagFin,
           formato: (() => {
             const nombre = doc.archivoNombre || doc.nombre || '';
             const ext = nombre.includes('.') ? nombre.split('.').pop()?.toUpperCase() : null;
             if (ext && ext.length <= 5) return ext;
             const m: Record<string, string> = {
               'application/pdf': 'PDF',
               'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
               'application/msword': 'DOC',
               'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
               'application/vnd.ms-excel': 'XLS',
               'image/jpeg': 'JPG',
               'image/png': 'PNG',
             };
             return m[doc.fileType] || 'PDF';
           })(),
           tamanoKB: doc.tamaño && doc.tamaño !== 'N/A' ? doc.tamaño : (doc.fileSize > 0 ? `${Math.max(1, Math.round(doc.fileSize / 1024))} KB` : '0 KB'),
           archivoAcceso: doc.archivoNombre || doc.nombre || 'documento.pdf',
           tipo: esNoticiaRadicada ? 'queja' : (tipoMap[String(doc.tipo || '').toLowerCase()] || 'informes'),
           tipoNombre: tipologiaNorm,
           fechaSubida: doc.fechaCarga || new Date().toISOString(),
           subidoPor: doc.usuarioCarga || 'Sistema',
           expedienteId,
           radicado,
           downloadUrl: doc.downloadUrl,
           urlExterna: doc.urlExterna || null,
           etapa: doc.etapa || '',
           esAnexo,
           esAdjuntoNoticia,
           processId: doc.processId,
           fileType: doc.fileType,
           fileSize: doc.fileSize,
           versiones: doc.versiones,
           metadatos: doc.metadatos,
         };
       };

       // Cargar documentos para cada proceso
       const todosDocumentos: Documento[] = [];
       for (const proceso of procesosBackend.slice(0, 10)) { // Limitar a 10 procesos para evitar muchas llamadas
         try {
           const docsResponse = await disciplinaryService.getDocumentosExpediente(proceso.id);
           if (docsResponse?.documentos) {
             const documentosFiltrados = docsResponse.documentos.filter((doc: any) => {
               const estadoAuto = doc.metadatos?.estado;
               if (!estadoAuto) return true; // No es un auto digital, mostrar siempre
               return ['APROBADO', 'FIRMADO', 'NOTIFICADO'].includes(estadoAuto);
             });
             documentosFiltrados.forEach((doc: any) => {
               todosDocumentos.push(mapBackendDocToDocumento(doc, proceso.id, proceso.radicadoProceso, false));
             });
           }
         } catch (docError) {
           console.warn(`Error cargando documentos del proceso ${proceso.id}:`, docError);
         }
       }
       
       // Cargar documentos para cada noticia radicada
       for (const noticia of noticiasRadicadasBackend) {
         if (noticia.documentos && Array.isArray(noticia.documentos)) {
           noticia.documentos.forEach((doc: any, idx: number) => {
             const mapped = mapBackendDocToDocumento(
               {
                 ...doc,
                 tipo: doc.tipo || (idx === 0 ? 'queja' : 'anexo'),
                 metadatos: {
                   ...(doc.metadatos || {}),
                   esAdjuntoNoticia: true,
                   esAnexo: idx > 0,
                 },
               },
               noticia.id,
               noticia.radicadoProceso,
               true
             );
             todosDocumentos.push(mapped);
           });
         }
       }
       
       setDocumentos(todosDocumentos);
       
       // Actualizar total de documentos por proceso y documentos por tipo
       const docsPorProceso = new Map<string, number>();
       const docsPorTipoPorProceso = new Map<string, Record<string, number>>();
       
       todosDocumentos.forEach(doc => {
         // Contar total por proceso
         docsPorProceso.set(doc.expedienteId, (docsPorProceso.get(doc.expedienteId) || 0) + 1);
         
         // Contar por tipo
         if (!docsPorTipoPorProceso.has(doc.expedienteId)) {
           docsPorTipoPorProceso.set(doc.expedienteId, {});
         }
         const tipos = docsPorTipoPorProceso.get(doc.expedienteId)!;
         tipos[doc.tipo] = (tipos[doc.tipo] || 0) + 1;
       });
       
        setExpedientes(prev => prev.map(exp => ({
          ...exp,
          totalDocumentos: docsPorProceso.get(exp.id) || 0,
          documentosPorTipo: docsPorTipoPorProceso.get(exp.id) || {}
        })));
        
        // Si cargamos procesos pero no noticias, mostrar datos de ejemplo de noticias
        // para que el usuario pueda ver cómo se verían las noticias en estado radicado
        // ✅ Solo aplica si el rol tenía permiso de verlas (si no, es intencional, no un fallo de carga)
        if ((esJefe || canViewAll) && noticiasRadicadasBackend.length === 0 && procesosBackend.length > 0) {
          // Mostrar notificación
          toast.warning('Se cargaron los procesos pero no las noticias radicadas. Mostrando datos de ejemplo.');
          
          // Agregar datos de ejemplo de noticias en estado radicado
          const ejemploExpedientes = EXPEDIENTES_EJEMPLO.filter(exp => exp.estado === 'radicada');
          const ejemploDocumentos = DOCUMENTOS_CRONOLOGICOS.filter(doc => 
            ejemploExpedientes.some(exp => exp.id === doc.expedienteId)
          );
          
          // Combinar procesos reales con ejemplo de noticias
          setExpedientes([...procesosTransformados, ...ejemploExpedientes]);
          
          // Combinar documentos reales de procesos con documentos de ejemplo de noticias
          const todosDocumentosConEjemplo = [...todosDocumentos, ...ejemploDocumentos];
          setDocumentos(todosDocumentosConEjemplo);
          
          // Actualizar totales con los datos combinados
          const docsPorProcesoConEjemplo = new Map<string, number>();
          const docsPorTipoPorProcesoConEjemplo = new Map<string, Record<string, number>>();
          
          todosDocumentosConEjemplo.forEach(doc => {
            // Contar total por proceso
            docsPorProcesoConEjemplo.set(doc.expedienteId, (docsPorProcesoConEjemplo.get(doc.expedienteId) || 0) + 1);
            
            // Contar por tipo
            if (!docsPorTipoPorProcesoConEjemplo.has(doc.expedienteId)) {
              docsPorTipoPorProcesoConEjemplo.set(doc.expedienteId, {});
            }
            const tipos = docsPorTipoPorProcesoConEjemplo.get(doc.expedienteId)!;
            tipos[doc.tipo] = (tipos[doc.tipo] || 0) + 1;
          });
          
          setExpedientes(prev => prev.map(exp => ({
            ...exp,
            totalDocumentos: docsPorProcesoConEjemplo.get(exp.id) || 0,
            documentosPorTipo: docsPorTipoPorProcesoConEjemplo.get(exp.id) || {}
          })));
         }
       
     } catch (err: any) {
       console.error('Error cargando datos del backend:', err);
       setError(err.message || 'Error al cargar los datos del servidor');
       toast.error('Error al cargar los expedientes electrónicos');
       // Usar datos de ejemplo como fallback
       setExpedientes(EXPEDIENTES_EJEMPLO);
       setDocumentos(DOCUMENTOS_CRONOLOGICOS);
     } finally {
       setLoading(false);
     }
   }, []);

  // ✅ Cargar datos al montar el componente
  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  // ✅ Seleccionar y expandir automáticamente el expediente especificado (por URL o notificación)
  useEffect(() => {
    let targetId = initialExpedienteId;
    let targetRadicado = initialRadicado;

    if (!targetId && !targetRadicado) {
      try {
        const raw = sessionStorage.getItem('control-disciplinario:pendingOpenExpediente');
        if (raw) {
          const parsed = JSON.parse(raw);
          targetId = parsed.processId || null;
          targetRadicado = parsed.radicado || null;
        }
      } catch {}
    }

    if (!targetId && !targetRadicado && typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      targetId = sp.get('processId') || undefined;
      targetRadicado = sp.get('radicado') || undefined;
    }

    if ((targetId || targetRadicado) && expedientes.length > 0) {
      const match = expedientes.find(
        (e) =>
          (targetId && e.id === targetId) ||
          (targetRadicado && (
            e.radicado?.toLowerCase() === targetRadicado.toLowerCase() ||
            e.radicadoNoticia?.toLowerCase() === targetRadicado.toLowerCase()
          ))
      );

      if (match) {
        setExpedienteSeleccionado(match.id);
        setExpedientesExpandidos((prev) => new Set([...prev, match.id]));
        setBusqueda(match.radicado);
        try {
          sessionStorage.removeItem('control-disciplinario:pendingOpenExpediente');
        } catch {}
      }
    }
  }, [initialExpedienteId, initialRadicado, expedientes]);

  // Toggle expandir/colapsar expediente
  const toggleExpediente = (expedienteId: string) => {
    setExpedientesExpandidos(prev => {
      const newSet = new Set(prev);
      if (newSet.has(expedienteId)) {
        newSet.delete(expedienteId);
      } else {
        newSet.add(expedienteId);
      }
      return newSet;
    });
  };

  // Expandir todos los expedientes
  const expandirTodos = () => {
    const todosLosIds = expedientes.map(e => e.id);
    setExpedientesExpandidos(new Set(todosLosIds));
  };

  // Colapsar todos los expedientes
  const colapsarTodos = () => {
    setExpedientesExpandidos(new Set());
  };

  const expedientesFiltrados = expedientes.filter(exp => {
    const cumpleFiltro = filtroEstado === 'todos' || exp.estado === filtroEstado;
    const cumpleBusqueda = busqueda === '' || 
      exp.radicado.toLowerCase().includes(busqueda.toLowerCase()) ||
      exp.nombreDisciplinado.toLowerCase().includes(busqueda.toLowerCase());
    return cumpleFiltro && cumpleBusqueda;
  });

  // ✅ Conteo de expedientes para filtros FUID según periodo
  const { totalFuidTodos, totalFuidFinalizados } = React.useMemo(() => {
    let todos = 0;
    let finalizados = 0;
    expedientes.forEach(exp => {
      const cumplePeriodo = cumpleFiltroPeriodo(exp.fechaInicio, fechaInicioFuid, fechaFinFuid);
      if (cumplePeriodo) {
        todos++;
        if (exp.estado === 'finalizado') {
          finalizados++;
        }
      }
    });
    return { totalFuidTodos: todos, totalFuidFinalizados: finalizados };
  }, [expedientes, fechaInicioFuid, fechaFinFuid]);

  // ✅ Agrupar documentos por expediente/proceso con filtros FUID
  const documentosPorExpediente = React.useMemo(() => {
    // Filtrar documentos
    const docsFiltrados = documentos.filter(doc => {
      const cumpleBusqueda = busqueda === '' || 
        doc.descripcionPrincipal.toLowerCase().includes(busqueda.toLowerCase()) ||
        doc.radicado.toLowerCase().includes(busqueda.toLowerCase()) ||
        doc.tipoNombre.toLowerCase().includes(busqueda.toLowerCase()) ||
        doc.archivoAcceso.toLowerCase().includes(busqueda.toLowerCase());
      const cumpleTipoDoc = filtroTipoDoc === 'todos' || doc.tipo === filtroTipoDoc;
      const expediente = expedientes.find(e => e.id === doc.expedienteId);
      
      const cumpleEstadoFuid = filtroEstadoFuid === 'todos' || expediente?.estado === 'finalizado';
      const cumplePeriodo = cumpleFiltroPeriodo(expediente?.fechaInicio, fechaInicioFuid, fechaFinFuid);

      return cumpleBusqueda && cumpleTipoDoc && cumpleEstadoFuid && cumplePeriodo;
    });

    // Agrupar por expediente
    const grupos: Record<string, Documento[]> = {};
    docsFiltrados.forEach(doc => {
      if (!grupos[doc.expedienteId]) {
        grupos[doc.expedienteId] = [];
      }
      grupos[doc.expedienteId].push(doc);
    });

    // Ordenar documentos dentro de cada expediente cronológicamente
    Object.keys(grupos).forEach(expId => {
      grupos[expId].sort((a, b) => {
        const fechaA = new Date(a.fechaSubida).getTime();
        const fechaB = new Date(b.fechaSubida).getTime();
        return ordenCronologico === 'desc' ? fechaB - fechaA : fechaA - fechaB;
      });
    });

    // Ordenar los expedientes por la fecha del documento más reciente/antiguo
    const expedientesOrdenados = Object.keys(grupos).sort((expIdA, expIdB) => {
      const docsA = grupos[expIdA];
      const docsB = grupos[expIdB];
      if (docsA.length === 0 || docsB.length === 0) return 0;
      
      const fechaA = new Date(docsA[0].fechaSubida).getTime();
      const fechaB = new Date(docsB[0].fechaSubida).getTime();
      return ordenCronologico === 'desc' ? fechaB - fechaA : fechaA - fechaB;
    });

    const resultado = expedientesOrdenados.map(expId => ({
      expedienteId: expId,
      expediente: expedientes.find(e => e.id === expId)!,
      documentos: grupos[expId]
    }));

    // Incluir expedientes sin documentos que pasen los filtros
    expedientes.forEach(exp => {
      if (grupos[exp.id]) return; // ya está incluido
      const cumpleEstadoFuid = filtroEstadoFuid === 'todos' || exp.estado === 'finalizado';
      const cumplePeriodo = cumpleFiltroPeriodo(exp.fechaInicio, fechaInicioFuid, fechaFinFuid);
      const cumpleBusqueda = busqueda === '' ||
        exp.radicado?.toLowerCase().includes(busqueda.toLowerCase()) ||
        exp.nombreDisciplinado?.toLowerCase().includes(busqueda.toLowerCase());
      if (cumpleEstadoFuid && cumplePeriodo && cumpleBusqueda) {
        resultado.push({ expedienteId: exp.id, expediente: exp, documentos: [] });
      }
    });

    return resultado;
  }, [documentos, busqueda, filtroTipoDoc, filtroEstadoFuid, fechaInicioFuid, fechaFinFuid, ordenCronologico, expedientes]);

  const getEstadoConfig = (estado: string) => {
    const configs: Record<string, { label: string; color: string; bg: string }> = {
      radicada: { label: 'Radicada', color: '#8B5CF6', bg: '#EDE9FE' },
      valoracion: { label: 'Valoración', color: '#3B82F6', bg: '#DBEAFE' },
      indagacion: { label: 'Indagación', color: '#F59E0B', bg: '#FEF3C7' },
      investigacion: { label: 'En Proceso', color: '#10B981', bg: '#D1FAE5' },
      juzgamiento: { label: 'Juzgamiento', color: '#EC4899', bg: '#FCE7F3' },
      finalizado: { label: 'Finalizado', color: '#64748B', bg: '#F1F5F9' }
    };
    return configs[estado] || { label: 'Desconocido', color: '#9CA3AF', bg: '#F3F4F6' };
  };

  const getTipoDocumentoConfig = (tipoId: string) => TIPOS_DOCUMENTO.find(t => t.id === tipoId) || TIPOS_DOCUMENTO[0];

  const formatearFechaHora = (fechaISO: string) => {
    const fecha = new Date(fechaISO);
    return {
      fecha: fecha.toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' }),
      hora: fecha.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
    };
  };

  const formatearFechaHojaControl = (fechaYYYYMMDD: string) => {
    if (!fechaYYYYMMDD || fechaYYYYMMDD.length !== 8) return fechaYYYYMMDD;
    const year = fechaYYYYMMDD.substring(0, 4);
    const month = fechaYYYYMMDD.substring(4, 6);
    const day = fechaYYYYMMDD.substring(6, 8);
    return `${day}/${month}/${year}`;
  };

  const formatearFechaApertura = (fechaISO?: string) => {
    if (!fechaISO) return '';
    const clean = fechaISO.split('T')[0];
    const parts = clean.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return fechaISO;
  };

  // ✅ Selección múltiple de expedientes
  const toggleSeleccionExpediente = (expedienteId: string) => {
    setExpedientesSeleccionados(prev => {
      const next = new Set(prev);
      if (next.has(expedienteId)) {
        next.delete(expedienteId);
      } else {
        next.add(expedienteId);
      }
      return next;
    });
  };

  const toggleSeleccionarTodos = () => {
    const idsVisibles = documentosPorExpediente.map(g => g.expedienteId);
    if (idsVisibles.length === 0) return;
    const todosSeleccionados = idsVisibles.every(id => expedientesSeleccionados.has(id));
    if (todosSeleccionados) {
      setExpedientesSeleccionados(prev => {
        const next = new Set(prev);
        idsVisibles.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setExpedientesSeleccionados(prev => {
        const next = new Set(prev);
        idsVisibles.forEach(id => next.add(id));
        return next;
      });
    }
  };

  // ✅ Obtener documentos de un expediente (bajo demanda si no fue precargado inicialmente)
  const obtenerDocumentosParaFuid = async (exp: ExpedienteElectronico): Promise<Documento[]> => {
    const precargados = documentos.filter(d => d.expedienteId === exp.id);
    if (precargados.length > 0 || exp.estado === 'radicada') {
      return precargados;
    }
    try {
      const docsResponse = await disciplinaryService.getDocumentosExpediente(exp.id);
      if (docsResponse?.documentos && Array.isArray(docsResponse.documentos)) {
        const filtrados = docsResponse.documentos.filter((doc: any) => {
          const estadoAuto = doc.metadatos?.estado;
          if (!estadoAuto) return true;
          return ['APROBADO', 'FIRMADO', 'NOTIFICADO'].includes(estadoAuto);
        });
        return filtrados.map((doc: any) => {
          const fechaBase = doc.fechaCarga
            ? new Date(doc.fechaCarga).toISOString().replace(/[-:]/g, '').split('T')[0]
            : '';
          const esAdjuntoNoticia = Boolean(doc.metadatos?.esAdjuntoNoticia || (doc.id && String(doc.id).startsWith('adj-noticia-')));
          const esAnexo = Boolean(doc.metadatos?.esAnexo || String(doc.tipo || '').toLowerCase() === 'anexo');
          return {
            id: doc.id,
            descripcionPrincipal: limpiarNombreArchivo(doc.nombre || doc.descripcion || 'Documento sin descripción'),
            tipologiaDocumental: doc.tipo || 'Documento',
            anexos: 'No aplica',
            fechaCreacion: fechaBase,
            fechaIncorporacion: fechaBase,
            paginaInicio: 1,
            paginaFinal: 1,
            formato: 'PDF',
            tamanoKB: doc.tamaño && doc.tamaño !== 'N/A' ? doc.tamaño : (doc.fileSize > 0 ? `${Math.max(1, Math.round(doc.fileSize / 1024))} KB` : '0 KB'),
            archivoAcceso: doc.archivoNombre || doc.nombre || 'documento.pdf',
            tipo: doc.tipo || 'informes',
            tipoNombre: doc.tipo || 'Documento',
            fechaSubida: doc.fechaCarga || '',
            subidoPor: doc.usuarioCarga || 'Sistema',
            expedienteId: exp.id,
            radicado: exp.radicado,
            fileSize: doc.fileSize,
            esAnexo,
            esAdjuntoNoticia,
            metadatos: doc.metadatos,
          } as Documento;
        });
      }
    } catch (err) {
      console.warn(`No se pudieron cargar documentos para FUID de ${exp.radicado}:`, err);
    }
    return precargados;
  };

  // ✅ Construir objeto DTO de FUID (EI-FO-003 v03) para un expediente
  const construirFuidItem = (exp: ExpedienteElectronico, docsOverride?: Documento[]) => {
    const docs = docsOverride ?? documentos.filter(d => d.expedienteId === exp.id);

    // Extraer fecha válida en formato AAAA/MM/DD para cada documento
    const extraerFechaAAAAMMDD = (d: Documento): string | null => {
      if (d.fechaCreacion && /^\d{8}$/.test(d.fechaCreacion)) {
        return `${d.fechaCreacion.substring(0, 4)}/${d.fechaCreacion.substring(4, 6)}/${d.fechaCreacion.substring(6, 8)}`;
      }
      if (d.fechaCreacion && /^\d{4}[/-]\d{2}[/-]\d{2}/.test(d.fechaCreacion)) {
        return d.fechaCreacion.split('T')[0].replace(/-/g, '/');
      }
      if (d.fechaSubida && /^\d{4}[/-]\d{2}[/-]\d{2}/.test(d.fechaSubida)) {
        return d.fechaSubida.split('T')[0].replace(/-/g, '/');
      }
      return null;
    };

    // Según Instructivo EI-FO-003 v03: fechas extremas corresponden al documento principal (sin anexos cuando hay principales)
    const docsPrincipales = docs.filter(d => !d.esAnexo && !d.metadatos?.esAnexo);
    const fuenteFechas = docsPrincipales.length > 0 ? docsPrincipales : docs;
    const fechasDocs = fuenteFechas
      .map(extraerFechaAAAAMMDD)
      .filter((f): f is string => Boolean(f))
      .sort();

    let totalBytes = 0;
    docs.forEach(d => {
      if (d.fileSize && typeof d.fileSize === 'number' && d.fileSize > 0) {
        totalBytes += d.fileSize;
      } else if (d.tamanoKB && d.tamanoKB !== 'N/A' && d.tamanoKB !== '0 KB') {
        const match = String(d.tamanoKB).trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(GB|MB|KB|BYTES|B)?/i);
        if (match) {
          const val = parseFloat(match[1]);
          const unit = (match[2] || 'KB').toUpperCase();
          if (unit === 'GB') totalBytes += Math.round(val * 1024 * 1024 * 1024);
          else if (unit === 'MB') totalBytes += Math.round(val * 1024 * 1024);
          else if (unit === 'KB') totalBytes += Math.round(val * 1024);
          else totalBytes += Math.round(val);
        }
      }
    });

    let fechaInicial = 'S.F.';
    let fechaFinal = 'S.F.';
    if (fechasDocs.length > 0) {
      fechaInicial = fechasDocs[0];
      fechaFinal = fechasDocs[fechasDocs.length - 1];
    } else if (exp.fechaInicio) {
      const fExp = exp.fechaInicio.split('T')[0].replace(/-/g, '/');
      fechaInicial = fExp || 'S.F.';
      fechaFinal = fExp || 'S.F.';
    }

    // Tamaño en MB o GB según instructivo oficial EI-FO-003 v03
    let tamanoStr = '0.00 MB';
    if (totalBytes > 0) {
      const mb = totalBytes / (1024 * 1024);
      if (mb >= 1024) {
        tamanoStr = `${(mb / 1024).toFixed(2)} GB`;
      } else if (mb < 0.01) {
        tamanoStr = '0.01 MB';
      } else {
        tamanoStr = `${mb.toFixed(2)} MB`;
      }
    }

    const estadoFuidMap: Record<ExpedienteElectronico['estado'], string> = {
      radicada: 'Radicada',
      valoracion: 'Valoración',
      indagacion: 'Indagación',
      investigacion: 'Investigación',
      juzgamiento: 'Juzgamiento',
      finalizado: 'Finalizado',
    };
    const estadoFuid = estadoFuidMap[exp.estado] || getEstadoConfig(exp.estado).label;
    const cerrado = exp.estado === 'finalizado';

    const codSerie = String((exp as any).codigoSerie || (exp as any).codigoCCDU || (exp as any).codigoSerieTVD || '250').trim();
    const nomSerie = String((exp as any).nombreSerie || (exp as any).serie || 'PROCESOS JURÍDICOS').trim();
    const codSubserie = String((exp as any).codigoSubserie || (codSerie === '1330' ? '60' : codSerie === '68' ? '22' : codSerie === '75' ? '01' : '05')).trim();
    const nomSubserie = String((exp as any).nombreSubserie || (exp as any).subserie || 'PROCESOS DISCIPLINARIOS').trim();

    const serieConNumero = !new RegExp(`^${codSerie.replace('.', '\\.')}\\s*[-–]`, 'i').test(nomSerie)
      ? `${codSerie} – ${nomSerie}`
      : nomSerie;

    const subserieConNumero = nomSubserie.toUpperCase() === 'N/A'
      ? 'N/A'
      : (!new RegExp(`^${codSubserie.replace('.', '\\.')}\\s*[-–]`, 'i').test(nomSubserie)
          ? `${codSubserie} – ${nomSubserie}`
          : nomSubserie);

    // Nombre de unidad documental descriptivo, respetando reserva disciplinaria y protección de datos
    const asuntoLimpio = String(exp.tipoProceso || '').trim();
    const nombreUnidadDocumental =
      asuntoLimpio && asuntoLimpio.toLowerCase() !== 'proceso disciplinario'
        ? `Expediente Disciplinario ${exp.radicado} – ${asuntoLimpio}`
        : `Expediente Disciplinario ${exp.radicado} – Proceso Disciplinario (${estadoFuid})`;

    return {
      radicado: exp.radicado,
      nombreUnidadDocumental,
      asunto: asuntoLimpio,
      // Descriptor de identificación: siempre el consecutivo/identificador del proceso (ej. P-051-2026)
      descriptorIdentificacion: exp.radicado,
      // Fechas extremas reales (AAAA/MM/DD o "S.F."), incluso para expedientes abiertos
      fechaExtremaInicial: fechaInicial,
      fechaExtremaFinal: fechaFinal,
      cerrado,
      codigoIdentificacionExpediente: (exp as any).codigoIdentificacionExpediente,
      codigoDependencia: (exp as any).codigoDependencia,
      codigoCCDU: codSerie,
      codigoSerieTVD: codSerie,
      codigoSerie: codSerie,
      nombreSerie: nomSerie,
      serie: serieConNumero,
      codigoSubserie: codSubserie,
      nombreSubserie: nomSubserie,
      subserie: subserieConNumero,
      trdVersion: (exp as any).trdVersion,
      fechaHechos: (exp as any).fechaHechos,
      cantidadDocumentos: docs.length,
      tamanoDocumentos: tamanoStr,
      tamanoBytes: totalBytes,
      estado: estadoFuid,
      notas: `Estado: ${estadoFuid}`,
      ubicacion: typeof window !== 'undefined'
        ? `${window.location.origin}/control-disciplinario/expedientes?radicado=${encodeURIComponent(exp.radicado)}`
        : '',
    };
  };

  // ✅ Exportar FUID individual (EI-FO-003 v03)
  const handleExportarFuidIndividual = async (exp: ExpedienteElectronico) => {
    try {
      toast.info(`Generando FUID para ${exp.radicado}...`, { id: 'fuid-export' });
      const docsExp = await obtenerDocumentosParaFuid(exp);
      const item = construirFuidItem(exp, docsExp);
      const filename = `${fechaPrefijoFuid()}_FUID_${exp.radicado}.xlsx`;

      await disciplinaryService.descargarFuidIndividual(
        exp.id,
        item,
        construirFuidHeader(),
        filename,
      );
      toast.success('FUID exportado exitosamente', { id: 'fuid-export', description: filename });
    } catch (error: any) {
      console.error('Error exportando FUID individual:', error);
      toast.error('Error al exportar FUID', { id: 'fuid-export', description: error.message });
    }
  };

  // ✅ Exportar todos los FUID según filtro (EI-FO-003 v03)
  const handleExportarTodosFuid = async () => {
    if (documentosPorExpediente.length === 0) {
      toast.warning('No hay expedientes para exportar con el filtro actual');
      return;
    }
    try {
      toast.info(`Generando FUID con ${documentosPorExpediente.length} expediente(s)...`, { id: 'fuid-batch' });
      const items = await Promise.all(
        documentosPorExpediente.map(async (g) => {
          const docsExp = await obtenerDocumentosParaFuid(g.expediente);
          return construirFuidItem(g.expediente, docsExp);
        }),
      );
      const filename = `${fechaPrefijoFuid()}_FUID.xlsx`;

      await disciplinaryService.descargarFuidLote(
        items,
        construirFuidHeader(),
        filename,
      );
      toast.success(`FUID de ${items.length} expediente(s) exportado`, { id: 'fuid-batch', description: filename });
    } catch (error: any) {
      console.error('Error exportando todos los FUID:', error);
      toast.error('Error al exportar todos los FUID', { id: 'fuid-batch', description: error.message });
    }
  };

  const construirFuidHeader = () => {
    const currentUser = authService.getCurrentUser();
    return {
      elaboradoPor: (currentUser as any)?.nombre || (currentUser as any)?.fullName || (currentUser as any)?.name || 'FUNCIONARIO OCID',
      cargoElaboradoPor: (currentUser as any)?.cargo || 'PROFESIONAL UNIVERSITARIO',
    };
  };

  const fechaPrefijoFuid = () => {
    const hoy = new Date();
    return `${hoy.getFullYear()}${String(hoy.getMonth() + 1).padStart(2, '0')}${String(hoy.getDate()).padStart(2, '0')}`;
  };

  // ✅ Compartir FUID individual (envía el archivo FUID EI-FO-003 v03, no el Índice Electrónico)
  const handleCompartirFuidIndividual = async (exp: ExpedienteElectronico) => {
    const docsExp = await obtenerDocumentosParaFuid(exp);
    setFuidParaCompartir({
      items: [construirFuidItem(exp, docsExp)],
      header: construirFuidHeader(),
      filename: `${fechaPrefijoFuid()}_FUID_${exp.radicado}.xlsx`,
    });
  };

  // ✅ Compartir FUID de los expedientes seleccionados
  const handleCompartirSeleccionados = async () => {
    const seleccionados = documentosPorExpediente.filter(g => expedientesSeleccionados.has(g.expedienteId));
    if (seleccionados.length === 0) {
      toast.warning('Seleccione al menos un expediente');
      return;
    }
    const items = await Promise.all(
      seleccionados.map(async (g) => {
        const docsExp = await obtenerDocumentosParaFuid(g.expediente);
        return construirFuidItem(g.expediente, docsExp);
      }),
    );
    setFuidParaCompartir({
      items,
      header: construirFuidHeader(),
      filename: `${fechaPrefijoFuid()}_FUID.xlsx`,
    });
  };

  const handleSubirDocumento = (tipoId: string) => {
    if (!authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_PROCESOS_FILES_UPLOAD)) {
      toast.error('No tiene permisos para subir documentos');
      return;
    }
    setTipoDocumentoSeleccionado(tipoId);
    setShowModalSubirDocumento(true);
  };

  // ✅ NUEVO: Abrir el modal de carga apuntando a un expediente concreto (vista cronológica)
  const handleAbrirSubirDocumento = (expediente: ExpedienteElectronico) => {
    if (!authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_PROCESOS_FILES_UPLOAD)) {
      toast.error('No tiene permisos para subir documentos');
      return;
    }
    setExpedienteParaSubir(expediente);
    setShowModalSubirDocumento(true);
  };

  // ✅ Handler para confirmar documentos cargados desde el ModalSubirDocumento
  const handleConfirmarDocumentos = async (documentos: { archivo: File; etapaAsociada: string; tipoDocumento: string; descripcion: string }[]) => {
    const expedienteDestino = expedienteParaSubir;
    setShowModalSubirDocumento(false);

    if (!expedienteDestino) {
      setExpedienteParaSubir(null);
      return;
    }

    try {
      for (const doc of documentos) {
        await disciplinaryService.uploadDocumento(
          expedienteDestino.id,
          doc.archivo,
          doc.tipoDocumento,
          doc.descripcion,
          undefined,
          doc.etapaAsociada,
        );
      }
      await cargarDatos();
    } catch (error) {
      console.error('Error al subir documentos al expediente:', error);
      toast.error('No se pudieron subir uno o más documentos', {
        description: `Expediente ${expedienteDestino.radicado}`
      });
    } finally {
      setExpedienteParaSubir(null);
    }
  };

  const handleVerHojaControl = (doc: Documento) => {
    if (!authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_EXPEDIENTE_ELECTRONICO_VIEW_HOJA_CONTROL)) {
      toast.error('No tiene permisos para ver la hoja de control');
      return;
    }
    setDocumentoHojaControl(doc);
    setShowModalHojaControl(true);
  };

  /**
   * ✅ GENERAR PDF DE HOJA DE CONTROL CON DISEÑO CORPORATIVO ESAP
   */
  const generarPDFHojaControl = (doc: Documento) => {
    if (!authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_EXPEDIENTE_ELECTRONICO_DOWNLOAD_HOJA_CONTROL)) {
      toast.error('No tiene permisos para descargar la hoja de control');
      return;
    }
    const pdf = new jsPDF();
    const expediente = expedientes.find(e => e.id === doc.expedienteId);
    
    // Colores corporativos ESAP
    const azulESAP = [0, 61, 165]; // #003DA5
    const azulClaro = [41, 98, 255]; // #2962FF
    const gris = [107, 114, 128];
    
    // ✅ ENCABEZADO CORPORATIVO
    pdf.setFillColor(...azulESAP);
    pdf.rect(0, 0, 210, 35, 'F');
    
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(20);
    pdf.setFont('helvetica', 'bold');
    pdf.text('ESCUELA SUPERIOR DE ADMINISTRACIÓN PÚBLICA', 105, 12, { align: 'center' });
    
    pdf.setFontSize(14);
    pdf.text('Control Interno Disciplinario', 105, 20, { align: 'center' });
    
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'normal');
    pdf.text('HOJA DE CONTROL - ÍNDICE ELECTRÓNICO', 105, 28, { align: 'center' });
    
    // ✅ INFORMACIÓN DEL EXPEDIENTE
    let y = 45;
    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(10);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`Expediente: ${doc.radicado}`, 20, y);
    if (expediente) {
      pdf.setFont('helvetica', 'normal');
      pdf.text(`NED: ${expediente.nombreDisciplinado}`, 20, y + 6);
      pdf.text(`Tipo de Proceso: ${expediente.tipoProceso}`, 20, y + 12);
    }
    
    y += 25;
    
    // ✅ LÍNEA SEPARADORA
    pdf.setDrawColor(...azulClaro);
    pdf.setLineWidth(0.5);
    pdf.line(20, y, 190, y);
    
    y += 10;
    
    // ✅ CAMPOS DE LA HOJA DE CONTROL (10 CAMPOS)
    const campos = [
      { num: 1, label: 'DESCRIPCIÓN DEL DOCUMENTO PRINCIPAL', value: doc.descripcionPrincipal },
      { num: 2, label: 'TIPOLOGÍA DOCUMENTAL', value: doc.tipologiaDocumental },
      { num: 3, label: 'ANEXOS DEL DOCUMENTO PRINCIPAL', value: doc.anexos },
      { num: 4, label: 'FECHA DE CREACIÓN DEL DOCUMENTO', value: formatearFechaHojaControl(doc.fechaCreacion) },
      { num: 5, label: 'FECHA DE INCORPORACIÓN AL EXPEDIENTE', value: formatearFechaHojaControl(doc.fechaIncorporacion) },
      { num: 6, label: 'IMAGEN / PÁGINA DE INICIO', value: doc.paginaInicio.toString() },
      { num: 7, label: 'IMAGEN / PÁGINA FINAL', value: doc.paginaFinal.toString() },
      { num: 8, label: 'FORMATO', value: doc.formato },
      { num: 9, label: 'TAMAÑO EN KILOBYTES', value: doc.tamanoKB },
      { num: 10, label: 'ACCESO', value: doc.archivoAcceso }
    ];
    
    campos.forEach((campo, index) => {
      // Encabezado del campo
      pdf.setFillColor(240, 240, 240);
      pdf.rect(20, y, 170, 8, 'F');
      
      pdf.setTextColor(...azulESAP);
      pdf.setFontSize(9);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`${campo.num}. ${campo.label}:`, 22, y + 5);
      
      // Valor del campo
      y += 10;
      pdf.setTextColor(0, 0, 0);
      pdf.setFont('helvetica', 'normal');
      
      // Manejo de texto largo
      const maxWidth = 170;
      const lines = pdf.splitTextToSize(campo.value, maxWidth);
      lines.forEach((line: string, lineIndex: number) => {
        if (y > 270) {
          pdf.addPage();
          y = 20;
        }
        pdf.text(line, 22, y + (lineIndex * 5));
      });
      
      y += (lines.length * 5) + 5;
      
      // Línea separadora
      if (index < campos.length - 1) {
        pdf.setDrawColor(220, 220, 220);
        pdf.setLineWidth(0.3);
        pdf.line(20, y, 190, y);
        y += 5;
      }
    });
    
    // ✅ PIE DE PÁGINA
    const totalPages = pdf.internal.pages.length - 1;
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setFontSize(8);
      pdf.setTextColor(...gris);
      pdf.setFont('helvetica', 'normal');
      
      const footerY = 285;
      pdf.text(`Generado el ${new Date().toLocaleDateString('es-CO')} a las ${new Date().toLocaleTimeString('es-CO')}`, 20, footerY);
      pdf.text(`Página ${i} de ${totalPages}`, 190, footerY, { align: 'right' });
      
      pdf.setDrawColor(...gris);
      pdf.setLineWidth(0.3);
      pdf.line(20, footerY - 3, 190, footerY - 3);
    }
    
    // ✅ DESCARGAR PDF
    const nombreArchivo = `HojaControl_${doc.radicado}_${doc.archivoAcceso.replace('.pdf', '')}.pdf`;
    pdf.save(nombreArchivo);
  };

  /**
   * ✅ EXPORTAR ÍNDICE COMPLETO DEL EXPEDIENTE
   */
  const exportarIndiceExpediente = (expedienteId: string) => {
    if (!authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_EXPEDIENTE_ELECTRONICO_DOWNLOAD_DOC)) {
      toast.error('No tiene permisos para descargar el índice del expediente');
      return;
    }
    const expediente = expedientes.find(e => e.id === expedienteId);
    if (!expediente) return;
    
    const docsExpediente = documentos.filter(d => d.expedienteId === expedienteId)
      .sort((a, b) => new Date(a.fechaSubida).getTime() - new Date(b.fechaSubida).getTime());
    
    const pdf = new jsPDF();
    const azulESAP = [0, 61, 165];
    const azulClaro = [41, 98, 255];
    const gris = [107, 114, 128];
    
    // ENCABEZADO
    pdf.setFillColor(...azulESAP);
    pdf.rect(0, 0, 210, 35, 'F');
    
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(20);
    pdf.setFont('helvetica', 'bold');
    pdf.text('ESCUELA SUPERIOR DE ADMINISTRACIÓN PÚBLICA', 105, 12, { align: 'center' });
    pdf.setFontSize(14);
    pdf.text('Control Interno Disciplinario', 105, 20, { align: 'center' });
    pdf.setFontSize(12);
    pdf.text('ÍNDICE ELECTRÓNICO COMPLETO DEL EXPEDIENTE', 105, 28, { align: 'center' });
    
    // INFORMACIÓN DEL EXPEDIENTE
    let y = 45;
    pdf.setTextColor(0, 0, 0);
    pdf.setFontSize(11);
    pdf.setFont('helvetica', 'bold');
    pdf.text(`Expediente: ${expediente.radicado}`, 20, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text(`NED: ${expediente.nombreDisciplinado}`, 20, y + 6);
    pdf.text(`Tipo de Proceso: ${expediente.tipoProceso}`, 20, y + 12);
    pdf.text(`Total de Documentos: ${docsExpediente.length}`, 20, y + 18);
    
    y += 30;
    pdf.setDrawColor(...azulClaro);
    pdf.setLineWidth(0.5);
    pdf.line(20, y, 190, y);
    y += 10;
    
    // TABLA DE DOCUMENTOS
    docsExpediente.forEach((doc, index) => {
      if (y > 250) {
        pdf.addPage();
        y = 20;
      }
      
      // Número de documento
      pdf.setFillColor(240, 248, 255);
      pdf.rect(20, y, 170, 8, 'F');
      pdf.setTextColor(...azulESAP);
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`DOCUMENTO ${index + 1}`, 22, y + 5);
      
      y += 10;
      pdf.setTextColor(0, 0, 0);
      pdf.setFontSize(8);
      pdf.setFont('helvetica', 'normal');
      
      const info = [
        `Descripción: ${doc.descripcionPrincipal}`,
        `Tipología: ${doc.tipologiaDocumental}`,
        `Fecha Creación: ${formatearFechaHojaControl(doc.fechaCreacion)} | Incorporación: ${formatearFechaHojaControl(doc.fechaIncorporacion)}`,
        `Páginas: ${doc.paginaInicio} - ${doc.paginaFinal} | Formato: ${doc.formato} | Tamaño: ${doc.tamanoKB}`,
        `Archivo: ${doc.archivoAcceso}`
      ];
      
      info.forEach((linea, idx) => {
        const lines = pdf.splitTextToSize(linea, 165);
        lines.forEach((line: string) => {
          pdf.text(line, 22, y);
          y += 4;
        });
      });
      
      y += 3;
      pdf.setDrawColor(220, 220, 220);
      pdf.setLineWidth(0.2);
      pdf.line(20, y, 190, y);
      y += 5;
    });
    
    // PIE DE PÁGINA
    const totalPages = pdf.internal.pages.length - 1;
    for (let i = 1; i <= totalPages; i++) {
      pdf.setPage(i);
      pdf.setFontSize(8);
      pdf.setTextColor(...gris);
      const footerY = 285;
      pdf.text(`Generado el ${new Date().toLocaleDateString('es-CO')}`, 20, footerY);
      pdf.text(`Página ${i} de ${totalPages}`, 190, footerY, { align: 'right' });
      pdf.setDrawColor(...gris);
      pdf.setLineWidth(0.3);
      pdf.line(20, footerY - 3, 190, footerY - 3);
    }
    
    pdf.save(`IndiceElectronico_${expediente.radicado}.pdf`);
  };

  const getDocumentDownloadUrl = (d: Documento): string => {
    let downloadUrl = '';
    const fullFilename = (d.archivoAcceso || (d as any).archivoNombre || (d as any).nombre || '').trim();

    // ✅ 0. Si tiene una URL externa absoluta, usarla directamente
    if (d.urlExterna && /^https?:\/\//i.test(d.urlExterna)) {
      return d.urlExterna;
    }
    // ✅ 1. Si ya viene una URL absoluta (http/https), usarla directamente
    if (d.downloadUrl && /^https?:\/\//i.test(d.downloadUrl)) {
      downloadUrl = d.downloadUrl;
    }
    // ✅ 2. Si es una ruta física de archivos /files/... (adjuntos de noticia o guardados físicamente)
    else if (d.downloadUrl && d.downloadUrl.startsWith('/files/')) {
      downloadUrl = disciplinaryService.getAbsoluteFileUrl(d.downloadUrl);
    }
    // ✅ 3. Si es un auto procesal /disciplinary-autos/... (descarga/visualización de auto)
    else if (d.downloadUrl && d.downloadUrl.startsWith('/disciplinary-autos/')) {
      downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? d.downloadUrl : `/api/v1${d.downloadUrl}`);
    }
    // ✅ 4. Si ya incluye el prefijo de servicio /control-disciplinario/...
    else if (d.downloadUrl && d.downloadUrl.startsWith('/control-disciplinario/')) {
      const cleanPath = d.downloadUrl.replace(/^\/control-disciplinario(\/api\/v1)?/, '');
      downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? cleanPath : `/api/v1${cleanPath}`);
    }
    // ✅ 5. Si tiene expedienteId e id de documento (documentos de proceso / evidencias)
    else if (d.expedienteId && d.id) {
      const restPath = `/disciplinary-processes/${d.expedienteId}/documents/${d.id}/download?view=true`;
      downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? restPath : `/api/v1${restPath}`);
    }
    // ✅ 6. Si d.downloadUrl viene como otra ruta relativa
    else if (d.downloadUrl) {
      downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? d.downloadUrl : `/api/v1${d.downloadUrl}`);
    }
    // ✅ 7. Fallback únicamente si no existe ninguna URL de descarga previa
    else if (fullFilename && !/^https?:\/\//i.test(fullFilename)) {
      downloadUrl = disciplinaryService.getAbsoluteFileUrl(`/files/${encodeURIComponent(fullFilename)}`);
    } else if (fullFilename) {
      downloadUrl = fullFilename;
    }

    // Garantizar URL absoluta (http/https) cuando buildApiUrl devuelve ruta relativa
    if (downloadUrl && downloadUrl.startsWith('/') && typeof window !== 'undefined' && window.location?.origin) {
      downloadUrl = `${window.location.origin}${downloadUrl}`;
    }

    if (downloadUrl && typeof window !== 'undefined') {
      const token = authService.getToken?.() || localStorage.getItem('token') || '';
      if (token && !downloadUrl.includes('token=')) {
        downloadUrl += (downloadUrl.includes('?') ? '&' : '?') + `token=${encodeURIComponent(token)}`;
      }
    }
    return downloadUrl;
  };

  /**
   * ✅ GENERAR EXCEL DE HOJA DE CONTROL INDIVIDUAL CON DISEÑO CORPORATIVO ESAP
   */
  const generarExcelHojaControl = (doc: Documento) => {
    const expediente = expedientes.find(e => e.id === doc.expedienteId);
    const linkAcceso = getDocumentDownloadUrl(doc) || doc.archivoAcceso;
    
    // Crear libro de Excel
    const wb = XLSX.utils.book_new();
    
    // Datos para la hoja
    const datosHoja: any[][] = [
      // ENCABEZADO CORPORATIVO
      ['ESCUELA SUPERIOR DE ADMINISTRACIÓN PÚBLICA - ESAP'],
      ['CONTROL INTERNO DISCIPLINARIO'],
      ['HOJA DE CONTROL - ÍNDICE ELECTRÓNICO'],
      [],
      // INFORMACIÓN DEL EXPEDIENTE
      ['INFORMACIÓN DEL EXPEDIENTE'],
      ['Expediente:', doc.radicado],
      expediente ? ['NED:', expediente.nombreDisciplinado] : [],
      expediente ? ['Tipo de Proceso:', expediente.tipoProceso] : [],
      expediente ? ['Responsable:', expediente.responsable] : [],
      [],
      // HOJA DE CONTROL - 10 CAMPOS
      ['HOJA DE CONTROL DEL DOCUMENTO'],
      [],
      ['CAMPO', 'VALOR'],
      ['1. DESCRIPCIÓN DEL DOCUMENTO PRINCIPAL', doc.descripcionPrincipal],
      ['2. TIPOLOGÍA DOCUMENTAL', doc.tipologiaDocumental],
      ['3. ANEXOS DEL DOCUMENTO PRINCIPAL', doc.anexos],
      ['4. FECHA DE CREACIÓN DEL DOCUMENTO', formatearFechaHojaControl(doc.fechaCreacion)],
      ['5. FECHA DE INCORPORACIÓN AL EXPEDIENTE', formatearFechaHojaControl(doc.fechaIncorporacion)],
      ['6. IMAGEN / PÁGINA DE INICIO', doc.paginaInicio.toString()],
      ['7. IMAGEN / PÁGINA FINAL', doc.paginaFinal.toString()],
      ['8. FORMATO', doc.formato],
      ['9. TAMAÑO EN KILOBYTES', doc.tamanoKB],
      ['10. ACCESO', linkAcceso],
      [],
      ['Generado el:', new Date().toLocaleDateString('es-CO') + ' ' + new Date().toLocaleTimeString('es-CO')],
    ];
    
    // Crear hoja de cálculo
    const ws = XLSX.utils.aoa_to_sheet(datosHoja);
    
    // Ajustar ancho de columnas
    ws['!cols'] = [
      { wch: 45 },  // Columna A (Campo)
      { wch: 80 }   // Columna B (Valor)
    ];
    
    // Agregar hoja al libro
    XLSX.utils.book_append_sheet(wb, ws, 'Hoja de Control');
    
    // Descargar archivo
    const nombreArchivo = `HojaControl_${doc.radicado}_${doc.archivoAcceso.replace('.pdf', '')}.xlsx`;
    XLSX.writeFile(wb, nombreArchivo);
  };

  /**
   * ✅ EXPORTAR ÍNDICE ELECTRÓNICO DEL EXPEDIENTE EN EL FORMATO OFICIAL EI-FO-020 v01
   */
  const exportarIndiceExpedienteExcel = async (expedienteId: string) => {
    if (!authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_EXPEDIENTE_ELECTRONICO_DOWNLOAD_DOC)) {
      toast.error('No tiene permisos para descargar el índice del expediente');
      return;
    }
    const expediente = expedientes.find(e => e.id === expedienteId);
    if (!expediente) return;

    let docsExpediente = documentos
      .filter(d => d.expedienteId === expedienteId)
      .sort((a, b) => new Date(a.fechaSubida).getTime() - new Date(b.fechaSubida).getTime());

    // Si el expediente no estaba en los primeros 10 precargados, consultar sus documentos bajo demanda
    if (docsExpediente.length === 0 && expediente.estado !== 'radicada') {
      try {
        const docsResponse = await disciplinaryService.getDocumentosExpediente(expedienteId);
        if (docsResponse?.documentos && Array.isArray(docsResponse.documentos)) {
          const filtrados = docsResponse.documentos.filter((doc: any) => {
            const estadoAuto = doc.metadatos?.estado;
            if (!estadoAuto) return true;
            return ['APROBADO', 'FIRMADO', 'NOTIFICADO'].includes(estadoAuto);
          });
          docsExpediente = filtrados
            .map((doc: any) => {
              const descPrincipal = limpiarNombreArchivo(doc.nombre || doc.descripcion || 'Documento sin descripción');
              const esAdjuntoNoticia = Boolean(doc.metadatos?.esAdjuntoNoticia || (doc.id && String(doc.id).startsWith('adj-noticia-')));
              const esAnexo = Boolean(doc.metadatos?.esAnexo || String(doc.tipo || '').toLowerCase() === 'anexo');
              const tipologiaNorm = normalizarTipologiaDocumentalUi(
                doc.tipo,
                `${descPrincipal} ${doc.descripcion || ''} ${doc.archivoNombre || ''}`,
                {
                  esAutoDigital: doc.metadatos?.esAutoDigital,
                  tipoAuto: doc.metadatos?.tipoAuto,
                  esAdjuntoNoticia,
                  esAnexo,
                }
              );
              const fechaBase = doc.fechaCarga
                ? new Date(doc.fechaCarga).toISOString().replace(/[-:]/g, '').split('T')[0]
                : new Date().toISOString().replace(/[-:]/g, '').split('T')[0];
              const parsedSizeNum = doc.tamaño ? parseInt(String(doc.tamaño).replace(/[^0-9]/g, ''), 10) : NaN;
              const pagFin = !isNaN(parsedSizeNum) && parsedSizeNum > 0 ? Math.max(1, Math.ceil(parsedSizeNum / 50)) : 1;
              return {
                id: doc.id,
                descripcionPrincipal: descPrincipal,
                descripcionDetallada: doc.descripcion || '',
                tipologiaDocumental: tipologiaNorm,
                anexos: doc.metadatos?.rejectionDocumentName ? doc.metadatos.rejectionDocumentName : 'No aplica',
                fechaCreacion: fechaBase,
                fechaIncorporacion: fechaBase,
                paginaInicio: 1,
                paginaFinal: pagFin,
                formato: (() => {
                  const nombre = doc.archivoNombre || doc.nombre || '';
                  const ext = nombre.includes('.') ? nombre.split('.').pop()?.toUpperCase() : null;
                  if (ext && ext.length <= 5) return ext;
                  return 'PDF';
                })(),
                tamanoKB: doc.tamaño && doc.tamaño !== 'N/A' ? doc.tamaño : (doc.fileSize > 0 ? `${Math.max(1, Math.round(doc.fileSize / 1024))} KB` : '0 KB'),
                archivoAcceso: doc.archivoNombre || doc.nombre || 'documento.pdf',
                tipo: doc.tipo || 'informes',
                tipoNombre: tipologiaNorm,
                fechaSubida: doc.fechaCarga || new Date().toISOString(),
                subidoPor: doc.usuarioCarga || 'Sistema',
                expedienteId,
                radicado: expediente.radicado,
                downloadUrl: doc.downloadUrl,
                urlExterna: doc.urlExterna || null,
                etapa: doc.etapa || '',
                esAnexo,
                esAdjuntoNoticia,
                processId: doc.processId,
                fileType: doc.fileType,
                fileSize: doc.fileSize,
                metadatos: doc.metadatos,
              } as Documento;
            })
            .sort((a: Documento, b: Documento) => new Date(a.fechaSubida).getTime() - new Date(b.fechaSubida).getTime());
        }
      } catch (fetchErr) {
        console.warn(`No se pudieron cargar documentos bajo demanda para ${expedienteId}:`, fetchErr);
      }
    }

    try {
      await disciplinaryService.descargarIndiceElectronico(
        expedienteId,
        {
          radicado: expediente.radicado,
          numeroExpediente: expediente.radicado,
          codigoIdentificacionExpediente: (expediente as any).codigoIdentificacionExpediente,
          codigoDependencia: (expediente as any).codigoDependencia,
          nombreDependencia: (expediente as any).nombreDependencia,
          codigoSerie: (expediente as any).codigoSerie,
          nombreSerie: (expediente as any).nombreSerie,
          serie: (expediente as any).serie,
          codigoSubserie: (expediente as any).codigoSubserie,
          nombreSubserie: (expediente as any).nombreSubserie,
          subserie: (expediente as any).subserie,
          tieneSubserie: (expediente as any).tieneSubserie,
          trdVersion: (expediente as any).trdVersion,
          fechaHechos: (expediente as any).fechaHechos,
          fechaRadicacion: (expediente as any).fechaInicio,
          asunto: expediente.tipoProceso,
          responsable: expediente.responsable,
          estado: expediente.estado,
        },
        docsExpediente.map(doc => ({
          id: doc.id,
          descripcionPrincipal: limpiarNombreArchivo(doc.descripcionPrincipal),
          descripcionDetallada: doc.descripcionDetallada,
          tipologiaDocumental: doc.tipologiaDocumental,
          anexos: doc.anexos,
          esAnexo: doc.esAnexo,
          esAdjuntoNoticia: doc.esAdjuntoNoticia,
          etapa: doc.etapa,
          fechaCreacion: formatearFechaHojaControl(doc.fechaCreacion),
          fechaIncorporacion: formatearFechaHojaControl(doc.fechaIncorporacion),
          paginaInicio: doc.paginaInicio,
          paginaFinal: doc.paginaFinal,
          formato: doc.formato,
          tamanoKB: doc.tamanoKB,
          fileSize: doc.fileSize,
          archivoAcceso: doc.archivoAcceso || (doc as any).archivoNombre || (doc as any).nombre || 'documento.pdf',
          urlAcceso: getDocumentDownloadUrl(doc),
          metadatos: doc.metadatos,
        })),
        `IndiceElectronico_${expediente.radicado}.xlsx`,
      );
    } catch (error) {
      console.error('Error al descargar el Índice Electrónico:', error);
      toast.error('No se pudo generar el Índice Electrónico', {
        description: expediente.radicado,
      });
    }
  };

  // ✅ HELPER: Detectar tipo de archivo por extensión
  const getFileType = (filename: string): 'pdf' | 'video' | 'audio' | 'image' | 'document' | 'spreadsheet' | 'html' | 'other' => {
    if (!filename) return 'other';
    const ext = filename.toLowerCase().split('.').pop() || '';
    if (ext === 'pdf') return 'pdf';
    if (['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext)) return 'video';
    if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return 'audio';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext)) return 'image';
    if (['doc', 'docx', 'odt', 'txt', 'rtf'].includes(ext)) return 'document';
    if (['xlsx', 'xls', 'csv', 'ods'].includes(ext)) return 'spreadsheet';
    if (['html', 'htm'].includes(ext)) return 'html';
    return 'other';
  };

  // ✅ HELPER: Obtener color según tipo de archivo
  const getFileTypeColor = (filename: string): string => {
    const type = getFileType(filename);
    const colors: Record<string, string> = {
      pdf: '#EF4444',     // Rojo
      video: '#8B5CF6',   // Morado
      audio: '#EC4899',   // Rosa
      image: '#10B981',   // Verde
      document: '#3B82F6', // Azul
      spreadsheet: '#F59E0B', // Amarillo
      html: '#06B6D4',    // Cyan
      other: '#6B7280'    // Gris
    };
    return colors[type] || colors.other;
  };

  // ✅ HELPER: Obtener nombre para mostrar según tipo de archivo
  const getFileTypeDisplayName = (filename: string): string => {
    const type = getFileType(filename);
    const names: Record<string, string> = {
      pdf: 'PDF',
      video: 'Video',
      audio: 'Audio',
      image: 'Imagen',
      document: 'Documento',
      spreadsheet: 'Hoja de Cálculo',
      html: 'HTML',
      other: 'Archivo'
    };
    return names[type] || names.other;
  };

// ✅ HELPER: Abrir archivo según su tipo - abre el modal con visor
   const abrirArchivo = async (doc: Documento) => {
     setDocumentoParaVer(doc);
     setCargandoDocumento(true);
     setShowModalVisor(true);
     
     try {
       let downloadUrl: string;
       // Según el origen del documento, doc.downloadUrl llega en 3 formas distintas:
       // - /files/... (adjuntos de noticia): usar getAbsoluteFileUrl
       // - /disciplinary-autos/... (autos aprobados sin archivo físico, solo HTML): pasar la ruta tal cual
       // - ruta de API de disciplinary-processes/.../documents/.../download (documentos agregados al proceso): reconstruir desde expedienteId/id
       if (doc.downloadUrl && doc.downloadUrl.startsWith('/files/')) {
         downloadUrl = disciplinaryService.getAbsoluteFileUrl(doc.downloadUrl);
       } else if (doc.downloadUrl && doc.downloadUrl.startsWith('/disciplinary-autos/')) {
         downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? doc.downloadUrl : `/api/v1${doc.downloadUrl}`);
       } else {
         const restPath = `/disciplinary-processes/${doc.expedienteId}/documents/${doc.id}/download?view=true`;
         downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? restPath : `/api/v1${restPath}`);
       }
       const response = await fetch(downloadUrl, {
         method: 'GET',
         credentials: 'include',
       });
      
      if (!response.ok) {
        throw new Error(`Error ${response.status}: ${response.statusText}`);
      }
      
      const blob = await response.blob();

      // Check if it's a DOCX file and convert to HTML for display
      if (blob.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
        const arrayBuffer = await blob.arrayBuffer();
        try {
          const result = await mammoth.convertToHtml({ arrayBuffer });
          const htmlContent = result.value;
          const docxHtml = `
            <div style="font-family: Arial, sans-serif; padding: 20px; background: white; min-height: 100vh;">
              <style>
                .docx-content { max-width: 800px; margin: 0 auto; }
                .docx-content p { margin-bottom: 10px; line-height: 1.5; }
                .docx-content h1, .docx-content h2, .docx-content h3 { margin-top: 20px; margin-bottom: 10px; }
                .docx-content ul, .docx-content ol { margin-left: 20px; }
                .docx-content table { border-collapse: collapse; width: 100%; margin: 10px 0; }
                .docx-content td, .docx-content th { border: 1px solid #ddd; padding: 8px; }
                .docx-content th { background-color: #f5f5f5; }
              </style>
              <div class="docx-content">
                ${htmlContent}
              </div>
            </div>
          `;
          const htmlBlob = new Blob([docxHtml], { type: 'text/html' });
          const url = window.URL.createObjectURL(htmlBlob);
          setDocumentoUrl(url);
          setEsDocumentoConvertido(true);
        } catch (conversionError) {
          console.error('Error converting DOCX to HTML:', conversionError);
          // Fallback to original blob
          const url = window.URL.createObjectURL(blob);
          setDocumentoUrl(url);
          setEsDocumentoConvertido(false);
        }
      } else {
        const url = window.URL.createObjectURL(blob);
        setDocumentoUrl(url);
        setEsDocumentoConvertido(false);
      }
      
      toast.info(`Abriendo ${getFileTypeDisplayName(doc.archivoAcceso)}...`);
    } catch (error: any) {
      console.error('Error al cargar documento:', error);
      toast.error('Error al cargar documento', {
        description: error.message || 'No se pudo cargar el documento'
      });
    } finally {
      setCargandoDocumento(false);
    }
  };

// ✅ HELPER: Descargar documento según su tipo
   const descargarDocumento = async (doc: Documento) => {
     try {
       toast.loading('Descargando documento...', { id: 'download' });

       let downloadUrl: string;
       // Según el origen del documento, doc.downloadUrl llega en 3 formas distintas:
       // - /files/... (adjuntos de noticia): usar getAbsoluteFileUrl
       // - /disciplinary-autos/... (autos aprobados sin archivo físico, solo HTML): pasar la ruta tal cual
       // - ruta de API de disciplinary-processes/.../documents/.../download (documentos agregados al proceso): reconstruir desde expedienteId/id
       if (doc.downloadUrl && doc.downloadUrl.startsWith('/files/')) {
         downloadUrl = disciplinaryService.getAbsoluteFileUrl(doc.downloadUrl);
       } else if (doc.downloadUrl && doc.downloadUrl.startsWith('/disciplinary-autos/')) {
         downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? doc.downloadUrl : `/api/v1${doc.downloadUrl}`);
       } else {
         const restPath = `/disciplinary-processes/${doc.expedienteId}/documents/${doc.id}/download`;
         downloadUrl = buildApiUrl('control-disciplinario', API_MODE === 'direct' ? restPath : `/api/v1${restPath}`);
       }
       const response = await fetch(downloadUrl, {
         method: 'GET',
         credentials: 'include',
       });
      
      if (!response.ok) {
        throw new Error(`Error ${response.status}: ${response.statusText}`);
      }
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = doc.archivoAcceso;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      toast.success('Descarga completada', {
        id: 'download',
        description: doc.archivoAcceso
      });
    } catch (error: any) {
      console.error('Error al descargar:', error);
      toast.error('Error al descargar', {
        id: 'download',
        description: error.message || 'No se pudo descargar el documento'
      });
    }
  };

  const confirmarEliminarDocumento = async () => {
    if (!documentoParaEliminar) return;
    setEliminandoDocumento(true);
    try {
      await disciplinaryService.deleteDocumento(documentoParaEliminar.expedienteId, documentoParaEliminar.id);
      setDocumentos(prev => prev.filter(d => d.id !== documentoParaEliminar.id));
      toast.success('Documento eliminado', { description: documentoParaEliminar.descripcionPrincipal });
    } catch (error: any) {
      toast.error('Error al eliminar', { description: error.message || 'No se pudo eliminar el documento' });
    } finally {
      setEliminandoDocumento(false);
      setDocumentoParaEliminar(null);
    }
  };

  return (
    <div className="h-full flex flex-col bg-gray-50">
      {/* ✅ Header World-Class - Compacto Desktop-First */}
      <div className="bg-white border-b border-gray-200 px-4 py-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ backgroundColor: '#E0EDFF' }}>
              <FolderOpen size={20} style={{ color: '#003DA5' }} />
            </div>
            <div>
              <h1 className="text-base font-bold leading-tight" style={{ color: '#003DA5' }}>
                Expediente Electrónico
              </h1>
              <p className="text-xs text-gray-600 leading-tight mt-0.5">
                {vistaActual === 'cronologica' ? 'Archivo cronológico con hoja de control' : 'Gestión documental por carpetas'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200">
              <p className="text-xs text-gray-600 leading-tight">Documentos</p>
              <p className="text-base font-bold leading-tight" style={{ color: '#003DA5' }}>{documentos.length}</p>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-green-50 border border-green-200">
              <p className="text-xs text-gray-600 leading-tight">Expedientes</p>
              <p className="text-base font-bold text-green-700 leading-tight">{expedientes.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ✅ Toggle de Vistas */}
      <div className="bg-white border-b border-gray-200 px-4 py-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 bg-gray-100 p-0.5 rounded-md">
            <button
              onClick={() => setVistaActual('cronologica')}
              className={`px-3 py-1.5 rounded text-xs font-bold transition flex items-center gap-1.5 ${
                vistaActual === 'cronologica' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              Cronológica
              {vistaActual === 'cronologica' && <span className="px-1.5 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-bold">PRINCIPAL</span>}
            </button>
            {/* <button
              onClick={() => setVistaActual('carpetas')}
              className={`px-3 py-1.5 rounded text-xs font-bold transition flex items-center gap-1.5 ${
                vistaActual === 'carpetas' ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600'
              }`}
            >
              <Folders className="w-3.5 h-3.5" />
              Carpetas
              {vistaActual === 'carpetas' && <span className="px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded-full text-xs font-bold">AUXILIAR</span>}
            </button> */}
          </div>
          {vistaActual === 'cronologica' && (
            <button
              onClick={() => setOrdenCronologico(prev => prev === 'desc' ? 'asc' : 'desc')}
              className="px-2.5 py-1.5 rounded-md border border-gray-300 text-xs font-bold flex items-center gap-1.5 hover:bg-gray-50"
            >
              {ordenCronologico === 'desc' ? <><ArrowDown className="w-3.5 h-3.5" /> Más Reciente</> : <><ArrowUp className="w-3.5 h-3.5" /> Más Antiguo</>}
            </button>
          )}
        </div>
      </div>

      {/* ✅ Barra de Herramientas */}
      <div className="bg-white border-b border-gray-200 px-4 py-2">
        <div className="flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
            <input
              type="text"
              placeholder={vistaActual === 'cronologica' ? "Buscar documento, descripción, archivo..." : "Buscar expediente..."}
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-bold text-gray-700">Estado:</span>
            {[
              { id: 'todos', label: 'Todos', count: expedientes.length },
              { id: 'valoracion', label: 'Valoración', count: expedientes.filter(e => e.estado === 'valoracion').length },
              { id: 'investigacion', label: 'En Proceso', count: expedientes.filter(e => e.estado === 'investigacion').length },
              { id: 'finalizado', label: 'Finalizados', count: expedientes.filter(e => e.estado === 'finalizado').length }
            ].map((filtro) => (
              <button
                key={filtro.id}
                onClick={() => setFiltroEstado(filtro.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition ${filtroEstado === filtro.id ? 'text-white' : 'bg-gray-100 text-gray-700'}`}
                style={filtroEstado === filtro.id ? { background: 'linear-gradient(135deg, #2962FF 0%, #003DA5 100%)' } : {}}
              >
                {filtro.label} ({filtro.count})
              </button>
            ))}
          </div>
        </div>
        {vistaActual === 'cronologica' && (
          <div className="flex items-center gap-1.5 flex-wrap mt-2 pt-2 border-t border-gray-200">
            <span className="text-xs font-bold text-gray-700">Tipo:</span>
            <button
              onClick={() => setFiltroTipoDoc('todos')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold transition ${filtroTipoDoc === 'todos' ? 'bg-gradient-to-r from-purple-600 to-purple-700 text-white' : 'bg-gray-100 text-gray-700'}`}
            >
              Todos ({documentos.length})
            </button>
            {TIPOS_DOCUMENTO.map((tipo) => {
              const count = documentos.filter(d => d.tipo === tipo.id).length;
              return (
                <button
                  key={tipo.id}
                  onClick={() => setFiltroTipoDoc(tipo.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition ${filtroTipoDoc === tipo.id ? 'text-white' : 'bg-gray-100 text-gray-700'}`}
                  style={filtroTipoDoc === tipo.id ? { backgroundColor: tipo.color } : {}}
                >
                  {tipo.nombre} ({count})
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ✅ CONTENIDO PRINCIPAL */}
      <div className="flex-1 overflow-auto p-4">
        <div className="max-w-7xl mx-auto">
          {/* ✅ Estado de carga */}
          {loading && (
            <div className="flex flex-col items-center justify-center py-20">
              <Loader2 className="w-12 h-12 text-blue-600 animate-spin mb-4" />
              <p className="text-sm font-bold text-gray-700">Cargando expedientes electrónicos...</p>
              <p className="text-xs text-gray-500 mt-1">Obteniendo datos del servidor</p>
            </div>
          )}

          {/* ✅ Estado de error */}
          {error && !loading && (
            <div className="flex flex-col items-center justify-center py-20">
              <AlertCircle className="w-16 h-16 text-red-500 mb-4" />
              <p className="text-sm font-bold text-gray-700">Error al cargar los datos</p>
              <p className="text-xs text-red-500 mt-1 mb-4">{error}</p>
              <button
                onClick={cargarDatos}
                className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-bold hover:bg-blue-700 transition"
              >
                Reintentar
              </button>
            </div>
          )}

          {/* ✅ Contenido normal */}
          {!loading && !error && (
            <AnimatePresence mode="wait">
              {vistaActual === 'cronologica' ? (
                <motion.div key="cronologica" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {documentosPorExpediente.length === 0 ? (
                  <div className="text-center py-12">
                    <Clock className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                    <p className="text-sm font-bold text-gray-700">No se encontraron documentos</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {/* ✅ FILA DE FILTROS FUID */}
                    <div className="bg-white border border-gray-200 rounded-xl px-4 py-2.5 shadow-xs flex items-center justify-between flex-wrap gap-4">
                      {/* Estado FUID: Todos / Finalizados */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-gray-800">Estado FUID:</span>
                        <div className="flex items-center gap-1.5 bg-gray-100 p-0.5 rounded-lg">
                          <button
                            onClick={() => setFiltroEstadoFuid('todos')}
                            className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                              filtroEstadoFuid === 'todos'
                                ? 'text-white shadow-xs'
                                : 'text-gray-700 hover:text-gray-900'
                            }`}
                            style={filtroEstadoFuid === 'todos' ? { background: '#003DA5' } : {}}
                          >
                            Todos ({totalFuidTodos})
                          </button>
                          <button
                            onClick={() => setFiltroEstadoFuid('finalizados')}
                            className={`px-3 py-1 rounded-md text-xs font-bold transition ${
                              filtroEstadoFuid === 'finalizados'
                                ? 'text-white shadow-xs'
                                : 'text-gray-700 hover:text-gray-900'
                            }`}
                            style={filtroEstadoFuid === 'finalizados' ? { background: '#003DA5' } : {}}
                          >
                            Finalizados ({totalFuidFinalizados})
                          </button>
                        </div>
                      </div>

                      {/* Periodo: Fecha inicio y Fecha final */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <span className="text-xs font-bold text-gray-800">Periodo:</span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-gray-600 font-medium">Fecha inicio</span>
                          <input
                            type="date"
                            value={fechaInicioFuid}
                            onChange={(e) => setFechaInicioFuid(e.target.value)}
                            className="border border-gray-300 rounded-md px-2.5 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                          />
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-gray-600 font-medium">Fecha final</span>
                          <input
                            type="date"
                            value={fechaFinFuid}
                            onChange={(e) => setFechaFinFuid(e.target.value)}
                            className="border border-gray-300 rounded-md px-2.5 py-1 text-xs text-gray-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs"
                          />
                        </div>
                        {(fechaInicioFuid !== '' || fechaFinFuid !== getFechaHoyYYYYMMDD()) && (
                          <button
                            type="button"
                            onClick={() => {
                              setFechaInicioFuid('');
                              setFechaFinFuid(getFechaHoyYYYYMMDD());
                            }}
                            className="text-xs text-blue-600 hover:text-blue-800 font-medium underline transition ml-1 cursor-pointer"
                            title="Restablecer periodo a la fecha actual"
                          >
                            Restablecer
                          </button>
                        )}
                      </div>
                    </div>

                    {/* ✅ BARRA DE SELECCIÓN Y ACCIONES MASIVAS */}
                    <div className="bg-[#f0f6ff] border border-blue-200 rounded-xl px-4 py-2 flex items-center justify-between flex-wrap gap-3 shadow-2xs">
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={
                              documentosPorExpediente.length > 0 &&
                              documentosPorExpediente.every(g => expedientesSeleccionados.has(g.expedienteId))
                            }
                            onChange={toggleSeleccionarTodos}
                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                          />
                          <span className="text-xs font-bold text-gray-900">Seleccionar todos</span>
                        </label>
                        <span className="text-xs text-gray-500 font-medium">
                          {expedientesSeleccionados.size} expediente(s) seleccionado(s)
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {expedientesSeleccionados.size > 0 && (
                          <button
                            onClick={handleCompartirSeleccionados}
                            className="px-3.5 py-1.5 rounded-lg text-white text-xs font-bold transition flex items-center gap-1.5 shadow-2xs hover:opacity-90"
                            style={{ backgroundColor: '#0f2f8a' }}
                            title="Compartir FUID de expedientes seleccionados"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            Compartir seleccionados ({expedientesSeleccionados.size})
                          </button>
                        )}
                        <button
                          onClick={handleExportarTodosFuid}
                          className="px-3.5 py-1.5 rounded-lg border border-emerald-600 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-bold transition flex items-center gap-1.5 shadow-2xs"
                          title="Exportar todos los FUID según el filtro activo"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                          Exportar todos los FUID ({documentosPorExpediente.length})
                        </button>
                      </div>
                    </div>
                    
                    {/* ✅ AGRUPACIÓN POR EXPEDIENTE/PROCESO */}
                    {documentosPorExpediente.map((grupo) => (
                      <div key={grupo.expedienteId} className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
                        {/* Header del Expediente - Clickeable para expandir/colapsar */}
                        <div 
                          className="px-3 py-2.5 border-b border-gray-200 transition"
                          style={{ background: 'linear-gradient(135deg, #F0F7FF 0%, #E0EDFF 100%)' }}
                        >
                          <div className="flex items-center justify-between gap-3">
                            {/* Checkbox de selección a la izquierda + Datos del expediente */}
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                              <input
                                type="checkbox"
                                checked={expedientesSeleccionados.has(grupo.expedienteId)}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  toggleSeleccionExpediente(grupo.expedienteId);
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer flex-shrink-0"
                                title={`Seleccionar expediente ${grupo.expediente.radicado}`}
                              />

                              <div 
                                className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer select-none"
                                onClick={() => toggleExpediente(grupo.expedienteId)}
                              >
                                {/* Icono de expandir/colapsar */}
                                <motion.div
                                  animate={{ rotate: expedientesExpandidos.has(grupo.expedienteId) ? 0 : -90 }}
                                  transition={{ duration: 0.2 }}
                                  className="flex-shrink-0"
                                >
                                  <ChevronDown className="w-5 h-5 text-blue-700" />
                                </motion.div>
                                <div className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-white text-sm flex-shrink-0" style={{ background: 'linear-gradient(135deg, #2962FF 0%, #003DA5 100%)' }}>
                                  {grupo.expediente.radicado.split('-')[2] || '2026'}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                                    <h3 className="text-sm font-bold" style={{ color: '#003DA5' }}>{grupo.expediente.radicado}</h3>
                                    <span className="px-1.5 py-0.5 rounded-full text-xs font-bold" style={{ color: getEstadoConfig(grupo.expediente.estado).color, backgroundColor: getEstadoConfig(grupo.expediente.estado).bg }}>
                                      {getEstadoConfig(grupo.expediente.estado).label}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-xs font-bold">
                                      {grupo.documentos.length} doc(s)
                                    </span>
                                  </div>
                                  <p className="text-xs font-bold text-gray-700 truncate">NED: {grupo.expediente.nombreDisciplinado}</p>
                                  <p className="text-xs text-gray-500 mt-0.5">
                                    Noticia: {grupo.expediente.radicadoNoticia || 'Sin registrar'}
                                    {grupo.expediente.fechaInicio && (
                                      <> - Apertura: {formatearFechaApertura(grupo.expediente.fechaInicio)}</>
                                    )}
                                  </p>
                                </div>
                              </div>
                            </div>

                            {/* Botones de acción del expediente */}
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {grupo.expediente.estado !== 'radicada' && authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_PROCESOS_FILES_UPLOAD) && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAbrirSubirDocumento(grupo.expediente);
                                  }}
                                  className="px-2.5 py-1.5 rounded-md border border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 transition text-xs font-bold flex items-center gap-1.5"
                                  title="Subir Documento al Expediente"
                                >
                                  <Upload className="w-3.5 h-3.5" />
                                  Subir Documento
                                </button>
                              )}
                              {grupo.expediente.estado !== 'radicada' && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpedienteParaCompartir(grupo.expediente);
                                    setShowModalCompartir(true);
                                  }}
                                  className="px-2.5 py-1.5 rounded-md border border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100 transition text-xs font-bold flex items-center gap-1.5"
                                  title="Compartir Expediente"
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                  Compartir
                                </button>
                              )}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  exportarIndiceExpedienteExcel(grupo.expedienteId);
                                }}
                                className="px-2.5 py-1.5 rounded-md border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 transition text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                                title="Exportar Índice del Expediente (Excel)"
                                disabled={!authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_EXPEDIENTE_ELECTRONICO_DOWNLOAD_DOC)}
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                Exportar Índice
                              </button>
                            </div>
                          </div>

                          {/* ✅ FRANJA INFERIOR: ANEXO FUID_P-###-2026 */}
                          <div className="mt-2.5 pt-2 border-t border-dashed border-blue-200 flex items-center justify-between flex-wrap gap-2">
                            <div className="flex items-center gap-2 pl-7">
                              <FileSpreadsheet className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                              <span className="text-xs font-bold text-gray-800 tracking-wide">
                                ANEXO FUID_{grupo.expediente.radicado}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCompartirFuidIndividual(grupo.expediente);
                                }}
                                className="px-3 py-1 rounded-md border text-xs font-bold transition flex items-center gap-1.5 shadow-2xs hover:bg-blue-50"
                                style={{ borderColor: '#0f2f8a', color: '#0f2f8a' }}
                                title={`Compartir FUID de ${grupo.expediente.radicado}`}
                              >
                                <Share2 className="w-3.5 h-3.5" style={{ color: '#0f2f8a' }} />
                                Compartir FUID
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleExportarFuidIndividual(grupo.expediente);
                                }}
                                className="px-3 py-1 rounded-md border border-emerald-600 bg-white hover:bg-emerald-50 text-emerald-700 text-xs font-bold transition flex items-center gap-1.5 shadow-2xs"
                                title={`Exportar FUID de ${grupo.expediente.radicado}`}
                              >
                                <Download className="w-3.5 h-3.5 text-emerald-600" />
                                Exportar FUID
                              </button>
                            </div>
                          </div>
                        </div>
                        
                        {/* Documentos del Expediente - Animado */}
                        <AnimatePresence>
                          {expedientesExpandidos.has(grupo.expedienteId) && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.3 }}
                              className="overflow-hidden"
                            >
                              <div className="divide-y divide-gray-100">
                                {grupo.documentos.map((doc, index) => {
                            const tipoConfig = getTipoDocumentoConfig(doc.tipo);
                            const Icon = tipoConfig.icon;
                            const { fecha, hora } = formatearFechaHora(doc.fechaSubida);
                            return (
                              <div key={doc.id} className="px-3 py-2.5 hover:bg-gray-50 transition border-l-3" style={{ borderLeftColor: tipoConfig.color, borderLeftWidth: '3px' }}>
                                <div className="flex items-start justify-between gap-3">
                                  <div className="flex items-start gap-2.5 flex-1">
                                    <div className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white" style={{ background: `linear-gradient(135deg, ${tipoConfig.color} 0%, ${tipoConfig.color}dd 100%)` }}>
                                      {index + 1}
                                    </div>
                                    <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: tipoConfig.colorBg }}>
                                      <Icon className="w-4 h-4" style={{ color: tipoConfig.color }} />
                                    </div>
                                    <div className="flex-1">
                                      <h3 className="text-xs font-bold text-gray-900 mb-1 leading-tight">{doc.descripcionPrincipal}</h3>
                                      <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                                        <span className="px-1.5 py-0.5 rounded text-xs font-bold" style={{ color: tipoConfig.color, backgroundColor: tipoConfig.colorBg }}>
                                          {tipoConfig.nombre}
                                        </span>
                                        <span className="text-xs text-gray-500">• Inc: {formatearFechaHojaControl(doc.fechaIncorporacion)}</span>
                                      </div>
                                      <div className="flex items-center gap-3 text-xs text-gray-500 mb-1">
                                        <div className="flex items-center gap-1"><Calendar className="w-3 h-3" />Creación: {formatearFechaHojaControl(doc.fechaCreacion)}</div>
                                        <div className="flex items-center gap-1"><FileText className="w-3 h-3" />Pág. {doc.paginaInicio}-{doc.paginaFinal}</div>
                                        <div className="flex items-center gap-1">{doc.tamanoKB}</div>
                                        <div className="flex items-center gap-1"><User className="w-3 h-3" />{doc.subidoPor}</div>
                                      </div>
                                      <p className="text-xs text-gray-600 font-mono">{doc.archivoAcceso}</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => handleVerHojaControl(doc)}
                                      className="p-1.5 rounded-md hover:bg-blue-50 transition"
                                      title="Ver Hoja de Control"
                                    >
                                      <List className="w-3.5 h-3.5 text-blue-600" />
                                    </button>
                                    <button
                                      onClick={() => generarExcelHojaControl(doc)}
                                      className="p-1.5 rounded-md hover:bg-green-50 transition"
                                      title="Descargar Hoja de Control (Excel)"
                                    >
                                      <FileSpreadsheet className="w-3.5 h-3.5 text-green-600" />
                                    </button>
                                    {/* ✅ Botón único con lógica condicional para abrir archivo */}
                                    <button 
                                      onClick={() => abrirArchivo(doc)}
                                      className="p-1.5 rounded-md hover:bg-gray-100" 
                                      title={`Ver ${getFileTypeDisplayName(doc.archivoAcceso)}`}
                                    >
                                      {getFileType(doc.archivoAcceso) === 'video' || getFileType(doc.archivoAcceso) === 'audio' ? (
                                        <Play className="w-3.5 h-3.5" style={{ color: getFileTypeColor(doc.archivoAcceso) }} />
                                      ) : getFileType(doc.archivoAcceso) === 'image' ? (
                                        <Eye className="w-3.5 h-3.5" style={{ color: getFileTypeColor(doc.archivoAcceso) }} />
                                      ) : (
                                        <Eye className="w-3.5 h-3.5" style={{ color: getFileTypeColor(doc.archivoAcceso) }} />
                                      )}
                                    </button>
                                    <button
                                      onClick={() => descargarDocumento(doc)}
                                      className="p-1.5 rounded-md hover:bg-gray-100"
                                      title="Descargar documento"
                                    >
                                      <Download className="w-3.5 h-3.5 text-gray-600" />
                                    </button>
                                    <button
                                      onClick={() => setDocumentoParaEliminar(doc)}
                                      className="p-1.5 rounded-md hover:bg-red-50 transition"
                                      title="Eliminar documento"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 text-red-500" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                                  );
                                })}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div key="carpetas" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {expedientesFiltrados.length === 0 ? (
                  <div className="text-center py-12">
                    <AlertCircle className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                    <p className="text-sm font-bold text-gray-700">No se encontraron expedientes</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-orange-100 flex items-center justify-center">
                          <Folders className="w-4 h-4 text-orange-600" />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-orange-900 leading-tight">Vista por Carpetas</p>
                          <p className="text-xs text-orange-700 leading-tight">{expedientesFiltrados.length} expediente(s)</p>
                        </div>
                      </div>
                    </div>
                    {expedientesFiltrados.map((expediente) => (
                      <div key={expediente.id} className="bg-white rounded-lg shadow-sm border border-gray-200">
                        <div className="px-3 py-2.5 border-b border-gray-200">
                          <div className="flex items-start justify-between">
                            <div className="flex items-center gap-2.5">
                              <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-white text-sm" style={{ background: 'linear-gradient(135deg, #2962FF 0%, #003DA5 100%)' }}>
                                {expediente.radicado.split('-')[2]}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 mb-0.5">
                                  <h3 className="text-sm font-bold text-gray-900">{expediente.radicado}</h3>
                                  <span className="px-1.5 py-0.5 rounded-full text-xs font-bold" style={{ color: getEstadoConfig(expediente.estado).color, backgroundColor: getEstadoConfig(expediente.estado).bg }}>
                                    {getEstadoConfig(expediente.estado).label}
                                  </span>
                                </div>
                                <p className="text-xs font-bold text-gray-700">NED: {expediente.nombreDisciplinado}</p>
                                {expediente.radicadoNoticia && (
                                  <p className="text-xs text-gray-500 mt-0.5">Noticia: {expediente.radicadoNoticia}</p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {expediente.estado !== 'radicada' && (
                              <button
                                onClick={() => {
                                  setExpedienteParaCompartir(expediente);
                                  setShowModalCompartir(true);
                                }}
                                className="px-2.5 py-1.5 rounded-md border border-purple-300 bg-purple-50 text-purple-700 hover:bg-purple-100 transition text-xs font-bold flex items-center gap-1.5"
                                title="Compartir Expediente"
                              >
                                <Share2 className="w-3.5 h-3.5" />
                                Compartir
                              </button>
                              )}
                              <button
                                onClick={() => exportarIndiceExpedienteExcel(expediente.id)}
                                className="px-2.5 py-1.5 rounded-md border border-green-300 bg-green-50 text-green-700 hover:bg-green-100 transition text-xs font-bold flex items-center gap-1.5"
                                title="Exportar Índice Electrónico (Excel)"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                Índice Excel
                              </button>
                              <button
                                onClick={() => setExpedienteSeleccionado(expedienteSeleccionado === expediente.id ? null : expediente.id)}
                                className="px-2.5 py-1.5 rounded-md text-white font-bold text-xs hover:shadow-lg flex items-center gap-1.5"
                                style={{ background: 'linear-gradient(135deg, #2962FF 0%, #003DA5 100%)' }}
                              >
                                {expedienteSeleccionado === expediente.id ? <><EyeOff className="w-3.5 h-3.5" /> Ocultar</> : <><Eye className="w-3.5 h-3.5" /> Ver</>}
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-4 gap-2 mt-2">
                            <div className="flex items-center gap-1.5">
                              <Shield className="w-3.5 h-3.5 text-gray-500" />
                              <div><p className="text-xs text-gray-500">Tipo:</p><p className="text-xs font-bold text-gray-900 truncate">{expediente.tipoProceso}</p></div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <User className="w-3.5 h-3.5 text-gray-500" />
                              <div><p className="text-xs text-gray-500">Responsable:</p><p className="text-xs font-bold text-gray-900 truncate">{expediente.responsable}</p></div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-gray-500" />
                              <div><p className="text-xs text-gray-500">Inicio:</p><p className="text-xs font-bold text-gray-900">{expediente.fechaInicio}</p></div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-gray-500" />
                              <div><p className="text-xs text-gray-500">Documentos:</p><p className="text-xs font-bold text-gray-900">{expediente.totalDocumentos}</p></div>
                            </div>
                          </div>
                        </div>
                        {expedienteSeleccionado === expediente.id && (
                          <div className="px-3 py-2.5 bg-gray-50">
                            <h4 className="text-xs font-bold text-gray-900 mb-2 flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5" style={{ color: '#003DA5' }} />
                              Documentos por Tipo
                            </h4>
                            <div className="space-y-1.5">
                              {TIPOS_DOCUMENTO.map((tipo) => {
                                const Icon = tipo.icon;
                                const cantidad = expediente.documentosPorTipo[tipo.id] || 0;
                                return (
                                  <div key={tipo.id} className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-white border-l-4 hover:shadow-sm transition" style={{ borderLeftColor: tipo.color }}>
                                    <div className="flex items-center gap-2">
                                      <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: tipo.colorBg }}>
                                        <Icon className="w-4 h-4" style={{ color: tipo.color }} />
                                      </div>
                                      <div><p className="text-xs font-bold text-gray-900">{tipo.nombre}</p><p className="text-xs text-gray-500">{tipo.descripcion}</p></div>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="px-2 py-1 rounded-full text-xs font-bold" style={{ color: tipo.color, backgroundColor: tipo.colorBg }}>{cantidad}</span>
                                      {authService.hasPermission(Permissions.CONTROL_DISCIPLINARIO_PROCESOS_FILES_UPLOAD) && (
                                        <button onClick={() => handleSubirDocumento(tipo.id)} className="p-1.5 rounded-md hover:bg-gray-100"><Upload className="w-3.5 h-3.5 text-gray-600" /></button>
                                      )}
                                      <button className="p-1.5 rounded-md hover:bg-gray-100"><ChevronRight className="w-3.5 h-3.5 text-gray-600" /></button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
            </AnimatePresence>
          )}
        </div>
      </div>

      {/* ✅ MODAL: HOJA DE CONTROL */}
      {showModalHojaControl && documentoHojaControl && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] p-4">
          <motion.div initial={{ scale: 0.9 }} animate={{ scale: 1 }} className="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] overflow-auto">
            <div className="sticky top-0 bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
                  <FileSpreadsheet className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Hoja de Control - Índice Electrónico</h3>
                  <p className="text-xs text-blue-100">Expediente: {documentoHojaControl.radicado}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => generarExcelHojaControl(documentoHojaControl)}
                  className="px-3 py-1.5 rounded-md bg-white/20 hover:bg-white/30 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Exportar Excel
                </button>
                <button
                  onClick={() => generarPDFHojaControl(documentoHojaControl)}
                  className="px-3 py-1.5 rounded-md bg-white/20 hover:bg-white/30 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Exportar PDF
                </button>
                <button onClick={() => setShowModalHojaControl(false)} className="p-1.5 hover:bg-white/20 rounded-md">
                  <X className="w-4 h-4 text-white" />
                </button>
              </div>
            </div>
            
            <div className="p-4 space-y-3">
              {[
                { num: 1, label: 'DESCRIPCIÓN DEL DOCUMENTO PRINCIPAL', value: documentoHojaControl.descripcionPrincipal },
                { num: 2, label: 'TIPOLOGÍA DOCUMENTAL', value: documentoHojaControl.tipologiaDocumental },
                { num: 3, label: 'ANEXOS DEL DOCUMENTO PRINCIPAL', value: documentoHojaControl.anexos },
                { num: 4, label: 'FECHA DE CREACIÓN DEL DOCUMENTO', value: formatearFechaHojaControl(documentoHojaControl.fechaCreacion) },
                { num: 5, label: 'FECHA DE INCORPORACIÓN AL EXPEDIENTE', value: formatearFechaHojaControl(documentoHojaControl.fechaIncorporacion) },
                { num: 6, label: 'IMAGEN / PÁGINA DE INICIO', value: documentoHojaControl.paginaInicio.toString() },
                { num: 7, label: 'IMAGEN / PÁGINA FINAL', value: documentoHojaControl.paginaFinal.toString() },
                { num: 8, label: 'FORMATO', value: documentoHojaControl.formato },
                { num: 9, label: 'TAMAÑO EN KILOBYTES', value: documentoHojaControl.tamanoKB },
                { num: 10, label: 'ACCESO', value: documentoHojaControl.archivoAcceso }
              ].map((campo) => (
                <div key={campo.num} className="border-l-4 border-blue-500 bg-gray-50 rounded-r-lg p-3">
                  <p className="text-xs font-bold text-blue-900 mb-1">{campo.num}. {campo.label}:</p>
                  <p className="text-xs text-gray-900 pl-4">{campo.value}</p>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      )}

      {/* ✅ MODAL: VISOR DE DOCUMENTOS - Showing documents in modal based on file type */}
      {showModalVisor && documentoParaVer && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999] p-4" onClick={() => { setShowModalVisor(false); setDocumentoUrl(null); setEsDocumentoConvertido(false); }}>
          <motion.div 
            initial={{ scale: 0.9 }} 
            animate={{ scale: 1 }} 
            className="bg-white rounded-lg shadow-xl w-full max-w-5xl max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-4 py-3 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
                  {getFileType(documentoParaVer.archivoAcceso) === 'video' || getFileType(documentoParaVer.archivoAcceso) === 'audio' ? (
                    <Play className="w-5 h-5 text-white" />
                  ) : getFileType(documentoParaVer.archivoAcceso) === 'image' ? (
                    <FileText className="w-5 h-5 text-white" />
                  ) : (
                    <Eye className="w-5 h-5 text-white" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {esDocumentoConvertido ? 'Documento Word (Convertido)' : getFileTypeDisplayName(documentoParaVer.archivoAcceso)}
                  </h3>
                  <p className="text-xs text-blue-100">{documentoParaVer.descripcionPrincipal.substring(0, 60)}...</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {documentoUrl && (
                  <button
                    onClick={() => window.open(documentoUrl, '_blank')}
                    className="px-3 py-1.5 rounded-md bg-white/20 hover:bg-white/30 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Nueva pestaña
                  </button>
                )}
                <button 
                  onClick={() => { setShowModalVisor(false); setDocumentoUrl(null); setEsDocumentoConvertido(false); }}
                  className="p-1.5 hover:bg-white/20 rounded-md"
                >
                  <X className="w-4 h-4 text-white" />
                </button>
              </div>
            </div>
            
            {/* Content - Viewer based on file type */}
            <div className="flex-1 overflow-auto" style={{ minHeight: '400px', maxHeight: '70vh' }}>
              {cargandoDocumento ? (
                <div className="flex flex-col items-center justify-center h-64">
                  <Loader2 className="w-12 h-12 text-blue-600 animate-spin mb-4" />
                  <p className="text-sm font-bold text-gray-700">Cargando documento...</p>
                  <p className="text-xs text-gray-500 mt-1">Por favor espere</p>
                </div>
              ) : documentoUrl ? (
                <>
                  {/* PDF Viewer */}
                  {getFileType(documentoParaVer.archivoAcceso) === 'pdf' && (
                    <iframe
                      src={documentoUrl}
                      className="w-full"
                      style={{ height: '65vh', minHeight: '400px', border: 'none' }}
                      title="Visor PDF"
                    />
                  )}
                  
                  {/* Video Player */}
                  {getFileType(documentoParaVer.archivoAcceso) === 'video' && (
                    <video
                      src={documentoUrl}
                      controls
                      autoPlay
                      className="w-full h-full max-h-[70vh]"
                    >
                      Tu navegador no soporta la reproducción de video.
                    </video>
                  )}
                  
                  {/* Audio Player */}
                  {getFileType(documentoParaVer.archivoAcceso) === 'audio' && (
                    <div className="flex flex-col items-center justify-center h-64 bg-gray-100">
                      <Play className="w-16 h-16 text-purple-600 mb-4" />
                      <audio
                        src={documentoUrl}
                        controls
                        autoPlay
                        className="w-full max-w-md"
                      >
                        Tu navegador no soporta la reproducción de audio.
                      </audio>
                    </div>
                  )}
                  
                  {/* Image Viewer */}
                  {getFileType(documentoParaVer.archivoAcceso) === 'image' && (
                    <div className="flex items-center justify-center h-full p-4 bg-gray-100">
                      <img
                        src={documentoUrl}
                        alt={documentoParaVer.descripcionPrincipal}
                        className="max-w-full max-h-[65vh] object-contain"
                      />
                    </div>
                  )}
                  
                  {/* HTML Viewer */}
                  {(getFileType(documentoParaVer.archivoAcceso) === 'html' || esDocumentoConvertido) && (
                    <iframe
                      src={documentoUrl}
                      className="w-full"
                      style={{ height: '65vh', minHeight: '500px', border: 'none' }}
                      title="Visor HTML"
                      sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                    />
                  )}

                  {/* Document/Other - Show in iframe or offer download */}
                  {['document', 'spreadsheet', 'other'].includes(getFileType(documentoParaVer.archivoAcceso)) && !esDocumentoConvertido && (
                    <div className="flex flex-col items-center justify-center h-64 p-8">
                      <FileText className="w-16 h-16 text-gray-400 mb-4" />
                      <p className="text-lg font-semibold text-gray-700 mb-2">
                        Vista previa no disponible
                      </p>
                      <p className="text-sm text-gray-600 mb-6 text-center">
                        El tipo de archivo "{getFileTypeDisplayName(documentoParaVer.archivoAcceso)}" no tiene vista previa en el navegador.
                      </p>
                      <button
                        onClick={() => {
                          const link = document.createElement('a');
                          link.href = documentoUrl;
                          link.download = documentoParaVer.archivoAcceso;
                          document.body.appendChild(link);
                          link.click();
                          document.body.removeChild(link);
                        }}
                        className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold flex items-center gap-2 hover:bg-blue-700"
                      >
                        <Download className="w-4 h-4" />
                        Descargar archivo
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex flex-col items-center justify-center h-64">
                  <AlertCircle className="w-12 h-12 text-red-500 mb-4" />
                  <p className="text-lg font-semibold text-gray-700 mb-2">Error al cargar</p>
                  <p className="text-sm text-gray-500">No se pudo cargar el documento</p>
                </div>
              )}
            </div>
            
            {/* Footer */}
            <div className="px-4 py-3 border-t bg-gray-50 flex justify-between items-center flex-shrink-0">
              <div className="text-xs text-gray-500">
                <span className="font-semibold">{documentoParaVer.tipoNombre}</span> • {documentoParaVer.tamanoKB}
              </div>
              <div className="flex gap-2">
                {documentoUrl && (
                  <button
                    onClick={() => {
                      const link = document.createElement('a');
                      link.href = documentoUrl;
                      link.download = documentoParaVer.archivoAcceso;
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                    }}
                    className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-semibold flex items-center gap-2 hover:bg-green-700"
                  >
                    <Download className="w-4 h-4" />
                    Descargar
                  </button>
                )}
                <button
                  onClick={() => { setShowModalVisor(false); setDocumentoUrl(null); setEsDocumentoConvertido(false); }}
                  className="px-4 py-2 bg-gray-500 text-white rounded-lg text-sm font-semibold hover:bg-gray-600"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}

      {/* Modal confirmación eliminación de documento */}
      {documentoParaEliminar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-sm mx-4">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center flex-shrink-0">
                <Trash2 className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-gray-900">Eliminar documento</h3>
                <p className="text-xs text-gray-500">Esta acción no se puede deshacer</p>
              </div>
            </div>
            <p className="text-sm text-gray-700 mb-6">
              ¿Está seguro que desea eliminar <strong>{documentoParaEliminar.descripcionPrincipal}</strong>?
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setDocumentoParaEliminar(null)}
                disabled={eliminandoDocumento}
                className="px-4 py-2 text-sm font-semibold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                onClick={confirmarEliminarDocumento}
                disabled={eliminandoDocumento}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 transition disabled:opacity-50 flex items-center gap-2"
              >
                {eliminandoDocumento ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ✅ Modal Subir Documento/Evidencia - USANDO COMPONENTE COMPLETO */}
      {showModalSubirDocumento && expedienteParaSubir && (
        <ModalSubirDocumento
          proceso={{
            numero: expedienteParaSubir.radicado
          }}
          onClose={() => {
            setShowModalSubirDocumento(false);
            setExpedienteParaSubir(null);
          }}
          onConfirm={handleConfirmarDocumentos}
        />
      )}

      {/* ✅ MODAL: COMPARTIR EXPEDIENTE */}
      {showModalCompartir && expedienteParaCompartir && (
        <ModalCompartirExpediente
          expediente={{
            id: expedienteParaCompartir.id,
            radicado: expedienteParaCompartir.radicado,
            nombreDisciplinado: expedienteParaCompartir.nombreDisciplinado,
            estado: expedienteParaCompartir.estado
          }}
          onClose={() => {
            setShowModalCompartir(false);
            setExpedienteParaCompartir(null);
          }}
        />
      )}

      {/* ✅ MODAL: COMPARTIR FUID (EI-FO-003) */}
      {fuidParaCompartir && (
        <ModalCompartirFuid
          items={fuidParaCompartir.items}
          header={fuidParaCompartir.header}
          filename={fuidParaCompartir.filename}
          onClose={() => setFuidParaCompartir(null)}
        />
      )}
    </div>
  );
}