'use strict';
// La fórmula del campo `Estado` de Personas en Airtable tiene que decir lo
// mismo que el Hub sobre quién está activo.
//
// El botón Reingreso deja la Fecha de egreso a propósito y agrega la Fecha de
// reingreso. El Hub combina las dos (yaEgreso en js/personas.js); Airtable no
// lo hacía, así que quien volvía seguía pareciendo ex BEONer en la tabla. La
// fórmula hace esa combinación adentro de Airtable.
//
// Esta prueba LEE EL TEXTO EXACTO de docs/airtable/formula-estado-personas.txt
// —el mismo que se pega en Airtable—, lo traduce a JavaScript y lo compara con
// yaEgreso en cientos de combinaciones. No prueba una copia escrita a mano:
// así, si alguien cambia la fórmula o la regla del Hub sin cambiar la otra,
// falla.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js']);
const RUTA=path.join(__dirname,'..','docs','airtable','formula-estado-personas.txt');
const FORMULA=fs.readFileSync(RUTA,'utf8');

// ── Traducir la fórmula de Airtable a JavaScript ──
//
// Sólo se aceptan las piezas que usa la fórmula y cuyo comportamiento se imita
// acá. Cualquier otra cosa hace fallar la prueba: evaluar una función que no se
// conoce sería probar algo distinto de lo que hace Airtable.
const FUNCIONES=['IF','AND','OR','NOT','IS_AFTER','TODAY'];
function tokens(f){
  const out=[];
  const re=/\s+|\{[^}]+\}|"[^"]*"|[A-Z_]+(?=\()|[(),]|./gy;
  let m;
  while((m=re.exec(f))!==null){ if(!/^\s+$/.test(m[0])) out.push(m[0]); }
  return out;
}
function aJavaScript(f){
  return f
    .replace(/\{([^}]+)\}/g,(_,campo)=>`F[${JSON.stringify(campo)}]`)
    .replace(/\b([A-Z_]+)\(/g,(_,fn)=>`_${fn}(`);
}
// Igual que Airtable, los argumentos se evalúan todos antes de llamar a la
// función: un IS_AFTER con una fecha vacía se evalúa aunque esté adentro de un
// AND que ya es falso, así que tiene que dar falso y no romper.
function evaluador(hoyIso){
  const js=aJavaScript(FORMULA);
  const fn=new Function('F','_IF','_AND','_OR','_NOT','_IS_AFTER','_TODAY',`return (${js});`);
  const _IF=(c,a,b)=>c?a:b;
  const _AND=(...xs)=>xs.every(Boolean);
  const _OR=(...xs)=>xs.some(Boolean);
  const _NOT=x=>!x;
  // Fechas ISO sin hora: comparar el texto es comparar la fecha.
  const _IS_AFTER=(a,b)=>!!a&&!!b&&a>b;
  const _TODAY=()=>hoyIso;
  return campos=>fn(campos,_IF,_AND,_OR,_NOT,_IS_AFTER,_TODAY);
}

const HOY=new Date();HOY.setHours(0,0,0,0);
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const dia=n=>{const d=new Date(HOY);d.setDate(d.getDate()+n);return iso(d);};
const estado=evaluador(iso(HOY));
const segunHub=campos=>ctx.yaEgreso({fields:campos})?'Ex BEONer':'Activo';
const campos=(egreso,reingreso,ingreso)=>({
  'Fecha de egreso':egreso,'Fecha de reingreso':reingreso,'Fecha de ingreso':ingreso});

// ── Que la fórmula se pueda traducir sin adivinar ──

test('la fórmula sólo usa funciones cuyo comportamiento se imita acá',()=>{
  const desconocidas=tokens(FORMULA)
    .filter(t=>/^[A-Z_]+$/.test(t)&&!FUNCIONES.includes(t));
  assert.equal(desconocidas.length,0,
    `funciones que la prueba no sabe evaluar: ${desconocidas.join(', ')}`);
  const sueltos=tokens(FORMULA).filter(t=>
    !/^\{[^}]+\}$/.test(t)&&!/^"[^"]*"$/.test(t)&&!/^[A-Z_]+$/.test(t)&&!/^[(),]$/.test(t));
  assert.equal(sueltos.length,0,`piezas que no se esperaban: ${sueltos.join(' ')}`);
});

test('usa exactamente los campos de fecha que lee el Hub',()=>{
  // Un campo mal escrito en Airtable rompe la fórmula entera.
  const usados=[...new Set([...FORMULA.matchAll(/\{([^}]+)\}/g)].map(m=>m[1]))].sort();
  assert.equal(usados.join(' | '),'Fecha de egreso | Fecha de ingreso | Fecha de reingreso');
});

test('sólo puede dar Activo o Ex BEONer',()=>{
  const valores=[...FORMULA.matchAll(/"([^"]*)"/g)].map(m=>m[1]);
  assert.equal([...new Set(valores)].sort().join(' | '),'Activo | Ex BEONer');
});

// ── Los casos que importan, con nombre ──

test('sin fecha de egreso está activo',()=>{
  assert.equal(estado(campos('','',dia(-400))),'Activo');
});

test('con egreso cumplido es ex BEONer',()=>{
  assert.equal(estado(campos(dia(-30),'',dia(-900))),'Ex BEONer');
});

test('con egreso a futuro sigue activo: se va, pero todavía no se fue',()=>{
  assert.equal(estado(campos(dia(30),'',dia(-900))),'Activo');
});

test('el caso reportado: volvió con el botón y figura activo',()=>{
  // Fecha de egreso cargada (su paso anterior) + Fecha de reingreso cumplida.
  assert.equal(estado(campos(dia(-400),dia(-30),dia(-900))),'Activo');
});

test('un reingreso a futuro no lo reactiva hasta ese día',()=>{
  assert.equal(estado(campos(dia(-400),dia(30),dia(-900))),'Ex BEONer');
});

test('el día del reingreso ya figura activo',()=>{
  assert.equal(estado(campos(dia(-400),dia(0),dia(-900))),'Activo');
});

test('un reingreso cargado moviendo la Fecha de ingreso también cuenta',()=>{
  // Hubo vueltas que se cargaron así, antes de que existiera el botón.
  assert.equal(estado(campos(dia(-400),'',dia(-30))),'Activo');
});

test('si se vuelve a ir después de volver, vuelve a ser ex BEONer',()=>{
  // Nuevo egreso posterior al reingreso: no hace falta tocar nada más.
  assert.equal(estado(campos(dia(-10),dia(-200),dia(-900))),'Ex BEONer');
});

// ── Y en todas las combinaciones, lo mismo que el Hub ──

test('da lo mismo que yaEgreso() en todas las combinaciones de fechas',()=>{
  const fechas=['',dia(-900),dia(-400),dia(-30),dia(-1),dia(0),dia(1),dia(60)];
  const distintos=[];
  let casos=0;
  for(const E of fechas) for(const R of fechas) for(const I of fechas){
    if(!I) continue;   // toda persona tiene fecha de ingreso
    casos++;
    const c=campos(E,R,I);
    if(estado(c)!==segunHub(c)) distintos.push({E,R,I,airtable:estado(c),hub:segunHub(c)});
  }
  assert.ok(casos>400,`se probaron sólo ${casos} combinaciones`);
  assert.equal(distintos.length,0,
    `la fórmula y el Hub no coinciden, por ejemplo: ${JSON.stringify(distintos[0])}`);
});
