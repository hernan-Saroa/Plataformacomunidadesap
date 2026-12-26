// Prueba de concurrencia de EFDS-2370 (no es parte de `npm test`: CONFIRMA datos en una base aislada).
const { jest } = require('../package.json');
module.exports = { ...jest, rootDir: '..', testRegex: 'src/pta/concurrencia-[0-9a-z]+\\.prueba\\.ts$' };
