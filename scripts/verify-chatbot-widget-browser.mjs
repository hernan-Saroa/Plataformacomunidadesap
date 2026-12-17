// Artefactos reales de Vite/federación, Chromium y un gateway efímero con datos ficticios.
// No conecta con servicios existentes ni usa cuentas reales.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';
import { build } from 'vite';
import react from '@vitejs/plugin-react-swc';
import federation from '@originjs/vite-plugin-federation';
import puppeteer from 'puppeteer';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appRoot = path.join(root, 'apps/mfe-chatbot');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'esap-chatbot-widget-'));
const configFile = path.join(appRoot, `.chatbot-browser-${randomUUID()}.mjs`);
const entryFile = path.join(appRoot, `.chatbot-browser-${randomUUID()}.tsx`);
const output = path.join(temporary, 'dist');
let browser, server, crossGateway;
let laborChat;
const date = '2026-10-22T12:00:00Z';
const rows = new Map();
const requests = [];
let creates = 0;
let failNextSend = false;
let rejectSession = false;
let refreshes = 0;
let firstTimeAccount = false;
function conversation(id, title) {
  return { id, titulo: title, contexto: 'general', puedeEscribir: true, createdAt: date, updatedAt: date,
    mensajes: [{ id: `welcome-${id}`, conversacionId: id, rol: 'assistant', contenido: `Consulta **Viáticos**. ${'texto'.repeat(200)}`, createdAt: date }] };
}
rows.set('first', conversation('first', 'Primera consulta'));
rows.set('second', conversation('second', 'Segunda consulta'));

