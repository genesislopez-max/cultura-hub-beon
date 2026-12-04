'use strict';
// Cuando alguien vuelve a BEON se le suele cargar una ficha nueva —cambió el
// correo, cambió de área— y la vieja queda. El Hub relaciona todo por nombre,
// así que con dos fichas tomaba la primera que encontraba: casi siempre la
// vieja, con su fecha de egreso. La persona aparecía como ex BEONer, con el
// presupuesto en cero y sus beneficios "en su histórico", estando activa.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function ctxDup(){
  return loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js','side-panel.js']);
}
function sembrar(ctx,fichas){
  ctx.__fixture=fichas;
  vm.runInContext('cachePersonasRaw=__fixture',ctx);
}

const ANIO=new Date().getFullYear();
const VIEJA={id:'pVieja',fields:{Nombre:'Alejandra Mestayer',Mail:'vieja@beon.tech',
  'Fecha de ingreso':`${ANIO-2}-01-01`,'Fecha de egreso':`${ANIO-1}-10-26`}};
const NUEVA={id:'pNueva',fields:{Nombre:'Alejandra Mestayer',Mail:'nueva@beon.tech',
  'Fecha de ingreso':`${ANIO-1}-11-01`}};

// ── Cuál de las dos fichas manda ──

test('con dos fichas gana la que está en el equipo hoy',()=>{
  const ctx=ctxDup();
  // El orden del caché no decide: la vieja viene primera y no es la buena.
  sembrar(ctx,[VIEJA,NUEVA]);
  assert.equal(ctx.personaPorNombre('Alejandra Mestayer').id,'pNueva');
  assert.equal(ctx.personaPorNombre('Alejandra Mestayer').fields.Mail,'nueva@beon.tech');
});

test('da igual en qué orden estén cargadas',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[NUEVA,VIEJA]);
  assert.equal(ctx.personaPorNombre('Alejandra Mestayer').id,'pNueva');
});

test('si ninguna está activa, gana la de ingreso más reciente',()=>{
  const ctx=ctxDup();
  const otraVieja={id:'pMasVieja',fields:{Nombre:'Alejandra Mestayer',
    'Fecha de ingreso':`${ANIO-5}-01-01`,'Fecha de egreso':`${ANIO-4}-01-01`}};
  sembrar(ctx,[otraVieja,VIEJA]);
  assert.equal(ctx.personaPorNombre('Alejandra Mestayer').id,'pVieja','la última que la describió');
});

test('con una sola ficha no cambia nada',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA]);
  assert.equal(ctx.personaPorNombre('Alejandra Mestayer').id,'pVieja');
  assert.equal(ctx.fichasPorNombre('Alejandra Mestayer').length,1);
  assert.equal(ctx.personaPorNombre('Nadie'),undefined);
});

test('el nombre matchea con acentos y espacios distintos',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA,NUEVA]);
  assert.equal(ctx.fichasPorNombre('alejandra  mestayer').length,2);
});

// ── Cada beneficio se juzga contra la ficha que estaba vigente ──

const benef=(fecha,extra={})=>({id:'a'+fecha,fields:{Persona:'Alejandra Mestayer',
  Beneficio:['bX'],'Fecha activación':fecha,Estado:'Activo',...extra}});

test('un beneficio de la ficha anterior se cierra con el egreso de ESA ficha',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA,NUEVA]);
  assert.equal(ctx.finEtapaDeAsignacion(benef(`${ANIO-2}-09-01`).fields),`${ANIO-1}-10-26`);
});

test('y no se marca como "fecha anterior al ingreso"',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA,NUEVA]);
  // Es anterior al ingreso de la ficha NUEVA, pero no es un error de carga:
  // viene de la anterior. Marcarlo mandaría a corregir una fecha correcta.
  assert.equal(ctx.ingresoPosteriorAAsignacion(benef(`${ANIO-2}-09-01`).fields),'');
});

test('un beneficio cargado en la ficha nueva corre normal',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA,NUEVA]);
  const nuevo=benef(`${ANIO-1}-11-30`);
  assert.equal(ctx.finEtapaDeAsignacion(nuevo.fields),'');
  assert.equal(ctx.asignacionVigente(nuevo),true);
});

test('el presupuesto cuenta solo lo de la ficha vigente',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA,NUEVA]);
  const cat=[{id:'bX',fields:{Beneficio:'Udemy Courses',Valor:50}}];
  const viejo=benef(`${ANIO-2}-09-01`,{Monto:200});
  const nuevo=benef(`${ANIO-1}-11-30`,{Monto:11.99});
  assert.equal(ctx.asignacionVigente(viejo),false);
  assert.equal(ctx.sumarMontosAsignados([viejo,nuevo].filter(ctx.asignacionVigente),cat),11.99);
});

test('una fecha anterior a TODAS las fichas sigue siendo un error',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA,NUEVA]);
  // Antes de que entrara la primera vez: ahí sí hay algo mal cargado, y el
  // aviso tiene que seguir señalándolo.
  assert.ok(ctx.ingresoPosteriorAAsignacion(benef(`${ANIO-6}-01-01`).fields));
});

// ── Que no quede en silencio ──

test('la card avisa que hay más de una ficha con ese nombre',()=>{
  const ctx=ctxDup();
  sembrar(ctx,[VIEJA,NUEVA]);
  const chip=ctx.pillFichasDuplicadasHtml('Alejandra Mestayer');
  assert.match(chip,/2 fichas con este nombre/);
  // El Hub no puede unificarlas solo: hay que decir por qué importa.
  assert.match(chip,/relaciona por nombre/);
  // Con una sola, nada
  sembrar(ctx,[NUEVA]);
  assert.equal(ctx.pillFichasDuplicadasHtml('Alejandra Mestayer'),'');
});
