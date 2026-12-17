import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AprobacionDeLaActividad } from './AprobacionDeLaActividad';
import { contratacionService } from '../../services/contratacionService';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const PROCESO = '11111111-1111-1111-1111-111111111111';

/** Lo que devuelve el backend, con lo que cada caso necesita cambiar. */
const estado = (cambios: Record<string, unknown> = {}) => ({
  requiereAprobacion: true,
  aprobadores: { roles: ['Director de Contratación'], personas: [] },
  puedoAprobar: false,
  estado: 'BORRADOR',
  esMia: false,
  observaciones: null,
  decididaPor: null,
  revisiones: [],
  ...cambios,
});

const montar = (
  respuesta: Record<string, unknown>,
  parte?: 'aviso' | 'decision',
  faltanDocumentos?: number,
) => {
  vi.spyOn(contratacionService, 'aprobadoresDeActividad').mockResolvedValue(
    respuesta as never,
  );
  return render(
    <AprobacionDeLaActividad
      procesoId={PROCESO}
      numeral="5.9"
      parte={parte}
      faltanDocumentos={faltanDocumentos}
    />,
  );
};

describe('AprobacionDeLaActividad · EFDS-1183', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('no ocupa sitio en las actividades que nadie configuró', async () => {
    const { container } = montar(
      estado({ requiereAprobacion: false, aprobadores: null }),
    );

    // Se monta en las treinta y ocho actividades: en las que no exigen
    // aprobación —hoy, todas— tiene que ser invisible.
    await waitFor(() => expect(contratacionService.aprobadoresDeActividad).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('dice quién aprobará antes de enviar, no después', async () => {
    montar(estado());

    // Descubrir quién la aprueba una vez enviada ya no le sirve al gestor.
    expect(await screen.findByText(/La aprobará Director de Contratación/)).toBeInTheDocument();
    // El envío no vive aquí: lo hace el registro, que es el que sabe si el
    // trabajo está hecho. Este bloque solo dice por dónde sale.
    expect(await screen.findByText(/Se envía sola al registrar la actividad/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enviar a aprobación/ })).toBeNull();
  });

  it('deja retirar solo a quien la envió', async () => {
    montar(estado({ estado: 'EN_REVISION', esMia: true }));

    expect(await screen.findByRole('button', { name: /Retirar de aprobación/ })).toBeInTheDocument();
  });

  it('retirada, deja volver a enviarla sin rehacer el trabajo de abajo', async () => {
    // Como la 4.2: el CDP sigue cargado y el panel no ofrece registrarlo otra
    // vez. Sin este botón el flujo se quedaba detenido.
    const enviar = vi
      .spyOn(contratacionService, 'enviarAprobacion')
      .mockResolvedValue({ estado: 'EN_REVISION' } as never);
    montar(
      estado({ estado: 'BORRADOR', esMia: true, ronda: { estado: 'RETIRADA', escalones: [] } }),
    );

    await userEvent.click(await screen.findByRole('button', { name: /Volver a enviar a aprobación/ }));

    expect(enviar).toHaveBeenCalledWith(PROCESO, '5.9');
  });

  it('sin retiro previo no ofrece enviar desde aquí', async () => {
    montar(
      estado({ estado: 'BORRADOR', esMia: true, ronda: { estado: 'CANCELADA', escalones: [] } }),
    );

    expect(await screen.findByText(/Se envía sola al registrar la actividad/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Volver a enviar/ })).toBeNull();
  });

  it('a los demás les muestra la espera sin botón de retirar', async () => {
    montar(estado({ estado: 'EN_REVISION', esMia: false }));

    expect(await screen.findByText(/pendiente de aprobación/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retirar/ })).not.toBeInTheDocument();
  });

  it('solo ofrece decidir a quien puede aprobar', async () => {
    montar(estado({ estado: 'EN_REVISION', puedoAprobar: true }), 'decision');

    expect(await screen.findByRole('button', { name: /^Aprobar/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Devolver a quien la envió/ })).toBeInTheDocument();
  });

  it('no pone los botones arriba, donde se decidiría sin ver nada', async () => {
    // La decisión va al final de los documentos: quien aprueba tiene que ver
    // lo que le cargaron antes de resolver.
    montar(estado({ estado: 'EN_REVISION', puedoAprobar: true }), 'aviso');

    expect(await screen.findByText(/pendiente de aprobación/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Aprobar/ })).not.toBeInTheDocument();
  });

  it('a quien no aprueba no le pinta nada abajo', async () => {
    const { container } = montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: false }),
      'decision',
    );

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('no deja devolver sin decir qué corregir', async () => {
    montar(estado({ estado: 'EN_REVISION', puedoAprobar: true }), 'decision');

    await userEvent.click(await screen.findByRole('button', { name: /Devolver a quien la envió/ }));

    // Devolver en blanco deja al gestor adivinando qué cambiar.
    expect(screen.getByRole('button', { name: /^Devolver/ })).toBeDisabled();

    await userEvent.type(screen.getByLabelText(/Observaciones/), 'Falta la firma del ordenador');
    expect(screen.getByRole('button', { name: /^Devolver/ })).toBeEnabled();
  });

  it('al devolverla muestra la observación y quién la devolvió', async () => {
    montar(
      estado({
        estado: 'DEVUELTO',
        observaciones: 'Falta la firma del ordenador del gasto',
        decididaPor: 'Ana Lucía Prieto',
      }),
    );

    expect(await screen.findByText(/Devuelta por Ana Lucía Prieto/)).toBeInTheDocument();
    expect(screen.getByText(/Falta la firma del ordenador del gasto/)).toBeInTheDocument();
    // Corregir se hace abajo, en el panel de trabajo, y volver a registrar
    // la reenvia: aqui solo se dice por donde sale.
    expect(screen.getByText(/vuelve a registrar la actividad/)).toBeInTheDocument();
  });

  it('una vez aprobada no vuelve a ofrecer enviarla', async () => {
    montar(estado({ estado: 'APROBADO', decididaPor: 'Ana Lucía Prieto' }));

    expect(await screen.findByText(/Actividad aprobada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enviar/ })).not.toBeInTheDocument();
  });

  it('si la consulta falla no bloquea la actividad', async () => {
    vi.spyOn(contratacionService, 'aprobadoresDeActividad').mockRejectedValue(
      new Error('sin red'),
    );

    const { container } = render(
      <AprobacionDeLaActividad procesoId={PROCESO} numeral="5.9" />,
    );

    // Dejar la pantalla en un estado de espera porque una consulta falló
    // impediría trabajar una actividad que quizá ni exige aprobación.
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('no deja aprobar mientras falte un formato por cargar', async () => {
    montar(estado({ estado: 'EN_REVISION', puedoAprobar: true }), 'decision', 1);

    // El bloque de documentos avisa «Falta 1 de 1» justo encima: dejar el
    // botón activo debajo de ese aviso era pedir el visto bueno sin soporte.
    expect(await screen.findByRole('button', { name: /Aprobar/ })).toBeDisabled();
  });

  it('deja devolver aunque falten formatos, que es el caso legítimo', async () => {
    montar(estado({ estado: 'EN_REVISION', puedoAprobar: true }), 'decision', 2);

    // Devolver por falta de soporte es exactamente para lo que sirve devolver.
    expect(
      await screen.findByRole('button', { name: /Devolver a quien la envió/ }),
    ).toBeEnabled();
    expect(screen.getByText(/Faltan 2 formatos por cargar/)).toBeInTheDocument();
  });

  it('deja aprobar cuando ya están todos los formatos', async () => {
    montar(estado({ estado: 'EN_REVISION', puedoAprobar: true }), 'decision', 0);

    expect(await screen.findByRole('button', { name: /Aprobar/ })).toBeEnabled();
  });

  it('avisa de que hay decisión, para que el contenedor abra la columna', async () => {
    const avisar = vi.fn();
    vi.spyOn(contratacionService, 'aprobadoresDeActividad').mockResolvedValue(
      estado({ estado: 'EN_REVISION', puedoAprobar: true }) as never,
    );
    render(
      <AprobacionDeLaActividad
        procesoId={PROCESO}
        numeral="5.9"
        parte="decision"
        onHayDecision={avisar}
      />,
    );

    await waitFor(() => expect(avisar).toHaveBeenCalledWith(true));
  });

  it('no avisa de decisión cuando el rol no aprueba', async () => {
    const avisar = vi.fn();
    vi.spyOn(contratacionService, 'aprobadoresDeActividad').mockResolvedValue(
      estado({ estado: 'EN_REVISION', puedoAprobar: false }) as never,
    );
    render(
      <AprobacionDeLaActividad
        procesoId={PROCESO}
        numeral="5.9"
        parte="decision"
        onHayDecision={avisar}
      />,
    );

    // Sin esto, el contenedor reservaría la columna y pintaría una burbuja
    // para alguien que no tiene nada que resolver.
    await waitFor(() => expect(avisar).toHaveBeenCalled());
    expect(avisar).not.toHaveBeenCalledWith(true);
  });

  it('al aprobador el aviso lo lleva a la revisión, sin botones de decidir', async () => {
    const onRevisar = vi.fn();
    vi.spyOn(contratacionService, 'aprobadoresDeActividad').mockResolvedValue(
      estado({ estado: 'EN_REVISION', puedoAprobar: true }) as never,
    );
    render(
      <AprobacionDeLaActividad
        procesoId={PROCESO}
        numeral="5.9"
        parte="aviso"
        onRevisar={onRevisar}
      />,
    );

    await userEvent.click(await screen.findByRole('button', { name: /Abrir la revisión/ }));
    expect(onRevisar).toHaveBeenCalled();
    // Fuera de la revisión no se decide.
    expect(screen.queryByRole('button', { name: /^Aprobar$/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Devolver/ })).toBeNull();
  });

  it('muestra el recorrido completo, no solo la última decisión', async () => {
    montar(
      estado({
        estado: 'DEVUELTO',
        observaciones: 'Falta la ficha técnica.',
        decididaPor: 'Ana Prieto',
        revisiones: [
          {
            decision: 'DEVUELTO',
            observaciones: 'Falta la ficha técnica.',
            revisadoPor: 'Ana Prieto',
            versionRevisada: 2,
            fecha: '2026-09-03T10:00:00.000Z',
          },
          {
            decision: 'DEVUELTO',
            observaciones: 'El valor no coincide con el estudio de mercado.',
            revisadoPor: 'Ana Prieto',
            versionRevisada: 1,
            fecha: '2026-09-01T09:00:00.000Z',
          },
        ],
      }),
    );

    // Sin desplegar solo se anuncia; la observación vieja no puede tapar la
    // vigente, que es la que hay que corregir ahora.
    const abrir = await screen.findByRole('button', { name: /Ver el historial/ });
    expect(screen.queryByText(/no coincide con el estudio de mercado/)).toBeNull();

    await userEvent.click(abrir);
    expect(screen.getByText(/no coincide con el estudio de mercado/)).toBeInTheDocument();
  });

  it('sin revisiones previas no anuncia ningún historial', async () => {
    montar(estado({ estado: 'BORRADOR' }));

    await screen.findByText(/Se envía sola al registrar la actividad/);
    expect(screen.queryByRole('button', { name: /Ver el historial|Ver la decisión/ })).toBeNull();
  });
});

