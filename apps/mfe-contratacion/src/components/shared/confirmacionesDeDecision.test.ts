import { describe, it, expect } from 'vitest';

import {
  confirmarAnulacion,
  confirmarAprobacion,
  confirmarDevolucion,
  confirmarNegativa,
  confirmarPaso,
  confirmarTerminarPlazo,
} from './confirmacionesDeDecision';

/** AJU-009 de QA (01/12, EFDS-1184): qué se hace y qué consecuencia tiene. */
describe('confirmaciones de las acciones que cambian el estado', () => {
  it('la aprobación definitiva dice que la actividad queda cerrada y qué sigue', () => {
    const c = confirmarAprobacion('5.1', 'la 5.3');
    expect(c.titulo).toBe('¿Aprobar la actividad 5.1?');
    expect(c.descripcion).toMatch(/queda aprobada y cerrada: ya no se podrá editar y el flujo sigue con la 5\.3/);
  });

  it('el paso de escalón dice a quién va', () => {
    expect(confirmarPaso('3.1', { orden: 2, nombre: 'Abogado revisor' }).descripcion).toMatch(
      /Pasa al escalón 2: Abogado revisor/,
    );
  });

  it('devolver distingue entre quien envió y un escalón de la cadena', () => {
    expect(confirmarDevolucion('3.1', null).descripcion).toMatch(/quien la envió/);
    expect(confirmarDevolucion('3.1', 'Abogado revisor').descripcion).toMatch(/Vuelve a Abogado revisor/);
  });

  it('negar, terminar un plazo y anular van en tono de peligro', () => {
    expect(confirmarNegativa('5.9').tono).toBe('peligro');
    expect(confirmarTerminarPlazo('El plazo de publicidad').titulo).toBe('¿Terminar el plazo de publicidad hoy?');
    expect(confirmarAnulacion('el registro', 'Vuelve a quedar sin registrar.').tono).toBe('peligro');
  });
});
