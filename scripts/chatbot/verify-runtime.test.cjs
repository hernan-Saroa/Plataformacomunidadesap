const { test } = require('node:test');
const assert = require('node:assert/strict');
const { inspectRuntime } = require('./verify-runtime.cjs');

function fixture(missing, generated = false) {
  const queries = [];
  const db = { query: async (sql, values) => {
    assert.match(sql, /^SELECT /);
    assert.doesNotMatch(sql, /\b(?:question|answer|user_id|sources|checks)\b/i);
    queries.push(sql);
    if (values) {
      assert.deepEqual(values[0], ['message_settings', 'usage_daily', 'usage_vote', 'consultation_trace', 'trace_access']);
      return { rows: [{ active: true, missing }] };
    }
    assert.match(sql, /engine = 'ollama-isolucion'/);
    assert.match(sql, /channel = 'publico'/);
    return { rows: [{ writable: true, generated }] };
  } };
  return { db, queries };
}

test('un ambiente sin trazabilidad informa la dependencia sin consultar la tabla ni activar IA', async () => {
  const { db, queries } = fixture(['consultation_trace', 'trace_access']);
  const result = await inspectRuntime(db, { get: () => 'false' }, {});
  assert.equal(queries.length, 1);
  assert.equal(result.qwenAvailable, null);
  assert.equal(result.publicGenerated24h, null);
  assert.equal(result.traceWritable, false);
  assert.deepEqual(result.missingTables, ['consultation_trace', 'trace_access']);
});

test('disponibilidad de Qwen y generación pública son comprobaciones independientes', async () => {
  for (const generated of [true, false]) {
    const { db } = fixture([], generated);
    const result = await inspectRuntime(db, { get: () => 'true' }, {
      diagnostic: async monitor => ({ available: monitor, ocrBusy: false, detail: 'dato privado' }),
    });
    assert.equal(result.qwenAvailable, true);
    assert.equal(result.publicGenerated24h, generated);
    assert.equal(result.publicSearch, true);
    assert(!JSON.stringify(result).includes('dato privado'));
  }
});
