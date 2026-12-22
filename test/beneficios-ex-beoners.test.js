'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

// personas.js aporta yaEgreso(), que es el criterio de "ya no está en BEON";
// side-panel.js, los helpers de presentación de la card.
function ctxBenef(){
  return loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js','side-panel.js']);
}
// Los caches se declaran con `let`: no son propiedades del sandbox.
function sembrar(ctx,cache,datos){
  ctx.__fixture=datos;
  vm.runInContext(`${cache}=__fixture`,ctx);
}

const HOY=new Date();
const ANIO_PASADO=`${HOY.getFullYear()-1}-06-30`;
const ANIO_QUE_VIENE=`${HOY.getFullYear()+1}-06-30`;

const PERSONAS=[
  {id:'p1',fields:{Nombre:'Ana Activa','Rol en empresa':'Engineer'}},
  {id:'p2',fields:{Nombre:'Cesar Welchez','Rol en empresa':'Engineer','Fecha de egreso':ANIO_PASADO}},
  {id:'p3',fields:{Nombre:'Cesar Bonel','Rol en empresa':'Engineer','Fecha de egreso':ANIO_PASADO}},
  // Offboarding cargado pero con el último día todavía por delante: sigue
  // trabajando, así que no es ex BEONer (mismo criterio que el directorio).
  {id:'p4',fields:{Nombre:'Beto Saliendo','Rol en empresa':'Engineer','Fecha de egreso':ANIO_QUE_VIENE}},
];

// ─── Quién entra en la tabla "Por persona" ────────────────────────────────────
// El pedido era ver el histórico de quienes ya no están, SIN cambiarle la vista
// a quien entra a trabajar todos los días. Por eso es un filtro opt-in y el
// valor por defecto ('') deja la lista exactamente como estaba.
test('por defecto la lista sigue siendo el equipo de hoy', ()=>{
  const ctx=ctxBenef();
  const visibles=PERSONAS.filter(p=>ctx.coincideEstadoBenefPersona(p,''));
  assert.equal(visibles.map(p=>p.fields.Nombre).join('|'),'Ana Activa|Beto Saliendo');
});

test('"Ex BEONers" muestra solo a quienes ya terminaron', ()=>{
  const ctx=ctxBenef();
  const visibles=PERSONAS.filter(p=>ctx.coincideEstadoBenefPersona(p,'ex'));
  assert.equal(visibles.map(p=>p.fields.Nombre).join('|'),'Cesar Welchez|Cesar Bonel');
});

test('"Todos (histórico)" no deja a nadie afuera', ()=>{
  const ctx=ctxBenef();
  assert.equal(PERSONAS.filter(p=>ctx.coincideEstadoBenefPersona(p,'todos')).length,PERSONAS.length);
});

// ─── El chip de la tabla ──────────────────────────────────────────────────────
test('badgeExBeonerHtml: chip con la fecha de fin para el ex BEONer, nada para el activo', ()=>{
  const ctx=ctxBenef();
  const chip=ctx.badgeExBeonerHtml(PERSONAS[1]);
  assert.match(chip,/Ex BEONer/);
  assert.match(chip,/hasta /);
  assert.equal(ctx.badgeExBeonerHtml(PERSONAS[0]),'');
  assert.equal(ctx.badgeExBeonerHtml(PERSONAS[3]),''); // todavía trabajando
});

test('badgeExBeonerHtml: sin fecha de egreso no hay chip', ()=>{
  const ctx=ctxBenef();
  // El criterio es yaEgreso(), que sin fecha da false: la persona cuenta como
  // activa. Un registro sin ese campo no debe romper el render de la fila.
  assert.equal(ctx.badgeExBeonerHtml({fields:{Nombre:'X'}}),'');
});

