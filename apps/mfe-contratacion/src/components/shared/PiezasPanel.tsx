import React from 'react';
import { AlertTriangle, Check, FileText, Lock, Paperclip } from 'lucide-react';

import { useSoloLectura, useSoloVer } from './SoloLectura';
import { useLugarDeDecision } from './LugarDeDecision';
import { ConFaltantes } from './InfoAyuda';

/**
 * El bloqueo que le aplica a una pieza que escribe.
 *
 * La revisión pinta el panel en solo lectura, pero sus botones de decidir
 * —marcados con `decision`— tienen que funcionar ahí, que es el único sitio
 * donde se decide. Todo lo demás sigue apagado: quien revisa no carga pólizas
 * ni radica cuentas.
 */
function useBloqueo(decision?: boolean): string | null {
  const soloLectura = useSoloLectura();
  const { enLaRevision } = useLugarDeDecision();
  return decision && enLaRevision ? null : soloLectura;
}

/**
 * Si la pieza que escribe no se muestra: quien mira solo puede ver la actividad.
 *
 * Mismo criterio que `useBloqueo` con las decisiones: en la revisión, la de
 * decidir sí se pinta, porque ahí la decide quien tiene `aprobar` o `decidir`.
 */
export function useOcultaPorPermiso(decision?: boolean): boolean {
  const soloVer = useSoloVer();
  const { enLaRevision } = useLugarDeDecision();
  return soloVer && !(decision && enLaRevision);
}

/**
 * Piezas comunes de los paneles de actividad.
 *
 * Cada actividad del riel abre su propio panel —el CDP en la etapa 4, la
 * publicación del pliego en la 5— y todas necesitan las mismas cinco cosas:
 * decir qué se hace, avisar del resultado, explicar qué falta y quién puede
 * hacerlo. Estaban duplicadas al final de cada panel; aquí se escriben una vez.
 *
 * Salieron tal cual de PanelCdp, sin tocar una clase: extraerlas no debe
 * cambiar cómo se ve la etapa 4.
 */

export const Marco = ({ children }: { children: React.ReactNode }) => (
  <div className="p-4 space-y-3">{children}</div>
);

export const Titulo = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[12.5px] font-bold text-slate-800 m-0">{children}</p>
);

/**
 * El encabezado de la actividad: su numeral y su nombre.
 *
 * Lo pinta el contenedor y no cada panel porque `DetalleProceso` ya tiene la
 * actividad seleccionada con los dos datos, y los paneles no: por eso hasta
 * ahora una actividad bloqueada abría diciendo solo «Pendiente del paso 4.2»,
 * sin decir de cuál actividad hablaba, y quien venía del riel perdía la
 * referencia de dónde estaba.
 *
 * Al estar aquí vale para las sesenta y tres, incluidas las que aún no tienen
 * panel construido.
 *
 * El nombre que se pinta es el de la matriz, el mismo que se acaba de pulsar en
 * el riel: si el encabezado dijera otra cosa, el gestor dudaría de haber
 * abierto lo que quería. Lo que cada panel añade debajo es el verbo de lo que
 * toca hacer ahora —«Radicar la solicitud», «Expedir el CDP»—, que es
 * información distinta y por eso no sobra: dice en qué punto de la actividad
 * está, no cuál es.
 */
export const EncabezadoActividad = ({
  numeral,
  nombre,
}: {
  numeral: string;
  nombre: string;
}) => (
  <div className="px-4 pt-4 pb-3 border-b border-gray-100">
    <p className="text-[11px] font-bold text-slate-400 m-0 tracking-wide">
      ACTIVIDAD {numeral}
    </p>
    <p className="text-[13px] font-bold text-slate-800 m-0 mt-0.5 leading-snug">{nombre}</p>
  </div>
);

/**
 * El paso concreto que toca dentro de la actividad, bajo el encabezado.
 *
 * Es lo que antes pintaba cada panel con `Titulo` en su primera línea. Se
 * distingue del encabezado en tamaño y peso para que se lean como lo que son:
 * dónde estoy, y qué hago aquí ahora.
 */
export const PasoActual = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[12.5px] font-bold text-slate-700 m-0">{children}</p>
);

export const Ayuda = ({ children }: { children: React.ReactNode }) => (
  <p className="text-[11.5px] text-slate-600 m-0 leading-relaxed">{children}</p>
);

/** Qué falta antes de poder trabajar esta actividad, y en cuál se hace. */
export const Pendiente = ({ falta, texto }: { falta: string; texto: string }) => (
  <div className="rounded-lg border border-gray-200 bg-slate-50 px-3.5 py-3">
    <p className="text-[12.5px] font-bold text-slate-700 m-0">Pendiente del paso {falta}</p>
    <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">{texto}</p>
  </div>
);

export const Siguiente = ({ texto }: { texto: string }) => (
  <p className="text-[11px] text-slate-500 m-0 leading-relaxed">{texto}</p>
);

