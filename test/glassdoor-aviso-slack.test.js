'use strict';
// Al marcar una Glassdoor review como solicitada, el canal que sigue ese
// proceso tiene que enterarse. Se puede marcar de dos formas —el botón de la
// fila y el modal—, así que el texto se arma en un solo lugar.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

// ─── El texto del aviso ───────────────────────────────────────────────────────
const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','glassdoor.js']);
function sembrar(fichas){
  ctx.__fixture=fichas;
  vm.runInContext('cachePersonasRaw=__fixture',ctx);
}
const ev=(nombre,fecha)=>({Evento:`📝 Review Glassdoor — ${nombre}`,Tipo:'Glassdoor',Fecha:fecha});
const dev=(nombre,extra={})=>({id:'p-'+nombre,fields:{Nombre:nombre,'Rol en empresa':'Engineer',
  'Fecha de ingreso':'2024-01-01',...extra}});

test('dice quién es, su TEM y las dos fechas',()=>{
  sembrar([dev('Ana Perez',{Manager:'Juan Diaz'})]);
  const t=ctx.textoSlackGlassdoorSolicitada(ev('Ana Perez','2026-12-01'),'2026-12-14');
  assert.match(t,/Glassdoor review solicitada/);
  assert.match(t,/Ana Perez/);
  assert.match(t,/TEM: Juan Diaz/);
  assert.match(t,/Solicitada el 14 de dic de 2026/);
  assert.match(t,/estaba prevista para el 01 de dic de 2026/);
});

test('sin TEM cargado no deja un "TEM:" colgando',()=>{
  sembrar([dev('Ana Perez')]);
  const t=ctx.textoSlackGlassdoorSolicitada(ev('Ana Perez','2026-12-01'),'2026-12-14');
  assert.doesNotMatch(t,/TEM:/);
  assert.match(t,/Ana Perez/);
});

test('sin fecha prevista no inventa una',()=>{
  sembrar([dev('Ana Perez')]);
  const t=ctx.textoSlackGlassdoorSolicitada({Evento:'📝 Review Glassdoor — Ana Perez'},'2026-12-14');
  assert.match(t,/Solicitada el 14 de dic de 2026/);
  assert.doesNotMatch(t,/prevista/);
});

test('usa el mismo criterio de identidad que la pestaña',()=>{
  // Un acento de diferencia entre el evento y la ficha no puede dejar el aviso
  // sin TEM: es el mismo cruce que arreglamos en toda la sección.
  sembrar([dev('Jesús Figueroa',{Manager:'Juan Diaz'})]);
  const t=ctx.textoSlackGlassdoorSolicitada(ev('Jesus Figueroa','2026-12-01'),'2026-12-14');
  assert.match(t,/TEM: Juan Diaz/);
});

test('no revienta con un evento sin nada cargado',()=>{
  sembrar([]);
  const t=ctx.textoSlackGlassdoorSolicitada({},'2026-12-14');
  assert.match(t,/Glassdoor review solicitada/);
  assert.match(t,/Alguien/);
});

// ─── El canal en /api/slack ───────────────────────────────────────────────────
process.env.SESSION_SECRET='secreto-de-test';
const {signSession}=require('../api/_lib/session');
const handler=require('../api/slack');

function fakeRes(){
  const res={statusCode:200,body:null};
  res.status=function(c){this.statusCode=c;return this;};
  res.json=function(o){this.body=o;return this;};
  return res;
}
async function postSlack(body,env={}){
  const previo={...process.env};
  Object.assign(process.env,env);
  const enviados=[];
  const fetchOriginal=global.fetch;
  global.fetch=async(url,opts)=>{ enviados.push({url:String(url),body:JSON.parse(opts.body)}); return {ok:true}; };
  const res=fakeRes();
  try{
    await handler({method:'POST',
      headers:{authorization:'Bearer '+signSession({email:'ana@beon.tech',rol:'full'})},body},res);
  } finally {
    global.fetch=fetchOriginal;
    for(const k of Object.keys(env)) delete process.env[k];
    Object.assign(process.env,previo);
  }
  return {res,enviados};
}

