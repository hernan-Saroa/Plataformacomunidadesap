/**
 * Validación y normalización pura de la lista de roles habilitados
 * como Responsable del Indicador (Configuración → Plan de Acción).
 */

export interface ResultadoValidacionRolesResponsables {
    valido: boolean;
    roles: string[];
    error?: string;
}

export function validarRolesResponsablesIndicador(valor: unknown): ResultadoValidacionRolesResponsables {
    if (!Array.isArray(valor)) {
        return {
            valido: false,
            roles: [],
            error: 'La lista de roles responsables del indicador debe ser un arreglo de claves de rol.',
        };
    }

    const vistos = new Set<string>();
    const rolesNormalizados: string[] = [];

    for (const item of valor) {
        if (typeof item !== 'string') {
            return {
                valido: false,
                roles: [],
                error: 'Cada rol habilitado debe ser un identificador o código de texto válido.',
            };
        }
        const limpio = item.trim();
        if (!limpio) {
            return {
                valido: false,
                roles: [],
                error: 'No se permiten claves de rol vacías en la configuración de responsables.',
            };
        }
        if (limpio.length > 120) {
            return {
                valido: false,
                roles: [],
                error: 'La clave de un rol excede la longitud máxima permitida (120 caracteres).',
            };
        }
        const claveUnica = limpio.toUpperCase();
        if (!vistos.has(claveUnica)) {
            vistos.add(claveUnica);
            rolesNormalizados.push(limpio);
        }
    }

    return { valido: true, roles: rolesNormalizados };
}