/**
 * El aviso releyendo cuando el panel de abajo cambia el trámite (EFDS-1183).
 *
 * Son dos montajes con su propio estado. Al corregir una actividad devuelta y
 * reenviarla desde el panel, este bloque seguía creyéndola devuelta y volvía a
 * ofrecer corregir sobre un registro ya vigente; el servicio lo rechazaba con
 * «ya tiene un registro vigente», que es cierto pero no explica nada a quien
 * acaba de guardar bien.
 */
describe('AprobacionDeLaActividad · relee cuando el panel cambia el trámite', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('deja de decir «devuelta» cuando la actividad vuelve a revisión', async () => {
    const consulta = vi
      .spyOn(contratacionService, 'aprobadoresDeActividad')
      .mockResolvedValue(
        estado({ estado: 'DEVUELTO', observaciones: 'Faltan las fichas técnicas.' }) as never,
      );

    const { rerender } = render(
      <AprobacionDeLaActividad
        procesoId={PROCESO}
        numeral="5.9"
        parte="aviso"
        recargarToken={0}
      />,
    );

    expect(await screen.findByText(/Devuelta/)).toBeInTheDocument();

    // El panel de abajo guardó la corrección: la actividad ya está en revisión.
    consulta.mockResolvedValue(estado({ estado: 'EN_REVISION' }) as never);
    rerender(
      <AprobacionDeLaActividad
        procesoId={PROCESO}
        numeral="5.9"
        parte="aviso"
        recargarToken={1}
      />,
    );

    // Se espera al texto nuevo y no solo a que desaparezca el viejo: entre una
    // cosa y otra el bloque no pinta nada mientras relee.
    expect(
      await screen.findByText('En revisión · pendiente de aprobación'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Devuelta/)).toBeNull();
  });

  it('avisa al contenedor de que ya no está devuelta', async () => {
    // Es lo que apaga el botón de corregir en el panel de abajo.
    const consulta = vi
      .spyOn(contratacionService, 'aprobadoresDeActividad')
      .mockResolvedValue(estado({ estado: 'DEVUELTO' }) as never);
    const onDevuelta = vi.fn();

    const { rerender } = render(
      <AprobacionDeLaActividad
        procesoId={PROCESO}
        numeral="5.9"
        parte="aviso"
        onDevuelta={onDevuelta}
        recargarToken={0}
      />,
    );

    await waitFor(() => expect(onDevuelta).toHaveBeenCalledWith(true));

    consulta.mockResolvedValue(estado({ estado: 'EN_REVISION' }) as never);
    rerender(
      <AprobacionDeLaActividad
        procesoId={PROCESO}
        numeral="5.9"
        parte="aviso"
        onDevuelta={onDevuelta}
        recargarToken={1}
      />,
    );

    await waitFor(() => expect(onDevuelta).toHaveBeenLastCalledWith(false));
  });
});