test('el canal "glassdoor" usa su propia variable cuando está configurada',async()=>{
  const {res,enviados}=await postSlack({text:'review solicitada',canal:'glassdoor'},
    {SLACK_WEBHOOK:'https://hooks.slack.test/general',
     SLACK_WEBHOOK_GLASSDOOR:'https://hooks.slack.test/glassdoor'});
  assert.equal(res.statusCode,200);
  assert.equal(enviados.length,1);
  assert.equal(enviados[0].url,'https://hooks.slack.test/glassdoor');
  assert.equal(enviados[0].body.text,'review solicitada');
});

// El canal de Glassdoor es PRIVADO. El fallback al general existe para no
// perder un aviso, pero mandar a otro canal el contenido de uno privado es
// exactamente lo que no hay que hacer: son nombres de personas y su TEM.
test('sin esa variable NO se manda a ningún lado',async()=>{
  const {res,enviados}=await postSlack({text:'review solicitada de Ana Perez',canal:'glassdoor'},
    {SLACK_WEBHOOK:'https://hooks.slack.test/general'});
  assert.equal(enviados.length,0,'no tendría que haber salido ningún mensaje');
  assert.equal(res.statusCode,200);          // el Hub no falló: falta configurar algo
  assert.equal(res.body.skipped,true);
  assert.equal(res.body.motivo,'sin_webhook');
});

test('y se dice qué variable falta, para que no sea un silencio',async()=>{
  const {res}=await postSlack({text:'review solicitada',canal:'glassdoor'},
    {SLACK_WEBHOOK:'https://hooks.slack.test/general'});
  assert.equal(res.body.variable,'SLACK_WEBHOOK_GLASSDOOR');
});

test('tampoco se manda si no hay ningún webhook configurado',async()=>{
  const {res,enviados}=await postSlack({text:'review solicitada',canal:'glassdoor'},{});
  assert.equal(enviados.length,0);
  assert.equal(res.body.skipped,true);
});

test('la respuesta nunca incluye el valor de un webhook',async()=>{
  const {res}=await postSlack({text:'review solicitada',canal:'glassdoor'},
    {SLACK_WEBHOOK:'https://hooks.slack.test/general-secreto'});
  assert.doesNotMatch(JSON.stringify(res.body),/hooks\.slack\.test/);
});

test('el canal de feedback sigue funcionando igual que antes',async()=>{
  const {enviados}=await postSlack({text:'hola',canal:'feedback'},
    {SLACK_WEBHOOK:'https://hooks.slack.test/general',
     SLACK_WEBHOOK_FEEDBACK:'https://hooks.slack.test/feedback'});
  assert.equal(enviados[0].url,'https://hooks.slack.test/feedback');
  assert.equal(enviados[0].body.text,'hola');
});

// El canal lo manda el cliente. Con un objeto literal, "constructor" o
// "toString" devuelven algo heredado del prototipo y el server lo trataría
// como si fuera un webhook configurado.
test('un canal con nombre del prototipo cae en el general, no en algo heredado',async()=>{
  for(const canal of ['constructor','toString','__proto__','hasOwnProperty']){
    const {res,enviados}=await postSlack({text:'hola',canal},
      {SLACK_WEBHOOK:'https://hooks.slack.test/general'});
    assert.equal(res.statusCode,200,`"${canal}" tendría que responder 200`);
    assert.equal(enviados.length,1,`"${canal}" tendría que mandar un mensaje`);
    assert.equal(enviados[0].url,'https://hooks.slack.test/general',
      `"${canal}" tendría que ir al general`);
    assert.equal(enviados[0].body.text,'hola',
      `"${canal}" no tendría que agregarle un aviso de configuración: ${enviados[0].body.text}`);
  }
});
