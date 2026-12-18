'use strict';
// "Rol técnico" se dividió en dos columnas de Airtable: Role (uno por persona)
// y Tech Stack (varios). Estas pruebas cubren la transición: el Hub tiene que
// leer los dos nombres, escribir en el que exista, y nunca trabar el alta de
// una persona por culpa de una de esas dos columnas.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function app(personas){
  const ctx=loadApp(['constants.js','state.js','utils.js','auth.js','personas.js','forms.js']);
  vm.runInContext(`cachePersonasRaw=${JSON.stringify(personas||[])}`,ctx);
  return ctx;
}
const j=a=>[...a].join('|');

test('Role se lee con el nombre nuevo y con los viejos', ()=>{
  const ctx=app();
  assert.equal(j(ctx.rolesTecnicos({fields:{Role:'QA'}})),'QA');
  assert.equal(j(ctx.rolesTecnicos({fields:{Role:['QA','MERN']}})),'QA|MERN');
  assert.equal(j(ctx.rolesTecnicos({fields:{'Rol técnico':['Backend']}})),'Backend');
  assert.equal(j(ctx.rolesTecnicos({fields:{'Rol tecnico':'iOS'}})),'iOS');
  assert.equal(ctx.rolesTecnicos({fields:{}}).length,0);
});

test('Tech Stack se lee como lista, venga como array o como texto', ()=>{
  const ctx=app();
  assert.equal(j(ctx.techStack({fields:{'Tech Stack':['MERN','Kafka']}})),'MERN|Kafka');
  assert.equal(j(ctx.techStack({fields:{'Tech stack':'iOS, Swift'}})),'iOS|Swift');
  assert.equal(ctx.techStack({fields:{}}).length,0);
  assert.equal(ctx.techStack(null).length,0);
});

test('El nombre de columna para escribir sale de los datos; sin datos, el nuevo', ()=>{
  assert.equal(app().nombreCampoRole(),'Role');
  assert.equal(app().nombreCampoTechStack(),'Tech Stack');
  assert.equal(app([{fields:{'Rol técnico':['QA']}}]).nombreCampoRole(),'Rol técnico');
  assert.equal(app([{fields:{Role:'QA'}}]).nombreCampoRole(),'Role');
  assert.equal(app([{fields:{'Tech stack':['iOS']}}]).nombreCampoTechStack(),'Tech stack');
});

test('Role es selección múltiple solo si Airtable lo devuelve como array', ()=>{
  assert.equal(app([{fields:{Role:['QA']}}]).roleEsSeleccionMultiple(),true);
  assert.equal(app([{fields:{Role:'QA'}}]).roleEsSeleccionMultiple(),false);
  assert.equal(app().roleEsSeleccionMultiple(),false);
});

test('Las tablas escapan lo que viene de Airtable', ()=>{
  const ctx=app();
  const html=ctx.badgesRoleHtml({fields:{Role:'<b>x</b>'}})+ctx.tagsTechStackHtml({fields:{'Tech Stack':['<i>y</i>']}});
  assert.ok(!html.includes('<b>')&&!html.includes('<i>y'),html);
});

// ─── guardarPersonaAirtable ──────────────────────────────────────────────────
function conAirtableFalso(ctx,responder){
  const enviados=[];
  ctx.atPost=async(ruta,f)=>{ enviados.push(JSON.parse(JSON.stringify(f))); return responder(f,enviados.length); };
  ctx.atPatch=ctx.atPost;
  return enviados;
}
function err422(msg){ const e=new Error(msg); e.status=422; return e; }

test('Si todo entra, guarda una sola vez y no devuelve aviso', async()=>{
  const ctx=app();
  const enviados=conAirtableFalso(ctx,()=>({}));
  const aviso=await ctx.guardarPersonaAirtable('POST','Personas',{Nombre:'Ana',Role:'QA','Tech Stack':['Cypress']});
  assert.equal(aviso,'');
  assert.equal(enviados.length,1);
});

