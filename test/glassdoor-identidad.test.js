'use strict';
// La pestaña de Glassdoor cruzaba el reminder con la ficha de la persona por
// comparación exacta de nombre, quedándose con la primera ficha que apareciera.
// Eso rompía de dos formas distintas:
//
//  · con dos fichas de la misma persona (cambió de correo y se le cargó una
//    nueva), leía la vieja: al cambiarle el TEM en la ficha vigente, Glassdoor
//    seguía mostrando el TEM anterior;
//  · con un acento de diferencia entre el título del evento y la ficha
//    ("Jesus"/"Jesús") no encontraba a nadie, y el reminder se caía de la lista
//    entero — y el botón "Limpiar Core Team" lo daba por borrable.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function ctxGD(){
  return loadApp(['constants.js','utils.js','state.js','personas.js','glassdoor.js']);
}
function sembrar(ctx,fichas){
  ctx.__fixture=fichas;
  vm.runInContext('cachePersonasRaw=__fixture',ctx);
}
const ANIO=new Date().getFullYear();
const ev=nombre=>({Evento:`📝 Review Glassdoor — ${nombre}`,Tipo:'Glassdoor'});

// Las dos fichas de alguien que volvió con otro correo. La vieja va primera,
// que es como suele venir del cache.
const FICHA_VIEJA={id:'pVieja',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-4}-01-01`,'Fecha de egreso':`${ANIO-2}-06-30`,Manager:'TEM Anterior'}};
const FICHA_NUEVA={id:'pNueva',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-1}-08-01`,Manager:'TEM Actual'}};

// ── El TEM que muestra Glassdoor ──

test('con dos fichas toma el TEM de la que está vigente',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[FICHA_VIEJA,FICHA_NUEVA]);
  assert.equal(ctx.managerDeEventoGD(ev('Ana Perez')),'TEM Actual');
});

test('da igual en qué orden vengan las fichas',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[FICHA_NUEVA,FICHA_VIEJA]);
  assert.equal(ctx.managerDeEventoGD(ev('Ana Perez')),'TEM Actual');
});

test('cambiarle el TEM a la ficha vigente se ve en Glassdoor',()=>{
  const ctx=ctxGD();
  const nueva={...FICHA_NUEVA,fields:{...FICHA_NUEVA.fields,Manager:'TEM Recién Puesto'}};
  sembrar(ctx,[FICHA_VIEJA,nueva]);
  assert.equal(ctx.managerDeEventoGD(ev('Ana Perez')),'TEM Recién Puesto');
});

test('un acento de diferencia no deja a la persona sin TEM',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[{id:'pJ',fields:{Nombre:'Jesús Figueroa','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${ANIO-2}-01-01`,Manager:'TEM Actual'}}]);
  // El evento quedó cargado sin acento.
  assert.equal(ctx.managerDeEventoGD(ev('Jesus Figueroa')),'TEM Actual');
});

test('si no hay ficha, el TEM queda vacío y no revienta',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[FICHA_NUEVA]);
  assert.equal(ctx.managerDeEventoGD(ev('Nadie En La Base')),'');
  assert.equal(ctx.managerDeEventoGD({}),'');
});

// ── Quién entra a la lista de la pestaña ──

test('un engineer sigue en la lista aunque el evento tenga otro acento',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[{id:'pJ',fields:{Nombre:'Jesús Figueroa','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${ANIO-2}-01-01`}}]);
  assert.equal(ctx.esEngineerActivoGD(ctx.personaPorNombre('Jesus Figueroa')),true);
});

test('con dos fichas manda la vigente para decidir si sigue en la lista',()=>{
  const ctx=ctxGD();
  // La ficha vieja está egresada: si se leyera ésa, el reminder desaparecía.
  sembrar(ctx,[FICHA_VIEJA,FICHA_NUEVA]);
  assert.equal(ctx.esEngineerActivoGD(ctx.personaPorNombre('Ana Perez')),true);
});

test('quien se fue de verdad sí sale de la lista',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[FICHA_VIEJA]);
  assert.equal(ctx.esEngineerActivoGD(ctx.personaPorNombre('Ana Perez')),false);
});

test('el Core Team no entra a la lista de Glassdoor',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[{id:'pC',fields:{Nombre:'Alguien Core','Rol en empresa':'Core Team',
    'Fecha de ingreso':`${ANIO-2}-01-01`}}]);
  assert.equal(ctx.esEngineerActivoGD(ctx.personaPorNombre('Alguien Core')),false);
});

// ── El nombre que sale del título del evento ──

test('el nombre se saca del título del evento',()=>{
  const ctx=ctxGD();
  assert.equal(ctx.nombreDeEventoGD(ev('Ana Perez')),'Ana Perez');
  assert.equal(ctx.nombreDeEventoGD({Evento:'Review Glassdoor — Ana Perez'}),'Ana Perez');
  assert.equal(ctx.nombreDeEventoGD({}),'');
  assert.equal(ctx.nombreDeEventoGD(),'');
});
