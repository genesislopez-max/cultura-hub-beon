'use strict';
// El Hardware Bonus se habilita por tiempo EN EL NIVEL, no por antigüedad en
// BEON: Thunder a los 12 meses en el nivel, Storm a los 6. Y como es un tope de
// única vez, quien ya lo gastó entero no vuelve a aplicar.
//
// El dato de "desde cuándo está en el nivel" sale de "Historial Loyalty", que
// solo tiene los cambios que pasaron por el Hub. De quien ya estaba en ese
// nivel desde antes no hay fecha, y eso NO se completa con una inventada.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js']);

const HOY='2026-12-14';
const persona=(nombre,nivel,extra={})=>({id:'p-'+nombre,fields:{Nombre:nombre,
  'Rol en empresa':'Engineer','Fecha de ingreso':'2020-01-01','Nivel Loyalty':nivel,...extra}});
const cambio=(nombre,nivelNuevo,fecha)=>({id:'h-'+nombre+fecha,
  fields:{Persona:nombre,'Nivel anterior':'Lightning','Nivel nuevo':nivelNuevo,Fecha:fecha}});
const asignacion=(nombre,monto)=>({id:'a-'+nombre+monto,
  fields:{Persona:nombre,Beneficio:'Hardware Bonus',Monto:monto,Estado:'Activo'}});
const CATALOGO=[{id:'b1',fields:{Beneficio:'Hardware Bonus',Valor:500,Grupo:'Engineers'}}];

function panorama({personas,historial=[],asignaciones=[],grupo,tem}){
  return ctx.panoramaHardwareBonus({nombreBeneficio:'Hardware Bonus',tope:500,
    personas,historial,asignaciones,catalogo:CATALOGO,grupo,tem,hoy:HOY});
}

// ── Meses cumplidos ──

test('el mes se cumple el día, no antes',()=>{
  assert.equal(ctx.mesesCumplidos('2026-01-15','2026-07-14'),5);
  assert.equal(ctx.mesesCumplidos('2026-01-15','2026-07-15'),6);
  assert.equal(ctx.mesesCumplidos('2025-12-14','2026-12-14'),12);
});

test('no se cuelga con una fecha que no es una fecha',()=>{
  assert.equal(ctx.mesesCumplidos('','2026-12-14'),null);
  assert.equal(ctx.mesesCumplidos('2026-12','2026-12-14'),null);
  assert.equal(ctx.mesesCumplidos(),null);
});

// ── Desde cuándo está en el nivel ──

test('toma el último cambio AL nivel en el que está hoy',()=>{
  const h=[cambio('Ana','Thunder','2024-01-10'),
           cambio('Ana','Storm','2025-03-01'),
           cambio('Ana','Thunder','2025-09-20')];   // volvió a Thunder
  assert.equal(ctx.enNivelDesde('Ana','Thunder',h),'2025-09-20');
});

test('un acento o una mayúscula de diferencia no pierden el registro',()=>{
  const h=[{id:'h1',fields:{Persona:'Jesús Figueroa','Nivel nuevo':'storm',Fecha:'2026-01-10'}}];
  assert.equal(ctx.enNivelDesde('Jesus Figueroa','Storm',h),'2026-01-10');
});

test('sin registro devuelve vacío, no una fecha inventada',()=>{
  assert.equal(ctx.enNivelDesde('Ana','Storm',[cambio('Ana','Thunder','2024-01-10')]),'');
  assert.equal(ctx.enNivelDesde('Ana','Storm',[]),'');
});

// ── Los grupos del panorama ──

test('Thunder aplica a los 12 meses en el nivel',()=>{
  const g=panorama({personas:[persona('Ana','Thunder')],
    historial:[cambio('Ana','Thunder','2025-12-14')]});
  assert.equal(g.aplican.length,1);
  assert.equal(g.aplican[0].meses,12);
});

test('Thunder a los 11 meses todavía espera, y se dice cuánto falta',()=>{
  // Del 14 de enero al 14 de diciembre: 11 meses cumplidos, falta 1.
  const g=panorama({personas:[persona('Ana','Thunder')],
    historial:[cambio('Ana','Thunder','2026-01-14')]});
  assert.equal(g.aplican.length,0);
  assert.equal(g.esperando.length,1);
  assert.equal(g.esperando[0].meses,11);
  assert.equal(g.esperando[0].faltan,1);
});

test('Storm aplica a los 6 meses, no a los 12',()=>{
  const g=panorama({personas:[persona('Ana','Storm')],
    historial:[cambio('Ana','Storm','2026-06-14')]});
  assert.equal(g.aplican.length,1);
  assert.equal(g.aplican[0].requisito,6);
});

test('los niveles de abajo no entran a ninguna lista',()=>{
  const g=panorama({personas:[persona('Ana','Spark'),persona('Juan','Ray'),persona('Eva','Lightning')],
    historial:[cambio('Ana','Spark','2020-01-01')]});
  assert.equal(g.aplican.length+g.esperando.length+g.sinFecha.length,0);
});

test('sin fecha de cambio se lista aparte, no como que aplica ni como que no',()=>{
  const g=panorama({personas:[persona('Ana','Storm')],historial:[]});
  assert.equal(g.aplican.length,0);
  assert.equal(g.esperando.length,0);
  assert.equal(g.sinFecha.length,1);
  assert.equal(g.sinFecha[0].requisito,6);
});

// ── El tope ──

