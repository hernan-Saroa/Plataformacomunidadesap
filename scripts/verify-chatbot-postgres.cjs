// Verifica SQL y migración con datos ficticios en tablas TEMP de PostgreSQL local.
// Reutiliza exclusivamente la configuración de desarrollo local ya validada.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { clientForLocal, reportError } = require('./rund-documental/local-context.cjs');

const root = path.resolve(__dirname, '..');
const migration = fs.readFileSync(path.join(root, 'backend/chatbot-service/db/migrations/003_secure_conversation_ownership.sql'), 'utf8')
  .replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, '')
  .replace(/\bchatbot\.(?=conversacion\b)/g, 'pg_temp.').replaceAll('auth.', 'pg_temp.');
const messagesMigration = fs.readFileSync(path.join(root, 'backend/chatbot-service/db/migrations/004_chatbot_message_settings.sql'), 'utf8')
  .replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, '')
  .replaceAll('chatbot.message_settings', 'pg_temp.message_settings').replaceAll('auth.', 'pg_temp.');
const defaultEditorMigration = fs.readFileSync(path.join(root, 'backend/chatbot-service/db/migrations/005_grant_message_edit_to_super_admin.sql'), 'utf8')
  .replace(/^BEGIN;\s*$/m, '').replace(/^COMMIT;\s*$/m, '').replaceAll('auth.', 'pg_temp.');
const messagesSource = fs.readFileSync(path.join(root, 'backend/chatbot-service/src/modules/chat/chatbot-messages.service.ts'), 'utf8');
const publishQuery = messagesSource.match(/`(WITH published AS \([\s\S]*?)`/)[1].replaceAll('chatbot.message_settings', 'pg_temp.message_settings');
const guardSource = fs.readFileSync(path.join(root, 'backend/chatbot-service/src/auth/chatbot-auth.guard.ts'), 'utf8');
const authQuery = guardSource.match(/dataSource\.query\(\s*`([\s\S]*?)`/)[1].replaceAll('auth.', 'pg_temp.');
const permission = 'chatbot.conversaciones.read_all';
const editPermission = 'chatbot.mensajes.edit';
const metricsPermission = 'chatbot.metricas.read';
const tracePermission = 'chatbot.trazabilidad.audit';
const traceMigration = fs.readFileSync(path.join(root, 'backend/chatbot-service/db/migrations/007_chatbot_consultation_trace.sql'), 'utf8')
  .replace(/^BEGIN;\s*$|^COMMIT;\s*$/gm, '').replaceAll('CREATE TABLE IF NOT EXISTS', 'CREATE TEMP TABLE IF NOT EXISTS')
  .replaceAll('auth.', 'pg_temp.').replaceAll('chatbot.consultation_trace', 'pg_temp.consultation_trace')
  .replaceAll('chatbot.trace_access', 'pg_temp.trace_access');
const metricsMigration = fs.readFileSync(path.join(root, 'backend/chatbot-service/db/migrations/006_chatbot_usage_reports.sql'), 'utf8')
  .replace(/^BEGIN;\s*$|^COMMIT;\s*$/gm, '').replaceAll('CREATE TABLE IF NOT EXISTS', 'CREATE TEMP TABLE IF NOT EXISTS')
  .replaceAll('auth.', 'pg_temp.').replaceAll('chatbot.usage_', 'pg_temp.usage_');
const metricsSource = fs.readFileSync(path.join(root, 'backend/chatbot-service/src/modules/chat/chatbot-metrics.service.ts'), 'utf8');
const historyQuery = metricsSource.match(/const historySql = String\.raw\x60([\s\S]+?)\x60/)[1].replaceAll('chatbot.', 'pg_temp.');
const tallyQuery = metricsSource.match(/\x60(INSERT INTO chatbot\.usage_daily[\s\S]+?)\x60/)[1].replaceAll('chatbot.', 'pg_temp.');
const publicSource = fs.readFileSync(path.join(root, 'backend/chatbot-service/src/modules/chat/public-chat.service.ts'), 'utf8');
const availabilityQuery = publicSource.match(/dataSource\.query\('([^']+)'/)[1].replaceAll('auth.', 'pg_temp.');

function loadTraceService() {
  const ts = require('typescript');
  const previous = require.extensions['.ts'];
  require.extensions['.ts'] = (module, filename) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      fileName: filename,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true },
    });
    module._compile(outputText, filename);
  };
  try {
    return require('../backend/chatbot-service/src/modules/chat/chatbot-trace.service.ts').ChatbotTraceService;
  } finally {
    if (previous) require.extensions['.ts'] = previous;
    else delete require.extensions['.ts'];
  }
}