/**
 * Aprobar lo que uno mismo trabajó (EFDS-1183).
 *
 * Estaba prohibido, copiando la regla que entonces tenían las garantías
 * (después también se quitó allí). En las actividades los papeles coinciden —la 3.3 y la 3.4 las ejecuta la Dirección de
 * Contratación y las aprueba su director—, y el bloqueo lo dejaba esperándose
 * a sí mismo con la actividad sin salida. El control que queda es el rol.
 */
describe('AprobacionDeLaActividad · quien la trabajó también decide', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('le ofrece resolverla aunque la haya enviado él', async () => {
    montar(estado({ estado: 'EN_REVISION', esMia: true, puedoAprobar: true }));

    expect(await screen.findByText('Te toca resolverla en la pantalla de revisión.')).toBeInTheDocument();
  });

  it('y le da los botones de decidir', async () => {
    montar(estado({ estado: 'EN_REVISION', esMia: true, puedoAprobar: true }), 'decision');

    expect(await screen.findByRole('button', { name: /^Aprobar/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Devolver a quien la envió/ })).toBeInTheDocument();
  });

  it('sigue pudiendo retirarla en vez de decidir', async () => {
    // Retirar no desaparece: corregir antes de que nadie la mire sigue siendo
    // la salida limpia cuando uno mismo ve el error.
    montar(estado({ estado: 'EN_REVISION', esMia: true, puedoAprobar: true }));

    expect(await screen.findByRole('button', { name: /Retirar de aprobación/ })).toBeInTheDocument();
  });

  it('a quien no tiene el rol le sigue diciendo a quién espera', async () => {
    montar(estado({ estado: 'EN_REVISION', esMia: true, puedoAprobar: false }));

    expect(await screen.findByText(/Espera a Director de Contratación/)).toBeInTheDocument();
  });
});

