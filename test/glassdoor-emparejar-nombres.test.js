'use strict';
// El Hub resuelve bien aunque el título del reminder esté escrito distinto que
// la ficha ("Jesus"/"Jesús"), pero el dato guardado en Airtable queda desparejo.
// Emparejarlo es una escritura, así que lo que se toca y lo que no tiene que
// estar acotado: se reescribe solo cuando sabemos de quién se trata.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

function ctxGD(){
  return loadApp(['constants.js','utils.js','state.js','personas.js','glassdoor.js']);
}
function sembrar(ctx,fichas){
  ctx.__fixture=fichas;
  vm.runInContext('cachePersonasRaw=__fixture',ctx);
}
const ANIO=new Date().getFullYear();
const evento=(id,titulo,extra)=>({id,fields:{Evento:titulo,Tipo:'Glassdoor',...extra}});

const JESUS={id:'pJ',fields:{Nombre:'Jesús Figueroa','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-2}-01-01`}};
const ANA_VIEJA={id:'pVieja',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-4}-01-01`,'Fecha de egreso':`${ANIO-2}-06-30`}};
const ANA_NUEVA={id:'pNueva',fields:{Nombre:'Ana Pérez','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-1}-08-01`}};

// ── Cómo se reescribe el título ──

test('conserva todo lo de antes del guión',()=>{
  const ctx=ctxGD();
  assert.equal(ctx.tituloGDConNombre('📝 Review Glassdoor — Jesus Figueroa','Jesús Figueroa'),
    '📝 Review Glassdoor — Jesús Figueroa');
  assert.equal(ctx.tituloGDConNombre('Review Glassdoor — Jesus','Jesús'),
    'Review Glassdoor — Jesús');
});

test('sin guión no toca nada',()=>{
  const ctx=ctxGD();
  assert.equal(ctx.tituloGDConNombre('Glassdoor Jesus Figueroa','Jesús Figueroa'),
    'Glassdoor Jesus Figueroa');
});

test('no se cuelga con un título vacío',()=>{
  const ctx=ctxGD();
  assert.equal(ctx.tituloGDConNombre('','X'),'');
  assert.equal(ctx.tituloGDConNombre(),'');
});

// ── Qué entra a la lista de "se pueden emparejar solos" ──

test('un acento de diferencia sí entra',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  const d=ctx.desajustesDeNombreGD([evento('e1','📝 Review Glassdoor — Jesus Figueroa')]);
  assert.equal(d.length,1);
  assert.equal(d[0].enEvento,'Jesus Figueroa');
  assert.equal(d[0].enFicha,'Jesús Figueroa');
  assert.equal(d[0].tituloNuevo,'📝 Review Glassdoor — Jesús Figueroa');
});

test('el que ya coincide no entra',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  assert.equal(ctx.desajustesDeNombreGD([evento('e1','📝 Review Glassdoor — Jesús Figueroa')]).length,0);
});

test('un nombre que no resuelve a nadie NO se toca',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  // Adivinar acá sería pegarle el reminder a la persona equivocada.
  assert.equal(ctx.desajustesDeNombreGD([evento('e1','📝 Review Glassdoor — Pedro Gomez')]).length,0);
});

test('un título sin guión no se toca',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  assert.equal(ctx.desajustesDeNombreGD([{id:'e1',fields:{Evento:'Jesus Figueroa',Tipo:'Glassdoor'}}]).length,0);
});

test('los eventos que no son de Glassdoor no se tocan',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  assert.equal(ctx.desajustesDeNombreGD([
    {id:'e1',fields:{Evento:'🎂 Cumpleaños — Jesus Figueroa',Tipo:'Cumpleaños'}}]).length,0);
});

test('con dos fichas usa la grafía de la vigente',()=>{
  const ctx=ctxGD();
  // La vieja dice "Ana Perez" y la vigente "Ana Pérez": gana la vigente.
  sembrar(ctx,[ANA_VIEJA,ANA_NUEVA]);
  const d=ctx.desajustesDeNombreGD([evento('e1','📝 Review Glassdoor — Ana Perez')]);
  assert.equal(d.length,1);
  assert.equal(d[0].enFicha,'Ana Pérez');
  assert.equal(d[0].tituloNuevo,'📝 Review Glassdoor — Ana Pérez');
});

test('no revienta con una lista vacía o sin fields',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  assert.equal(ctx.desajustesDeNombreGD([]).length,0);
  assert.equal(ctx.desajustesDeNombreGD().length,0);
  assert.equal(ctx.desajustesDeNombreGD([{id:'x'},{id:'y',fields:{}}]).length,0);
});

// ── Los que hay que mirar a mano ──

test('lista los reminders que no corresponden a ninguna ficha',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  const sin=ctx.eventosGDSinFicha([
    evento('e1','📝 Review Glassdoor — Jesus Figueroa'),
    evento('e2','📝 Review Glassdoor — Pedro Gomez'),
  ]);
  assert.equal(sin.length,1);
  assert.equal(sin[0].nombre,'Pedro Gomez');
});

