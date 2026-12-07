import { Client } from 'pg';
import { DocenciaService } from './docencia.service';
import { AcumuladoService } from '../asignaciones/acumulado.service';

const { crearAsignatura, crearPeriodo, unico } = require('../../test/catalogo-qa.cjs');

// Sin una base configurada Jest lo informa como omitido. Con DB_NAME, cualquier
// fallo de conexión o de preparación hace fallar la suite.
const conBaseConfigurada = process.env.DB_NAME ? describe : describe.skip;
conBaseConfigurada('EFDS-1375: consumo por periodo sobre PostgreSQL', () => {
  let client: Client;
  let servicio: DocenciaService;
  let docente: string;
  let otroDocente: string;
  const grupos: string[] = [];
  const franjas: string[] = [];
  let primero: string;
  let todos: string[] = [];

  beforeAll(async () => {
    client = new Client({ host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 55432),
      user: process.env.DB_USER || 'postgres', password: process.env.DB_PASS || process.env.DB_PASSWORD,
      database: process.env.DB_NAME || 'esap_db', connectionTimeoutMillis: 3000 });
    await client.connect();
    await client.query('BEGIN');
    const persona = async (doc: string) => (await client.query(`INSERT INTO auth.personas
      (id_tercero,num_identificacion,tip_identificacion,nom_largo,nom_tercero,gen_tercero)
      VALUES ($1,$2,'CC','QA consumo periodo','QA consumo periodo','N') RETURNING id_person`,[Number(doc),doc])).rows[0].id_person;
    docente = await persona('9900137591');
    otroDocente = await persona('9900137592');
    const u = unico();
    const periodos: string[] = [];
    for (let i = 0; i < 2; i++) {
      periodos.push((await crearPeriodo(client,{anio:2097, semestre:i % 2 + 1,codigo:`Q${u.slice(-5)}${i}`})).idPeriodo);
    }
    periodos.push((await client.query(`INSERT INTO academic_work_plan.periodo_academico
      (codigo,anio,semestre,tipo,nombre,fecha_inicio,fecha_fin,estado)
      VALUES ($1,2097,NULL,'personalizado','Interperiodo QA','2097-07-01','2097-07-31','planeacion') RETURNING id`,
      [`Q${u.slice(-5)}I`])).rows[0].id);
    primero = periodos[0];
    todos = periodos;
    // Fila del RUND para el acumulado del portal (cátedra: tope 304 h).
    await client.query(`INSERT INTO academic_work_plan."Docente" ("personaId","territorialId","tipoVinculacion",dedicacion,"horasAsignables","updatedAt")
      VALUES ($1,'QA','Cátedra','Cátedra',0,NOW())`, [docente]);
    const asig = await crearAsignatura(client);
    for (const [i,periodo] of [periodos[0],periodos[0],periodos[1],periodos[2]].entries()) {
      const grupo = (await client.query(`INSERT INTO "academic-schedule".grupo
        (id_asignatura,id_periodo_academico,numero_grupo,estado,tipo_oferta,modalidad)
        VALUES ($1,$2,$3,'PROGRAMADO',$4,$5) RETURNING id_grupo`,
        [asig.idAsignatura,periodo,900+i,i===1?'creditos_virtual':'periodo_regular',i===1?'virtual':'presencial'])).rows[0].id_grupo;
      grupos.push(grupo);
      // La oferta virtual todavía no tiene horario. También debe consumir su periodo.
      if (i === 1) await client.query(`INSERT INTO "academic-schedule".asignacion_docente
        (id_grupo,id_docente) VALUES ($1,$2)`,[grupo,docente]);
      else franjas.push((await client.query(`INSERT INTO "academic-schedule".franja_horaria
        (id_grupo,dia_semana,hora_inicio,hora_fin,tipo_sesion,id_docente,estado)
        VALUES ($1,'LUNES','08:00','09:00','mediada_tecnologia',$2,'TOMADA') RETURNING id_franja`,
        [grupo,docente])).rows[0].id_franja);
    }
    servicio = new DocenciaService({query:async (sql: string,p: any[]) => (await client.query(sql,p)).rows} as any,
      {calcularImpacto:async () => ({horasImpacto:20,factorVinculacion:1,tipoExcepcion:'QA'})} as any);
  },30000);

  afterAll(async () => { if(client) {await client.query('ROLLBACK').catch(()=>{});await client.end();} });

  it('regular y virtual comparten cupo; otro semestre e interperiodo quedan separados', async () => {
    const global = await servicio.porGrupo(docente,'Cátedra',null);
    expect(global.reduce((sum,g)=>sum+g.horas,0)).toBe(80);
    const periodo = await servicio.porGrupo(docente,'Cátedra',null,undefined,undefined,primero);
    expect(periodo.map(g=>g.idGrupo).sort()).toEqual([grupos[0],grupos[1]].sort());
    expect(periodo.reduce((sum,g)=>sum+g.horas,0)).toBe(40);
    expect(await servicio.total(docente,'Cátedra',null,grupos[0])).toBe(20);
    expect(await servicio.total(docente,'Cátedra',null,grupos[2])).toBe(0);
    expect(await servicio.total(docente,'Cátedra',null,grupos[3])).toBe(0);
  });

  it('la toma de una franja y el horario virtual usan también el periodo de destino', async () => {
    expect(await servicio.total(otroDocente,'Cátedra',null,undefined,franjas[0])).toBe(20);
    expect(await servicio.total(docente,'Cátedra',null,grupos[1])).toBe(20);
  });

  it('retirar o reasignar libera solo la carga correspondiente, sin un total persistido obsoleto', async () => {
    await client.query('SAVEPOINT movimiento');
    try {
      await client.query(`UPDATE "academic-schedule".franja_horaria SET id_docente=$1 WHERE id_grupo=$2`,[otroDocente,grupos[0]]);
      const ver = async (id: string) => (await servicio.porGrupo(id,'Cátedra',null,undefined,undefined,primero)).reduce((s,g)=>s+g.horas,0);
      expect(await ver(docente)).toBe(20);
      expect(await ver(otroDocente)).toBe(20);
      await client.query(`DELETE FROM "academic-schedule".asignacion_docente WHERE id_grupo=$1`,[grupos[1]]);
      expect(await ver(docente)).toBe(0);
      expect(await ver(otroDocente)).toBe(20);
    } finally {await client.query('ROLLBACK TO SAVEPOINT movimiento');}
  });
  it('PORTAL: el acumulado por periodo es la misma cifra que valida el servidor, también tras reasignar', async () => {
    const acumulado = new AcumuladoService({ query: async (sql: string, p: any[]) => (await client.query(sql, p)).rows } as any, servicio);
    const porId = async () => new Map((await acumulado.consumo('9900137591', null)).porPeriodo.map((x) => [x.idPeriodo, x]));
    const delServidor = async (idPeriodo: string) =>
      (await servicio.porGrupo(docente, 'Cátedra', null, undefined, undefined, idPeriodo)).reduce((t, g) => t + g.horas, 0);
    let periodos = await porId();
    expect(periodos.size).toBe(3);
    // Regular + virtual del mismo semestre: un solo periodo, con sus dos ofertas.
    expect(periodos.get(primero)).toMatchObject({ horas: 40, tope: 304, disponible: 264, excedido: false });
    expect(periodos.get(primero)!.ofertas.map((o) => o.tipoOferta).sort()).toEqual(['creditos_virtual', 'periodo_regular']);
    // Otro semestre e interperiodo: independientes.
    expect(periodos.get(todos[1])!.horas).toBe(20);
    expect(periodos.get(todos[2])!.horas).toBe(20);
    for (const id of todos) expect(periodos.get(id)!.horas).toBe(await delServidor(id));
    await client.query('SAVEPOINT portal');
    try {
      await client.query(`UPDATE "academic-schedule".franja_horaria SET id_docente=$1 WHERE id_grupo=$2`, [otroDocente, grupos[0]]);
      periodos = await porId();
      expect(periodos.get(primero)!.horas).toBe(20);
      expect(periodos.get(primero)!.horas).toBe(await delServidor(primero));
      expect(periodos.get(todos[1])!.horas).toBe(20);
    } finally { await client.query('ROLLBACK TO SAVEPOINT portal'); }
  });
});
