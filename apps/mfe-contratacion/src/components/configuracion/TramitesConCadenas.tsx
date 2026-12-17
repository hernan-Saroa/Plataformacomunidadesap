import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Lock, Pencil } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { ConfiguracionDeTramites, EscalonDePlantilla } from '../../types';
import { campo } from '../shared/PiezasPanel';

type Tramite = ConfiguracionDeTramites['tramites'][number];

/** Cómo se llama el documento que elabora cada trámite. */
const DOCUMENTO: Record<string, { cual: string; elaborar: string }> = {
  MOD: { cual: 'la minuta', elaborar: 'Elaborar la minuta' },
  LIQ: { cual: 'el acta de liquidación', elaborar: 'Ajustar el acta de liquidación' },
  CIE: { cual: 'el cierre', elaborar: 'Revisar y cerrar en SECOP II' },
};

/**
 * Configuración › Trámites (157): el recorrido de las modificaciones, la
 * liquidación y el cierre, paso a paso.
 *
 * Los pasos grises son el trámite legal y no cambian. Los azules se
 * configuran: con qué cadena se hace la revisión y el visto bueno —sus
 * escalones se ven aquí y se editan en Cadenas de aprobación— y qué puesto
 * elabora. Así se entiende qué hace cada trámite sin saltar entre pestañas.
 */
export function TramitesConCadenas({ onEditarCadenas }: { onEditarCadenas?: () => void }) {
  const [config, setConfig] = useState<ConfiguracionDeTramites | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    contratacionService
      .configuracionTramites()
      .then(setConfig)
      .catch((e: any) => setError(e.message));
  }, []);

  if (error) return <p className="text-xs text-red-600 m-0">{error}</p>;
  if (!config) return <p className="text-xs text-slate-400 m-0">Cargando los trámites…</p>;

  return (
    <div className="space-y-4">
      <div className="text-xs text-slate-600 leading-relaxed space-y-1">
        <p className="m-0">
          Así se tramita cada uno. Los pasos <span className="font-bold text-slate-500">grises</span> son fijos. Los
          pasos <span className="font-bold text-[#003DA5]">azules</span> se configuran aquí: qué cadena hace la revisión
          y el visto bueno, y qué puesto elabora el documento.
        </p>
        <p className="m-0 text-slate-500">
          Una cadena es una lista de escalones: cada uno dice quién decide y qué puede hacer. Los escalones se cambian en{' '}
          {onEditarCadenas ? (
            <button type="button" onClick={onEditarCadenas} className="font-bold text-[#003DA5] hover:underline">
              Cadenas de aprobación
            </button>
          ) : (
            'Cadenas de aprobación'
          )}
          . Los puestos (Abogado estructurador, Abogado revisor…) son sillas: quién se sienta en cada una se escoge al
          asignar cada trámite.
        </p>
      </div>
      {config.tramites.map((t) => (
        <Recorrido key={t.tramite} tramite={t} config={config} onGuardado={setConfig} onEditarCadenas={onEditarCadenas} />
      ))}
    </div>
  );
}

