import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { TRAMITES } from '../../../auth/alcance';
import { GuardarAlcancesDto } from './alcance.dto';

/**
 * La matriz de un rol viaja entera en cada guardado: si un solo lugar no pasa,
 * no se guarda nada del rol. BUG-011 de QA (03/12): el DTO solo conocía INC.1 e
 * INC.2, y los roles con permisos en PAA, MOD, LIQ o CIE no podían guardarse.
 */
describe('GuardarAlcancesDto · lugares', () => {
  const errores = (alcances: unknown[]) =>
    validate(plainToInstance(GuardarAlcancesDto, { alcances }));

  it.each(['TODO', 'E3', 'E10', '7.2', '5.6.1', '5.12.1'])('acepta el lugar %s', async (lugar) => {
    expect(await errores([{ accion: 'ver', lugar }])).toHaveLength(0);
  });

  it.each([...TRAMITES])('acepta el trámite %s', async (lugar) => {
    expect(await errores([{ accion: 'aprobar', lugar }])).toHaveLength(0);
  });

  it('guarda la matriz de un rol con trámites y actividades mezclados', async () => {
    const matriz = [
      { accion: 'editar', lugar: '3.1' },
      { accion: 'ver', lugar: 'MOD' },
      { accion: 'aprobar', lugar: 'MOD' },
      { accion: 'ver', lugar: 'LIQ' },
      { accion: 'aprobar', lugar: 'CIE' },
      { accion: 'decidir', lugar: 'PAA.R' },
    ];
    expect(await errores(matriz)).toHaveLength(0);
  });

  it.each(['XYZ', 'INC.3', 'E', '7', 'mod', ''])('rechaza %p y dice cuál y en qué permiso', async (lugar) => {
    const resultado = await errores([{ accion: 'editar', lugar }]);
    expect(resultado).toHaveLength(1);
    const texto = JSON.stringify(resultado[0]);
    expect(texto).toContain(`No se reconoce el lugar «${lugar}» del permiso «editar»`);
    // La lista de trámites sale de TRAMITES: el mensaje no se queda atrás.
    for (const t of TRAMITES) expect(texto).toContain(t);
  });
});
