// Configuración de las pruebas de carga de EFDS-2515, EFDS-2520 y QA-01 (no es parte de `npm test`).
const { jest } = require('../package.json');
module.exports = { ...jest, rootDir: '..', testRegex: 'src/[a-z-]+/concurrencia-[0-9a-z]+\.prueba\.ts$', setupFiles: ['<rootDir>/test/cargar-env.cjs'] };
