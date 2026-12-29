import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  PencilLine,
  Percent,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  certificadosService,
  type PrimaTecnicaCategoriaConfig,
  type PrimaTecnicaRegistroApi as PrimaTecnicaRegistro,
} from '../../services/api/certificados.service';
import { PaginationPremium } from '../shared/PaginationPremium';
import {
  columnasPrima, crearPlantillaPrima, entradaInicial, leerPlantillaPrima, leerPrima, pesosCOP, validarFilasPrima,
  MAX_PESO_PRIMAS_MB, type EntradaPrima, type FilaPrima,
} from './primaTecnicaEntrada';
import { detallePrimas, enviarPrimas, type ResultadoCarga } from './primaTecnicaCarga';
import { PrimaTecnicaReporte } from './PrimaTecnicaReporte';
import './PrimaTecnicaModal.css';

type PrimaTecnicaCategoria = string;

type PrimaTecnicaCandidato = {
  requestId: string;
  fullName: string;
  idNumber: string;
  status?: string;
};

type EstadoCategoria = Record<
  PrimaTecnicaCategoria,
  {
    selected: PrimaTecnicaCandidato | null;
    input: EntradaPrima;
  }
>;

interface PrimaTecnicaModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const OLD_CATEGORY_META_DISABLED: Record<
  PrimaTecnicaCategoria,
  { label: string; description: string; icon: typeof Building2 }
> = {
  DIRECTIVOS: {
    label: 'Directivos',
    description: 'Gestión de porcentajes para directivos.',
    icon: Building2,
  },
  COORDINADORES: {
    label: 'Coordinadores',
    description: 'Gestión de porcentajes para coordinadores.',
    icon: Users,
  },
};

const FALLBACK_CATEGORIES: PrimaTecnicaCategoriaConfig[] = [
  {
    id: 'DIRECTIVOS',
    category: 'DIRECTIVOS',
    label: 'Directivos',
    description: 'Gestión de porcentajes para directivos.',
    template_text:
      'Percibe una prima técnica en un porcentaje igual al ({porcentaje}%) sobre la asignación básica mensual de (${valor_numerico}) {valor_letras} pesos m/cte.',
    default_template_text:
      'Percibe una prima técnica en un porcentaje igual al ({porcentaje}%) sobre la asignación básica mensual de (${valor_numerico}) {valor_letras} pesos m/cte.',
    display_order: 10,
    is_system: true,
    is_active: true,
  },
  {
    id: 'COORDINADORES',
    category: 'COORDINADORES',
    label: 'Coordinadores',
    description: 'Gestión de porcentajes para coordinadores.',
    template_text:
      'Percibe una prima de coordinación en un porcentaje igual al ({porcentaje}%) sobre la asignación básica mensual de (${valor_numerico}) {valor_letras} pesos m/cte.',
    default_template_text:
      'Percibe una prima de coordinación en un porcentaje igual al ({porcentaje}%) sobre la asignación básica mensual de (${valor_numerico}) {valor_letras} pesos m/cte.',
    display_order: 20,
    is_system: true,
    is_active: true,
  },
];

const getCategoryIcon = (category: PrimaTecnicaCategoria) => {
  if (category === 'DIRECTIVOS') return Building2;
  if (category === 'COORDINADORES') return Users;
  return FileText;
};

const formatCategoryLabel = (category: PrimaTecnicaCategoria) =>
  String(category || '')
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ') || 'Prima';

const buildCategoryState = (
  categories: PrimaTecnicaCategoriaConfig[],
  previous: EstadoCategoria = {},
): EstadoCategoria =>
  categories.reduce<EstadoCategoria>((acc, item) => {
    acc[item.category] = previous[item.category] || { selected: null, input: entradaInicial };
    return acc;
  }, {});

const buildCategoryRecordMap = <T,>(
  categories: PrimaTecnicaCategoriaConfig[],
  fallback: T,
): Record<PrimaTecnicaCategoria, T> =>
  categories.reduce<Record<PrimaTecnicaCategoria, T>>((acc, item) => {
    acc[item.category] = fallback;
    return acc;
  }, {});

const normalizeIdNumber = (value?: string | null) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/\D+/g, '');
  return digits || raw;
};

