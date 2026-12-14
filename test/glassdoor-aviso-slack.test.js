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
// respuestaSlack: lo que contesta chat.postMessage, que responde 200 aunque
// falle y pone el error adentro del cuerpo.
async function postSlack(body,env={},respuestaSlack={ok:true}){
  const previo={...process.env};
  Object.assign(process.env,env);
  const enviados=[];
  const fetchOriginal=global.fetch;
  global.fetch=async(url,opts)=>{
    enviados.push({url:String(url),body:JSON.parse(opts.body)});
    return {ok:true,json:async()=>respuestaSlack};
  };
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

test('y se dice qué variables faltan, para que no sea un silencio',async()=>{
  const {res}=await postSlack({text:'review solicitada',canal:'glassdoor'},
    {SLACK_WEBHOOK:'https://hooks.slack.test/general'});
  // Con nada configurado se nombran las dos del camino que se usa hoy, en vez
  // de mandar a adivinar cuál de las formas posibles falta.
  assert.match(res.body.variable,/SLACK_BOT_TOKEN/);
  assert.match(res.body.variable,/SLACK_GLASSDOOR_CHANNEL_ID/);
});

test('tampoco se manda si no hay nada configurado',async()=>{
  const {res,enviados}=await postSlack({text:'review solicitada',canal:'glassdoor'},{});
  assert.equal(enviados.length,0);
  assert.equal(res.body.skipped,true);
});

// ─── Bot token: la ruta para canales privados ─────────────────────────────────
// El desplegable de los Incoming Webhooks no ofrece el canal privado en este
// workspace, así que ese canal se postea con chat.postMessage nombrando el
// canal por su ID. El resto del Hub sigue con webhooks.
const BOT={SLACK_BOT_TOKEN:'xoxb-token-de-test',SLACK_GLASSDOOR_CHANNEL_ID:'C04GV4XH65T'};

test('con bot token postea por chat.postMessage al ID del canal',async()=>{
  const {res,enviados}=await postSlack({text:'review solicitada',canal:'glassdoor'},
    {...BOT,SLACK_WEBHOOK:'https://hooks.slack.test/general'});
  assert.equal(res.statusCode,200);
  assert.equal(enviados.length,1);
  assert.equal(enviados[0].url,'https://slack.com/api/chat.postMessage');
  assert.equal(enviados[0].body.channel,'C04GV4XH65T');
  assert.equal(enviados[0].body.text,'review solicitada');
});

test('el bot token tiene prioridad sobre el webhook del canal',async()=>{
  const {enviados}=await postSlack({text:'hola',canal:'glassdoor'},
    {...BOT,SLACK_WEBHOOK_GLASSDOOR:'https://hooks.slack.test/glassdoor'});
  assert.equal(enviados[0].url,'https://slack.com/api/chat.postMessage');
});

test('con el token pero sin el ID del canal, no se manda y se dice cuál falta',async()=>{
  const {res,enviados}=await postSlack({text:'hola',canal:'glassdoor'},
    {SLACK_BOT_TOKEN:'xoxb-token-de-test',SLACK_WEBHOOK:'https://hooks.slack.test/general'});
  assert.equal(enviados.length,0);
  assert.equal(res.body.skipped,true);
  assert.match(res.body.variable,/SLACK_GLASSDOOR_CHANNEL_ID/);
  assert.doesNotMatch(res.body.variable,/SLACK_BOT_TOKEN/);
});

test('con el ID pero sin token, idem al revés',async()=>{
  const {res}=await postSlack({text:'hola',canal:'glassdoor'},
    {SLACK_GLASSDOOR_CHANNEL_ID:'C04GV4XH65T',SLACK_WEBHOOK:'https://hooks.slack.test/general'});
  assert.equal(res.body.skipped,true);
  assert.match(res.body.variable,/SLACK_BOT_TOKEN/);
});

// chat.postMessage responde 200 aunque falle: el error viene adentro. Sin
// mirarlo, un token vencido o un bot fuera del canal se leerían como envío ok.
test('un rechazo de Slack no se lee como envío exitoso',async()=>{
  const {res}=await postSlack({text:'hola',canal:'glassdoor'},{...BOT},
    {ok:false,error:'not_in_channel'});
  assert.equal(res.statusCode,502);
  assert.match(res.body.error.message,/not_in_channel/);
});

test('el error que se devuelve nunca incluye el token',async()=>{
  const {res}=await postSlack({text:'hola',canal:'glassdoor'},{...BOT},
    {ok:false,error:'invalid_auth'});
  assert.doesNotMatch(JSON.stringify(res.body),/xoxb-/);
});

test('los otros canales siguen yendo por webhook, no por el bot',async()=>{
  const {enviados}=await postSlack({text:'nuevo ingreso'},
    {...BOT,SLACK_WEBHOOK:'https://hooks.slack.test/general'});
  assert.equal(enviados[0].url,'https://hooks.slack.test/general');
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
