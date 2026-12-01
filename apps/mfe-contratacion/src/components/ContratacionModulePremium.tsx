import React, { useState } from 'react';
import {
  BarChart3,
  BellRing,
  Inbox,
  Handshake,
  Coins,
  FolderOpen,
  CalendarClock,
  FileSignature,
  ClipboardCheck,
  FileText,
  Store,
  Settings,
  FilePen,
  FileCheck2,
} from 'lucide-react';
import { Toaster } from '@esap-mfe/shared-ui/sonner';

// Maquetación propia del módulo. Va aquí, en el componente expuesto por Module
// Federation, para que entre en el bundle del microfrontend: la plataforma
// genera Tailwind escaneando solo el shell, así que los valores arbitrarios
// que el shell no use no existen. Ver el encabezado de layout.css.
import '../styles/layout.css';

import { ModuleLayout, MenuGroup } from '../shared/ModuleLayout';
import { VistaProcesos } from './procesos/VistaProcesos';
import { DetalleProceso } from './proceso/DetalleProceso';
import { VistaSalarioMinimo } from './salario-minimo/VistaSalarioMinimo';
import { VistaConfiguracion } from './configuracion/VistaConfiguracion';
import { VistaPlantillas } from './plantillas/VistaPlantillas';
import { VistaPlazosPublicacion } from './plazos/VistaPlazosPublicacion';
import { VistaCondicionesMipyme } from './mipyme/VistaCondicionesMipyme';
import { VistaExpedientes } from './expedientes/VistaExpedientes';
import { VistaAlertas } from './alertas/VistaAlertas';
import { VistaEstadisticas } from './estadisticas/VistaEstadisticas';
import { VistaModificaciones } from './tramites-modificacion/VistaModificaciones';
import { VistaLiquidaciones } from './tramites-liquidacion/VistaLiquidaciones';
import { RevisionDeActividad } from './revision/RevisionDeActividad';
import { RevisionDelPaa } from './paa/RevisionDelPaa';
import { PestanaTrabajo, VistaMiTrabajo } from './trabajo/VistaMiTrabajo';
import { useMiTrabajo } from '../hooks/useMiTrabajo';
import { PERMISOS } from '../auth/permisos';
import { useAlcance } from '../auth/alcance';

type Seccion =
  | 'estudios-previos'
  | 'modificaciones'
  | 'liquidaciones'
  | 'mi-trabajo'
  | 'revision'
  | 'alertas'
  | 'expedientes'
  | 'estadisticas'
  | 'salario-minimo'
  | 'plazos'
  | 'mipyme'
  | 'plantillas'
  | 'configuracion';

/**
 * Módulo de Gestión de Contratación — HU EFDS-1146.
 *
 * Navegación en tres niveles:
 *   lista de procesos → detalle del proceso (actividades de la etapa)
 *   → formulario de la actividad
 *
 * Implementado: etapa 3, numeral 3.1 (estudio previo). Las demás actividades
 * se muestran en el detalle para dejar visible el flujo, sin simular datos.
 */
/** Las que exigen `config.manage`: escriben parámetros, no trabajan un proceso. */
const SECCIONES_DE_CONFIGURACION: Seccion[] = [
  'salario-minimo',
  'plazos',
  'mipyme',
  'plantillas',
  'configuracion',
];

/**
 * Lleva al principio el contenedor que hace scroll al montar una pantalla.
 *
 * Quien desplaza es el `<main>` del shell, que no se entera de que el módulo
 * cambió de sección: sin esto la pantalla nueva abría a la altura en que
 * quedó la anterior, a veces con el encabezado fuera de la vista.
 *
 * Va como ref de callback del nodo con `key={pantalla}`: React lo monta de
 * nuevo solo cuando cambia de pantalla, no al elegir otra actividad dentro del
 * mismo proceso.
 */
function alInicio(nodo: HTMLElement | null) {
  for (let el = nodo?.parentElement; el; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight && /(auto|scroll)/.test(getComputedStyle(el).overflowY)) {
      el.scrollTop = 0;
      return;
    }
  }
  window.scrollTo(0, 0);
}