// ─── El vacío que confundía ───────────────────────────────────────────────────
// Buscar a alguien que ya no está devolvía "Sin resultados" a secas, y eso se
// leyó como "no se migró el histórico" cuando el dato estaba cargado.
test('el vacío avisa cuántos aparecen en el histórico', ()=>{
  const ctx=ctxBenef();
  sembrar(ctx,'cachePersonasRaw',PERSONAS);
  const soloCesar=p=>(p.fields.Nombre||'').toLowerCase().includes('cesar');
  const texto=ctx.textoVacioBenefPersonas('',soloCesar);
  assert.match(texto,/2 personas/);
  assert.match(texto,/histórico/);
});

test('con una sola coincidencia el aviso va en singular', ()=>{
  const ctx=ctxBenef();
  sembrar(ctx,'cachePersonasRaw',PERSONAS);
  const soloBonel=p=>(p.fields.Nombre||'')==='Cesar Bonel';
  assert.match(ctx.textoVacioBenefPersonas('',soloBonel),/1 persona que coincide/);
});

test('si tampoco hay nadie en el histórico, el vacío queda como antes', ()=>{
  const ctx=ctxBenef();
  sembrar(ctx,'cachePersonasRaw',PERSONAS);
  assert.equal(ctx.textoVacioBenefPersonas('',()=>false),'Sin resultados');
  // Viendo ya el histórico completo no hay nada más que ofrecer.
  assert.equal(ctx.textoVacioBenefPersonas('todos',()=>true),'Sin resultados');
});

// ─── El chip de la card ───────────────────────────────────────────────────────
test('pillExBeonerHtml: la card de un ex BEONer avisa hasta cuándo estuvo', ()=>{
  const ctx=ctxBenef();
  sembrar(ctx,'cachePersonasRaw',PERSONAS);
  assert.match(ctx.pillExBeonerHtml('Cesar Welchez'),/Ex BEONer · hasta /);
  assert.equal(ctx.pillExBeonerHtml('Ana Activa'),'');
  // Nombre que no está en el caché: la card se abre igual, sin chip.
  assert.equal(ctx.pillExBeonerHtml('Alguien Que No Está'),'');
});

// ─── Nombres del catálogo ─────────────────────────────────────────────────────
// El histórico trae los mismos beneficios escritos de varias formas. Si el
// nombre no matchea, el beneficio vuelve a mostrarse como anual y con
// "Activo desde", que es justo lo que se pidió sacar.
test('Certifications matchea sus variantes, incluida "Courses/Certifications"', ()=>{
  const ctx=ctxBenef();
  assert.equal(ctx.esBeneficioCertifications('Certifications'),true);
  assert.equal(ctx.esBeneficioCertifications('Courses/Certifications'),true);
  assert.equal(ctx.esBeneficioCertifications('Cursos y Certificaciones'),true);
  assert.equal(ctx.esBeneficioCertifications('Courses'),true);
  assert.equal(ctx.esBeneficioCertifications('Terapia'),false);
  // "Udemy Courses" es otro beneficio, con su propia etiqueta.
  assert.equal(ctx.esBeneficioCertifications('Udemy Courses'),false);
});

test('Udemy matchea aunque el registro diga "Udemy Courses"', ()=>{
  const ctx=ctxBenef();
  assert.equal(ctx.esBeneficioUdemy('Udemy'),true);
  assert.equal(ctx.esBeneficioUdemy('Udemy Courses'),true);
  assert.equal(ctx.esBeneficioUdemy('Terapia'),false);
});

// ─── Fecha de cada registro ───────────────────────────────────────────────────
// Courses/Certifications es un tope anual que se gasta por uso, así que la
// fecha dice cuándo se usó. Decía "Solicitado el"; se unificó con la sección
// Certifications Sponsorship de la card, que es donde se ven hoy.
test('Certifications dice "Utilizado el" y no "Activo desde"', ()=>{
  const ctx=ctxBenef();
  const t=ctx.periodoBenefAsignado({Estado:'Activo','Fecha activación':'2025-03-01'},'Courses/Certifications');
  assert.match(t,/^Utilizado el /);
  assert.doesNotMatch(t,/Activo desde/);
});

