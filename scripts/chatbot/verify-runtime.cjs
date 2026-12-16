// Ejecutar por stdin en el contenedor existente. Solo informa indicadores,
// sin publicar rutas de servicio, credenciales, consultas ni respuestas.
const tables = ['message_settings', 'usage_daily', 'usage_vote', 'consultation_trace', 'trace_access'];

async function inspectRuntime(db, config, ollama) {
  const enabled = config.get('CHATBOT_AI_ENABLED') === 'true';
  const publicSearch = ['ENABLED', 'SEARCH_ENABLED', 'PUBLIC_ENABLED']
    .every(key => config.get('CHATBOT_ISOLUCION_' + key) === 'true');
  const ai = enabled ? await ollama.diagnostic(true) : undefined;
  const { rows: [state] } = await db.query(
    `SELECT EXISTS (SELECT 1 FROM auth.module WHERE code = 'chatbot' AND is_active) AS active,
       ARRAY(SELECT name FROM unnest($1::text[]) AS t(name)
             WHERE to_regclass('chatbot.' || name) IS NULL) AS missing`, [tables]);
  let publicGenerated24h = null;
  let traceWritable = false;
  if (!state.missing.includes('consultation_trace')) {
    const { rows: [trace] } = await db.query(
      `SELECT has_table_privilege('chatbot.consultation_trace', 'INSERT') AS writable,
        EXISTS (SELECT 1 FROM chatbot.consultation_trace
                 WHERE created_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours'
                   AND expires_at > CURRENT_TIMESTAMP AND channel = 'publico'
                   AND engine = 'ollama-isolucion') AS generated`);
    publicGenerated24h = trace.generated;
    traceWritable = trace.writable;
  }
  return { active: state.active, missingTables: state.missing, traceWritable,
    aiEnabled: enabled, publicSearch, fastMode: config.get('CHATBOT_AI_FAST_MODE') !== 'false',
    qwenAvailable: ai?.available ?? null, ocrBusy: ai?.ocrBusy ?? null, publicGenerated24h };
}

async function main() {
  const { Client } = require('pg');
  const { getTypeOrmConfig } = require('./dist/config/typeorm.config');
  const { OllamaService } = require('./dist/modules/knowledge/ollama.service');
  const { host, port, username, password, database } = getTypeOrmConfig();
  const config = { get: key => process.env[key] };
  const db = new Client({ host, port, user: username, password, database,
    connectionTimeoutMillis: 4000, statement_timeout: 4000, options: '-c default_transaction_read_only=on' });
  try {
    await db.connect();
    const state = await inspectRuntime(db, config, new OllamaService(config));
    console.log(JSON.stringify(state, null, 2));
    if (!state.active || state.missingTables.length || !state.traceWritable
      || !state.publicSearch || !state.qwenAvailable) process.exitCode = 1;
  } finally { await db.end(); }
}

if (require.main === module) {
  console.error('Usa docker exec -i en el contenedor del chatbot con este archivo por entrada estándar.');
  process.exitCode = 1;
} else if (module.id === '[stdin]') main().catch(() => {
  console.error('No se pudo completar la verificación de solo lectura del chatbot.');
  process.exitCode = 1;
});
module.exports = { inspectRuntime };
