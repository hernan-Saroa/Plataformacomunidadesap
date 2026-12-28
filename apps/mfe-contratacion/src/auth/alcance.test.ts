import { afterEach, describe, expect, it } from 'vitest';

import {
  cubre,
  esSoloPresupuesto,
  fijarAlcance,
  olvidarAlcance,
  puede,
  puedeEn,
  soloPuedeVer,
  tieneTransversal,
} from './alcance';
import { AlcanceVista } from '../types';

/**
 * La misma regla que el guard del servicio (migración 083).
 *
 * Estos casos son los del `alcance.spec.ts` del backend: si uno de los dos
 * lados cambia, la pantalla empezaría a ofrecer lo que la API niega.
 */
const legal: AlcanceVista[] = [
  { accion: 'ver', lugar: 'E3' },
  { accion: 'ver', lugar: 'E4' },
  { accion: 'ver', lugar: '7.2' },
];

describe('puede', () => {
  it('el área Legal ve la 3 y la 4 enteras y de la 7 solo la 7.2', () => {
    expect(puede(legal, 'ver', '3.7')).toBe(true);
    expect(puede(legal, 'ver', '4.3')).toBe(true);
    expect(puede(legal, 'ver', '7.2')).toBe(true);
    expect(puede(legal, 'ver', '7.1')).toBe(false);
    expect(puede(legal, 'editar', '3.1')).toBe(false);
  });

  it('un punto no es un prefijo, ni la etapa 1 cubre la 10', () => {
    expect(puede([{ accion: 'ver', lugar: '7.2' }], 'ver', '7.20')).toBe(false);
    expect(puede([{ accion: 'ver', lugar: 'E1' }], 'ver', '10.2')).toBe(false);
  });

  it('editar, aprobar o decidir implican ver, pero no entre ellas', () => {
    const financiera: AlcanceVista[] = [{ accion: 'decidir', lugar: '9.4' }];
    expect(puede(financiera, 'ver', '9.4')).toBe(true);
    expect(puede(financiera, 'aprobar', '9.4')).toBe(false);
  });

  it('el incumplimiento no cuelga de la etapa 9', () => {
    expect(cubre('E9', 'INC.1')).toBe(false);
    expect(cubre('INC.1', 'INC.2')).toBe(false);
  });

  it('todo el módulo no cubre el incumplimiento: está bajo reserva legal', () => {
    expect(cubre('TODO', 'INC.1')).toBe(false);
    expect(cubre('TODO', 'INC.2')).toBe(false);
    expect(cubre('INC.2', 'INC.2')).toBe(true);
    expect(cubre('TODO', 'LIQ')).toBe(true);
  });

  it('una etapa entera solo la cubre una fila de etapa', () => {
    expect(cubre('10.2', 'E10')).toBe(false);
    expect(cubre('E10', 'E10')).toBe(true);
    expect(cubre('E3', 'TODO')).toBe(false);
  });

  it('sin destino basta con tenerla en alguna parte', () => {
    expect(puede(legal, 'ver')).toBe(true);
    expect(puede(legal, 'editar')).toBe(false);
  });
});

describe('puedeEn y tieneTransversal', () => {
  afterEach(() => {
    olvidarAlcance();
    localStorage.clear();
  });

  it('mientras el alcance no llega, responde que sí', () => {
    // Una pantalla vacía sin explicación es peor que un botón de más: el
    // guard sigue negando.
    expect(puedeEn('editar', '4.2')).toBe(true);
  });

  it('con el alcance, responde por él', () => {
    fijarAlcance({ alcances: legal, transversales: [] });

    expect(puedeEn('ver', '7.2')).toBe(true);
    expect(puedeEn('ver', '7.1')).toBe(false);
  });

  it('los transversales salen del alcance cuando ya llegó', () => {
    fijarAlcance({ alcances: [], transversales: ['contratacion.config.manage'] });

    expect(tieneTransversal('contratacion.config.manage')).toBe(true);
    expect(tieneTransversal('contratacion.reporte.view')).toBe(false);
  });
});

