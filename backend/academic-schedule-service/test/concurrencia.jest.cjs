// Configuración de la prueba de carga de EFDS-2515 (no es parte de `npm test`).
const { jest } = require('../package.json');
module.exports = { ...jest, rootDir: '..', testRegex: 'src/comun/concurrencia-2515\.prueba\.ts$', setupFiles: ['<rootDir>/test/cargar-env.cjs'] };