test('"Udemy Courses" también deja de decir "Activo desde"', ()=>{
  const ctx=ctxBenef();
  const t=ctx.periodoBenefAsignado({Estado:'Activo','Fecha activación':'2025-03-01'},'Udemy Courses');
  assert.match(t,/^Solicitado el /);
});

test('un beneficio anual conserva "Activo desde"', ()=>{
  const ctx=ctxBenef();
  assert.match(ctx.periodoBenefAsignado({Estado:'Activo','Fecha activación':'2025-03-01'},'Terapia'),/^Activo desde /);
});

// ─── Lo que quedó abierto en el histórico ─────────────────────────────────────
// Los registros de quien ya no está casi nunca tienen la baja cargada: el
// beneficio terminó cuando terminó la relación, no hubo un trámite aparte. Sin
// esto, la card de alguien que se fue en 2024 dice que hoy tiene Terapia activa.
test('un anual sin baja se cierra con la salida de BEON', ()=>{
  const ctx=ctxBenef();
  const t=ctx.periodoBenefAsignado({Estado:'Activo','Fecha activación':'2023-01-05'},'Terapia','2025-06-30');
  // Mismo texto que cualquier beneficio terminado, diciendo por qué terminó.
  assert.match(t,/^Inactivo desde 30 de jun de 2025 · Salida de BEON/);
  assert.doesNotMatch(t,/Activo desde/);
  assert.match(t,/alta: 05 de ene de 2023/);
});

test('sin fecha de inicio igual se dice hasta cuándo llegó', ()=>{
  const ctx=ctxBenef();
  const t=ctx.periodoBenefAsignado({Estado:'Activo'},'Terapia','2025-06-30');
  assert.equal(t,'Inactivo desde 30 de jun de 2025 · Salida de BEON');
});

test('una baja cargada de verdad manda sobre la salida', ()=>{
  const ctx=ctxBenef();
  const t=ctx.periodoBenefAsignado({Estado:'Inactivo','Fecha activación':'2023-01-05','Fecha de baja':'2024-02-01'},'Terapia','2025-06-30');
  assert.match(t,/^Inactivo desde 01 de feb de 2024/);
  assert.doesNotMatch(t,/Salida de BEON/);
  // La baja es anterior a la salida, así que no hay nada que señalar.
  assert.doesNotMatch(t,/posterior a su salida/);
});

test('una baja posterior a la salida se señala en vez de corregirse sola', ()=>{
  const ctx=ctxBenef();
  // El caso reportado: la baja quedó cargada un mes después de que la persona
  // se fuera. El beneficio no pudo seguir corriendo, pero la fecha se muestra
  // tal como está cargada — corregirla en silencio escondería el error.
  const t=ctx.periodoBenefAsignado(
    {Estado:'Inactivo','Fecha activación':'2024-01-15','Fecha de baja':'2026-10-15'},'Terapia','2026-09-17');
  assert.match(t,/^Inactivo desde 15 de oct de 2026/);
  assert.match(t,/posterior a su salida \(17 de sept de 2026\)/);
});

test('en un puntual, la fecha del hecho no cambia — pero se dice desde cuándo no corre', ()=>{
  const ctx=ctxBenef();
  const conSalida=ctx.periodoBenefAsignado({Estado:'Activo','Fecha activación':'2024-05-10'},'Courses/Certifications','2025-06-30');
  const sinSalida=ctx.periodoBenefAsignado({Estado:'Activo','Fecha activación':'2024-05-10'},'Courses/Certifications','');
  // El hecho ya ocurrió y su fecha es la misma en los dos casos: el curso se
  // usó ese día, se haya ido la persona o no.
  assert.match(sinSalida,/^Utilizado el 10 de may de 2024$/);
  assert.match(conSalida,/^Utilizado el 10 de may de 2024 · /);
  // Pero si la persona dejó BEON, el badge dice "Inactivo": la fila tiene que
  // explicar desde cuándo, o se lee como algo vigente al lado de un badge que
  // dice lo contrario.
  assert.match(conSalida,/inactivo desde su salida \(30 de jun de 2025\)/);
  assert.match(ctx.badgeEstadoBenefHistorico('Activo','2025-06-30'),/>Inactivo</);
});

