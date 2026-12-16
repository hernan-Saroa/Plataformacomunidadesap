// Configuración de las pruebas de carga de EFDS-2515 y EFDS-2520 (no es parte de `npm test`).
const { jest } = require('../package.json');
module.exports = { ...jest, rootDir: '..', testRegex: 'src/[a-z-]+/concurrencia-25[0-9][0-9]\.prueba\.ts$', setupFiles: ['<rootDir>/test/cargar-env.cjs'] };
