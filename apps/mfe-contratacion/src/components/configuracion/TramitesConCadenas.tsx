import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { toast } from 'sonner';

import { contratacionService } from '../../services/contratacionService';
import { ConfiguracionDeTramites } from '../../types';
import { campo } from '../shared/PiezasPanel';

type Tramite = ConfiguracionDeTramites['tramites'][number];

const QUE_ELABORA: Record<string, string> = {
  MOD: 'Elabora la minuta y la carga en SECOP',
  LIQ: 'Ajusta el acta y la carga en SECOP',
  CIE: 'Revisa el cierre y lo cierra en SECOP',
};

/**
 * Configuración › Trámites (157): con qué cadena se revisan y reciben el
 * visto bueno las modificaciones y la liquidación, y qué puesto elabora.
 *
 * Las cadenas son las de la pestaña Cadenas de aprobación: quién decide cada
 * escalón, si corrige mientras revisa y a quién devuelve se cambia allá. Aquí
 * solo se elige cuál usa cada trámite. Así, si el área cambia el flujo, se
 * configura sin tocar el código.
 */
export function TramitesConCadenas() {
  const [config, setConfig] = useState<ConfiguracionDeTramites | null>(null);
  const [error, setError] = useState<string | null>(null);

  const leer = () =>
    contratacionService
      .configuracionTramites()
      .then((c) => {
        setConfig(c);
        setError(null);
      })
      .catch((e: any) => setError(e.message));

  useEffect(() => {
    leer();
  }, []);

  if (error) return <p className="text-xs text-red-600 m-0">{error}</p>;
  if (!config) return <p className="text-xs text-slate-400 m-0">Cargando los trámites…</p>;

  return (
    <div className="space-y-4">
      <div className="text-xs text-slate-600 leading-relaxed space-y-1">
        <p className="m-0">
          Las modificaciones y la liquidación pasan por una <strong>revisión</strong> y un <strong>visto bueno</strong>.
          Cada uno es una cadena de la pestaña <em>Cadenas de aprobación</em>: allí se dice quién decide cada escalón,
          si corrige documentos mientras revisa y a quién devuelve. Aquí eliges cuál usa cada trámite.
        </p>
        <p className="m-0 text-slate-500">
          Los puestos que nombren las cadenas (abogado, revisor, líder…) los ocupa quien asigna el trámite. Para que un
          puesto se pueda usar aquí, márcalo «en los trámites» en Flujo › Puestos. Sin cadena, esa fase no se hace.
        </p>
      </div>
      {config.tramites.map((t) => (
        <FichaTramite key={t.tramite} tramite={t} config={config} onGuardado={setConfig} />
      ))}
    </div>
  );
}

function FichaTramite({
  tramite,
  config,
  onGuardado,
}: {
  tramite: Tramite;
  config: ConfiguracionDeTramites;
  onGuardado: (c: ConfiguracionDeTramites) => void;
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

  const problemasDe = (id: string) => config.plantillas.find((p) => p.id === id)?.problemasPorTramite[tramite.tramite] ?? [];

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

  const selectorCadena = (id: string, etiqueta: string, valor: string, cambiar: (v: string) => void) => (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-gray-600 mb-1.5">
        {etiqueta}
      </label>
      <select id={id} className={campo} value={valor} onChange={(e) => cambiar(e.target.value)}>
        <option value="">Sin {etiqueta.toLowerCase()}: la fase se salta</option>
        {config.plantillas.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
            {p.problemasPorTramite[tramite.tramite]?.length ? ' (no sirve aquí)' : ''}
          </option>
        ))}
      </select>
      {valor && problemasDe(valor).length > 0 && (
        <ul className="m-0 mt-1 pl-4 text-[11px] text-red-700">
          {problemasDe(valor).map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <section className="rounded-lg border border-gray-200 bg-white px-3.5 py-3 space-y-2.5">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="text-[13px] font-extrabold text-slate-800 m-0">{tramite.nombre}</h3>
        {!tramite.confirmado && <span className="text-[10px] font-bold text-amber-700">propuesta sin confirmar</span>}
        {tramite.updatedBy && tramite.confirmado && (
          <span className="text-[10.5px] text-slate-400">guardado por {tramite.updatedBy}</span>
        )}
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

      <div className={`grid grid-cols-1 gap-2.5 ${tramite.conCadenas ? 'sm:grid-cols-3' : 'sm:grid-cols-1 max-w-sm'}`}>
        {tramite.conCadenas && selectorCadena(`rev-${tramite.tramite}`, 'Revisión', revision, setRevision)}
        {tramite.conCadenas && selectorCadena(`vb-${tramite.tramite}`, 'Visto bueno', vistoBueno, setVistoBueno)}
        <div>
          <label htmlFor={`elabora-${tramite.tramite}`} className="block text-xs font-bold text-gray-600 mb-1.5">
            {QUE_ELABORA[tramite.tramite]} <span className="text-red-600">*</span>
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
      </div>

      {tramite.puestosQuePide.length > 0 && (
        <p className="m-0 text-[11px] text-slate-500">
          Al asignar se piden: {tramite.puestosQuePide.map((p) => p.nombre).join(', ')}.
        </p>
      )}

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