function Recorrido({
  tramite,
  config,
  onGuardado,
  onEditarCadenas,
}: {
  tramite: Tramite;
  config: ConfiguracionDeTramites;
  onGuardado: (c: ConfiguracionDeTramites) => void;
  onEditarCadenas?: () => void;
}) {
  const [revision, setRevision] = useState(tramite.cadenaRevision?.id ?? '');
  const [vistoBueno, setVistoBueno] = useState(tramite.cadenaVistoBueno?.id ?? '');
  const [elabora, setElabora] = useState(tramite.puestoElabora?.id ?? '');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    setRevision(tramite.cadenaRevision?.id ?? '');
    setVistoBueno(tramite.cadenaVistoBueno?.id ?? '');
    setElabora(tramite.puestoElabora?.id ?? '');
  }, [tramite]);

  const cambio =
    revision !== (tramite.cadenaRevision?.id ?? '') ||
    vistoBueno !== (tramite.cadenaVistoBueno?.id ?? '') ||
    elabora !== (tramite.puestoElabora?.id ?? '');

  const plantilla = (id: string) => config.plantillas.find((p) => p.id === id);
  const nombreElabora = config.puestos.find((p) => p.id === elabora)?.nombre ?? 'el puesto que elabora';
  const doc = DOCUMENTO[tramite.tramite];

  // Las sillas que se llenan al asignar: el que elabora y las que nombran las cadenas elegidas.
  const sillas = [
    ...(elabora ? [nombreElabora] : []),
    ...[revision, vistoBueno]
      .flatMap((id) => plantilla(id)?.escalones ?? [])
      .flatMap((e) => e.puestos ?? []),
  ].filter((x, i, todos) => todos.indexOf(x) === i);

  const guardar = async () => {
    setGuardando(true);
    try {
      onGuardado(
        await contratacionService.guardarConfiguracionTramite(tramite.tramite, {
          cadenaRevisionId: revision || null,
          cadenaVistoBuenoId: vistoBueno || null,
          puestoElaboraId: elabora,
        }),
      );
      toast.success(`Se guardó ${tramite.nombre}; lo que ya está en revisión sigue con la cadena con que empezó`);
    } catch (e: any) {
      toast.error(e.message ?? 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const fase = (id: string, titulo: string, valor: string, cambiar: (v: string) => void, alQueEnvio: string) => {
    const p = plantilla(valor);
    const problemas = p?.problemasPorTramite[tramite.tramite] ?? [];
    return (
      <Paso configurable titulo={titulo}>
        <div className="flex items-end gap-2 flex-wrap">
          <div className="min-w-[16rem] flex-1">
            <label htmlFor={id} className="block text-[11px] font-bold text-gray-600 mb-1">
              Cadena que se usa
            </label>
            <select id={id} className={campo} value={valor} onChange={(e) => cambiar(e.target.value)}>
              <option value="">Ninguna: este paso se salta</option>
              {config.plantillas.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.nombre}
                  {pl.problemasPorTramite[tramite.tramite]?.length ? ' (no sirve aquí)' : ''}
                </option>
              ))}
            </select>
          </div>
          {p && onEditarCadenas && (
            <button
              type="button"
              onClick={onEditarCadenas}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#003DA5] hover:underline pb-2"
            >
              <Pencil className="w-3 h-3" /> Cambiar sus escalones
            </button>
          )}
        </div>
        {p ? (
          <ol className="m-0 mt-2 pl-0 list-none space-y-1.5">
            {p.escalones.map((e, i) => (
              <Escalon key={i} orden={i + 1} escalon={e} escalones={p.escalones} alQueEnvio={alQueEnvio} />
            ))}
          </ol>
        ) : (
          <p className="m-0 mt-1 text-[11px] text-slate-500">Sin cadena, el trámite pasa directo al paso siguiente.</p>
        )}
        {problemas.length > 0 && (
          <ul className="m-0 mt-1.5 pl-4 text-[11px] text-red-700">
            {problemas.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        )}
      </Paso>
    );
  };

  const selectorElabora = (
    <div className="max-w-sm">
      <label htmlFor={`elabora-${tramite.tramite}`} className="block text-[11px] font-bold text-gray-600 mb-1">
        Puesto que lo hace
      </label>
      <select id={`elabora-${tramite.tramite}`} className={campo} value={elabora} onChange={(e) => setElabora(e.target.value)}>
        <option value="">Elige el puesto…</option>
        {config.puestos.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </select>
    </div>
  );

  const pasos: React.ReactNode[] =
    tramite.tramite === 'CIE'
      ? [
          <Paso key="radica" titulo="El área técnica radica el memorando de solicitud" />,
          <Paso key="asigna" titulo="El asignador líder asigna (o devuelve al área)">
            <Sillas sillas={sillas} />
          </Paso>,
          <Paso key="elabora" configurable titulo="Revisa la solicitud, cierra en SECOP II y carga la evidencia (o devuelve al área)">
            {selectorElabora}
          </Paso>,
        ]
      : [
          <Paso key="radica" titulo="El área técnica radica con los documentos" />,
          <Paso key="asigna" titulo="Quien asigna escoge a las personas de cada puesto">
            <Sillas sillas={sillas} />
          </Paso>,
          fase(`rev-${tramite.tramite}`, 'Revisión', revision, setRevision, 'al área, que corrige y vuelve a radicar'),
          <Paso key="elabora" configurable titulo={doc.elaborar}>
            {selectorElabora}
          </Paso>,
          fase(`vb-${tramite.tramite}`, 'Visto bueno', vistoBueno, setVistoBueno, `a ${nombreElabora}, que ajusta ${doc.cual}`),
          <Paso key="firma" titulo={`El área firma y sube ${doc.cual} firmada`} />,
          <Paso key="secop" titulo={`${nombreElabora} carga la publicación en SECOP II y se le avisa al supervisor`} />,
        ];

  return (
    <section className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-2.5">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="text-[13.5px] font-extrabold text-slate-800 m-0">{tramite.nombre}</h3>
        {!tramite.confirmado && <span className="text-[10px] font-bold text-amber-700">propuesta sin confirmar</span>}
        {tramite.updatedBy && tramite.confirmado && <span className="text-[10.5px] text-slate-400">guardado por {tramite.updatedBy}</span>}
      </div>

      {tramite.problemas.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-2 space-y-1">
          {tramite.problemas.map((p) => (
            <p key={p} className="m-0 flex items-start gap-2 text-[11.5px] text-amber-800">
              <AlertTriangle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" aria-hidden />
              {p}
            </p>
          ))}
        </div>
      )}

      <ol className="m-0 pl-0 list-none space-y-2">
        {pasos.map((paso, i) => (
          <li key={i} className="flex gap-2.5">
            <span className="mt-0.5 flex-shrink-0 w-5 h-5 rounded-full bg-slate-100 text-slate-600 text-[10.5px] font-bold flex items-center justify-center">
              {i + 1}
            </span>
            <div className="flex-1 min-w-0">{paso}</div>
          </li>
        ))}
      </ol>

      {(cambio || !tramite.confirmado) && (
        <button
          type="button"
          disabled={guardando || !elabora}
          onClick={guardar}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[11.5px] font-extrabold rounded-md text-white bg-[#003DA5] hover:bg-[#002e7d] disabled:opacity-50"
        >
          <Check className="w-3.5 h-3.5" /> {tramite.confirmado ? 'Guardar' : 'Confirmar'}
        </button>
      )}
    </section>
  );
}

/** Un paso del recorrido: gris si es fijo, azul si se configura. */
function Paso({ titulo, configurable, children }: { titulo: string; configurable?: boolean; children?: React.ReactNode }) {
  return (
    <div
      className={`rounded-md px-2.5 py-2 ${configurable ? 'border border-[#003DA5]/30 bg-blue-50/40' : 'border border-slate-100 bg-slate-50'}`}
    >
      <p className={`m-0 flex items-center gap-1.5 text-[12px] font-bold ${configurable ? 'text-[#003DA5]' : 'text-slate-600'}`}>
        {!configurable && <Lock className="w-3 h-3 text-slate-400" aria-label="Paso fijo" />}
        {titulo}
      </p>
      {children && <div className="mt-1.5">{children}</div>}
    </div>
  );
}

const Sillas = ({ sillas }: { sillas: string[] }) => (
  <p className="m-0 text-[11px] text-slate-500">
    {sillas.length ? `Se escogen: ${sillas.join(', ')}.` : 'Elige abajo las cadenas y el puesto que elabora.'}
  </p>
);

const NOMBRE_ACCION: Record<string, string> = { APROBAR: 'aprobar', DEVOLVER: 'devolver', NEGAR: 'negar' };

/** Un escalón de la cadena, en una frase: quién decide y qué puede hacer. */
function Escalon({
  orden,
  escalon,
  escalones,
  alQueEnvio,
}: {
  orden: number;
  escalon: EscalonDePlantilla;
  escalones: EscalonDePlantilla[];
  alQueEnvio: string;
}) {
  const destinos = [
    ...(escalon.devuelveAlQueEnvio ? [alQueEnvio] : []),
    ...escalon.devuelveAEscalones.map((n) => `al escalón ${n} (${escalones[n - 1]?.nombre ?? '?'})`),
  ];
  return (
    <li className="rounded border border-gray-200 bg-white px-2.5 py-1.5">
      <p className="m-0 text-[11.5px] text-slate-800">
        <strong>
          {orden}. {escalon.nombre}
        </strong>{' '}
        <span className="text-slate-500">
          — lo decide {escalon.quien.join(' o ') || 'nadie (revísalo)'}
          {escalon.todos ? ' (todos deben aprobar)' : ''}
        </span>
      </p>
      <p className="m-0 text-[11px] text-slate-600">
        Puede {escalon.acciones.map((a) => NOMBRE_ACCION[a]).join(', ')}
        {destinos.length ? `; devuelve ${destinos.join(' o ')}` : ''}
        {escalon.corrige ? '; puede corregir los documentos sin devolver' : ''}.
      </p>
    </li>
  );
}
