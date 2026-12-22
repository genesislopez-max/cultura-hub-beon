'use strict';
// En el catálogo de beneficios convivían "/año", "c/u", "de tope" y "/mes" sin
// una etiqueta que dijera de qué tipo es cada uno, y Certifications se leía
// "c/u" en la tarjeta pero "Presupuesto usado (anual)" en la ficha. Ahora una
// sola función decide la periodicidad y la tarjeta la muestra siempre igual.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function ctxBenef(presupuesto){
  const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js','side-panel.js']);
  ctx.__p=presupuesto||[];
  vm.runInContext('cachePresupuestoLoyalty=__p',ctx);
  return ctx;
}

test('cada beneficio tiene una periodicidad: Anual, Mensual, Única vez o Por uso', ()=>{
  const ctx=ctxBenef();
  const casos={
    'Terapia':'anual',
    'Clases de Inglés':'anual',
    'Courses/Certifications':'anual',
    'Certifications Sponsorship':'anual',
    'AI Tools':'mensual',
    'Hardware Bonus':'unica',
    "O'Reilly":'porUso',
    'Pluralsight':'porUso',
    'Udemy Courses':'porUso',
    'Blogpost':'porUso',
  };
  for(const [nombre,esperado] of Object.entries(casos))
    assert.equal(ctx.periodicidadBenef(nombre),esperado,nombre);
});

test('la tarjeta lleva la etiqueta de periodicidad, con la explicación al pasar el mouse', ()=>{
  const ctx=ctxBenef();
  const html=ctx.chipPeriodicidadBenef('Courses/Certifications');
  assert.match(html,/>Anual</);
  assert.match(html,/Tope anual según el nivel/);
  assert.match(ctx.chipPeriodicidadBenef('Hardware Bonus'),/>Única vez</);
  assert.match(ctx.chipPeriodicidadBenef('AI Tools'),/>Mensual</);
  assert.match(ctx.chipPeriodicidadBenef('Udemy Courses'),/>Por uso</);
});

test('Certifications muestra el tope anual por nivel de su grupo, no el Valor "c/u"', ()=>{
  const ctx=ctxBenef([
    {fields:{Grupo:'Engineers',Nivel:'Spark','Tope anual capacitación':300}},
    {fields:{Grupo:'Engineers',Nivel:'Storm','Tope anual capacitación':1000}},
    {fields:{Grupo:'Core Team',Nivel:'Spark','Tope anual capacitación':500}},
  ]);
  const f={Beneficio:'Courses/Certifications',Valor:400};
  assert.equal(ctx.montoCatalogoBenef(f,'Engineers'),'$300 a $1.000/año');
  assert.equal(ctx.montoCatalogoBenef(f,'Core Team'),'$500/año');
  // Los demás no cambian.
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Terapia',Valor:600},'Engineers'),'$600/año');
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Udemy Courses',Valor:50},'Engineers'),'$50 c/u');
  // O'Reilly/Pluralsight son Por uso, como Udemy: "c/u".
  assert.equal(ctx.montoCatalogoBenef({Beneficio:"O'Reilly",Valor:300},'Engineers'),'$300 c/u');
  assert.match(ctx.chipPeriodicidadBenef('Pluralsight'),/>Por uso</);
});
