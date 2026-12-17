import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { readdirSync, statSync } from 'fs';
import { join } from 'path';

import { PERMISOS_KEY } from './permisos.decorator';
import { PUEDE_KEY } from './puede.guard';

/**
 * Ningún endpoint del módulo queda con los permisos viejos ni sin decidir.
 *
 * Los `puede-etapas-*.spec.ts` fijan qué exige cada endpoint conocido; este
 * recorre todos los controladores para que uno nuevo no pueda entrar con
 * `@Permisos('contratacion.actividad.edit')` —que la 083 retira— ni sin
 * protección por olvido.
 */

/** Los permisos que la 083 conserva con su código: no son de ninguna etapa. */
const TRANSVERSALES = [
  'contratacion.config.manage',
  'contratacion.reporte.view',
  'contratacion.plazo.terminar',
  'contratacion.proceso.delete',
  'contratacion.actividad.reabrir',
];

/**
 * Los endpoints sin decorador de autorización, cada uno con su porqué. Añadir
 * uno aquí es una decisión: el JWT global sigue exigiendo sesión.
 */
const SIN_DECORADOR: Record<string, string> = {
  // Los decide el service con el alcance: quien decide es el abogado repartido
  // y con `aprobar` en ese punto (quienDecide), o quien tomó el proceso.
  'CausalContratacionController.elegir': 'quienDecide · aprobar 3.6',
  'ComiteContratacionController.registrar': 'quienDecide · aprobar 3.7',
  'ComiteContratacionController.noVa': 'quienDecide · aprobar 3.7',
  'ComiteContratacionController.atenderAjustes': 'quienHace · 3.7',
  // El acta llega después y la carga quien hace la actividad de la sesión (113).
  'ComiteContratacionController.cargarActa': 'quienHace · 3.7 o 5.6.1 según la sesión',
  // La 5.6.1 la hace el puesto que diga su regla, como la 3.7 (113).
  'SegundaSesionController.nuevaVersion': 'quienHace · aprobar 5.6.1',
  'SegundaSesionController.registrar': 'quienHace · aprobar 5.6.1',
  'SegundaSesionController.enviar': 'quienHace · aprobar 5.6.1',
  // Documentos de la 3.1 en el pliego definitivo (AJU-007): igual que cargar.
  'SegundaSesionController.incorporarDelEstudioPrevio': 'quienHace · aprobar 5.6.1',
  'SegundaSesionController.versionDelEstudioPrevio': 'quienHace · aprobar 5.6.1',
  'SegundaSesionController.quitarDelEstudioPrevio': 'quienHace · aprobar 5.6.1',
  'SegundaSesionController.retirar': 'quienHace · aprobar 5.6.1, y quien la envió',
  // Pasar el proceso a la versión activa del flujo (111): quien lo lleva.
  'FlujoDelProcesoController.actualizar': 'quien lleva el proceso o proceso.assign',
  // Poner o quitar a alguien en un puesto del proceso (109).
  'ParticipacionController.asignar': 'quien tomó el proceso o proceso.assign',
  'ParticipacionController.quitar': 'quien tomó el proceso o proceso.assign',
  // Los aprobadores los nombra la regla EXIGE_APROBACION, que admite personas
  // concretas: un guard por alcance dejaría fuera a quien la regla nombra.
  'AprobacionController.aprobar': 'la regla EXIGE_APROBACION del punto',
  'AprobacionController.devolver': 'la regla EXIGE_APROBACION del punto',
  'AprobacionController.abrirCorreccion': 'el escalón de la cadena que está revisando, si puede corregir (149)',
  // Negar lo decide el escalón de la cadena que tenga esa acción (101).
  'AprobacionController.negar': 'la regla EXIGE_APROBACION del punto',
  // La consulta del estudio previo y del proceso filtra por participación en
  // el service. Protegerla por etapa quedó pendiente de decisión (EFDS, 083).
  'EstudioPrevioController.listar': 'participación · pendiente de decidir',
  'EstudioPrevioController.obtenerProceso': 'participación · pendiente de decidir',
  'EstudioPrevioController.obtener': 'participación · pendiente de decidir',
  'EstudioPrevioController.revisiones': 'participación · pendiente de decidir',
  'EstudioPrevioController.expediente': 'participación · pendiente de decidir',
  // El .ZIP del expediente (168) se descarga con el mismo acceso que su consulta.
  'EstudioPrevioController.expedienteZip': 'participación · pendiente de decidir, como el expediente',
  // Módulo de Modificaciones (150): lo decide la persona del trámite, no la
  // clase de usuario. Radica el área o quien creó el proceso; el escalón lo
  // decide el abogado o el revisor asignados, o el rol del escalón; la minuta
  // y la publicación son del abogado asignado; corregir, firmar y desistir, del área.
  'TramitesModificacionController.radicar': 'editar MOD o quien creó el proceso',
  'TramitesModificacionController.subirDocumento': 'el área que radicó',
  'TramitesModificacionController.adjuntar': 'el área que radicó o el escalón que corrige',
  'TramitesModificacionController.retirarAdicional': 'solo quien lo cargó',
  'TramitesModificacionController.decidir': 'el responsable del escalón pendiente',
  'TramitesModificacionController.reenviar': 'el área que radicó',
  'TramitesModificacionController.enviarMinuta': 'el abogado asignado',
  'TramitesModificacionController.perfeccionar': 'el área que radicó',
  'TramitesModificacionController.publicar': 'el abogado asignado',
  'TramitesModificacionController.desistir': 'el área que radicó',
  // El escalón que revisa y corrige (157): lo decide la cadena del trámite.
  'TramitesModificacionController.corregir': 'el responsable del escalón pendiente, si su escalón corrige',
  // Liquidación y cierre (151, 156, 157): como las modificaciones, cada acción
  // la comprueba el servicio con la persona del trámite y los permisos de LIQ
  // o CIE según la clase del contrato, que la ruta no conoce.
  'TramitesLiquidacionController.situacion': 'lo que el proceso muestra; radicar lo comprueba el servicio',
  'TramitesLiquidacionController.radicar': 'editar LIQ/CIE o quien creó el proceso',
  'TramitesLiquidacionController.bandeja': 'filtra por los permisos de LIQ y CIE y por la persona',
  'TramitesLiquidacionController.porRadicar': 'filtra por editar LIQ/CIE o por quien creó el proceso',
  'TramitesLiquidacionController.buscarContrato': 'consulta para radicar: número, objeto y clase del contrato',
  'TramitesLiquidacionController.paraRadicarPasado': 'catálogo de lo que se pide para radicar',
  'TramitesLiquidacionController.radicarPasado': 'editar LIQ/CIE',
  'TramitesLiquidacionController.candidatos': 'catálogo de quiénes pueden ocupar los puestos del trámite',
  'TramitesLiquidacionController.detalle': 'ver LIQ/CIE o una persona del trámite',
  'TramitesLiquidacionController.subirDocumento': 'el área que radicó',
  'TramitesLiquidacionController.adjuntar': 'quien participa en el trámite: el área, el líder o un ocupante de sus puestos',
  'TramitesLiquidacionController.retirarAdicional': 'solo quien lo cargó',
  'TramitesLiquidacionController.recibirPasado': 'decidir en la clase del trámite',
  'TramitesLiquidacionController.rechazarPasado': 'decidir en la clase del trámite',
  'TramitesLiquidacionController.asignar': 'decidir en la clase del trámite (el asignador líder)',
  'TramitesLiquidacionController.reasignar': 'decidir en la clase del trámite (el asignador líder)',
  'TramitesLiquidacionController.devolver': 'el asignador antes de asignar, o el abogado en el cierre',
  'TramitesLiquidacionController.decidir': 'el responsable del escalón pendiente',
  'TramitesLiquidacionController.corregir': 'el responsable del escalón pendiente, si su escalón corrige',
  'TramitesLiquidacionController.reenviar': 'el área que radicó',
  'TramitesLiquidacionController.enviarActa': 'quien ocupa el puesto que elabora',
  'TramitesLiquidacionController.perfeccionar': 'el área que radicó',
  'TramitesLiquidacionController.publicar': 'quien ocupa el puesto que elabora',
  'TramitesLiquidacionController.cerrar': 'quien ocupa el puesto que revisa el cierre',
  'TramitesLiquidacionController.desistir': 'el área que radicó',
  // Infraestructura y lo que cada quien pregunta de sí mismo.
  'AlcanceController.mio': 'el alcance de quien pregunta',
  'FilesController.descargar': 'descarga por nombre firmado',
  'HiringController.getStatus': 'estado del servicio',
  'HealthController.checkHealth': 'estado del servicio',
  'HealthController.getHome': 'estado del servicio',
};

