import { avisoAlDocente, comoLiberarla, estadoEnPalabras, YA_EN_EL_PTA } from './mensajes';

describe('mensajes de programación bloqueada: solo citan acciones que existen', () => {
  it.each(['ENVIADA', 'REVISADA'])('%s: la devuelve quien revisa o aprueba', (estado) => {
    expect(comoLiberarla(estado)).toMatch(/«Devolver»/);
    expect(estadoEnPalabras(estado)).not.toContain(estado);
  });
  it('POR_ACEPTAR ya no la devuelve el aprobador: el docente reporta la novedad', () => {
    expect(comoLiberarla('POR_ACEPTAR')).toMatch(/reportar una novedad/);
  });
  it('al docente se le habla de usted y se le dice qué puede hacer él', () => {
    expect(avisoAlDocente('POR_ACEPTAR')).toMatch(/«Reportar novedad»/);
    for (const e of ['ENVIADA', 'REVISADA', 'POR_ACEPTAR', 'ACEPTADA']) expect(avisoAlDocente(e)).not.toMatch(/el docente/i);
    expect(avisoAlDocente('ACEPTADA')).not.toMatch(/reabr|devuelv/i);
    // QA-17: con la integración apagada todavía no hace parte del PTA; aquí no se afirma.
    expect(avisoAlDocente('ACEPTADA')).not.toMatch(/PTA/);
  });
  it('aceptada: no promete una reapertura', () => {
    expect(YA_EN_EL_PTA).not.toMatch(/reabr|devuelv/i);
  });
});