async function verifyTraceOperations(client, user) {
  const query = async (sql, params) => (await client.query(sql.replaceAll('chatbot.', 'pg_temp.'), params)).rows;
  const transaction = async operation => {
    await client.query('SAVEPOINT trace_operation');
    try {
      const result = await operation({ query });
      await client.query('RELEASE SAVEPOINT trace_operation');
      return result;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT trace_operation');
      await client.query('RELEASE SAVEPOINT trace_operation');
      throw error;
    }
  };
  const TraceService = loadTraceService();
  const trace = new TraceService({ query, transaction }, { get: () => undefined });
  const documento = { id: 'prueba', titulo: 'Guía de contratación', codigo: 'BS-FO-046' };
  const original = { contenido: 'El plazo es de 10 días [1].', metadatos: { motor: 'ollama-isolucion', estado_fuente: 'consultada' } };
  const withEvidence = { ...original, evidencia: { texto: original.contenido, pasajes: [{ numero: 1, documento, extracto: 'El plazo es de 10 días.' }] } };
  const supportedId = await trace.record('¿Cuál es el plazo?', withEvidence, 'autenticado', true, user);
  const noPassageId = await trace.record('¿Cuál es el plazo?', { ...original, metadatos: { ...original.metadatos, fuentes: [documento] } }, 'publico', true);
  assert.equal(await trace.record('¿Cuál es el plazo?', withEvidence, 'publico', false), undefined);
  const byDocument = await trace.list(user, { pagina: 1, documento: 'guia de contratacion' });
  assert.equal(byDocument.registros.length, 3);
  assert.equal(byDocument.registros.filter(row => !row.conTexto && row.cantidadPasajes === 0).length, 1);
  assert.equal(byDocument.registros.find(row => row.id === supportedId)?.cantidadPasajes, 1);
  assert.equal(byDocument.registros.find(row => row.id === noPassageId)?.documentoPrincipal, documento.titulo);
  assert.equal((await trace.list(user, { pagina: 1, alerta: true, documento: documento.codigo })).registros[0]?.id, noPassageId);
  assert.equal((await trace.get(user, supportedId)).fuentes[0].extracto, 'El plazo es de 10 días.');
  assert.equal((await trace.get(user, supportedId)).usuarioId, user);
  await assert.rejects(trace.review(user, noPassageId, 0, 'respaldada'), { status: 422 });
  assert.equal((await trace.review(user, noPassageId, 0, 'no_verificable')).revision, 'no_verificable');
  assert.equal((await trace.review(user, supportedId, 0, 'respaldada')).version, 1);
  await assert.rejects(trace.review(user, supportedId, 0, 'inconsistente'), { status: 409 });
  assert.deepEqual((await trace.list(user, { pagina: 1, revision: 'respaldada' })).registros.map(row => row.id), [supportedId]);
  await query('UPDATE chatbot.consultation_trace SET expires_at = CURRENT_TIMESTAMP WHERE id = $1', [supportedId]);
  await assert.rejects(trace.get(user, supportedId), { status: 404 });
  await query("INSERT INTO chatbot.trace_access (actor_id, action) SELECT $1, 'listar' FROM generate_series(1, 22)", [user]);
  const first = await trace.access(user, 1);
  const second = await trace.access(user, 2, first.corte);
  const firstAgain = await trace.access(user, 1, first.corte);
  assert.equal(first.hayMas, true);
  assert.deepEqual(firstAgain.registros, first.registros);
  assert(second.registros.length > 0 && second.registros.every(row => first.registros.every(item => item.id !== row.id)));
}