describe('esSoloPresupuesto', () => {
  afterEach(() => olvidarAlcance());

  it('la Financiera, aunque apruebe el respaldo de la 9.5', () => {
    fijarAlcance({
      alcances: [
        { accion: 'decidir', lugar: '8.3' },
        { accion: 'aprobar', lugar: '9.5' },
        { accion: 'decidir', lugar: '9.4' },
      ],
      transversales: [],
    });
    expect(esSoloPresupuesto()).toBe(true);
  });

  it('no quien además trabaja procesos', () => {
    fijarAlcance({
      alcances: [
        { accion: 'decidir', lugar: '8.3' },
        { accion: 'editar', lugar: '3.1' },
      ],
      transversales: [],
    });
    expect(esSoloPresupuesto()).toBe(false);
  });

  it('cargar el CDP no es mover presupuesto: desde la 103 la 4.2 es del área', () => {
    fijarAlcance({ alcances: [{ accion: 'editar', lugar: '4.2' }], transversales: [] });
    expect(esSoloPresupuesto()).toBe(false);
  });
});

describe('cambio de sesión', () => {
  const entrar = (id: string) => {
    (window as any).__esap_auth_cache = { id, roles: [], permissions: [] };
  };

  afterEach(() => {
    delete (window as any).__esap_auth_cache;
    olvidarAlcance();
  });

  it('lo leído para una persona no le sirve a la que entra después', () => {
    // La gestora puede diligenciar la 3.5; el abogado que entra luego, sin
    // recargar la página, no. Antes heredaba el alcance de ella.
    entrar('laura');
    fijarAlcance({ alcances: [{ accion: 'editar', lugar: '3.5' }], transversales: [] });
    expect(puedeEn('editar', '3.5')).toBe(true);

    entrar('andres');
    // Mientras llega el suyo se responde como sin alcance: ni sí ni no
    // heredado de otra persona.
    fijarAlcance({ alcances: [{ accion: 'aprobar', lugar: 'E3' }], transversales: [] });
    expect(puedeEn('editar', '3.5')).toBe(false);
    expect(puedeEn('aprobar', '3.5')).toBe(true);
  });

  it('el aviso del shell olvida el alcance de quien salió', () => {
    entrar('laura');
    fijarAlcance({ alcances: [{ accion: 'ver', lugar: 'E3' }], transversales: [] });
    expect(puedeEn('editar', '3.5')).toBe(false);

    window.dispatchEvent(new CustomEvent('esap:auth-user-changed', { detail: { user: null } }));

    // Sin alcance leído, la regla de siempre: ante la duda, sí.
    expect(puedeEn('editar', '3.5')).toBe(true);
  });

  it('con otra sesión, lo leído antes deja de contar aunque nadie avise', () => {
    entrar('laura');
    fijarAlcance({ alcances: [{ accion: 'ver', lugar: 'E3' }], transversales: [] });
    entrar('andres');

    expect(puedeEn('editar', '3.5')).toBe(true);
  });
});

/** Quién solo consulta una actividad: no tiene ninguna acción con que se trabaja su panel. */
describe('soloPuedeVer', () => {
  afterEach(() => olvidarAlcance());
  const con = (alcances: AlcanceVista[]) => fijarAlcance({ alcances, transversales: [] });

  it('solo ver: sí', () => {
    con([{ accion: 'ver', lugar: 'E4' }]);
    expect(soloPuedeVer('4.2')).toBe(true);
  });

  it('quien edita trabaja el panel', () => {
    con([{ accion: 'editar', lugar: '4.2' }]);
    expect(soloPuedeVer('4.2')).toBe(false);
  });

  it('quien solo aprueba en la revisión no trabaja el panel', () => {
    con([{ accion: 'aprobar', lugar: '4.2' }, { accion: 'decidir', lugar: '5.1' }]);
    expect(soloPuedeVer('4.2')).toBe(true);
    expect(soloPuedeVer('5.1')).toBe(true);
  });

  it('donde el panel se trabaja con decidir o aprobar, quien las tiene no queda en solo ver', () => {
    con([
      { accion: 'decidir', lugar: '6.2' },
      { accion: 'aprobar', lugar: 'E9' },
    ]);
    expect(soloPuedeVer('6.2')).toBe(false);
    expect(soloPuedeVer('9.4')).toBe(false);
    // Aprobar en la 9.3 no sirve: ahí el panel se trabaja con decidir.
    expect(soloPuedeVer('9.3')).toBe(true);
  });

  it('sin el alcance leído no esconde nada', () => {
    olvidarAlcance();
    expect(soloPuedeVer('4.2')).toBe(false);
  });
});
