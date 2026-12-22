'use strict';
// Dos períodos del mismo beneficio NO pueden correr a la vez: nadie tiene dos
// veces Clases de Inglés al mismo tiempo. Si se pisan, alguna fecha está mal.
//
// El caso reportado: Facundo Benielli con dos registros de Clases de Inglés,
// uno del 06/04/2021 al 26/08/2026 y otro del 04/06/2021 al 11/12/2021. El
// primero lo muestra más de 5 años en clases y se come entero al segundo. Y
// encima 06/04 y 04/06 son los mismos números con el día y el mes cruzados,
// así que puede ser un mismo registro cargado dos veces.
//
// El Hub no corrige: no tiene cómo saber cuál de las dos fechas está mal.
// Avisa, que es lo que hace falta para ir a mirarlo.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js']);

// Los dos registros del reporte.
const FACUNDO=[
  {id:'a1',desde:'2021-04-06',hasta:'2026-08-26'},
  {id:'a2',desde:'2021-06-04',hasta:'2021-12-11'},
];

// ── Cuándo dos períodos se pisan ──

test('un período adentro de otro se pisa',()=>{
  assert.equal(ctx.periodosSePisan(FACUNDO[0],FACUNDO[1]),true);
  assert.equal(ctx.periodosSePisan(FACUNDO[1],FACUNDO[0]),true,'da igual el orden');
});

test('dejar y volver no es pisarse',()=>{
  // Arrancó, dejó en diciembre, volvió en marzo: dos períodos limpios.
  assert.equal(ctx.periodosSePisan(
    {id:'a',desde:'2021-04-06',hasta:'2021-12-11'},
    {id:'b',desde:'2022-03-01',hasta:'2022-11-30'}),false);
});

test('volver el mismo día que terminó el anterior tampoco',()=>{
  // Es contiguo, no simultáneo: no hay nada que avisar.
  assert.equal(ctx.periodosSePisan(
    {id:'a',desde:'2021-04-06',hasta:'2021-12-11'},
    {id:'b',desde:'2021-12-11',hasta:'2022-06-01'}),false);
});

test('un período sin baja sigue corriendo y se pisa con todo lo posterior',()=>{
  assert.equal(ctx.periodosSePisan(
    {id:'a',desde:'2021-04-06',hasta:''},
    {id:'b',desde:'2023-01-01',hasta:'2023-06-01'}),true);
});

test('sin fecha de alta no hay período que comparar',()=>{
  // Falta el dato: inventar que se pisa sería afirmar algo que no se sabe.
  assert.equal(ctx.periodosSePisan({id:'a',desde:'',hasta:'2021-12-11'},FACUNDO[0]),false);
  assert.equal(ctx.periodosSePisan(null,FACUNDO[0]),false);
});

// ── Los pares, en orden cronológico ──

test('encuentra el par del caso reportado',()=>{
  const pares=ctx.paresQueSePisan(FACUNDO);
  assert.equal(pares.length,1);
});

test('el par sale del más viejo al más nuevo',()=>{
  // El aviso habla del "primero" y del "segundo": si salieran en el orden en
  // que están cargados, esas palabras señalarían al período equivocado.
  const pares=ctx.paresQueSePisan([FACUNDO[1],FACUNDO[0]]);
  assert.equal(pares[0][0].desde,'2021-04-06');
  assert.equal(pares[0][1].desde,'2021-06-04');
});

test('tres períodos limpios no dan ningún par',()=>{
  assert.equal(ctx.paresQueSePisan([
    {id:'a',desde:'2021-01-01',hasta:'2021-06-01'},
    {id:'b',desde:'2022-01-01',hasta:'2022-06-01'},
    {id:'c',desde:'2023-01-01',hasta:'2023-06-01'},
  ]).length,0);
});

test('no revienta con listas vacías',()=>{
  assert.equal(ctx.paresQueSePisan([]).length,0);
  assert.equal(ctx.paresQueSePisan().length,0);
});

// ── El día y el mes cruzados ──

test('06/04 y 04/06 del mismo año son los mismos números cruzados',()=>{
  assert.equal(ctx.fechasConDiaYMesCruzados('2021-04-06','2021-06-04'),true);
});

test('años distintos no son el mismo dato cargado dos veces',()=>{
  assert.equal(ctx.fechasConDiaYMesCruzados('2021-04-06','2022-06-04'),false);
});

test('la misma fecha no tiene nada de cruzado',()=>{
  assert.equal(ctx.fechasConDiaYMesCruzados('2021-04-06','2021-04-06'),false);
});

test('con día y mes iguales no hay nada que cruzar',()=>{
  // 05/05 leído al revés sigue siendo 05/05.
  assert.equal(ctx.fechasConDiaYMesCruzados('2021-05-05','2021-05-05'),false);
});

test('un día que no puede ser mes no se confunde',()=>{
  // 26/04 al revés sería el mes 26: no existe, así que ese 26 no se confundió
  // con nada. Aunque llegue la fecha dada vuelta, no es un cruce.
  assert.equal(ctx.fechasConDiaYMesCruzados('2021-04-26','2021-26-04'),false);
  assert.equal(ctx.fechasConDiaYMesCruzados('2021-26-04','2021-04-26'),false);
});

