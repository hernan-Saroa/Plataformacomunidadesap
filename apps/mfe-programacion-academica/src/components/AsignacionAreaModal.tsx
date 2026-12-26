import { useEffect, useState } from 'react';
import { asignarFranjas, asignarMultiple, getCandidatosArea, type CandidatoArea, type CandidatosArea } from '../services/api/asignacionAreaApi';
import type { GrupoArbol } from '../services/api/vistaApi';
import { avisoEnTramite } from './consumoPorPeriodo';
import { ModalConfirmacion } from './ModalConfirmacion';

const horas = (h: number | null | undefined) => (h == null ? 'No disponibles' : `${h} h`);
/** Ficha del candidato (EFDS-1372). El RUND no registra si es pensionado: se dice, no se infiere. */
function fichaDe(c: CandidatoArea): [string, string][] {
  const comprometidas = c.horasComprometidas;
  return [
    ['Categoría', c.escalafon || 'Sin información'],
    ['Dedicación', c.dedicacion || 'Sin información'],
    ['Pensionado', 'Sin información'],
    ['Horas máximas', c.tope ? `${c.tope} h` : 'Sin información'],
    ['Horas asignadas (sin este grupo)', horas(c.horasProgramadas)],
    ...(comprometidas ? [['Investigación y extensión', horas(Math.round((comprometidas.investigacion + comprometidas.extension) * 10) / 10)] as [string, string]] : []),
    ...(c.horasDisponibles !== undefined ? [['Horas disponibles', c.horasDisponibles === null ? 'Sin información' : `${c.horasDisponibles} h`] as [string, string]] : []),
    ['Horas de este grupo', horas(c.horasImpacto)],
  ];
}

