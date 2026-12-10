'use strict';
// Los recordatorios de pedir la Glassdoor review no llegaban: no existía el
// cron. El Hub creaba el reminder en Eventos y el único mensaje a Slack salía
// al CREARLO, meses antes de la fecha en que había que pedirla.
const test=require('node:test');
const assert=require('node:assert/strict');

process.env.AIRTABLE_TOKEN='tok123';
process.env.AIRTABLE_BASE='appXXX';
process.env.SLACK_WEBHOOK='https://hooks.slack.test/webhook';
delete process.env.CRON_SECRET;

const handler=require('../api/cron-glassdoor-recordatorio');
const {reviewsParaAvisar,mensajeSlack,nombreDeEvento,esEngineerEnLaEmpresa}=handler;

const HOY='2026-12-10';
const ev=(id,nombre,fecha,extra={})=>({id,fields:{Evento:`📝 Review Glassdoor — ${nombre}`,
  Tipo:'Glassdoor',Fecha:fecha,Estado:'Pendiente',...extra}});
const dev=(nombre,extra={})=>({id:'p-'+nombre,fields:{Nombre:nombre,
  'Rol en empresa':'Engineer','Fecha de ingreso':'2025-01-01',...extra}});

function fakeRes(){
  const res={statusCode:200,body:null};
  res.status=function(c){this.statusCode=c;return this;};
  res.json=function(o){this.body=o;return this;};
  return res;
}
function mockFetch({eventos=[],personas=[]}={}){
  const calls=[];
  return {calls,fetchImpl:async(url,opts)=>{
    const u=String(url);
    calls.push({url:u,body:opts&&opts.body?JSON.parse(opts.body):null});
    if(u.includes('/Eventos')) return {ok:true,json:async()=>({records:eventos})};
    if(u.includes('/Personas')) return {ok:true,json:async()=>({records:personas})};
    if(u.includes('hooks.slack.test')) return {ok:true,json:async()=>({})};
    throw new Error('fetch inesperado: '+u);
  }};
}
async function correr(datos,hoy=new Date(2026,11,10)){
  const {calls,fetchImpl}=mockFetch(datos);
  const original=global.fetch;
  global.fetch=fetchImpl;
  try{
    const res=fakeRes();
    await handler({headers:{}},res,{hoy});
    const slack=calls.filter(c=>c.url.includes('hooks.slack.test'));
    return {res,calls,slack,texto:slack[0]?.body?.text||''};
  }finally{ global.fetch=original; }
}

// ── Qué entra al aviso ──

test('la que vence hoy va en "para pedir hoy"',()=>{
  const r=reviewsParaAvisar([ev('e1','Ana Perez',HOY)],[dev('Ana Perez')],HOY);
  assert.equal(r.hoy.length,1);
  assert.equal(r.hoy[0].nombre,'Ana Perez');
  assert.equal(r.atrasadas.length,0);
});

test('la que ya venció va en "atrasadas"',()=>{
  const r=reviewsParaAvisar([ev('e1','Ana Perez','2026-12-02')],[dev('Ana Perez')],HOY);
  assert.equal(r.hoy.length,0);
  assert.equal(r.atrasadas.length,1);
});

test('la que todavía no vence no se avisa',()=>{
  const r=reviewsParaAvisar([ev('e1','Ana Perez','2027-01-15')],[dev('Ana Perez')],HOY);
  assert.equal(r.hoy.length+r.atrasadas.length,0);
});

test('la que ya se pidió no se avisa',()=>{
  for(const estado of ['Solicitada','Completado','No aplica']){
    const r=reviewsParaAvisar([ev('e1','Ana Perez',HOY,{Estado:estado})],[dev('Ana Perez')],HOY);
    assert.equal(r.hoy.length,0,`no debería avisar con Estado "${estado}"`);
  }
});

test('los eventos que no son de Glassdoor no se avisan',()=>{
  const r=reviewsParaAvisar([{id:'e1',fields:{Evento:'🎂 Cumpleaños — Ana Perez',
    Tipo:'Cumpleaños',Fecha:HOY}}],[dev('Ana Perez')],HOY);
  assert.equal(r.hoy.length,0);
});

// ── Contra quién se cruza ──

test('un acento de diferencia no deja a la persona afuera',()=>{
  const r=reviewsParaAvisar([ev('e1','Jesus Figueroa',HOY)],[dev('Jesús Figueroa')],HOY);
  assert.equal(r.hoy.length,1);
  // Avisa con el nombre de la ficha, que es el bueno.
  assert.equal(r.hoy[0].nombre,'Jesús Figueroa');
});

test('no se avisa de alguien que ya se fue',()=>{
  const r=reviewsParaAvisar([ev('e1','Ex Dev',HOY)],
    [dev('Ex Dev',{'Fecha de egreso':'2026-06-30'})],HOY);
  assert.equal(r.hoy.length,0);
});

test('sí se avisa de quien se fue y volvió',()=>{
  const r=reviewsParaAvisar([ev('e1','Volvio Dev',HOY)],
    [dev('Volvio Dev',{'Fecha de egreso':'2026-06-30','Fecha de reingreso':'2026-09-01'})],HOY);
  assert.equal(r.hoy.length,1);
});

test('no se avisa de alguien que todavía no ingresó',()=>{
  const r=reviewsParaAvisar([ev('e1','Futuro Dev',HOY)],
    [dev('Futuro Dev',{'Fecha de ingreso':'2027-02-01'})],HOY);
  assert.equal(r.hoy.length,0);
});