/**
 * Con una cadena de escalones (migración 101): el servidor dice qué puede
 * hacer quien mira en el escalón que espera, y la pantalla no ofrece más.
 */
describe('AprobacionDeLaActividad · cadena de escalones', () => {
  beforeEach(() => vi.restoreAllMocks());

  const escalon = (orden: number, nombre: string, estadoEscalon: string) => ({
    orden,
    nombre,
    estado: estadoEscalon,
    reglaDecision: 'UNO',
    acciones: ['APROBAR', 'DEVOLVER'],
    responsables: [nombre],
    activadoAt: estadoEscalon === 'BLOQUEADO' ? null : '2026-10-10T10:00:00Z',
    resueltoAt: null,
    decisiones: [],
  });

  const ronda = (acciones: string[], actual = 2) => ({
    id: 'r-1',
    ronda: 1,
    nombre: 'Técnico, coordinador y director',
    estado: 'EN_CURSO',
    escalonActual: actual,
    iniciadaPor: 'laura',
    iniciadaAt: '2026-10-09T10:00:00Z',
    cerradaAt: null,
    acciones,
    motivo: null,
    escalones: [
      escalon(1, 'Técnico', actual > 1 ? 'APROBADO' : 'PENDIENTE'),
      escalon(2, 'Coordinador', actual === 2 ? 'PENDIENTE' : actual > 2 ? 'APROBADO' : 'BLOQUEADO'),
      escalon(3, 'Director', actual === 3 ? 'PENDIENTE' : 'BLOQUEADO'),
    ],
  });

  it('en un escalón intermedio aprobar pasa al siguiente, y lo dice', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR'], ronda: ronda(['APROBAR']) }),
      'decision',
    );

    expect(await screen.findByRole('button', { name: 'Pasar al siguiente escalón' })).toBeInTheDocument();
    expect(screen.getByText(/sigue el escalón 3/)).toBeInTheDocument();
    expect(screen.getByText(/escalón 2 de 3: Coordinador/)).toBeInTheDocument();
  });

  it('en el último, aprobar es aprobar', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'DEVOLVER'], ronda: ronda(['APROBAR', 'DEVOLVER'], 3) }),
      'decision',
    );

    expect(await screen.findByRole('button', { name: /^Aprobar$/ })).toBeInTheDocument();
  });

  it('en la aprobación definitiva no ofrece adjuntar correcciones (AJU-006)', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'DEVOLVER'], ronda: ronda(['APROBAR', 'DEVOLVER'], 3) }),
      'decision',
    );

    await userEvent.click(await screen.findByRole('button', { name: /^Aprobar$/ }));

    expect(screen.getByRole('button', { name: /Confirmar la aprobación/ })).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.queryByText(/correcciones/i)).toBeNull();
  });

  it('el escalón que solo pasa carga las correcciones a la vista y confirma (MEJ-004)', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR'], ronda: ronda(['APROBAR']) }),
      'decision',
    );
    const aprobar = vi.spyOn(contratacionService, 'aprobarActividad').mockResolvedValue({} as never);
    const subir = vi.spyOn(contratacionService, 'subirSoporteDevolucion').mockResolvedValue({} as never);

    const archivo = new File(['x'], 'concepto.pdf', { type: 'application/pdf' });
    await userEvent.upload(await screen.findByLabelText('Documentos con las correcciones'), archivo);
    await userEvent.click(screen.getByRole('button', { name: 'Pasar al siguiente escalón' }));
    await userEvent.type(screen.getByLabelText(/Observaciones de la aprobación/), 'Revisado el pliego, sin reparos');
    expect(screen.getByText(/Correcciones que pasan: concepto\.pdf/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    // Antes de pasar, dice a quién va y que ya no se cambia (AJU-009 de QA, 01/12).
    expect(await screen.findByText(/Pasa al escalón 3: Director/)).toBeInTheDocument();
    expect(aprobar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sí, aprobar y pasar' }));

    await waitFor(() =>
      expect(aprobar).toHaveBeenCalledWith(PROCESO, '5.9', 'Revisado el pliego, sin reparos', undefined),
    );
    expect(subir).toHaveBeenCalledWith(PROCESO, '5.9', archivo);
  });

  it('pasar sin adjuntar correcciones pregunta antes (MEJ-004)', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR'], ronda: ronda(['APROBAR']) }),
      'decision',
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Pasar al siguiente escalón' }));
    expect(screen.getByText('No adjuntaste correcciones')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByLabelText(/Observaciones de la aprobación/)).toBeNull();
  });

  it('el escalón intermedio que puede devolver aprueba sin cargar correcciones (BUG-013, 5.6.1)', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'DEVOLVER', 'NEGAR'], ronda: ronda(['APROBAR', 'DEVOLVER', 'NEGAR']) }),
      'decision',
    );

    await userEvent.click(await screen.findByRole('button', { name: /^Aprobar$/ }));
    expect(document.querySelector('input[type="file"]')).toBeNull();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
  });

  it('solo ofrece negar donde el escalón lo tiene permitido', async () => {
    const { unmount } = montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'DEVOLVER'], ronda: ronda(['APROBAR', 'DEVOLVER']) }),
      'decision',
    );
    await screen.findByRole('button', { name: /^Aprobar$/ });
    expect(screen.queryByRole('button', { name: /^Negar/ })).toBeNull();
    unmount();

    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'NEGAR'], ronda: ronda(['APROBAR', 'NEGAR']) }),
      'decision',
    );
    expect(await screen.findByRole('button', { name: /^Negar/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Devolver/ })).toBeNull();
  });

  it('al negar pide el motivo y deja adjuntar varios soportes', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'NEGAR'], ronda: ronda(['APROBAR', 'NEGAR']) }),
      'decision',
    );
    const negar = vi.spyOn(contratacionService, 'negarActividad').mockResolvedValue({} as never);
    const subir = vi.spyOn(contratacionService, 'subirSoporteDevolucion').mockResolvedValue({} as never);

    await userEvent.click(await screen.findByRole('button', { name: /^Negar/ }));
    expect(screen.getByRole('button', { name: 'Negar la actividad' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Motivo de la negativa'), 'No hay apropiación');
    const concepto = new File(['x'], 'concepto.pdf', { type: 'application/pdf' });
    const oficio = new File(['y'], 'oficio.pdf', { type: 'application/pdf' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, [concepto, oficio]);
    await userEvent.click(screen.getByRole('button', { name: 'Negar la actividad' }));
    // Negar termina el proceso: se confirma antes (AJU-009 de QA, 01/12).
    expect(await screen.findByText('No tiene vuelta atrás')).toBeInTheDocument();
    expect(negar).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sí, negar' }));

    await waitFor(() => expect(negar).toHaveBeenCalledWith(PROCESO, '5.9', 'No hay apropiación'));
    await waitFor(() => expect(subir).toHaveBeenCalledTimes(2));
    expect(subir).toHaveBeenNthCalledWith(1, PROCESO, '5.9', concepto);
    expect(subir).toHaveBeenNthCalledWith(2, PROCESO, '5.9', oficio);
  });

  it('a quien no le toca le muestra los escalones y a quién espera', async () => {
    montar(estado({ estado: 'EN_REVISION', aprobadores: { roles: ['Coordinador'], personas: [] }, acciones: [], ronda: ronda([]) }));

    expect(await screen.findByText(/escalón 2 de 3/)).toBeInTheDocument();
    expect(screen.getByText('1. Técnico')).toBeInTheDocument();
    expect(screen.getByText('3. Director')).toBeInTheDocument();
    expect(screen.getByText(/Espera a Coordinador/)).toBeInTheDocument();
  });

  it('a quien ya aprobó otro escalón le dice por qué no puede este', async () => {
    montar(
      estado({
        estado: 'EN_REVISION',
        acciones: [],
        motivo: 'Ya aprobaste un escalón anterior de esta revisión. Este paso lo debe aprobar otra persona: debes esperar a que lo haga.',
        ronda: ronda([]),
      }),
    );

    expect(await screen.findByText(/Ya aprobaste un escalón anterior/)).toBeInTheDocument();
  });

  /** AJU-009 de QA (01/12, EFDS-1184): confirmar antes de cambiar el estado. */
  it('cancelar la confirmación de la aprobación no aprueba nada', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'DEVOLVER'], ronda: ronda(['APROBAR', 'DEVOLVER'], 3) }),
      'decision',
    );
    const aprobar = vi.spyOn(contratacionService, 'aprobarActividad').mockResolvedValue({} as never);

    await userEvent.click(await screen.findByRole('button', { name: /^Aprobar$/ }));
    await userEvent.click(screen.getByRole('button', { name: /Confirmar la aprobación/ }));
    expect(await screen.findByText(/queda aprobada y cerrada: ya no se podrá editar/)).toBeInTheDocument();
    // El Cancelar del diálogo, que es el último en pintarse.
    const cancelar = screen.getAllByRole('button', { name: 'Cancelar' });
    await userEvent.click(cancelar[cancelar.length - 1]);

    await waitFor(() => expect(screen.queryByText(/queda aprobada y cerrada/)).toBeNull());
    expect(aprobar).not.toHaveBeenCalled();
  });

  it('devolver dice a quién vuelve antes de hacerlo', async () => {
    montar(
      estado({ estado: 'EN_REVISION', puedoAprobar: true, acciones: ['APROBAR', 'DEVOLVER'], ronda: ronda(['APROBAR', 'DEVOLVER'], 3) }),
      'decision',
    );
    const devolver = vi.spyOn(contratacionService, 'devolverActividad').mockResolvedValue({} as never);

    await userEvent.click(await screen.findByRole('button', { name: /^Devolver/ }));
    await userEvent.type(screen.getByLabelText('Observaciones de la devolución'), 'Falta el anexo técnico');
    await userEvent.click(screen.getByRole('button', { name: /^Devolver$/ }));
    expect(await screen.findByText(/¿Devolver la actividad 5\.9\?/)).toBeInTheDocument();
    expect(devolver).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Sí, devolver' }));

    await waitFor(() => expect(devolver).toHaveBeenCalled());
  });
});