test('un puntual con baja propia manda sobre la salida, como el resto', ()=>{
  const ctx=ctxBenef();
  // Si tiene su baja cargada, se lee con el formato de todo lo terminado.
  const t=ctx.periodoBenefAsignado(
    {Estado:'Inactivo','Fecha activación':'2024-05-10','Fecha de baja':'2024-11-01','Motivo de baja':'Dropped Classes'},
    'Courses/Certifications','2025-06-30');
  assert.match(t,/^Inactivo desde 01 de nov de 2024 · Baja: Dropped Classes/);
  assert.doesNotMatch(t,/inactivo desde su salida/);
});

test('badgeEstadoBenefHistorico: verde "Activo" solo para quien sigue en BEON', ()=>{
  const ctx=ctxBenef();
  assert.match(ctx.badgeEstadoBenefHistorico('Activo',''),/badge-green">Activo</);
  // "Inactivo" y no un estado inventado: es el mismo estado que tiene un
  // beneficio al que le cargaron la baja a mano.
  assert.match(ctx.badgeEstadoBenefHistorico('Activo','2025-06-30'),/badge-gray.*>Inactivo</);
  // Un estado ya cerrado en Airtable se respeta tal cual: el dato real gana.
  assert.match(ctx.badgeEstadoBenefHistorico('Inactivo','2025-06-30'),/badge-gray">Inactivo</);
  assert.match(ctx.badgeEstadoBenefHistorico('En pausa','2025-06-30'),/badge-amber">En pausa</);
});

test('el encabezado de un grupo no cuenta "activas" en el histórico', ()=>{
  const ctx=ctxBenef();
  const g={nombre:'Udemy Courses',activos:2,items:[{r:{fields:{}}},{r:{fields:{}}}]};
  assert.match(ctx.resumenGrupoBenef(g,'2025-06-30'),/2 registros en su histórico/);
  assert.match(ctx.resumenGrupoBenef(g,''),/2 asignaciones · 2 activas/);
});

// ─── Monto de cada registro ───────────────────────────────────────────────────
test('lo que se paga por unidad no lleva "/año"', ()=>{
  const ctx=ctxBenef();
  assert.equal(ctx.montoBenefAsignado({Monto:300},null,'Courses/Certifications'),'$300');
  assert.equal(ctx.montoBenefAsignado({Monto:40},null,'Udemy Courses'),'$40');
  assert.equal(ctx.montoBenefAsignado({Monto:600},null,'Terapia'),'$600/año');
});

// ─── El catálogo ──────────────────────────────────────────────────────────────
// La tarjeta del catálogo escribía "/mes" para todos: Terapia ($600 al año) se
// leía como $600 por mes, y el Hardware Bonus ($500 de tope por única vez)
// como un gasto mensual.
test('cada tarjeta del catálogo dice en qué unidad está su valor', ()=>{
  const ctx=ctxBenef();
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'AI Tools',Valor:20}),'$20/mes');
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Terapia',Valor:600}),'$600/año');
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Hardware Bonus',Valor:500}),'$500 de tope');
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Udemy Courses',Valor:50}),'$50 c/u');
  // Certifications es un tope ANUAL (según el nivel): ya no se lee "c/u".
  // Sin Presupuesto Loyalty cargado, cae al Valor del catálogo, por año.
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Courses/Certifications',Valor:400}),'$400/año');
  // Sin valor cargado no se inventa nada.
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Terapia'}),'');
  assert.equal(ctx.montoCatalogoBenef({Beneficio:'Terapia',Valor:0}),'');
});

