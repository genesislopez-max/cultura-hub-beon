'use strict';
// Quien se fue de BEON y volvió arranca de cero. Con los beneficios eso ya
// pasaba; con los eventos no, y ahí tenía consecuencia real: una asistencia a
// Ambassador Week de su etapa anterior le consumía la cobertura de vuelo que
// le corresponde ahora. En Spark, Ray y Lightning —una sola asistencia con
// vuelo— eso significaba quedarse sin ninguna apenas volver.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function ctxEv(){
  return loadApp(['constants.js','utils.js','state.js','personas.js','ambassador-week.js','beneficios.js','side-panel.js']);
}
function sembrar(ctx,cache,datos){
  ctx.__fixture=datos;
  vm.runInContext(`${cache}=__fixture`,ctx);
}

const VOLVIO={id:'p1',fields:{Nombre:'Cambió de Área','Rol en empresa':'Engineer',
  'Fecha de ingreso':'2021-03-01','Fecha de egreso':'2024-06-30','Fecha de reingreso':'2025-02-01'}};
const SIEMPRE={id:'p2',fields:{Nombre:'Sigue Acá','Rol en empresa':'Engineer','Fecha de ingreso':'2021-03-01'}};

// ── Lo que tiene fecha de verdad: Off Sites, Get Together, actividades ──

test('un evento anterior al egreso es de la etapa anterior',()=>{
  const ctx=ctxEv();
  assert.equal(ctx.esDeEtapaAnterior('2022-11-10','2024-06-30'),true);
  assert.equal(ctx.esDeEtapaAnterior('2025-11-10','2024-06-30'),false);
  // El mismo día del egreso todavía es de esa etapa: fue su último día.
  assert.equal(ctx.esDeEtapaAnterior('2024-06-30','2024-06-30'),true);
});

test('sin fecha, o para quien nunca se fue, no hay etapa anterior que marcar',()=>{
  const ctx=ctxEv();
  assert.equal(ctx.esDeEtapaAnterior('','2024-06-30'),false);
  assert.equal(ctx.esDeEtapaAnterior('2022-11-10',''),false);
});

test('finEtapaPreviaDe y reingresoDe solo aplican a quien volvió',()=>{
  const ctx=ctxEv();
  sembrar(ctx,'cachePersonasRaw',[VOLVIO,SIEMPRE]);
  assert.equal(ctx.finEtapaPreviaDe('Cambió de Área'),'2024-06-30');
  assert.equal(ctx.reingresoDe('Cambió de Área'),'2025-02-01');
  assert.equal(ctx.finEtapaPreviaDe('Sigue Acá'),'');
  assert.equal(ctx.reingresoDe('Sigue Acá'),'');
});

// ── Ambassador Week, que no guarda fecha sino una edición de texto libre ──

test('del texto de la edición se saca el año',()=>{
  const ctx=ctxEv();
  assert.equal(ctx.anioDeEdicionAW('2023'),2023);
  assert.equal(ctx.anioDeEdicionAW('diciembre 2021'),2021);
  assert.equal(ctx.anioDeEdicionAW('AW 2024 — Bariloche'),2024);
  // Sin año reconocible no se decide nada
  assert.equal(ctx.anioDeEdicionAW('Edición de verano'),0);
  assert.equal(ctx.anioDeEdicionAW(''),0);
});

test('una edición de un año anterior al reingreso es de la etapa anterior',()=>{
  const ctx=ctxEv();
  assert.equal(ctx.awDeEtapaAnterior('2023','2025-02-01'),true);
  assert.equal(ctx.awDeEtapaAnterior('diciembre 2021','2025-02-01'),true);
  assert.equal(ctx.awDeEtapaAnterior('2026','2025-02-01'),false);
});

test('en el año del reingreso no se puede saber, y se deja contando para hoy',()=>{
  const ctx=ctxEv();
  // Volvió en febrero de 2025: una edición "2025" pudo ser antes o después.
  // Decidir en silencio sería inventar; se deja como venía.
  assert.equal(ctx.awDeEtapaAnterior('2025','2025-02-01'),false);
});