/** El rol no alcanza: se dice quién puede, en vez de dejar un botón que da 403. */
export const SinPermiso = ({ quien }: { quien: string }) => (
  <div className="rounded-lg border border-gray-200 bg-slate-50 px-3.5 py-3 flex items-start gap-2.5">
    <Lock className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
    <div>
      <p className="text-[12.5px] font-bold text-slate-700 m-0">Este paso lo realiza {quien}</p>
      <p className="text-[11.5px] text-slate-600 m-0 mt-0.5 leading-relaxed">
        Puedes consultarlo, pero no ejecutarlo con tu rol.
      </p>
    </div>
  </div>
);

const TONOS = {
  ok: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  aviso: 'border-amber-200 bg-amber-50 text-amber-900',
  error: 'border-red-200 bg-red-50 text-red-900',
} as const;

export const Aviso = ({
  tono,
  titulo,
  children,
}: {
  tono: keyof typeof TONOS;
  titulo: string;
  children: React.ReactNode;
}) => (
  <div className={`rounded-lg border px-3.5 py-3 flex items-start gap-2.5 ${TONOS[tono]}`}>
    {tono === 'ok' ? (
      <Check className="w-4 h-4 mt-0.5 flex-shrink-0" strokeWidth={3} />
    ) : (
      <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
    )}
    <div className="min-w-0">
      <p className="text-[12.5px] font-bold m-0">{titulo}</p>
      <p className="text-[11.5px] m-0 mt-0.5 leading-relaxed">{children}</p>
    </div>
  </div>
);

/**
 * El botón con el que cada panel avanza su actividad.
 *
 * Se apaga solo cuando la secuencia todavía no llegó a la actividad abierta
 * (EFDS-1183). Es el punto donde el bloqueo se aplica de verdad: el riel deja
 * entrar a cualquier actividad para poder leerla, y lo que no puede pasar es
 * que se escriba en ella antes de tiempo. Al vivir en la pieza compartida vale
 * para los treinta y ocho paneles sin tocar ninguno.
 */
export const Boton = ({
  children,
  icono,
  decision,
  falta,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icono: React.ReactNode;
  decision?: boolean;
  /** Lo que falta para habilitarlo: con el botón apagado sale el icono de información que lo dice. */
  falta?: string[];
}) => {
  const soloLectura = useBloqueo(decision);
  // Sin permiso de editar no se ofrece: un botón apagado invita a pedir que lo enciendan.
  if (useOcultaPorPermiso(decision)) return null;

  return (
    <ConFaltantes falta={props.disabled && !soloLectura ? falta : null}>
      <button
        type="button"
        {...props}
        disabled={props.disabled || !!soloLectura}
        title={soloLectura ?? props.title}
        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px] font-extrabold rounded-md text-white bg-[#003DA5] hover:bg-[#002e7d] shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
      >
        {icono}
        {children}
      </button>
    </ConFaltantes>
  );
};

/**
 * Botón secundario: acciones que corrigen, agregan o devuelven, no las que avanzan.
 *
 * Neutro y no ámbar: el ámbar es el color de las advertencias del módulo, y
 * «Agregar otro CDP» o «Corregir» no advierten de nada. Con `peligro` —quitar,
 * retirar— va en rojo, para que lo que borra no se confunda con lo que edita.
 */
