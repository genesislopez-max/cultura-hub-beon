'use strict';
// Todo ingreso con perfil Engineer lleva un paso más: agregarlo al canal #Devs
// de Slack.
//
// Va al final del catálogo, después del paso de Q&A, porque ItemsCompletados
// guarda POSICIONES. Y para que su posición no dependa de si la persona es o
// no Q&A, el paso de Q&A queda en su lugar (oculto) para quien no lo es.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js']);
const ITEMS=vm.runInContext('ITEMS_INGRESO_MAP',ctx);
const DEVS='Agregar al canal #Devs en Slack';
const visibles=(rol,esQA)=>ctx.getItemsMap('Ingreso',rol,esQA).filter(it=>it.activo!==false).map(it=>it.t);

test('lo ven los Engineers (y el perfil Ambos), no Core Team ni Otro', ()=>{
  assert.ok(visibles('Engineer',false).includes(DEVS));
  assert.ok(visibles('Engineer',true).includes(DEVS),'un Engineer de Q&A también');
  assert.ok(visibles('Ambos',false).includes(DEVS));
  assert.ok(!visibles('Core Team',false).includes(DEVS));
  assert.ok(!visibles('Otro',false).includes(DEVS));
  assert.ok(!ctx.getItems('Egreso','—').includes(DEVS));
});

test('lleva el link directo al canal', ()=>{
  const paso=ITEMS.find(it=>it.t===DEVS);
  assert.equal(paso.l,'https://beonstudio.slack.com/archives/C02E05G1DLL');
  assert.equal(paso.e,'Primer día');
});

test('es el último del catálogo', ()=>{
  assert.equal(ITEMS[ITEMS.length-1].t,DEVS);
});

test('su posición es la misma sea o no Q&A', ()=>{
  const sinQA=ctx.getItems('Ingreso','Engineer',false);
  const conQA=ctx.getItems('Ingreso','Engineer',true);
  assert.equal(sinQA.indexOf(DEVS),conQA.indexOf(DEVS));
  assert.equal(sinQA.indexOf(DEVS),sinQA.length-1);
});

test('los tildes ya guardados siguen en los mismos pasos', ()=>{
  // Un Engineer con todo lo anterior tildado: lo anterior sigue completo y
  // el paso nuevo queda pendiente.
  const items=ctx.getItemsMap('Ingreso','Engineer',false);
  const iDevs=items.findIndex(it=>it.t===DEVS);
  const guardado=items.map((_,i)=>i<iDevs);
  const p=ctx.contarProgreso('Ingreso','Engineer',guardado,false);
  assert.equal(p.total-p.comp,1,'sólo queda pendiente #Devs');
});