function controladores(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return controladores(ruta);
    return nombre.endsWith('.controller.ts') ? [ruta] : [];
  });
}

function endpoints() {
  const lista: { nombre: string; puede: unknown; permisos: string[] | undefined }[] = [];
  for (const archivo of controladores(join(__dirname, '..'))) {
    for (const exportado of Object.values<any>(require(archivo))) {
      if (typeof exportado !== 'function') continue;
      if (Reflect.getMetadata(PATH_METADATA, exportado) === undefined) continue;
      for (const metodo of Object.getOwnPropertyNames(exportado.prototype)) {
        const handler = exportado.prototype[metodo];
        if (metodo === 'constructor' || Reflect.getMetadata(METHOD_METADATA, handler) === undefined) {
          continue;
        }
        lista.push({
          nombre: `${exportado.name}.${metodo}`,
          puede: Reflect.getMetadata(PUEDE_KEY, handler),
          permisos: Reflect.getMetadata(PERMISOS_KEY, handler),
        });
      }
    }
  }
  return lista;
}

describe('la autorización de todo el módulo', () => {
  const todos = endpoints();

  it('encuentra los endpoints', () => {
    // Si el recorrido no encontrara nada, las demás pruebas pasarían vacías.
    expect(todos.length).toBeGreaterThan(200);
  });

  it('solo quedan @Permisos transversales', () => {
    const viejos = todos
      .flatMap((e) => (e.permisos ?? []).map((p) => `${e.nombre} → ${p}`))
      .filter((fila) => !TRANSVERSALES.some((t) => fila.endsWith(t)));
    expect(viejos).toEqual([]);
  });

  it('todo endpoint sin decorador está en la lista, con su porqué', () => {
    const sinDecorador = todos
      .filter((e) => !e.puede && !e.permisos?.length)
      .map((e) => e.nombre)
      .filter((nombre) => !(nombre in SIN_DECORADOR));
    expect(sinDecorador).toEqual([]);
  });

  it('y la lista no guarda endpoints que ya no existen o ya se protegieron', () => {
    const vigentes = new Set(todos.filter((e) => !e.puede && !e.permisos?.length).map((e) => e.nombre));
    const sobran = Object.keys(SIN_DECORADOR).filter((nombre) => !vigentes.has(nombre));
    expect(sobran).toEqual([]);
  });
});