export const BotonSecundario = ({
  children,
  icono,
  decision,
  falta,
  peligro,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icono: React.ReactNode;
  decision?: boolean;
  /** Lo que falta para habilitarlo: con el botón apagado sale el icono de información que lo dice. */
  falta?: string[];
  peligro?: boolean;
}) => {
  const soloLectura = useBloqueo(decision);
  // Sin permiso de editar no se ofrece: un botón apagado invita a pedir que lo enciendan.
  if (useOcultaPorPermiso(decision)) return null;

  return (
    <ConFaltantes falta={props.disabled && !soloLectura ? falta : null}>
      <button
        type="button"
        {...props}
        disabled={props.disabled || !!soloLectura}
        title={soloLectura ?? props.title}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold rounded-md border bg-white disabled:opacity-50 disabled:cursor-not-allowed transition-all ${
          peligro
            ? 'border-red-200 text-red-600 hover:bg-red-50'
            : 'border-slate-300 text-slate-700 hover:bg-slate-50'
        }`}
      >
        {icono}
        {children}
      </button>
    </ConFaltantes>
  );
};

export const campo =
  'w-full px-2.5 py-1.5 text-[12.5px] rounded-md border border-gray-300 bg-white focus:outline-none focus:border-[#003DA5] focus:ring-2 focus:ring-[#003DA5]/20';

/** Lo que el backend acepta como documento (ver `MIME_DOCUMENTOS`). */
export const ARCHIVOS_ACEPTADOS = '.pdf,.doc,.docx,.xls,.xlsx';

/** El tope que aplica multer en el servidor. */
/** El mismo de `MAX_BYTES_ADJUNTO` en el servidor (EFDS-1155). */
const MAX_BYTES = 50 * 1024 * 1024;

const pesoLegible = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/**
 * Adjunto de una actividad, con su nombre cuando ya está elegido.
 *
 * El input nativo se oculta detrás de un botón del sistema: el del navegador
 * dice «Ningún archivo seleccionado» en el idioma del sistema operativo y con
 * un estilo que no es el de la aplicación.
 *
 * El tamaño y la extensión se comprueban aquí y no solo en el servidor: subir
 * 30 MB para que los rechacen al final gasta la espera del usuario, y el
 * mensaje de multer no dice cuál era el tope.
 */
export const SelectorArchivo = ({
  etiqueta,
  archivo,
  onElegir,
  ayuda,
  obligatorio = true,
  id,
  decision,
}: {
  etiqueta: string;
  archivo: File | null;
  onElegir: (archivo: File | null) => void;
  /** Adjunto de una decisión (el otrosí al aprobar): se elige en la revisión. */
  decision?: boolean;
  ayuda?: string;
  obligatorio?: boolean;
  id?: string;
}) => {
  const input = React.useRef<HTMLInputElement>(null);
  const [error, setError] = React.useState<string | null>(null);
  const soloLectura = useBloqueo(decision);
  const oculto = useOcultaPorPermiso(decision);

  const elegir = (elegido: File | null) => {
    if (!elegido) return;

    const extension = elegido.name.slice(elegido.name.lastIndexOf('.')).toLowerCase();
    if (!ARCHIVOS_ACEPTADOS.split(',').includes(extension)) {
      setError('Solo se admiten documentos en PDF, Word o Excel.');
      return;
    }
    if (elegido.size > MAX_BYTES) {
      setError(`El archivo pesa ${pesoLegible(elegido.size)} y el máximo son 50 MB.`);
      return;
    }

    setError(null);
    onElegir(elegido);
  };

  // Sin permiso de editar, cargar un archivo no es una opción.
  if (oculto) return null;

  return (
    <div
      className={`rounded-lg border px-3.5 py-3 space-y-2 ${
        archivo ? 'border-emerald-200 bg-emerald-50' : 'border-gray-200 bg-white'
      }`}
    >
      <p
        className={`text-xs font-bold m-0 flex items-start gap-1.5 ${
          archivo ? 'text-emerald-900' : 'text-slate-700'
        }`}
      >
        <FileText className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
        {etiqueta} {obligatorio ? <span className="text-red-600">*</span> : null}
      </p>

      <p
        className={`text-[11.5px] m-0 leading-relaxed break-words ${
          archivo ? 'text-emerald-900' : 'text-slate-600'
        }`}
      >
        {archivo
          ? `${archivo.name} · ${pesoLegible(archivo.size)}`
          : (ayuda ?? 'Sin archivo seleccionado.')}
      </p>

      {error ? (
        <p role="alert" className="text-[11.5px] text-red-700 m-0 leading-relaxed">
          {error}
        </p>
      ) : null}

      <input
        ref={input}
        id={id}
        type="file"
        className="hidden"
        accept={ARCHIVOS_ACEPTADOS}
        onChange={(e) => {
          const elegido = e.target.files?.[0] ?? null;
          // Se limpia para que elegir el mismo archivo dos veces vuelva a
          // disparar el cambio; sin esto, corregir tras un error no reacciona.
          e.target.value = '';
          elegir(elegido);
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        {/* Mientras la secuencia no llegue a esta actividad no se elige nada:
            el archivo se sube al registrar, así que dejar escoger aquí sería
            recoger un documento que el botón de abajo no va a poder enviar. */}
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={!!soloLectura}
          title={soloLectura ?? undefined}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-bold rounded-md border border-gray-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          <Paperclip className="w-3.5 h-3.5" />
          {archivo ? 'Cambiar archivo' : 'Elegir archivo'}
        </button>
        {archivo ? (
          <button
            type="button"
            onClick={() => {
              setError(null);
              onElegir(null);
            }}
            disabled={!!soloLectura}
            className="text-[11.5px] font-bold text-slate-500 hover:underline disabled:opacity-50 disabled:no-underline disabled:cursor-not-allowed"
          >
            Quitar
          </button>
        ) : null}
        <span className="text-[11px] text-slate-500">PDF, Word o Excel · máx. 50 MB</span>
      </div>
    </div>
  );
};

/**
 * Esqueleto de carga: dice la forma de lo que viene, no solo que se espera.
 *
 * `filas` aproxima cuántos renglones tendrá el contenido real, para que la
 * página no salte cuando llegue.
 */
export const Cargando = ({ filas = 3 }: { filas?: number }) => (
  <div className="p-4 space-y-2.5" role="status" aria-label="Cargando">
    <div className="esqueleto h-4 w-2/5" />
    {Array.from({ length: filas }, (_, i) => (
      <div key={i} className="esqueleto h-9" style={{ width: `${94 - i * 7}%` }} />
    ))}
  </div>
);