(async () => {
  const client = clientForLocal();
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      CREATE TEMP TABLE "user" (id_user uuid PRIMARY KEY, id_person uuid, username text, is_active boolean);
      CREATE TEMP TABLE personas (id_person uuid PRIMARY KEY, dir_email text, nom_largo text);
      CREATE TEMP TABLE role (id uuid PRIMARY KEY, code text, is_active boolean);
      CREATE TEMP TABLE user_roles (id_user uuid, id_rol uuid, is_active boolean);
      CREATE TEMP TABLE module (id_module uuid PRIMARY KEY, code text, is_active boolean DEFAULT true);
      CREATE TEMP TABLE permission (id_permission uuid PRIMARY KEY, code text UNIQUE, name text,
        description text, id_module uuid, is_active boolean, created_at timestamptz, updated_at timestamptz);
      CREATE TEMP TABLE role_permissions (id_rol uuid, id_permission uuid, is_active boolean,
        created_at timestamptz, updated_at timestamptz, PRIMARY KEY (id_rol, id_permission));
      CREATE TEMP TABLE migrations_db_log (filename text PRIMARY KEY);
      CREATE TEMP TABLE conversacion (id uuid PRIMARY KEY, usuario_id uuid, usuario_email text,
        updated_at timestamptz DEFAULT now(), is_activo boolean DEFAULT true);
    `);
    const user = randomUUID(), person = randomUUID(), superRole = randomUUID(), ordinaryRole = randomUUID(), legacy = randomUUID();
    await client.query('INSERT INTO pg_temp.personas VALUES ($1, $2, $3)', [person, 'synthetic@example.invalid', 'Persona ficticia']);
    await client.query('INSERT INTO pg_temp."user" VALUES ($1, $2, $3, true)', [user, person, 'synthetic']);
    await client.query('INSERT INTO pg_temp.role VALUES ($1, $2, true), ($3, $4, true)', [superRole, 'SUPER_ADMIN', ordinaryRole, 'ADMIN']);
    await client.query('INSERT INTO pg_temp.user_roles VALUES ($1, $2, true)', [user, superRole]);
    await client.query('INSERT INTO pg_temp.module (id_module, code) VALUES ($1, $2)', [randomUUID(), 'chatbot']);
    assert.deepEqual((await client.query(availabilityQuery, ['chatbot'])).rows, [{ is_active: true }]);
    await client.query('UPDATE pg_temp.module SET is_active=false');
    assert.deepEqual((await client.query(availabilityQuery, ['chatbot'])).rows, [{ is_active: false }]);
    assert.deepEqual((await client.query(availabilityQuery, ['missing'])).rows, []);
    await client.query('UPDATE pg_temp.module SET is_active=true');
    await client.query('INSERT INTO pg_temp.conversacion (id,usuario_id,usuario_email) VALUES ($1,$2,$3)', [legacy, user, 'synthetic@example.invalid']);

    await client.query(migration);
    await client.query(migration);
    assert.equal((await client.query('SELECT * FROM pg_temp.permission')).rows.length, 1);
    const grants = (await client.query('SELECT * FROM pg_temp.role_permissions')).rows;
    assert.equal(grants.length, 1); assert.equal(grants[0].id_rol, superRole);
    assert.equal((await client.query('SELECT propietario_usuario_id FROM pg_temp.conversacion WHERE id=$1', [legacy])).rows[0].propietario_usuario_id, null);

    const resolveActor = async () => (await client.query(authQuery, [user, permission, editPermission, metricsPermission, tracePermission])).rows[0];
    assert.deepEqual(await resolveActor(), { userId: user, email: 'synthetic@example.invalid', name: 'Persona ficticia',
      canReadAll: true, canEditMessages: false, canViewMetrics: false, canAuditTrace: false });
    for (const table of ['role_permissions', 'permission', 'role', 'user_roles']) {
      await client.query(`UPDATE pg_temp.${table} SET is_active=false`);
      assert.equal((await resolveActor()).canReadAll, false, `${table} inactivo debe retirar lectura global`);
      if (table === 'role_permissions') {
        await client.query(migration);
        assert.equal((await resolveActor()).canReadAll, false, 'Reejecutar migración no debe reactivar permisos retirados');
      }
      await client.query(`UPDATE pg_temp.${table} SET is_active=true`);
    }
    await client.query('UPDATE pg_temp."user" SET is_active=false');
    assert.equal(await resolveActor(), undefined);
    await client.query('UPDATE pg_temp."user" SET is_active=true');

    const owned = randomUUID();
    await client.query('INSERT INTO pg_temp.conversacion (id,propietario_usuario_id) VALUES ($1,$2)', [owned, user]);
    const own = await client.query('SELECT id FROM pg_temp.conversacion WHERE is_activo=true AND propietario_usuario_id=$1 ORDER BY updated_at DESC', [user]);
    assert.deepEqual(own.rows.map((row) => row.id), [owned]);

    await client.query(messagesMigration);
    assert.equal((await resolveActor()).canEditMessages, false);
    await client.query(defaultEditorMigration);
    await client.query(defaultEditorMigration);
    assert.equal((await resolveActor()).canEditMessages, true);
    assert.equal((await resolveActor()).canReadAll, true);
    const currentEditorRoles = () => client.query(`SELECT rp.id_rol FROM pg_temp.role_permissions rp
      JOIN pg_temp.permission p ON p.id_permission = rp.id_permission WHERE p.code = $1 AND rp.is_active`, [editPermission]);
    assert.deepEqual((await currentEditorRoles()).rows, [{ id_rol: superRole }]);
    await client.query(`DELETE FROM pg_temp.role_permissions rp USING pg_temp.permission p
      WHERE rp.id_permission = p.id_permission AND rp.id_rol = $1 AND p.code = $2`, [superRole, editPermission]);
    await client.query(defaultEditorMigration);
    assert.deepEqual((await currentEditorRoles()).rows, []);
    assert.equal((await resolveActor()).canEditMessages, false);
    assert.equal((await resolveActor()).canReadAll, true);
    await client.query('INSERT INTO pg_temp.role_permissions SELECT $1, id_permission, true FROM pg_temp.permission WHERE code = $2', [ordinaryRole, editPermission]);
    await client.query('UPDATE pg_temp.user_roles SET id_rol = $1 WHERE id_user = $2', [ordinaryRole, user]);
    assert.equal((await resolveActor()).canEditMessages, true);
    assert.equal((await resolveActor()).canReadAll, false);
    const mensajes = { saludo: 'Bienvenido a la ESAP', 'proceso.financiera': 'Finanzas' };
    const publish = (version) => client.query(publishQuery, [version, JSON.stringify(mensajes), user]);
    assert.deepEqual((await publish(0)).rows, [{ version: 1, mensajes }]);
    assert.deepEqual((await publish(0)).rows, []);
    await client.query('UPDATE pg_temp.role_permissions SET is_active = false WHERE id_rol = $1', [ordinaryRole]);
    await client.query(messagesMigration);
    assert.equal((await resolveActor()).canEditMessages, false);
    assert.deepEqual((await client.query('SELECT version, mensajes, updated_by FROM pg_temp.message_settings')).rows,
      [{ version: 1, mensajes, updated_by: user }]);

    await client.query(metricsMigration);
    await client.query(metricsMigration);
    assert.equal((await resolveActor()).canViewMetrics, false);
    await client.query('UPDATE pg_temp.user_roles SET id_rol = $1 WHERE id_user = $2', [superRole, user]);
    assert.equal((await resolveActor()).canViewMetrics, true);
    await client.query('DELETE FROM pg_temp.role_permissions WHERE id_permission = (SELECT id_permission FROM pg_temp.permission WHERE code = $1)', [metricsPermission]);
    await client.query(metricsMigration);
    assert.equal((await resolveActor()).canViewMetrics, false);

    await client.query('CREATE TEMP TABLE mensaje (id UUID, conversacion_id UUID, rol TEXT, contenido TEXT, created_at TIMESTAMPTZ, metadatos JSONB)');
    const records = [
      ['user', 'Consulta sobre viáticos de la persona ficticia synthetic@example.invalid', '2026-06-11T04:59:59.999Z', {}],
      ['assistant', 'No hay evidencia', '2026-06-11T05:00:00.000Z', { estado_fuente: 'solo_metadatos' }],
      ['user', 'Otra consulta sobre viáticos', '2026-06-11T05:00:00.010Z', {}],
      ['assistant', 'Documento disponible', '2026-06-11T05:00:00.011Z', { estado_fuente: 'consultada', motor: 'ollama-isolucion' }],
    ];
    for (const [role, content, timestamp, metadata] of records) {
      await client.query('INSERT INTO pg_temp.mensaje VALUES ($1, $2, $3, $4, $5, $6)', [randomUUID(), owned, role, content, timestamp, metadata]);
    }
    const rangeArgs = ['2026-06-10', '2026-06-10', ['viaticos'], ['\\yviaticos\\y'], ['solo_metadatos'], ['no_disponible'], ['ollama-isolucion']];
    const history = await client.query(historyQuery, rangeArgs);
    assert.deepEqual(history.rows, [{ day: '2026-06-10', topic: 'viaticos', outcome: 'vacio', channel: 'historial', total: '1' }]);
    const counts = [{ day: '2026-06-10', topic: 'viaticos', outcome: 'verificada', total: 2 }];
    await client.query(tallyQuery, [JSON.stringify(counts)]);
    await client.query(tallyQuery, [JSON.stringify(counts)]);
    assert.equal((await client.query('SELECT total FROM pg_temp.usage_daily')).rows[0].total, '4');
    const vote = randomUUID();
    await client.query('INSERT INTO pg_temp.usage_vote VALUES ($1, $2, true)', [vote, '2026-06-10']);
    await client.query('INSERT INTO pg_temp.usage_vote VALUES ($1, $2, false) ON CONFLICT (response_id) DO NOTHING', [vote, '2026-06-10']);
    assert.deepEqual((await client.query('SELECT correct FROM pg_temp.usage_vote')).rows, [{ correct: true }]);
    await client.query(traceMigration);
    assert.equal((await resolveActor()).canAuditTrace, true);
    assert.equal((await resolveActor()).canViewMetrics, false);
    await client.query('DELETE FROM pg_temp.role_permissions WHERE id_permission = (SELECT id_permission FROM pg_temp.permission WHERE code = $1)', [tracePermission]);
    await client.query(traceMigration);
    assert.equal((await resolveActor()).canAuditTrace, false);
    const traceId = randomUUID();
    await client.query(
      "INSERT INTO pg_temp.consultation_trace (id, expires_at, channel, engine, outcome, checks) VALUES ($1, now() + interval '30 days', 'publico', 'orientacion', 'orientacion', $2)",
      [traceId, { estado: 'orientacion', alertas: [] }],
    );
    const trace = (await client.query('SELECT created_at, question, answer, user_id, review, revision FROM pg_temp.consultation_trace WHERE id = $1', [traceId])).rows[0];
    assert(trace.created_at instanceof Date);
    assert.deepEqual(trace, { ...trace, question: null, answer: null, user_id: null, review: 'pendiente', revision: 0 });
    await client.query('SAVEPOINT invalid_trace');
    await assert.rejects(client.query(
      "INSERT INTO pg_temp.consultation_trace (expires_at, channel, question, engine, outcome, checks) VALUES (now(), 'publico', 'sin autorización', 'orientacion', 'orientacion', '{}')",
    ), { code: '23514' });
    await client.query('ROLLBACK TO invalid_trace');
    await client.query("INSERT INTO pg_temp.trace_access (actor_id, trace_id, action, result) VALUES ($1, $2, 'revisar', 'no_verificable')", [user, traceId]);
    await client.query('DELETE FROM pg_temp.consultation_trace WHERE id = $1', [traceId]);
    assert.deepEqual((await client.query('SELECT trace_id, result FROM pg_temp.trace_access')).rows, [{ trace_id: traceId, result: 'no_verificable' }]);
    await verifyTraceOperations(client, user);
    console.log('PASS: PostgreSQL verificó migraciones, permisos, métricas, consentimiento, filtros, dictámenes y paginación de accesos.');
  } finally {
    await client.query('ROLLBACK');
    await client.end();
  }
})().catch(reportError);