test('sin reingreso, o sin año en la edición, nada se marca',()=>{
  const ctx=ctxEv();
  assert.equal(ctx.awDeEtapaAnterior('2023',''),false);
  assert.equal(ctx.awDeEtapaAnterior('Edición de verano','2025-02-01'),false);
});

// ── La consecuencia: la cobertura de vuelo ──

test('la cobertura de vuelo se cuenta desde el reingreso',()=>{
  const ctx=ctxEv();
  const reglas=vm.runInContext('AW_RULES',ctx);
  const cobertura=(asistencias,nivel)=>{
    const regla=reglas[nivel];
    return asistencias<regla.asistenciasConVuelo
      ? `${regla.asistenciasConVuelo-asistencias} restante(s)`
      : 'Sin cobertura';
  };
  // El caso reportado: fue a una AW en su etapa anterior y a ninguna desde que
  // volvió. Su cupo tiene que estar intacto.
  const todas=[{fields:{'Edición AW':'2023'}}];
  const deHoy=todas.filter(r=>!ctx.awDeEtapaAnterior(ctx.getEdicionAW(r.fields),'2025-02-01'));
  assert.equal(deHoy.length,0,'la de su etapa anterior no cuenta para hoy');
  ['Spark','Ray','Lightning'].forEach(nivel=>{
    assert.equal(cobertura(todas.length,nivel),'Sin cobertura',`${nivel}: antes se quedaba sin vuelo`);
    assert.equal(cobertura(deHoy.length,nivel),'1 restante(s)',`${nivel}: ahora conserva el suyo`);
  });
  // Y si YA fue a una desde que volvió, su cupo sí está usado: el arreglo no
  // regala cobertura, solo deja de descontar la vieja.
  const yaFue=[{fields:{'Edición AW':'2023'}},{fields:{'Edición AW':'2026'}}]
    .filter(r=>!ctx.awDeEtapaAnterior(ctx.getEdicionAW(r.fields),'2025-02-01'));
  assert.equal(cobertura(yaFue.length,'Ray'),'Sin cobertura');
  // En Thunder, que tiene dos, le queda una.
  assert.equal(cobertura(yaFue.length,'Thunder'),'1 restante(s)');
});

test('a quien nunca se fue no le cambia nada',()=>{
  const ctx=ctxEv();
  sembrar(ctx,'cachePersonasRaw',[SIEMPRE]);
  // Sin reingreso no hay con qué comparar: todo es de su única etapa.
  assert.equal(ctx.awDeEtapaAnterior('2021',ctx.reingresoDe('Sigue Acá')),false);
  assert.equal(ctx.esDeEtapaAnterior('2021-05-01',ctx.finEtapaPreviaDe('Sigue Acá')),false);
});

test('la marca dice que es historial, no que haya que borrarlo',()=>{
  const ctx=ctxEv();
  const chip=ctx.chipEtapaAnterior();
  assert.match(chip,/etapa anterior/);
  assert.match(chip,/no cuenta para lo de hoy/);
});

// ── Nada se pierde ──
// Un contador que dice "0 viajes" con un viaje listado abajo se lee como si se
// hubiera borrado algo. El número tiene que explicar a dónde fue el resto.

test('el contador dice cuántos quedaron en la etapa anterior',()=>{
  const ctx=ctxEv();
  assert.equal(ctx.conteoConEtapaAnterior(0,1,'viaje','viajes'),'0 viajes · 1 de su etapa anterior');
  assert.equal(ctx.conteoConEtapaAnterior(2,3,'asistencia','asistencias'),'2 asistencias · 3 de su etapa anterior');
  assert.equal(ctx.conteoConEtapaAnterior(1,1,'viaje','viajes'),'1 viaje · 1 de su etapa anterior');
});

test('sin etapa anterior, el contador queda como siempre',()=>{
  const ctx=ctxEv();
  // A quien nunca se fue no se le agrega ruido.
  assert.equal(ctx.conteoConEtapaAnterior(3,0,'viaje','viajes'),'3 viajes');
  assert.equal(ctx.conteoConEtapaAnterior(1,0,'viaje','viajes'),'1 viaje');
  assert.equal(ctx.conteoConEtapaAnterior(0,0,'viaje','viajes'),'0 viajes');
});