try {
  const source = await fs.readFile(path.join(appRoot, 'vite.config.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext } }).outputText;
  await fs.writeFile(configFile, `const __dirname=${JSON.stringify(appRoot)};\n${compiled}`);
  const { default: config } = await import(pathToFileURL(configFile).href);
  await build({ ...config, configFile: false, logLevel: 'warn', build: { ...config.build, outDir: path.join(output, 'remotes/mfe-chatbot') } });
  console.log('PASS: build de producción del remoto.');

  await fs.writeFile(entryFile, `import React from 'react'; import {createRoot} from 'react-dom/client';
import {GlobalChatbotProvider,ChatbotFullPageScope} from '../shell/src/components/chatbot/GlobalChatbotProvider';
import '../shell/src/index.css';
const isPublic = new URLSearchParams(location.search).has('public');
const isFull = new URLSearchParams(location.search).has('full');
const gateway = new URLSearchParams(location.search).get('gateway') || '/services';
const FullChat = React.lazy(()=>import('chatbot/Module'));
function Fixture(){
  const [logged,setLogged]=React.useState(!isPublic),[full,setFull]=React.useState(isFull),[module,setModule]=React.useState('Portal');
  window.fixtureActions={login:()=>setLogged(value=>!value),navigate:()=>setModule(value=>value==='Portal'?'RUND':'Portal'),full:setFull};
  return <GlobalChatbotProvider apiBaseUrl={gateway} user={logged?{id:'synthetic',name:'Usuario ficticio',email:'synthetic@example.invalid'}:undefined}>
    {full ? <ChatbotFullPageScope><React.Suspense fallback={<p>Cargando</p>}><FullChat apiBaseUrl={gateway}/></React.Suspense></ChatbotFullPageScope> :
    <><header style={{position:'fixed',inset:'0 0 auto',height:64,zIndex:101,background:'white'}}>Barra superior de la aplicación · {module} · {logged?'Cuenta activa':'Visitante'}</header><main style={{minHeight:2200,padding:80}}><input aria-label="Formulario principal"/><button onClick={()=>{window.otherAction=true;}}>Otra acción</button><p>Vista de prueba</p></main></>}
  </GlobalChatbotProvider>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);`);
  await build({ root: appRoot, configFile: false, logLevel: 'warn', plugins: [react(), federation({ name: 'chatbot_widget_verification',
    remotes: { chatbot: '/remotes/mfe-chatbot/assets/remoteEntry.js' }, shared: ['react', 'react-dom', 'react-router-dom'] })],
    build: { target: 'esnext', outDir: output, emptyOutDir: false, rollupOptions: { input: entryFile, output: { entryFileNames: 'host.js' } } } });
  const files = await fs.readdir(path.join(output, 'assets'));
  const styles = files.filter((name) => name.endsWith('.css')).map((name) => `<link rel="stylesheet" href="/assets/${name}">`).join('');
  await fs.writeFile(path.join(output, 'index.html'), `<!doctype html><html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1">${styles}</head><body><div id="root"></div><script type="module" src="/host.js"></script></body></html>`);

  server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://fixture.invalid');
    if (url.pathname === '/docs/constancias') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end('<main>Código: GH-FO-002<br>Versión: 1<br>Solicitud de Constancias Laborales</main>');
    }
    if (url.pathname.startsWith('/services/')) {
      requests.push({ url: url.pathname, method: req.method, cookie: req.headers.cookie });
      res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store');
      const send = (body, status = 200) => { res.statusCode = status; res.end(JSON.stringify(body)); };
      if (url.pathname.endsWith('/public/config')) return send({ activo: true });
      let raw = ''; for await (const part of req) raw += part;
      const body = raw ? JSON.parse(raw) : {};
      if (url.pathname === '/services/auth/api/v1/refresh') {
        refreshes++;
        if (rejectSession) return send({ message: 'Synthetic rejected session' }, 401);
        res.setHeader('Set-Cookie', 'esap_access_token=synthetic-renewed; HttpOnly; SameSite=Lax; Path=/');
        return send({});
      }
      if (url.pathname.includes('/chat/') && (rejectSession || req.headers.cookie?.includes('synthetic-expired'))) return send({ message: 'Synthetic rejected session' }, 401);
      if (url.pathname.endsWith('/public/consultas') && req.method === 'POST') {
        if (laborChat) return send({ ...await laborChat.consultar(body.contenido, body.historial), tokenValoracion: 'fixture' });
        if(failNextSend){failNextSend=false;return send({message:'Synthetic unavailable service'},503);}
        return send({ respuesta: `Orientación pública. ${'texto'.repeat(200)}` });
      }
      if (url.pathname.endsWith('/chat/acceso')) return send({ puedeVerTodas: false });
      if (url.pathname.endsWith('/chat/conversaciones')) {
        if (req.method === 'GET') return send([...rows.values()]);
        if (req.method === 'POST') { const created = conversation(`new-${++creates}`, 'Nueva consulta'); if(firstTimeAccount)created.mensajes=[]; rows.set(created.id, created); return send(created, 201); }
      }
      const match = url.pathname.match(/\/chat\/conversaciones\/([^/]+)(\/mensajes)?$/);
      if (match && rows.has(match[1])) {
        const row = rows.get(match[1]);
        if (req.method === 'GET') return send(row);
        if (req.method === 'POST' && match[2]) {
          if (failNextSend) { failNextSend = false; return send({ message: 'Synthetic service failure' }, 503); }
          const userMessage = { id: randomUUID(), conversacionId: row.id, rol: 'user', contenido: body.contenido, createdAt: date };
          const botMessage = { ...userMessage, id: randomUUID(), rol: 'assistant', contenido: 'Respuesta confirmada del gateway ficticio.' };
          row.mensajes.push(userMessage, botMessage);
          return send({ userMessage, botMessage });
        }
      }
      return send({ message: 'Unexpected fixture request' }, 404);
    }
    try {
      const target = path.resolve(output, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
      if (!target.startsWith(path.resolve(output) + path.sep)) throw new Error('Invalid path');
      const content = await fs.readFile(target);
      res.setHeader('Content-Type', target.endsWith('.js') ? 'application/javascript' : target.endsWith('.css') ? 'text/css' : 'text/html');
      res.end(content);
    } catch { res.statusCode = 404; res.end(); }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  // Gateway ficticio en otro puerto: CORS y cookie reales, con prefijo propio.
  crossGateway = http.createServer((req, res) => {
    if (!req.url.startsWith('/custom-prefix/')) { res.statusCode=404;res.end();return; }
    res.setHeader('Access-Control-Allow-Origin', origin);res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if(req.method==='OPTIONS'){res.statusCode=204;res.end();return;}
    const upstream=http.request(origin+req.url.replace(/^\/custom-prefix\//,'/services/'),{method:req.method,headers:req.headers}, response=>{
      res.writeHead(response.statusCode,response.headers);response.pipe(res);
    });
    upstream.on('error',()=>{res.statusCode=502;res.end();});req.pipe(upstream);
  });
  await new Promise(resolve=>crossGateway.listen(0,'127.0.0.1',resolve));
  const crossOrigin=`http://127.0.0.1:${crossGateway.address().port}`;
  const screenshots = path.join(root, '.local/chatbot-responsive-preview');
  await fs.mkdir(screenshots, { recursive: true });
  browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on('request', (request) => [origin,crossOrigin].includes(new URL(request.url()).origin) ? request.continue() : request.abort());
  await page.setCookie({ name: 'esap_access_token', value: 'synthetic-cookie', url: origin, httpOnly: true, sameSite: 'Lax' });
  const click = async (label) => {
    await page.waitForFunction((text) => [...document.querySelectorAll('button')].some((button) => (button.getAttribute('aria-label') || button.textContent.trim()) === text && button.getClientRects().length && !button.disabled), {}, label);
    await page.evaluate((text) => [...document.querySelectorAll('button')].find((button) => (button.getAttribute('aria-label') || button.textContent.trim()) === text && button.getClientRects().length && !button.disabled).click(), label);
  };
  const inputSelector = 'textarea[aria-label="Mensaje para el asistente"]';
  const capturePanel = async name => {
    const panel = await page.$('.esap-chatbot-widget__panel[aria-hidden="false"]');
    await panel.evaluate(async element => {
      await document.fonts.ready;
      await Promise.all(element.getAnimations({ subtree: true })
        .filter(animation => animation.effect.getTiming().iterations !== Infinity)
        .map(animation => animation.finished.catch(() => {})));
    });
    const clip = await panel.boundingBox();
    await page.screenshot({ path: path.join(screenshots, name + '.png'), clip, captureBeyondViewport: false });
  };
  const filterSelector = 'input[aria-label="Filtrar procesos por nombre o tema"]';
  const ready = (selector=inputSelector) => page.waitForFunction(selector=>{const input=document.querySelector(selector);return input&&!input.disabled;},{},selector);
  const fill = async(text,selector=inputSelector)=>{await page.focus(selector);await page.keyboard.down('Control');await page.keyboard.press('A');await page.keyboard.up('Control');await page.keyboard.press('Backspace');await page.type(selector,text);};
  const checkBounds = async (selector=inputSelector) => {
    await page.waitForFunction(() => {
      const panel = document.querySelector('.esap-chatbot-widget__panel[aria-hidden="false"]');
      return panel && Number(getComputedStyle(panel).getPropertyValue('--chatbot-panel-fold')) === 0;
    });
    const sizes=await page.evaluate(field=>{
      const rect=element=>{const r=element.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
      const dialog=document.querySelector('[role=dialog]'),input=document.querySelector(field),messages=document.querySelector('.esap-chatbot-temporary__messages');
      const controls=[...dialog.querySelectorAll('.esap-chatbot-widget__actions button'),input,dialog.querySelector('button[type=submit]')];
      return{panel:rect(dialog),controls:controls.map(rect),width:innerWidth,height:innerHeight,overflow:messages.scrollWidth-messages.clientWidth,messagesHeight:messages.clientHeight,
        reachable:controls.every(control=>{const r=control.getBoundingClientRect();return control.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));})};
    },selector);
    for(const rect of [sizes.panel,...sizes.controls])assert(rect.width>0&&rect.height>0&&rect.left>=-1&&rect.top>=-1&&rect.right<=sizes.width+1&&rect.bottom<=sizes.height+1,JSON.stringify(sizes));
    assert(sizes.overflow<=1&&sizes.messagesHeight>0&&sizes.reachable,JSON.stringify(sizes));
    assert.equal(await page.$eval('.esap-chatbot-widget__header h2',title=>getComputedStyle(title).fontSize),'13px');
    assert.equal(await page.$('button[aria-label="Historial"]'),null);
    assert(!(await page.evaluate(()=>[...document.querySelectorAll('button')].some(button=>/Iniciar sesión|Reconectar asistente|Historial/.test(button.textContent)))));
  };
  for(const viewport of [{width:1440,height:900},{width:1333,height:600},{width:1366,height:570},{width:1024,height:500},{width:800,height:450},{width:390,height:844},{width:320,height:568},{width:280,height:500},{width:844,height:390},{width:390,height:300}]){
    await page.setViewport(viewport);await page.goto(origin);await click('Asistente ESAP');await ready();await checkBounds();
    await page.screenshot({path:path.join(screenshots,'transient-'+viewport.width+'x'+viewport.height+'.png')});
    if (viewport.width === 1440) await capturePanel('menu-desktop');
    const processButtons = 'nav[aria-label="Procesos institucionales"] button[data-process]';
    assert.equal(await page.$$eval(processButtons, buttons => buttons.length), 17);
    assert(await page.$eval(processButtons, button => {
      const rect = button.getBoundingClientRect();
      return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    }));
    await page.focus(processButtons);
    await page.keyboard.press('Enter');
    await page.waitForSelector('[aria-label="Preguntas frecuentes"]', { visible: true });
    assert.equal(await page.evaluate(() => document.activeElement?.textContent.trim()), 'Adquisición de Bienes y Servicios');
    await checkBounds();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.equal(await page.$eval(inputSelector, input => input.value), '¿Dónde consulto el Manual de Contratación de la ESAP?');
    if (viewport.width === 390 && viewport.height === 844) await capturePanel('faq-mobile');
    await click('Volver al menú');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent.trim()), 'Adquisición de Bienes y Servicios');
    await fill('viaticos', filterSelector);
    assert.deepEqual(await page.$$eval(processButtons, buttons => buttons.map(button => button.textContent.trim())), ['Gestión Financiera']);
    await checkBounds();
    await page.keyboard.press('Escape');
    assert.equal(await page.$eval(filterSelector, input => input.value), '');
    assert.equal(await page.$$eval(processButtons, buttons => buttons.length), 17);
    await fill('Borrador conservado');await click('Ampliar chat');await checkBounds();await click('Restaurar tamaño del chat');
    assert.equal(await page.$eval(inputSelector,input=>input.value),'Borrador conservado');
    await page.focus(inputSelector);await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement?.textContent.trim()),'Asistente ESAP');
    await click('Asistente ESAP');assert.equal(await page.$eval(inputSelector,input=>input.value),'Borrador conservado');
  }
  console.log('PASS: diez tamaños, filtro de procesos, menú y FAQ por teclado, ampliar/restaurar y minimizar sin perder el borrador.');
  await page.setViewport({width:390,height:600});
  rejectSession=true; // Las rutas privadas rechazan la sesión; la consulta general sigue funcionando.
  await fill('Pregunta sin inicio de sesión');await click('Enviar');await ready();
  assert(await page.$eval('[role=log]',log=>log.textContent.includes('Orientación pública.')));
  assert.equal(await page.$('.esap-chatbot-temporary__followup'), null);
  await fill('Requisitos');
  await click('Enviar');
  await page.waitForFunction(() => [...document.querySelectorAll('[role=log] article')]
    .filter(article => article.textContent.includes('Orientación pública.')).length === 2);
  await click('Volver al menú');
  await click('Ver conversación');
  await fill('Mantener al navegar');
  for(const action of ['login','navigate','login']){
    await page.evaluate(action=>window.fixtureActions[action](),action);
    assert.equal(await page.$eval(inputSelector,input=>input.value),'Mantener al navegar');
    assert(await page.$eval('[role=log]',log=>log.textContent.includes('Pregunta sin inicio de sesión')));
  }
  await page.evaluate(()=>window.fixtureActions.full(true));
  const fullInput = `.esap-chatbot-temporary--page ${inputSelector}`;
  await ready(fullInput);
  assert.equal(await page.$eval(fullInput,input=>input.value),'Mantener al navegar');
  assert(await page.$eval('.esap-chatbot-temporary--page [role=log]',log=>log.textContent.includes('Pregunta sin inicio de sesión')));
  assert.equal(await page.$$eval('.esap-chatbot-widget',widgets=>widgets.filter(widget=>widget.getClientRects().length).length),0);
  await fill('Borrador de vista completa',fullInput);
  await page.evaluate(()=>window.fixtureActions.full(false));await page.waitForSelector('[role=dialog]',{visible:true});
  assert.equal(await page.$eval(inputSelector,input=>input.value),'Borrador de vista completa');
  console.log('PASS: conversación y borrador sobreviven a inicio/cierre de sesión, navegación y vista completa compartida.');

  await click('Volver al menú');
  await fill('viaticos', filterSelector);
  await page.evaluate(() => window.fixtureActions.full(true));
  await ready(fullInput);
  const fullFilter = `.esap-chatbot-temporary--page ${filterSelector}`;
  assert.equal(await page.$eval(fullFilter, input => input.value), 'viaticos');
  await click('Nueva conversación');
  assert.equal(await page.$eval(fullFilter, input => input.value), '');
  await page.evaluate(() => window.fixtureActions.full(false));
  await page.waitForSelector('[role=dialog]', { visible: true });
  assert.equal(await page.$eval(filterSelector, input => input.value), '');
  console.log('PASS: el filtro se conserva al cambiar de vista y se limpia en ambas con una nueva conversación.');

  await page.reload();await click('Asistente ESAP');await ready();
  assert.equal(await page.$eval(inputSelector,input=>input.value),'');
  assert.equal(await page.$('[role=log]'), null);
  assert(await page.$eval('.esap-chatbot-guide__welcome', welcome => welcome.textContent.includes('¡Hola! Soy el asistente virtual de la ESAP')));
  await page.evaluate(()=>{window.sessionStorage.setItem('fixture','test');window.sessionStorage.removeItem('fixture');});
  failNextSend=true;
  await fill('Consulta conservada tras error');await click('Enviar');await page.waitForSelector('[role=alert]');await ready();
  assert.equal(await page.$eval(inputSelector,input=>input.value),'Consulta conservada tras error');
  await click('Enviar');await ready();await page.waitForSelector('.esap-chatbot-temporary__answer');
  await click('Nueva conversación');
  assert.equal(await page.$('.esap-chatbot-temporary__answer'),null);
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),'Mensaje para el asistente');
  await fill('Dato temporal para recarga');await click('Enviar');await ready();
  assert(await page.evaluate(()=>![localStorage,sessionStorage].some(storage=>Object.values(storage).some(value=>String(value).includes('Dato temporal para recarga')))));
  console.log('PASS: recarga completa reinicia el chat, no usa Storage, recupera fallos sin respuesta falsa y permite nueva conversación.');

  await page.goto(origin+'/?gateway='+encodeURIComponent(crossOrigin+'/custom-prefix/'));await click('Asistente ESAP');await ready();
  await fill('Consulta mediante gateway separado');await click('Enviar');await ready();
  assert(await page.$eval('[role=log]',log=>log.textContent.includes('Orientación pública.')));
  const consultations=requests.filter(request=>request.url.endsWith('/public/consultas'));
  assert(consultations.length>=4);assert(consultations.every(request=>!request.cookie));
  assert.equal(requests.filter(request=>request.url.includes('/chat/')||request.url.endsWith('/refresh')).length,0);
  assert.equal(creates,0);assert.equal(refreshes,0);
  assert.deepEqual(errors,[]);
  console.log('PASS: gateway separado y prefijo propio, consultas sin cookies, cero llamadas a historial/permisos/refresh y cero conversaciones persistidas.');

  // Con el servicio compilado, prueba la conversación real sin SQL, correo ni llamadas externas.
  if (process.argv.includes('--verify-labor')) {
    const { PublicChatService } = await import('../backend/chatbot-service/dist/modules/chat/public-chat.service.js');
    const { KnowledgeAnswerService } = await import('../backend/chatbot-service/dist/modules/knowledge/knowledge-answer.service.js');
    const { DocumentReaderService } = await import('../backend/chatbot-service/dist/modules/knowledge/document-reader.service.js');
    const env = { CHATBOT_AI_ENABLED: 'true', CHATBOT_ISOLUCION_FETCH_DOCUMENTS: 'true',
      CHATBOT_ISOLUCION_DOCUMENT_BASE_URL: origin, CHATBOT_ISOLUCION_DOCUMENT_PATHS: '/docs/' };
    const config = { get: key => env[key] };
    const source = { isPublicSearchEnabled: () => true, isSearchEnabled: () => true,
      search: async (query, audience) => query === 'GH-FO-002' && audience === 'public'
        ? [{ id: 'fixture', codigo: query, titulo: 'Solicitud de Constancias Laborales', version: '1',
          extracto: '', url: origin + '/docs/constancias' }] : [] };
    const knowledge = new KnowledgeAnswerService(config, source, new DocumentReaderService(config), {});
    laborChat = new PublicChatService({ query: async () => [{ is_active: true }] }, {}, knowledge);
    await click('Nueva conversación');
    await page.setViewport({ width: 480, height: 720 });
    const processes = await page.$$eval('button[data-process]', buttons => buttons.map(button => button.textContent.trim()));
    let checked = 0;
    for (const processName of processes) {
      await click(processName);
      const questions = await page.$$eval('[aria-label="Preguntas frecuentes"] button', items => items.map(item => item.textContent.trim()));
      for (const question of questions) {
        const count = requests.length;
        await click(question);
        assert.equal(await page.$eval(inputSelector, field => field.value), question);
        assert.equal(requests.length, count);
        await click('Enviar');
        await page.waitForFunction(n => document.querySelectorAll('[role=log] article').length === n, {}, ++checked);
        const answer = await page.$eval('[role=log] article:last-child .esap-chatbot-temporary__answer', el => el.textContent);
        assert.doesNotMatch(answer, /Indícame el módulo|Puedo orientarte sobre los módulos|No encontré información verificada/, question);
        assert.equal(answer.includes('Validar y Generar Certificado'), question.includes('certificado laboral'), question);
        assert.equal(await page.$$eval('.esap-chatbot-temporary__followup button', items => items.length),
          question.includes('certificado laboral') ? 4 : 0, question);
        await click('Volver al menú');
        await click(processName);
      }
      await click('Volver al menú');
    }
    assert.equal(checked, 35);
    console.log('PASS: 35 preguntas de 17 procesos con el servicio compilado, sin arrastrar el trámite anterior.');
    await click('Nueva conversación');
    await page.setViewport({ width: 280, height: 500 });
    await click('Gestión del Talento Humano');
    await fill('Mi borrador');
    await click('¿Cómo solicito un certificado laboral?');
    await checkBounds();
    await click('Recuperar mi borrador');
    assert.equal(await page.$eval(inputSelector, field => field.value), 'Mi borrador');
    await fill('');
    await page.setViewport({ width: 480, height: 720 });
    const explanations = new Set();
    for (const [index, [question, expected]] of [
      ['¿Cómo solicito un certificado laboral?', 'Validar y Generar Certificado'],
      ['Requisitos', 'correo registrado en la ESAP'], ['Soportes', 'No necesitas adjuntar archivos'],
      ['No entendí', 'No necesitas adjuntar archivos'], ['En otras palabras', 'No necesitas adjuntar archivos'],
      ['Plazos', 'descargar el PDF'], ['Fuente', 'formato de Isolución'],
      ['Requisitos, por favor', 'correo registrado en la ESAP'],
      ['¿Qué archivos debo adjuntar?', 'No necesitas adjuntar archivos'],
      ['¿Cuál es el soporte documental?', 'formato de Isolución'],
    ].entries()) {
      if (index === 1) {
        await click('Fuente');
        assert.equal(await page.$eval(inputSelector, field => field.value), 'Fuente');
      }
      if (index === 0 || ['Requisitos', 'Soportes', 'Plazos', 'Fuente'].includes(question)) await click(question);
      else await fill(question);
      assert.equal(await page.$eval(inputSelector, input => input.value), question);
      await click('Enviar');
      await page.waitForFunction((text, count) => document.querySelectorAll('[role=log] article').length === count
        && document.querySelector('[role=log] article:last-child')?.textContent.includes(text),
        { timeout: 5000 }, expected, index + 1);
      const responseText = await page.$eval('[role=log] article:last-child .esap-chatbot-temporary__answer', el => el.textContent);
      const answered = [null, 'Requisitos', 'Soportes', 'Soportes', 'Soportes', 'Plazos', 'Fuente', 'Requisitos', 'Soportes', 'Fuente'][index];
      assert.deepEqual(await page.$$eval('.esap-chatbot-temporary__followup button', items => items.map(item => item.textContent)),
        ['Requisitos', 'Soportes', 'Plazos', 'Fuente'].filter(label => label !== answered), question);
      if (index >= 2 && index <= 4) {
        assert(!explanations.has(responseText), 'Cada aclaración de soportes debe usar una explicación diferente');
        explanations.add(responseText);
      }
      await checkBounds();
      const visible = await page.$eval('[role=log] article:last-child', article => {
        const view = article.closest('[role=region]').getBoundingClientRect();
        const answer = article.querySelector('.esap-chatbot-temporary__answer').getBoundingClientRect();
        return answer.top >= view.top - 1 && answer.top + 35 < view.bottom;
      });
      assert(visible, 'Debe ser visible el inicio de la respuesta a ' + question);
      const links = await page.$$eval('[role=log] article:last-child a', items => items.map(item => item.href));
      assert.deepEqual(links, [origin + '/solicitar-certificado-laboral', origin + '/docs/constancias']);
      await capturePanel('labor-' + index);
    }
    await page.setViewport({ width: 390, height: 844 });
    await fill('¿Me puedes dar');
    const measure = () => page.$eval(inputSelector, field => field.getBoundingClientRect().height);
    const oneLine = await measure();
    await page.keyboard.down('Shift'); await page.keyboard.press('Enter'); await page.keyboard.up('Shift');
    await page.keyboard.type('los requisitos, por favor?');
    assert((await measure()) > oneLine);
    assert.equal(await page.$$eval('[role=log] article',items => items.length), 10);
    await checkBounds();
    await capturePanel('composer-mobile');
    assert(await page.$eval('[role=log] article:last-child', article => {
      const viewport = article.closest('[role=region]');
      return article.getBoundingClientRect().top - viewport.getBoundingClientRect().top <= 14
        || viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 2;
    }), 'Mantener el último turno al cambiar el ancho y crecer el cuadro de texto');
    await page.focus(inputSelector);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('[role=log] article').length === 11);
    assert((await page.$eval('[role=log] article:last-child', el => el.textContent)).includes('correo registrado'));
    assert.equal(await page.$eval(inputSelector, field => field.value), '');
    assert.equal(await measure(), oneLine);
    await fill('¿Qué archivos debo adjuntar?');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('[role=log] article').length === 12);
    assert((await page.$eval('[role=log] article:last-child', el => el.textContent)).includes('No necesitas adjuntar'));
    await capturePanel('conversation-mobile');
    const position = await page.$eval('[role=log] article:last-child', article => {
      const viewport = article.closest('[role=region]');
      return { gap: article.getBoundingClientRect().top - viewport.getBoundingClientRect().top,
        remaining: viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop };
    });
    assert(position.gap <= 14 || position.remaining < 2, JSON.stringify(position));
    await page.$eval('[role=region]', region => { region.scrollTop = 0; });
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await click('Ampliar chat');
    await checkBounds();
    assert.equal(await page.$eval('[role=region]', region => region.scrollTop), 0, 'Conservar la lectura de mensajes anteriores');
    await click('Restaurar tamaño del chat');
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    for (const [width, height] of [[280, 500], [390, 300], [844, 390], [390, 844]]) {
      await page.setViewport({ width, height });
      await page.focus(inputSelector);
      await page.keyboard.sendCharacter('A'.repeat(2000));
      assert.equal(await page.$eval(inputSelector, field => field.value.length), 2000);
      await checkBounds();
      assert(await page.$eval('.esap-chatbot-temporary__question-form', form => form.scrollWidth <= form.clientWidth + 1));
      await page.click('.esap-chatbot-audit-notice summary');
      await checkBounds();
      await page.click('.esap-chatbot-audit-notice summary');
      await fill('');
    }
    assert.equal(await page.$eval('article:last-child .esap-chatbot-temporary__answer', el => getComputedStyle(el).animationName), 'none');
    console.log('PASS: varias líneas, Enter, 2000 caracteres, privacidad y movimiento reducido.');
    await click('Nueva conversación');
    let turns = 0;
    for (const [question, expected] of [
      ['hola, necesito un certificado porfa', /¿Necesitas/],
      ['el laboral', /Solicitar Certificado/],
      ['y q necesito para eso?', /correo registrado/],
      ['¿toca subir algo?', /No necesitas adjuntar/],
      ['no entendí, porfa', /No necesitas adjuntar/],
      ['¿qué necesito y cuánto tarda?', /correo registrado[\s\S]*descargar el PDF/],
      ['no me ha llegado el codigo', /Reenviar Código/],
      ['no tengo acceso a ese correo', /Talento Humano/],
      ['me puedes pasar el link de Isolución porfa', /Abrir documento en Isolución/],
      ['¿Y para los viáticos?', /Viáticos/],
      ['legalizarla', /Enviar a revisión/],
      ['y para los títulos, ¿cómo verifico mi diploma?', /Verificación de títulos/],
      ['se me olvidó la contraseña', /recuperación/],
      ['cómo puedo radicar una pqrs por favor', /PQRSD de la ESAP/],
    ]) {
      await fill(question);
      await page.keyboard.press('Enter');
      await page.waitForFunction(n => document.querySelectorAll('[role=log] article').length === n, {timeout:5000}, ++turns);
      const text = await page.$eval('[role=log] article:last-child .esap-chatbot-temporary__answer', node => node.textContent);
      assert.match(text, expected, question + ' → ' + text);
      if (turns >= 10) assert(!text.includes('certificado laboral'), question);
    }
    await checkBounds();
    console.log('PASS: 14 turnos escritos, sin preguntas del menú ni burbujas, con aclaraciones y cambios de trámite.');
    await click('Nueva conversación');
    let count = 0;
    for (const [question, expected] of [
      ['¿Cuánto tiempo es válido el certificado laboral?', /vigencia del certificado/],
      ['¿Y para pensión?', /fines de pensión/],
      ['¿Cómo solicito un certificado laboral?', /Solicitar Certificado/],
      ['¿Y cómo los legalizo?', /¿Te refieres a legalizar/],
      ['Ya tengo una comisión', /Legalización de Gastos/],
    ]) {
      await fill(question);
      await page.keyboard.press('Enter');
      await page.waitForFunction(n => document.querySelectorAll('[role=log] article').length === n, {timeout:5000}, ++count);
      const answer = await page.$eval('[role=log] article:last-child .esap-chatbot-temporary__answer', node => node.textContent);
      assert.match(answer, expected, question);
      if (count !== 3) {
        assert.doesNotMatch(answer, /Solicitar certificado laboral|código QR|descargar el PDF/);
        assert.equal(await page.$('.esap-chatbot-temporary__followup'), null);
      }
    }
    console.log('PASS: vigencia, pensión y cambio a una comisión sin sugerencias de otro trámite.');
    knowledge.onModuleDestroy();
    assert.deepEqual(errors, []);
    console.log('PASS: certificado laboral, siete seguimientos, dos aclaraciones y enlaces de formulario e Isolución con datos simulados.');
  }
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (crossGateway) await new Promise((resolve) => crossGateway.close(resolve));
  await fs.unlink(configFile).catch(() => {}); await fs.unlink(entryFile).catch(() => {});
  if (!path.resolve(temporary).startsWith(path.resolve(os.tmpdir()) + path.sep)) throw new Error('Unsafe cleanup path');
  await fs.rm(temporary, { recursive: true, force: true });
}
