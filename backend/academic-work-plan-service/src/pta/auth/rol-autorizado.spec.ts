import { permisosQueAutorizan, rolAutorizado, RolConPermisos } from './rol-autorizado';

/** EFDS-2485 — el rol con el que se aprueba lo resuelve el servidor desde los permisos reales. */
describe('EFDS-2485 :: rol que autoriza la decisión del PTA', () => {
  const rol = (codigo: string, nombre: string | null, permisos: string[]): RolConPermisos => ({ codigo, nombre, permisos });
  const docente = rol('DOCENTE', 'Docente', []);
  const jefatura = rol('JEFATURA_TERRITORIAL', 'Jefatura Territorial', [
    'pta.approve.academica.territorial.pregrado', 'pta.approve.academica.pregrado', 'pta.approve.complementarias']);
  const aprobadorDocencia = rol('APROBADOR_DOCENCIA', 'Aprobador Docencia', ['pta.approve.academica.pregrado', 'pta.approve.academica.posgrado']);
  const superAdmin = rol('SUPER_ADMIN', 'Super Administrador', ['pta.approve.all', 'pta.approve.academica.territorial.pregrado']);

  it('Docencia Territorial: el rol con el permiso territorial, no «Docente» ni otro rol de la cuenta', () => {
    expect(rolAutorizado([docente, aprobadorDocencia, jefatura], 'academica_territorial', 'pregrado')).toBe('Jefatura Territorial');
  });

  it('por nivel: pregrado y posgrado pueden venir de roles distintos', () => {
    const pre = rol('JT_PRE', 'Jefatura Territorial Pregrado', ['pta.approve.academica.territorial.pregrado']);
    const pos = rol('JT_POS', 'Jefatura Territorial Posgrado', ['pta.approve.academica.territorial.posgrado']);
    expect(rolAutorizado([pre, pos], 'academica_territorial', 'pregrado')).toBe('Jefatura Territorial Pregrado');
    expect(rolAutorizado([pre, pos], 'academica_territorial', 'posgrado')).toBe('Jefatura Territorial Posgrado');
    expect(rolAutorizado([pre, pos], 'academica_territorial')).toBe('Jefatura Territorial Posgrado, Jefatura Territorial Pregrado');
  });

  it('otros componentes: el rol con SU permiso; si dos roles lo otorgan, ambos y en orden estable', () => {
    expect(rolAutorizado([docente, jefatura], 'complementarias')).toBe('Jefatura Territorial');
    expect(rolAutorizado([jefatura, aprobadorDocencia], 'academica_pregrado')).toBe('Aprobador Docencia, Jefatura Territorial');
  });

  it('el rol específico gana al superusuario; sin rol específico, el aprobador integral; al final, el superusuario', () => {
    expect(rolAutorizado([superAdmin, jefatura], 'academica_territorial', 'pregrado')).toBe('Jefatura Territorial');
    const integral = rol('GESTION_PROFESORAL', 'Gestión Profesoral', ['pta.approve.all']);
    expect(rolAutorizado([superAdmin, integral, docente], 'investigacion')).toBe('Gestión Profesoral');
    expect(rolAutorizado([superAdmin, docente], 'investigacion')).toBe('Super Administrador');
  });

  it('sin detalle de roles o sin rol que lo autorice: null (quien llama usa sus roles del token, nunca el cliente)', () => {
    expect(rolAutorizado(undefined, 'academica_territorial', 'pregrado')).toBeNull();
    expect(rolAutorizado([docente], 'academica_territorial', 'pregrado')).toBeNull();
  });

  it('sin nombre usa el código y respeta el largo de la columna', () => {
    expect(rolAutorizado([rol('ROL_X', null, ['pta.approve.investigacion'])], 'investigacion')).toBe('ROL_X');
    const largos = Array.from({ length: 8 }, (_, i) => rol(`R${i}`, `Rol con un nombre bastante largo ${i}`, ['pta.approve.investigacion']));
    expect(rolAutorizado(largos, 'investigacion')!.length).toBeLessThanOrEqual(100);
  });

  it('los permisos son los mismos que exige la autorización (hasComponentPermission)', () => {
    expect(permisosQueAutorizan('academica_territorial', 'posgrado')).toEqual(['pta.approve.academica.territorial.posgrado']);
    expect(permisosQueAutorizan('complementarias_territorial')).toContain('pta.approve.complementarias.territorial');
  });
});
