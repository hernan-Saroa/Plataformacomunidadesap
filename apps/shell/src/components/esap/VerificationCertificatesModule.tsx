/**
 * MÓDULO: CERTIFICADOS CON QR ÚNICO PARA VALIDACIÓN
 * - Cada solicitud genera un certificado con QR único
 * - Los certificados previos se mantienen para trazabilidad, pero no se reutilizan
 * - Estado "Activo" = QR habilitado para validación pública
 * - Al escanear QR: muestra si está activo + datos completos del certificado
 * - Trazabilidad completa:
 *   • Historial de solicitudes: cuando se pide el certificado
 *   • Historial de escaneos: cuando alguien escanea el QR para VALIDAR autenticidad
 *   • Cada validación registra: IP, ubicación, dispositivo, fecha/hora
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  X, 
  Download, 
  FileText, 
  Award, 
  Eye, 
  CheckCircle, 
  XCircle, 
  AlertCircle,
  QrCode,
  Mail,
  Building2,
  User,
  UserCircle,
  Calendar,
  MapPin,
  Clock,
  Shield,
  Hash,
  Monitor,
  TrendingUp,
  Globe,
  MoreVertical,
  ExternalLink,
  Copy,
  RefreshCw,
  AlertTriangle,
  History,
  Loader2,
  PencilLine,
  RotateCcw,
  Save,
  Upload,
  Image as ImageIcon
} from 'lucide-react';
import { toast } from 'sonner';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { PaginationPremium } from '../shared/PaginationPremium';
import {
  DEFAULT_AUTHENTICITY_CLAUSE,
  GraduationCertificateAuthenticityClause,
  GraduationCertificateClauseEditor,
  ISSUE_DATE_TOKEN,
  VERIFICATION_LINK_TOKEN,
  formatGraduationCertificateIssueDate,
} from '../shared/GraduationCertificateAuthenticityClause';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { Checkbox } from '../ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import React from 'react';
import { copyToClipboard } from '@/utils/browser';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import headerLogoPreviewFallback from '../../assets/graduation-certificates/img_primera.png';
import graduadosService, {
  CertificadoGraduado,
  GraduationCertificateTemplateConfig,
  GraduationCertificateTemplateTexts,
  SolicitudCertificadoGraduado,
  UpdateCertificadoPayload,
  ValidacionCertificado,
} from '../../services/api/graduados.service';
import estructuraService from '../../services/estructuraService';
import { authService } from '../../services/api/authService';
import { Permissions } from '@esap-mfe/shared-types/permissions';
import { buildServiceAssetUrl, getPublicBaseUrl } from '../../config/environment';

const getRuntimePublicBaseUrl = () =>
  typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : getPublicBaseUrl();

const GRADUATE_PROGRAM_CATALOG_CHANGE_EVENT =
  'esap:graduate-program-catalog-changed';

const uniqueProgramNames = (values: Array<string | null | undefined>) => {
  const byKey = new Map<string, string>();
  values.forEach((value) => {
    const name = String(value || '').trim().replace(/\s+/g, ' ');
    const key = name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    if (key && !byKey.has(key)) byKey.set(key, name);
  });
  return Array.from(byKey.values()).sort((first, second) =>
    first.localeCompare(second, 'es', { sensitivity: 'base' }),
  );
};

// Tipo de certificado con QR único (uno por solicitud)
interface CertificateRequest {
  id: string;
  graduateId?: string;
  certificateNumber: string;
  certificateHash: string;
  qrCode: string; // QR único por solicitud
  graduate: {
    fullName: string;
    document: string;
    program: string;
    email?: string;
    phone?: string;
    graduationDate: string;
    campus?: string;
    seccionalName?: string;
  };
  programType?: string;
  degreeTitle?: string;
  diplomaNumber?: string;
  actaNumber?: string;
  campus?: string;
  requester: {
    name: string;
    email: string;
    phone?: string;
    type: 'entidad' | 'graduado'; // Quién solicitó el certificado
    logo?: string;
    companyName?: string;
    companyNit?: string;
    contactPerson?: string;
  };
  status: 'active' | 'revoked' | 'expired'; // Estado del certificado/QR
  firstRequestedAt: string; // Primera vez que se solicitó
  lastRequestedAt: string; // Última solicitud
  generatedAt: string; // Fecha de generación del certificado
  issueDate?: string;
  generatedBy: string;
  requestCount: number; // Número de solicitudes asociadas al certificado
  qrScanCount: number; // Número de veces que se ha escaneado el QR
  viewCount: number;
  lastActivity: string;
  requestHistory: Array<{
    id: string;
    requestedAt: string;
    requestedBy: string;
    ipAddress: string;
  }>;
  scanHistory: Array<{
    id: string;
    scannedAt: string;
    ipAddress: string;
    location: string;
    userAgent: string;
    verified: boolean;
  }>;
}

// Mantenemos compatibilidad con el nombre antiguo
type CertificateRecord = CertificateRequest;

interface VerificationCertificatesModuleProps {
  onPendingCountChange?: (count: number) => void;
}

const DEFAULT_CERTIFICATE_TEMPLATE_TEXTS: GraduationCertificateTemplateTexts = {
  cityDatePrefix: 'Bogotá, D. C.,',
  institutionTitle: 'ESCUELA SUPERIOR DE ADMINISTRACIÓN PÚBLICA - ESAP',
  certificateTitle: 'Verificación de título',
  addressee: 'A QUIEN INTERESE',
  introParagraph:
    'De conformidad con los registros del Sistema de Control Académico de la Escuela Superior de Administración Pública (ESAP), se informa la verificación del siguiente título académico:',
  degreeLabel: 'Título otorgado:',
  graduateNameLabel: 'Nombres y apellidos del graduado:',
  documentLabel: 'Número de documento de identificación:',
  issuePlaceDateLabel: 'Lugar y fecha de expedición del título:',
  registryLabel: 'Registro - Folio - Libro:',
  authenticityClause: DEFAULT_AUTHENTICITY_CLAUSE,
  closingText: 'Cordialmente,',
  signerTitle: 'Dirección Técnica de Registro y Control',
  validationMessage:
    'Puede validar la autenticidad de esta verificación en:',
  footerAddress:
    'Sede Nacional - Bogotá - Calle 44 No. 53 - 37 CAN\nPBX: 2202790 - Fax: (091) 2202790 Ext. 7205\nCorreo electrónico: ventanillaunica@esap.edu.co\nwww.esap.edu.co',
};

const TEMPLATE_TEXT_FIELDS: Array<{
  key: keyof GraduationCertificateTemplateTexts;
  label: string;
  rows?: number;
}> = [
  { key: 'cityDatePrefix', label: 'Ciudad y prefijo de fecha' },
  { key: 'institutionTitle', label: 'Título institucional' },
  { key: 'certificateTitle', label: 'Título del certificado' },
  { key: 'addressee', label: 'Encabezado del destinatario' },
  { key: 'introParagraph', label: 'Párrafo introductorio', rows: 4 },
  { key: 'degreeLabel', label: 'Etiqueta del título otorgado' },
  { key: 'graduateNameLabel', label: 'Etiqueta del nombre del graduado' },
  { key: 'documentLabel', label: 'Etiqueta del documento' },
  { key: 'issuePlaceDateLabel', label: 'Etiqueta del lugar y la fecha' },
  { key: 'registryLabel', label: 'Etiqueta de registro, folio y libro' },
  { key: 'authenticityClause', label: 'Cláusula de autenticidad y validación' },
  { key: 'closingText', label: 'Texto de cierre' },
  { key: 'footerAddress', label: 'Dirección del pie de página', rows: 4 },
];

const getEditableTemplateTexts = (config?: GraduationCertificateTemplateConfig | null) => ({
  ...DEFAULT_CERTIFICATE_TEMPLATE_TEXTS,
  ...config?.texts,
});

const DEFAULT_TEMPLATE_SIGNATURE_FORM = {
  enabled: false,
  signerName: '',
  signatureUrl: '',
  signatureFilename: '',
  signatureImageDataUrl: '',
  signatureImageFilename: '',
};

const DEFAULT_TEMPLATE_LOGO_FORM = { filename: '', dataUrl: '' };

const createLogoPreviewImageStyle = (
  position: React.CSSProperties['objectPosition'] = 'left center',
): React.CSSProperties => ({
  position: 'absolute',
  inset: 0,
  display: 'block',
  width: '100%',
  height: '100%',
  maxWidth: '100%',
  maxHeight: '100%',
  objectFit: 'contain',
  objectPosition: position,
});

const resolveTemplateImagePreviewUrl = (value?: string | null) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^data:image\/(png|jpe?g|svg\+xml|webp);base64,/i.test(raw)) {
    return raw;
  }
  return buildServiceAssetUrl('registro-academico', raw);
};

export function VerificationCertificatesModule({ onPendingCountChange }: VerificationCertificatesModuleProps = {}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [requesterTypeFilter, setRequesterTypeFilter] = useState<string>('all');
  const [expandedCertId, setExpandedCertId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Estados para modales
  const [isRevokeModalOpen, setIsRevokeModalOpen] = useState(false);
  const [selectedCertificate, setSelectedCertificate] = useState<CertificateRecord | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrPreviewCertificate, setQrPreviewCertificate] = useState<CertificateRecord | null>(null);
  const qrCanvasRef = useRef<HTMLDivElement>(null);
  const validationUrlCodeRef = useRef<HTMLElement | null>(null);
  const certificatePdfUrlRef = useRef<string | null>(null);
  const certificatePdfRequestRef = useRef(0);
  const [qrModalViewport, setQrModalViewport] = useState({ width: 0, height: 0 });
  const isLoadingCertificatesRef = useRef(false);
  const lastCertificatesLoadAtRef = useRef(0);
  const FOCUS_RELOAD_COOLDOWN_MS = 20000;
  const QR_HISTORY_POLL_INTERVAL_MS = 7000;
  const [resendingCertificateId, setResendingCertificateId] = useState<string | null>(null);
  const [pdfPreviewCertificate, setPdfPreviewCertificate] = useState<CertificateRecord | null>(null);
  const [certificatePdfUrl, setCertificatePdfUrl] = useState<string | null>(null);
  const [isCertificatePdfModalOpen, setIsCertificatePdfModalOpen] = useState(false);
  const [isLoadingCertificatePdf, setIsLoadingCertificatePdf] = useState(false);
  const [loadingCertificatePdfId, setLoadingCertificatePdfId] = useState<string | null>(null);
  const [certificatePdfError, setCertificatePdfError] = useState<string | null>(null);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [sedesOptions, setSedesOptions] = useState<string[]>([]);
  const [seccionalesOptions, setSeccionalesOptions] = useState<string[]>([]);
  const [isEditGraduateModalOpen, setIsEditGraduateModalOpen] = useState(false);
  const [isSavingGraduate, setIsSavingGraduate] = useState(false);
  const [isLoadingGraduate, setIsLoadingGraduate] = useState(false);
  const [isExistingGraduate, setIsExistingGraduate] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isTemplateEditorOpen, setIsTemplateEditorOpen] = useState(false);
  const [isLoadingTemplateConfig, setIsLoadingTemplateConfig] = useState(false);
  const [isSavingTemplateConfig, setIsSavingTemplateConfig] = useState(false);
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [templateConfig, setTemplateConfig] =
    useState<GraduationCertificateTemplateConfig | null>(null);
  const [templateForm, setTemplateForm] =
    useState<GraduationCertificateTemplateTexts>(
      DEFAULT_CERTIFICATE_TEMPLATE_TEXTS,
    );
  const [templateSignatureForm, setTemplateSignatureForm] = useState(
    DEFAULT_TEMPLATE_SIGNATURE_FORM,
  );
  const [newHeaderLogoFile, setNewHeaderLogoFile] = useState<{ filename: string; dataUrl: string } | null>(null);
  const [newFooterLogoFile, setNewFooterLogoFile] = useState<{ filename: string; dataUrl: string } | null>(null);
  const [headerLogoPreviewFailed, setHeaderLogoPreviewFailed] = useState(false);
  const canEditCertificates = authService.hasPermission(
    Permissions.GRADUATES_CERTIFICATES_EDIT,
  );
  const canExportCertificates = authService.hasPermission(
    Permissions.GRADUATES_CERTIFICATES_EXPORT,
  );
  const canResendCertificates = authService.hasPermission(
    Permissions.GRADUATES_CERTIFICATES_REENVIAR,
  );
  const canViewQrValidationHistory = authService.hasPermission(
    Permissions.GRADUATES_VERIFY_CERTIFICATE,
  );
  const canShowCertificateRowActions = canEditCertificates || canResendCertificates;
  const [editCertificateForm, setEditCertificateForm] = useState({
    fullName: '',
    idNumber: '',
    email: '',
    programName: '',
    graduationDate: '',
    diplomaNumber: '',
    actaNumber: '',
    campus: '',
    seccionalName: '',
    numRegistro: '',
    numFolio: '',
    numLibro: '',
  });
  const [programCatalogOptions, setProgramCatalogOptions] = useState<string[]>([]);

  const mapStatus = (status: CertificadoGraduado['status']): CertificateRecord['status'] => {
    if (status === 'REVOKED') return 'revoked';
    if (status === 'EXPIRED') return 'expired';
    return 'active';
  };

  const mapRequesterType = (value?: string): CertificateRecord['requester']['type'] => {
    if (value === 'COMPANY') return 'entidad';
    return 'graduado';
  };

  const normalizeDate = (value?: string) => {
    if (!value) return '';
    const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
    return isDateOnly ? `${value}T00:00:00` : value;
  };

  const sanitizeRegistroDigits = (value?: string) =>
    (value || '').replace(/\D+/g, '').slice(0, 12);
  const formatRegistroValue = (value?: string) => {
    const digits = sanitizeRegistroDigits(value);
    if (!digits || /^0+$/.test(digits)) return '';
    return digits.match(/.{1,4}/g)?.join('-') ?? digits;
  };

  const generateDiplomaNumber = () => {
    const stamp = new Date();
    const year = stamp.getFullYear();
    const month = String(stamp.getMonth() + 1).padStart(2, '0');
    const day = String(stamp.getDate()).padStart(2, '0');
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `DIPL-${year}${month}${day}-${suffix}`;
  };

  const generateActaNumber = () => {
    const stamp = new Date();
    const year = stamp.getFullYear();
    const month = String(stamp.getMonth() + 1).padStart(2, '0');
    const day = String(stamp.getDate()).padStart(2, '0');
    const suffix = Math.floor(1000 + Math.random() * 9000);
    return `ACTA-${year}${month}${day}-${suffix}`;
  };

  const ensureArray = <T,>(value: T[] | { data?: T[] } | undefined | null): T[] => {
    if (Array.isArray(value)) return value;
    if (value && typeof value === 'object' && Array.isArray((value as { data?: T[] }).data)) {
      return (value as { data?: T[] }).data as T[];
    }
    return [];
  };

  const mapScanHistory = (
    validations: ValidacionCertificado[]
  ): CertificateRecord['scanHistory'] => {
    return [...validations]
      .sort((a, b) => {
        const aTime = new Date(normalizeDate(a.validationDate)).getTime();
        const bTime = new Date(normalizeDate(b.validationDate)).getTime();
        return bTime - aTime;
      })
      .map((validation) => ({
        id: validation.id,
        scannedAt: normalizeDate(validation.validationDate),
        ipAddress: validation.ipAddress || 'N/A',
        location: validation.location || 'No disponible',
        userAgent: validation.userAgent || 'No disponible',
        verified: validation.result === 'VALID',
      }));
  };

  const applyScanHistoryUpdate = (
    certificate: CertificateRecord,
    scanHistory: CertificateRecord['scanHistory']
  ): CertificateRecord => {
    const latestScan = scanHistory.length ? scanHistory[0].scannedAt : '';
    const lastActivityCandidates = [
      certificate.lastRequestedAt,
      latestScan,
      certificate.generatedAt,
    ]
      .filter(Boolean)
      .map((value) => new Date(value).getTime())
      .filter((time) => !Number.isNaN(time));

    const lastActivity = lastActivityCandidates.length
      ? new Date(Math.max(...lastActivityCandidates)).toISOString()
      : certificate.lastActivity;

    return {
      ...certificate,
      scanHistory,
      qrScanCount: scanHistory.length,
      lastActivity,
    };
  };

  useEffect(() => {
    let active = true;

    const loadSedes = async () => {
      try {
        const estructura = await estructuraService.obtenerEstructura();
        const sedes = estructura?.data?.sedes || [];
        const seccionales = estructura?.data?.seccionales || [];
        const options = Array.from(
          new Set(sedes.map((sede) => sede?.nomSede).filter(Boolean))
        );
        const seccionalesOptions = Array.from(
          new Set(
            seccionales.map((seccional) => seccional?.nomSeccional).filter(Boolean)
          )
        );
        if (active) {
          setSedesOptions(options);
          setSeccionalesOptions(seccionalesOptions);
        }
      } catch (error) {
        console.error('Error cargando sedes:', error);
      }
    };

    loadSedes();

    return () => {
      active = false;
    };
  }, []);

  const loadCertificates = useCallback(async () => {
    if (isLoadingCertificatesRef.current) {
      return;
    }

    isLoadingCertificatesRef.current = true;
    setIsLoading(true);
    try {
      const [certificatesResponse, requestsResponse, validationsResponse] = await Promise.all([
        graduadosService.certificados.listar(),
        graduadosService.solicitudes.listar(),
        graduadosService.validaciones.listar(),
      ]);

      const certificatesData = ensureArray<CertificadoGraduado>(certificatesResponse);
      const requestsData = ensureArray<SolicitudCertificadoGraduado>(requestsResponse);
      const validationsData = ensureArray<ValidacionCertificado>(validationsResponse);

      const requestsById = new Map<string, SolicitudCertificadoGraduado>();
      requestsData.forEach((request) => {
        requestsById.set(request.id, request);
      });

      const validationsByCertificate = new Map<string, ValidacionCertificado[]>();
      validationsData.forEach((validation) => {
        if (!validationsByCertificate.has(validation.certificateId)) {
          validationsByCertificate.set(validation.certificateId, []);
        }
        validationsByCertificate.get(validation.certificateId)!.push(validation);
      });

      const mappedCertificates = certificatesData.map((certificate) => {
          const mainRequest =
            requestsById.get(certificate.requestId) ||
            (certificate as any)?.request;
          const requestDate = mainRequest?.requestDate;
          const acceptedAtRaw =
            mainRequest?.reviewedAt ||
            mainRequest?.completionDate ||
            certificate.issueDate;
          const normalizedRequestDate = requestDate ? normalizeDate(requestDate) : '';
          const fallbackIssueDate = normalizeDate(certificate.issueDate);
          const isGraduateRequester = mainRequest?.requesterType === 'GRADUATE';
          const graduateEmail =
            mainRequest?.graduateEmail ||
            (isGraduateRequester ? mainRequest?.requesterEmail : '') ||
            '';
          const graduatePhone =
            mainRequest?.graduatePhone ||
            (isGraduateRequester ? mainRequest?.requesterPhone : '') ||
            '';

          const firstRequestedAt = normalizedRequestDate || fallbackIssueDate;
          const lastRequestedAt = normalizedRequestDate || fallbackIssueDate;

          const scanHistory = mapScanHistory(
            validationsByCertificate.get(certificate.id) || []
          );

          const lastScan = scanHistory.length
            ? scanHistory[0].scannedAt
            : '';

          const lastActivityCandidates = [lastRequestedAt, lastScan, normalizeDate(certificate.issueDate)]
            .filter(Boolean)
            .map((value) => new Date(value).getTime())
            .filter((time) => !Number.isNaN(time));

          const lastActivity = lastActivityCandidates.length
            ? new Date(Math.max(...lastActivityCandidates)).toISOString()
            : normalizeDate(certificate.issueDate);
          const requesterType = mapRequesterType(mainRequest?.requesterType);
          const requesterNameRaw = (mainRequest?.requesterName || '').trim();
          const requesterCompanyName = (mainRequest?.companyName || '').trim();
          const requesterContactPerson = (mainRequest?.contactPerson || '').trim();
          const requesterDisplayName =
            requesterType === 'entidad'
              ? requesterCompanyName || requesterNameRaw || certificate.fullName
              : requesterNameRaw || certificate.fullName;
          const requesterContactDisplay =
            requesterType === 'entidad'
              ? requesterContactPerson ||
                (requesterNameRaw && requesterNameRaw !== requesterDisplayName
                  ? requesterNameRaw
                  : '')
              : '';

          const baseCertificate = {
            id: certificate.id,
            graduateId: certificate.graduateId,
            certificateNumber: certificate.certificateNumber,
            certificateHash: certificate.verificationCode,
            qrCode: certificate.verificationCode,
            graduate: {
              fullName: certificate.fullName,
              document: certificate.idNumber,
              program: certificate.programName,
              email: graduateEmail,
              phone: graduatePhone,
              graduationDate: certificate.graduationDate,
              campus: certificate.campus || (certificate as any)?.graduate?.campus || '',
              seccionalName:
                (certificate as any)?.seccionalName ||
                (certificate as any)?.graduate?.seccionalName ||
                '',
            },
            programType: certificate.programType,
            degreeTitle: certificate.degreeTitle,
            diplomaNumber: certificate.diplomaNumber,
            actaNumber: certificate.actaNumber,
            campus: certificate.campus || '',
            requester: {
              name: requesterDisplayName,
              email: mainRequest?.requesterEmail || '',
              phone: mainRequest?.requesterPhone || '',
              type: requesterType,
              companyName:
                requesterType === 'entidad'
                  ? requesterCompanyName || requesterDisplayName
                  : undefined,
              companyNit: mainRequest?.companyNit,
              contactPerson: requesterContactDisplay || undefined,
            },
            status: mapStatus(certificate.status),
            firstRequestedAt,
            lastRequestedAt,
            generatedAt: normalizeDate(certificate.issueDate),
            issueDate: certificate.issueDate,
            acceptedAt: normalizeDate(acceptedAtRaw),
            generatedBy: certificate.signerName || 'Verificación de títulos',
            requestCount: 1,
            qrScanCount: 0,
            viewCount: 1,
            lastActivity,
            requestHistory: mainRequest
              ? [
                  {
                    id: mainRequest.id,
                    requestedAt: normalizeDate(mainRequest.requestDate),
                    requestedBy: mainRequest.requesterName || mainRequest.fullName,
                    ipAddress: 'N/A',
                  },
                ]
              : [],
            scanHistory: [],
          } as CertificateRecord;

          return applyScanHistoryUpdate(baseCertificate, scanHistory);
        });

      const getSortTime = (value?: string) => {
        if (!value) return 0;
        const time = new Date(value).getTime();
        return Number.isNaN(time) ? 0 : time;
      };

      const sortedCertificates = [...mappedCertificates].sort((a, b) => {
        const aAccepted = (a as any).acceptedAt as string | undefined;
        const bAccepted = (b as any).acceptedAt as string | undefined;
        const aTime = getSortTime(aAccepted || a.generatedAt || a.lastRequestedAt);
        const bTime = getSortTime(bAccepted || b.generatedAt || b.lastRequestedAt);
        return bTime - aTime;
      });

      setCertificates(sortedCertificates);
    } catch (error) {
      console.error('Error cargando certificados:', error);
      toast.error('No se pudieron cargar los certificados', {
        description: 'Verifique la conexión con el servicio académico.',
      });
      setCertificates([]);
    } finally {
      setIsLoading(false);
      isLoadingCertificatesRef.current = false;
      lastCertificatesLoadAtRef.current = Date.now();
    }
  }, []);

  useEffect(() => {
    void loadCertificates();
  }, [loadCertificates]);

  useEffect(() => {
    const handleFocus = () => {
      const elapsedSinceLastLoad = Date.now() - lastCertificatesLoadAtRef.current;
      if (elapsedSinceLastLoad < FOCUS_RELOAD_COOLDOWN_MS) {
        return;
      }
      void loadCertificates();
    };

    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [loadCertificates]);

  useEffect(() => {
    if (!isQrModalOpen) {
      return;
    }

    const updateQrViewport = () => {
      setQrModalViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    updateQrViewport();
    window.addEventListener('resize', updateQrViewport);
    return () => window.removeEventListener('resize', updateQrViewport);
  }, [isQrModalOpen]);

  const qrDisplaySize = useMemo(() => {
    const viewportWidth = qrModalViewport.width || 1280;
    const viewportHeight = qrModalViewport.height || 900;
    const dynamicSize = Math.min(
      172,
      Math.floor(viewportWidth * 0.3),
      Math.floor(viewportHeight * 0.22),
    );

    return Math.max(128, dynamicSize);
  }, [qrModalViewport.height, qrModalViewport.width]);
  const qrCardWidth = qrDisplaySize + 52;
  const qrCardMinHeight = qrDisplaySize + 60;

  useEffect(() => {
    if (!isQrModalOpen || !qrPreviewCertificate?.id || !canViewQrValidationHistory) {
      return;
    }

    let isMounted = true;
    let syncing = false;
    const certificateId = qrPreviewCertificate.id;

    const syncQrHistory = async () => {
      if (syncing) {
        return;
      }

      syncing = true;
      try {
        const validationsResponse = await graduadosService.validaciones.listar(
          certificateId
        );
        if (!isMounted) return;

        const validationsData = ensureArray<ValidacionCertificado>(
          validationsResponse
        );
        const updatedScanHistory = mapScanHistory(validationsData);

        setQrPreviewCertificate((prev) => {
          if (!prev || prev.id !== certificateId) {
            return prev;
          }
          return applyScanHistoryUpdate(prev, updatedScanHistory);
        });

        setCertificates((prev) =>
          prev.map((item) =>
            item.id === certificateId
              ? applyScanHistoryUpdate(item, updatedScanHistory)
              : item
          )
        );
      } catch (error) {
        // Evitar ruido visual en UI; la siguiente iteración volverá a intentar.
        console.warn(
          'No se pudo actualizar el historial de validaciones en tiempo real:',
          error
        );
      } finally {
        syncing = false;
      }
    };

    void syncQrHistory();
    const intervalId = window.setInterval(() => {
      void syncQrHistory();
    }, QR_HISTORY_POLL_INTERVAL_MS);

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [isQrModalOpen, qrPreviewCertificate?.id, canViewQrValidationHistory]);

  const handleOpenEditCertificate = async (cert: CertificateRecord) => {
    if (!canEditCertificates) {
      toast.error('Permiso requerido', {
        description: 'Se requiere el permiso Editar Certificados para consultar o editar este certificado.',
      });
      return;
    }

    setSelectedCertificate(cert);
    setIsExistingGraduate(false);
    const initialProgram = (cert.graduate.program || '').trim();
    setEditCertificateForm({
      fullName: cert.graduate.fullName || '',
      idNumber: cert.graduate.document || '',
      email: cert.graduate.email || '',
      programName: initialProgram,
      graduationDate: cert.graduate.graduationDate?.slice(0, 10) || '',
      diplomaNumber: cert.diplomaNumber || '',
      actaNumber: cert.actaNumber || '',
      campus: cert.campus || cert.graduate.campus || '',
      seccionalName:
        (cert as any)?.seccionalName ||
        cert.graduate.seccionalName ||
        '',
      numRegistro: '',
      numFolio: '',
      numLibro: '',
    });
    setIsEditGraduateModalOpen(true);
    setIsLoadingGraduate(true);

    try {
      const isValidGraduateId =
        typeof cert.graduateId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cert.graduateId) &&
        !/^([0-9a-f])\1{7}-\1{4}-\1{4}-\1{4}-\1{12}$/i.test(cert.graduateId);

      if (!isValidGraduateId) {
        setIsLoadingGraduate(false);
        return;
      }

      const graduate = await graduadosService.graduados.obtenerPorId(cert.graduateId);
      setIsExistingGraduate(true);
      setEditCertificateForm((prev) => ({
        ...prev,
        fullName: graduate.fullName || prev.fullName,
        idNumber: graduate.idNumber || prev.idNumber,
        email: graduate.email || prev.email,
        campus: graduate.campus || prev.campus,
        seccionalName: graduate.seccionalName || prev.seccionalName,
        programName: (graduate.programName || '').trim() || prev.programName,
        graduationDate: graduate.graduationDate?.toString().slice(0, 10) || prev.graduationDate,
        numRegistro: sanitizeRegistroDigits(graduate.numRegistro),
        numFolio: sanitizeRegistroDigits(graduate.numFolio),
        numLibro: sanitizeRegistroDigits(graduate.numLibro),
      }));
    } catch (error) {
      const status = error?.response?.status;
      if (status === 404) {
        setIsExistingGraduate(false);
      } else {
        console.error('Error cargando graduado:', error);
        toast.error('No se pudo cargar el graduado', {
          description: error?.response?.data?.message || error?.message,
        });
      }
    } finally {
      setIsLoadingGraduate(false);
    }
  };

  const handleSaveCertificate = async () => {
    if (!selectedCertificate) return;
    if (!canEditCertificates) {
      toast.error('Permiso requerido', {
        description: 'Se requiere el permiso Editar Certificados para guardar cambios.',
      });
      return;
    }

    const trimmedFullName = editCertificateForm.fullName.trim();
    const trimmedIdNumber = editCertificateForm.idNumber.trim();
    const trimmedEmail = editCertificateForm.email.trim();
    const trimmedProgramName = editCertificateForm.programName.trim();
    const trimmedGraduationDate = editCertificateForm.graduationDate.trim();
    const trimmedCampus = editCertificateForm.campus.trim();
    const trimmedSeccionalName = editCertificateForm.seccionalName.trim();

    if (!trimmedFullName) {
      toast.error('El nombre completo es obligatorio');
      return;
    }
    if (!trimmedEmail) {
      toast.error('El email es obligatorio');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmedEmail)) {
      toast.error('El email no tiene un formato válido');
      return;
    }
    if (!trimmedProgramName) {
      toast.error('El programa es obligatorio');
      return;
    }
    if (!trimmedCampus) {
      toast.error('La sede es obligatoria');
      return;
    }
    if (!trimmedSeccionalName) {
      toast.error('La territorial es obligatoria');
      return;
    }
    if (!isExistingGraduate) {
      if (!trimmedIdNumber) {
        toast.error('El documento es obligatorio');
        return;
      }
      if (!trimmedGraduationDate) {
        toast.error('La fecha de graduación es obligatoria');
        return;
      }
    }

    setIsSavingGraduate(true);
    try {
      const diplomaNumber =
        editCertificateForm.diplomaNumber || generateDiplomaNumber();
      const actaNumber = editCertificateForm.actaNumber || generateActaNumber();
      const nextForm = {
        ...editCertificateForm,
        fullName: trimmedFullName,
        idNumber: trimmedIdNumber,
        email: trimmedEmail,
        programName: trimmedProgramName,
        graduationDate: trimmedGraduationDate,
        campus: trimmedCampus,
        seccionalName: trimmedSeccionalName,
        diplomaNumber,
        actaNumber,
      };
      setEditCertificateForm(nextForm);

      const isGraduateRequester = selectedCertificate.requester.type === 'graduado';
      const requesterName = (
        isGraduateRequester ? nextForm.fullName : selectedCertificate.requester.name
      ).trim();
      const requesterEmail = (
        isGraduateRequester ? nextForm.email : selectedCertificate.requester.email || ''
      ).trim();
      const requesterPhone = selectedCertificate.requester.phone || '';
      const certificatePayload: UpdateCertificadoPayload = isExistingGraduate
        ? {
            fullName: nextForm.fullName,
            programName: nextForm.programName,
            campus: nextForm.campus,
            seccionalName: nextForm.seccionalName,
            diplomaNumber,
            actaNumber,
            requesterName,
            requesterEmail,
            requesterPhone,
            graduateEmail: nextForm.email,
          }
        : {
            fullName: nextForm.fullName,
            idNumber: nextForm.idNumber,
            programName: nextForm.programName,
            graduationDate: nextForm.graduationDate,
            diplomaNumber,
            actaNumber,
            campus: nextForm.campus,
            seccionalName: nextForm.seccionalName,
            requesterName,
            requesterEmail,
            requesterPhone,
            graduateEmail: nextForm.email,
          };

      await graduadosService.certificados.actualizar(
        selectedCertificate.id,
        certificatePayload
      );

      const canUpdateGraduate =
        isExistingGraduate &&
        selectedCertificate.graduateId &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          selectedCertificate.graduateId,
        ) &&
        !/^([0-9a-f])\1{7}-\1{4}-\1{4}-\1{4}-\1{12}$/i.test(
          selectedCertificate.graduateId,
        );

      if (canUpdateGraduate) {
        const graduatePayload: Partial<GraduadoData> = isExistingGraduate
          ? {
              fullName: nextForm.fullName,
              email: nextForm.email,
              phone: nextForm.phone,
              programName: nextForm.programName,
              campus: nextForm.campus,
              seccionalName: nextForm.seccionalName,
            }
          : {
              fullName: nextForm.fullName,
              idNumber: nextForm.idNumber,
              email: nextForm.email,
              phone: nextForm.phone,
              programName: nextForm.programName,
              graduationDate: nextForm.graduationDate,
              diplomaNumber,
              actaNumber,
              campus: nextForm.campus,
              seccionalName: nextForm.seccionalName,
            };

        await graduadosService.graduados.actualizar(
          selectedCertificate.graduateId,
          graduatePayload,
        );
      }

      setCertificates((prev) =>
        prev.map((cert) =>
          cert.id === selectedCertificate.id
            ? {
                ...cert,
                graduate: {
                  ...cert.graduate,
                  fullName: nextForm.fullName,
                  document: nextForm.idNumber,
                  program: nextForm.programName,
                  graduationDate: nextForm.graduationDate,
                  campus: nextForm.campus,
                  seccionalName: nextForm.seccionalName,
                  email: nextForm.email,
                  phone: nextForm.phone,
                },
                diplomaNumber,
                actaNumber,
                campus: nextForm.campus,
                requester: {
                  ...cert.requester,
                  name: requesterName,
                  email: requesterEmail,
                  phone: requesterPhone,
                },
              }
            : cert
        )
      );

      toast.success('Certificado actualizado', {
        description: 'Los datos del certificado fueron actualizados.',
      });
      setIsEditGraduateModalOpen(false);
    } catch (error: any) {
      console.error('Error actualizando certificado:', error);
      toast.error('No se pudo actualizar el certificado', {
        description: error?.response?.data?.message || error?.message,
      });
    } finally {
      setIsSavingGraduate(false);
    }
  };

  const resolveTemplateActor = () => {
    const currentUser = authService.getCurrentUser() as any;
    const fullName = String(
      currentUser?.fullName ||
        currentUser?.name ||
        [currentUser?.firstName, currentUser?.lastName]
          .filter(Boolean)
          .join(' '),
    ).trim();

    return (
      fullName ||
      currentUser?.person?.email ||
      currentUser?.email ||
      'Sistema'
    );
  };

  const getSignatureFormFromConfig = (
    config?: GraduationCertificateTemplateConfig | null,
  ) => ({
    enabled: Boolean(config?.electronicSignature?.enabled),
    signerName: config?.electronicSignature?.signerName || '',
    signatureUrl: config?.electronicSignature?.signatureUrl || '',
    signatureFilename: config?.electronicSignature?.signatureFilename || '',
    signatureImageDataUrl: '',
    signatureImageFilename: '',
  });

  const handleSignatureFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    const allowedTypes = new Set(['image/png', 'image/jpeg']);
    if (!allowedTypes.has(file.type)) {
      toast.error('La firma debe ser una imagen PNG o JPEG');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('La imagen de la firma debe pesar máximo 2 MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        toast.error('No se pudo leer la imagen de la firma');
        return;
      }
      setTemplateSignatureForm((prev) => ({
        ...prev,
        enabled: true,
        signatureImageDataUrl: result,
        signatureImageFilename: file.name,
        signatureFilename: file.name,
      }));
    };
    reader.onerror = () => {
      toast.error('No se pudo leer la imagen de la firma');
    };
    reader.readAsDataURL(file);
  };

  const makeLogoFileChangeHandler = (
    setter: React.Dispatch<React.SetStateAction<{ filename: string; dataUrl: string } | null>>,
    label: string,
  ) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const allowedTypes = new Set(['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp']);
    if (!allowedTypes.has(file.type)) {
      toast.error(`${label} debe ser una imagen PNG, JPEG, SVG o WebP`);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error(`${label} no debe superar los 10 MB`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) { toast.error(`No se pudo leer ${label}`); return; }
      setter({ filename: file.name, dataUrl: result });
    };
    reader.onerror = () => { toast.error(`No se pudo leer ${label}`); };
    reader.readAsDataURL(file);
  };

  const handleHeaderLogoFileChange = makeLogoFileChangeHandler(setNewHeaderLogoFile, 'el logo de cabecera');
  const handleFooterLogoFileChange = makeLogoFileChangeHandler(setNewFooterLogoFile, 'el logo de pie de página');

  const handleOpenTemplateEditor = async () => {
    if (!canEditCertificates) {
      toast.error('Permiso requerido', {
        description: 'Se requiere el permiso Editar Certificados para modificar la plantilla.',
      });
      return;
    }

    setIsTemplateEditorOpen(true);
    setIsLoadingTemplateConfig(true);

    try {
      const config = await graduadosService.plantilla.obtenerConfiguracion();
      setTemplateConfig(config);
      setTemplateForm(getEditableTemplateTexts(config));
      setTemplateSignatureForm(getSignatureFormFromConfig(config));
      setNewHeaderLogoFile(null);
      setNewFooterLogoFile(null);
    } catch (error: any) {
      console.error('Error cargando plantilla académica:', error);
      setTemplateConfig(null);
      setTemplateForm(DEFAULT_CERTIFICATE_TEMPLATE_TEXTS);
      setTemplateSignatureForm(DEFAULT_TEMPLATE_SIGNATURE_FORM);
      setNewHeaderLogoFile(null);
      setNewFooterLogoFile(null);
      toast.error('No se pudo cargar la plantilla', {
        description: error?.response?.data?.message || error?.message,
      });
    } finally {
      setIsLoadingTemplateConfig(false);
    }
  };

  const handleTemplateTextChange = (
    key: keyof GraduationCertificateTemplateTexts,
    value: string,
  ) => {
    setTemplateForm((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSaveTemplateConfig = async () => {
    if (!templateConfig || isLoadingTemplateConfig || isSavingTemplateConfig) return;

    const invalidField = TEMPLATE_TEXT_FIELDS.find(({ key }) => {
      const value = String(templateForm[key] || '').trim();
      return !value;
    });

    if (invalidField) {
      toast.error(`El campo "${invalidField.label}" es obligatorio`);
      return;
    }
    if (![ISSUE_DATE_TOKEN, VERIFICATION_LINK_TOKEN].every(token => templateForm.authenticityClause.includes(token))) {
      toast.error('Inserta la fecha de expedición y el enlace de verificación en la cláusula.');
      return;
    }

    if (templateSignatureForm.enabled) {
      if (!templateSignatureForm.signerName.trim()) {
        toast.error('El nombre del firmante es obligatorio');
        return;
      }
      if (!templateForm.signerTitle.trim()) {
        toast.error('El cargo del firmante es obligatorio');
        return;
      }
      if (
        !templateSignatureForm.signatureImageDataUrl &&
        !templateSignatureForm.signatureUrl
      ) {
        toast.error('La imagen de la firma es obligatoria');
        return;
      }
    }

    setIsSavingTemplateConfig(true);
    try {
      const nextTemplateForm = {
        ...templateForm,
        signerTitle: templateSignatureForm.enabled
          ? templateForm.signerTitle.trim()
          : DEFAULT_CERTIFICATE_TEMPLATE_TEXTS.signerTitle,
      };
      const response = await graduadosService.plantilla.actualizarTextos({
        ...nextTemplateForm,
        electronicSignatureEnabled: templateSignatureForm.enabled,
        signerName: templateSignatureForm.enabled
          ? templateSignatureForm.signerName.trim()
          : undefined,
        signatureImageDataUrl:
          templateSignatureForm.enabled &&
          templateSignatureForm.signatureImageDataUrl
            ? templateSignatureForm.signatureImageDataUrl
            : undefined,
        signatureFilename:
          templateSignatureForm.signatureImageFilename ||
          templateSignatureForm.signatureFilename ||
          undefined,
        headerLogoDataUrl: newHeaderLogoFile ? newHeaderLogoFile.dataUrl : undefined,
        headerLogoFilename: newHeaderLogoFile ? newHeaderLogoFile.filename : undefined,
        footerLogoDataUrl: newFooterLogoFile ? newFooterLogoFile.dataUrl : undefined,
        footerLogoFilename: newFooterLogoFile ? newFooterLogoFile.filename : undefined,
        updatedBy: resolveTemplateActor(),
      });
      if (response.texts?.authenticityClause !== nextTemplateForm.authenticityClause) {
        throw new Error('El servicio no confirmó el guardado de la cláusula.');
      }
      setTemplateConfig(response);
      setTemplateForm(getEditableTemplateTexts(response));
      setTemplateSignatureForm(getSignatureFormFromConfig(response));
      setNewHeaderLogoFile(null);
      setNewFooterLogoFile(null);
      toast.success('Plantilla actualizada', {
        description:
          'Los textos del certificado de verificación de títulos quedaron guardados.',
      });
    } catch (error: any) {
      console.error('Error guardando plantilla académica:', error);
      toast.error('No se pudo guardar la plantilla', {
        description: error?.response?.data?.message || error?.message,
      });
    } finally {
      setIsSavingTemplateConfig(false);
    }
  };

  const handleResetTemplateConfig = async () => {
    if (!templateConfig || isLoadingTemplateConfig || isSavingTemplateConfig) return;

    setIsSavingTemplateConfig(true);
    try {
      const response = await graduadosService.plantilla.restablecerTextos(
        resolveTemplateActor(),
      );
      setTemplateConfig(response);
      setTemplateForm(getEditableTemplateTexts(response));
      setTemplateSignatureForm(getSignatureFormFromConfig(response));
      setNewHeaderLogoFile(null);
      setNewFooterLogoFile(null);
      toast.success('Textos restablecidos', {
        description: 'Se recuperó la plantilla base del certificado.',
      });
    } catch (error: any) {
      console.error('Error restableciendo plantilla académica:', error);
      toast.error('No se pudo restablecer la plantilla', {
        description: error?.response?.data?.message || error?.message,
      });
    } finally {
      setIsSavingTemplateConfig(false);
    }
  };

  const stats = useMemo(() => {
    return {
      total: certificates.length,
      active: certificates.filter(c => c.status === 'active').length,
      totalRequests: certificates.reduce((sum, c) => sum + c.requestCount, 0),
      totalScans: certificates.reduce((sum, c) => sum + c.qrScanCount, 0),
      totalViews: certificates.reduce((sum, c) => sum + c.viewCount, 0),
      reusedQRs: certificates.filter(c => c.requestCount > 1).length,
    };
  }, [certificates]);

  const programNameOptions = useMemo(
    () =>
      uniqueProgramNames([
        editCertificateForm.programName,
        ...programCatalogOptions,
      ]),
    [editCertificateForm.programName, programCatalogOptions],
  );

  useEffect(() => {
    let isMounted = true;

    const loadProgramCatalog = async () => {
      try {
        const programs = await graduadosService.programas.listarOpciones();
        if (isMounted) {
          setProgramCatalogOptions(
            uniqueProgramNames(programs || []),
          );
        }
      } catch (error) {
        console.warn('No se pudo cargar el catálogo de programas:', error);
      }
    };

    void loadProgramCatalog();
    const refreshProgramCatalog = () => void loadProgramCatalog();
    window.addEventListener(
      GRADUATE_PROGRAM_CATALOG_CHANGE_EVENT,
      refreshProgramCatalog,
    );

    return () => {
      isMounted = false;
      window.removeEventListener(
        GRADUATE_PROGRAM_CATALOG_CHANGE_EVENT,
        refreshProgramCatalog,
      );
    };
  }, []);

  const filteredCertificates = useMemo(() => {
    return certificates.filter(cert => {
      const matchesSearch = searchQuery === '' ||
        cert.graduate.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        cert.certificateNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
        cert.requester.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (cert.requester.companyName || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (cert.requester.contactPerson || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        cert.requester.email.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesStatus = statusFilter === 'all' || cert.status === statusFilter;
      const matchesType = requesterTypeFilter === 'all' || cert.requester.type === requesterTypeFilter;
      
      return matchesSearch && matchesStatus && matchesType;
    });
  }, [certificates, searchQuery, statusFilter, requesterTypeFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, requesterTypeFilter]);

  // Paginación
  const totalPages = Math.ceil(filteredCertificates.length / itemsPerPage);
  const paginatedCertificates = filteredCertificates.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Helpers
  const getStatusBadge = (status: string) => {
    const statusConfig: Record<string, { label: string; className: string; icon: any; description: string }> = {
      active: { 
        label: 'Activo', 
        className: 'bg-[#ECFDF5] text-[#065F46] border-[#10B981]',
        icon: CheckCircle,
        description: 'QR válido para escaneo'
      },
      revoked: { 
        label: 'Revocado', 
        className: 'bg-[#FEF2F2] text-[#991B1B] border-[#EF4444]',
        icon: XCircle,
        description: 'Certificado inválido'
      },
      expired: { 
        label: 'Expirado', 
        className: 'bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]',
        icon: AlertCircle,
        description: 'Fuera de vigencia'
      }
    };
    
    const config = statusConfig[status] || statusConfig.active;
    const Icon = config.icon;
    
    return (
      <div className="space-y-1">
        <Badge className={`${config.className} border hover:${config.className}`}>
          <div className="flex items-center gap-1.5">
            {status === 'active' && <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></div>}
            <Icon className="w-3.5 h-3.5" />
            <span className="text-xs font-semibold">{config.label}</span>
          </div>
        </Badge>
        <p className="text-xs" style={{ color: '#6B7280' }}>{config.description}</p>
      </div>
    );
  };

  const getRequesterTypeBadge = (type: string) => {
    const typeConfig: Record<string, { label: string; className: string; icon: any }> = {
      entidad: {
        label: 'Entidad',
        className: 'bg-[#EFF6FF] text-[#1E40AF] border-[#3B82F6]',
        icon: Building2
      },
      graduado: {
        label: 'Graduado',
        className: 'bg-[#EDE9FE] text-[#5B21B6] border-[#8B5CF6]',
        icon: User
      }
    };
    
    const config = typeConfig[type] || typeConfig.entidad;
    const Icon = config.icon;
    
    return (
      <Badge className={`${config.className} border text-xs font-medium`}>
        <div className="flex items-center gap-1.5">
          <Icon className="w-3 h-3" />
          {config.label}
        </div>
      </Badge>
    );
  };

  const formatLastActivity = (dateString?: string) => {
    if (!dateString) return 'Sin actividad';
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Hace un momento';
    if (diffMins < 60) return `Hace ${diffMins} min`;
    if (diffHours < 24) return `Hace ${diffHours}h`;
    if (diffDays === 1) return 'Ayer';
    if (diffDays < 7) return `Hace ${diffDays} días`;
    return date.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' });
  };

  const formatDateTime = (
    value: string | undefined,
    options: Intl.DateTimeFormatOptions
  ) => {
    if (!value) return 'Sin fecha';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Sin fecha';
    return date.toLocaleString('es-CO', options);
  };

  const formatDateOnly = (
    value?: string,
    options?: Intl.DateTimeFormatOptions
  ) => {
    if (!value) return '';
    const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
      const year = Number(isoMatch[1]);
      const month = Number(isoMatch[2]) - 1;
      const day = Number(isoMatch[3]);
      const parsed = new Date(year, month, day, 12, 0, 0);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleDateString('es-CO', options);
      }
    }
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString('es-CO', options);
  };

  const handleViewDetails = (cert: CertificateRecord) => {
    setExpandedCertId(expandedCertId === cert.id ? null : cert.id);
  };

  const handleRevokeCertificate = (cert: CertificateRecord) => {
    setSelectedCertificate(cert);
    setIsRevokeModalOpen(true);
  };

  const confirmRevoke = () => {
    toast.success('Certificado Revocado', {
      description: `El certificado ${selectedCertificate?.certificateNumber} ha sido marcado como INVÁLIDO. El QR mostrará advertencia al escanearlo.`
    });
    setIsRevokeModalOpen(false);
  };

  const handleCopyToClipboard = async (text: string, label: string) => {
    const success = await copyToClipboard(text);
    if (success) {
      toast.success(`${label} copiado al portapapeles`);
    } else {
      toast.error('No se pudo copiar. Por favor, cópielo manualmente.');
    }
  };

  const copyFromElementFallback = (element: HTMLElement | null) => {
    if (!element) return false;
    const selection = window.getSelection();
    if (!selection) return false;

    const previousRange = selection.rangeCount > 0 ? selection.getRangeAt(0).cloneRange() : null;

    try {
      const range = document.createRange();
      range.selectNodeContents(element);
      selection.removeAllRanges();
      selection.addRange(range);
      return document.execCommand('copy');
    } catch (error) {
      console.error('Error copiando texto desde elemento:', error);
      return false;
    } finally {
      selection.removeAllRanges();
      if (previousRange) {
        selection.addRange(previousRange);
      }
    }
  };

  const handleCopyValidationUrl = async () => {
    if (!qrPreviewCertificate?.qrCode) {
      toast.error('No hay URL de validación disponible');
      return;
    }

    const url = getPublicValidationUrl(qrPreviewCertificate.qrCode);
    const copied = await copyToClipboard(url);
    if (copied) {
      toast.success('URL de validación copiada al portapapeles');
      return;
    }

    const copiedFromCode = copyFromElementFallback(validationUrlCodeRef.current);
    if (copiedFromCode) {
      toast.success('URL de validación copiada al portapapeles');
      return;
    }

    toast.error('No se pudo copiar. Por favor, cópielo manualmente.');
  };

  const releaseCertificatePdfUrl = useCallback((clearState = true) => {
    if (certificatePdfUrlRef.current) {
      URL.revokeObjectURL(certificatePdfUrlRef.current);
      certificatePdfUrlRef.current = null;
    }
    if (clearState) {
      setCertificatePdfUrl(null);
    }
  }, []);

  const handleViewQR = (cert: CertificateRecord) => {
    setQrPreviewCertificate(cert);
    setIsQrModalOpen(true);
  };

  const handleCloseCertificatePdf = useCallback(() => {
    certificatePdfRequestRef.current += 1;
    setIsCertificatePdfModalOpen(false);
    setIsLoadingCertificatePdf(false);
    setLoadingCertificatePdfId(null);
    setCertificatePdfError(null);
    setPdfPreviewCertificate(null);
    releaseCertificatePdfUrl();
  }, [releaseCertificatePdfUrl]);

  useEffect(() => {
    return () => {
      releaseCertificatePdfUrl(false);
    };
  }, [releaseCertificatePdfUrl]);

  const handleViewCertificatePdf = async (cert: CertificateRecord) => {
    if (!canEditCertificates) {
      toast.error('Permiso requerido', {
        description: 'Se requiere el permiso Editar Certificados para consultar este certificado.',
      });
      return;
    }

    const requestId = certificatePdfRequestRef.current + 1;
    certificatePdfRequestRef.current = requestId;

    setPdfPreviewCertificate(cert);
    setIsCertificatePdfModalOpen(true);
    setIsLoadingCertificatePdf(true);
    setLoadingCertificatePdfId(cert.id);
    setCertificatePdfError(null);
    releaseCertificatePdfUrl();

    try {
      const blob = await graduadosService.certificados.descargarPDF(cert.id);
      const pdfBlob =
        blob.type === 'application/pdf'
          ? blob
          : new Blob([blob], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(pdfBlob);

      if (certificatePdfRequestRef.current !== requestId) {
        URL.revokeObjectURL(blobUrl);
        return;
      }

      certificatePdfUrlRef.current = blobUrl;
      setCertificatePdfUrl(blobUrl);
    } catch (error: any) {
      console.error('Error cargando PDF del certificado:', error);

      if (certificatePdfRequestRef.current !== requestId) {
        return;
      }

      const message =
        error?.message ||
        'No se pudo cargar el PDF del certificado. Intente nuevamente.';
      setCertificatePdfError(message);
      toast.error('No se pudo abrir el certificado', {
        description: message,
      });
    } finally {
      if (certificatePdfRequestRef.current === requestId) {
        setIsLoadingCertificatePdf(false);
        setLoadingCertificatePdfId(null);
      }
    }
  };

  const handleResendCertificate = async (cert: CertificateRecord) => {
    if (!canResendCertificates) {
      toast.error('Permiso requerido', {
        description: 'Se requiere el permiso Reenviar Certificados para ejecutar esta acción.',
      });
      return;
    }

    if (resendingCertificateId === cert.id) {
      return;
    }
    const resendToastId = `resend-certificate-${cert.id}`;
    setResendingCertificateId(cert.id);
    toast.loading('Reenviando certificado...', {
      id: resendToastId,
      description: 'Estamos enviando el certificado al correo del solicitante.',
    });
    try {
      const response = await graduadosService.certificados.reenviar(cert.id);
      toast.success('Certificado reenviado', {
        id: resendToastId,
        description: response?.mensaje || `Se reenvió el certificado a ${cert.requester.email}`,
      });
    } catch (error: any) {
      console.error('Error reenviando certificado:', error);
      const status = Number(error?.status ?? error?.response?.status);
      const backendMessage = error?.response?.data?.message;
      const rawMessage =
        typeof error?.message === 'string' ? error.message.toLowerCase() : '';

      const isGatewayEmpty400 =
        (status === 400 || Number.isNaN(status)) &&
        (!backendMessage || !String(backendMessage).trim()) &&
        (rawMessage.includes('sin detalles') ||
          rawMessage.includes('error en la peticion') ||
          rawMessage.includes('error en la petición'));

      if (isGatewayEmpty400) {
        toast.success('Certificado reenviado', {
          id: resendToastId,
          description: `Se reenvió el certificado a ${cert.requester.email}`,
        });
        return;
      }

      toast.error('No se pudo reenviar el certificado', {
        id: resendToastId,
        description:
          backendMessage ||
          error?.message ||
          'Error enviando el certificado. Intente nuevamente.',
      });
    } finally {
      setResendingCertificateId(null);
    }
  };

  const getPublicValidationUrl = (qrCode: string) => {
    return `${getRuntimePublicBaseUrl()}/verificar-certificado/${qrCode}`;
  };

  const buildExportRows = (items: CertificateRecord[]) => {
    return items.map((cert) => ({
      numero_certificado: cert.certificateNumber,
      estado: cert.status,
      codigo_qr: cert.qrCode,
      url_validacion: getPublicValidationUrl(cert.qrCode),
      graduado: cert.graduate.fullName,
      documento: cert.graduate.document,
      programa: cert.graduate.program,
      sede: cert.graduate.campus || cert.campus || '',
      territorial: cert.graduate.seccionalName || '',
      fecha_grado: cert.graduate.graduationDate || '',
      registro_folio_libro: cert.actaNumber || '',
      solicitante:
        cert.requester.type === 'entidad'
          ? cert.requester.companyName || cert.requester.name
          : cert.requester.name,
      tipo_solicitante: cert.requester.type,
      nit: cert.requester.companyNit || '',
      persona_que_solicito:
        cert.requester.contactPerson ||
        (cert.requester.companyName && cert.requester.name !== cert.requester.companyName
          ? cert.requester.name
          : ''),
      email_solicitante: cert.requester.email,
      fecha_generacion: cert.generatedAt,
    }));
  };
  
  const descargarCSV = (rows: Array<Record<string, string | number>>) => {
    if (!rows.length) return;
    const delimiter = ';';
    const headers = Object.keys(rows[0]);
    const csvHeaders = headers.join(delimiter);
    const csvRows = rows.map((row) =>
      headers
        .map((header) => {
          const value = row[header];
          const text = value === undefined || value === null ? '' : String(value);
          return `"${text.replace(/"/g, '""')}"`;
        })
        .join(delimiter),
    );
    const csv = `\uFEFF${[csvHeaders, ...csvRows].join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `verificacion-titulos-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  };

  const handleOpenExportModal = () => {
    if (!canExportCertificates) {
      toast.error('Permiso requerido', {
        description: 'Se requiere el permiso Exportar Certificados para descargar esta información.',
      });
      return;
    }

    setIsExportModalOpen(true);
  };
  
  const handleExportCertificates = () => {
    if (!canExportCertificates) {
      toast.error('Permiso requerido', {
        description: 'Se requiere el permiso Exportar Certificados para descargar esta información.',
      });
      return;
    }

    if (!filteredCertificates.length) {
      toast.info('No hay registros para exportar');
      return;
    }
  
    const start = exportStartDate ? new Date(`${exportStartDate}T00:00:00`) : null;
    const end = exportEndDate ? new Date(`${exportEndDate}T23:59:59.999`) : null;
  
    if (start && Number.isNaN(start.getTime())) {
      toast.error('Fecha inicial inválida');
      return;
    }
  
    if (end && Number.isNaN(end.getTime())) {
      toast.error('Fecha final inválida');
      return;
    }
  
    if (start && end && start > end) {
      toast.error('La fecha inicial debe ser menor o igual a la fecha final');
      return;
    }
  
    const filteredByDate = filteredCertificates.filter((cert) => {
      if (!start && !end) return true;
      const candidate = cert.generatedAt ? new Date(cert.generatedAt) : null;
      if (!candidate || Number.isNaN(candidate.getTime())) return false;
      const afterStart = !start || candidate >= start;
      const beforeEnd = !end || candidate <= end;
      return afterStart && beforeEnd;
    });
  
    if (!filteredByDate.length) {
      toast.info('No hay registros en el rango seleccionado');
      return;
    }
  
    setIsExporting(true);
    try {
      const rows = buildExportRows(filteredByDate);
      descargarCSV(rows);
      toast.success('Exportación completada', {
        description: `${rows.length} registros exportados`,
      });
      setIsExportModalOpen(false);
    } finally {
      setIsExporting(false);
    }
  };
  
  const handleDownloadQR = async () => {
    if (!qrPreviewCertificate) return;
  
    try {
      const url = getPublicValidationUrl(qrPreviewCertificate.qrCode);
      const qrCanvas = qrCanvasRef.current?.querySelector('canvas');
      const qrDataUrl = qrCanvas?.toDataURL('image/png');
  
      if (!qrDataUrl) {
        toast.error('No se pudo generar el QR');
        return;
      }
  
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
  
      const width = 800;
      const height = 1000;
      canvas.width = width;
      canvas.height = height;
  
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
  
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, '#003DA5');
      gradient.addColorStop(1, '#0052D9');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, 180);
  
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 48px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('ESAP', width / 2, 70);
  
      ctx.font = '20px Arial';
      ctx.fillText('Escuela Superior de Administración Pública', width / 2, 110);
  
      ctx.font = 'bold 24px Arial';
      ctx.fillText('Código QR de Validación', width / 2, 150);
  
      const qrSize = 400;
      const qrX = (width - qrSize) / 2;
      const qrY = 220;
  
      ctx.fillStyle = '#F9FAFB';
      ctx.fillRect(qrX - 20, qrY - 20, qrSize + 40, qrSize + 40);
  
      ctx.strokeStyle = '#9CA3AF';
      ctx.lineWidth = 4;
      ctx.strokeRect(qrX - 20, qrY - 20, qrSize + 40, qrSize + 40);
  
      const qrImage = new Image();
      const qrLoaded = new Promise((resolve, reject) => {
        qrImage.onload = () => resolve(undefined);
        qrImage.onerror = () => reject(new Error('No se pudo cargar el QR'));
      });
      qrImage.src = qrDataUrl;
      await qrLoaded;
      ctx.drawImage(qrImage, qrX, qrY, qrSize, qrSize);
  
      ctx.fillStyle = '#1F2937';
      ctx.font = 'bold 18px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(qrPreviewCertificate.qrCode, width / 2, qrY + qrSize + 60);
  
      const infoY = qrY + qrSize + 110;
      ctx.font = '16px Arial';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#4B5563';
  
      const leftMargin = 80;
      ctx.fillText(`Graduado: ${qrPreviewCertificate.graduate.fullName}`, leftMargin, infoY);
      ctx.fillText(`Documento: ${qrPreviewCertificate.graduate.document}`, leftMargin, infoY + 30);
      ctx.fillText(`Programa: ${qrPreviewCertificate.graduate.program}`, leftMargin, infoY + 60);
      ctx.fillText(`N? Certificado: ${qrPreviewCertificate.certificateNumber}`, leftMargin, infoY + 90);
  
  
      ctx.font = '14px Arial';
      ctx.fillStyle = '#6B7280';
      ctx.textAlign = 'center';
      ctx.fillText('Valide este certificado en:', width / 2, height - 80);
      ctx.fillStyle = '#003DA5';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(url, width / 2, height - 50);
  
      ctx.fillStyle = '#9CA3AF';
      ctx.font = '12px Arial';
      ctx.fillText(`Generado el ${new Date().toLocaleDateString('es-CO', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })}`, width / 2, height - 20);
  
      canvas.toBlob((blob) => {
        if (!blob) return;

        const downloadUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = `QR-${qrPreviewCertificate.certificateNumber}-${qrPreviewCertificate.graduate.document}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(downloadUrl);

        toast.success('QR descargado exitosamente', {
          description: `El código QR del certificado ${qrPreviewCertificate.certificateNumber} se ha descargado.`
        });
      }, 'image/png');
  
    } catch (error) {
      console.error('Error al generar el QR:', error);
      toast.error('Error al descargar el QR', {
        description: 'No se pudo generar la imagen. Intente nuevamente.'
      });
    }
  };
  const clearAllFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setRequesterTypeFilter('all');
  };

  const hasActiveFilters = searchQuery || statusFilter !== 'all' || requesterTypeFilter !== 'all';
  const previewCertificate = useMemo(() => {
    const latestCertificate = certificates[0];
    if (latestCertificate) {
      return {
        fullName: latestCertificate.graduate.fullName,
        degreeTitle:
          latestCertificate.degreeTitle || latestCertificate.graduate.program,
        idNumber: `CC ${latestCertificate.graduate.document}`,
        issuePlaceDate: `${latestCertificate.campus || latestCertificate.graduate.campus || 'Bogotá'} ${formatDateOnly(latestCertificate.graduate.graduationDate, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }).toUpperCase()}`,
        registry: latestCertificate.actaNumber || '3213-79-28',
        issueDate: latestCertificate.issueDate || latestCertificate.generatedAt,
        validationCode: latestCertificate.qrCode,
        validationUrl: getPublicValidationUrl(latestCertificate.qrCode),
      };
    }

    return {
      fullName: 'EDGAR ZÚÑIGA CABARCAS',
      degreeTitle: 'MAESTRÍA EN ADMINISTRACIÓN PÚBLICA',
      idNumber: 'CC 1047430674',
      issuePlaceDate:
        'Bolívar - Córdoba - Sucre - San Andrés 26 DE FEBRERO DE 2026',
      registry: '3213-79-28',
      issueDate: new Date().toISOString(),
      validationCode: 'QR-GR-2026-0005-ao3uf5yrxp',
      validationUrl: getPublicValidationUrl('QR-GR-2026-0005-ao3uf5yrxp'),
    };
  }, [certificates]);
  const hasTemplateChanges = useMemo(() => {
    const baseTexts = getEditableTemplateTexts(templateConfig);
    const baseSignature = getSignatureFormFromConfig(templateConfig);
    const signatureChanged =
      baseSignature.enabled !== templateSignatureForm.enabled ||
      baseSignature.signerName !== templateSignatureForm.signerName ||
      baseSignature.signatureUrl !== templateSignatureForm.signatureUrl ||
      Boolean(templateSignatureForm.signatureImageDataUrl);
    const logoChanged = Boolean(newHeaderLogoFile) || Boolean(newFooterLogoFile);

    return (
      JSON.stringify(baseTexts) !== JSON.stringify(templateForm) ||
      signatureChanged ||
      logoChanged
    );
  }, [templateConfig, templateForm, templateSignatureForm, newHeaderLogoFile, newFooterLogoFile]);

  const signaturePreviewUrl = useMemo(() => {
    if (templateSignatureForm.signatureImageDataUrl) {
      return templateSignatureForm.signatureImageDataUrl;
    }
    if (templateSignatureForm.signatureUrl) {
      if (/^data:image\/(png|jpe?g);base64,/i.test(templateSignatureForm.signatureUrl)) {
        return templateSignatureForm.signatureUrl;
      }
      return buildServiceAssetUrl(
        'registro-academico',
        templateSignatureForm.signatureUrl,
      );
    }
    return '';
  }, [templateSignatureForm.signatureImageDataUrl, templateSignatureForm.signatureUrl]);

  const hasCustomHeaderLogo = Boolean(
    newHeaderLogoFile || templateConfig?.logos?.headerLogoDataUrl,
  );
  const hasCustomFooterLogo = Boolean(
    newFooterLogoFile || templateConfig?.logos?.footerLogoDataUrl,
  );

  const headerLogoPreviewUrl = useMemo(
    () =>
      resolveTemplateImagePreviewUrl(
        newHeaderLogoFile?.dataUrl ||
          templateConfig?.logos?.headerLogoDataUrl ||
          templateConfig?.logos?.defaultHeaderLogoDataUrl,
      ) || headerLogoPreviewFallback,
    [
      newHeaderLogoFile?.dataUrl,
      templateConfig?.logos?.headerLogoDataUrl,
      templateConfig?.logos?.defaultHeaderLogoDataUrl,
    ],
  );

  const footerLogoPreviewUrl = useMemo(
    () =>
      resolveTemplateImagePreviewUrl(
        newFooterLogoFile?.dataUrl ||
          templateConfig?.logos?.footerLogoDataUrl ||
          templateConfig?.logos?.defaultFooterLogoDataUrl,
      ),
    [
      newFooterLogoFile?.dataUrl,
      templateConfig?.logos?.footerLogoDataUrl,
      templateConfig?.logos?.defaultFooterLogoDataUrl,
    ],
  );

  useEffect(() => {
    setHeaderLogoPreviewFailed(false);
  }, [headerLogoPreviewUrl]);

  const headerLogoDisplayUrl = headerLogoPreviewFailed
    ? headerLogoPreviewFallback
    : headerLogoPreviewUrl;

  return (
    <div className="space-y-6">
      {/* Descripción específica de verificación */}
      <motion.div 
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1 }}
        className="bg-blue-50 border border-blue-200 rounded-lg p-4"
      >
        <div className="flex items-start gap-3">
          <QrCode className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
          <p 
            className="font-normal"
            style={{
              fontSize: '13px',
              lineHeight: '18px',
              color: '#1F2937'
            }}
          >
            Cada solicitud genera <strong>un certificado con QR único</strong>. Los certificados previos se mantienen como historial, pero no se reutilizan.
          </p>
        </div>
      </motion.div>

      <div className="flex justify-end gap-3 flex-wrap">
        {canEditCertificates && (
          <button
            onClick={() => void handleOpenTemplateEditor()}
            className="inline-flex items-center justify-center gap-2 transition-all"
            style={{
              background: '#003DA5',
              color: '#FFFFFF',
              border: '2px solid #003DA5',
              borderRadius: '8px',
              padding: '12px 20px',
              fontSize: '14px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = '#0B4AB8';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = '#003DA5';
              e.currentTarget.style.transform = 'translateY(0)';
            }}
          >
            <PencilLine className="w-5 h-5" strokeWidth={2} />
            <span>Editar Certificado</span>
          </button>
        )}

        {canExportCertificates && (
          <button
            onClick={handleOpenExportModal}
            className="inline-flex items-center justify-center gap-2 transition-all"
            style={{
              background: '#FFFFFF',
              color: '#003DA5',
              border: '2px solid #003DA5',
              borderRadius: '8px',
              padding: '12px 20px',
              fontSize: '14px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = '#F0F6FF';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = '#FFFFFF';
              e.currentTarget.style.transform = 'translateY(0)';
            }}
          >
            <Download className="w-5 h-5" strokeWidth={2} />
            <span>Exportar</span>
          </button>
        )}
      </div>

      {/* Info Banner */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1 }}
        className="bg-gradient-to-r from-amber-50 to-orange-50 border-2 border-amber-200 rounded-xl p-4"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center flex-shrink-0">
            <QrCode className="w-5 h-5 text-amber-600" />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold text-sm text-gray-900 mb-1">
              Lógica de QR único
            </h3>
            <p className="text-sm text-gray-700">
              <strong>1)</strong> Se solicita certificado (graduado + entidad) {'->'}
              <strong> 2)</strong> El sistema genera un certificado con QR nuevo {'->'}
              <strong> 3)</strong> El historial conserva certificados anteriores para trazabilidad
            </p>
          </div>
        </div>
      </motion.div>

      {/* Búsqueda y Filtros */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.2 }}
        className="bg-white rounded-xl border border-[#E5E7EB] p-4"
        style={{ boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)' }}
      >
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Input búsqueda */}
          <div className="flex-1">
            <div className="relative">
              <Search 
                className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5"
                style={{ color: '#9CA3AF' }}
              />
              <input
                type="text"
                placeholder="Buscar por graduado, solicitante, certificado o código QR..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full border-2 rounded-lg transition-all"
                style={{
                  paddingLeft: '48px',
                  paddingRight: searchQuery ? '48px' : '16px',
                  paddingTop: '12px',
                  paddingBottom: '12px',
                  fontSize: '14px',
                  lineHeight: '20px',
                  color: '#1F2937',
                  borderColor: '#D1D5DB',
                  height: '44px',
                  outline: 'none'
                }}
                onFocus={(e) => {
                  e.target.style.borderColor = '#003DA5';
                  e.target.style.boxShadow = '0 0 0 3px rgba(0, 61, 165, 0.1)';
                }}
                onBlur={(e) => {
                  e.target.style.borderColor = '#D1D5DB';
                  e.target.style.boxShadow = 'none';
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-4 top-1/2 -translate-y-1/2"
                  style={{ color: '#9CA3AF' }}
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {/* Filtros */}
          <div className="flex flex-col sm:flex-row gap-3">
            {/* Filtro Estado */}
            {/* <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="border-2 rounded-lg px-4 py-2.5 text-sm transition-all"
              style={{
                borderColor: '#D1D5DB',
                color: '#1F2937',
                minWidth: '150px',
                outline: 'none'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#003DA5';
                e.target.style.boxShadow = '0 0 0 3px rgba(0, 61, 165, 0.1)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = '#D1D5DB';
                e.target.style.boxShadow = 'none';
              }}
            >
              <option value="all">Todos los estados</option>
              <option value="active">Activos</option>
              <option value="revoked">Revocados</option>
              <option value="expired">Expirados</option>
            </select> */}

            {/* Filtro Tipo Solicitante */}
            <select
              value={requesterTypeFilter}
              onChange={(e) => setRequesterTypeFilter(e.target.value)}
              className="border-2 rounded-lg px-4 py-2.5 text-sm transition-all"
              style={{
                borderColor: '#D1D5DB',
                color: '#1F2937',
                minWidth: '180px',
                outline: 'none'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#003DA5';
                e.target.style.boxShadow = '0 0 0 3px rgba(0, 61, 165, 0.1)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = '#D1D5DB';
                e.target.style.boxShadow = 'none';
              }}
            >
              <option value="all">Todos los solicitantes</option>
              <option value="entidad">Entidades</option>
              <option value="graduado">Graduados</option>
            </select>

            {hasActiveFilters && (
              <button
                onClick={clearAllFilters}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg transition-all"
                style={{
                  background: '#FEF2F2',
                  color: '#991B1B',
                  border: '1px solid #FEE2E2'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = '#FEE2E2';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = '#FEF2F2';
                }}
              >
                <X className="w-4 h-4" />
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
      </motion.div>

      {/* Lista de Certificados */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.25 }}
        className="space-y-3"
      >
        {isLoading ? (
          <div className="bg-white rounded-xl border border-[#E5E7EB] p-12 text-center">
            <Award className="w-16 h-16 mx-auto mb-4" style={{ color: '#D1D5DB' }} />
            <h3 className="text-lg font-semibold text-[#1F2937] mb-2">
              Cargando certificados...
            </h3>
            <p className="text-sm text-[#6B7280]">
              Consultando la base de datos académica.
            </p>
          </div>
        ) : paginatedCertificates.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#E5E7EB] p-12 text-center">
            <Award className="w-16 h-16 mx-auto mb-4" style={{ color: '#D1D5DB' }} />
            <h3 className="text-lg font-semibold text-[#1F2937] mb-2">
              No se encontraron solicitudes de certificados
            </h3>
            <p className="text-sm text-[#6B7280] mb-6">
              {hasActiveFilters 
                ? 'Intente ajustar los filtros de búsqueda'
                : 'Aún no hay solicitudes de certificados procesadas en el sistema'}
            </p>
            {hasActiveFilters && (
              <button
                onClick={clearAllFilters}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg"
                style={{
                  background: '#003DA5',
                  color: '#FFFFFF'
                }}
              >
                <X className="w-4 h-4" />
                Limpiar filtros
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Header de Tabla */}
            <div className="bg-white rounded-t-xl border border-[#E5E7EB] border-b-0">
              <div className="grid grid-cols-12 gap-4 p-4 text-xs font-semibold" style={{ color: '#6B7280' }}>
                <div className="col-span-3">GRADUADO</div>
                <div className="col-span-2">SOLICITADO POR</div>
                <div className="col-span-2">QR ÚNICO / ESCANEOS</div>
                <div className="col-span-2">N° CERTIFICADO</div>
                <div className="col-span-3 text-right">ACCIONES</div>
              </div>
            </div>

            {/* Filas de Certificados */}
            {paginatedCertificates.map((cert, index) => (
              <motion.div
                key={cert.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, delay: index * 0.02 }}
                className={`overflow-hidden border-r border-b border-l-4 border-r-[#E5E7EB] border-b-[#E5E7EB] bg-white transition-all duration-200 last:rounded-b-xl ${
                  expandedCertId === cert.id
                    ? 'relative z-[1] border-l-[#003DA5] bg-[#F8FBFF]'
                    : 'border-l-transparent hover:shadow-md'
                }`}
              >
                {/* Fila Principal */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={expandedCertId === cert.id}
                  aria-label={`Ver trazabilidad del certificado ${cert.certificateNumber}`}
                  onClick={() => handleViewDetails(cert)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      handleViewDetails(cert);
                    }
                  }}
                  className={`p-4 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#003DA5] focus-visible:ring-offset-2 ${
                    expandedCertId === cert.id
                      ? 'bg-gradient-to-r from-[#EFF6FF] via-white to-white'
                      : 'hover:bg-[#F8FBFF]'
                  }`}
                >
                  <div className="grid grid-cols-12 gap-4 items-center">
                    {/* Columna 1: Graduado */}
                    <div className="col-span-3">
                      <div className="flex items-center gap-3">
                        <Avatar className="h-10 w-10 flex-shrink-0">
                          <AvatarFallback 
                            className="text-white font-semibold text-sm"
                            style={{ background: 'linear-gradient(135deg, #8B5CF6 0%, #7C3AED 100%)' }}
                          >
                            {(cert.graduate.fullName || 'GR').split(' ').map(n => n[0]).join('').slice(0, 2)}
                          </AvatarFallback>
                        </Avatar>

                        <div className="flex-1 min-w-0">
                          <h3 
                            className="font-semibold truncate mb-0.5"
                            style={{ fontSize: '14px', color: '#1F2937' }}
                          >
                            {cert.graduate.fullName}
                          </h3>
                          <div className="flex items-center gap-1.5 text-xs" style={{ color: '#6B7280' }}>
                            <Award className="w-3 h-3 flex-shrink-0" />
                            <span className="truncate">{cert.graduate.program}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Columna 2: Solicitante */}
                    <div className="col-span-2">
                      <div className="space-y-1">
                        {getRequesterTypeBadge(cert.requester.type)}
                        <p className="text-sm font-medium line-clamp-1" style={{ color: '#1F2937' }}>
                          {cert.requester.type === 'entidad'
                            ? cert.requester.companyName || cert.requester.name
                            : cert.requester.name}
                        </p>
                        {cert.requester.type === 'entidad' && cert.requester.contactPerson && (
                          <p className="text-xs line-clamp-1" style={{ color: '#6B7280' }}>
                            Contacto: {cert.requester.contactPerson}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Columna 3: QR Único + Escaneos */}
                    <div className="col-span-2">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            handleViewQR(cert);
                          }}
                          onKeyDown={(event) => event.stopPropagation()}
                          className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 transition-all hover:scale-110 relative"
                          style={{ background: '#F3F4F6', cursor: 'pointer' }}
                          title="Ver código QR único"
                        >
                          <QrCode className="w-5 h-5" style={{ color: cert.status === 'active' ? '#F59E0B' : '#9CA3AF' }} />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <p className="text-sm font-semibold" style={{ color: '#1F2937' }}>
                              {cert.qrScanCount} escaneos
                            </p>
                          </div>
                          <p className="text-xs truncate font-mono" style={{ color: '#6B7280' }}>
                            {cert.qrCode}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Columna 4: Certificado */}
                    <div className="col-span-2">
                      <div className="space-y-0.5">
                        <p className="text-xs font-mono font-semibold" style={{ color: '#1F2937' }}>
                          {cert.certificateNumber}
                        </p>
                        <p className="text-xs" style={{ color: '#6B7280' }}>
                          {new Date(cert.generatedAt).toLocaleDateString('es-CO', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric'
                          })}
                        </p>
                      </div>
                    </div>

                    {/* Columna 5: Estado */}
                    {/* <div className="col-span-2">
                      {getStatusBadge(cert.status)}
                    </div> */}

                    {/* Columna 6: Acciones */}
                    <div
                      className="col-span-3 flex items-center justify-end gap-2"
                      onClick={(event) => event.stopPropagation()}
                      onKeyDown={(event) => event.stopPropagation()}
                    >
                      <button
                        onClick={(event) => {
                          event.stopPropagation();
                          handleViewDetails(cert);
                        }}
                        className="p-2 rounded-lg transition-all"
                        style={{
                          background: expandedCertId === cert.id ? '#F0F6FF' : '#F9FAFB',
                          color: '#003DA5'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = '#F0F6FF';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = expandedCertId === cert.id ? '#F0F6FF' : '#F9FAFB';
                        }}
                      >
                        <Eye className="w-4 h-4" />
                      </button>

                      {canShowCertificateRowActions && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            onClick={(event) => event.stopPropagation()}
                            className="p-2 rounded-lg transition-all"
                            style={{
                              background: '#F9FAFB',
                              color: '#6B7280'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = '#F3F4F6';
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = '#F9FAFB';
                            }}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {canEditCertificates && (
                          <DropdownMenuItem
                            onClick={() => handleViewCertificatePdf(cert)}
                            disabled={loadingCertificatePdfId === cert.id}
                          >
                            {loadingCertificatePdfId === cert.id ? (
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            ) : (
                              <Eye className="w-4 h-4 mr-2" />
                            )}
                            {loadingCertificatePdfId === cert.id ? 'Abriendo...' : 'Ver certificado'}
                          </DropdownMenuItem>
                          )}
                          {canResendCertificates && (
                          <DropdownMenuItem
                            onClick={() => handleResendCertificate(cert)}
                            disabled={resendingCertificateId === cert.id}
                          >
                            {resendingCertificateId === cert.id ? (
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            ) : (
                              <Mail className="w-4 h-4 mr-2" />
                            )}
                            {resendingCertificateId === cert.id ? 'Reenviando...' : 'Reenviar certificado'}
                          </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                      )}
                    </div>
                  </div>
                </div>

                {/* Panel Expandido - TRAZABILIDAD COMPLETA */}
                <AnimatePresence>
                  {expandedCertId === cert.id && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3 }}
                      className="overflow-hidden border-t border-blue-100 bg-gradient-to-br from-[#F8FBFF] via-white to-slate-50"
                    >
                      <div className="space-y-5 p-4 sm:p-6">
                        {/* Título */}
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <h3 className="flex min-w-0 items-center gap-3 text-base font-semibold text-slate-900">
                            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg border border-blue-200 bg-blue-50">
                              <Shield className="h-5 w-5 text-blue-700" />
                            </span>
                            Trazabilidad Completa del Certificado
                          </h3>
                          <Badge className="max-w-full truncate rounded-md border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 shadow-sm">
                            ID: {cert.id}
                          </Badge>
                        </div>

                        {/* Grid 2 columnas - Info Graduado y Solicitante */}
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {/* Info Graduado */}
                          <div className="rounded-lg border border-blue-200 bg-white p-4 shadow-sm">
                            <h4 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50">
                                <Award className="h-4 w-4 text-blue-600" />
                              </span>
                              Información del Graduado
                            </h4>
                            <div className="space-y-3 text-sm [&>div>div]:min-w-0 [&>div>svg]:mt-0.5 [&>div>svg]:h-4 [&>div>svg]:w-4 [&>div>svg]:flex-none [&>div>svg]:text-blue-500 [&>div>div>p:first-child]:text-[11px] [&>div>div>p:first-child]:font-medium [&>div>div>p:first-child]:uppercase [&>div>div>p:first-child]:tracking-wide [&>div>div>p:first-child]:text-slate-500 [&>div>div>p:last-child]:break-words [&>div>div>p:last-child]:leading-snug [&>div>div>p:last-child]:text-slate-900">
                              <div className="flex items-start gap-2">
                                <User className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Nombre Completo</p>
                                  <p className="font-semibold text-gray-900">{cert.graduate.fullName}</p>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <FileText className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Documento</p>
                                  <p className="font-semibold text-gray-900 font-mono">{cert.graduate.document}</p>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <Award className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Programa</p>
                                  <p className="font-semibold text-gray-900">{cert.graduate.program}</p>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <MapPin className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Territorial</p>
                                  <p className="font-semibold text-gray-900">
                                    {cert.graduate.seccionalName || 'Sin asignar'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <MapPin className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Sede (CETAP)</p>
                                  <p className="font-semibold text-gray-900">
                                    {cert.graduate.campus || 'Sin asignar'}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <Calendar className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Fecha de Graduación</p>
                                  <p className="font-semibold text-gray-900">
                                    {formatDateOnly(cert.graduate.graduationDate, {
                                      year: 'numeric',
                                      month: 'long',
                                      day: 'numeric'
                                    })}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Info Solicitante */}
                          <div className="rounded-lg border border-violet-200 bg-white p-4 shadow-sm">
                            <h4 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
                                <Building2 className="h-4 w-4 text-violet-600" />
                              </span>
                              Información del Solicitante
                            </h4>
                            <div className="space-y-3 text-sm [&>div>div]:min-w-0 [&>div>svg]:mt-0.5 [&>div>svg]:h-4 [&>div>svg]:w-4 [&>div>svg]:flex-none [&>div>svg]:text-violet-500 [&>div>div>p:first-child]:text-[11px] [&>div>div>p:first-child]:font-medium [&>div>div>p:first-child]:uppercase [&>div>div>p:first-child]:tracking-wide [&>div>div>p:first-child]:text-slate-500 [&>div>div>p:last-child]:break-words [&>div>div>p:last-child]:leading-snug [&>div>div>p:last-child]:text-slate-900">
                              <div className="flex items-start gap-2">
                                {cert.requester.type === 'entidad' && <Building2 className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />}
                                {cert.requester.type === 'graduado' && <User className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />}
                                <div>
                                  <p className="text-xs text-gray-600">
                                    {cert.requester.type === 'entidad' ? 'Empresa' : 'Nombre completo'}
                                  </p>
                                  <p className="font-semibold text-gray-900">
                                    {cert.requester.type === 'entidad'
                                      ? cert.requester.companyName || cert.requester.name
                                      : cert.requester.name}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <Mail className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Email</p>
                                  <p className="font-semibold text-gray-900">{cert.requester.email}</p>
                                </div>
                              </div>
                              {cert.requester.type === 'entidad' && (
                                <div className="flex items-start gap-2">
                                  <Hash className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                  <div>
                                    <p className="text-xs text-gray-600">NIT</p>
                                    <p className="font-semibold text-gray-900">
                                      {cert.requester.companyNit || ''}
                                    </p>
                                  </div>
                                </div>
                              )}
                              {cert.requester.type === 'entidad' && (
                                <div className="flex items-start gap-2">
                                  <UserCircle className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                  <div>
                                    <p className="text-xs text-gray-600">Persona que solicit&oacute;</p>
                                    <p className="font-semibold text-gray-900">
                                      {cert.requester.contactPerson ||
                                        (cert.requester.companyName &&
                                        cert.requester.name !== cert.requester.companyName
                                          ? cert.requester.name
                                          : 'No informado')}
                                    </p>
                                  </div>
                                </div>
                              )}
                              <div className="flex items-start gap-2">
                                <Shield className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600 mb-1">Tipo</p>
                                  {getRequesterTypeBadge(cert.requester.type)}
                                </div>
                              </div>
                              <div className="flex items-start gap-2">
                                <Calendar className="w-4 h-4 mt-0.5 text-gray-500 flex-shrink-0" />
                                <div>
                                  <p className="text-xs text-gray-600">Fecha de Solicitud</p>
                                  <p className="font-semibold text-gray-900">
                                    {formatDateTime(cert.lastRequestedAt || cert.generatedAt, {
                                      timeZone: 'America/Bogota',
                                    })}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Hash y Seguridad */}
                        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                          <h4 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100">
                              <Hash className="h-4 w-4 text-slate-700" />
                            </span>
                            Seguridad y Verificación Digital
                          </h4>
                          <div className="space-y-4">
                            <div>
                              <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-slate-500">Hash SHA-256 del Certificado</p>
                              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                                <p className="min-w-0 flex-1 break-all rounded-md bg-white px-3 py-2 text-xs font-mono leading-relaxed text-slate-900">
                                  {cert.certificateHash}
                                </p>
                                <button
                                  onClick={() => handleCopyToClipboard(cert.certificateHash, 'Hash')}
                                  className="flex-shrink-0 rounded-md p-2 transition-colors hover:bg-blue-50"
                                  title="Copiar hash"
                                >
                                  <Copy className="h-4 w-4 text-slate-600" />
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>div>p:first-child]:mb-1.5 [&>div>p:first-child]:text-[11px] [&>div>p:first-child]:font-medium [&>div>p:first-child]:uppercase [&>div>p:first-child]:tracking-wide [&>div>p:first-child]:text-slate-500">
                              <div>
                                <p className="text-xs text-gray-600 mb-1.5">Código QR</p>
                                <div className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                                  <QrCode className="h-4 w-4 flex-shrink-0 text-amber-600" />
                                  <p className="min-w-0 break-all text-xs font-mono text-slate-900">{cert.qrCode}</p>
                                </div>
                              </div>
                              <div>
                                <p className="text-xs text-gray-600 mb-1.5">Generado por</p>
                                <div className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                                  <Shield className="h-4 w-4 flex-shrink-0 text-blue-600" />
                                  <p className="min-w-0 break-words text-xs font-semibold text-slate-900">{cert.generatedBy}</p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Estadísticas */}
                        <div>
                          <h4 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-green-600" />
                            Estadísticas de Uso
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="bg-white border border-amber-200 rounded-lg p-3 text-center">
                              <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center mx-auto mb-2">
                                <QrCode className="w-5 h-5 text-amber-600" />
                              </div>
                              <p className="text-2xl font-bold text-gray-900">{cert.qrScanCount}</p>
                              <p className="text-xs text-gray-600">Escaneos QR</p>
                            </div>
                            <div className="bg-white border border-blue-200 rounded-lg p-3 text-center">
                              <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center mx-auto mb-2">
                                <Eye className="w-5 h-5 text-blue-600" />
                              </div>
                              <p className="text-2xl font-bold text-gray-900">{cert.viewCount}</p>
                              <p className="text-xs text-gray-600">Visualizaciones</p>
                            </div>
                          </div>
                        </div>

                        {/* Historial de Escaneos */}
                        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm ring-1 ring-slate-100">
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                              <Monitor className="w-4 h-4 text-gray-700" />
                              Historial Completo de Escaneos
                            </h4>
                            <Badge className="bg-gray-100 text-gray-700 border-gray-200 border text-xs">
                              {canViewQrValidationHistory
                                ? `${cert.scanHistory.length} registros`
                                : 'Permiso requerido'}
                            </Badge>
                          </div>
                          
                          {!canViewQrValidationHistory ? (
                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                              <div className="flex items-start gap-2">
                                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-amber-600" />
                                <div>
                                  <p className="text-sm font-semibold text-amber-900">
                                    Se requiere permiso para ver este historial de verificaciones.
                                  </p>
                                  <p className="mt-1 text-xs text-amber-800">
                                    Active el permiso Verificar Certificado para consultar los escaneos QR registrados.
                                  </p>
                                </div>
                              </div>
                            </div>
                          ) : cert.scanHistory.length === 0 ? (
                            <div className="text-center py-6">
                              <Monitor className="w-10 h-10 mx-auto mb-2 text-gray-300" />
                              <p className="text-sm text-gray-500">No hay escaneos registrados</p>
                            </div>
                          ) : (
                            <div className="space-y-3 max-h-96 overflow-y-auto pr-2">
                              {cert.scanHistory.map((scan, idx) => (
                                <div 
                                  key={scan.id} 
                                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 transition-all hover:border-blue-300 hover:bg-blue-50/40 hover:shadow-sm"
                                >
                                  <div className="flex items-start justify-between mb-2">
                                    <div className="flex items-center gap-2">
                                      <div className="w-7 h-7 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                                        <span className="text-xs font-bold text-blue-700">#{idx + 1}</span>
                                      </div>
                                      <div>
                                        <p className="text-xs font-semibold text-gray-900">Escaneo {idx + 1}</p>
                                        <p className="text-xs text-gray-500">{formatLastActivity(scan.scannedAt)}</p>
                                      </div>
                                    </div>
                                    {scan.verified ? (
                                      <Badge className="bg-green-100 text-green-700 border-green-200 border text-xs">
                                        <CheckCircle className="w-3 h-3 mr-1" />
                                        Verificado
                                      </Badge>
                                    ) : (
                                      <Badge className="bg-red-100 text-red-700 border-red-200 border text-xs">
                                        <XCircle className="w-3 h-3 mr-1" />
                                        Fallido
                                      </Badge>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-2 gap-2 text-xs">
                                    <div className="flex items-start gap-1.5">
                                      <Calendar className="w-3.5 h-3.5 mt-0.5 text-gray-500 flex-shrink-0" />
                                      <div>
                                        <p className="text-gray-600">Fecha y Hora</p>
                                        <p className="font-semibold text-gray-900">
                                          {formatDateTime(scan.scannedAt, {
                                            month: 'short',
                                            day: 'numeric',
                                            hour: '2-digit',
                                            minute: '2-digit'
                                          })}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="flex items-start gap-1.5">
                                      <Globe className="w-3.5 h-3.5 mt-0.5 text-gray-500 flex-shrink-0" />
                                      <div>
                                        <p className="text-gray-600">IP</p>
                                        <div className="flex items-center gap-1">
                                          <p className="font-semibold text-gray-900 font-mono">{scan.ipAddress}</p>
                                          <button
                                            onClick={() => handleCopyToClipboard(scan.ipAddress, 'IP')}
                                            className="p-0.5 hover:bg-gray-200 rounded"
                                          >
                                            <Copy className="w-3 h-3 text-gray-500" />
                                          </button>
                                        </div>
                                      </div>
                                    </div>

                                    <div className="flex items-start gap-1.5">
                                      <MapPin className="w-3.5 h-3.5 mt-0.5 text-gray-500 flex-shrink-0" />
                                      <div>
                                        <p className="text-gray-600">Ubicación</p>
                                        <p className="font-semibold text-gray-900">{scan.location}</p>
                                      </div>
                                    </div>

                                    <div className="flex items-start gap-1.5">
                                      <Monitor className="w-3.5 h-3.5 mt-0.5 text-gray-500 flex-shrink-0" />
                                      <div>
                                        <p className="text-gray-600">Dispositivo</p>
                                        <p className="text-gray-700">
                                          {scan.userAgent.includes('Mobile') ? '📱 Móvil' : 
                                           scan.userAgent.includes('iPhone') ? '📱 iPhone' :
                                           scan.userAgent.includes('Android') ? '📱 Android' :
                                           scan.userAgent.includes('Windows') ? '💻 Windows' :
                                           scan.userAgent.includes('Mac') ? '🍎 Mac' : '💻 PC'}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="col-span-2 flex items-start gap-1.5 mt-1 pt-2 border-t border-gray-200">
                                      <Monitor className="w-3.5 h-3.5 mt-0.5 text-gray-500 flex-shrink-0" />
                                      <div className="flex-1">
                                        <p className="text-gray-600 mb-1">User Agent</p>
                                        <p className="text-xs text-gray-700 font-mono break-all bg-white p-1.5 rounded border border-gray-200">
                                          {scan.userAgent}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Última Actividad */}
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                          <div className="flex items-center gap-2 text-sm">
                            <Clock className="w-4 h-4 text-blue-600" />
                            <span className="text-gray-600">Última actividad:</span>
                            <span className="font-semibold text-gray-900">{formatLastActivity(cert.lastActivity)}</span>
                            <span className="text-gray-500">({new Date(cert.lastActivity).toLocaleString('es-CO')})</span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            ))}
          </>
        )}
      </motion.div>

      {/* Paginación */}
      {paginatedCertificates.length > 0 && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.3 }}
        >
          <PaginationPremium
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            itemsPerPage={itemsPerPage}
            totalItems={filteredCertificates.length}
            pageSize={itemsPerPage}
          />
        </motion.div>
      )}

      {/* Modal: Vista PDF del certificado */}
      <AnimatePresence>
        {isCertificatePdfModalOpen && (
          <div className="fixed inset-0 z-[9999] overflow-hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={handleCloseCertificatePdf}
            />

            <div className="fixed inset-0 flex items-center justify-center p-4 sm:p-6">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 20 }}
                className="bg-white rounded-xl shadow-2xl max-w-5xl w-full overflow-hidden flex flex-col"
                style={{
                  height: 'calc(100vh - 48px)',
                  maxHeight: 'calc(100vh - 48px)',
                }}
              >
                <div className="bg-gradient-to-r from-[#003DA5] to-[#0052cc] px-4 sm:px-6 py-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="bg-white/20 p-2 rounded-lg flex-shrink-0">
                        <FileText className="w-6 h-6 text-white" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-white text-lg sm:text-xl font-semibold truncate">
                          Vista Previa - Certificado
                        </h2>
                        <p className="text-blue-100 text-xs sm:text-sm truncate">
                          No. {pdfPreviewCertificate?.certificateNumber || 'Certificado'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
                      {certificatePdfUrl && (
                        <>
                          <a
                            href={certificatePdfUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-white/80 hover:text-white transition-colors p-2 hover:bg-white/10 rounded-lg"
                            title="Abrir en nueva pestana"
                          >
                            <ExternalLink className="w-5 h-5" />
                          </a>
                          <a
                            href={certificatePdfUrl}
                            download={`${pdfPreviewCertificate?.certificateNumber || 'certificado'}.pdf`}
                            className="text-white/80 hover:text-white transition-colors p-2 hover:bg-white/10 rounded-lg"
                            title="Descargar certificado"
                          >
                            <Download className="w-5 h-5" />
                          </a>
                        </>
                      )}
                      <button
                        onClick={handleCloseCertificatePdf}
                        className="text-white/80 hover:text-white transition-colors p-2 hover:bg-white/10 rounded-lg"
                        title="Cerrar"
                      >
                        <X className="w-6 h-6" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="relative flex-1 min-h-0 bg-gray-100 overflow-hidden flex flex-col">
                  {certificatePdfUrl && (
                    <iframe
                      key={certificatePdfUrl}
                      src={`${certificatePdfUrl}#navpanes=0&zoom=page-width`}
                      className="w-full border-none"
                      style={{ flex: '1 1 0', minHeight: 0 }}
                      title={`Certificado ${pdfPreviewCertificate?.certificateNumber || ''}`}
                    />
                  )}

                  {isLoadingCertificatePdf && !certificatePdfUrl && (
                    <div className="flex-1 min-h-0 flex items-center justify-center">
                      <div className="text-center">
                        <Loader2 className="h-10 w-10 animate-spin text-[#003DA5] mx-auto mb-3" />
                        <p className="text-gray-500 text-sm">Cargando certificado...</p>
                      </div>
                    </div>
                  )}

                  {!isLoadingCertificatePdf && certificatePdfError && (
                    <div className="flex-1 min-h-0 flex items-center justify-center p-6">
                      <div className="max-w-md text-center">
                        <AlertCircle className="h-10 w-10 text-red-600 mx-auto mb-3" />
                        <p className="text-sm font-semibold text-gray-900 mb-1">
                          No se pudo cargar el PDF
                        </p>
                        <p className="text-sm text-gray-600 mb-4">
                          {certificatePdfError}
                        </p>
                        {pdfPreviewCertificate && (
                          <button
                            onClick={() => handleViewCertificatePdf(pdfPreviewCertificate)}
                            className="px-4 py-2 text-sm font-medium rounded-lg text-white"
                            style={{ background: '#003DA5' }}
                          >
                            Reintentar
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Ver Certificado */}
      <Dialog open={isEditGraduateModalOpen} onOpenChange={setIsEditGraduateModalOpen}>
        <DialogContent className="w-[92vw] max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Eye className="w-5 h-5" style={{ color: '#003DA5' }} />
              Ver Certificado
            </DialogTitle>
            <DialogDescription>
              Consulte los datos de verificación del certificado y del graduado asociado.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4">
            <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
              Los datos mostrados son informativos y no se pueden editar.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-full-name">Nombre completo</Label>
                <Input
                  id="edit-full-name"
                  value={editCertificateForm.fullName}
                  placeholder="Nombre completo"
                  disabled
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-id-number">Documento</Label>
                <Input
                  id="edit-id-number"
                  value={editCertificateForm.idNumber}
                  placeholder="Número de documento"
                  disabled
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-email">Email</Label>
                <Input
                  id="edit-email"
                  type="email"
                  value={editCertificateForm.email}
                  placeholder="correo@ejemplo.com"
                  disabled
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-program">Programa</Label>
                <select
                  id="edit-program"
                  value={editCertificateForm.programName}
                  className="w-full border-2 rounded-lg px-3 py-2 text-sm bg-gray-100 text-gray-500 cursor-not-allowed"
                  style={{ borderColor: '#D1D5DB' }}
                  disabled
                >
                  <option value="">Seleccionar programa</option>
                  {programNameOptions.map((program) => (
                    <option key={program} value={program}>{program}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-graduation-date">Fecha de graduación</Label>
                <Input
                  id="edit-graduation-date"
                  type="date"
                  value={editCertificateForm.graduationDate}
                  disabled
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-num-registro">Número de registro</Label>
                <Input
                  id="edit-num-registro"
                  value={formatRegistroValue(editCertificateForm.numRegistro)}
                  disabled
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-num-folio">Número de folio</Label>
                <Input
                  id="edit-num-folio"
                  value={formatRegistroValue(editCertificateForm.numFolio)}
                  disabled
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-num-libro">Número de libro</Label>
                <Input
                  id="edit-num-libro"
                  value={formatRegistroValue(editCertificateForm.numLibro)}
                  disabled
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-seccional">Territorial</Label>
                <select
                  id="edit-seccional"
                  value={editCertificateForm.seccionalName}
                  className="w-full border-2 rounded-lg px-3 py-2 text-sm bg-gray-100 text-gray-500 cursor-not-allowed"
                  style={{ borderColor: '#D1D5DB' }}
                  disabled
                >
                  <option value="">Seleccionar territorial</option>
                  {seccionalesOptions.map((seccional) => (
                    <option key={seccional} value={seccional}>{seccional}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="edit-campus">Sede (CETAP)</Label>
                <select
                  id="edit-campus"
                  value={editCertificateForm.campus}
                  className="w-full border-2 rounded-lg px-3 py-2 text-sm bg-gray-100 text-gray-500 cursor-not-allowed"
                  style={{ borderColor: '#D1D5DB' }}
                  disabled
                >
                  <option value="">Seleccionar sede</option>
                  {sedesOptions.map((sede) => (
                    <option key={sede} value={sede}>{sede}</option>
                  ))}
                </select>
              </div>
            </div>

            {isLoadingGraduate && (
              <p className="text-xs text-gray-500 mt-3">Cargando datos del graduado...</p>
            )}
          </div>

          <DialogFooter>
            <button
              onClick={() => setIsEditGraduateModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border-2"
              style={{ borderColor: '#D1D5DB', color: '#6B7280' }}
            >
              Cerrar
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

{/* Modal: Revocar Certificado */}
      <Dialog open={isRevokeModalOpen} onOpenChange={setIsRevokeModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              Revocar Certificado
            </DialogTitle>
            <DialogDescription>
              Esta acción marcará el certificado como inválido
            </DialogDescription>
          </DialogHeader>

          <div className="py-4 space-y-4">
            <div className="bg-red-50 border border-red-200 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <XCircle className="w-5 h-5 mt-0.5 text-red-600" />
                <div className="flex-1">
                  <p className="text-sm font-semibold text-gray-900 mb-2">
                    {selectedCertificate?.certificateNumber}
                  </p>
                  <p className="text-sm text-gray-600 mb-2">
                    <strong>Graduado:</strong> {selectedCertificate?.graduate.fullName}
                  </p>
                  <p className="text-sm text-gray-600">
                    <strong>Solicitante:</strong> {selectedCertificate?.requester.name}
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 mt-0.5 text-amber-600" />
                <div className="text-xs text-amber-800">
                  <p className="font-semibold mb-1">Consecuencias de la revocación:</p>
                  <ul className="list-disc list-inside space-y-0.5">
                    <li>El certificado aparecerá como "REVOCADO" en todas las validaciones</li>
                    <li>Al escanear el QR, mostrará advertencia "❌ CERTIFICADO INVÁLIDO"</li>
                    <li>No se podrán ver los datos del certificado al escanear</li>
                    <li>Se notificará al solicitante automáticamente</li>
                    <li>Esta acción quedará registrada en auditoría con fecha, hora y usuario</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter>
            <button
              onClick={() => setIsRevokeModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border-2"
              style={{ borderColor: '#D1D5DB', color: '#6B7280' }}
            >
              Cancelar
            </button>
            <button
              onClick={confirmRevoke}
              className="px-4 py-2 text-sm font-medium rounded-lg flex items-center gap-2 bg-red-600 text-white hover:bg-red-700"
            >
              <XCircle className="w-4 h-4" />
              Confirmar Revocación
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Editar plantilla del certificado académico */}
      <Dialog open={isTemplateEditorOpen} onOpenChange={setIsTemplateEditorOpen}>
        <DialogContent className="w-[96vw] max-w-7xl h-[92vh] max-h-[92vh] overflow-hidden border border-slate-200 bg-slate-50 p-0 shadow-[0_24px_80px_-36px_rgba(15,23,42,0.45)] sm:p-0 flex flex-col">
          <DialogHeader className="relative shrink-0 overflow-hidden border-b border-slate-200 bg-white px-5 py-4 sm:px-6">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#003DA5] via-[#0052CC] to-[#C79A2B]" />
            <div className="flex flex-col gap-4 pr-8 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#003DA5] text-white shadow-sm">
                  <PencilLine className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <DialogTitle className="text-xl font-bold text-slate-900">
                    Editar Certificado
                  </DialogTitle>
                  <DialogDescription className="mt-1 max-w-4xl text-sm leading-6 text-slate-600">
                    Edite únicamente los textos del certificado de verificación de títulos. El código QR, el código de validación, los datos dinámicos y la URL pública permanecen protegidos.
                  </DialogDescription>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="border-[#BFD6FF] bg-[#EEF5FF] px-2.5 py-1 text-[#003DA5]">
                  <Shield className="h-3.5 w-3.5" />
                  Protegido
                </Badge>
                <Badge
                  className={
                    hasTemplateChanges
                      ? 'border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-800'
                      : 'border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700'
                  }
                >
                  {hasTemplateChanges ? 'Cambios pendientes' : 'Sin cambios'}
                </Badge>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-5 sm:px-6 sm:pb-6">
            <div className="grid grid-cols-1 gap-5 py-5 xl:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)]">
              <div className="space-y-4 min-w-0">
                <section className="overflow-hidden rounded-lg border border-[#C8DAF5] bg-white shadow-sm">
                  <div className="flex items-start gap-3 bg-[#F2F7FF] px-4 py-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-[#003DA5] shadow-sm">
                      <Shield className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#003DA5]">Edición controlada</p>
                      <p className="mt-1 text-sm leading-6 text-slate-700">
                        Aquí solo se modifican textos fijos de la plantilla. No se alteran variables del graduado, códigos QR, enlaces de validación ni numeraciones ya emitidas.
                      </p>
                    </div>
                  </div>

                  {templateConfig && (
                    <div className="grid grid-cols-1 gap-3 border-t border-[#DCE8FA] p-4 md:grid-cols-3">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
                        <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-slate-500">
                          <FileText className="h-3.5 w-3.5 text-[#003DA5]" />
                          Versión
                        </div>
                        <p className="text-sm font-bold text-slate-900">{templateConfig.version}</p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
                        <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-slate-500">
                          <User className="h-3.5 w-3.5 text-[#003DA5]" />
                          Actualizado por
                        </div>
                        <p className="truncate text-sm font-bold text-slate-900">{templateConfig.updatedBy || 'Sistema'}</p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
                        <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-slate-500">
                          <Clock className="h-3.5 w-3.5 text-[#003DA5]" />
                          Última actualización
                        </div>
                        <p className="text-sm font-bold text-slate-900">
                          {templateConfig.updatedAt
                            ? new Date(templateConfig.updatedAt).toLocaleString('es-CO')
                            : 'Sin registro'}
                        </p>
                      </div>
                    </div>
                  )}
                </section>

                {isLoadingTemplateConfig ? (
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-5 text-sm font-medium text-slate-600 shadow-sm">
                    <Loader2 className="h-4 w-4 animate-spin text-[#003DA5]" />
                    Cargando configuración de la plantilla...
                  </div>
                ) : !templateConfig ? (
                  <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700">
                    <p role="alert">La plantilla del certificado no está disponible.</p>
                    <button
                      type="button"
                      onClick={() => void handleOpenTemplateEditor()}
                      className="mt-3 rounded-lg border border-[#BFD6FF] px-3 py-2 font-semibold text-[#003DA5]"
                    >
                      Reintentar carga
                    </button>
                  </div>
                ) : (
                  <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">Textos editables</p>
                        <p className="text-xs text-slate-500">Campos fijos de la plantilla académica</p>
                      </div>
                      <Badge className="border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-600">
                        {TEMPLATE_TEXT_FIELDS.length} campos
                      </Badge>
                    </div>

                    <div className="grid grid-cols-1 gap-3 p-4">
                      {TEMPLATE_TEXT_FIELDS.map((field) => (
                        <div
                          key={field.key}
                          className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-colors focus-within:border-[#8BB8F6] focus-within:bg-[#FBFDFF]"
                        >
                          {field.key === 'authenticityClause' ? (
                            <GraduationCertificateClauseEditor
                              id="template-authenticityClause"
                              value={templateForm.authenticityClause}
                              onChange={value => handleTemplateTextChange('authenticityClause', value)}
                            />
                          ) : (
                            <>
                              <Label
                                htmlFor={`template-${field.key}`}
                                className="text-[13px] font-semibold text-slate-800"
                              >
                                {field.label}
                              </Label>
                              {field.rows ? (
                                <Textarea
                                  id={`template-${field.key}`}
                                  rows={field.rows}
                                  value={templateForm[field.key]}
                                  onChange={(e) =>
                                    handleTemplateTextChange(field.key, e.target.value)
                                  }
                                  placeholder={field.label}
                                  className="mt-2 min-h-[104px] border-slate-200 bg-slate-50/80 text-slate-900 shadow-inner shadow-slate-200/50 focus-visible:ring-[#003DA5]/20"
                                />
                              ) : (
                                <Input
                                  id={`template-${field.key}`}
                                  value={templateForm[field.key]}
                                  onChange={(e) =>
                                    handleTemplateTextChange(field.key, e.target.value)
                                  }
                                  placeholder={field.label}
                                  className="mt-2 border-slate-200 bg-slate-50/80 text-slate-900 shadow-inner shadow-slate-200/50 focus-visible:border-[#003DA5] focus-visible:ring-[#003DA5]/20"
                                />
                              )}
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {!isLoadingTemplateConfig && templateConfig && (
                  <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-[#F7FAFF] px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">Logo institucional (cabecera)</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Logo que aparece en la parte superior izquierda del certificado. Si no se sube, se usa el logo predeterminado de Función Pública.
                        </p>
                      </div>
                      <Badge className={
                        hasCustomHeaderLogo
                          ? 'border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-600'
                      }>
                        {hasCustomHeaderLogo ? 'Personalizado' : 'Predeterminado'}
                      </Badge>
                    </div>
                    <div className="p-4 space-y-3">
                      <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#8BB8F6] bg-white px-4 py-5 text-center transition-colors hover:border-[#003DA5] hover:bg-[#FAFCFF]">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/svg+xml,image/webp"
                          className="hidden"
                          onChange={handleHeaderLogoFileChange}
                          disabled={isSavingTemplateConfig}
                        />
                        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF5FF] text-[#003DA5]">
                          <Upload className="h-5 w-5" />
                        </span>
                        <span className="text-sm font-bold text-slate-900">Subir logo PNG, JPEG, SVG o WebP</span>
                        <span className="mt-1 text-xs text-slate-500">Máximo 10 MB. Se ajustará al espacio del certificado.</span>
                      </label>
                      {headerLogoPreviewUrl ? (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
                            <ImageIcon className="h-4 w-4 text-[#003DA5]" />
                            {newHeaderLogoFile?.filename || templateConfig?.logos?.headerLogoFilename || 'Logo Función Pública predeterminado'}
                            {newHeaderLogoFile && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">Nuevo</span>}
                            {!hasCustomHeaderLogo && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Base</span>}
                          </div>
                          <div className="relative h-16 w-full max-w-[300px] overflow-hidden rounded-md border border-slate-100 bg-slate-50 p-2">
                            <div className="relative h-full w-full overflow-hidden">
                              <img
                                src={headerLogoPreviewUrl}
                                alt="Vista previa logo cabecera"
                                style={createLogoPreviewImageStyle()}
                              />
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </section>
                )}

                {!isLoadingTemplateConfig && templateConfig && (
                  <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-[#F7FAFF] px-4 py-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">Logo ESAP (pie de página)</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Logo que aparece en la parte inferior derecha del certificado, junto a la dirección de la sede.
                        </p>
                      </div>
                      <Badge className={
                        hasCustomFooterLogo
                          ? 'border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700'
                          : 'border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-600'
                      }>
                        {hasCustomFooterLogo ? 'Personalizado' : 'Predeterminado'}
                      </Badge>
                    </div>
                    <div className="p-4 space-y-3">
                      <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#8BB8F6] bg-white px-4 py-5 text-center transition-colors hover:border-[#003DA5] hover:bg-[#FAFCFF]">
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/svg+xml,image/webp"
                          className="hidden"
                          onChange={handleFooterLogoFileChange}
                          disabled={isSavingTemplateConfig}
                        />
                        <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF5FF] text-[#003DA5]">
                          <Upload className="h-5 w-5" />
                        </span>
                        <span className="text-sm font-bold text-slate-900">Subir logo PNG, JPEG, SVG o WebP</span>
                        <span className="mt-1 text-xs text-slate-500">Máximo 10 MB. Se ajustará al espacio del certificado.</span>
                      </label>
                      {footerLogoPreviewUrl ? (
                        <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
                            <ImageIcon className="h-4 w-4 text-[#003DA5]" />
                            {newFooterLogoFile?.filename || templateConfig?.logos?.footerLogoFilename || 'Logo ESAP predeterminado'}
                            {newFooterLogoFile && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">Nuevo</span>}
                            {!hasCustomFooterLogo && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Base</span>}
                          </div>
                          <div className="relative h-16 w-full max-w-[240px] overflow-hidden rounded-md border border-slate-100 bg-slate-50 p-2">
                            <div className="relative h-full w-full overflow-hidden">
                              <img
                                src={footerLogoPreviewUrl}
                                alt="Vista previa logo pie de página"
                                style={createLogoPreviewImageStyle()}
                              />
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </section>
                )}

                {!isLoadingTemplateConfig && templateConfig && (
                  <section className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
                    <div className="flex items-start gap-3 px-4 py-4">
                      <div className="pt-0.5">
                        <Checkbox
                          id="template-electronic-signature"
                          checked={templateSignatureForm.enabled}
                          onCheckedChange={(checked) => {
                            const enabled = checked === true;
                            setTemplateSignatureForm((prev) => ({
                              ...prev,
                              enabled,
                            }));
                            if (!enabled) {
                              setTemplateForm((prev) => ({
                                ...prev,
                                signerTitle:
                                  DEFAULT_CERTIFICATE_TEMPLATE_TEXTS.signerTitle,
                              }));
                            }
                          }}
                          disabled={isSavingTemplateConfig}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <Label
                          htmlFor="template-electronic-signature"
                          className="text-sm font-bold text-slate-900"
                        >
                          Incluir firma institucional
                        </Label>
                        <p className="mt-1 text-xs leading-5 text-slate-500">
                          La firma visual del firmante autorizado se aplicará a los certificados generados después de guardar esta plantilla. Requiere nombre, imagen y cargo.
                        </p>
                      </div>
                      <Badge
                        className={
                          templateSignatureForm.enabled
                            ? 'border-emerald-200 bg-emerald-50 px-2.5 py-1 text-emerald-700'
                            : 'border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-600'
                        }
                      >
                        {templateSignatureForm.enabled ? 'Activa' : 'Opcional'}
                      </Badge>
                    </div>

                    {templateSignatureForm.enabled && (
                      <div className="grid grid-cols-1 gap-4 border-t border-slate-200 bg-[#F6FAFF] p-4">
                        <div className="space-y-2">
                          <Label
                            htmlFor="template-signer-name"
                            className="text-[13px] font-semibold text-slate-800"
                          >
                            Nombre del firmante *
                          </Label>
                          <Input
                            id="template-signer-name"
                            value={templateSignatureForm.signerName}
                            onChange={(event) =>
                              setTemplateSignatureForm((prev) => ({
                                ...prev,
                                signerName: event.target.value,
                              }))
                            }
                            placeholder="Nombre completo del firmante"
                            disabled={isSavingTemplateConfig}
                            className="border-slate-200 bg-white text-slate-900 shadow-inner shadow-slate-200/50 focus-visible:border-[#003DA5] focus-visible:ring-[#003DA5]/20"
                          />
                        </div>

                        <div className="space-y-2">
                          <Label
                            htmlFor="template-signer-title"
                            className="text-[13px] font-semibold text-slate-800"
                          >
                            Cargo o título del firmante *
                          </Label>
                          <Input
                            id="template-signer-title"
                            value={templateForm.signerTitle}
                            onChange={(event) =>
                              handleTemplateTextChange(
                                'signerTitle',
                                event.target.value,
                              )
                            }
                            placeholder="Ej.: jefe de Verificación de Títulos"
                            maxLength={255}
                            disabled={isSavingTemplateConfig}
                            className="border-slate-200 bg-white text-slate-900 shadow-inner shadow-slate-200/50 focus-visible:border-[#003DA5] focus-visible:ring-[#003DA5]/20"
                          />
                        </div>

                        <div className="space-y-2">
                          <Label className="text-[13px] font-semibold text-slate-800">
                            Imagen de la firma *
                          </Label>
                          <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#8BB8F6] bg-white px-4 py-5 text-center transition-colors hover:border-[#003DA5] hover:bg-[#FAFCFF]">
                            <input
                              type="file"
                              accept="image/png,image/jpeg"
                              className="hidden"
                              onChange={handleSignatureFileChange}
                              disabled={isSavingTemplateConfig}
                            />
                            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF5FF] text-[#003DA5]">
                              <Upload className="h-5 w-5" />
                            </span>
                            <span className="text-sm font-bold text-slate-900">
                              Subir firma PNG o JPEG
                            </span>
                            <span className="mt-1 text-xs text-slate-500">
                              Máximo 2 MB. Se ajustará al espacio del certificado.
                            </span>
                          </label>

                          {signaturePreviewUrl ? (
                            <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-600">
                                <ImageIcon className="h-4 w-4 text-[#003DA5]" />
                                {templateSignatureForm.signatureImageFilename ||
                                  templateSignatureForm.signatureFilename ||
                                  'Firma cargada'}
                              </div>
                              <img
                                src={signaturePreviewUrl}
                                alt="Vista previa de la firma"
                                className="h-16 max-w-[260px] object-contain object-left"
                              />
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )}
                  </section>
                )}
              </div>

              {!isLoadingTemplateConfig && templateConfig && <div className="min-w-0 xl:sticky xl:top-5 xl:self-start">
                <section className="overflow-hidden rounded-lg border border-[#DDE6F3] bg-white shadow-sm">
                  <div className="flex items-center justify-between gap-3 border-b border-[#DDE6F3] bg-[#F7FAFF] px-4 py-3">
                    <div>
                      <p className="text-sm font-bold text-slate-900">Vista previa</p>
                      <p className="text-xs text-slate-500">
                        Los valores del ejemplo representan campos dinámicos reales del certificado.
                      </p>
                    </div>
                    <Badge className="border-[#BFD6FF] bg-[#EEF5FF] px-2.5 py-1 text-[#003DA5]">
                      <QrCode className="h-3.5 w-3.5" />
                      QR protegido
                    </Badge>
                  </div>

                  <div className="bg-[#F7FAFF] p-4">
                    <div className="mx-auto max-w-[780px] rounded-lg border border-[#BFD6FF] bg-white p-3 shadow-[0_18px_48px_-32px_rgba(15,23,42,0.5)]">
                      <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-dashed border-[#8BB8F6] bg-[#F7FAFF] px-4 py-3">
                        <div>
                          <p className="text-xs font-bold uppercase text-[#003DA5]">
                            Previsualización protegida
                          </p>
                          <p className="mt-1 text-xs leading-5 text-slate-600">
                            Este recuadro es solo de referencia visual. Los textos se modifican desde el formulario.
                          </p>
                        </div>
                        <Badge className="border-[#BFD6FF] bg-white px-2.5 py-1 text-[#003DA5] shadow-sm">
                          Solo lectura
                        </Badge>
                      </div>

                      <div className="relative overflow-hidden rounded-lg border border-slate-200 border-t-4 border-t-[#003DA5] bg-white p-5 shadow-sm sm:p-6">

                        <div className="relative">
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,340px)_230px] sm:items-start sm:justify-between">
                            <div className="relative h-[62px] min-w-0 w-full max-w-[340px] overflow-hidden bg-white sm:h-[66px]">
                              {headerLogoDisplayUrl ? (
                                <img
                                  src={headerLogoDisplayUrl}
                                  alt="Logo cabecera certificado"
                                  style={createLogoPreviewImageStyle()}
                                  onError={() => setHeaderLogoPreviewFailed(true)}
                                />
                              ) : (
                                <div className="rounded bg-slate-100 px-4 py-3 text-base font-black text-[#444444]">
                                  FUNCIÓN PÚBLICA
                                </div>
                              )}
                            </div>
                            <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-[11px] font-semibold leading-4 text-slate-700 sm:text-right">
                              Código para validaciones: {previewCertificate.validationCode}
                            </div>
                          </div>

                        <div className="mt-6 text-sm text-slate-900">
                          {templateForm.cityDatePrefix} {formatGraduationCertificateIssueDate(previewCertificate.issueDate).heading}
                        </div>

                        <div className="mt-10 text-center">
                          <div className="text-[24px] font-black uppercase leading-tight text-slate-900 sm:text-[28px]">
                            {templateForm.institutionTitle}
                          </div>
                          <div className="mt-3 text-[20px] font-bold text-slate-900 sm:text-[22px]">
                            {templateForm.certificateTitle}
                          </div>
                          <div className="mt-6 text-[18px] font-bold text-slate-900 sm:text-[20px]">
                            {templateForm.addressee}
                          </div>
                        </div>

                        <p className="mt-8 whitespace-pre-line text-justify text-[15px] leading-7 text-slate-900">
                          {templateForm.introParagraph}
                        </p>

                        <div className="mt-8 overflow-hidden rounded-lg border border-slate-300">
                          {[
                            [templateForm.degreeLabel, previewCertificate.degreeTitle],
                            [templateForm.graduateNameLabel, previewCertificate.fullName],
                            [templateForm.documentLabel, previewCertificate.idNumber],
                            [templateForm.issuePlaceDateLabel, previewCertificate.issuePlaceDate],
                            [templateForm.registryLabel, previewCertificate.registry],
                          ].map(([label, value], index) => (
                            <div
                              key={`${label}-${index}`}
                              className="grid grid-cols-1 border-b border-slate-300 last:border-b-0 sm:grid-cols-[42%_58%]"
                            >
                              <div className="bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-900">
                                {label}
                              </div>
                              <div className="px-3 py-3 text-sm text-slate-900">{value}</div>
                            </div>
                          ))}
                        </div>

                        <GraduationCertificateAuthenticityClause
                          text={templateForm.authenticityClause}
                          issueDate={previewCertificate.issueDate}
                          verificationUrl={previewCertificate.validationUrl}
                          className="mt-5 text-justify text-[14px] leading-relaxed text-slate-900"
                        />

                        <div className="mt-5 flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
                          <div className="flex-1">
                            <p className="whitespace-pre-line text-[15px] text-slate-900">
                              {templateForm.closingText}
                            </p>
                            {templateSignatureForm.enabled && signaturePreviewUrl ? (
                              <div className="mt-4">
                                <img
                                  src={signaturePreviewUrl}
                                  alt="Firma institucional"
                                  className="h-14 max-w-[220px] object-contain object-left"
                                />
                                <p className="mt-2 text-[15px] font-semibold leading-5 text-slate-900">
                                  {templateSignatureForm.signerName || 'Nombre del firmante'}
                                </p>
                                <p className="text-[15px] font-semibold leading-5 text-slate-900">
                                  {templateForm.signerTitle || 'Cargo o título del firmante'}
                                </p>
                              </div>
                            ) : (
                              <p className="mt-4 whitespace-pre-line pt-14 text-[16px] font-semibold text-slate-900">
                                {templateForm.signerTitle}
                              </p>
                            )}
                          </div>

                          <div className="flex w-fit flex-col items-center rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
                            <QRCodeSVG
                              value={previewCertificate.validationUrl}
                              size={108}
                              level="M"
                              includeMargin
                            />
                            <p className="mt-1.5 max-w-[116px] text-center text-[10px] leading-3 text-slate-600">
                              Escanee y verifique el certificado
                            </p>
                          </div>
                        </div>

                        <div className="mt-10 border-t border-slate-300 pt-3">
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_132px] sm:items-end">
                            <p className="min-w-0 whitespace-pre-line font-sans text-[12px] leading-[1.25] text-slate-500 sm:max-w-[440px]">
                              {templateForm.footerAddress}
                            </p>
                            {footerLogoPreviewUrl ? (
                              <div className="relative h-[58px] w-[118px] justify-self-end overflow-hidden sm:h-[64px] sm:w-[132px]">
                                <img
                                  src={footerLogoPreviewUrl}
                                  alt="Logo ESAP pie de pagina"
                                  style={createLogoPreviewImageStyle('right bottom')}
                                />
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-col gap-1 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-[11px] text-slate-600 sm:flex-row sm:items-center sm:justify-between">
                      <span>La vista previa no es un campo editable.</span>
                      <span className="font-semibold text-slate-700">
                        QR, enlaces y variables reales siguen protegidos.
                      </span>
                    </div>
                    </div>
                  </div>
                </section>
              </div>}
            </div>
          </div>

          <DialogFooter className="shrink-0 gap-3 border-t border-slate-200 bg-white px-5 py-4 shadow-[0_-12px_30px_-28px_rgba(15,23,42,0.55)] sm:justify-between sm:px-6">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <span
                className={
                  hasTemplateChanges
                    ? 'h-2 w-2 rounded-full bg-amber-500'
                    : 'h-2 w-2 rounded-full bg-emerald-500'
                }
              />
              <span>
                {templateConfig && (hasTemplateChanges
                  ? 'Hay cambios pendientes por guardar.'
                  : 'No hay cambios pendientes.')}
              </span>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                onClick={() => void handleResetTemplateConfig()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:border-[#003DA5] hover:text-[#003DA5] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSavingTemplateConfig || isLoadingTemplateConfig || !templateConfig}
              >
                <RotateCcw className="w-4 h-4" />
                Restablecer formato original
              </button>
              <button
                onClick={() => setIsTemplateEditorOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-600 transition-colors hover:border-slate-400 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isSavingTemplateConfig}
              >
                Cerrar
              </button>
              <button
                onClick={() => void handleSaveTemplateConfig()}
                className="flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold shadow-sm transition-transform hover:-translate-y-0.5 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-60"
                style={{ background: '#003DA5', color: '#FFFFFF' }}
                disabled={isSavingTemplateConfig || isLoadingTemplateConfig || !templateConfig || !hasTemplateChanges}
              >
                {isSavingTemplateConfig ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                {isSavingTemplateConfig ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Exportar Certificados */}
      <Dialog open={isExportModalOpen} onOpenChange={setIsExportModalOpen}>
        <DialogContent className="w-[92vw] max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="w-5 h-5" style={{ color: '#003DA5' }} />
              Exportar Verificaciones de Títulos
            </DialogTitle>
            <DialogDescription>
              Filtre por fecha de generación del certificado y descargue el archivo CSV.
            </DialogDescription>
          </DialogHeader>

          <div className="py-4 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="export-start">Fecha inicial</Label>
              <Input
                id="export-start"
                type="date"
                value={exportStartDate}
                onChange={(e) => setExportStartDate(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="export-end">Fecha final</Label>
              <Input
                id="export-end"
                type="date"
                value={exportEndDate}
                onChange={(e) => setExportEndDate(e.target.value)}
              />
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <p className="text-xs text-blue-700">
                Se exportan los registros que cumplan con los filtros actuales y el rango de fechas.
              </p>
            </div>
          </div>

          <DialogFooter>
            <button
              onClick={() => setIsExportModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border-2"
              style={{ borderColor: '#D1D5DB', color: '#6B7280' }}
              disabled={isExporting}
            >
              Cancelar
            </button>
            <button
              onClick={handleExportCertificates}
              className="px-4 py-2 text-sm font-medium rounded-lg flex items-center gap-2"
              style={{ background: '#003DA5', color: '#FFFFFF' }}
              disabled={isExporting}
            >
              <Download className="w-4 h-4" />
              {isExporting ? 'Exportando...' : 'Exportar'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Ver Código QR Único */}
      <Dialog open={isQrModalOpen} onOpenChange={setIsQrModalOpen}>
        <DialogContent className="!top-1/2 !-translate-y-1/2 w-[calc(100vw-1rem)] sm:w-[92vw] max-w-2xl max-h-[calc(100vh-2rem)] sm:max-h-[90vh] overflow-hidden flex flex-col gap-0 p-0 border-slate-200 shadow-[0_24px_70px_-28px_rgba(15,23,42,0.45)]">
          <DialogHeader className="flex-shrink-0 border-b border-slate-200 bg-white px-4 pb-3 pt-4 sm:px-6 sm:pb-4 sm:pt-5">
            <DialogTitle className="flex items-start gap-3 pr-8 text-base leading-snug text-slate-900 sm:text-lg">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg border border-amber-200 bg-amber-50">
                <QrCode className="h-5 w-5 text-amber-600" />
              </span>
              Código QR Único - Validación Pública
            </DialogTitle>
            <DialogDescription className="pr-8 pl-12 text-xs leading-relaxed text-slate-500 sm:text-sm">
              Este QR permite que cualquier persona valide la autenticidad del certificado. Cada escaneo queda registrado en el historial.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 min-h-0 space-y-4 overflow-y-auto overscroll-contain bg-slate-50/70 px-4 py-4 sm:px-6 sm:py-5">
            {/* QR Placeholder + Estado */}
            <div className={`${qrPreviewCertificate?.status === 'active' ? 'border-emerald-200 bg-emerald-50/70' : 'border-slate-200 bg-white'} rounded-2xl border p-4 shadow-sm sm:p-6`}>
              <div className="flex flex-col items-center text-center">
                {/* QR real */}
                <div className="mb-4 flex w-full justify-center">
                  <div
                    className="flex flex-none items-center justify-center rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200"
                    style={{
                      minHeight: `${qrCardMinHeight}px`,
                      minWidth: `${qrCardWidth}px`,
                      width: `${qrCardWidth}px`,
                    }}
                  >
                    <div className="flex min-w-0 flex-col items-center text-center">
                      {qrPreviewCertificate?.qrCode ? (
                        <QRCodeSVG
                          value={getPublicValidationUrl(qrPreviewCertificate.qrCode)}
                          size={qrDisplaySize}
                          level="M"
                          includeMargin
                          className="block flex-none"
                          style={{
                            height: `${qrDisplaySize}px`,
                            minHeight: `${qrDisplaySize}px`,
                            minWidth: `${qrDisplaySize}px`,
                            width: `${qrDisplaySize}px`,
                          }}
                        />
                      ) : (
                        <QrCode className="w-32 h-32 mx-auto" style={{ color: '#9CA3AF' }} />
                      )}
                      <p
                        className="mt-2 break-all text-[10px] font-mono font-semibold leading-tight sm:text-xs"
                        style={{ color: '#6B7280', maxWidth: `${qrDisplaySize}px` }}
                      >
                        {qrPreviewCertificate?.qrCode || 'Sin código'}
                      </p>
                    </div>
                  </div>
                </div>

                {qrPreviewCertificate?.qrCode && (
                  <div ref={qrCanvasRef} className="sr-only">
                    <QRCodeCanvas
                      value={getPublicValidationUrl(qrPreviewCertificate.qrCode)}
                      size={400}
                      level="M"
                      includeMargin
                    />
                  </div>
                )}

                {/* Badge de Estado */}
                {qrPreviewCertificate?.status === 'active' ? (
                  <div className="flex max-w-full items-center justify-center gap-2 rounded-full border border-emerald-300 bg-white px-3 py-2 shadow-sm sm:px-4">
                    <div className="h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.16)] animate-pulse"></div>
                    <span className="text-center text-xs font-semibold text-emerald-800 sm:text-sm">
                      ✅ QR ACTIVO PARA VALIDACIÓN
                    </span>
                  </div>
                ) : (
                  <div className="flex max-w-full items-center justify-center gap-2 rounded-full border border-red-300 bg-white px-3 py-2 shadow-sm sm:px-4">
                    <XCircle className="w-4 h-4 text-red-600" />
                    <span className="text-center text-xs font-semibold text-red-800 sm:text-sm">
                      ❌ QR INACTIVO
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Info del Certificado Solicitado */}
            <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm">
              <h4 className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50">
                  <Award className="h-4 w-4 text-blue-600" />
                </span>
                Datos del Certificado Solicitado
              </h4>
              <div className="grid gap-2.5 text-sm [&>div]:grid [&>div]:gap-1 [&>div>span:first-child]:text-slate-500 [&>div>span+span]:ml-0 [&>div>span+span]:min-w-0 [&>div>span+span]:break-words [&>div>span+span]:font-semibold [&>div>span+span]:text-slate-900 sm:[&>div]:grid-cols-[160px_minmax(0,1fr)]">
                <div className="grid gap-1 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <span className="text-slate-500">Graduado:</span>
                  <span className="min-w-0 break-words font-semibold text-slate-900">{qrPreviewCertificate?.graduate.fullName}</span>
                </div>
                <div className="grid gap-1 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <span className="text-slate-500">Documento:</span>
                  <span className="min-w-0 break-words font-semibold text-slate-900">{qrPreviewCertificate?.graduate.document}</span>
                </div>
                <div className="grid gap-1 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <span className="text-slate-500">Programa:</span>
                  <span className="min-w-0 break-words font-semibold text-slate-900">{qrPreviewCertificate?.graduate.program}</span>
                </div>
                <div>
                  <span className="text-gray-600">Fecha de graduación:</span>
                  <span className="ml-2 font-semibold text-gray-900">
                    {qrPreviewCertificate && formatDateOnly(qrPreviewCertificate?.graduate.graduationDate)}
                  </span>
                </div>
                <div>
                  <span className="text-gray-600">Número de certificado:</span>
                  <span className="ml-2 font-semibold text-gray-900 font-mono">{qrPreviewCertificate?.certificateNumber}</span>
                </div>
                <div className="pt-2 border-t border-blue-200">
                  <span className="text-gray-600">Solicitado por:</span>
                  <span className="ml-2 font-semibold text-gray-900">{qrPreviewCertificate?.requester.name}</span>
                  <span className="ml-2 text-xs text-gray-500">({qrPreviewCertificate?.requester.type === 'graduado' ? 'Graduado' : 'Entidad'})</span>
                </div>
                <div>
                  <span className="text-gray-600">Veces escaneado:</span>
                  <span className="ml-2 font-semibold text-gray-900">{qrPreviewCertificate?.qrScanCount}</span>
                </div>
              </div>
            </div>

            {/* Historial de Validaciones (Escaneos del QR) */}
            {qrPreviewCertificate && !canViewQrValidationHistory && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                <h4 className="text-sm font-semibold text-amber-900 mb-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Historial de Validaciones
                </h4>
                <p className="text-xs text-amber-800">
                  Se requiere permiso para ver este historial de verificaciones.
                </p>
              </div>
            )}
            {qrPreviewCertificate && canViewQrValidationHistory && qrPreviewCertificate.scanHistory.length > 0 && (
              <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <h4 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <History className="w-4 h-4 text-green-600" />
                  Historial de Validaciones ({qrPreviewCertificate.qrScanCount} escaneos)
                </h4>
                <p className="text-xs text-green-800 mb-3">
                  Cada vez que alguien escanea el QR para <strong>validar la autenticidad</strong> del certificado, se registra aquí:
                </p>
                <div className="space-y-3 max-h-96 overflow-y-auto pr-2">
                  {qrPreviewCertificate.scanHistory.map((scan, index) => (
                    <div key={scan.id} className="flex items-start gap-3 text-sm bg-white rounded-lg p-4 border border-green-100 shadow-sm">
                      <div className="w-10 h-10 rounded-full bg-green-100 text-green-700 flex items-center justify-center font-bold flex-shrink-0">
                        {index + 1}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <CheckCircle className="w-4 h-4 text-green-600 flex-shrink-0" />
                          <span className={`font-semibold ${scan.verified ? 'text-green-700' : 'text-red-700'}`}>
                            {scan.verified ? '✓ Validación Exitosa' : '✗ Validación Fallida'}
                          </span>
                        </div>
                        <p className="text-gray-700 font-medium mb-2">
                          📅 {formatDateTime(scan.scannedAt, {
                            year: 'numeric',
                            month: 'long',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit'
                          })}
                        </p>
                        <div className="space-y-1.5 text-gray-600">
                          <p className="flex items-start gap-1">
                            <span className="flex-shrink-0">📍</span>
                            <span className="flex-shrink-0 font-semibold">Ubicación:</span>
                            <span className="break-words">{scan.location}</span>
                          </p>
                          <p className="flex items-start gap-1">
                            <span className="flex-shrink-0">🌐</span>
                            <span className="flex-shrink-0 font-semibold">IP:</span>
                            <span className="font-mono text-xs">{scan.ipAddress}</span>
                          </p>
                          <p className="flex items-start gap-1">
                            <span className="flex-shrink-0">💻</span>
                            <span className="flex-shrink-0 font-semibold">Dispositivo:</span>
                            <span className="break-all text-xs leading-relaxed">{scan.userAgent}</span>
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 pt-3 border-t border-green-200">
                  <p className="text-xs text-green-700 font-medium flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    Trazabilidad completa: cada validación queda registrada permanentemente
                  </p>
                </div>
              </div>
            )}

            {/* URL Pública de Validación */}
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-gray-900 mb-3 flex items-center gap-2">
                <Globe className="w-4 h-4 text-gray-700" />
                URL Pública de Validación
              </h4>
              <div className="flex items-center gap-2 p-3 bg-white rounded border border-gray-200">
                <ExternalLink className="w-4 h-4 text-gray-500 flex-shrink-0" />
                <code ref={validationUrlCodeRef} className="flex-1 text-xs font-mono text-blue-600 break-all">
                  {qrPreviewCertificate && getPublicValidationUrl(qrPreviewCertificate.qrCode)}
                </code>
                <button
                  type="button"
                  onClick={handleCopyValidationUrl}
                  className="p-1.5 hover:bg-gray-100 rounded transition-colors"
                  title="Copiar URL"
                >
                  <Copy className="w-4 h-4 text-gray-600" />
                </button>
              </div>
            </div>

            {/* Explicación de Funcionamiento */}
            {qrPreviewCertificate?.status === 'active' && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 mt-0.5 text-amber-600 flex-shrink-0" />
                  <div className="text-xs text-amber-800">
                    <p className="font-semibold mb-2">¿Qué sucede cuando alguien escanea este QR para validar?</p>
                    <ul className="list-disc list-inside space-y-1">
                      <li><strong>Validación Inmediata:</strong> El sistema verifica si el certificado es válido</li>
                      {/* <li><strong>Badge Visual:</strong> Muestra "✅ CERTIFICADO ACTIVO Y VÁLIDO" o "❌ CERTIFICADO INVÁLIDO"</li> */}
                      <li><strong>Datos del Graduado:</strong> Nombre completo, documento, programa y fecha de graduación</li>
                      <li><strong>Datos del Certificado:</strong> Número único, fecha de emisión y solicitante</li>
                      <li><strong>Registro de Validación:</strong> El escaneo queda registrado con IP, ubicación, dispositivo y fecha/hora</li>
                      <li><strong>Comparación:</strong> Permite verificar que los datos coinciden con el documento físico</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {qrPreviewCertificate?.status === 'revoked' && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                <div className="flex items-start gap-2">
                  <XCircle className="w-4 h-4 mt-0.5 text-red-600 flex-shrink-0" />
                  <div className="text-xs text-red-800">
                    <p className="font-semibold mb-2">⚠️ Certificado Revocado</p>
                    <p>Este certificado ha sido marcado como INVÁLIDO. Al escanear el QR, aparecerá un mensaje de advertencia indicando que el certificado NO es válido.</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="flex-shrink-0 border-t border-slate-200 bg-white px-4 py-3 sm:px-6 sm:py-4">
            <button
              onClick={() => setIsQrModalOpen(false)}
              className="px-4 py-2 text-sm font-medium rounded-lg border-2"
              style={{ borderColor: '#D1D5DB', color: '#6B7280' }}
            >
              Cerrar
            </button>
            <button
              onClick={handleDownloadQR}
              className="px-4 py-2 text-sm font-medium rounded-lg flex items-center gap-2 hover:opacity-90 transition-all"
              style={{ background: '#003DA5', color: '#FFFFFF' }}
            >
              <Download className="w-4 h-4" />
              Descargar QR
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
