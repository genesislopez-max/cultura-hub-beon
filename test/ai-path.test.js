'use strict';
// AI Path: el programa de cursos de IA, pagado en cuotas mensuales. Se carga
// como un beneficio propio (no como Certifications), un registro por cuota.
// Accounting tiene sólo el mes de cada pago.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js','side-panel.js']);

test('AI Path es "Por uso": cada cuota es un pago aparte', ()=>{
  for(const n of ['AI Path','AI-Path','Ai path 2025']){
    assert.equal(ctx.esBeneficioAIPath(n),true,n);
    assert.equal(ctx.periodicidadBenef(n),'porUso',n);
  }
  // No se confunde con AI Tools, que es mensual.
  assert.equal(ctx.esBeneficioAIPath('AI Tools'),false);
  assert.equal(ctx.periodicidadBenef('AI Tools'),'mensual');
});

test('cuatro cuotas de AI Path no disparan el aviso de períodos superpuestos', ()=>{
  assert.equal(ctx.esBeneficioDePeriodo('AI Path'),false);
});

test('no es Certifications: no consume el tope anual de capacitación', ()=>{
  assert.equal(ctx.esBeneficioCertifications('AI Path'),false);
});

test('la fila dice el mes del pago, sin inventar el día', ()=>{
  const txt=ctx.periodoBenefAsignado({Estado:'Activo','Fecha activación':'2024-09-01'},'AI Path','');
  assert.equal(txt,'Pago de sept 2024');
  assert.equal(ctx.periodoBenefAsignado({Estado:'Activo'},'AI Path',''),'Sin fecha registrada');
});

test('el catálogo lo muestra por cuota', ()=>{
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'AI Path',Valor:50},'Engineers'),'$50 c/u');
});

// Decisión de People: AI Path no consume el "Tope anual beneficios" de la
// persona. Pero sigue apareciendo en su lista de beneficios: son preguntas
// distintas, y por eso son dos funciones.
test('AI Path no suma contra el tope anual de beneficios', ()=>{
  const catalogo=[
    {id:'recAIP',fields:{Beneficio:'AI Path',Valor:50}},
    {id:'recTER',fields:{Beneficio:'Terapia',Valor:600}},
  ];
  const asignaciones=[
    {fields:{Persona:'Ana',Beneficio:['recAIP'],Monto:50}},
    {fields:{Persona:'Ana',Beneficio:['recAIP'],Monto:50}},
    {fields:{Persona:'Ana',Beneficio:['recTER'],Monto:600}},
  ];
  assert.equal(ctx.consumeTopeBeneficios('AI Path'),false);
  assert.equal(ctx.sumarMontosAsignados(asignaciones,catalogo),600);
});

test('pero sigue en la lista de beneficios de la persona', ()=>{
  assert.equal(ctx.vaEnListaDeBeneficios('AI Path'),true);
  assert.equal(ctx.vaEnListaDeBeneficios('Terapia'),true);
  // Las certificaciones siguen aparte, en su propia sección.
  assert.equal(ctx.vaEnListaDeBeneficios('Courses/Certifications'),false);
  assert.equal(ctx.consumeTopeBeneficios('Courses/Certifications'),false);
});
