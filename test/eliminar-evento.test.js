'use strict';
// En la pestaña de Eventos un evento NO es un registro: la lista se arma
// agrupando filas de asistencia de "Asistencia a Actividades" (Evento+Fecha) y
// de "Get Together" (Ciudad+Fecha). Eliminarlo es borrar todas esas filas, así
// que acotar bien cuáles son no es un detalle: de más, se lleva el historial de
// otro evento; de menos, el evento sigue apareciendo a medias.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['state.js','utils.js','actividades-virtuales.js','eventos.js']);

const AV=[
  {id:'av1',fields:{Persona:'Ana',Evento:'Halloween',Fecha:'2026-10-29'}},
  {id:'av2',fields:{Persona:'Juan',Evento:'Halloween',Fecha:'2026-10-29'}},
  {id:'av3',fields:{Persona:'Ana',Evento:'Workshop',Fecha:'2026-11-10'}},
  {id:'av4',fields:{Persona:'Juan',Evento:'Halloween',Fecha:'2025-10-29'}},
];
const GT=[
  {id:'gt1',fields:{BEONer:'Ana',Ciudad:'Córdoba',Fecha:'2026-09-15'}},
  {id:'gt2',fields:{BEONer:'Juan',Ciudad:'Córdoba',Fecha:'2026-09-15'}},
  {id:'gt3',fields:{BEONer:'Ana',Ciudad:'Rosario',Fecha:'2026-09-15'}},
  {id:'gt4',fields:{BEONer:'Juan',Ciudad:'Córdoba',Fecha:'2025-09-15'}},
];

// ── Qué filas componen un evento ──

test('toma las asistencias de ese evento y esa fecha, y solo ésas',()=>{
  const {tabla,ids}=ctx.registrosDeEvento(
    {fuente:'Actividades',evento:'Halloween',fecha:'2026-10-29'},AV,GT);
  assert.equal(tabla,'Asistencia a Actividades');
  assert.equal(ids.join(','),'av1,av2');
});

test('el mismo evento en otro año no entra',()=>{
  const {ids}=ctx.registrosDeEvento(
    {fuente:'Actividades',evento:'Halloween',fecha:'2025-10-29'},AV,GT);
  assert.equal(ids.join(','),'av4');
});

test('un Get Together se resuelve por Ciudad y Fecha, no por el nombre sintetizado',()=>{
  const {tabla,ids}=ctx.registrosDeEvento(
    {fuente:'Get Together',evento:'Get Together — Córdoba',ciudad:'Córdoba',fecha:'2026-09-15'},AV,GT);
  assert.equal(tabla,'Get Together');
  assert.equal(ids.join(','),'gt1,gt2');
});

test('una ciudad con guión en el nombre no rompe el match',()=>{
  // Deducir la ciudad partiendo "Get Together — X" por el guión fallaría acá.
  const gt=[{id:'g1',fields:{BEONer:'Ana',Ciudad:'Villa — Nueva',Fecha:'2026-09-15'}},
            {id:'g2',fields:{BEONer:'Ana',Ciudad:'Otra',Fecha:'2026-09-15'}}];
  const {ids}=ctx.registrosDeEvento(
    {fuente:'Get Together',evento:'Get Together — Villa — Nueva',ciudad:'Villa — Nueva',fecha:'2026-09-15'},[],gt);
  assert.equal(ids.join(','),'g1');
});

test('un evento sin nombre cargado usa la misma clave que el agrupado',()=>{
  const av=[{id:'x1',fields:{Persona:'Ana',Fecha:'2026-10-29'}}];
  const mapa=ctx.agruparAVPorEvento(av);
  const clave=Object.values(mapa)[0];
  const {ids}=ctx.registrosDeEvento(
    {fuente:'Actividades',evento:clave.evento,fecha:clave.fecha},av,[]);
  assert.equal(ids.join(','),'x1');
});

test('un evento que ya no tiene filas devuelve una lista vacía, no revienta',()=>{
  assert.equal(ctx.registrosDeEvento({fuente:'Actividades',evento:'Nada',fecha:'2026-01-01'},AV,GT).ids.length,0);
  assert.equal(ctx.registrosDeEvento({},[],[]).ids.length,0);
  assert.equal(ctx.registrosDeEvento(undefined,[],[]).ids.length,0);
});

// ── Lo que el cartel dice antes de borrar ──

test('el cartel nombra el evento, cuántas filas y de qué tabla',()=>{
  const txt=ctx.textoConfirmarEliminarEvento(
    {evento:'Halloween',fecha:'2026-10-29'},'Asistencia a Actividades',3,false);
  assert.match(txt,/Halloween/);
  assert.match(txt,/3 registros de asistencia en "Asistencia a Actividades"/);
  assert.match(txt,/No se puede deshacer/);
});

test('avisa del puntaje solo si hay uno cargado',()=>{
  const ev={evento:'Halloween',fecha:'2026-10-29'};
  assert.match(ctx.textoConfirmarEliminarEvento(ev,'Asistencia a Actividades',3,true),/puntaje/);
  assert.doesNotMatch(ctx.textoConfirmarEliminarEvento(ev,'Asistencia a Actividades',3,false),/puntaje/);
});

test('una sola asistencia se dice en singular',()=>{
  const txt=ctx.textoConfirmarEliminarEvento(
    {evento:'X',fecha:'2026-10-29'},'Get Together',1,false);
  assert.match(txt,/1 registro de asistencia/);
  assert.doesNotMatch(txt,/1 registros/);
});

test('sin asistencias no inventa una línea en cero',()=>{
  const txt=ctx.textoConfirmarEliminarEvento(
    {evento:'X',fecha:'2026-10-29'},'Get Together',0,true);
  assert.doesNotMatch(txt,/0 registro/);
  assert.match(txt,/puntaje/);
});

// ── La ciudad viaja con el evento ──

test('combinarEventos deja la ciudad en los Get Together',()=>{
  const lista=ctx.combinarEventos([],GT,[]);
  const cba=lista.find(e=>e.evento==='Get Together — Córdoba'&&e.fecha==='2026-09-15');
  assert.equal(cba.ciudad,'Córdoba');
  // Y los de Actividades siguen sin ciudad, que no la tienen.
  const act=ctx.combinarEventos(AV,[],[]).find(e=>e.evento==='Halloween');
  assert.equal(act.ciudad,undefined);
});