test('lo detecta en el alta o en la baja',()=>{
  const porAlta=ctx.paresConFechaCruzada(FACUNDO);
  assert.equal(porAlta.length,1,'el caso reportado está cruzado en el alta');
  const porBaja=ctx.paresConFechaCruzada([
    {id:'a',desde:'2021-01-01',hasta:'2021-04-06'},
    {id:'b',desde:'2021-01-01',hasta:'2021-06-04'},
  ]);
  assert.equal(porBaja.length,1);
});

test('no cruza un alta con una baja',()=>{
  // Sería otra cosa, no el mismo dato cargado dos veces.
  assert.equal(ctx.paresConFechaCruzada([
    {id:'a',desde:'2021-04-06',hasta:'2022-01-01'},
    {id:'b',desde:'2023-01-01',hasta:'2021-06-04'},
  ]).length,0);
});

// ── Qué dice el aviso ──

test('el aviso nombra los dos períodos y dice qué revisar',()=>{
  const t=ctx.avisoPeriodosBenef(FACUNDO);
  assert.match(t,/Dos períodos se superponen/);
  assert.match(t,/06 de abr de 2021 al 26 de ago de 2026/);
  assert.match(t,/04 de jun de 2021 al 11 de dic de 2021/);
  assert.match(t,/la baja del primero tendría que ser anterior al alta del segundo/);
});

test('y además avisa lo del día y el mes cruzados',()=>{
  assert.match(ctx.avisoPeriodosBenef(FACUNDO),
    /06 de abr de 2021 y 04 de jun de 2021 son los mismos números con el día y el mes cambiados de lugar/);
});

test('sin nada raro no dice nada',()=>{
  // Un aviso que aparece siempre deja de leerse.
  assert.equal(ctx.avisoPeriodosBenef([
    {id:'a',desde:'2021-01-01',hasta:'2021-06-01'},
    {id:'b',desde:'2022-01-01',hasta:'2022-06-01'},
  ]),'');
  assert.equal(ctx.avisoPeriodosBenef([]),'');
});

test('un período sin baja se nombra como lo que es',()=>{
  const t=ctx.avisoPeriodosBenef([
    {id:'a',desde:'2021-04-06',hasta:''},
    {id:'b',desde:'2023-01-01',hasta:'2023-06-01'},
  ]);
  assert.match(t,/del 06 de abr de 2021, sin baja cargada/);
});

test('con muchos pares no enumera todo, dice cuántos son',()=>{
  // El de arriba se pisa con los otros dos; esos dos entre sí no (uno termina
  // en enero y el otro arranca en junio). Son 2 pares, no 3.
  const t=ctx.avisoPeriodosBenef([
    {id:'a',desde:'2021-01-01',hasta:'2025-01-01'},
    {id:'b',desde:'2021-06-01',hasta:'2022-01-01'},
    {id:'c',desde:'2022-06-01',hasta:'2023-01-01'},
  ]);
  assert.match(t,/2 pares de períodos que se superponen/);
});

// ── Y qué filas marcar ──

test('marca las dos filas del par',()=>{
  const ids=ctx.idsDePeriodosQueSePisan(FACUNDO);
  assert.equal(ids.has('a1'),true);
  assert.equal(ids.has('a2'),true);
});

test('no marca la fila que está bien',()=>{
  const ids=ctx.idsDePeriodosQueSePisan([
    ...FACUNDO,
    {id:'a3',desde:'2027-01-01',hasta:'2027-06-01'},
  ]);
  assert.equal(ids.has('a3'),false,'ese período no se pisa con ninguno');
  assert.equal(ids.size,2);
});

// ── Dónde corresponde mirar esto ──

test('se revisa en los beneficios que describen un período',()=>{
  assert.equal(ctx.esBeneficioDePeriodo('Clases de Inglés'),true);
  assert.equal(ctx.esBeneficioDePeriodo('Terapia'),true);
});

// Reportado: Anthony Dugarte con AI Tools $10 desde el 19/04/2023 y otros $10
// desde el 10/06/2026. Es una ampliación: las dos corren juntas y suman $20/mes.
test('AI Tools NO se revisa: sus asignaciones se suman',()=>{
  assert.equal(ctx.esBeneficioDePeriodo('AI Tools'),false);
  assert.equal(ctx.esBeneficioDePeriodo('AI Tools – Claude'),false);
});

// Reportado: Enrique Arrieta con más de un workshop. Cada workshop es un
// evento puntual, no un período.
test('los workshops NO se revisan: son de uso único',()=>{
  for(const n of ['Workshop','Workshops','Workshops técnicos','Talleres']){
    assert.equal(ctx.esBeneficioDePeriodo(n),false,n);
    assert.equal(ctx.periodicidadBenef(n),'porUso',n);
  }
});

test('y NO en los que se pagan por unidad',()=>{
  // Dos cursos de Udemy el mismo mes no es un error, son dos cursos. Y las
  // credenciales recompartidas se superponen por definición: ese es el punto.
  assert.equal(ctx.esBeneficioDePeriodo('Udemy'),false);
  assert.equal(ctx.esBeneficioDePeriodo("O'Reilly"),false);
  assert.equal(ctx.esBeneficioDePeriodo('Pluralsight'),false);
  assert.equal(ctx.esBeneficioDePeriodo('Hardware Bonus'),false);
  assert.equal(ctx.esBeneficioDePeriodo('Blogpost'),false);
});
