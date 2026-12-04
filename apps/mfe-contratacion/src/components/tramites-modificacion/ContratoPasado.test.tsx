import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CampoContratoPasado } from '../../types';
import { CamposContratoPasado, fechasFueraDeOrden } from './ContratoPasado';

const fecha = (codigo: string, etiqueta: string) =>
  ({ codigo, etiqueta, tipo: 'FECHA', obligatorio: false }) as CampoContratoPasado;

const campos = [fecha('fecha_suscripcion', 'Fecha de suscripción'), fecha('fecha_terminacion', 'Fecha de terminación')];

describe('fechas del contrato pasado', () => {
  it('no deja que el contrato termine antes de firmarse', () => {
    expect(fechasFueraDeOrden(campos, { fecha_suscripcion: '2026-12-05', fecha_terminacion: '2026-12-04' })).toBe(
      'La fecha de terminación no puede ser anterior a la fecha de suscripción',
    );
    expect(fechasFueraDeOrden(campos, { fecha_suscripcion: '2026-12-05', fecha_terminacion: '2026-12-05' })).toBeNull();
    expect(fechasFueraDeOrden(campos, { fecha_terminacion: '2026-12-04' })).toBeNull();
  });

  it('sin la terminación en el trámite no hay qué comparar', () => {
    expect(fechasFueraDeOrden(campos.slice(0, 1), { fecha_suscripcion: '2026-12-05', fecha_terminacion: '2026-12-04' })).toBeNull();
  });

  it('avisa bajo la terminación y no deja elegir una anterior a la firma', () => {
    render(
      <CamposContratoPasado
        prefijo="t"
        campos={campos}
        valores={{ fecha_suscripcion: '2026-12-05', fecha_terminacion: '2026-12-04' }}
        onCambiar={() => {}}
      />,
    );
    expect(screen.getByRole('alert').textContent).toContain('no puede ser anterior');
    expect(screen.getByLabelText(/Fecha de terminación/).getAttribute('min')).toBe('2026-12-05');
  });
});