test('Si la columna Tech Stack no existe, guarda el resto y avisa', async()=>{
  const ctx=app();
  const enviados=conAirtableFalso(ctx,f=>{
    if('Tech Stack' in f) throw err422('Falta un campo en Airtable — crealo. (Unknown field name: "Tech Stack")');
    return {};
  });
  const aviso=await ctx.guardarPersonaAirtable('POST','Personas',{Nombre:'Ana',Role:'QA','Tech Stack':['Cypress']});
  assert.equal(enviados.length,2);
  assert.equal(enviados[1].Nombre,'Ana');
  assert.equal(enviados[1].Role,'QA');
  assert.ok(!('Tech Stack' in enviados[1]));
  assert.match(aviso,/sin Tech Stack/);
});

test('Si Role rechaza el texto (sigue siendo múltiple), reintenta como lista', async()=>{
  const ctx=app();
  const enviados=conAirtableFalso(ctx,f=>{
    if(typeof f.Role==='string') throw err422('Field "Role" cannot accept the provided value');
    return {};
  });
  const aviso=await ctx.guardarPersonaAirtable('POST','Personas',{Nombre:'Ana',Role:'QA'});
  assert.equal(aviso,'');
  assert.equal(j(enviados[1].Role),'QA');
});

test('Si Role rechaza la lista (ya es única), reintenta como texto', async()=>{
  const ctx=app();
  const enviados=conAirtableFalso(ctx,f=>{
    if(Array.isArray(f.Role)) throw err422('Field "Role" cannot accept the provided value');
    return {};
  });
  await ctx.guardarPersonaAirtable('PATCH','Personas/rec1',{Role:['QA']});
  assert.equal(enviados[1].Role,'QA');
});

test('Un error que no es de Role ni Tech Stack se propaga igual que antes', async()=>{
  const ctx=app();
  conAirtableFalso(ctx,()=>{ throw err422('Unknown field name: "Ciudad"'); });
  await assert.rejects(ctx.guardarPersonaAirtable('POST','Personas',{Nombre:'Ana',Ciudad:'X',Role:'QA'}),/Ciudad/);
});

test('Un error de permisos no se disfraza aunque nombre a Role', async()=>{
  const ctx=app();
  conAirtableFalso(ctx,()=>{ const e=new Error('sin permiso "Role"'); e.status=403; throw e; });
  await assert.rejects(ctx.guardarPersonaAirtable('POST','Personas',{Role:'QA'}),/permiso/);
});

// ─── Catálogo ────────────────────────────────────────────────────────────────
test('El catálogo tiene los 18 roles y las 139 tecnologías, sin repetidos', ()=>{
  const ctx=app();
  const roles=vm.runInContext('ROLES_CATALOGO',ctx), tec=vm.runInContext('TECH_STACK_CATALOGO',ctx);
  assert.equal(roles.length,18);
  assert.equal(tec.length,139);
  for(const lista of [roles,tec]){
    const vistos=new Set(lista.map(x=>x.toLowerCase()));
    assert.equal(vistos.size,lista.length,'hay valores repetidos');
    assert.ok(lista.every(x=>x===x.trim()&&x),'hay valores vacíos o con espacios');
  }
  assert.equal(roles[0],'Full Stack Engineer');
  assert.equal(tec[0],'React');
});

test('El paso de Q&A del onboarding reconoce los tres roles de QA del catálogo, y solo esos', ()=>{
  const ctx=app();
  const roles=vm.runInContext('ROLES_CATALOGO',ctx);
  const qa=roles.filter(r=>ctx.esRolTecnicoQA(r));
  assert.equal(qa.join('|'),'QA Engineer|QA Automation|QA Manual');
});

test('Un rol escrito a mano que ya está en la lista se guarda con el nombre del catálogo', ()=>{
  const ctx=app();
  assert.equal(ctx.rolDelCatalogo('qa engineer'),'QA Engineer');
  assert.equal(ctx.rolDelCatalogo('  Backend ENGINEER '),'Backend Engineer');
  assert.equal(ctx.rolDelCatalogo('Scrum Master'),null);
  assert.equal(ctx.rolDelCatalogo(''),null);
});
