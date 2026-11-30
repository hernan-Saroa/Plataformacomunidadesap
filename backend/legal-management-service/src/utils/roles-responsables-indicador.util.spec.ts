import { validarRolesResponsablesIndicador } from './roles-responsables-indicador.util';

describe('validarRolesResponsablesIndicador', () => {
    it('acepta arreglo válido, recorta espacios y elimina duplicados insensibles a mayúsculas', () => {
        const res = validarRolesResponsablesIndicador([
            ' JEFE_GESTION_LEGAL ',
            'RESUELVE_GESTION_LEGAL',
            'jefe_gestion_legal',
        ]);
        expect(res.valido).toBe(true);
        expect(res.roles).toEqual(['JEFE_GESTION_LEGAL', 'RESUELVE_GESTION_LEGAL']);
    });

    it('permite arreglo vacío cuando el administrador limpia la selección', () => {
        const res = validarRolesResponsablesIndicador([]);
        expect(res.valido).toBe(true);
        expect(res.roles).toEqual([]);
    });

    it('rechaza valores que no sean arreglo', () => {
        expect(validarRolesResponsablesIndicador(null).valido).toBe(false);
        expect(validarRolesResponsablesIndicador('JEFE_GESTION_LEGAL').valido).toBe(false);
    });

    it('rechaza entradas vacías o que no sean string', () => {
        expect(validarRolesResponsablesIndicador(['']).valido).toBe(false);
        expect(validarRolesResponsablesIndicador(['   ']).valido).toBe(false);
        expect(validarRolesResponsablesIndicador([123]).valido).toBe(false);
    });
});
