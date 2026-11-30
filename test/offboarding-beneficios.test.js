'use strict';
// Al registrar un offboarding, los beneficios de la persona pasan solos a
// Inactivo con su fecha de salida. Lo delicado no es escribir: es elegir QUÉ
// escribir. Una automación que toca de más pisa datos que alguien cargó a
// propósito, y una que toca de menos deja justo el problema que vino a
// resolver.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function ctxOff(){
  return loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js','side-panel.js']);
}

const EGRESO='2026-05-15';
const asig=(id,fields)=>({id,fields:{Persona:'Se Va',Beneficio:['bAI'],...fields}});

// ── Qué se cierra ──

test('se cierran las que seguían corriendo',()=>{
  const ctx=ctxOff();
  const sel=ctx.asignacionesACerrarPorEgreso([
    asig('a1',{Estado:'Activo','Fecha activación':'2023-05-01'}),
    asig('a2',{Estado:'Activo','Fecha activación':'2024-02-10'}),
  ],EGRESO);
  assert.equal(sel.map(a=>a.id).join('|'),'a1|a2');
});

test('una asignación sin Estado cuenta como activa',()=>{
  const ctx=ctxOff();
  const sel=ctx.asignacionesACerrarPorEgreso([asig('a1',{'Fecha activación':'2023-05-01'})],EGRESO);
  assert.equal(sel.length,1);
});

test('una sin fecha de activación también se cierra',()=>{
  const ctx=ctxOff();
  // No se puede fechar, pero la persona se fue: dejarla corriendo sería
  // exactamente el caso que esto viene a resolver.
  const sel=ctx.asignacionesACerrarPorEgreso([asig('a1',{Estado:'Activo'})],EGRESO);
  assert.equal(sel.length,1);
});

// ── Qué NO se toca ──

test('no se pisa una baja que cargó alguien a mano',()=>{
  const ctx=ctxOff();
  // Ese dato lo puso una persona a propósito, con su motivo. La automación no
  // tiene por qué reemplazarlo por "Salida de BEON".
  const sel=ctx.asignacionesACerrarPorEgreso([
    asig('a1',{Estado:'Inactivo','Fecha activación':'2022-03-01','Fecha de baja':'2022-12-11','Motivo de baja':'Dropped Classes'}),
    asig('a2',{Estado:'Activo','Fecha activación':'2023-05-01'}),
  ],EGRESO);
  assert.equal(sel.map(a=>a.id).join('|'),'a2');
});

test('no se toca una pausada: no terminó, está en pausa',()=>{
  const ctx=ctxOff();
  const sel=ctx.asignacionesACerrarPorEgreso([asig('a1',{Estado:'En pausa','Fecha activación':'2023-05-01'})],EGRESO);
  assert.equal(sel.length,0);
});

test('no se toca lo activado DESPUÉS de la salida',()=>{
  const ctx=ctxOff();
  // Es de la etapa siguiente de alguien que se fue y volvió: cerrarla con la
  // fecha del egreso anterior la daría de baja antes de empezar.
  const sel=ctx.asignacionesACerrarPorEgreso([
    asig('vieja',{Estado:'Activo','Fecha activación':'2023-05-01'}),
    asig('nueva',{Estado:'Activo','Fecha activación':'2026-10-05'}),
  ],EGRESO);
  assert.equal(sel.map(a=>a.id).join('|'),'vieja');
});

test('el mismo día de la salida sí se cierra: es su último día',()=>{
  const ctx=ctxOff();
  const sel=ctx.asignacionesACerrarPorEgreso([asig('a1',{Estado:'Activo','Fecha activación':EGRESO})],EGRESO);
  assert.equal(sel.length,1);
});

// ── Deshacer el egreso ──

test('se reabre solo lo que cerró el Hub con esa fecha',()=>{
  const ctx=ctxOff();
  const sel=ctx.asignacionesAReabrirPorEgreso([
    asig('auto',{Estado:'Inactivo','Fecha de baja':EGRESO,'Motivo de baja':'Salida de BEON'}),
    // Misma fecha, pero la cargó una persona con su motivo: no se toca
    asig('aMano',{Estado:'Inactivo','Fecha de baja':EGRESO,'Motivo de baja':'Dropped Classes'}),
    // La cerró el Hub, pero por OTRO egreso anterior
    asig('otraFecha',{Estado:'Inactivo','Fecha de baja':'2024-01-01','Motivo de baja':'Salida de BEON'}),
    asig('activa',{Estado:'Activo','Fecha activación':'2023-05-01'}),
  ],EGRESO);
  assert.equal(sel.map(a=>a.id).join('|'),'auto');
});

test('cerrar y reabrir son inversas: lo cerrado es exactamente lo que vuelve',()=>{
  const ctx=ctxOff();
  const antes=[
    asig('a1',{Estado:'Activo','Fecha activación':'2023-05-01'}),
    asig('a2',{Estado:'Activo','Fecha activación':'2024-02-10'}),
    asig('aMano',{Estado:'Inactivo','Fecha de baja':'2022-12-11','Motivo de baja':'Dropped Classes'}),
  ];
  const cerradas=ctx.asignacionesACerrarPorEgreso(antes,EGRESO);
  // Lo que el Hub escribiría en cada una
  const despues=antes.map(a=>cerradas.includes(a)
    ?{...a,fields:{...a.fields,Estado:'Inactivo','Fecha de baja':EGRESO,'Motivo de baja':'Salida de BEON'}}
    :a);
  const reabiertas=ctx.asignacionesAReabrirPorEgreso(despues,EGRESO);
  assert.equal(reabiertas.map(a=>a.id).join('|'),cerradas.map(a=>a.id).join('|'));
});

// ── Cómo se avisa ──

test('el toast dice cuántos beneficios se tocaron',()=>{
  const ctx=ctxOff();
  // Una escritura en varios registros a la vez no puede pasar en silencio.
  assert.match(ctx.textoBeneficiosCerrados(2),/2 beneficios pasaron a Inactivo/);
  assert.match(ctx.textoBeneficiosCerrados(1),/1 beneficio pasó a Inactivo/);
  assert.equal(ctx.textoBeneficiosCerrados(0),'','sin nada que decir, no se dice nada');
  assert.match(ctx.textoBeneficiosReabiertos(3),/3 beneficios vuelven a Activo/);
  assert.match(ctx.textoBeneficiosReabiertos(1),/1 beneficio vuelve a Activo/);
});

test('el motivo de la salida se lee sin el prefijo "Baja:"',()=>{
  const ctx=ctxOff();
  // "Inactivo desde X · Salida de BEON", no "· Baja: Salida de BEON".
  const t=ctx.periodoBenefAsignado(
    {Estado:'Inactivo','Fecha activación':'2023-05-01','Fecha de baja':EGRESO,'Motivo de baja':'Salida de BEON'},'AI Tools','');
  assert.match(t,/^Inactivo desde 15 de may de 2026 · Salida de BEON/);
  assert.doesNotMatch(t,/Baja: Salida/);
  // Los demás motivos sí lo llevan, para distinguirlos del hecho de irse
  const otro=ctx.periodoBenefAsignado(
    {Estado:'Inactivo','Fecha de baja':EGRESO,'Motivo de baja':'Dropped Classes'},'AI Tools','');
  assert.match(otro,/· Baja: Dropped Classes/);
});