const normalizeSearchText = (value?: string | null) => {
  const base = String(value || '').toLowerCase();
  const normalized = typeof base.normalize === 'function' ? base.normalize('NFD') : base;
  return normalized
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const formatDateTime = (value?: string) => {
  if (!value) return 'Sin fecha';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Sin fecha';
  return parsed.toLocaleString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const formatPercentage = (value: number) =>
  `${Number(value || 0).toLocaleString('es-CO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}%`;

function EncabezadoPrima({
  icon: Icon, title, description, closeLabel, onClose, closeDisabled, children,
}: React.PropsWithChildren<{
  icon: typeof Search;
  title: string;
  description: string;
  closeLabel: string;
  closeDisabled?: boolean;
  onClose: () => void;
}>) {
  return (
    <div className="prima-dialog__heading">
      <span className="prima-dialog__symbol" aria-hidden="true"><Icon size={22} /></span>
      <div className="min-w-0 flex-1">
        <h2 className="text-white font-bold tracking-tight">{title}</h2>
        <p className="mt-1 text-sm text-blue-100">{description}</p>
        {children && <div className="prima-dialog__summary">{children}</div>}
      </div>
      <motion.button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        disabled={closeDisabled}
        className="prima-dialog__close"
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
      >
        <X size={20} />
      </motion.button>
    </div>
  );
}

function mostrarPrima(item: Pick<PrimaTecnicaRegistro, 'percentage' | 'amount'>) {
  if (item.amount != null) return 'Valor fijo · ' + pesosCOP(item.amount);
  return item.percentage == null ? 'Revisar porcentaje' : formatPercentage(item.percentage);
}

function ValorPrimaAsignada({ item }: { item: PrimaTecnicaRegistro }) {
  return (
    <div>
      <span className="inline-flex w-fit rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-sm font-semibold text-blue-700">
        {mostrarPrima(item)}
      </span>
      {item.amount != null && item.percentage == null && (
        <p className="mt-1 text-xs text-amber-800">Revisa el salario antes de emitir el certificado.</p>
      )}
    </div>
  );
}

function CampoPrima({ value, onChange, disabled }: {
  value: EntradaPrima;
  onChange: (next: EntradaPrima) => void;
  disabled: boolean;
}) {
  const id = React.useId();
  const pesos = value.mode === 'amount';
  const input = leerPrima(value);
  const invalid = value.text !== '' && !input;
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2">
      <legend className="sr-only">Forma de asignar la prima</legend>
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
        {(['percentage', 'amount'] as const).map(mode => (
          <label key={mode} className="min-w-0 cursor-pointer rounded-lg">
            <input
              className="sr-only"
              type="radio"
              aria-label={mode === 'percentage' ? 'Porcentaje' : 'Valor en pesos'}
              name={id}
              checked={value.mode === mode}
              onChange={() => onChange({ mode, text: '' })}
            />
            <span
              className={`flex items-center justify-center gap-1 rounded-lg px-1 text-center text-xs font-semibold transition-colors sm:text-sm ${
                value.mode === mode ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-600 hover:bg-white'
              }`}
              style={{ minHeight: 40 }}
            >
              {mode === 'percentage' ? <Percent aria-hidden className="h-4 w-4" /> : <span aria-hidden>$</span>}
              {mode === 'percentage' ? 'Porcentaje' : 'Valor en pesos'}
            </span>
          </label>
        ))}
      </div>
      <div className="relative">
        <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500">
          {pesos ? '$' : '%'}
        </span>
        <input
          type="text"
          inputMode={pesos ? 'numeric' : 'decimal'}
          aria-label={pesos ? 'Valor de la prima en pesos' : 'Porcentaje de la prima'}
          aria-describedby={id}
          aria-invalid={invalid}
          placeholder={pesos ? '200.000' : '20'}
          value={value.text}
          onChange={event => onChange({ ...value, text: event.target.value })}
          className={`min-h-11 w-full rounded-lg border-2 py-2 pl-9 pr-12 text-base outline-none transition-colors focus:ring-4 focus:ring-blue-100 ${invalid ? 'border-red-400' : 'border-slate-200 focus:border-blue-500'}`}
        />
        {pesos && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">COP</span>}
      </div>
      <p id={id} className={invalid ? 'text-xs text-red-700' : 'text-xs text-slate-600'}>
        {pesos
          ? invalid ? 'Escribe un monto positivo en pesos enteros.'
            : (input?.amount ? pesosCOP(input.amount) + ' · ' : '') + 'El monto queda fijo. Al emitir el certificado, el sistema calcula el porcentaje sobre el salario mensual que se certifica.'
          : 'Mayor que 0 y hasta 100, con máximo dos decimales.'}
      </p>
    </fieldset>
  );
}

const TEMPLATE_PLACEHOLDER_REGEX = /(\{porcentaje\}|\{valor_letras\}|\{valor_numerico\})/g;

const PLACEHOLDER_COLORS: Record<string, string> = {
  '{porcentaje}':    'bg-amber-100 text-amber-700 border-amber-200',
  '{valor_letras}':  'bg-indigo-100 text-indigo-700 border-indigo-200',
  '{valor_numerico}': 'bg-emerald-100 text-emerald-700 border-emerald-200',
};

function renderTemplateHighlighted(text: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(TEMPLATE_PLACEHOLDER_REGEX);
  return parts.map((part, index) => {
    const colorClass = PLACEHOLDER_COLORS[part];
    if (colorClass) {
      return (
        <code
          key={index}
          className={`inline rounded px-1 py-0.5 text-xs font-mono border ${colorClass}`}
        >
          {part}
        </code>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

const MODAL_ITEMS_PER_PAGE = 20;

const DEFAULT_BONUS_TEMPLATES: Record<PrimaTecnicaCategoria, string> = {
  DIRECTIVOS: 'Percibe una prima técnica en un porcentaje igual al ({porcentaje}%) sobre la asignación básica mensual de (${valor_numerico}) {valor_letras} pesos m/cte.',
  COORDINADORES: 'Percibe una prima de coordinación en un porcentaje igual al ({porcentaje}%) sobre la asignación básica mensual de (${valor_numerico}) {valor_letras} pesos m/cte.',
};
const DEFAULT_DYNAMIC_BONUS_TEMPLATE =
  'Percibe una prima en un porcentaje igual al ({porcentaje}%) sobre la asignación básica mensual de (${valor_numerico}) {valor_letras} pesos m/cte.';

const categoryContentMotion = {
  initial: { opacity: 0, y: 14 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: 'easeOut' as const },
  },
  exit: {
    opacity: 0,
    y: -10,
    transition: { duration: 0.16, ease: 'easeIn' as const },
  },
};

export function PrimaTecnicaModal({ isOpen, onClose }: PrimaTecnicaModalProps) {
  const [mounted, setMounted] = React.useState(false);
  const [categories, setCategories] =
    React.useState<PrimaTecnicaCategoriaConfig[]>(FALLBACK_CATEGORIES);
  const [isLoadingCategories, setIsLoadingCategories] = React.useState(false);
  const [activeCategory, setActiveCategory] =
    React.useState<PrimaTecnicaCategoria>('DIRECTIVOS');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [searchResults, setSearchResults] = React.useState<PrimaTecnicaCandidato[]>([]);
  const [searchLoading, setSearchLoading] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isLoadingRecords, setIsLoadingRecords] = React.useState(false);
  const [recordsByCategory, setRecordsByCategory] = React.useState<
    Record<PrimaTecnicaCategoria, PrimaTecnicaRegistro[]>
  >(buildCategoryRecordMap(FALLBACK_CATEGORIES, [] as PrimaTecnicaRegistro[]));
  const [searchPage, setSearchPage] = React.useState(1);
  const [recordsPageByCategory, setRecordsPageByCategory] = React.useState<
    Record<PrimaTecnicaCategoria, number>
  >(buildCategoryRecordMap(FALLBACK_CATEGORIES, 1));
  const [categoryState, setCategoryState] =
    React.useState<EstadoCategoria>(buildCategoryState(FALLBACK_CATEGORIES));
  const [lastSavedRecordId, setLastSavedRecordId] = React.useState<string | null>(null);
  const [isRecentSavePulse, setIsRecentSavePulse] = React.useState(false);
  const [editingRecordState, setEditingRecordState] = React.useState<{
    id: string;
    input: EntradaPrima;
  } | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = React.useState<string | null>(null);
  const [updatingRecordId, setUpdatingRecordId] = React.useState<string | null>(null);
  const [deletingRecordId, setDeletingRecordId] = React.useState<string | null>(null);
  const [secondaryView, setSecondaryView] = React.useState<'bulk' | 'consult' | null>(null);
  const returnFocus = React.useRef<HTMLButtonElement | null>(null);

  React.useLayoutEffect(() => {
    if (secondaryView) return;
    if (isOpen) returnFocus.current?.focus({ preventScroll: true });
    returnFocus.current = null;
  }, [secondaryView, isOpen]);
  const [consultQuery, setConsultQuery] = React.useState('');
  const [selectedConsultId, setSelectedConsultId] = React.useState<string | null>(null);
  const [isBulkTemplateLoading, setIsBulkTemplateLoading] = React.useState(false);
  const [isBulkUploading, setIsBulkUploading] = React.useState(false);
  const [bulkFileName, setBulkFileName] = React.useState('');
  const [bulkRows, setBulkRows] = React.useState<FilaPrima[]>([]);
  const [bulkParseError, setBulkParseError] = React.useState<string | null>(null);
  const [bulkResult, setBulkResult] = React.useState<ResultadoCarga | null>(null);
  const [isBulkReading, setIsBulkReading] = React.useState(false);
  const [processed, setProcessed] = React.useState(0);
  const bulkBodyRef = React.useRef<HTMLDivElement>(null);
  const bulkDetailRef = React.useRef<HTMLElement>(null);
  const bulkSequence = React.useRef(0);
  const uploadLock = React.useRef(false);
  const [isCreateCategoryOpen, setIsCreateCategoryOpen] = React.useState(false);
  const [isCreatingCategory, setIsCreatingCategory] = React.useState(false);
  const [newCategoryDraft, setNewCategoryDraft] = React.useState({
    label: '',
    description: '',
  });
  const [editingCategoryDraft, setEditingCategoryDraft] = React.useState<{
    category: PrimaTecnicaCategoria;
    label: string;
    description: string;
  } | null>(null);
  const [isUpdatingCategory, setIsUpdatingCategory] = React.useState(false);
  const [pendingDeleteCategory, setPendingDeleteCategory] =
    React.useState<PrimaTecnicaCategoria | null>(null);
  const [deletingCategory, setDeletingCategory] =
    React.useState<PrimaTecnicaCategoria | null>(null);
  const [pendingClearCategory, setPendingClearCategory] =
    React.useState<PrimaTecnicaCategoria | null>(null);
  const [clearingCategory, setClearingCategory] =
    React.useState<PrimaTecnicaCategoria | null>(null);
  const [templateTextByCategory, setTemplateTextByCategory] = React.useState<
    Record<PrimaTecnicaCategoria, string>
  >(buildCategoryRecordMap(FALLBACK_CATEGORIES, ''));
  const [isEditingTemplate, setIsEditingTemplate] = React.useState(false);
  const [templateDraft, setTemplateDraft] = React.useState('');
  const [isSavingTemplate, setIsSavingTemplate] = React.useState(false);
  const [isLoadingTemplate, setIsLoadingTemplate] = React.useState(false);

  const searchRequestRef = React.useRef(0);
  const savePulseTimeoutRef = React.useRef<number | null>(null);
  const saveHighlightTimeoutRef = React.useRef<number | null>(null);
  const bulkFileInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    setMounted(true);
    return () => {
      setMounted(false);
      if (savePulseTimeoutRef.current) {
        window.clearTimeout(savePulseTimeoutRef.current);
      }
      if (saveHighlightTimeoutRef.current) {
        window.clearTimeout(saveHighlightTimeoutRef.current);
      }
    };
  }, []);

  const fetchCategories = React.useCallback(async () => {
    if (!isOpen) return;
    setIsLoadingCategories(true);

    try {
      const response = await certificadosService.laborales.listarCategoriasPrimaTecnica();
      const items = Array.isArray(response) && response.length ? response : FALLBACK_CATEGORIES;
      const activeItems = items.filter((item) => item.is_active !== false);
      const nextCategories = activeItems.length ? activeItems : FALLBACK_CATEGORIES;

      setCategories(nextCategories);
      setCategoryState((prev) => buildCategoryState(nextCategories, prev));
      setRecordsByCategory((prev) => {
        const next = buildCategoryRecordMap<PrimaTecnicaRegistro[]>(nextCategories, []);
        for (const category of Object.keys(next)) {
          next[category] = prev[category] || [];
        }
        return next;
      });
      setRecordsPageByCategory((prev) => {
        const next = buildCategoryRecordMap<number>(nextCategories, 1);
        for (const category of Object.keys(next)) {
          next[category] = prev[category] || 1;
        }
        return next;
      });
      setTemplateTextByCategory((prev) => {
        const next = buildCategoryRecordMap<string>(nextCategories, '');
        for (const category of Object.keys(next)) {
          const categoryConfig = nextCategories.find((item) => item.category === category);
          next[category] = prev[category] || categoryConfig?.template_text || '';
        }
        return next;
      });
      setActiveCategory((prev) =>
        nextCategories.some((item) => item.category === prev)
          ? prev
          : nextCategories[0]?.category || 'DIRECTIVOS',
      );
      return nextCategories;
    } catch (error: any) {
      const message = String(error?.message || 'No se pudo cargar el catalogo de primas.');
      toast.error(message);
      setCategories(FALLBACK_CATEGORIES);
      return FALLBACK_CATEGORIES;
    } finally {
      setIsLoadingCategories(false);
    }
  }, [isOpen]);

  const fetchRecords = React.useCallback(async (
    category?: PrimaTecnicaCategoria,
    categoriesOverride?: PrimaTecnicaCategoriaConfig[],
  ) => {
    if (!isOpen) return;
    setIsLoadingRecords(true);

    try {
      if (category) {
        const items = await certificadosService.laborales.listarPrimaTecnica(category);
        setRecordsByCategory((prev) => ({
          ...prev,
          [category]: Array.isArray(items) ? items : [],
        }));
        return;
      }

      const categoriesToLoad = categoriesOverride?.length
        ? categoriesOverride
        : FALLBACK_CATEGORIES;
      const entries = await Promise.all(
        categoriesToLoad.map(async (item) => {
          const records = await certificadosService.laborales.listarPrimaTecnica(item.category);
          return [item.category, Array.isArray(records) ? records : []] as const;
        }),
      );

      setRecordsByCategory(
        entries.reduce<Record<PrimaTecnicaCategoria, PrimaTecnicaRegistro[]>>(
          (acc, [categoryKey, records]) => {
            acc[categoryKey] = records;
            return acc;
          },
          {},
        ),
      );
    } catch (error: any) {
      const message = String(error?.message || 'No se pudo cargar la información de prima técnica y/o coordinación.');
      toast.error(message);
    } finally {
      setIsLoadingRecords(false);
    }
  }, [isOpen]);

  const fetchTemplate = React.useCallback(async (category: PrimaTecnicaCategoria) => {
    if (!isOpen) return;
    setIsLoadingTemplate(true);
    try {
      const result = await certificadosService.laborales.obtenerPlantillaPrimaTecnica(category);
      setTemplateTextByCategory((prev) => ({ ...prev, [category]: result.template_text }));
    } catch {
      // Si falla, simplemente no se muestra texto precargado
    } finally {
      setIsLoadingTemplate(false);
    }
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) {
      searchRequestRef.current += 1;
      setSearchQuery('');
      setSearchResults([]);
      setSearchLoading(false);
      setSearchError(null);
      setSaveError(null);
      setIsSaving(false);
      setCategories(FALLBACK_CATEGORIES);
      setCategoryState(buildCategoryState(FALLBACK_CATEGORIES));
      setSearchPage(1);
      setLastSavedRecordId(null);
      setIsRecentSavePulse(false);
      setEditingRecordState(null);
      setPendingDeleteId(null);
      setUpdatingRecordId(null);
      setDeletingRecordId(null);
      setSecondaryView(null);
      setConsultQuery('');
      setSelectedConsultId(null);
      setIsBulkTemplateLoading(false);
      setIsBulkUploading(false);
      setIsBulkReading(false);
      setBulkFileName('');
      setBulkRows([]);
      setBulkParseError(null);
      setBulkResult(null);
      setIsCreateCategoryOpen(false);
      setIsCreatingCategory(false);
      setEditingCategoryDraft(null);
      setIsUpdatingCategory(false);
      setPendingDeleteCategory(null);
      setDeletingCategory(null);
      setPendingClearCategory(null);
      setClearingCategory(null);
      setNewCategoryDraft({
        label: '',
        description: '',
      });
      setRecordsPageByCategory(buildCategoryRecordMap(FALLBACK_CATEGORIES, 1));
      setActiveCategory('DIRECTIVOS');
      setTemplateTextByCategory(buildCategoryRecordMap(FALLBACK_CATEGORIES, ''));
      setIsEditingTemplate(false);
      setTemplateDraft('');
      return;
    }

    void (async () => {
      const loadedCategories = await fetchCategories();
      if (loadedCategories?.length) {
        await fetchRecords(undefined, loadedCategories);
      }
    })();
  }, [isOpen, fetchCategories, fetchRecords]);

  React.useEffect(() => {
    if (!isOpen) return;
    void fetchTemplate(activeCategory);
    setIsEditingTemplate(false);
    setTemplateDraft('');
  }, [isOpen, activeCategory, fetchTemplate]);

  React.useEffect(() => {
    if (!isOpen) return;

    const trimmed = searchQuery.trim();
    setSearchError(null);

    if (trimmed.length < 2) {
      setSearchResults([]);
      setSearchPage(1);
      setSearchLoading(false);
      return;
    }

    const requestId = ++searchRequestRef.current;
    setSearchLoading(true);

    const timeout = window.setTimeout(async () => {
      try {
        const response = await certificadosService.laborales.buscarCandidatosPrimaTecnica(
          trimmed,
          200,
        );
        if (requestId !== searchRequestRef.current) return;
        setSearchResults(Array.isArray(response) ? response : []);
        setSearchPage(1);
      } catch (error: any) {
        if (requestId !== searchRequestRef.current) return;
        setSearchResults([]);
        setSearchPage(1);
        setSearchError(String(error?.message || 'No se pudo realizar la búsqueda.'));
      } finally {
        if (requestId === searchRequestRef.current) {
          setSearchLoading(false);
        }
      }
    }, 260);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [searchQuery, isOpen]);

  const activeCategoryState =
    categoryState[activeCategory] || { selected: null, input: entradaInicial };
  const selectedCandidate = activeCategoryState.selected;
  const newBonus = leerPrima(activeCategoryState.input);
  const disableSave = isSaving || !newBonus || (!!selectedCandidate?.status && selectedCandidate.status !== 'A');

  const categoryMeta =
    categories.find((item) => item.category === activeCategory) ||
    FALLBACK_CATEGORIES.find((item) => item.category === activeCategory) || {
      id: activeCategory,
      category: activeCategory,
      label: formatCategoryLabel(activeCategory),
      description: 'Gestión de porcentajes para esta prima.',
      template_text: DEFAULT_DYNAMIC_BONUS_TEMPLATE,
      default_template_text: DEFAULT_DYNAMIC_BONUS_TEMPLATE,
    };
  const getCategoryLabel = React.useCallback(
    (category: PrimaTecnicaCategoria) =>
      categories.find((item) => item.category === category)?.label ||
      FALLBACK_CATEGORIES.find((item) => item.category === category)?.label ||
      formatCategoryLabel(category),
    [categories],
  );
  const activeRecords = recordsByCategory[activeCategory] || [];
  const currentRecordsPage = recordsPageByCategory[activeCategory] || 1;
  const totalAssignedRecords = React.useMemo(
    () =>
      Object.values(recordsByCategory).reduce(
        (total, records) => total + (Array.isArray(records) ? records.length : 0),
        0,
      ),
    [recordsByCategory],
  );
  const consultationPeople = React.useMemo(() => {
    const categoryOrder = new Map(
      categories.map((item, index) => [
        item.category,
        Number(item.display_order ?? index + 1),
      ]),
    );
    const categoryLabel = new Map(
      categories.map((item) => [item.category, item.label || formatCategoryLabel(item.category)]),
    );
    const grouped = new Map<
      string,
      {
        idNumber: string;
        fullName: string;
        records: Array<
          PrimaTecnicaRegistro & {
            categoryLabel: string;
            displayOrder: number;
          }
        >;
        searchText: string;
        latestUpdate: string;
      }
    >();

    Object.entries(recordsByCategory).forEach(([category, records]) => {
      (records || []).forEach((record) => {
        const idNumber = normalizeIdNumber(record.id_number);
        if (!idNumber) return;
        const label = categoryLabel.get(category) || formatCategoryLabel(category);
        const displayOrder = categoryOrder.get(category) ?? 100;
        const existing =
          grouped.get(idNumber) ||
          {
            idNumber,
            fullName: record.full_name,
            records: [],
            searchText: '',
            latestUpdate: record.updated_at,
          };

        existing.fullName = existing.fullName || record.full_name;
        existing.records.push({
          ...record,
          categoryLabel: label,
          displayOrder,
        });
        if (!existing.latestUpdate || new Date(record.updated_at) > new Date(existing.latestUpdate)) {
          existing.latestUpdate = record.updated_at;
        }
        grouped.set(idNumber, existing);
      });
    });

    return Array.from(grouped.values())
      .map((person) => {
        const sortedRecords = [...person.records].sort((left, right) => {
          if (left.displayOrder !== right.displayOrder) {
            return left.displayOrder - right.displayOrder;
          }
          return left.categoryLabel.localeCompare(right.categoryLabel, 'es');
        });
        const searchText = normalizeSearchText(
          `${person.fullName} ${person.idNumber} ${sortedRecords
            .map((record) => `${record.categoryLabel} ${record.category}`)
            .join(' ')}`,
        );
        return {
          ...person,
          records: sortedRecords,
          searchText,
        };
      })
      .sort((left, right) => {
        if (right.records.length !== left.records.length) {
          return right.records.length - left.records.length;
        }
        return left.fullName.localeCompare(right.fullName, 'es');
      });
  }, [categories, recordsByCategory]);
  const consultationResults = React.useMemo(() => {
    const query = normalizeSearchText(consultQuery);
    const digits = normalizeIdNumber(consultQuery);
    if (query.length < 2 && digits.length < 2) {
      return [];
    }

    return consultationPeople.filter((person) => {
      const documentMatch = digits.length >= 2 && person.idNumber.includes(digits);
      const textMatch = query.length >= 2 && person.searchText.includes(query);
      return documentMatch || textMatch;
    });
  }, [consultQuery, consultationPeople]);
  const visibleConsultationResults = React.useMemo(
    () => consultationResults.slice(0, 5),
    [consultationResults],
  );
  const selectedConsultPerson = React.useMemo(() => {
    if (!selectedConsultId) return null;
    return consultationPeople.find((person) => person.idNumber === selectedConsultId) || null;
  }, [selectedConsultId, consultationPeople]);
  const fixedBonuses = selectedConsultPerson?.records.filter(record => record.amount != null) ?? [];
  const percentageBonuses = selectedConsultPerson?.records.filter(record => record.amount == null) ?? [];

  const totalSearchPages = Math.max(
    1,
    Math.ceil(searchResults.length / MODAL_ITEMS_PER_PAGE),
  );
  const paginatedSearchResults = React.useMemo(() => {
    const start = (searchPage - 1) * MODAL_ITEMS_PER_PAGE;
    return searchResults.slice(start, start + MODAL_ITEMS_PER_PAGE);
  }, [searchResults, searchPage]);

  const totalRecordsPages = Math.max(
    1,
    Math.ceil(activeRecords.length / MODAL_ITEMS_PER_PAGE),
  );
  const paginatedRecords = React.useMemo(() => {
    const start = (currentRecordsPage - 1) * MODAL_ITEMS_PER_PAGE;
    return activeRecords.slice(start, start + MODAL_ITEMS_PER_PAGE);
  }, [activeRecords, currentRecordsPage]);

  const validatedBulkRows = React.useMemo(() => validarFilasPrima(bulkRows), [bulkRows]);

  const validBulkRows = React.useMemo(
    () => validatedBulkRows.filter((row) => row.isValid),
    [validatedBulkRows],
  );

  const bulkDetail = React.useMemo(() => detallePrimas(validatedBulkRows, bulkResult), [validatedBulkRows, bulkResult]);
  const disableUpload = isBulkReading || isBulkUploading || !!bulkResult || validBulkRows.length === 0;
  const sending = isBulkUploading && !bulkResult;

  React.useLayoutEffect(() => {
    if (secondaryView !== 'bulk') return;
    if (bulkBodyRef.current) bulkBodyRef.current.scrollTop = 0;
    if (bulkRows.length && !bulkParseError) {
      bulkDetailRef.current?.focus({ preventScroll: true });
    }
  }, [secondaryView, bulkRows, bulkResult, bulkParseError, sending]);

  React.useEffect(() => () => { bulkSequence.current++; }, [isOpen]);

  React.useEffect(() => {
    if (searchPage > totalSearchPages) {
      setSearchPage(totalSearchPages);
    }
  }, [searchPage, totalSearchPages]);

  React.useEffect(() => {
    if (currentRecordsPage > totalRecordsPages) {
      setRecordsPageByCategory((prev) => ({
        ...prev,
        [activeCategory]: totalRecordsPages,
      }));
    }
  }, [activeCategory, currentRecordsPage, totalRecordsPages]);

  React.useEffect(() => {
    if (!editingRecordState) return;
    const stillExists = activeRecords.some((item) => item.id === editingRecordState.id);
    if (!stillExists) {
      setEditingRecordState(null);
    }
  }, [activeRecords, editingRecordState]);

  const handleSelectCategory = React.useCallback((category: PrimaTecnicaCategoria) => {
    setActiveCategory(category);
    setSearchQuery('');
    setSearchResults([]);
    setSearchPage(1);
    setSearchError(null);
    setSaveError(null);
    setEditingRecordState(null);
    setPendingDeleteId(null);
    setPendingClearCategory(null);
  }, []);

  const handleSelectCandidate = (candidate: PrimaTecnicaCandidato) => {
    const normalizedCandidateId = normalizeIdNumber(candidate.idNumber);
    const existingRecord = (recordsByCategory[activeCategory] || []).find(
      (item) => normalizeIdNumber(item.id_number) === normalizedCandidateId,
    );

    if (existingRecord) {
      const existingCategory = existingRecord.category;
      const categoryLabel = getCategoryLabel(existingCategory);
      toast.error(
        `${candidate.fullName} ya tiene prima técnica y/o coordinación registrada en ${categoryLabel}.`,
      );

      setCategoryState(buildCategoryState(categories));
      setActiveCategory(existingCategory);
      setEditingRecordState(null);
      setPendingDeleteId(null);
      setSearchQuery('');
      setSearchResults([]);
      setSearchPage(1);
      setSearchError(null);
      setSaveError(null);
      setRecordsPageByCategory((prev) => ({
        ...prev,
        [existingCategory]: 1,
      }));
      setRecordsByCategory((prev) => {
        const categoryItems = prev[existingCategory] || [];
        return {
          ...prev,
          [existingCategory]: [
            existingRecord,
            ...categoryItems.filter((item) => item.id !== existingRecord.id),
          ],
        };
      });
      triggerSaveFeedback(existingRecord.id);
      return;
    }

    setCategoryState((prev) => ({
      ...prev,
      [activeCategory]: {
        input: entradaInicial,
        selected: {
          ...candidate,
          idNumber: normalizedCandidateId,
        },
      },
    }));
    setSearchQuery('');
    setSearchResults([]);
    setSearchPage(1);
    setSearchError(null);
    setSaveError(null);
  };

  const handleInputChange = (input: EntradaPrima) => {
    setSaveError(null);
    setCategoryState(prev => ({
      ...prev,
      [activeCategory]: { ...prev[activeCategory], input },
    }));
  };

  const triggerSaveFeedback = React.useCallback((recordId: string | null) => {
    if (savePulseTimeoutRef.current) {
      window.clearTimeout(savePulseTimeoutRef.current);
    }
    if (saveHighlightTimeoutRef.current) {
      window.clearTimeout(saveHighlightTimeoutRef.current);
    }
    setIsRecentSavePulse(true);
    setLastSavedRecordId(recordId);
    savePulseTimeoutRef.current = window.setTimeout(() => {
      setIsRecentSavePulse(false);
    }, 620);
    saveHighlightTimeoutRef.current = window.setTimeout(() => {
      setLastSavedRecordId(null);
    }, 2600);
  }, []);

  const handleStartEditRecord = (record: PrimaTecnicaRegistro) => {
    setPendingDeleteId(null);
    setSaveError(null);
    setEditingRecordState({
      id: record.id,
      input: record.amount != null
        ? { mode: 'amount', text: record.amount.toLocaleString('es-CO') }
        : { mode: 'percentage', text: String(record.percentage ?? '').replace('.', ',') },
    });
  };

  const handleCancelEditRecord = () => {
    setEditingRecordState(null);
  };

  const handleToggleDeleteRecord = (recordId: string) => {
    setEditingRecordState((prev) => (prev?.id === recordId ? null : prev));
    setPendingDeleteId((prev) => (prev === recordId ? null : recordId));
    setSaveError(null);
  };

  const handleUpdateRecord = async (record: PrimaTecnicaRegistro) => {
    if (!editingRecordState || editingRecordState.id !== record.id) {
      return;
    }

    const input = leerPrima(editingRecordState.input);
    if (!input) return;
    if (record.amount != null ? input.amount === record.amount : input.percentage === record.percentage) {
      setEditingRecordState(null);
      return;
    }

    setUpdatingRecordId(record.id);
    setSaveError(null);
    try {
      const response = await certificadosService.laborales.actualizarPrimaTecnica(record.id, input);
      toast.success('Prima actualizada · ' + mostrarPrima(response));
      triggerSaveFeedback(response?.id ? String(response.id) : record.id);
      setEditingRecordState(null);
      setPendingDeleteId(null);
      await fetchRecords(activeCategory);
    } catch (error: any) {
      const message = String(
        error?.message || 'No se pudo actualizar la prima técnica y/o coordinación.',
      );
      setSaveError(message);
      toast.error(message);
    } finally {
      setUpdatingRecordId(null);
    }
  };

  const handleDeleteRecord = async (record: PrimaTecnicaRegistro) => {
    setDeletingRecordId(record.id);
    setSaveError(null);
    try {
      await certificadosService.laborales.eliminarPrimaTecnica(record.id);
      toast.success('Registro eliminado correctamente.');
      setPendingDeleteId(null);
      setEditingRecordState((prev) => (prev?.id === record.id ? null : prev));
      setLastSavedRecordId((prev) => (prev === record.id ? null : prev));
      await fetchRecords(activeCategory);
    } catch (error: any) {
      const message = String(
        error?.message || 'No se pudo eliminar el registro de prima técnica y/o coordinación.',
      );
      setSaveError(message);
      toast.error(message);
    } finally {
      setDeletingRecordId(null);
    }
  };

  const handleClearCategoryAssignments = async () => {
    if (!activeRecords.length) {
      toast.info('Esta prima no tiene usuarios asignados.');
      setPendingClearCategory(null);
      return;
    }

    setClearingCategory(activeCategory);
    setSaveError(null);
    try {
      const response =
        await certificadosService.laborales.eliminarUsuariosPrimaTecnicaPorCategoria(
          activeCategory,
        );
      const deletedCount = Number(response?.deleted_count || activeRecords.length || 0);

      setRecordsByCategory((prev) => ({
        ...prev,
        [activeCategory]: [],
      }));
      setRecordsPageByCategory((prev) => ({
        ...prev,
        [activeCategory]: 1,
      }));
      setPendingDeleteId(null);
      setEditingRecordState(null);
      setLastSavedRecordId(null);
      setPendingClearCategory(null);
      await fetchRecords(activeCategory);
      toast.success(
        `${deletedCount} usuario${deletedCount !== 1 ? 's' : ''} eliminado${deletedCount !== 1 ? 's' : ''} de ${categoryMeta.label}.`,
      );
    } catch (error: any) {
      const message = String(
        error?.message || 'No se pudieron eliminar los usuarios de esta prima.',
      );
      setSaveError(message);
      toast.error(message);
    } finally {
      setClearingCategory(null);
    }
  };

  const openBulkModal = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    returnFocus.current = event.currentTarget;
    setBulkParseError(null);
    setBulkResult(null);
    setBulkRows([]);
    setBulkFileName('');
    if (bulkFileInputRef.current) {
      bulkFileInputRef.current.value = '';
    }
    setSecondaryView('bulk');
  };

  const handleDownloadBulkTemplate = async () => {
    setIsBulkTemplateLoading(true);
    try {
      const XLSX = await import('xlsx');
      const workbook = crearPlantillaPrima(XLSX);
      XLSX.writeFile(workbook, 'Plantilla_Carga_Masiva_Prima_Tecnica.xlsx');
      toast.success('Plantilla descargada correctamente.');
    } catch (error: any) {
      const message = String(error?.message || 'No se pudo descargar la plantilla.');
      setBulkParseError(message);
      toast.error(message);
    } finally {
      setIsBulkTemplateLoading(false);
    }
  };

  const handlePickBulkFile = () => {
    bulkFileInputRef.current?.click();
  };

  const handleBulkFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    if (!file || uploadLock.current) return;
    event.currentTarget.value = '';
    const sequence = ++bulkSequence.current;
    setBulkParseError(null);
    setBulkResult(null);
    setBulkRows([]);
    setBulkFileName(file.name);
    setIsBulkReading(true);

    try {
      if (!/\.xlsx?$/i.test(file.name)) {
        throw new Error('Selecciona un archivo Excel válido (.xlsx o .xls).');
      }
      if (file.size > MAX_PESO_PRIMAS_MB * 1024 * 1024) {
        throw new Error(`El archivo supera el límite de ${MAX_PESO_PRIMAS_MB} MB. Reduce su tamaño o divide los registros en varios archivos y vuelve a intentarlo.`);
      }
      const XLSX = await import('xlsx');
      const buffer = await file.arrayBuffer();
      if (sequence !== bulkSequence.current) return;
      setBulkRows(leerPlantillaPrima(XLSX, buffer));
    } catch (error) {
      if (sequence !== bulkSequence.current) return;
      setBulkParseError(error instanceof Error ? error.message : 'No se pudo leer el archivo. Vuelve a seleccionarlo.');
    } finally {
      if (sequence === bulkSequence.current) setIsBulkReading(false);
    }
  };

  const closeBulk = () => {
    if (uploadLock.current) return;
    bulkSequence.current++;
    setIsBulkReading(false);
    setSecondaryView(null);
  };

  const handleProcessBulkUpload = async () => {
    if (disableUpload || uploadLock.current) return;
    const sequence = bulkSequence.current;
    const active = () => bulkSequence.current === sequence;
    uploadLock.current = true;
    setIsBulkUploading(true);
    setProcessed(0);
    setBulkParseError(null);
    setSaveError(null);
    try {
      const result = await enviarPrimas(activeCategory, validBulkRows, setProcessed, active);
      if (!active()) return;
      const saved = [...result.values()].filter(item => item.estado === 'Creada' || item.estado === 'Actualizada');
      const pending = validatedBulkRows.length - saved.length;
      const warnings = saved.filter(item => item.alerta).length;
      setBulkResult(result);
      if (saved.length) {
        if (saved[0].id) triggerSaveFeedback(saved[0].id);
        setRecordsPageByCategory(prev => ({ ...prev, [activeCategory]: 1 }));
        await fetchRecords(activeCategory);
      }
      if (!active()) return;
      const alertSummary = warnings ? ` Con alerta: ${warnings}.` : '';
      if (pending) toast.warning(`Primas guardadas: ${saved.length}.${alertSummary} Filas por revisar: ${pending}.`);
      else if (warnings) toast.success(`Primas guardadas: ${saved.length}.${alertSummary}`);
      else toast.success(`Se guardaron todas las primas del archivo (${saved.length}).`);
    } finally {
      uploadLock.current = false;
      if (active()) setIsBulkUploading(false);
    }
  };

  const handleSave = async () => {
    if (!selectedCandidate) {
      toast.error('Selecciona una persona para continuar.');
      return;
    }

    if (!newBonus) return;

    if (selectedCandidate.status && selectedCandidate.status !== 'A') {
      setSaveError('Este usuario no cuenta con contratos activos. No es posible asignarle prima técnica y/o coordinación.');
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    try {
      const response = await certificadosService.laborales.guardarPrimaTecnica({
        category: activeCategory,
        requestId: selectedCandidate.requestId,
        idNumber: normalizeIdNumber(selectedCandidate.idNumber),
        fullName: selectedCandidate.fullName,
        ...newBonus,
      });

      const actionLabel = response?.action === 'updated' ? 'actualizado' : 'creado';
      toast.success(
        `Registro ${actionLabel} para ${categoryMeta.label.toLowerCase()} · ${mostrarPrima(response)}`,
      );
      const savedId = response?.id ? String(response.id) : null;
      triggerSaveFeedback(savedId);

      setCategoryState((prev) => ({
        ...prev,
        [activeCategory]: {
          selected: null,
          input: entradaInicial,
        },
      }));
      setSearchQuery('');
      setSearchResults([]);
      setSearchPage(1);
      setRecordsPageByCategory((prev) => ({
        ...prev,
        [activeCategory]: 1,
      }));
      await fetchRecords(activeCategory);
    } catch (error: any) {
      const message = String(
        error?.message || 'No se pudo guardar el registro de prima técnica y/o coordinación.',
      );
      setSaveError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTemplate = async () => {
    const trimmed = templateDraft.trim();
    if (!trimmed) return;
    setIsSavingTemplate(true);
    try {
      const result = await certificadosService.laborales.actualizarPlantillaPrimaTecnica(
        activeCategory,
        trimmed,
      );
      setTemplateTextByCategory((prev) => ({ ...prev, [activeCategory]: result.template_text }));
      setIsEditingTemplate(false);
      setTemplateDraft('');
      toast.success('Plantilla de párrafo actualizada correctamente.');
    } catch (error: any) {
      toast.error(
        String(error?.message || 'No se pudo guardar la plantilla.'),
      );
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleResetTemplate = async () => {
    setIsSavingTemplate(true);
    try {
      const defaultText =
        categoryMeta.default_template_text ||
        DEFAULT_BONUS_TEMPLATES[activeCategory] ||
        DEFAULT_DYNAMIC_BONUS_TEMPLATE;
      const result = await certificadosService.laborales.actualizarPlantillaPrimaTecnica(
        activeCategory,
        defaultText,
      );
      setTemplateTextByCategory((prev) => ({ ...prev, [activeCategory]: result.template_text }));
      setIsEditingTemplate(false);
      setTemplateDraft('');
      toast.success('Párrafo restablecido al texto original.');
    } catch (error: any) {
      toast.error(String(error?.message || 'No se pudo restablecer el párrafo.'));
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleCreateCategory = async () => {
    const label = newCategoryDraft.label.replace(/\s+/g, ' ').trim();
    const description = newCategoryDraft.description.replace(/\s+/g, ' ').trim();

    if (label.length < 3) {
      toast.error('Escribe un nombre de prima de al menos 3 caracteres.');
      return;
    }

    setIsCreatingCategory(true);
    try {
      const created = await certificadosService.laborales.crearCategoriaPrimaTecnica({
        label,
        description,
      });

      const nextCategories = [...categories, created].sort(
        (a, b) =>
          Number(a.display_order || 0) - Number(b.display_order || 0) ||
          String(a.label || '').localeCompare(String(b.label || ''), 'es'),
      );
      setCategories(nextCategories);
      setCategoryState((prev) => buildCategoryState(nextCategories, prev));
      setRecordsByCategory((prev) => ({
        ...prev,
        [created.category]: [],
      }));
      setRecordsPageByCategory((prev) => ({
        ...prev,
        [created.category]: 1,
      }));
      setTemplateTextByCategory((prev) => ({
        ...prev,
        [created.category]: created.template_text || DEFAULT_DYNAMIC_BONUS_TEMPLATE,
      }));
      setActiveCategory(created.category);
      setIsCreateCategoryOpen(false);
      setEditingCategoryDraft(null);
      setPendingDeleteCategory(null);
      setNewCategoryDraft({
        label: '',
        description: '',
      });
      toast.success(`Prima ${created.label || label} creada correctamente.`);
    } catch (error: any) {
      toast.error(String(error?.message || 'No se pudo crear la prima.'));
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleStartEditCategory = (meta: PrimaTecnicaCategoriaConfig) => {
    setEditingCategoryDraft({
      category: meta.category,
      label: meta.label || formatCategoryLabel(meta.category),
      description: meta.description || '',
    });
    setIsCreateCategoryOpen(false);
    setPendingDeleteCategory(null);
    handleSelectCategory(meta.category);
  };

  const handleUpdateCategory = async () => {
    if (!editingCategoryDraft) return;

    const label = editingCategoryDraft.label.replace(/\s+/g, ' ').trim();
    const description = editingCategoryDraft.description.replace(/\s+/g, ' ').trim();

    if (label.length < 3) {
      toast.error('Escribe un nombre de prima de al menos 3 caracteres.');
      return;
    }

    setIsUpdatingCategory(true);
    try {
      const updated = await certificadosService.laborales.actualizarCategoriaPrimaTecnica(
        editingCategoryDraft.category,
        {
          label,
          description,
        },
      );

      const nextCategories = categories
        .map((item) => (item.category === updated.category ? updated : item))
        .sort(
          (a, b) =>
            Number(a.display_order || 0) - Number(b.display_order || 0) ||
            String(a.label || '').localeCompare(String(b.label || ''), 'es'),
        );

      setCategories(nextCategories);
      setTemplateTextByCategory((prev) => ({
        ...prev,
        [updated.category]: updated.template_text || prev[updated.category] || DEFAULT_DYNAMIC_BONUS_TEMPLATE,
      }));
      setEditingCategoryDraft(null);
      toast.success(`Prima ${updated.label || label} actualizada correctamente.`);
    } catch (error: any) {
      toast.error(String(error?.message || 'No se pudo actualizar la prima.'));
    } finally {
      setIsUpdatingCategory(false);
    }
  };

  const handleDeleteCategory = async (meta: PrimaTecnicaCategoriaConfig) => {
    const recordCount = recordsByCategory[meta.category]?.length || 0;

    if (meta.is_system) {
      toast.error('Las primas base no se pueden eliminar.');
      return;
    }

    if (recordCount > 0) {
      toast.error('Primero elimina los usuarios asignados a esta prima.');
      return;
    }

    setDeletingCategory(meta.category);
    try {
      await certificadosService.laborales.eliminarCategoriaPrimaTecnica(meta.category);
      const nextCategories = categories.filter((item) => item.category !== meta.category);
      const nextActiveCategory =
        activeCategory === meta.category
          ? nextCategories[0]?.category || 'DIRECTIVOS'
          : activeCategory;

      setCategories(nextCategories);
      setCategoryState((prev) => {
        const next = { ...prev };
        delete next[meta.category];
        return next;
      });
      setRecordsByCategory((prev) => {
        const next = { ...prev };
        delete next[meta.category];
        return next;
      });
      setRecordsPageByCategory((prev) => {
        const next = { ...prev };
        delete next[meta.category];
        return next;
      });
      setTemplateTextByCategory((prev) => {
        const next = { ...prev };
        delete next[meta.category];
        return next;
      });
      setPendingDeleteCategory(null);
      setEditingCategoryDraft((prev) =>
        prev?.category === meta.category ? null : prev,
      );
      setActiveCategory(nextActiveCategory);
      toast.success(`Prima ${meta.label || formatCategoryLabel(meta.category)} eliminada correctamente.`);
    } catch (error: any) {
      toast.error(String(error?.message || 'No se pudo eliminar la prima.'));
    } finally {
      setDeletingCategory(null);
    }
  };

  const openConsultModal = React.useCallback((event: React.MouseEvent<HTMLButtonElement>) => {
    returnFocus.current = event.currentTarget;
    setConsultQuery('');
    setSelectedConsultId(null);
    setSecondaryView('consult');
  }, []);

  const handleSelectConsultPerson = React.useCallback((idNumber: string) => {
    setSelectedConsultId(idNumber);
    setConsultQuery('');
  }, []);

  const handleChangeConsultSelection = React.useCallback(() => {
    setSelectedConsultId(null);
    setConsultQuery('');
  }, []);

  const closeConsultModal = React.useCallback(() => {
    setSecondaryView(null);
    setConsultQuery('');
    setSelectedConsultId(null);
  }, []);

  const hasRecordMutationInProgress = Boolean(
    updatingRecordId || deletingRecordId || clearingCategory,
  );

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="prima-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !secondaryView) return;
            event.stopPropagation();
            if (secondaryView === 'bulk') closeBulk();
            else closeConsultModal();
          }}
        >
        {/* Se conserva la lista y su desplazamiento al volver desde una vista secundaria. */}
        <motion.div
          hidden={secondaryView !== null}
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 22, scale: 0.97 }}
          transition={{ type: 'spring', damping: 24, stiffness: 270 }}
          className="prima-dialog prima-dialog--main"
          role="dialog"
          aria-modal="true"
          aria-label="Prima técnica y/o coordinación"
        >
          <EncabezadoPrima
            icon={Percent}
            title="Prima técnica y/o coordinación"
            description="Asigna a cada persona un porcentaje del salario o un valor fijo en pesos."
            closeLabel="Cerrar modal"
            onClose={onClose}
          />

          <div className="prima-dialog__body">
            <div className="flex min-h-full flex-col gap-4">
            <section className="prima-dialog__panel">
              <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">Primas configuradas</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium">
                      {categories.length} prima{categories.length !== 1 ? 's' : ''}
                    </span>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium">
                      {totalAssignedRecords} usuario{totalAssignedRecords !== 1 ? 's' : ''} asignado{totalAssignedRecords !== 1 ? 's' : ''}
                    </span>
                    <span className="rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-blue-700">
                      Activa: {categoryMeta.label}
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-shrink-0">
                  <motion.button
                    type="button"
                    onClick={openConsultModal}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-all hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <Search className="h-4 w-4" />
                    <span>Consultar prima</span>
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={() => {
                      setIsCreateCategoryOpen((prev) => !prev);
                      setEditingCategoryDraft(null);
                      setPendingDeleteCategory(null);
                    }}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition-all hover:bg-blue-100"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Nueva prima</span>
                  </motion.button>
                </div>
              </div>

              {isCreateCategoryOpen && (
                <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/40 p-3">
                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Nombre de la prima
                      </label>
                      <input
                        value={newCategoryDraft.label}
                        onChange={(event) =>
                          setNewCategoryDraft((prev) => ({
                            ...prev,
                            label: event.target.value,
                          }))
                        }
                        className="w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="Ejemplo: Asesores"
                        disabled={isCreatingCategory}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Descripción
                      </label>
                      <input
                        value={newCategoryDraft.description}
                        onChange={(event) =>
                          setNewCategoryDraft((prev) => ({
                            ...prev,
                            description: event.target.value,
                          }))
                        }
                        className="w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        placeholder="Gestión de porcentajes para esta prima."
                        disabled={isCreatingCategory}
                      />
                    </div>
                    <motion.button
                      type="button"
                      onClick={handleCreateCategory}
                      disabled={isCreatingCategory || newCategoryDraft.label.trim().length < 3}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                      whileHover={
                        isCreatingCategory || newCategoryDraft.label.trim().length < 3
                          ? {}
                          : { y: -1 }
                      }
                      whileTap={
                        isCreatingCategory || newCategoryDraft.label.trim().length < 3
                          ? {}
                          : { scale: 0.98 }
                      }
                    >
                      {isCreatingCategory ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Creando...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-4 w-4" />
                          <span>Crear</span>
                        </>
                      )}
                    </motion.button>
                  </div>
                </div>
              )}

              {editingCategoryDraft && (
                <div className="mt-3 rounded-xl border border-slate-300 bg-white p-3 shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
                  <div className="mb-3 flex flex-col gap-2 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        Editar prima
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {editingCategoryDraft.category}
                      </p>
                    </div>
                    <span className="w-fit rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                      {getCategoryLabel(editingCategoryDraft.category)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Nombre visible
                      </label>
                      <input
                        value={editingCategoryDraft.label}
                        onChange={(event) =>
                          setEditingCategoryDraft((prev) =>
                            prev ? { ...prev, label: event.target.value } : prev,
                          )
                        }
                        className="w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        disabled={isUpdatingCategory}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Descripción
                      </label>
                      <input
                        value={editingCategoryDraft.description}
                        onChange={(event) =>
                          setEditingCategoryDraft((prev) =>
                            prev ? { ...prev, description: event.target.value } : prev,
                          )
                        }
                        className="w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
                        disabled={isUpdatingCategory}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <motion.button
                      type="button"
                      onClick={handleUpdateCategory}
                      disabled={
                        isUpdatingCategory ||
                        editingCategoryDraft.label.trim().length < 3
                      }
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                      whileHover={
                        isUpdatingCategory ||
                        editingCategoryDraft.label.trim().length < 3
                          ? {}
                          : { y: -1 }
                      }
                      whileTap={
                        isUpdatingCategory ||
                        editingCategoryDraft.label.trim().length < 3
                          ? {}
                          : { scale: 0.98 }
                      }
                    >
                      {isUpdatingCategory ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Guardando...</span>
                        </>
                      ) : (
                        <>
                          <Save className="h-4 w-4" />
                          <span>Guardar cambios</span>
                        </>
                      )}
                    </motion.button>
                    <motion.button
                      type="button"
                      onClick={() => setEditingCategoryDraft(null)}
                      disabled={isUpdatingCategory}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-all hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                      whileHover={isUpdatingCategory ? {} : { y: -1 }}
                      whileTap={isUpdatingCategory ? {} : { scale: 0.98 }}
                    >
                      <X className="h-4 w-4" />
                      <span>Cancelar</span>
                    </motion.button>
                  </div>
                </div>
              )}

              <div className="prima-dialog__categories mt-3 grid gap-3 overflow-y-auto">
                {categories.map((meta, index) => {
                  const category = meta.category;
                  const Icon = getCategoryIcon(category);
                  const active = category === activeCategory;
                  const recordCount = recordsByCategory[category]?.length || 0;
                  const isDeletingThisCategory = deletingCategory === category;
                  const canDeleteCategory = !meta.is_system && recordCount === 0;

                  return (
                    <motion.div
                      key={category}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectCategory(category)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          handleSelectCategory(category);
                        }
                      }}
                      aria-pressed={active}
                      className={`prima-dialog__category group relative min-h-[86px] overflow-hidden rounded-xl border px-3 py-3 text-left transition-all ${
                        active
                          ? 'border-blue-400 bg-blue-50/60 shadow-[0_8px_22px_rgba(37,99,235,0.12)] ring-2 ring-blue-100'
                          : 'border-slate-200 bg-slate-50/70 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-blue-200 hover:bg-white hover:shadow-sm'
                      }`}
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.995 }}
                      transition={{ duration: 0.15, ease: 'easeOut' }}
                    >
                      <span
                        className={`absolute inset-y-0 left-0 w-1.5 ${
                          active ? 'bg-blue-600' : 'bg-slate-300 group-hover:bg-blue-300'
                        }`}
                      />
                      <div className="flex min-w-0 items-start gap-3 pl-1.5">
                        <motion.span
                          className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border ${
                            active
                              ? 'border-blue-200 bg-white text-blue-700'
                              : 'border-slate-200 bg-white text-slate-500'
                          }`}
                          animate={active ? { scale: [1, 1.06, 1] } : { scale: 1 }}
                          transition={{ duration: 0.22 }}
                        >
                          <Icon className="w-5 h-5" />
                        </motion.span>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-start justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                              {meta.label}
                            </p>
                            <span
                              className={`flex-shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                active
                                  ? 'border-blue-200 bg-white text-blue-700'
                                  : 'border-slate-200 bg-white text-slate-600'
                              }`}
                            >
                              {recordCount}
                            </span>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-600 truncate">
                            {meta.description || 'Gestión de porcentajes para esta prima.'}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-medium text-slate-500">
                              Prima {index + 1}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {meta.is_system && (
                                <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-semibold text-slate-600">
                                  Base
                                </span>
                              )}
                              {active && (
                                <span className="rounded-full bg-blue-600 px-2 py-0.5 font-semibold text-white">
                                  Seleccionada
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.preventDefault();
                                  event.stopPropagation();
                                  handleStartEditCategory(meta);
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700 transition-colors hover:bg-blue-50"
                                title="Editar prima"
                              >
                                <PencilLine className="h-3.5 w-3.5" />
                              </button>
                              {!meta.is_system && (
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    if (!canDeleteCategory) {
                                      toast.error('Primero elimina los usuarios asignados a esta prima.');
                                      return;
                                    }
                                    setEditingCategoryDraft(null);
                                    setIsCreateCategoryOpen(false);
                                    setPendingDeleteCategory((prev) =>
                                      prev === category ? null : category,
                                    );
                                  }}
                                  disabled={isDeletingThisCategory}
                                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                                    canDeleteCategory
                                      ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                                      : 'border-slate-200 bg-white text-slate-400'
                                  }`}
                                  title={
                                    canDeleteCategory
                                      ? 'Eliminar prima'
                                      : 'No se puede eliminar con usuarios asignados'
                                  }
                                >
                                  {isDeletingThisCategory ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                          <AnimatePresence initial={false}>
                            {pendingDeleteCategory === category && (
                              <motion.div
                                className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2"
                                initial={{ opacity: 0, height: 0, y: -4 }}
                                animate={{ opacity: 1, height: 'auto', y: 0 }}
                                exit={{ opacity: 0, height: 0, y: -4 }}
                                transition={{ duration: 0.18, ease: 'easeOut' }}
                                onClick={(event) => event.stopPropagation()}
                              >
                                <p className="text-xs font-medium text-red-800">
                                  Eliminar esta prima del catalogo.
                                </p>
                                <div className="mt-2 flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      void handleDeleteCategory(meta);
                                    }}
                                    disabled={isDeletingThisCategory}
                                    className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    {isDeletingThisCategory ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                    <span>Confirmar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      setPendingDeleteCategory(null);
                                    }}
                                    disabled={isDeletingThisCategory}
                                    className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                                  >
                                    Cancelar
                                  </button>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
              {isLoadingCategories && (
                <div className="mt-2 flex items-center gap-2 px-2 py-1 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Actualizando catalogo de primas...</span>
                </div>
              )}
            </section>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`category-content-${activeCategory}`}
                variants={categoryContentMotion}
                initial="initial"
                animate="animate"
                exit="exit"
                className="flex min-h-[320px] flex-1 flex-col gap-5"
              >

            {/* ── Editor de párrafo de prima ── */}
            <section className="prima-dialog__panel prima-dialog__template">
              <div className="flex flex-col gap-3 border-b border-blue-100 bg-blue-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-700" />
                  <h3 className="text-slate-900 font-semibold text-sm sm:text-base">
                    Párrafo de {categoryMeta.label}
                  </h3>
                </div>
                {!isEditingTemplate && (
                  <div className="flex items-center gap-2">
                    <motion.button
                      type="button"
                      onClick={handleResetTemplate}
                      disabled={isSavingTemplate}
                      title="Restablecer al texto original"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-all hover:bg-slate-100 hover:text-slate-800 disabled:opacity-60 disabled:cursor-not-allowed"
                      whileHover={isSavingTemplate ? {} : { y: -1 }}
                      whileTap={isSavingTemplate ? {} : { scale: 0.97 }}
                    >
                      {isSavingTemplate ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>Restablecer</span>
                    </motion.button>
                    <motion.button
                      type="button"
                      onClick={() => {
                        setTemplateDraft(templateTextByCategory[activeCategory]);
                        setIsEditingTemplate(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 transition-all hover:bg-blue-100"
                      whileHover={{ y: -1 }}
                      whileTap={{ scale: 0.97 }}
                    >
                      <PencilLine className="w-3.5 h-3.5" />
                      <span>Editar párrafo</span>
                    </motion.button>
                  </div>
                )}
              </div>

              <div className="space-y-3 p-4 sm:p-5">
              <p className="text-xs text-slate-500">
                <code className="bg-white border border-slate-200 rounded px-1 py-0.5 font-mono text-indigo-700">{'{porcentaje}'}</code>{' '}
                muestra el porcentaje asignado o, si la prima es fija, su equivalente sobre el salario mensual del certificado.{' '}
                <code className="bg-white border border-slate-200 rounded px-1 py-0.5 font-mono text-indigo-700">{'{valor_numerico}'}</code> y{' '}
                <code className="bg-white border border-slate-200 rounded px-1 py-0.5 font-mono text-indigo-700">{'{valor_letras}'}</code>{' '}
                muestran el valor de la prima en pesos y en letras.
              </p>

              {isLoadingTemplate ? (
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Cargando...</span>
                </div>
              ) : isEditingTemplate ? (
                <div className="space-y-3">
                  <textarea
                    rows={3}
                    value={templateDraft}
                    onChange={(e) => setTemplateDraft(e.target.value)}
                    className="w-full border-2 border-blue-200 rounded-lg p-3 text-sm outline-none transition-all focus:border-blue-500 focus:ring-4 focus:ring-blue-100 resize-none bg-white"
                    placeholder="Escribe el párrafo usando los placeholders indicados..."
                    disabled={isSavingTemplate}
                  />
                  <div className="flex flex-wrap gap-2 justify-end">
                    <motion.button
                      type="button"
                      onClick={handleSaveTemplate}
                      disabled={isSavingTemplate || !templateDraft.trim()}
                      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-all hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
                      whileHover={isSavingTemplate || !templateDraft.trim() ? {} : { y: -1 }}
                      whileTap={isSavingTemplate || !templateDraft.trim() ? {} : { scale: 0.97 }}
                    >
                      {isSavingTemplate ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Guardando...</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>Guardar párrafo</span>
                        </>
                      )}
                    </motion.button>
                    <motion.button
                      type="button"
                      onClick={() =>
                        setTemplateDraft(
                          categoryMeta.default_template_text ||
                            DEFAULT_BONUS_TEMPLATES[activeCategory] ||
                            DEFAULT_DYNAMIC_BONUS_TEMPLATE,
                        )
                      }
                      disabled={isSavingTemplate}
                      title="Rellenar con el texto original"
                      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 transition-all hover:bg-slate-100 disabled:opacity-60"
                      whileHover={isSavingTemplate ? {} : { y: -1 }}
                      whileTap={isSavingTemplate ? {} : { scale: 0.97 }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restablecer</span>
                    </motion.button>
                    <motion.button
                      type="button"
                      onClick={() => {
                        setIsEditingTemplate(false);
                        setTemplateDraft('');
                      }}
                      disabled={isSavingTemplate}
                      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-all hover:bg-slate-100 disabled:opacity-60"
                      whileHover={isSavingTemplate ? {} : { y: -1 }}
                      whileTap={isSavingTemplate ? {} : { scale: 0.97 }}
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancelar</span>
                    </motion.button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-700 bg-white rounded-lg border border-blue-100 px-3 py-2.5 leading-relaxed">
                  {templateTextByCategory[activeCategory]
                    ? renderTemplateHighlighted(templateTextByCategory[activeCategory])
                    : <span className="text-slate-400 italic">Sin plantilla cargada.</span>
                  }
                </p>
              )}
              </div>
            </section>

            <section className="prima-dialog__panel">
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                    <Search className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                      Buscar en solicitudes
                    </h3>
                    <p className="truncate text-xs text-slate-500">
                      {categoryMeta.label}
                    </p>
                  </div>
                </div>
                <motion.button
                  type="button"
                  onClick={openBulkModal}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 transition-all hover:bg-blue-100 sm:flex-shrink-0"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <Upload className="w-4 h-4" />
                  <span>Carga masiva</span>
                </motion.button>
              </div>

              <div className="flex w-full flex-col gap-3 md:flex-row md:items-stretch">
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Escribe nombre o número de identificación..."
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    className="min-h-11 w-full rounded-lg border-2 border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100 sm:text-[15px]"
                  />
                </div>
              </div>

              {searchError && (
                <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  <span>{searchError}</span>
                </div>
              )}

              {searchQuery.trim().length > 0 && searchQuery.trim().length < 2 && (
                <p className="mt-2 text-xs sm:text-sm text-slate-500">
                  Ingresa al menos 2 caracteres para buscar.
                </p>
              )}

              {searchLoading && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Buscando coincidencias...</span>
                </div>
              )}

              {!searchLoading &&
                searchQuery.trim().length >= 2 &&
                !searchError &&
                searchResults.length === 0 && (
                  <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
                    No se encontraron usuarios para la busqueda.
                  </div>
                )}

              {!searchLoading && searchResults.length > 0 && (
                <div className="mt-3 space-y-3">
                  <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                    {paginatedSearchResults.map((item) => (
                      <motion.button
                        key={`${item.requestId}-${item.idNumber}`}
                        onClick={() => handleSelectCandidate(item)}
                        className="w-full text-left px-3 py-3 transition-colors hover:bg-blue-50 sm:px-4"
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.18, ease: 'easeOut' }}
                      >
                        <div className="flex items-start gap-3">
                          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
                            <UserRound className="h-4 w-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="truncate text-sm font-semibold text-slate-900 sm:text-[15px]">
                                {item.fullName}
                              </p>
                              {item.status && item.status !== 'A' && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                                  <AlertCircle className="w-3 h-3 flex-shrink-0" />
                                  Sin contrato activo
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
                              CC {normalizeIdNumber(item.idNumber)}
                            </p>
                          </div>
                        </div>
                      </motion.button>
                    ))}
                  </div>

                  {searchResults.length > MODAL_ITEMS_PER_PAGE && (
                    <PaginationPremium
                      currentPage={searchPage}
                      totalPages={totalSearchPages}
                      onPageChange={setSearchPage}
                      itemsPerPage={MODAL_ITEMS_PER_PAGE}
                      totalItems={searchResults.length}
                    />
                  )}
                </div>
              )}
            </section>

            {selectedCandidate && (
              <section className="rounded-xl border border-blue-300 bg-white p-4 shadow-[0_8px_22px_rgba(37,99,235,0.10)] sm:p-5">
                <div className="mb-4 flex flex-col gap-3 border-b border-blue-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 flex-shrink-0">
                    <UserRound className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                      Usuario seleccionado
                    </p>
                    <p className="truncate font-semibold text-slate-900">{selectedCandidate.fullName}</p>
                    <p className="text-sm text-slate-600">
                      CC {normalizeIdNumber(selectedCandidate.idNumber)}
                    </p>
                  </div>
                </div>
                <span className="inline-flex w-fit items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                  {categoryMeta.label}
                </span>
                </div>

                {selectedCandidate.status && selectedCandidate.status !== 'A' && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="text-sm font-semibold text-amber-800">
                        Usuario sin contratos activos
                      </p>
                      <p className="text-sm text-amber-700 mt-0.5">
                        Este usuario no cuenta con contratos activos. No es posible asignarle prima técnica y/o coordinación.
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
                  <CampoPrima value={activeCategoryState.input} onChange={handleInputChange} disabled={isSaving} />

                  <motion.button
                    onClick={handleSave}
                    disabled={disableSave}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-all disabled:cursor-not-allowed disabled:opacity-60"
                    style={{
                      background:
                        'linear-gradient(135deg, #1D4ED8 0%, #1E40AF 100%)',
                      boxShadow: '0 8px 18px rgba(30, 64, 175, 0.2)',
                    }}
                    whileHover={disableSave ? {} : { y: -1, scale: 1.01 }}
                    whileTap={disableSave ? {} : { scale: 0.985 }}
                  >
                    {isSaving ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Guardando...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="w-4 h-4" />
                        <span>Agregar</span>
                      </>
                    )}
                  </motion.button>
                </div>

                {saveError && (
                  <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    <span>{saveError}</span>
                  </div>
                )}
              </section>
            )}

            <section className="prima-dialog__panel flex min-h-[280px] flex-1 flex-col">
              <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
                    <Users className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-900 sm:text-base">
                      Registros guardados
                    </h3>
                    <p className="truncate text-xs text-slate-500">
                      {categoryMeta.label}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-fit rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-600 sm:text-sm">
                    {activeRecords.length} registro{activeRecords.length !== 1 ? 's' : ''}
                  </span>
                  {activeRecords.length > 0 && (
                    <motion.button
                      type="button"
                      onClick={() =>
                        setPendingClearCategory((prev) =>
                          prev === activeCategory ? null : activeCategory,
                        )
                      }
                      disabled={
                        isLoadingRecords ||
                        isSaving ||
                        hasRecordMutationInProgress ||
                        clearingCategory === activeCategory
                      }
                      className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition-all hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                      whileHover={
                        isLoadingRecords ||
                        isSaving ||
                        hasRecordMutationInProgress ||
                        clearingCategory === activeCategory
                          ? {}
                          : { y: -1 }
                      }
                      whileTap={
                        isLoadingRecords ||
                        isSaving ||
                        hasRecordMutationInProgress ||
                        clearingCategory === activeCategory
                          ? {}
                          : { scale: 0.98 }
                      }
                    >
                      {clearingCategory === activeCategory ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                      <span>Vaciar prima</span>
                    </motion.button>
                  )}
                </div>
              </div>

              <AnimatePresence initial={false}>
                {pendingClearCategory === activeCategory && activeRecords.length > 0 && (
                  <motion.div
                    className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3"
                    initial={{ opacity: 0, height: 0, y: -4 }}
                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                    exit={{ opacity: 0, height: 0, y: -4 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-red-200 bg-white text-red-700">
                          <Trash2 className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-red-900">
                            Eliminar usuarios de {categoryMeta.label}
                          </p>
                          <p className="text-xs text-red-700 sm:text-sm">
                            Se quitaran {activeRecords.length} usuario{activeRecords.length !== 1 ? 's' : ''} asignado{activeRecords.length !== 1 ? 's' : ''}. La prima y su parrafo se conservaran.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 sm:flex-shrink-0">
                        <motion.button
                          type="button"
                          onClick={handleClearCategoryAssignments}
                          disabled={clearingCategory === activeCategory}
                          className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-all hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                          whileHover={
                            clearingCategory === activeCategory ? {} : { y: -1 }
                          }
                          whileTap={
                            clearingCategory === activeCategory ? {} : { scale: 0.98 }
                          }
                        >
                          {clearingCategory === activeCategory ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                          <span>Confirmar</span>
                        </motion.button>
                        <motion.button
                          type="button"
                          onClick={() => setPendingClearCategory(null)}
                          disabled={clearingCategory === activeCategory}
                          className="inline-flex min-h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-all hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
                          whileHover={
                            clearingCategory === activeCategory ? {} : { y: -1 }
                          }
                          whileTap={
                            clearingCategory === activeCategory ? {} : { scale: 0.98 }
                          }
                        >
                          Cancelar
                        </motion.button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {isLoadingRecords ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-4 text-sm text-slate-600 flex items-center gap-2 flex-1">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Cargando registros...</span>
                </div>
              ) : activeRecords.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                  <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500">
                    <Users className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-semibold text-slate-800">
                    Sin usuarios asignados
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-500 sm:text-sm">
                    Los registros apareceran aqui cuando se agreguen a {categoryMeta.label}.
                  </p>
                </div>
              ) : (
                <div className="flex flex-1 min-h-0 flex-col gap-3">
                  <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
                    {paginatedRecords.map((item) => {
                      const isHighlighted = lastSavedRecordId === item.id;
                      const isEditing = editingRecordState?.id === item.id;
                      const validEdit = isEditing && leerPrima(editingRecordState.input);
                      const isUpdatingThisRecord = updatingRecordId === item.id;
                      const isDeletingThisRecord = deletingRecordId === item.id;
                      const isDeletePending = pendingDeleteId === item.id;
                      const disableRowActions =
                        hasRecordMutationInProgress || isLoadingRecords || isSaving;

                      return (
                      <motion.div
                        key={item.id}
                        className={`prima-dialog__record rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${
                          isHighlighted ? 'border-emerald-300 bg-emerald-50/70' : 'border-slate-200 bg-white hover:border-blue-200'
                        }`}
                        initial={{ opacity: 0, y: 10, scale: 0.995 }}
                        animate={{
                          opacity: 1,
                          y: 0,
                          scale: 1,
                          boxShadow: isHighlighted
                            ? '0 0 0 2px rgba(52, 211, 153, 0.35)'
                            : '0 0 0 0 rgba(52, 211, 153, 0)',
                        }}
                        exit={{ opacity: 0, y: -8, scale: 0.99 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        layout
                      >
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500">
                              <UserRound className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900">{item.full_name}</p>
                              <p className="text-xs sm:text-sm text-slate-600">
                                CC {normalizeIdNumber(item.id_number)}
                              </p>
                            </div>
                          </div>

                          <div className={isEditing ? 'w-full lg:max-w-md' : 'w-full lg:w-auto lg:min-w-[320px]'}>
                            {isEditing ? (
                              <div className="space-y-2">
                                <CampoPrima
                                  value={editingRecordState.input}
                                  disabled={disableRowActions}
                                  onChange={input => {
                                    setSaveError(null);
                                    setEditingRecordState({ id: item.id, input });
                                  }}
                                />
                                {saveError && <p role="alert" className="text-xs text-red-700">{saveError}</p>}
                                <div className="flex flex-wrap gap-2 lg:justify-end">
                                  <motion.button
                                    onClick={() => handleUpdateRecord(item)}
                                    disabled={!validEdit || disableRowActions}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition-all hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed"
                                    whileHover={!validEdit || disableRowActions ? {} : { y: -1 }}
                                    whileTap={!validEdit || disableRowActions ? {} : { scale: 0.98 }}
                                  >
                                    {isUpdatingThisRecord ? (
                                      <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        <span>Guardando...</span>
                                      </>
                                    ) : (
                                      <>
                                        <Save className="w-3.5 h-3.5" />
                                        <span>Guardar</span>
                                      </>
                                    )}
                                  </motion.button>
                                  <motion.button
                                    onClick={handleCancelEditRecord}
                                    disabled={isUpdatingThisRecord || isDeletingThisRecord}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-all hover:bg-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                                    whileHover={isUpdatingThisRecord || isDeletingThisRecord ? {} : { y: -1 }}
                                    whileTap={isUpdatingThisRecord || isDeletingThisRecord ? {} : { scale: 0.98 }}
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Cancelar</span>
                                  </motion.button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <div className="sm:text-right">
                                  <ValorPrimaAsignada item={item} />
                                  <p className="mt-1 text-xs text-slate-500">
                                    Actualizado: {formatDateTime(item.updated_at)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-2 lg:justify-end">
                                  <motion.button
                                    onClick={() => handleStartEditRecord(item)}
                                    disabled={disableRowActions}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition-all hover:bg-blue-100 disabled:opacity-60 disabled:cursor-not-allowed"
                                    whileHover={disableRowActions ? {} : { y: -1 }}
                                    whileTap={disableRowActions ? {} : { scale: 0.98 }}
                                  >
                                    <PencilLine className="w-3.5 h-3.5" />
                                    <span>Editar prima</span>
                                  </motion.button>
                                  <motion.button
                                    onClick={() => handleToggleDeleteRecord(item.id)}
                                    disabled={disableRowActions}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition-all hover:bg-red-100 disabled:opacity-60 disabled:cursor-not-allowed"
                                    whileHover={disableRowActions ? {} : { y: -1 }}
                                    whileTap={disableRowActions ? {} : { scale: 0.98 }}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>{isDeletePending ? 'Cancelar' : 'Eliminar'}</span>
                                  </motion.button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <AnimatePresence initial={false}>
                          {isDeletePending && !isEditing && (
                            <motion.div
                              className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                              initial={{ opacity: 0, height: 0, y: -4 }}
                              animate={{ opacity: 1, height: 'auto', y: 0 }}
                              exit={{ opacity: 0, height: 0, y: -4 }}
                              transition={{ duration: 0.18, ease: 'easeOut' }}
                            >
                              <p className="text-xs sm:text-sm text-red-800">
                                Esta acción eliminará el registro de forma permanente.
                              </p>
                              <div className="flex items-center gap-2 sm:flex-shrink-0">
                                <motion.button
                                  onClick={() => setPendingDeleteId(null)}
                                  disabled={isDeletingThisRecord || hasRecordMutationInProgress}
                                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 disabled:cursor-not-allowed"
                                  whileHover={isDeletingThisRecord || hasRecordMutationInProgress ? {} : { y: -1 }}
                                  whileTap={isDeletingThisRecord || hasRecordMutationInProgress ? {} : { scale: 0.98 }}
                                >
                                  Cancelar
                                </motion.button>
                                <motion.button
                                  onClick={() => handleDeleteRecord(item)}
                                  disabled={hasRecordMutationInProgress && !isDeletingThisRecord}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed"
                                  whileHover={hasRecordMutationInProgress && !isDeletingThisRecord ? {} : { y: -1 }}
                                  whileTap={hasRecordMutationInProgress && !isDeletingThisRecord ? {} : { scale: 0.98 }}
                                >
                                  {isDeletingThisRecord ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      <span>Eliminando...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Confirmar</span>
                                    </>
                                  )}
                                </motion.button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    )})}
                  </div>

                  {activeRecords.length > MODAL_ITEMS_PER_PAGE && (
                    <PaginationPremium
                      currentPage={currentRecordsPage}
                      totalPages={totalRecordsPages}
                      onPageChange={(page) =>
                        setRecordsPageByCategory((prev) => ({
                          ...prev,
                          [activeCategory]: page,
                        }))
                      }
                      itemsPerPage={MODAL_ITEMS_PER_PAGE}
                      totalItems={activeRecords.length}
                    />
                  )}
                </div>
              )}
            </section>
              </motion.div>
            </AnimatePresence>
            </div>
          </div>

          <div className="prima-dialog__footer">
            <p className="text-xs sm:text-sm text-slate-600 inline-flex items-center gap-2">
              <motion.span
                animate={isRecentSavePulse ? { scale: [1, 1.35, 1], rotate: [0, -12, 0] } : { scale: 1, rotate: 0 }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
                className="inline-flex"
              >
                <CheckCircle2 className="w-4 h-4 text-green-600" />
              </motion.span>
              Gestiona y actualiza las primas por porcentaje o valor fijo por categoría.
            </p>
            <motion.button
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.98 }}
            >
              Cerrar
            </motion.button>
          </div>
        </motion.div>

          {secondaryView === 'consult' && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.98 }}
              transition={{ type: 'spring', damping: 24, stiffness: 260 }}
              className="prima-dialog prima-dialog--consult"
              role="dialog"
              aria-modal="true"
              aria-label="Consulta de primas"
            >
              <EncabezadoPrima
                icon={Search}
                title="Consulta de primas"
                description="Consulta las primas asignadas a cada persona."
                closeLabel="Cerrar consulta de primas"
                onClose={closeConsultModal}
              >
                <span>{consultationPeople.length} usuario{consultationPeople.length !== 1 ? 's' : ''}</span>
                <span>{totalAssignedRecords} {totalAssignedRecords === 1 ? 'asignación' : 'asignaciones'}</span>
              </EncabezadoPrima>

              <div className="prima-dialog__body space-y-4">
                <section className="prima-consult__search">
                  {!selectedConsultPerson && (
                    <label htmlFor="prima-consult-search">Nombre, documento o prima</label>
                  )}
                  <AnimatePresence mode="wait" initial={false}>
                    {selectedConsultPerson ? (
                      <motion.div
                        key="selected-consult-summary"
                        className="rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-3"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: 'easeOut' }}
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-white text-blue-700">
                              <UserRound className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {selectedConsultPerson.fullName}
                              </p>
                              <p className="text-xs text-slate-600">
                                CC {selectedConsultPerson.idNumber} · {selectedConsultPerson.records.length} prima{selectedConsultPerson.records.length !== 1 ? 's' : ''}
                              </p>
                            </div>
                          </div>
                          <motion.button
                            type="button"
                            onClick={handleChangeConsultSelection}
                            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 transition-all hover:bg-blue-50 sm:flex-shrink-0"
                            whileHover={{ y: -1 }}
                            whileTap={{ scale: 0.98 }}
                          >
                            <Search className="h-4 w-4" />
                            <span>Cambiar consulta</span>
                          </motion.button>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="consult-search-input"
                        className="relative"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: 'easeOut' }}
                      >
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="text"
                          value={consultQuery}
                          onChange={(event) => {
                            setConsultQuery(event.target.value);
                            setSelectedConsultId(null);
                          }}
                          id="prima-consult-search"
                          placeholder="Escribe al menos 2 caracteres"
                          className="min-h-11 w-full rounded-lg border-2 border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none transition-all focus:border-blue-500 focus:bg-white focus:ring-4 focus:ring-blue-100 sm:text-[15px]"
                          autoFocus
                        />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </section>

                {!selectedConsultPerson && consultQuery.trim() !== '' && (
                  <section className="prima-consult__matches">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <p className="font-semibold text-slate-900">Resultados ({consultationResults.length})</p>
                      {isLoadingRecords && (
                        <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-blue-600" />
                      )}
                    </div>

                    {normalizeSearchText(consultQuery).length < 2 && normalizeIdNumber(consultQuery).length < 2 ? (
                      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
                        Ingresa al menos 2 caracteres para buscar.
                      </p>
                    ) : isLoadingRecords && consultationResults.length === 0 ? (
                      <p role="status" className="text-sm text-slate-600">Buscando personas…</p>
                    ) : consultationResults.length === 0 ? (
                      <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                        <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500">
                          <Users className="h-5 w-5" />
                        </span>
                        <p className="text-sm font-semibold text-slate-800">
                          Sin coincidencias
                        </p>
                        <p className="mt-1 max-w-xs text-xs text-slate-500 sm:text-sm">
                          Prueba con otro nombre, número de documento o prima.
                        </p>
                      </div>
                    ) : (
                      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                        <div className="space-y-2">
                          {visibleConsultationResults.map((person) => {
                            const selected = selectedConsultId === person.idNumber;
                            return (
                              <motion.button
                                key={`consult-person-${person.idNumber}`}
                                type="button"
                                onClick={() => handleSelectConsultPerson(person.idNumber)}
                                className={`w-full rounded-xl border px-3 py-3 text-left transition-all ${
                                  selected
                                    ? 'border-blue-300 bg-blue-50 shadow-[0_8px_18px_rgba(37,99,235,0.10)]'
                                    : 'border-slate-200 bg-white hover:border-blue-200 hover:bg-blue-50/50'
                                }`}
                                whileHover={{ y: -1 }}
                                whileTap={{ scale: 0.99 }}
                              >
                                <div className="flex min-w-0 items-start gap-3">
                                  <span
                                    className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border ${
                                      selected
                                        ? 'border-blue-200 bg-white text-blue-700'
                                        : 'border-slate-200 bg-slate-50 text-slate-500'
                                    }`}
                                  >
                                    <UserRound className="h-5 w-5" />
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold text-slate-900">
                                      {person.fullName}
                                    </p>
                                    <p className="mt-0.5 text-xs text-slate-600">
                                      CC {person.idNumber}
                                    </p>
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                      <span className="rounded-full border border-blue-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                                        {person.records.length} prima{person.records.length !== 1 ? 's' : ''}
                                      </span>
                                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                        Actualizado {formatDateTime(person.latestUpdate)}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </motion.button>
                            );
                          })}
                          {consultationResults.length > visibleConsultationResults.length && (
                            <div className="rounded-lg border border-blue-100 bg-blue-50/70 px-3 py-2 text-xs text-blue-700">
                              Mostrando 5 de {consultationResults.length} coincidencias. Escribe más datos para acotar la búsqueda.
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {selectedConsultPerson && (
                  <section className="prima-consult__matches">
                        <div className="mb-4 flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-start sm:justify-between">
                          <div className="flex min-w-0 items-start gap-3">
                            <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700">
                              <FileText className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                                Primas asignadas
                              </p>
                              <p className="text-sm text-slate-600">
                                Cada prima se muestra en la modalidad en que se guardó.
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex w-fit items-center rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                            {selectedConsultPerson.records.length} prima{selectedConsultPerson.records.length !== 1 ? 's' : ''}
                          </span>
                        </div>

                        {selectedConsultPerson.records.length > 1 && (
                          <div className="flex flex-wrap gap-3">
                            {fixedBonuses.length > 0 && (
                              <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                                <p className="text-xs font-semibold text-slate-500">Total de primas fijas</p>
                                <p className="mt-1 text-xl font-bold text-slate-900">
                                  {pesosCOP(fixedBonuses.reduce((sum, record) => sum + Number(record.amount), 0))}
                                </p>
                              </div>
                            )}
                            {percentageBonuses.length > 0 && (
                              <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                                <p className="text-xs font-semibold text-slate-500">Suma de porcentajes asignados</p>
                                <p className="mt-1 text-xl font-bold text-blue-700">
                                  {percentageBonuses.some(record => record.percentage == null) ? 'Revisar porcentaje' :
                                    formatPercentage(percentageBonuses.reduce((sum, record) => sum + Number(record.percentage), 0))}
                                </p>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="mt-4 min-h-0 flex-1 overflow-y-auto pr-1">
                          <div className="space-y-2">
                            {selectedConsultPerson.records.map((record, index) => {
                              const Icon = getCategoryIcon(record.category);
                              return (
                                <motion.div
                                  key={`consult-record-${record.id}`}
                                  className="rounded-xl border border-slate-200 bg-white px-3 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]"
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.16, delay: index * 0.025 }}
                                >
                                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                    <div className="flex min-w-0 items-start gap-3">
                                      <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                                        <Icon className="h-5 w-5" />
                                      </span>
                                      <div className="min-w-0">
                                        <p className="truncate text-sm font-semibold text-slate-900">
                                          {record.categoryLabel}
                                        </p>
                                        <p className="mt-0.5 text-xs text-slate-500">
                                          Prima {index + 1} en el orden configurado
                                        </p>
                                        <p className="mt-1 text-xs text-slate-500">
                                          Actualizado: {formatDateTime(record.updated_at)}
                                        </p>
                                      </div>
                                    </div>
                                    <ValorPrimaAsignada item={record} />
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        </div>
                  </section>
                )}
              </div>

              <div className="prima-dialog__footer">
                <button type="button" className="prima-action" onClick={closeConsultModal}>
                  <ArrowLeft size={16} /> Volver a primas
                </button>
                <p className="text-sm text-slate-600">Solo lectura</p>
              </div>
            </motion.div>
          )}

          {secondaryView === 'bulk' && (
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 18, scale: 0.98 }}
              transition={{ type: 'spring', damping: 24, stiffness: 260 }}
              className="prima-dialog prima-dialog--bulk"
              data-preview={validatedBulkRows.length > 0}
              role="dialog"
              aria-modal="true"
              aria-label="Carga masiva de primas"
            >
              <EncabezadoPrima
                icon={FileSpreadsheet}
                title="Carga masiva de primas"
                description={`Prima de destino · ${categoryMeta.label}`}
                closeLabel="Cerrar carga masiva"
                closeDisabled={isBulkUploading}
                onClose={closeBulk}
              />

              <div className="prima-dialog__body space-y-4" ref={bulkBodyRef}>
                <input
                  ref={bulkFileInputRef}
                  type="file"
                  aria-label="Archivo de primas"
                  disabled={isBulkUploading}
                  accept=".xlsx,.xls"
                  className="hidden"
                  onChange={handleBulkFileChange}
                />

                {isBulkReading && (
                  <p className="prima-file__name" role="status">
                    <Loader2 size={18} className="animate-spin" /> Leyendo {bulkFileName}…
                  </p>
                )}
                {bulkParseError && (
                  <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                    <div className="min-w-0 break-words">
                      {bulkFileName && !validatedBulkRows.length && <strong className="block">{bulkFileName}</strong>}
                      {bulkParseError}
                    </div>
                  </div>
                )}

                <div className="prima-file__row">
                  {validatedBulkRows.length > 0 ? (
                    <div className="prima-file__name">
                      <FileSpreadsheet size={20} />
                      <strong>{bulkFileName}</strong>
                    </div>
                  ) : (
                    <h3>Prepara tu archivo de Excel</h3>
                  )}
                  <div className="prima-file__controls" hidden={sending}>
                    <button
                      type="button"
                      onClick={handleDownloadBulkTemplate}
                      disabled={isBulkTemplateLoading || isBulkUploading}
                      className="prima-action"
                    >
                      {isBulkTemplateLoading ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                      {isBulkTemplateLoading ? 'Preparando…' : 'Descargar plantilla'}
                    </button>
                    {validatedBulkRows.length > 0 && (
                      <button type="button" onClick={handlePickBulkFile} disabled={isBulkUploading} className="prima-action">
                        <Upload size={16} /> Cambiar archivo
                      </button>
                    )}
                  </div>
                </div>

                {validatedBulkRows.length === 0 && (
                  <div className="prima-file__guide">
                    <p>Usa una fila por persona. Escribe el nombre completo y el documento sin separadores.
                      Completa <strong>solo una</strong> de estas dos columnas por fila.</p>
                    <div className="prima-file__examples">
                      <div>
                        <strong>Porcentaje de la prima</strong>
                        <code>{columnasPrima.porcentaje}</code>
                        <p>Escribe <b>50</b> para asignar el 50 %.</p>
                      </div>
                      <div>
                        <strong>Valor fijo de la prima en pesos</strong>
                        <code>{columnasPrima.pesos}</code>
                        <p>Escribe <b>200000</b> para asignar $200.000.</p>
                      </div>
                    </div>
                    <p>Usa valores sin fórmulas. También puedes usar las plantillas anteriores.</p>
                    <p className="prima-file__hint">
                      Excel (.xlsx o .xls) · Máximo <strong>{MAX_PESO_PRIMAS_MB} MB</strong> y 1000 personas por archivo
                    </p>
                  </div>
                )}

                {validatedBulkRows.length > 0 && (
                  <section
                    className="prima-dialog__panel space-y-4"
                    ref={bulkDetailRef}
                    tabIndex={-1}
                    aria-labelledby="prima-report-title"
                  >
                    {sending ? (
                      <div className="prima-report__progress" role="status">
                        <h4 id="prima-report-title">Procesando las filas válidas</h4>
                        <progress aria-label="Filas procesadas" value={processed} max={validBulkRows.length} />
                        <p>{processed} de {validBulkRows.length} procesadas. Mantén abierta esta ventana hasta ver el resultado.</p>
                      </div>
                    ) : (
                      <PrimaTecnicaReporte
                        key={bulkResult ? 'result' : 'preview'}
                        rows={bulkDetail}
                        finished={!!bulkResult}
                      />
                    )}
                  </section>
                )}
              </div>

              <div className="prima-dialog__footer">
                <button type="button" className="prima-action" onClick={closeBulk} disabled={isBulkUploading}>
                  <ArrowLeft size={16} /> Volver a primas
                </button>
                {validatedBulkRows.length === 0 ? (
                  <button
                    key="select"
                    type="button"
                    autoFocus
                    className="prima-action prima-action--primary"
                    onClick={handlePickBulkFile}
                    disabled={isBulkUploading}
                  >
                    <Upload size={17} /> Seleccionar archivo
                  </button>
                ) : (
                  <button
                    key="send"
                    type="button"
                    className="prima-action prima-action--primary"
                    onClick={handleProcessBulkUpload}
                    disabled={disableUpload}
                    aria-live="polite"
                  >
                    {bulkResult ? (bulkDetail.some(row => row.revisar) ? <AlertCircle size={17} /> : <CheckCircle2 size={17} />)
                      : isBulkUploading ? <Loader2 size={17} className="animate-spin" /> : <Upload size={17} />}
                    {bulkResult ? 'Envío finalizado'
                      : isBulkUploading ? 'Procesando…'
                      : !validBulkRows.length ? 'Sin filas válidas'
                      : `Cargar ${validBulkRows.length} ${validBulkRows.length === 1 ? 'registro' : 'registros'}`}
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
