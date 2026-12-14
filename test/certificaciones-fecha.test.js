'use strict';
// Courses / Certifications Sponsorship no es un beneficio que "esté activo
// desde" una fecha: es un tope anual que se gasta por uso — cada curso o
// certificación se usa un día y consume parte del cupo. En la sección de la
// card la fecha iba sin ninguna etiqueta, así que la fila mostraba una fecha
// suelta que no decía qué representaba.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js','side-panel.js']);

// ── La fila de la sección Certifications Sponsorship ──

test('la fecha dice que el beneficio se usó ese día',()=>{
  assert.equal(ctx.fechaCertTexto({fecha:'2026-07-01'}),'Utilizado el 01 de jul de 2026');
});

test('no dice "Activo desde", que es lo de un beneficio que corre en el tiempo',()=>{
  assert.doesNotMatch(ctx.fechaCertTexto({fecha:'2026-07-01'}),/Activo desde/);
});

test('sin fecha lo dice, en vez de dejar la etiqueta colgada',()=>{
  assert.equal(ctx.fechaCertTexto({fecha:''}),'Sin fecha registrada');
  assert.equal(ctx.fechaCertTexto({}),'Sin fecha registrada');
  assert.equal(ctx.fechaCertTexto(),'Sin fecha registrada');
});

test('vale igual venga de Beneficios o de Capacitaciones',()=>{
  // Las dos fuentes de la sección: en las dos la fecha es cuándo se usó.
  assert.equal(ctx.fechaCertTexto({fecha:'2026-03-10',origen:'Beneficios'}),'Utilizado el 10 de mar de 2026');
  assert.equal(ctx.fechaCertTexto({fecha:'2026-03-10',origen:'Capacitaciones'}),'Utilizado el 10 de mar de 2026');
});

// ── Una sola palabra en todo el Hub ──

test('la etiqueta del período usa la misma palabra para estos beneficios',()=>{
  const f={'Fecha activación':'2026-03-10',Estado:'Activo'};
  for(const nombre of ['Courses / Certifications Sponsorship','Courses','Cursos',
                       'Certifications','Cursos y Certificaciones']){
    const txt=ctx.periodoBenefAsignado(f,nombre,'');
    assert.match(txt,/^Utilizado el /,`"${nombre}" tendría que decir "Utilizado el": ${txt}`);
  }
});

test('los beneficios que sí corren en el tiempo conservan "Activo desde"',()=>{
  const f={'Fecha activación':'2026-03-10',Estado:'Activo'};
  assert.match(ctx.periodoBenefAsignado(f,'Clases de Inglés',''),/^Activo desde /);
  assert.match(ctx.periodoBenefAsignado(f,'Terapia',''),/^Activo desde /);
});

test('los otros beneficios puntuales no cambiaron de palabra',()=>{
  const f={'Fecha activación':'2026-03-10',Estado:'Activo'};
  assert.match(ctx.periodoBenefAsignado(f,'Udemy Courses',''),/^Solicitado el /);
  assert.match(ctx.periodoBenefAsignado(f,'Hardware Bonus',''),/^Usado el /);
  assert.match(ctx.periodoBenefAsignado(f,"O'Reilly",''),/^Credenciales compartidas el /);
  assert.match(ctx.periodoBenefAsignado(f,'Blogpost',''),/^Fecha de publicación: /);
});
