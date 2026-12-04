'use strict';
// Dos cosas que dejaban un beneficio recién cargado figurando Inactivo:
//
// 1. Un beneficio con fecha POSTERIOR a la salida se cerraba igual con esa
//    salida, y quedaba "inactivo desde" una fecha anterior a cuando empezó.
// 2. La vuelta a BEON solo se leía del campo "Fecha de reingreso". Si se había
//    cargado moviendo la "Fecha de ingreso" a la nueva, la persona seguía
//    siendo ex BEONer para siempre.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function ctxPost(){
  return loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js','side-panel.js']);
}

const ANIO=new Date().getFullYear();
const EGRESO=`${ANIO-1}-10-26`;
const DESPUES=`${ANIO-1}-11-30`;   // el beneficio nuevo
const ANTES=`${ANIO-2}-09-01`;     // uno de su etapa anterior
const VUELTA=`${ANIO-1}-11-01`;

const seFue=extra=>({id:'p',fields:{Nombre:'Alejandra','Fecha de ingreso':`${ANIO-3}-01-01`,
  'Fecha de egreso':EGRESO,...extra}});

// ── 1 · Lo cargado después de la salida no lo cierra esa salida ──

test('un beneficio posterior a la salida no se cierra con ella',()=>{
  const ctx=ctxPost();
  // Sin esto quedaba "inactivo desde" una fecha anterior a su propia alta.
  assert.equal(ctx.finEtapaDeBeneficio(seFue(),DESPUES),'');
});

test('lo anterior a la salida sí se sigue cerrando',()=>{
  const ctx=ctxPost();
  assert.equal(ctx.finEtapaDeBeneficio(seFue(),ANTES),EGRESO);
  // El mismo día de la salida todavía es de esa etapa
  assert.equal(ctx.finEtapaDeBeneficio(seFue(),EGRESO),EGRESO);
});

test('sin fecha de activación se cierra, como antes',()=>{
  const ctx=ctxPost();
  // No se puede afirmar que sea posterior, así que no se le da el beneficio
  // de la duda en el sentido que relaja la regla.
  assert.equal(ctx.finEtapaDeBeneficio(seFue(),''),EGRESO);
});

test('la fila de la card usa el mismo criterio que el cálculo',()=>{
  const ctx=ctxPost();
  // Si no coincidieran, el badge diría una cosa y el texto otra.
  assert.equal(ctx.finEtapaDeFila({'Fecha activación':DESPUES},EGRESO,''),'');
  assert.equal(ctx.finEtapaDeFila({'Fecha activación':ANTES},EGRESO,''),EGRESO);
});

// ── 2 · La vuelta, en cualquiera de los dos campos ──

test('la vuelta se reconoce en "Fecha de reingreso"',()=>{
  const ctx=ctxPost();
  const p=seFue({'Fecha de reingreso':VUELTA});
  assert.equal(ctx.fechaDeVuelta(p),VUELTA);
  assert.equal(ctx.reingresoVigente(p),true);
  assert.equal(ctx.yaEgreso(p),false);
});

test('y también si se movió la "Fecha de ingreso" a la nueva',()=>{
  const ctx=ctxPost();
  // Es la forma en que apareció en el uso real: se actualizó el ingreso en
  // vez de usar el campo de reingreso.
  const p=seFue({'Fecha de ingreso':VUELTA});
  assert.equal(ctx.fechaDeVuelta(p),VUELTA);
  assert.equal(ctx.reingresoVigente(p),true);
  assert.equal(ctx.yaEgreso(p),false,'no puede seguir figurando como ex BEONer');
});

test('con las dos cargadas gana la más reciente',()=>{
  const ctx=ctxPost();
  const p=seFue({'Fecha de ingreso':`${ANIO-1}-11-01`,'Fecha de reingreso':`${ANIO-1}-11-15`});
  assert.equal(ctx.fechaDeVuelta(p),`${ANIO-1}-11-15`);
});

test('una fecha de entrada anterior al egreso no es una vuelta',()=>{
  const ctx=ctxPost();
  // El ingreso original de cualquiera es anterior a su egreso: eso no puede
  // leerse como que volvió.
  assert.equal(ctx.fechaDeVuelta(seFue()),'');
  assert.equal(ctx.yaEgreso(seFue()),true);
});

test('una vuelta a futuro todavía no la reactiva',()=>{
  const ctx=ctxPost();
  const p=seFue({'Fecha de ingreso':`${ANIO+1}-03-01`});
  assert.equal(ctx.fechaDeVuelta(p),`${ANIO+1}-03-01`);
  assert.equal(ctx.reingresoVigente(p),false,'hasta ese día sigue afuera');
  assert.equal(ctx.yaEgreso(p),true);
});

test('quien nunca se fue no se ve afectado',()=>{
  const ctx=ctxPost();
  const activa={id:'p2',fields:{Nombre:'Sigue','Fecha de ingreso':`${ANIO-3}-01-01`}};
  assert.equal(ctx.fechaDeVuelta(activa),'');
  assert.equal(ctx.yaEgreso(activa),false);
  assert.equal(ctx.finEtapaDeBeneficio(activa,DESPUES),'');
});

// ── El caso completo ──

test('el beneficio cargado después de la salida cuenta para el presupuesto',()=>{
  const ctx=ctxPost();
  ctx.__fixture=[seFue()];
  vm.runInContext('cachePersonasRaw=__fixture',ctx);
  const cat=[{id:'bUd',fields:{Beneficio:'Udemy Courses',Valor:50}}];
  const nuevo={id:'a1',fields:{Persona:'Alejandra',Beneficio:['bUd'],Monto:11.99,
    'Fecha activación':DESPUES,Estado:'Activo'}};
  const viejo={id:'a2',fields:{Persona:'Alejandra',Beneficio:['bUd'],Monto:200,
    'Fecha activación':ANTES,Estado:'Activo'}};
  assert.equal(ctx.asignacionVigente(nuevo),true,'el nuevo corre');
  assert.equal(ctx.asignacionVigente(viejo),false,'el de su etapa anterior no');
  assert.equal(ctx.sumarMontosAsignados([nuevo,viejo].filter(ctx.asignacionVigente),cat),11.99);
});