test('quien gastó el tope entero queda bloqueado',()=>{
  const g=panorama({personas:[persona('Ana','Storm')],
    historial:[cambio('Ana','Storm','2025-01-01')],
    asignaciones:[asignacion('Ana',500)]});
  assert.equal(g.aplican.length,0);
  assert.equal(g.agotaron.length,1);
  assert.equal(g.agotaron[0].usado,500);
});

test('varias compras suman contra el mismo tope',()=>{
  const g=panorama({personas:[persona('Ana','Storm')],
    historial:[cambio('Ana','Storm','2025-01-01')],
    asignaciones:[asignacion('Ana',300),asignacion('Ana',200)]});
  assert.equal(g.agotaron.length,1);
  assert.equal(g.agotaron[0].usado,500);
});

test('quien gastó una parte figura con el saldo que le queda',()=>{
  const g=panorama({personas:[persona('Ana','Storm')],
    historial:[cambio('Ana','Storm','2025-01-01')],
    asignaciones:[asignacion('Ana',180)]});
  assert.equal(g.agotaron.length,0);
  assert.equal(g.conSaldo.length,1);
  assert.equal(g.conSaldo[0].restante,320);
});

test('una compra marcada inactiva igual consumió el tope',()=>{
  // El dinero ya se gastó aunque después se marcara inactiva la fila.
  const a=asignacion('Ana',500); a.fields.Estado='Inactivo';
  const g=panorama({personas:[persona('Ana','Storm')],
    historial:[cambio('Ana','Storm','2025-01-01')],asignaciones:[a]});
  assert.equal(g.agotaron.length,1);
});

test('las asignaciones de otro beneficio no cuentan',()=>{
  const otra={id:'x',fields:{Persona:'Ana',Beneficio:'Udemy Courses',Monto:500}};
  const g=panorama({personas:[persona('Ana','Storm')],
    historial:[cambio('Ana','Storm','2025-01-01')],asignaciones:[otra]});
  assert.equal(g.agotaron.length,0);
  assert.equal(g.aplican.length,1);
});

// ── A quién se mira ──

test('quien ya dejó BEON no figura',()=>{
  const g=panorama({personas:[persona('Ana','Storm',{'Fecha de egreso':'2026-06-30'})],
    historial:[cambio('Ana','Storm','2025-01-01')]});
  assert.equal(g.aplican.length,0);
});

test('quien todavía no ingresó tampoco',()=>{
  const g=panorama({personas:[persona('Ana','Storm',{'Fecha de ingreso':'2027-03-01'})],
    historial:[cambio('Ana','Storm','2025-01-01')]});
  assert.equal(g.aplican.length,0);
});

test('el filtro por grupo acota la lista',()=>{
  const core=persona('Eva','Storm',{'Rol en empresa':'Core Team'});
  const h=[cambio('Ana','Storm','2025-01-01'),cambio('Eva','Storm','2025-01-01')];
  const eng=panorama({personas:[persona('Ana','Storm'),core],historial:h,grupo:'Engineers'});
  assert.equal(eng.aplican.map(p=>p.nombre).join(','),'Ana');
  const ct=panorama({personas:[persona('Ana','Storm'),core],historial:h,grupo:'Core Team'});
  assert.equal(ct.aplican.map(p=>p.nombre).join(','),'Eva');
});

test('el filtro por TEM también',()=>{
  const g=panorama({personas:[persona('Ana','Storm',{Manager:'TEM Uno'}),
                              persona('Juan','Storm',{Manager:'TEM Dos'})],
    historial:[cambio('Ana','Storm','2025-01-01'),cambio('Juan','Storm','2025-01-01')],
    tem:'TEM Dos'});
  assert.equal(g.aplican.map(p=>p.nombre).join(','),'Juan');
});

// ── El orden con el que se lee ──

test('los que aplican van del que espera hace más tiempo al que menos',()=>{
  const g=panorama({personas:[persona('Ana','Storm'),persona('Juan','Storm'),persona('Eva','Storm')],
    historial:[cambio('Ana','Storm','2026-01-01'),
               cambio('Juan','Storm','2024-01-01'),
               cambio('Eva','Storm','2025-01-01')]});
  assert.equal(g.aplican.map(p=>p.nombre).join(','),'Juan,Eva,Ana');
});

test('los que esperan van del que está más cerca de cumplir al que menos',()=>{
  const g=panorama({personas:[persona('Ana','Thunder'),persona('Juan','Thunder')],
    historial:[cambio('Ana','Thunder','2026-10-01'),cambio('Juan','Thunder','2026-02-01')]});
  assert.equal(g.esperando.map(p=>p.nombre).join(','),'Juan,Ana');
});

// ── Los textos ──

test('cuánto falta se dice en singular y en plural',()=>{
  assert.equal(ctx.textoFaltaHardware(1),'en 1 mes');
  assert.equal(ctx.textoFaltaHardware(4),'en 4 meses');
  assert.equal(ctx.textoFaltaHardware(0),'ya cumple');
});

test('el aviso del tope agotado dice cuánto usó y de cuánto',()=>{
  const t=ctx.textoTopeHardwareAgotado('Ana Perez',500,500);
  assert.match(t,/Ana Perez/);
  assert.match(t,/\$500 de \$500/);
  assert.match(t,/agotó el tope/);
});

// ── Que no reviente ──

test('sin personas ni asignaciones devuelve los grupos vacíos',()=>{
  const g=ctx.panoramaHardwareBonus({});
  assert.equal(g.aplican.length+g.esperando.length+g.sinFecha.length
    +g.conSaldo.length+g.agotaron.length,0);
});