export function AsignacionAreaModal({ grupo, asignatura, cerrar, retornarFoco }: { grupo: GrupoArbol; asignatura: string; cerrar: () => void; retornarFoco: HTMLElement | null }) {
  const [franjas, setFranjas] = useState(grupo.franjas.map(f => f.idFranja));
  const [datos, setDatos] = useState<CandidatosArea | null>(null);
  const [elegido, setElegido] = useState('');
  const [reparto, setReparto] = useState<{ documento: string; nombre: string; franjas: string[]; avisos: string[]; catedra: boolean }[]>([]);
  // EFDS-1376: catedráticos a los que la decanatura ya contactó, por documento.
  const [confirmados, setConfirmados] = useState<string[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [vinculacion, setVinculacion] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // Grupo virtual sin horario (063): se asigna sin franjas; el docente define el horario después.
  const sinHorario = !!grupo.horarioPorDefinir;
  const hayQueAsignar = franjas.length > 0 || sinHorario;
  useEffect(() => {
    let vigente = true;
    setDatos(null); setElegido(''); setError('');
    if (franjas.length || sinHorario) getCandidatosArea(grupo.idGrupo, franjas).then(d => { if (vigente) setDatos(d); }).catch(e => { if (vigente) setError(e.message); });
    return () => { vigente = false; };
  }, [grupo.idGrupo, franjas, sinHorario]);
  const apto = datos?.candidatos.find(c => c.documento === elegido && c.asignable);
  const ocupadas = new Set(reparto.flatMap(r => r.franjas));
  const catedraticos = [...new Map([...reparto, ...(apto && hayQueAsignar ? [apto] : [])].filter(x => x.catedra).map(x => [x.documento, x.nombre])).entries()];
  const faltaConfirmar = catedraticos.some(([documento]) => !confirmados.includes(documento));
  const agregarAlReparto = () => {
    if (!apto || !franjas.length) return;
    const nuevo = [...reparto, { documento: apto.documento, nombre: apto.nombre, franjas: [...franjas], avisos: apto.avisos ?? [], catedra: !!apto.catedra }];
    setReparto(nuevo); setElegido('');
    const ids = new Set(nuevo.flatMap(r => r.franjas));
    setFranjas(grupo.franjas.map(f => f.idFranja).filter(id => !ids.has(id)));
  };
  const asignar = async () => {
    if (ocupado || faltaConfirmar || (!reparto.length && (!apto || !hayQueAsignar || datos?.mensaje))) return;
    setOcupado(true); setError('');
    try {
      const confirma = (documento: string) => catedraticos.some(([d]) => d === documento) && confirmados.includes(documento);
      const pares = [...reparto.map(r => ({ documento: r.documento, franjas: r.franjas })), ...(apto && franjas.length ? [{ documento: apto.documento, franjas }] : [])];
      const unidos = [...new Set(pares.map(p => p.documento))].map(documento => ({ documento, franjas: pares.filter(p => p.documento === documento).flatMap(p => p.franjas), ...(confirma(documento) ? { disponibilidadConfirmada: true } : {}) }));
      const r = sinHorario ? await asignarFranjas(grupo.idGrupo, apto!.documento, [], ...(confirma(apto!.documento) ? [true] : [])) : await asignarMultiple(grupo.idGrupo, unidos);
      if (r.asignado) cerrar();
      else setError(('errores' in r ? r.errores?.map(e => `${e.documento}: ${e.motivos.map(m => m.mensaje).join('; ')}`).join('\n') : 'motivos' in r ? r.motivos?.map(m => m.mensaje).join('\n') : '') || 'El servidor rechazó la asignación; no se guardó ninguna franja.');
    } catch (e: any) { setError(e.message); }
    finally { setOcupado(false); }
  };
  return <ModalConfirmacion titulo={`Asignar docente · ${asignatura} · Grupo ${grupo.numeroGrupo}`} onCancelar={cerrar} onConfirmar={asignar} ocupado={ocupado} confirmarDeshabilitado={faltaConfirmar || !reparto.length && (!apto || !hayQueAsignar || !!datos?.mensaje)} retornarFoco={retornarFoco}
    advertencia={sinHorario
      ? 'Grupo virtual o a distancia sin horario: se asigna el docente al grupo y él define el horario en «Mi programación», con la validación de cruces, horas y tope. Se le reservan las horas del plan.'
      : 'Cada franja admite un docente del área. Puedes repartir las franjas entre varios docentes y usar el mismo docente en otros grupos si no hay cruces ni se supera su tope. El reparto se guarda completo o no se guarda.'}>
    {reparto.length > 0 && <section className="rounded-lg border border-blue-200 bg-blue-50 p-3"><h3 className="font-bold">Reparto por confirmar</h3><ul>{reparto.map((r,i) => <li key={i} className="mt-2">{r.nombre} · {r.franjas.map(id => { const f = grupo.franjas.find(f => f.idFranja === id); return f ? `${f.diaSemana} ${f.horaInicio}–${f.horaFin}` : id; }).join(', ')}{r.avisos.map(a => <p key={a} className="text-amber-800">{a}</p>)} <button type="button" disabled={ocupado} onClick={() => { setReparto(reparto.filter((_,j) => j !== i)); setFranjas(r.franjas); }} className="underline">Quitar del reparto</button></li>)}</ul></section>}
    <fieldset disabled={ocupado} className="space-y-2"><legend className="font-bold">Franjas a asignar (todas por defecto)</legend>
      {grupo.franjas.map(f => <label key={f.idFranja} className="block"><input type="checkbox" disabled={ocupadas.has(f.idFranja)} checked={ocupadas.has(f.idFranja) || franjas.includes(f.idFranja)} onChange={e => { setElegido(''); setDatos(null); setFranjas(ids => e.target.checked ? [...ids, f.idFranja] : ids.filter(id => id !== f.idFranja)); }} /> {f.diaSemana} {f.horaInicio}–{f.horaFin} · {grupo.docentes.find(d => d.idDocente === f.idDocente)?.nombre ?? 'Sin docente'}</label>)}
    </fieldset>
    {!sinHorario && apto && franjas.length > 0 && <button type="button" disabled={ocupado} onClick={agregarAlReparto} className="rounded-lg border border-blue-300 p-2 font-bold text-[#003DA5]">Añadir al reparto y elegir otro docente</button>}
    {sinHorario && <p role="note" className="bg-violet-50 text-violet-900 p-3 rounded-lg">Horario por definir: lo define el docente asignado.</p>}
    {!hayQueAsignar && <p>{grupo.franjas.length === 0 ? 'Este grupo aún no tiene franjas de horario: no hay nada que asignar. Programe primero su horario (o, si es virtual o a distancia, créelo con esa modalidad) y luego asigne el docente.' : 'Selecciona al menos una franja.'}</p>}
    {hayQueAsignar && !datos && !error && <p role="status">{sinHorario ? 'Consultando candidatos…' : 'Consultando candidatos para estas franjas…'}</p>}
    {apto?.avisos?.length ? <p role="status" className="bg-amber-50 text-amber-900 p-3 rounded-lg">Al confirmar con {apto.nombre}: {apto.avisos.join('. ')}.</p> : null}
    {catedraticos.length > 0 && <fieldset disabled={ocupado} className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2"><legend className="font-bold px-1">Disponibilidad del docente de cátedra</legend>
      {catedraticos.map(([documento, nombre]) => <label key={documento} className="block"><input type="checkbox" checked={confirmados.includes(documento)} onChange={e => setConfirmados(ds => e.target.checked ? [...ds, documento] : ds.filter(d => d !== documento))} /> Confirmo que la decanatura contactó a {nombre} y que está disponible para el periodo del grupo.</label>)}
      <p className="text-xs">Es obligatorio para asignar. Se registra quién confirma y la fecha.</p>
    </fieldset>}
    {error && <p role="alert" className="whitespace-pre-wrap text-red-700">{error}</p>}
    {datos && <><p><strong>Área:</strong> {datos.area?.nombre ?? 'Sin área de formación'}</p>
      {datos.bloqueoTotal
        ? <section role="alert" aria-label="Ningún docente se puede asignar" className="rounded-lg p-3 space-y-1" style={{ background: '#fef2f2', border: '1px solid #fca5a5', color: '#7f1d1d' }}>
            <p className="font-bold">{datos.bloqueoTotal.titulo}</p>
            <p>{datos.bloqueoTotal.accion}</p>
            {datos.bloqueoTotal.motivosFrecuentes.length > 0 && <p><strong>Motivos más frecuentes:</strong> {datos.bloqueoTotal.resumen}</p>}
          </section>
        : datos.aviso && <p role="status" className="rounded-lg bg-amber-50 p-3">{datos.aviso}</p>}
      {datos.mensaje ? <p role="status" className="bg-amber-50 p-3 rounded-lg">{datos.mensaje}</p> : <>
        {datos.sugerido && <aside className="border border-blue-200 bg-blue-50 rounded-lg p-3"><strong>Sugerido: {datos.sugerido.nombre}</strong><ul>{datos.sugerido.razones.map(r => <li key={r}>{r}</li>)}</ul></aside>}
        <label className="block">Buscar por cédula o nombre<input value={busqueda} onChange={e => { setBusqueda(e.target.value); setElegido(''); }} className="block border rounded-lg p-2 w-full" /></label>
        <label className="block">Vinculación<select value={vinculacion} onChange={e => { setVinculacion(e.target.value); setElegido(''); }} className="block border rounded-lg p-2 w-full"><option value="">Todas</option>{[...new Set(datos.candidatos.map(c => c.vinculacion).filter(Boolean))].map(v => <option key={v!} value={v!}>{v}</option>)}</select></label>
        {datos.candidatos.filter(c => (!vinculacion || c.vinculacion === vinculacion) && `${c.documento} ${c.nombre}`.toLocaleLowerCase().includes(busqueda.toLocaleLowerCase())).map(c => <article key={c.documento} className="border rounded-xl p-3 space-y-2">
          <label className="font-bold"><input type="radio" name="candidato-area" checked={elegido === c.documento} disabled={!c.asignable || ocupado} onChange={() => setElegido(c.documento)} /> {c.nombre} · {c.documento}</label>
          <p className={c.asignable ? 'text-emerald-800 font-bold' : 'text-red-700 font-bold'}>{c.asignable ? 'Disponible' : 'Bloqueado'}</p>
          <p>{c.vinculacion ?? 'Vinculación no disponible'} · Núcleo: {c.origenArea === 'rund' ? 'RUND' : 'Puente'}</p>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-sm">
            {fichaDe(c).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
          </dl>
          {avisoEnTramite(c.horasComprometidas?.enTramite) && <p className="text-xs text-slate-600">{avisoEnTramite(c.horasComprometidas?.enTramite)}</p>}
          {c.disponibilidadConfirmada && <p className="text-xs text-slate-600">Disponibilidad ya confirmada para este grupo{c.disponibilidadConfirmada.por && ` por ${c.disponibilidadConfirmada.por}`} el {new Date(c.disponibilidadConfirmada.en).toLocaleDateString('es-CO')}.</p>}
          <p>{c.cruce ? 'Tiene cruce de horario' : 'Sin cruce de horario'}</p>
          <p>Perfil: {c.perfil || 'No disponible'}</p><ul>{Object.entries(c.titulos).filter(([,v]) => v).map(([k,v]) => <li key={k}>{k}: {v}</li>)}</ul>
          <ul>{c.nucleos.map((n,i) => <li key={i}>{n.area} · {n.origen.toUpperCase()} · {n.texto}</li>)}</ul>
          {c.motivos.length > 0 && <ul className="text-red-700">{c.motivos.map((m,i) => <li key={i}>{m.tipo ? `${m.tipo}: ` : ''}{m.mensaje}{m.detalle && ` · ${m.detalle.diaSemana} ${m.detalle.horaInicio}–${m.detalle.horaFin}`}</li>)}</ul>}
          {c.avisos?.length ? <ul role="note" className="text-amber-800 bg-amber-50 rounded-lg p-2">{c.avisos.map((a,i) => <li key={i}>⚠ {a}</li>)}</ul> : null}
        </article>)}
      </>}
    </>}
  </ModalConfirmacion>;
}
