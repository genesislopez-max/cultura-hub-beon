'use strict';
// O'Reilly y Pluralsight no son un beneficio que "esté activo": lo que se hace
// es compartir las credenciales de una licencia. Volver a compartirlas —porque
// cambió la contraseña— suma una asignación más, pero NO es otro acceso.
//
// La card de la persona ya lo resolvía; el modal del beneficio no, y ahí la
// misma persona aparecía tantas veces como recompartidos tuviera. El caso
// reportado: Nicolás con dos "accesos activos" de O'Reilly, 2024 y 2025.
const test=require('node:test');
const assert=require('node:assert/strict');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js']);

const asig=(persona,fecha,monto)=>({id:`${persona}-${fecha}`,
  fields:{Persona:persona,Beneficio:"O'Reilly",'Fecha activación':fecha,Estado:'Activo',
    ...(monto!=null?{Monto:monto}:{})}});

// ── El texto del acceso ──

test('dice desde cuándo lo tiene, no la última vez que se recompartió',()=>{
  // El caso reportado: la primera vez es el dato que importa.
  assert.equal(ctx.textoCredencialesCompartidas(['2025-07-11','2024-07-26']),
    'Compartidas el 26 de jul de 2024 · recompartidas 1 vez');
});

test('sin recompartidos no menciona recompartidos',()=>{
  assert.equal(ctx.textoCredencialesCompartidas(['2024-07-26']),
    'Compartidas el 26 de jul de 2024');
});

test('varios recompartidos van en plural',()=>{
  assert.match(ctx.textoCredencialesCompartidas(['2024-01-01','2025-01-01','2026-01-01']),
    /recompartidas 2 veces/);
});

test('sin ninguna fecha cargada lo dice, pero no pierde los recompartidos',()=>{
  assert.equal(ctx.textoCredencialesCompartidas(['','']),
    'Sin fecha registrada · recompartidas 1 vez');
  assert.equal(ctx.textoCredencialesCompartidas([]),'Sin fecha registrada');
  assert.equal(ctx.textoCredencialesCompartidas(),'Sin fecha registrada');
});

// ── Un acceso por persona ──

test('dos asignaciones de la misma persona son UN acceso',()=>{
  const a=ctx.accesosPorPersonaCredenciales([
    asig('Nicolas Michels','2024-07-26',500),
    asig('Nicolas Michels','2025-07-11',500),
  ]);
  assert.equal(a.length,1);
  assert.equal(a[0].nombre,'Nicolas Michels');
  assert.equal(a[0].desde,'2024-07-26');
});

test('el costo es uno solo aunque se haya recompartido',()=>{
  // Sumarlos inflaba el gasto: es una licencia, no un pago por cada vez.
  const a=ctx.accesosPorPersonaCredenciales([
    asig('Nicolas Michels','2024-07-26',500),
    asig('Nicolas Michels','2025-07-11',500),
  ]);
  assert.equal(a[0].monto,500);
});

test('personas distintas siguen siendo accesos distintos',()=>{
  const a=ctx.accesosPorPersonaCredenciales([
    asig('Nicolas Michels','2024-07-26',500),
    asig('Nicolas Michels','2025-07-11',500),
    asig('Otra Persona','2025-01-15',500),
  ]);
  assert.equal(a.length,2);
  assert.equal(a.map(x=>x.nombre).join(','),'Nicolas Michels,Otra Persona');
});

test('van del que lo tiene hace más tiempo al más nuevo',()=>{
  const a=ctx.accesosPorPersonaCredenciales([
    asig('Ultimo','2026-01-01',500),
    asig('Primero','2023-01-01',500),
    asig('Medio','2024-06-01',500),
  ]);
  assert.equal(a.map(x=>x.nombre).join(','),'Primero,Medio,Ultimo');
});

test('un acento o una mayúscula no parten a la persona en dos accesos',()=>{
  const a=ctx.accesosPorPersonaCredenciales([
    asig('Jesús Figueroa','2024-07-26',500),
    asig('Jesus figueroa','2025-07-11',500),
  ]);
  assert.equal(a.length,1,'tendría que ser un solo acceso');
  assert.equal(a[0].desde,'2024-07-26');
});

test('una persona cargada como linked record no se pierde',()=>{
  const a=ctx.accesosPorPersonaCredenciales([
    {id:'x',fields:{Persona:['Nicolas Michels'],'Fecha activación':'2024-07-26',Monto:500}},
  ]);
  assert.equal(a.length,1);
  assert.equal(a[0].nombre,'Nicolas Michels');
});

test('no revienta con una lista vacía',()=>{
  assert.equal(ctx.accesosPorPersonaCredenciales([]).length,0);
  assert.equal(ctx.accesosPorPersonaCredenciales().length,0);
});

// ── Y dentro del grupo, cada fila dice qué es ──

test('la primera dice que se compartieron',()=>{
  assert.equal(ctx.etiquetaFilaCredenciales('2024-07-26','2024-07-26'),
    'Credenciales compartidas el');
});

test('las posteriores dicen que se recompartieron',()=>{
  // Las dos están "Activo" en Airtable: lo que las distingue es la fecha.
  assert.equal(ctx.etiquetaFilaCredenciales('2025-07-11','2024-07-26'),
    'Recompartidas el');
});

test('sin grupo —fila suelta— se describe sola',()=>{
  // Una sola asignación no se envuelve en grupo y no hay primera fecha que
  // pasarle: ahí no corresponde decir "recompartidas".
  assert.equal(ctx.etiquetaFilaCredenciales('2024-07-26',''),
    'Credenciales compartidas el');
  assert.equal(ctx.etiquetaFilaCredenciales('','2024-07-26'),
    'Credenciales compartidas el');
});

// ── Y el texto que sale de esos accesos es el mismo de la card ──

test('el acceso agrupado produce el texto que se muestra',()=>{
  const a=ctx.accesosPorPersonaCredenciales([
    asig('Nicolas Michels','2024-07-26',500),
    asig('Nicolas Michels','2025-07-11',500),
  ]);
  assert.equal(ctx.textoCredencialesCompartidas(a[0].fechas),
    'Compartidas el 26 de jul de 2024 · recompartidas 1 vez');
});