test('no se avisa del Core Team',()=>{
  const r=reviewsParaAvisar([ev('e1','Alguien Core',HOY)],
    [dev('Alguien Core',{'Rol en empresa':'Core Team'})],HOY);
  assert.equal(r.hoy.length,0);
});

test('no se avisa de un nombre que no existe en Personas',()=>{
  const r=reviewsParaAvisar([ev('e1','Pedro Fantasma',HOY)],[dev('Ana Perez')],HOY);
  assert.equal(r.hoy.length+r.atrasadas.length,0);
});

test('con dos fichas manda la vigente',()=>{
  const fichas=[
    dev('Ana Perez',{'Fecha de ingreso':'2022-01-01','Fecha de egreso':'2024-06-30'}),
    dev('Ana Perez',{'Fecha de ingreso':'2025-08-01'}),
  ];
  fichas[0].id='pVieja'; fichas[1].id='pNueva';
  const r=reviewsParaAvisar([ev('e1','Ana Perez',HOY)],fichas,HOY);
  assert.equal(r.hoy.length,1);
});

// ── Cómo queda el mensaje ──

test('el mensaje separa los dos bloques y dice el atraso',()=>{
  const r=reviewsParaAvisar([ev('e1','Ana Perez',HOY),ev('e2','Juan Diaz','2026-12-02')],
    [dev('Ana Perez'),dev('Juan Diaz')],HOY);
  const txt=mensajeSlack(r,HOY);
  assert.match(txt,/Para pedir hoy \(1\)/);
  assert.match(txt,/• Ana Perez/);
  assert.match(txt,/Atrasadas \(1\)/);
  assert.match(txt,/Juan Diaz — vencía el 02 de dic de 2026 \(hace 8 días\)/);
});

test('un solo día de atraso se dice en singular',()=>{
  const r=reviewsParaAvisar([ev('e1','Juan Diaz','2026-12-09')],[dev('Juan Diaz')],HOY);
  assert.match(mensajeSlack(r,HOY),/\(hace 1 día\)/);
});

test('sin nada que avisar no hay mensaje',()=>{
  assert.equal(mensajeSlack({hoy:[],atrasadas:[]},HOY),'');
});

test('si solo hay de un tipo, no aparece el bloque vacío',()=>{
  const r=reviewsParaAvisar([ev('e1','Ana Perez',HOY)],[dev('Ana Perez')],HOY);
  assert.doesNotMatch(mensajeSlack(r,HOY),/Atrasadas/);
});

// ── El handler completo ──

test('manda un solo mensaje a Slack con todo junto',async()=>{
  const {res,slack,texto}=await correr({
    eventos:[ev('e1','Ana Perez',HOY),ev('e2','Juan Diaz','2026-12-02'),ev('e3','Ex Dev',HOY)],
    personas:[dev('Ana Perez'),dev('Juan Diaz'),dev('Ex Dev',{'Fecha de egreso':'2026-06-30'})],
  });
  assert.equal(res.statusCode,200);
  assert.equal(slack.length,1,'tiene que ser un mensaje, no uno por persona');
  assert.equal(res.body.hoy,1);
  assert.equal(res.body.atrasadas,1);
  assert.match(texto,/Ana Perez/);
  assert.match(texto,/Juan Diaz/);
  assert.doesNotMatch(texto,/Ex Dev/);
});

test('sin nada que avisar no molesta a Slack',async()=>{
  const {res,slack}=await correr({eventos:[],personas:[dev('Ana Perez')]});
  assert.equal(res.statusCode,200);
  assert.equal(res.body.notificados,0);
  assert.equal(slack.length,0);
});

test('solo pide a Airtable lo que ya venció',async()=>{
  const {calls}=await correr({eventos:[],personas:[]});
  const ev1=calls.find(c=>c.url.includes('/Eventos'));
  const formula=decodeURIComponent(ev1.url.split('filterByFormula=')[1]);
  assert.match(formula,/\{Tipo\}="Glassdoor"/);
  assert.match(formula,/2026-12-10/);
});

test('sin webhook no hace nada y lo dice',async()=>{
  const antes=process.env.SLACK_WEBHOOK;
  delete process.env.SLACK_WEBHOOK;
  try{
    const res=fakeRes();
    await handler({headers:{}},res,{hoy:new Date(2026,11,10)});
    assert.equal(res.statusCode,200);
    assert.equal(res.body.skipped,true);
  }finally{ process.env.SLACK_WEBHOOK=antes; }
});

test('con CRON_SECRET, un pedido sin el token se rechaza',async()=>{
  process.env.CRON_SECRET='s3cr3t';
  try{
    const res=fakeRes();
    await handler({headers:{}},res,{hoy:new Date(2026,11,10)});
    assert.equal(res.statusCode,401);
  }finally{ delete process.env.CRON_SECRET; }
});

// ── El nombre que sale del título ──

test('el nombre sale del título del evento',()=>{
  assert.equal(nombreDeEvento('📝 Review Glassdoor — Ana Perez'),'Ana Perez');
  assert.equal(nombreDeEvento(''),'');
});

test('esEngineerEnLaEmpresa no se cuelga con una ficha vacía',()=>{
  assert.equal(esEngineerEnLaEmpresa(null,HOY),false);
  assert.equal(esEngineerEnLaEmpresa({},HOY),false);
  assert.equal(esEngineerEnLaEmpresa({fields:{}},HOY),false);
});
