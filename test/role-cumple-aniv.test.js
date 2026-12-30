'use strict';
// Cumpleaños y Aniversarios muestran el Role de la persona debajo del nombre.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','state.js','utils.js','personas.js','cumpleanos.js','aniversarios.js']);
const P=f=>({id:'rec1',fields:{Nombre:'Ana',...f}});

test('se muestra el Role; sin Role, el rol en empresa sólo si es de Core Team', ()=>{
  assert.equal(ctx.roleParaMostrar(P({Role:['QA Engineer'],'Rol en empresa':'Engineer'})),'QA Engineer');
  assert.equal(ctx.roleParaMostrar(P({'Rol técnico':['Backend Engineer']})),'Backend Engineer');
  assert.equal(ctx.roleParaMostrar(P({'Rol en empresa':'Manager'})),'Manager');
  // "Engineer" lo dirían todas las filas: no aporta.
  assert.equal(ctx.roleParaMostrar(P({'Rol en empresa':'Engineer'})),'');
  assert.equal(ctx.roleParaMostrar(P({})),'');
});

test('la fila de Cumpleaños lleva el Role entre el nombre y el TEM', ()=>{
  const r={nombre:'Ana',fecha:'1990-05-10',days:3,proximo:new Date(2026,4,10),manager:'Juan TEM',role:'QA Engineer'};
  const html=ctx.filaCumpleRow(r);
  assert.match(html,/class="fila-role"[^>]*>QA Engineer</);
  assert.ok(html.indexOf('QA Engineer')<html.indexOf('Juan TEM'),'el Role va antes que el TEM');
  assert.doesNotMatch(ctx.filaCumpleRow({...r,role:''}),/fila-role/);
});

test('la fila de Aniversarios lleva el Role', ()=>{
  const r={nombre:'Ana',fecha:'2020-05-10',años:6,days:3,manager:'Juan TEM',role:'Data Analyst',isMile:false};
  const html=ctx.filaAnivRow(r,new Date(2026,4,7));
  assert.match(html,/class="fila-role"[^>]*>Data Analyst</);
});

test('el Role se escapa: viene de Airtable', ()=>{
  const r={nombre:'Ana',fecha:'1990-05-10',days:3,proximo:new Date(2026,4,10),manager:'',role:'<b>x</b>'};
  assert.doesNotMatch(ctx.filaCumpleRow(r),/<b>x<\/b>/);
});