test('quien sí tiene ficha no figura como huérfano, aunque esté escrito distinto',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  assert.equal(ctx.eventosGDSinFicha([evento('e1','📝 Review Glassdoor — Jesus Figueroa')]).length,0);
});

// ── Lo que dice el cartel y lo que hace el botón ──

test('el aviso nombra los dos casos por separado',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  const evs=[evento('e1','📝 Review Glassdoor — Jesus Figueroa'),
             evento('e2','📝 Review Glassdoor — Pedro Gomez')];
  const txt=ctx.textoAvisoNombresGD(ctx.desajustesDeNombreGD(evs),ctx.eventosGDSinFicha(evs));
  assert.match(txt,/escrito distinto/);
  assert.match(txt,/Jesus Figueroa/);
  assert.match(txt,/Jesús Figueroa/);
  assert.match(txt,/no corresponde a ninguna ficha/);
  assert.match(txt,/Pedro Gomez/);
});

test('el aviso no inventa el caso que no está',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  const soloDesajuste=ctx.textoAvisoNombresGD(
    ctx.desajustesDeNombreGD([evento('e1','📝 Review Glassdoor — Jesus Figueroa')]),[]);
  assert.doesNotMatch(soloDesajuste,/ninguna ficha/);
});

test('la confirmación muestra el cambio y aclara que no toca fechas ni estados',()=>{
  const ctx=ctxGD();
  sembrar(ctx,[JESUS]);
  const texto=ctx.confirmacionEmparejarGD(
    ctx.desajustesDeNombreGD([evento('e1','📝 Review Glassdoor — Jesus Figueroa')]));
  assert.match(texto,/Jesus Figueroa {2}→ {2}Jesús Figueroa/);
  assert.match(texto,/1 reminder /);
  assert.match(texto,/No cambia ninguna fecha ni ningún estado/);
});

// ── El chequeo que informa "Sincronizar Glassdoor" ──
// El aviso de la tabla aparece solo cuando hay algo, así que cuando está todo
// bien no queda ninguna señal y no se distingue "está en orden" de "no anda".

test('cuando está todo bien, lo dice con el número',()=>{
  const ctx=ctxGD();
  assert.equal(ctx.textoChequeoNombresGD(23,[],[]),
    'nombres al día: los 23 reminders coinciden con su ficha');
});

test('con uno solo, lo dice en singular',()=>{
  const ctx=ctxGD();
  assert.equal(ctx.textoChequeoNombresGD(1,[],[]),
    'nombres al día: el único reminder coincide con su ficha');
});

test('sin reminders cargados no dice que está todo bien',()=>{
  const ctx=ctxGD();
  assert.match(ctx.textoChequeoNombresGD(0,[],[]),/todavía no hay reminders/);
});

test('si hay algo pendiente, lo dice y manda al aviso',()=>{
  const ctx=ctxGD();
  const txt=ctx.textoChequeoNombresGD(10,[{enEvento:'a',enFicha:'á'}],[{nombre:'Pedro Gomez'}]);
  assert.match(txt,/⚠️/);
  assert.match(txt,/1 con el nombre escrito distinto/);
  assert.match(txt,/1 sin ficha en Personas \(Pedro Gomez\)/);
  assert.match(txt,/mirá el aviso arriba de la tabla/);
  assert.doesNotMatch(txt,/al día/);
});

test('con muchos huérfanos recorta la lista',()=>{
  const ctx=ctxGD();
  const sin=['A','B','C','D','E'].map(n=>({nombre:n}));
  const txt=ctx.textoChequeoNombresGD(10,[],sin);
  assert.match(txt,/5 sin ficha en Personas \(A, B, C…\)/);
});

test('si solo hay un tipo de problema, no nombra el otro',()=>{
  const ctx=ctxGD();
  assert.doesNotMatch(ctx.textoChequeoNombresGD(10,[{enEvento:'a',enFicha:'á'}],[]),/sin ficha/);
  assert.doesNotMatch(ctx.textoChequeoNombresGD(10,[],[{nombre:'X'}]),/escrito distinto/);
});

test('con muchos, la confirmación recorta y dice cuántos faltan',()=>{
  const ctx=ctxGD();
  const fichas=[],evs=[];
  for(let i=0;i<10;i++){
    fichas.push({id:'p'+i,fields:{Nombre:`Personá ${i}`,'Rol en empresa':'Engineer',
      'Fecha de ingreso':`${ANIO-2}-01-01`}});
    evs.push(evento('e'+i,`📝 Review Glassdoor — Persona ${i}`));
  }
  sembrar(ctx,fichas);
  const d=ctx.desajustesDeNombreGD(evs);
  assert.equal(d.length,10);
  const texto=ctx.confirmacionEmparejarGD(d);
  assert.match(texto,/…y 2 más/);
});