export default function ContratacionModulePremium() {
  // «Mi trabajo» y no el listado (reestructuración del flujo): quien entra
  // quiere saber qué le toca hoy, no qué procesos existen.
  const [seccion, setSeccion] = useState<Seccion>('mi-trabajo');
  const { puede, tiene } = useAlcance();
  const [procesoId, setProcesoId] = useState<string | null>(null);
  const [actividad, setActividad] = useState<string | null>(null);

  /**
   * La revisión abierta, si hay una.
   *
   * Es una pantalla aparte del proceso (reestructuración del flujo): quien
   * aprueba lee y decide ahí, y vuelve a donde vino —su bandeja o el proceso—.
   */
  const [revision, setRevision] = useState<{
    procesoId: string;
    numeral: string;
    desde: 'bandeja' | 'proceso';
  } | null>(null);

  /**
   * La revisión del PAA abierta, si hay una (migración 097).
   *
   * No es una actividad del riel sino una decisión sobre el proceso entero —si
   * sigue, se devuelve, se migra o se cancela—, así que tiene su propia pantalla.
   */
  const [revisionPaa, setRevisionPaa] = useState<string | null>(null);

  /**
   * «Mi trabajo»: lo que le toca a quien mira, y el número del menú.
   *
   * Se relee al cambiar de sección y al cerrar una revisión o un proceso: el
   * contador tiene que bajar en cuanto algo se resuelve.
   */
  const miTrabajo = useMiTrabajo(
    `${seccion}|${revision === null}|${revisionPaa === null}|${procesoId === null}`,
  );
  const [pestanaTrabajo, setPestanaTrabajo] = useState<PestanaTrabajo | null>(null);
  /** La pestaña con algo pendiente, si nadie ha elegido otra. */
  const pestanaVisible: PestanaTrabajo =
    pestanaTrabajo ??
    (miTrabajo.trabajo.porHacer.length
      ? 'hacer'
      : miTrabajo.porRevisar.length
        ? 'revisar'
        : miTrabajo.trabajo.porAsignar.length
          ? 'asignar'
          : 'hacer');

  const puedeConfigurar = tiene(PERMISOS.configurar);
  const puedeVerReportes = tiene(PERMISOS.reporteVer);
  /*
   * El expediente lo consulta quien ve alguna parte del proceso: el servicio
   * le enseña de cada expediente lo que su alcance cubre.
   */
  const puedeVerExpedientes = puede('ver');

  const grupos: MenuGroup[] = [
    {
      items: [
        /*
         * «Mi trabajo» (reestructuración del flujo): lo que le toca a quien
         * mira —hacer, revisar, asignar— y lo que espera a otros en sus
         * procesos. El número es lo que le reclama una acción.
         */
        ...(!puede('ver')
          ? []
          : [
              {
                id: 'mi-trabajo' as Seccion,
                label: 'Mi trabajo',
                subtitle: 'Lo que te toca hoy',
                icon: <Inbox className="w-5 h-5" />,
                color: '#059669',
                badge: miTrabajo.pendientes,
              },
            ]),
        {
          id: 'estudios-previos',
          label: 'Procesos',
          subtitle: 'Procesos contractuales',
          icon: <FileSignature className="w-5 h-5" />,
          color: '#003DA5',
        },
        // Las modificaciones viven fuera del proceso (150): sirven también para
        // contratos que nunca se cargaron en la plataforma.
        ...(!puede('ver', 'MOD')
          ? []
          : [
              {
                id: 'modificaciones' as Seccion,
                label: 'Modificaciones',
                subtitle: 'Adiciones, prórrogas y más',
                icon: <FilePen className="w-5 h-5" />,
                color: '#0F766E',
              },
            ]),
        // La liquidación y el cierre se radican en la 10.2 (151); la bandeja es
        // para quien los asigna, revisa y da visto bueno.
        ...(!puede('ver', 'LIQ') && !puede('ver', 'CIE')
          ? []
          : [
              {
                id: 'liquidaciones' as Seccion,
                label: 'Liquidaciones',
                subtitle: 'Liquidación y cierre de contratos',
                icon: <FileCheck2 className="w-5 h-5" />,
                color: '#7C3AED',
              },
            ]),
        /*
         * Aquí había una sección «Revisión · Aprobación de documentos» marcada
         * como «Próx.». Se creó con la UI de aprobar y devolver del estudio
         * previo (EFDS-1202/1246) pensada como bandeja del revisor, y nunca se
         * construyó: entonces la 3.1 era la única actividad aprobable y se
         * resolvió dentro del riel.
         *
         * Era esta misma necesidad. Las aprobaciones pendientes se ven ahora en
         * Alertas, junto a los vencimientos —son las dos cosas que le reclaman
         * atención al usuario, y separarlas lo obligaría a mirar en dos
         * sitios—, así que la entrada se retira en vez de quedarse prometiendo
         * algo que ya está en otro lado.
         */
        /* Alertas estaba dentro de Configuración, que exige `config.manage`:
           el gestor tenía «ver alertas de vencimiento» y aun así nunca veía la
           entrada, aunque ahí es donde le llegan sus aprobaciones pendientes.
           Va con el trabajo diario y se rige por su propio permiso. */
        ...(!puede('ver')
          ? []
          : [
              {
                id: 'alertas' as Seccion,
                label: 'Alertas',
                subtitle: 'Vencimientos y aprobaciones',
                icon: <BellRing className="w-5 h-5" />,
                color: '#DC2626',
              },
            ]),
        ...(!puedeVerExpedientes
          ? []
          : [
              {
                // Tab propio y no un botón dentro del detalle: el expediente se
                // consulta sin estar trabajando un proceso —es lo que abre un
                // organismo de control—, y llegar a él pasando por lista y
                // detalle lo escondía. Mismo sitio y mismo cian que en control
                // interno y gestión legal.
                id: 'expedientes' as Seccion,
                label: 'Expedientes',
                subtitle: 'Consulta y auditoría',
                icon: <FolderOpen className="w-5 h-5" />,
                color: '#0891B2',
              },
            ]),
        // Con Expedientes y no en Configuración: las dos se consultan sin estar
        // trabajando un proceso, y los indicadores no son un parámetro del
        // flujo sino su resultado. Quien no pueda generarlos no ve el tab.
        ...(!puedeVerReportes
          ? []
          : [
              {
                id: 'estadisticas' as Seccion,
                label: 'Estadísticas',
                subtitle: 'Indicadores de gestión',
                icon: <BarChart3 className="w-5 h-5" />,
                color: '#0E7490',
              },
            ]),
      ],
    },
    {
      // Aparte del trabajo diario: no se administra un parámetro mientras se
      // diligencia un proceso.
      //
      // El grupo entero exige `config.manage`: sus seis pantallas escriben
      // parámetros que gobiernan todos los procesos futuros, y sin el permiso
      // la API las rechaza. Quien no lo tenga no ve la sección.
      title: 'Configuración',
      items: !puedeConfigurar ? [] : [
        // Un color por tab y no uno para el grupo: los tres primeros
        // configuran cosas distintas —dinero, tiempo y quién puede
        // participar— y con el mismo morado había que leer la etiqueta para
        // distinguirlos.
        {
          id: 'salario-minimo',
          label: 'Salario mínimo',
          subtitle: 'SMMLV por año',
          icon: <Coins className="w-5 h-5" />,
          color: '#7C3AED',
        },
        {
          id: 'plazos',
          label: 'Plazos',
          subtitle: 'Publicidad del pliego',
          icon: <CalendarClock className="w-5 h-5" />,
          color: '#B45309',
        },
        {
          id: 'mipyme',
          label: 'MIPYME',
          subtitle: 'Condiciones de limitación',
          // Un edificio no dice «pequeña empresa»; la tienda sí.
          icon: <Store className="w-5 h-5" />,
          color: '#059669',
        },
        {
          // Los formatos del SIG son un catálogo propio: un mismo formato
          // sirve en varias actividades, así que no cuelga de ninguna.
          id: 'plantillas',
          label: 'Plantillas',
          subtitle: 'Formatos del SIG',
          icon: <FileText className="w-5 h-5" />,
          // Rosa y no cian: el cian ya identifica a Expedientes, y dos tabs
          // del mismo color obligan a leer la etiqueta para distinguirlos.
          color: '#DB2777',
        },
        {
          id: 'configuracion',
          label: 'Configuración',
          subtitle: 'Etapas y reglas',
          icon: <Settings className="w-5 h-5" />,
          color: '#64748B',
        },
      ],
    },
  ];

  // Dos niveles: lista de procesos y detalle. El formulario ya no es una
  // pantalla aparte — se despliega dentro de su actividad en el detalle.
  const contenido = () => {
    if (revisionPaa) {
      return (
        <RevisionDelPaa
          revisionId={revisionPaa}
          volverA={seccion === 'mi-trabajo' ? 'Mi trabajo' : 'Procesos'}
          onVolver={() => {
            setRevisionPaa(null);
            if (seccion === 'mi-trabajo') setPestanaTrabajo('revisar');
          }}
          onVerProceso={(id) => {
            setSeccion('estudios-previos');
            setProcesoId(id);
            setActividad(null);
            setRevisionPaa(null);
          }}
        />
      );
    }

    if (revision) {
      return (
        <RevisionDeActividad
          procesoId={revision.procesoId}
          numeral={revision.numeral}
          volverA={
            revision.desde === 'proceso'
              ? 'Proceso'
              : seccion === 'mi-trabajo'
                ? 'Mi trabajo'
                : seccion === 'alertas'
                  ? 'Alertas'
                  : 'Procesos'
          }
          onVolver={() => {
            setRevision(null);
            if (revision.desde === 'bandeja' && seccion === 'mi-trabajo') setPestanaTrabajo('revisar');
          }}
          onVerProceso={(numeral) => {
            setSeccion('estudios-previos');
            setProcesoId(revision.procesoId);
            setActividad(numeral);
            setRevision(null);
          }}
        />
      );
    }

    if (seccion === 'mi-trabajo' && !procesoId) {
      return (
        <VistaMiTrabajo
          estado={miTrabajo}
          pestana={pestanaVisible}
          onPestana={setPestanaTrabajo}
          onRevisar={(e) =>
            e.tipo === 'REVISION_PAA' && e.referencia
              ? setRevisionPaa(e.referencia)
              : setRevision({ procesoId: e.procesoId, numeral: e.numeral, desde: 'bandeja' })
          }
          // El proceso se abre sin salir de la sección: «volver» regresa a la
          // bandeja, que es de donde vino.
          onTrabajar={(id, numeral) => {
            setProcesoId(id);
            setActividad(numeral);
          }}
          onConsultar={(id) => {
            setProcesoId(id);
            setActividad(null);
          }}
        />
      );
    }

    // Se comprueban aunque el menú ya las esconda: la sección sobrevive en el
    // estado, y quien tenía la pantalla abierta cuando le retiraron el permiso
    // seguiría dentro de ella.
    if (seccion === 'alertas' && !puede('ver')) {
      return (
        <div className="bg-white border border-gray-200 rounded-xl px-4 py-12 text-center">
          <p className="text-[13px] font-bold text-slate-700 m-0">No tienes acceso a las alertas</p>
          <p className="text-[11.5px] text-slate-500 m-0 mt-1">
            Las consultan quienes trabajan los procesos y quienes los aprueban.
          </p>
        </div>
      );
    }

    if (seccion === 'expedientes' && !puedeVerExpedientes) {
      return (
        <div className="bg-white border border-gray-200 rounded-xl px-4 py-12 text-center">
          <p className="text-[13px] font-bold text-slate-700 m-0">
            No tienes acceso al expediente
          </p>
          <p className="text-[11.5px] text-slate-500 m-0 mt-1">
            Lo consultan la Dirección de Contratación, el Archivo de Gestión y los organismos de
            control.
          </p>
        </div>
      );
    }

    const esDeConfiguracion = SECCIONES_DE_CONFIGURACION.includes(seccion);
    if (esDeConfiguracion && !puedeConfigurar) {
      return (
        <div className="bg-white border border-gray-200 rounded-xl px-4 py-12 text-center">
          <p className="text-[13px] font-bold text-slate-700 m-0">
            No tienes acceso a esta configuración
          </p>
          <p className="text-[11.5px] text-slate-500 m-0 mt-1">
            La administran la Dirección de Contratación y el administrador del módulo.
          </p>
        </div>
      );
    }

    // Se comprueba aunque el menú ya lo esconda, por lo mismo que arriba: la
    // sección sobrevive en el estado si le retiran el permiso con la pantalla
    // abierta.
    if (seccion === 'estadisticas') {
      return puedeVerReportes ? (
        // Una fila del listado lleva a su proceso: del «hay tres vencidos» se
        // pasa a atenderlos sin buscarlos.
        <VistaEstadisticas
          onAbrir={(id) => {
            setSeccion('estudios-previos');
            setProcesoId(id);
            setActividad(null);
          }}
        />
      ) : (
        <div className="bg-white border border-gray-200 rounded-xl px-4 py-12 text-center">
          <p className="text-[13px] font-bold text-slate-700 m-0">
            No tienes acceso a los reportes de gestión
          </p>
          <p className="text-[11.5px] text-slate-500 m-0 mt-1">
            Los consultan la Dirección de Contratación, el administrador del módulo y el
            apoyo a la supervisión.
          </p>
        </div>
      );
    }

    if (seccion === 'alertas')
      return (
        // La alerta lleva al proceso y, si es una aprobación, a la actividad
        // concreta: quien recibe el aviso quiere resolverlo, no buscarlo.
        <VistaAlertas
          onAbrir={(id, numeral, tipo) => {
            // Una aprobación pendiente se resuelve en su revisión, no en el
            // formulario de quien la trabajó.
            if (tipo === 'APROBACION_PENDIENTE' && numeral) {
              setSeccion('mi-trabajo');
              setPestanaTrabajo('revisar');
              setRevision({ procesoId: id, numeral, desde: 'bandeja' });
              return;
            }
            setSeccion('estudios-previos');
            setProcesoId(id);
            setActividad(numeral ?? null);
          }}
        />
      );
    if (seccion === 'modificaciones')
      return (
        <VistaModificaciones
          onVerProceso={(id) => {
            setSeccion('estudios-previos');
            setProcesoId(id);
            setActividad('9.5');
          }}
        />
      );
    if (seccion === 'liquidaciones')
      return (
        <VistaLiquidaciones
          onVerProceso={(id) => {
            setSeccion('estudios-previos');
            setProcesoId(id);
            setActividad('10.2');
          }}
        />
      );
    if (seccion === 'expedientes') return <VistaExpedientes />;
    if (seccion === 'salario-minimo') return <VistaSalarioMinimo />;
    if (seccion === 'plazos') return <VistaPlazosPublicacion />;
    if (seccion === 'mipyme') return <VistaCondicionesMipyme />;
    if (seccion === 'plantillas') return <VistaPlantillas />;
    if (seccion === 'configuracion') return <VistaConfiguracion />;
    if (procesoId) {
      return (
        <DetalleProceso
          procesoId={procesoId}
          volverA={seccion === 'mi-trabajo' ? 'Mi trabajo' : 'Procesos'}
          onVolver={() => {
            setProcesoId(null);
            setActividad(null);
          }}
          actividadInicial={actividad}
          onRevisar={(numeral) => {
            setActividad(numeral);
            setRevision({ procesoId, numeral, desde: 'proceso' });
          }}
        />
      );
    }
    return (
      <VistaProcesos
        onAbrir={(id, numeral, revisar) => {
          // Lo que dice el botón: revisar lleva a la revisión, trabajar a la
          // actividad, y consultar a la ficha de seguimiento.
          if (revisar && numeral) {
            setRevision({ procesoId: id, numeral, desde: 'bandeja' });
            return;
          }
          if (numeral) {
            setProcesoId(id);
            setActividad(numeral);
            return;
          }
          setProcesoId(id);
          /**
           * Sin forzar actividad: la abre el detalle (EFDS-1183).
           *
           * Antes entraba siempre por el estudio previo, que era cierto cuando
           * la etapa 3 era una sola pantalla. Desde que el proceso cambia de
           * manos, el punto depende de quién entra: al área le toca la 3.1, a
           * la Dirección recibirlo en la 3.3, y al abogado decidir. Forzar la
           * 3.1 le ponía delante a media Dirección un formulario bloqueado.
           */
          setActividad(null);
        }}
        onVerEtapa={(id) => {
          setProcesoId(id);
          setActividad(null);
        }}
      />
    );
  };

  const pantalla = `${seccion}-${procesoId ?? ''}-${revision ? `${revision.procesoId}-${revision.numeral}` : ''}`;

  return (
    <ModuleLayout
      moduleName="CONTRATACIÓN"
      moduleDescription="Gestión Contractual · Fase 1"
      moduleIcon={<Handshake className="w-5 h-5" />}
      moduleColor="#003DA5"
      groups={grupos.filter((g) => g.items.length > 0)}
      activeSection={seccion}
      onSectionChange={(s) => {
        setSeccion(s as Seccion);
        setProcesoId(null);
        setActividad(null);
        setRevision(null);
      }}
    >
      {/* La clave reinicia la animación al cambiar de sección: sin ella React
          reutiliza el nodo y el cambio es un corte seco. */}
      <div key={pantalla} ref={alInicio} className="anima-seccion">
        {contenido()}
      </div>
      {/* Misma configuración que gestión legal y control interno, para que las
          notificaciones se comporten igual en toda la plataforma. */}
      <Toaster position="bottom-right" richColors closeButton duration={4000} />
    </ModuleLayout>
  );
}
