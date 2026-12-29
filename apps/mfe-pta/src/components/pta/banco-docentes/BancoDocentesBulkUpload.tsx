import { AvisoTitulosDeducidos } from './AvisoTitulosDeducidos';
import React, { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Upload, AlertTriangle, Loader2,
  ArrowLeft, Download, FileSpreadsheet, MapPin, CheckCircle2,
  Search, ChevronRight, ChevronDown, Edit3, RefreshCw, Info, AlertCircle,
  Check, Globe, Building2, ArrowRight, Shield, Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import { RUND_HISTORICAL_CALL, RundConvocatoriaField } from '../../../../../shared/RundConvocatoriaField';
import { bulkUploadBancoDocentes, consultarCargaRund, getRundConvocatorias, type RundBulkWatch } from '../../../services/api/ptaApi';
import { downloadBancoDocentesTemplate } from '../../../utils/bancoDocentesExcel';
import { correctedWorkbook, correctionKey, genderSuggestions } from '../../../utils/rundBulkCorrections';
import { rundBulkOperationId } from '../../../utils/rundBulkOperationId';
import { downloadRundBulkErrorReport } from '../../../utils/rundBulkErrorReport';

interface BancoDocentesBulkUploadProps {
  onBack: () => void;
  onSuccess: () => void;
  actorId?: string;
  periodos?: any[];
  periodoSeleccionado?: string;
  onPeriodoChange?: (periodo: string) => void;
}


type WizardStep = 'upload' | 'validate' | 'importing';

export function BancoDocentesBulkUpload({ actorId, onBack, onSuccess, periodos = [], periodoSeleccionado, onPeriodoChange }: BancoDocentesBulkUploadProps) {
  const [convocatoria, setConvocatoria] = useState('');
  const requestVersion = useRef(0);
  const key = `rund:importacion:${actorId || 'sesion'}:${periodoSeleccionado || 'actual'}`;
  const [operation, setOperation] = useState('');
  const [failure, setFailure] = useState('');
  const [progress, setProgress] = useState({ done: 0, total: 0, reconnecting: false });
  const [page, setPage] = useState(0);
  const [errorPage, setErrorPage] = useState(0);
  useEffect(() => {
    setConvocatoria(''); resetState(); setLoading(false);
    // Solo se conserva el identificador. El servicio vuelve a comprobar usuario y permisos.
    let pending: string | null = null;
    try { pending = sessionStorage.getItem(key); } catch { /* Almacenamiento deshabilitado. */ }
    if (pending) void handleImportar(false, undefined, pending);
  }, [key]);
  useEffect(() => () => { requestVersion.current++; }, []);
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<any[]>([]);
  const [isSimulated, setIsSimulated] = useState(false);
  
  const [selectedDtCode, setSelectedDtCode] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const [corrections, setCorrections] = useState<Record<string, string>>({});
  const [showCorrectionPanel, setShowCorrectionPanel] = useState(false);
  const [isErrorPanelExpanded, setIsErrorPanelExpanded] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ─── Derive wizard step ───
  const currentStep: WizardStep = 
    loading ? 'importing' :
    (result && !error) ? 'validate' :
    'upload';

  const steps = [
    { id: 'upload', label: 'Subir archivo', icon: Upload },
    { id: 'validate', label: 'Validar datos', icon: Shield },
    { id: 'importing', label: 'Importar', icon: Sparkles },
  ];

  // ─── Handlers ───
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') setDragActive(true);
    else if (e.type === 'dragleave') setDragActive(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setDragActive(false);
    if (e.dataTransfer.files?.[0]) {
      const f = e.dataTransfer.files[0];
      const ext = f.name.split('.').pop()?.toLowerCase();
      if (['xlsx', 'xls', 'csv'].includes(ext || '')) {
        resetState(); setFile(f); handleImportar(true, f);
      } else { toast.error('Archivo no soportado. Use .xlsx, .xls o .csv'); }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.[0]) {
      const f = e.target.files[0];
      resetState(); setFile(f); handleImportar(true, f);
    }
  };

  const handleDownloadTemplate = () => {
    const periodo = /^20\d{2}-[12]$/.test(periodoSeleccionado || '') ? periodoSeleccionado : undefined;
    downloadBancoDocentesTemplate(periodo).catch(() => toast.error('No se pudo generar la plantilla.'));
  };

  const handleImportar = async (dryRun: boolean, fileToImport?: File, resume?: string) => {
    const currentFile = fileToImport || file;
    if (!resume && (!currentFile || loading)) return;
    const version = ++requestVersion.current;
    setLoading(true); setError(null); setValidationErrors([]); setFailure(''); setPage(0); setErrorPage(0);
    setProgress({ done: 0, total: 0, reconnecting: false });
    setIsSimulated(dryRun);
    if (!dryRun) setResult(null);

    try {
      const convocatoriaSeleccionada = convocatoria.trim() || undefined;
      const watch: RundBulkWatch = {
        id: resume || rundBulkOperationId(),
        active: () => version === requestVersion.current,
        progress: (done, total, reconnecting) => {
          if (version === requestVersion.current) setProgress({ done, total, reconnecting });
        },
      };
      setOperation(watch.id);
      if (!dryRun) {
        try { sessionStorage.setItem(key, watch.id); } catch { /* El seguimiento en pantalla sigue activo. */ }
      }
      const response = resume
        ? await consultarCargaRund(watch)
        : await bulkUploadBancoDocentes(currentFile!, dryRun, !dryRun, periodoSeleccionado, convocatoriaSeleccionada, watch);
      if (!watch.active()) return;
      if (!dryRun && response.tipo !== 'PENDIENTE') {
        try { if (sessionStorage.getItem(key) === watch.id) sessionStorage.removeItem(key); } catch { /* Sin almacenamiento. */ }
      }
      if (!response.success) {
        throw Object.assign(new Error(response.error || 'No fue posible procesar la carga.'), { tipo: response.tipo });
      }
      
      const stats = response.data || {};
      const errorCount = Number(stats.errors || 0);
      setResult({ errores: stats.errorDetails || [], data: stats });
      if (dryRun) return;

      const created = Number(stats.created || 0);
      const updated = Number(stats.updated || 0);
      const unchanged = Number(stats.unchanged || 0);
      if (stats.importacionBloqueada || (errorCount > 0 && !created && !updated && !(convocatoriaSeleccionada && unchanged))) {
        toast.error('No se importó ninguna fila. Consulte el resultado de la carga.');
        return;
      }

      if (stats.detalleNoDisponible) {
        toast.warning(stats.message || 'La carga terminó. Consulte el listado antes de repetir la importación.', { duration: 12000 });
      } else {
        const summary = [`${created} ${created === 1 ? 'creado' : 'creados'}`, `${updated} ${updated === 1 ? 'actualizado' : 'actualizados'}`];
        if (unchanged > 0) {
          const label = convocatoriaSeleccionada ? (unchanged === 1 ? 'asociado' : 'asociados') : 'sin cambios';
          summary.push(`${unchanged} ${label}`);
        }
        if (errorCount > 0) summary.push(errorCount === 1 ? '1 fila omitida por error' : `${errorCount} filas omitidas por errores`);
        toast.success(summary.join(' · '));
      }
      onSuccess();
    } catch (err: any) {
      if (version !== requestVersion.current) return;
      setFailure(err.tipo || 'SERVICIO');
      const msg = err.tipo ? err.message : 'No se pudo confirmar la respuesta de PTA. Revise la trazabilidad antes de repetir la importación.';
      setError(msg);
      if (err.response?.data?.errores) setValidationErrors(err.response.data.errores);
      toast.error(msg);
    } finally { if (version === requestVersion.current) setLoading(false); }
  };

  const resetState = () => {
    requestVersion.current++;
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFile(null); setResult(null); setError(null); setValidationErrors([]);
    setIsSimulated(false); setSelectedDtCode(null); setSearchTerm('');
    setCorrections({}); setShowCorrectionPanel(false);
    setFailure(''); setOperation(''); setPage(0);
  };

  const handleCorrectionChange = useCallback((key: string, value: string) => {
    setCorrections(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleRevalidateWithCorrections = useCallback(async () => {
    if (!file) return;
    const version = requestVersion.current;
    let correctedData: ArrayBuffer;
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      if (version !== requestVersion.current) return;
      correctedData = correctedWorkbook(data, file.name, corrections);
    } catch {
      if (version === requestVersion.current) toast.error('No se pudieron corregir todas las celdas. Revise las columnas y vuelva a cargar el archivo.');
      return;
    }
    const correctedFile = new File([correctedData], file.name.replace(/\.[^.]+$/, '.xlsx'),
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    setFile(correctedFile);
    setCorrections({}); setShowCorrectionPanel(false);
    toast.info('Correcciones aplicadas. Re-validando...');
    await handleImportar(true, correctedFile);
  }, [corrections, file, convocatoria, periodoSeleccionado, loading]);

  // ─── Computed ───
  const totalDts = 0; // Not used anymore
  const totalCetaps = result?.data?.total || 0;
  const newDts = 0; // Not used
  const updatedDts = 0; // Not used
  const newCetaps = result?.data?.created || 0;
  const updatedCetaps = result?.data?.updated || 0;
  const importableCetaps = newCetaps + updatedCetaps + (convocatoria.trim() ? Number(result?.data?.unchanged || 0) : 0);
  const identicalDts = 0; // Not used
  const identicalCetaps = result?.data?.unchanged || 0;

  const isAllIdentical = totalCetaps > 0 && identicalCetaps === totalCetaps && newCetaps === 0 && updatedCetaps === 0;
  const hasValidToImport = totalCetaps > 0 && importableCetaps > 0;
  const errorCount = Number(result?.data?.errors || 0);
  const resultErrors = Array.isArray(result?.errores) ? result.errores : [];
  const visibleErrors = resultErrors.slice(errorPage * 100, (errorPage + 1) * 100);
  const suggested = React.useMemo(() => genderSuggestions(result?.errores || []), [result]);
  const pendingChanges = Object.keys(corrections).length;
  const exampleCount = suggested.counts.Masculino + suggested.counts.Femenino;
  const errorNavigation = resultErrors.length > 100 && (
    <nav aria-label="Páginas del reporte" className="flex items-center gap-3 text-xs px-6 py-2">
      <button disabled={errorPage === 0} onClick={() => setErrorPage(errorPage - 1)}>Errores anteriores</button>
      Página {errorPage + 1} de {Math.ceil(resultErrors.length / 100)}
      <button disabled={(errorPage + 1) * 100 >= resultErrors.length} onClick={() => setErrorPage(errorPage + 1)}>Errores siguientes</button>
    </nav>
  );
  const duplicateDocumentErrors = resultErrors.filter((err: any) =>
    err && typeof err === 'object' && (err.tipo === 'DUPLICADO_DOCUMENTO' || err.duplicado === true || err.columna === 'DOCUMENTO_IDENTIDAD' && /duplicad|ya existe/i.test(String(err.mensaje || err.message || '')))
  );
  const duplicateDocumentSummaries = Array.from(
    duplicateDocumentErrors.reduce((acc: Map<string, any>, err: any) => {
      const documentNumber = String(err.documentoIdentidad || err.datoErrado || err.documentNumber || 'Sin documento');
      const current = acc.get(documentNumber) || { documentNumber, filas: new Set<number>(), mensajes: [] as string[] };
      const fila = Number(err.fila || err.row);
      if (fila) current.filas.add(fila);
      for (const filaDuplicada of err.filasDuplicadas || []) current.filas.add(Number(filaDuplicada));
      const message = String(err.mensaje || err.message || 'Documento duplicado.');
      if (!current.mensajes.includes(message)) current.mensajes.push(message);
      acc.set(documentNumber, current);
      return acc;
    }, new Map<string, any>()).values()
  ).map((item: any) => ({
    ...item,
    filas: Array.from(item.filas).filter(Boolean).sort((a: any, b: any) => Number(a) - Number(b)),
  }));
  const hasDocumentDuplicateErrors = duplicateDocumentErrors.length > 0;

  // Vista previa de docentes válidos ("correctos") que devuelve el backend en la validación.
  // El backend ya entrega result.data.results con cada registro procesado correctamente.
  const previewValidos = Array.isArray(result?.data?.results) ? result.data.results : [];

  // ═══════════════════════════════ RENDER ═══════════════════════════════
  return (
    <div className="space-y-0">
      {/* ══════ WIZARD HEADER ══════ */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm mb-5 overflow-hidden">
        {/* Title bar */}
        <div className="px-6 py-4 flex items-center gap-4 border-b border-gray-50">
          <button
            onClick={onBack}
            disabled={loading && !isSimulated}
            aria-label="Volver al listado"
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 transition-all disabled:opacity-50"
          >
            <ArrowLeft className="w-4 h-4 text-gray-500" />
          </button>
          <div className="flex-1">
            <h1 className="text-base font-bold text-gray-900 tracking-tight">Carga Masiva: Banco de Docentes</h1>
            <p className="text-[11px] text-gray-400 mt-0.5">Importación de docentes al Banco Institucional</p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm mb-5 overflow-hidden">
        {/* Stepper */}
        <div className="px-6 py-3 bg-gray-50/50 flex items-center justify-center gap-0">
          {steps.map((step, idx) => {
            const stepOrder = ['upload', 'validate', 'importing'];
            const currentIdx = stepOrder.indexOf(currentStep === 'upload' ? 'upload' : isSimulated ? 'validate' : 'importing');
            const isActive = currentIdx === idx;
            const isComplete = idx < currentIdx || (!!result && !isSimulated && !error);
            const Icon = step.icon;

            return (
              <React.Fragment key={step.id}>
                {idx > 0 && (
                  <div className={`w-12 h-px mx-1 transition-all duration-500 ${isComplete ? 'bg-emerald-400' : 'bg-gray-200'}`} />
                )}
                <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-all duration-300 ${
                  isActive ? 'bg-[#003DA5]/10' : ''
                }`}>
                  <div className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-300 ${
                    isComplete ? 'bg-emerald-500 text-white' :
                    isActive ? 'bg-[#003DA5] text-white shadow-md shadow-[#003DA5]/20' :
                    'bg-gray-200 text-gray-400'
                  }`}>
                    {isComplete ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                  </div>
                  <span className={`text-xs font-semibold transition-colors hidden sm:inline ${
                    isActive ? 'text-[#003DA5]' :
                    isComplete ? 'text-emerald-600' :
                    'text-gray-400'
                  }`}>{step.label}</span>
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* ══════ STEP CONTENT ══════ */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm p-5 mb-5">
        <RundConvocatoriaField key={periodoSeleccionado || 'sin-periodo'} periodoCarga={periodoSeleccionado}
          value={convocatoria} onChange={setConvocatoria} loadOptions={getRundConvocatorias} fixedOption={RUND_HISTORICAL_CALL}
          allowCreate disabled={loading || (!isSimulated && !!result)} />
      </div>
      <AnimatePresence mode="wait">

        {/* ━━━━━ STEP 1: UPLOAD ━━━━━ */}
        {currentStep === 'upload' && !error && (
          <motion.div
            key="upload"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.25 }}
          >
            <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-2">
                {/* Left: Drop Zone & Form */}
                <div className="p-8 flex flex-col items-center justify-center border-r border-gray-50">
                  
                  
                  <div
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`w-full max-w-sm border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all duration-200 group ${
                      dragActive
                        ? 'border-[#003DA5] bg-blue-50/60 scale-[0.98]'
                        : file
                        ? 'border-emerald-300 bg-emerald-50/30'
                        : 'border-gray-200 hover:border-[#003DA5]/40 hover:bg-gray-50/50'
                    }`}
                  >
                    <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".xlsx,.xls,.csv" className="hidden" />
                    {file ? (
                      <>
                        <div className="w-14 h-14 mx-auto mb-3 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center border border-emerald-200/60">
                          <FileSpreadsheet className="w-7 h-7" />
                        </div>
                        <p className="font-semibold text-gray-900 text-sm truncate max-w-[200px] mx-auto">{file.name}</p>
                        <p className="text-[11px] text-gray-400 mt-1">{(file.size / 1024).toFixed(1)} KB</p>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); resetState(); }}
                          className="mt-3 text-[11px] text-gray-400 hover:text-red-500 transition-colors font-medium"
                        >
                          Cambiar archivo
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="w-14 h-14 mx-auto mb-3 bg-gray-50 text-gray-400 rounded-2xl flex items-center justify-center border border-gray-200/60 group-hover:text-[#003DA5] group-hover:bg-blue-50 group-hover:border-[#003DA5]/20 transition-all">
                          <Upload className="w-7 h-7" />
                        </div>
                        <p className="font-semibold text-gray-700 text-sm">Arrastra tu archivo aquí</p>
                        <p className="text-[11px] text-gray-400 mt-1">o haz clic para seleccionar</p>
                        <p className="text-[10px] text-gray-300 mt-2">.xlsx · .xls · .csv</p>
                      </>
                    )}
                  </div>
                </div>

                {/* Right: Instructions + Template */}
                <div className="p-8 flex flex-col justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-5 flex items-center gap-2">
                      <Info className="w-3.5 h-3.5" />
                      Instrucciones
                    </h3>
                    <div className="space-y-4">
                      {[
                        { n: '1', t: 'Descargue la plantilla Excel', s: 'Hoja CARGA_DOCENTES con las 38 columnas oficiales. Los ejemplos están en las filas 3 y 4. Ingrese sus datos desde la fila 5.' },
                        { n: '2', t: 'Complete los datos', s: 'Una fila por docente. Las columnas naranja son obligatorias y las amarillas se calculan si las deja vacías. En GENERO elija Masculino o Femenino sin escribir «Ejemplo».' },
                        { n: '3', t: 'Suba el archivo', s: 'Arrastre o seleccione — se valida automáticamente fila por fila antes de importar.' },
                        { n: '4', t: 'Confirme la importación', s: 'Revise la vista previa. Al confirmar, se guardan las filas válidas y se omiten las que tienen errores.' },
                      ].map(({ n, t, s }) => (
                        <div key={n} className="flex items-start gap-3">
                          <span className="w-6 h-6 rounded-lg bg-[#003DA5]/8 text-[#003DA5] flex items-center justify-center text-[11px] font-black shrink-0 mt-0.5">{n}</span>
                          <div>
                            <p className="text-xs font-semibold text-gray-800">{t}</p>
                            <p className="text-[11px] text-gray-400 mt-0.5 leading-relaxed">{s}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="mt-6 flex items-center justify-center gap-2 px-5 py-3 bg-[#003DA5] hover:bg-[#002d7a] text-white rounded-xl text-xs font-bold transition-all shadow-sm w-full"
                  >
                    <Download className="w-4 h-4" />
                    Descargar Plantilla Excel
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {/* ━━━━━ STEP 1b: Error state ━━━━━ */}
        {error && !loading && (
          <motion.div
            key="error"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.25 }}
          >
            <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-red-100 bg-red-50/30 flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center">
                  <AlertCircle className="w-4 h-4 text-red-500" />
                </div>
                <div className="flex-1">
                  <h4 className="font-bold text-gray-900 text-sm">{failure === 'VALIDACION' ? 'Error de validación' : 'Problema de conexión o del servicio PTA'}</h4>
                  <p className="text-[11px] text-gray-500">{failure === 'VALIDACION' ? 'Revise los datos indicados antes de volver a cargar.' :
                    isSimulated ? 'La vista previa no guarda registros.' : operation && `Operación ${operation}`}</p>
                </div>
                <div className="flex gap-2">
                  {failure === 'PENDIENTE' && (
                    <button onClick={() => handleImportar(isSimulated, undefined, operation)} className="px-3 py-1.5 text-xs font-semibold bg-[#003DA5] text-white rounded-lg">
                      Consultar estado
                    </button>
                  )}
                  <button onClick={() => {
                    try { if (sessionStorage.getItem(key) === operation) sessionStorage.removeItem(key); } catch { /* Sin almacenamiento. */ }
                    resetState();
                  }} className="px-3 py-1.5 text-[11px] font-bold bg-gray-900 text-white rounded-lg hover:bg-gray-800 transition-all">
                    Cargar otro
                  </button>
                  <button onClick={onBack} className="px-3 py-1.5 text-[11px] font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50 transition-all">
                    Volver
                  </button>
                </div>
              </div>
              {validationErrors.length > 0 ? (
                <div className="border-t border-gray-100">
                  <button
                    onClick={() => setIsErrorPanelExpanded(!isErrorPanelExpanded)}
                    className="w-full px-6 py-3 flex items-center justify-between text-xs font-semibold text-gray-700 bg-gray-50/50 hover:bg-gray-100/50 transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      Ver errores detallados ({validationErrors.length})
                    </span>
                    <ChevronDown className={`w-4 h-4 transition-transform ${isErrorPanelExpanded ? 'rotate-180' : ''}`} />
                  </button>
                  <AnimatePresence>
                    {isErrorPanelExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="overflow-x-auto max-h-60 overflow-y-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-gray-50 sticky top-0 z-10 border-b border-gray-100">
                              <tr>
                                <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Ubicación</th>
                                <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Campo</th>
                                <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Actual</th>
                                <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Esperado</th>
                                <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Detalle</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                              {validationErrors.map((err, idx) =>
                                typeof err === 'string' ? (
                                  <tr key={idx}><td colSpan={5} className="px-4 py-2 text-red-700">{err}</td></tr>
                                ) : (
                                  <tr key={idx} className="hover:bg-red-50/30">
                                    <td className="px-4 py-2 text-[10px] font-mono text-gray-400">{err.hoja || 'Archivo'}{err.fila ? ` · F${err.fila}` : ''}</td>
                                    <td className="px-4 py-2 font-mono text-gray-600">{err.columna || '-'}</td>
                                    <td className="px-4 py-2">{err.datoErrado ? <span className="text-red-500 line-through font-medium">{err.datoErrado}</span> : <span className="text-gray-300">—</span>}</td>
                                    <td className="px-4 py-2">{err.valorEsperado ? <span className="text-emerald-600 font-medium">{err.valorEsperado}</span> : <span className="text-gray-300">—</span>}</td>
                                    <td className="px-4 py-2 text-gray-500 max-w-[180px] whitespace-normal">{err.mensaje}</td>
                                  </tr>
                                )
                              )}
                            </tbody>
                          </table>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <div className="p-6 text-xs text-red-800 font-mono bg-red-50/30">{error}</div>
              )}
            </div>
          </motion.div>
        )}

        {/* ━━━━━ STEP 2: VALIDATE & PREVIEW ━━━━━ */}
        {currentStep === 'validate' && (
          <motion.div
            key="validate"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.25 }}
            className=""
          >
            {/* Status + Action Bar */}
            {/* La tarjeta se ajusta a su contenido; las tablas internas (vista previa y
                errores) tienen su propio scroll acotado, así no queda espacio en blanco. */}
            <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden flex flex-col">
              {!isSimulated && result?.data?.soporteCargaMasivaId && (
                <div className="px-6 py-3 bg-blue-50 border-b border-blue-100 flex items-center gap-3">
                  <Shield className="w-4 h-4 text-[#003DA5] shrink-0" />
                  <p className="text-xs text-blue-900">
                    Archivo conservado como soporte trazable de la importación.
                    <span className="ml-2 font-mono font-semibold">{result.data.soporteCargaMasivaId}</span>
                  </p>
                </div>
              )}
              {isSimulated && file && exampleCount > 0 && (
                <div role="alert" className="px-6 py-4 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 space-y-2">
                  <strong>GENERO contiene texto de ejemplo en {exampleCount} {exampleCount === 1 ? 'fila' : 'filas'}.</strong>
                  {Object.entries(suggested.counts).map(([value, count]) => count > 0 && (
                    <p key={value}>«Ejemplo {value}» → «{value}» ({count})</p>
                  ))}
                  <p>Compruebe los datos de los docentes antes de usar estas sugerencias. Puede ajustar cada fila en el reporte. El archivo original se conserva.</p>
                  <button className="rounded-lg border border-amber-400 bg-white px-3 py-2 font-semibold"
                    onClick={() => {
                      setCorrections(prev => ({ ...suggested.changes, ...prev }));
                      setShowCorrectionPanel(true);
                    }}>
                    Preparar correcciones de género
                  </button>
                </div>
              )}
              {isSimulated && pendingChanges > 0 && (
                <div role="status" className="px-6 py-3 bg-blue-50 flex flex-wrap gap-3 items-center text-xs">
                  <strong>Cambios pendientes de validar ({pendingChanges}). Todavía no se ha guardado nada.</strong>
                  <button onClick={handleRevalidateWithCorrections} className="bg-[#003DA5] text-white px-3 py-2 rounded-lg">Validar cambios</button>
                  <button onClick={() => { setCorrections({}); setShowCorrectionPanel(false); }} className="underline">Descartar cambios</button>
                </div>
              )}
              {/* Status banner */}
              {!isSimulated ? (
                <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between gap-4">
                  <h3 className="font-bold text-gray-900 text-sm">Resultado de la importación</h3>
                  <button onClick={onBack} className="px-3 py-1.5 text-xs font-semibold text-white bg-[#003DA5] rounded-lg">
                    Ver listado de docentes
                  </button>
                  <button onClick={resetState} className="px-3 py-1.5 text-[11px] font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50">
                    Cambiar archivo
                  </button>
                </div>
              ) : isAllIdentical ? (
                <div className="px-8 py-5 flex items-center justify-between gap-4 flex-wrap bg-blue-50/40 border-b border-blue-100">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                      <Info className="w-5 h-5 text-[#003DA5]" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 text-sm">Docentes sin cambios</h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Los docentes del archivo ya tienen los mismos datos en RUND. Puede asociarlos a una convocatoria.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button onClick={resetState} className="px-4 py-2 text-xs font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50 transition-all">
                      Cambiar archivo
                    </button>
                    {convocatoria.trim() && <button
                      onClick={() => handleImportar(false)}
                      className="px-5 py-2.5 text-xs font-bold text-white bg-[#003DA5] rounded-xl flex items-center gap-2"
                    >
                      <ArrowRight className="w-4 h-4" />
                      Asociar a convocatoria
                    </button>}
                  </div>
                </div>
              ) : errorCount === 0 ? (
                <div className="px-8 py-5 flex items-center justify-between gap-4 flex-wrap bg-emerald-50/30 border-b border-emerald-100">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    </div>
                    <div>
                      <h3 className="font-bold text-gray-900 text-sm">Validación exitosa</h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {newCetaps} nuevos · {updatedCetaps} por actualizar · {identicalCetaps} sin cambios
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button onClick={resetState} className="px-4 py-2 text-xs font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50 transition-all">
                      Cambiar archivo
                    </button>
                    <button
                      onClick={() => handleImportar(false)}
                      className="px-5 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all shadow-sm flex items-center gap-2"
                    >
                      <ArrowRight className="w-4 h-4" />
                      Importar ahora
                    </button>
                  </div>
                </div>
              ) : hasValidToImport ? (
                <div className="px-6 py-4 bg-amber-50/30 border-b border-amber-100 space-y-3">
                  <div className="flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-amber-100 flex items-center justify-center">
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-900 text-sm">Archivo listo para importación parcial</h3>
                        <p className="text-[11px] text-gray-500">
                          {errorCount === 1 ? 'Se omitirá 1 fila con error.' : `Se omitirán ${errorCount} filas con errores.`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={resetState} className="px-3 py-1.5 text-[11px] font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50 transition-all">
                        Cambiar archivo
                      </button>
                      <button
                        onClick={() => handleImportar(false)}
                        disabled={pendingChanges > 0}
                        className="px-4 py-2 text-xs font-bold text-white bg-[#003DA5] hover:bg-[#002d7a] rounded-lg transition-all shadow-sm disabled:opacity-50"
                      >
                        Importar filas válidas ({importableCetaps})
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col border-b border-red-100">
                  <div className="px-6 py-4 bg-red-50/30 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center">
                        <AlertCircle className="w-4 h-4 text-red-500" />
                      </div>
                      <div>
                        <h3 className="font-bold text-gray-900 text-sm">
                          {identicalCetaps ? 'No hay cambios para importar' : 'No hay filas válidas para importar'}
                        </h3>
                        <p className="text-[11px] text-gray-500">
                          {identicalCetaps
                            ? 'Puede seleccionar una convocatoria para asociar los docentes sin cambios.'
                            : 'Consulte el reporte para revisar los errores de cada fila.'}
                        </p>
                      </div>
                    </div>
                    <button onClick={resetState} className="px-3 py-1.5 text-[11px] font-bold text-white bg-gray-900 rounded-lg hover:bg-gray-800 transition-all">
                      Cargar otro
                    </button>
                  </div>

                  {hasDocumentDuplicateErrors && (
                    <div className="px-6 py-4 bg-red-50/40 border-t border-red-100/60">
                      <div className="flex items-start gap-3">
                        <div className="w-9 h-9 rounded-xl bg-red-100 flex items-center justify-center shrink-0">
                          <Shield className="w-4 h-4 text-red-600" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h4 className="text-sm font-bold text-red-900">Validación de unicidad por documento</h4>
                          <p className="text-[11px] text-red-700 mt-0.5">
                            Las filas con el mismo documento dentro del archivo se omiten.
                          </p>
                          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 mt-3">
                            {duplicateDocumentSummaries.slice(0, 6).map((item: any) => (
                              <div key={item.documentNumber} className="rounded-lg border border-red-100 bg-white px-3 py-2 shadow-sm">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-red-500">Documento</span>
                                  <span className="text-[10px] font-mono text-gray-400">
                                    {item.filas.length ? `Fila ${item.filas.join(', ')}` : 'Archivo'}
                                  </span>
                                </div>
                                <p className="text-sm font-black text-gray-900 mt-1 truncate">{item.documentNumber}</p>
                                <p className="text-[11px] text-gray-500 mt-1 line-clamp-2">{item.mensajes[0]}</p>
                              </div>
                            ))}
                          </div>
                          {duplicateDocumentSummaries.length > 6 && (
                            <p className="text-[11px] text-red-700 mt-2 font-medium">
                              + {duplicateDocumentSummaries.length - 6} documento(s) duplicado(s) adicional(es). Revise la tabla de errores.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                  
                  {result?.errores && result.errores.length > 0 ? (
                    <div className="border-t border-red-100/50">
                      <button
                        onClick={() => setIsErrorPanelExpanded(!isErrorPanelExpanded)}
                        className="w-full px-6 py-3 flex items-center justify-between text-xs font-semibold text-red-700 bg-red-50/10 hover:bg-red-50/50 transition-colors"
                      >
                        <span className="flex items-center gap-2">
                          Ver errores detallados ({result.errores.length})
                        </span>
                        <ChevronDown className={`w-4 h-4 transition-transform ${isErrorPanelExpanded ? 'rotate-180' : ''}`} />
                      </button>
                      <AnimatePresence>
                        {isErrorPanelExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden"
                          >
                            {errorNavigation}
                            <div className="overflow-x-auto max-h-[50vh] min-h-[300px] overflow-y-auto">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-red-50/50 sticky top-0 z-10 border-b border-red-100/50">
                                  <tr>
                                    <th className="px-6 py-2.5 font-semibold text-red-700 uppercase text-[10px] tracking-wider">Ubicación</th>
                                    <th className="px-6 py-2.5 font-semibold text-red-700 uppercase text-[10px] tracking-wider">Campo</th>
                                    <th className="px-6 py-2.5 font-semibold text-red-700 uppercase text-[10px] tracking-wider">Detalle del Error</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                  {visibleErrors.map((err: any, idx: number) => {
                                    const fila = err.fila || err.row;
                                    const mensaje = err.mensaje || err.message;
                                    
                                    return typeof err === 'string' ? (
                                      <tr key={idx}><td colSpan={3} className="px-6 py-3 text-gray-700">{err}</td></tr>
                                    ) : (
                                      <tr key={idx} className="hover:bg-red-50/20">
                                        <td className="px-6 py-3 text-[10px] font-mono text-gray-400">{err.hoja || 'Archivo'}{fila ? ` · F${fila}` : ''}</td>
                                        <td className="px-6 py-3 font-mono text-gray-600">{err.columna || '-'}</td>
                                        <td className="px-6 py-3 text-gray-600">{mensaje}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  ) : error ? (
                    <div className="p-6 text-xs text-red-800 font-mono bg-red-50/30 border-t border-red-100/50">
                      {error}
                    </div>
                  ) : null}
                </div>
              )}

              {/* Metrics row inside the card */}
              <div className="px-8 py-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 border-b border-gray-100">
                {[
                  { label: 'Total Registros', value: totalCetaps, icon: Building2, color: 'text-[#003DA5]', bg: 'bg-blue-50' },
                  { label: 'Nuevos', value: newCetaps, icon: Sparkles, color: 'text-emerald-600', bg: 'bg-emerald-50' },
                  { label: 'Actualizados', value: updatedCetaps, icon: RefreshCw, color: 'text-blue-600', bg: 'bg-blue-50' },
                  { label: 'Sin Cambios', value: identicalCetaps, icon: CheckCircle2, color: 'text-gray-500', bg: 'bg-gray-100' },
                  { label: 'Errores', value: result?.data?.errors || 0, icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-50' },
                ].map(({ label, value, icon: Icon, color, bg }) => (
                  <div key={label} className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl ${bg} flex items-center justify-center`}>
                      <Icon className={`w-5 h-5 ${color}`} />
                    </div>
                    <div>
                      <span className="text-xl font-bold text-gray-900 leading-none">{value}</span>
                      <p className="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mt-0.5">{label}</p>
                    </div>
                  </div>
                ))}
              </div>

              <AvisoTitulosDeducidos
                reconocidos={result?.data?.titulosReconocidos}
                deducidos={result?.data?.titulosDeducidos}
                sinClasificar={result?.data?.titulosSinClasificar}
                filasSinTitulos={result?.data?.filasSinTitulosEnPerfil}
                filasConError={result?.data?.errors}
                detalle={(result?.data?.results || []).map((fila: any) => ({ fila: fila.sourceRowNumber, nombre: fila.fullName, titulos: fila.titulosSinClasificar || [] }))}
              />

              {/* Vista previa de docentes válidos ("correctos") */}
              {previewValidos.length > 0 && (
                <div className="border-b border-gray-50 flex flex-col min-h-0">
                  <div className="px-6 py-2.5 flex items-center justify-between bg-emerald-50/30">
                    <span className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {previewValidos.length} docente(s) válido(s){isSimulated ? ' — vista previa' : ''}
                    </span>
                    {previewValidos.length > 100 && <div className="flex gap-3 text-xs">
                      <button disabled={!page} onClick={() => setPage(page - 1)}>Anterior</button>
                      Página {page + 1} de {Math.ceil(previewValidos.length / 100)}
                      <button disabled={(page + 1) * 100 >= previewValidos.length} onClick={() => setPage(page + 1)}>Siguiente</button>
                    </div>}
                  </div>
                  <div className="overflow-x-auto overflow-y-auto max-h-[55vh] min-h-[200px]">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50/80 sticky top-0 z-10 border-b border-gray-100">
                        <tr>
                          <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Fila</th>
                          <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Nombre</th>
                          <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Documento</th>
                          <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Dedicación</th>
                          <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Horas PTA</th>
                          <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Clase</th>
                          <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-50">
                        {previewValidos.slice(page * 100, (page + 1) * 100).map((r: any, idx: number) => {
                          const estado = r.action === 'insert'
                            ? { label: 'Nuevo', cls: 'bg-emerald-50 text-emerald-700 border-emerald-100' }
                            : r.action === 'update'
                            ? { label: 'Actualizado', cls: 'bg-blue-50 text-blue-700 border-blue-100' }
                            : { label: 'Sin cambios', cls: 'bg-gray-100 text-gray-500 border-gray-200' };
                          return (
                            <tr key={idx} className="hover:bg-emerald-50/20">
                              <td className="px-4 py-2 text-[10px] font-mono text-gray-400">{r.sourceRowNumber ? `F${r.sourceRowNumber}` : idx + 1}</td>
                              <td className="px-4 py-2 text-gray-700 font-medium">{r.fullName || '—'}</td>
                              <td className="px-4 py-2 font-mono text-gray-600">{r.documentNumber || '—'}</td>
                              <td className="px-4 py-2 text-gray-700">{r.dedicacion || '—'}</td>
                              <td className="px-4 py-2 text-gray-700">{r.horasProgramables ?? '—'}</td>
                              <td className="px-4 py-2 text-gray-700">{r.claseDocente === 'PLANTA' ? 'Planta' : r.claseDocente === 'CATEDRA' ? 'Cátedra' : '—'}</td>
                              <td className="px-4 py-2">
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border ${estado.cls}`}>{estado.label}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Error correction panel (inside the card, collapsed by default) */}
              {result.errores && result.errores.length > 0 && (
                <div className="border-b border-gray-50">
                  <div className="px-6 py-2.5 flex items-center justify-between bg-gray-50/30">
                    <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1.5">
                      <AlertTriangle className="w-3 h-3 text-amber-500" />
                      {result.errores.length} {result.errores.length === 1 ? 'error de calidad' : 'errores de calidad'}
                    </span>
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => { if (!downloadRundBulkErrorReport(result.errores, file?.name)) toast.info('No hay errores para reportar.'); }}
                      className="px-3 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 border border-gray-200 text-gray-700 bg-white hover:bg-gray-50 transition-all"
                    >
                      <Download className="w-3 h-3" />
                      Descargar reporte de errores
                    </button>
                    {isSimulated && result.errores.some((e: any) => (e.fila || e.row) && e.columna) && file && (
                      <button
                        onClick={() => setShowCorrectionPanel(!showCorrectionPanel)}
                        className={`px-3 py-1 rounded-md text-[10px] font-bold transition-all flex items-center gap-1 ${
                          showCorrectionPanel ? 'bg-gray-200 text-gray-600' : 'bg-[#003DA5] text-white hover:bg-[#002d7a]'
                        }`}
                      >
                        <Edit3 className="w-3 h-3" />
                        {showCorrectionPanel ? 'Ver errores' : 'Corregir inline'}
                      </button>
                    )}
                    </div>
                  </div>

                  {errorNavigation}
                  {!showCorrectionPanel && (
                    <div className="overflow-x-auto max-h-[50vh] min-h-[300px] overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-gray-50/80 sticky top-0 z-10 border-b border-gray-100">
                          <tr>
                            <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Ubicación</th>
                            <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Campo</th>
                            <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Actual</th>
                            <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Esperado</th>
                            <th className="px-4 py-2 font-semibold text-gray-400 uppercase text-[10px] tracking-wider">Error</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {visibleErrors.map((err: any, idx: number) => {
                            const fila = err.fila || err.row;
                            const mensaje = err.mensaje || err.message;
                            
                            return typeof err === 'string' ? (
                              <tr key={idx}><td colSpan={5} className="px-4 py-2 text-gray-700">{err}</td></tr>
                            ) : (
                              <tr key={idx} className="hover:bg-amber-50/30">
                                <td className="px-4 py-2 text-[10px] font-mono text-gray-400">{err.hoja || 'Archivo'}{fila ? ` · F${fila}` : ''}</td>
                                <td className="px-4 py-2 font-mono text-gray-600">{err.columna || '-'}</td>
                                <td className="px-4 py-2">{err.datoErrado ? <span className="text-red-500 line-through font-medium">{err.datoErrado}</span> : <span className="text-gray-300">—</span>}</td>
                                <td className="px-4 py-2">{err.valorEsperado ? <span className="text-emerald-600 font-medium flex items-center gap-1"><CheckCircle2 className="w-3 h-3" /> {err.valorEsperado}</span> : <span className="text-gray-300">—</span>}</td>
                                <td className="px-4 py-2 text-gray-500 max-w-[160px] whitespace-normal">{mensaje}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {showCorrectionPanel && (
                    <div className="p-4 space-y-3">
                      <div className="bg-blue-50/50 border border-blue-100 rounded-lg p-2.5 flex items-start gap-2">
                        <Info className="w-3.5 h-3.5 text-[#003DA5] shrink-0 mt-0.5" />
                        <p className="text-[10px] text-gray-600">Corrija los valores y haga clic en <strong className="text-[#003DA5]">Re-validar</strong>.</p>
                      </div>
                      <div className="overflow-x-auto border border-gray-100 rounded-lg max-h-[50vh] min-h-[300px] overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-gray-50/80 border-b border-gray-100 sticky top-0 z-10">
                            <tr>
                              <th className="px-3 py-2 font-semibold text-gray-400 uppercase text-[10px]">Hoja</th>
                              <th className="px-3 py-2 font-semibold text-gray-400 uppercase text-[10px]">Fila</th>
                              <th className="px-3 py-2 font-semibold text-gray-400 uppercase text-[10px]">Campo</th>
                              <th className="px-3 py-2 font-semibold text-red-400 uppercase text-[10px]">Actual</th>
                              <th className="px-3 py-2 font-semibold text-emerald-500 uppercase text-[10px]">Corrección</th>
                              <th className="px-3 py-2 font-semibold text-gray-400 uppercase text-[10px]">Error</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {visibleErrors.filter((e: any) => (e.fila || e.row) && e.columna).map((err: any, idx: number) => {
                              const fila = err.fila || err.row;
                              const mensaje = err.mensaje || err.message;
                              const corrKey = correctionKey(err);
                              const hasCorrected = corrections[corrKey] !== undefined;
                              return (
                                <tr key={idx} className={hasCorrected ? 'bg-emerald-50/30' : 'bg-red-50/20'}>
                                  <td className="px-3 py-2 text-[10px] font-mono text-gray-400">{err.hoja || 'Archivo'}</td>
                                  <td className="px-3 py-2 font-mono text-gray-500">{fila}</td>
                                  <td className="px-3 py-2 font-mono text-gray-600 font-medium">{err.columna || '-'}</td>
                                  <td className="px-3 py-2"><span className="text-red-500 font-medium line-through text-[11px]">{err.datoErrado ?? '(vacío)'}</span></td>
                                  <td className="px-3 py-2">
                                    <input type="text" placeholder={err.valorEsperado || 'Nuevo valor...'} value={corrections[corrKey] || ''}
                                      onChange={(e) => handleCorrectionChange(corrKey, e.target.value)}
                                      className={`w-full px-2 py-1 border rounded text-xs font-medium transition-all focus:outline-none focus:ring-1 ${
                                        hasCorrected ? 'border-emerald-300 bg-emerald-50 text-emerald-800 focus:ring-emerald-200' : 'border-gray-200 bg-white text-gray-700 focus:ring-[#003DA5]/20'
                                      }`}
                                    />
                                  </td>
                                  <td className="px-3 py-2 text-[10px] text-gray-400 max-w-[140px] whitespace-normal">{mensaje}</td>
                                </tr>
                              );
                            })}
                            {visibleErrors.filter((e: any) => !e.fila || !e.columna).map((err: any, idx: number) => (
                              <tr key={`g-${idx}`} className="bg-yellow-50/20">
                                <td colSpan={3} className="px-3 py-2 text-[10px] text-gray-400">{err.hoja || 'Global'}</td>
                                <td colSpan={3} className="px-3 py-2 text-[10px] text-amber-600">⚠️ {err.mensaje}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-gray-400">{Object.keys(corrections).length} / {result.errores.filter((e: any) => (e.fila || e.row) && e.columna).length} corregido(s)</span>
                        <div className="flex gap-2">
                          <button onClick={() => { setCorrections({}); setShowCorrectionPanel(false); }} className="px-3 py-1.5 text-[10px] font-semibold text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50 transition-all">Cancelar</button>
                          <button onClick={handleRevalidateWithCorrections}
                            disabled={Object.keys(corrections).length === 0}
                            className={`px-3 py-1.5 text-[10px] font-bold rounded-lg transition-all flex items-center gap-1 ${Object.keys(corrections).length > 0 ? 'bg-[#003DA5] text-white hover:bg-[#002d7a]' : 'bg-gray-100 text-gray-400 cursor-not-allowed'}`}>
                            <RefreshCw className="w-3 h-3" /> Re-validar
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}

        {/* ━━━━━ STEP 3: IMPORTING ━━━━━ */}
        {currentStep === 'importing' && (
          <motion.div
            key="importing"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="bg-white border border-gray-100 rounded-2xl shadow-sm flex flex-col items-center justify-center py-20 gap-5">
              <div className="relative">
                <div className="w-16 h-16 rounded-full border-4 border-gray-100" />
                <Loader2 className="w-16 h-16 animate-spin text-[#003DA5] absolute inset-0" style={{ strokeWidth: 1.5 }} />
              </div>
              <div className="text-center">
                <h3 className="font-bold text-gray-900 text-sm">
                  {isSimulated ? 'Validando estructura...' : 'Procesando importación...'}
                </h3>
                <p role="status" className="text-xs text-gray-600 mt-1">
                  {progress.reconnecting ? 'Se interrumpió la conexión con PTA. Consultando el estado de la misma operación…'
                    : progress.total ? `${progress.done} de ${progress.total} filas procesadas` : 'Esperando el inicio del procesamiento…'}
                </p>
                {progress.total > 0 && <progress className="w-full mt-3" aria-label="Filas procesadas" value={progress.done} max={progress.total} />}
                {!isSimulated && <p className="text-xs mt-2 text-gray-600">Los cambios se confirmarán al finalizar. Puede volver a esta pestaña para consultar el resultado.</p>}
                <p className="text-[11px] mt-2 text-gray-500">Operación {operation}</p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