// Con una sola card de AI Tools en el catálogo, cuál herramienta usa cada uno
// deja de estar en el nombre del beneficio: el lugar para eso es el comentario.
test('AI Tools admite comentario, igual que Certifications y Hardware Bonus', ()=>{
  const ctx=ctxBenef();
  assert.equal(ctx.esBeneficioConComentario('AI Tools'),true);
  assert.equal(ctx.esBeneficioConComentario('AI Tools – Claude'),true);
  assert.equal(ctx.esBeneficioConComentario('Hardware Bonus'),true);
  assert.equal(ctx.esBeneficioConComentario('Courses/Certifications'),true);
  assert.equal(ctx.esBeneficioConComentario('Terapia'),false);
  assert.equal(ctx.esBeneficioConComentario('Udemy'),false);
});

// ─── Unificar dos beneficios del catálogo ─────────────────────────────────────
// Cinco tarjetas de AI Tools son cinco registros en Airtable. Borrarlos a mano
// deja sin vínculo a las asignaciones que les apuntaban, así que lo que importa
// es mover primero lo que cuelga de cada uno.
test('las asignaciones se buscan por ID y no por nombre', ()=>{
  const ctx=ctxBenef();
  const records=[
    {id:'a1',fields:{Beneficio:['bClaude']}},
    {id:'a2',fields:{Beneficio:['bAI']}},
    {id:'a3',fields:{Beneficio:'bClaude'}},   // sin array, por si llega suelto
    {id:'a4',fields:{}},                       // sin beneficio vinculado
  ];
  assert.equal(ctx.asignacionesDeBeneficio(records,'bClaude').map(r=>r.id).join('|'),'a1|a3');
  assert.equal(ctx.asignacionesDeBeneficio(records,'bAI').map(r=>r.id).join('|'),'a2');
  assert.equal(ctx.asignacionesDeBeneficio(records,'bNadie').length,0);
  assert.equal(ctx.asignacionesDeBeneficio(null,'bAI').length,0);
});

// El caso que motivó todo esto: dos registros llamados "AI Tools". Si la lista
// mostrara solo el nombre, no habría forma de saber a cuál se unifica.
test('la opción distingue registros con el mismo nombre', ()=>{
  const ctx=ctxBenef();
  assert.equal(ctx.opcionUnificarLabel({fields:{Beneficio:'AI Tools',Grupo:'Engineers',Valor:20}}),'AI Tools · Engineers · $20');
  assert.equal(ctx.opcionUnificarLabel({fields:{Beneficio:'AI Tools',Grupo:'Ambos'}}),'AI Tools · Ambos');
  assert.match(ctx.opcionUnificarLabel({fields:{Beneficio:'Viejo',Estado:'Inactivo'}}),/Inactivo/);
});

// "AI Tools – Claude" dice qué herramienta usaba; "AI Tools" no. Ese dato se
// perdería al repuntar, así que baja al comentario.
test('al repuntar, el nombre viejo se guarda en el comentario', ()=>{
  const ctx=ctxBenef();
  const f=ctx.camposUnificarAsignacion({fields:{}},'bAI','AI Tools – Claude','AI Tools');
  assert.equal(f.Beneficio.join('|'),'bAI');
  assert.equal(f.Comentarios,'AI Tools – Claude');
});

test('un comentario ya cargado no se pisa', ()=>{
  const ctx=ctxBenef();
  const f=ctx.camposUnificarAsignacion({fields:{Comentarios:'Lo pidió por Slack'}},'bAI','AI Tools – Claude','AI Tools');
  assert.equal(f.Comentarios,undefined);
  assert.equal(f.Beneficio.join('|'),'bAI');
});

test('si el nombre no cambia, no hay nada que preservar', ()=>{
  const ctx=ctxBenef();
  const f=ctx.camposUnificarAsignacion({fields:{}},'bAI','AI Tools','AI Tools');
  assert.equal(f.Comentarios,undefined);
});
