'use strict';
// El modal del Hardware Bonus tiene que contestar una pregunta: a quién le
// corresponde el bonus y cuánto compromete aprobarlo.
//
// Antes eran cinco bloques apilados y quien ya había comprado algo aparecía
// DOS veces: arriba en "personas usando este beneficio" con el monto suelto, y
// abajo en "les queda saldo" con otro texto. El mismo hecho, contado dos veces
// y distinto. Ahora es una fila por persona con su estado en una columna.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js','beneficios.js']);
// Un `const` de nivel superior no queda como propiedad del sandbox: hay que
// leerlo adentro del contexto.
const GRUPOS_HARDWARE=vm.runInContext('GRUPOS_HARDWARE',ctx);

// ── La fecha en que cumple el tiempo en el nivel ──

test('cumple el mismo día, N meses después',()=>{
  // Con la fecha se puede agendar; "en 2 meses" obliga a rehacer la cuenta.
  assert.equal(ctx.fechaAplicaHardware('2026-02-16',6),'2026-08-16');
  assert.equal(ctx.fechaAplicaHardware('2026-02-16',12),'2027-02-16');
});

test('cruza el año sin perderse',()=>{
  assert.equal(ctx.fechaAplicaHardware('2026-10-16',12),'2027-10-16');
  assert.equal(ctx.fechaAplicaHardware('2026-11-30',6),'2027-05-30');
});

test('si el día no existe en ese mes, cumple el 1º del siguiente',()=>{
  // Es lo mismo que responde mesesCumplidos: el 28 de febrero todavía no son
  // 1 mes desde el 31 de enero, y el 1 de marzo sí.
  assert.equal(ctx.fechaAplicaHardware('2026-01-31',1),'2026-03-01');
  assert.equal(ctx.mesesCumplidos('2026-01-31','2026-02-28'),0);
  assert.equal(ctx.mesesCumplidos('2026-01-31','2026-03-01'),1);
});

test('la fecha que devuelve es justo cuando mesesCumplidos da el requisito',()=>{
  // El criterio tiene que ser UNO: si estas dos funciones se separan, la
  // fecha que muestra el Hub deja de ser la que lo habilita.
  [['2026-02-16',6],['2026-01-31',1],['2025-12-31',12],['2026-03-30',6]].forEach(([desde,req])=>{
    const cuando=ctx.fechaAplicaHardware(desde,req);
    assert.ok(ctx.mesesCumplidos(desde,cuando)>=req,`${desde}+${req} → ${cuando} no alcanza`);
    const d=new Date(cuando+'T12:00:00');d.setDate(d.getDate()-1);
    const vispera=d.toISOString().slice(0,10);
    assert.ok(ctx.mesesCumplidos(desde,vispera)<req,`${desde}+${req}: ya cumplía la víspera (${vispera})`);
  });
});

test('sin datos no inventa una fecha',()=>{
  assert.equal(ctx.fechaAplicaHardware('',6),'');
  assert.equal(ctx.fechaAplicaHardware('2026-02-16',0),'');
  assert.equal(ctx.fechaAplicaHardware('no-es-fecha',6),'');
  assert.equal(ctx.fechaAplicaHardware(),'');
});

// ── Una fila por persona ──

const PANORAMA={
  aplican:[{nombre:'Lucía',nivel:'Thunder',desde:'2024-10-16',meses:26,requisito:12}],
  esperando:[{nombre:'Joaquín',nivel:'Storm',desde:'2026-08-16',meses:4,requisito:6,faltan:2}],
  sinFecha:[{nombre:'Emilia',nivel:'Thunder',requisito:12}],
  conSaldo:[{nombre:'Agustina',nivel:'Thunder',usado:180,restante:320}],
  agotaron:[{nombre:'Renata',nivel:'Thunder',usado:500,restante:0}],
};

test('cada persona aparece una sola vez, con su grupo adentro',()=>{
  const filas=ctx.filasPanoramaHardware(PANORAMA);
  assert.equal(filas.length,5);
  const nombres=filas.map(f=>f.nombre);
  assert.equal(new Set(nombres).size,5,'alguien aparece repetido');
  assert.equal(filas.find(f=>f.nombre==='Agustina').grupo,'conSaldo');
  assert.equal(filas.find(f=>f.nombre==='Lucía').grupo,'aplican');
});

test('respeta el orden de los grupos: lo accionable primero',()=>{
  assert.equal(ctx.filasPanoramaHardware(PANORAMA).map(f=>f.grupo).join(','),
    'aplican,esperando,sinFecha,conSaldo,agotaron');
});

test('no revienta con un panorama vacío',()=>{
  assert.equal(ctx.filasPanoramaHardware({}).length,0);
  assert.equal(ctx.filasPanoramaHardware().length,0);
});

// ── Los números de decisión ──

test('cuenta a todos los alcanzados, no sólo a los que ya lo tienen',()=>{
  assert.equal(ctx.resumenPanoramaHardware(PANORAMA,500).total,5);
});

test('dice cuánto compromete aprobar a los que ya aplican',()=>{
  // Cada uno puede usar el tope entero: eso es lo que hay que prever.
  const s=ctx.resumenPanoramaHardware(PANORAMA,500);
  assert.equal(s.listos,1);
  assert.equal(s.comprometido,500);
});

test('suma lo ya gastado y de cuánto asignado',()=>{
  const s=ctx.resumenPanoramaHardware(PANORAMA,500);
  assert.equal(s.usado,680,'180 + 500');
  assert.equal(s.conGasto,2);
  assert.equal(s.asignado,1000,'dos personas con tope de 500');
});

test('cuenta aparte a quienes les falta la fecha en Airtable',()=>{
  // Es un pendiente de carga de datos, no un estado del beneficio.
  assert.equal(ctx.resumenPanoramaHardware(PANORAMA,500).sinFecha,1);
});

test('con nadie, todo en cero y sin dividir por cero',()=>{
  const s=ctx.resumenPanoramaHardware({},500);
  assert.equal(s.total,0);assert.equal(s.listos,0);
  assert.equal(s.comprometido,0);assert.equal(s.usado,0);
});

// ── Qué dice cada fila ──

test('quien ya aplica muestra cuánto lleva y cuánto se pide',()=>{
  const f=ctx.filasPanoramaHardware(PANORAMA).find(x=>x.nombre==='Lucía');
  const t=ctx.detallePanoramaHardware(f);
  assert.match(t,/26 meses/);
  assert.match(t,/Thunder/);
  assert.match(t,/pide 12/);
});

test('quien espera muestra LA FECHA en que aplica',()=>{
  // "aplica en 2 meses" obliga a hacer la cuenta cada vez que se mira.
  const f=ctx.filasPanoramaHardware(PANORAMA).find(x=>x.nombre==='Joaquín');
  const t=ctx.detallePanoramaHardware(f);
  assert.match(t,/4 de 6 meses/);
  assert.match(t,/16 de feb de 2027/);
});

test('a quien le falta la fecha se le dice, no se inventa una',()=>{
  const f=ctx.filasPanoramaHardware(PANORAMA).find(x=>x.nombre==='Emilia');
  assert.match(ctx.detallePanoramaHardware(f),/No hay registro del cambio de nivel/);
});

test('si falta la fecha del alta igual dice cuánto le falta en meses',()=>{
  // Caso raro: está en esperando pero sin fecha utilizable. Antes que mostrar
  // una fecha vacía, se cae al texto en meses, que es verdadero igual.
  const t=ctx.detallePanoramaHardware({grupo:'esperando',meses:4,requisito:6,faltan:2,desde:''});
  assert.match(t,/en 2 meses/);
  assert.doesNotMatch(t,/undefined|NaN/);
});

test('a quien le queda saldo se le dice cuánto puede usar',()=>{
  // El cuánto usó ya va en la columna del tope: acá va lo accionable.
  const f=ctx.filasPanoramaHardware(PANORAMA).find(x=>x.nombre==='Agustina');
  assert.match(ctx.detallePanoramaHardware(f),/Le quedan .*\$320.* para usar/);
});

test('a quien agotó el tope se le dice que no corresponde darle más',()=>{
  const f=ctx.filasPanoramaHardware(PANORAMA).find(x=>x.nombre==='Renata');
  assert.equal(ctx.detallePanoramaHardware(f),'No corresponde darle más');
});

// ── El tope, con barra ──

test('quien no gastó nada tiene el tope entero disponible',()=>{
  assert.match(ctx.topePanoramaHardwareHtml({usado:0},500),/\$500 disponibles/);
});

test('quien gastó parte muestra cuánto de cuánto y la barra proporcional',()=>{
  const h=ctx.topePanoramaHardwareHtml({usado:180},500);
  assert.match(h,/\$180 de \$500/);
  assert.match(h,/width:36%/,'180 de 500 es 36%');
});

test('la barra no se pasa del 100% si alguien gastó de más',()=>{
  // Puede haber una excepción aprobada: se muestra, no se esconde, pero la
  // barra no se sale de la caja.
  const h=ctx.topePanoramaHardwareHtml({usado:700},500);
  assert.match(h,/\$700 de \$500/);
  assert.match(h,/width:100%/);
});

// ── El pie, que es donde está la decisión ──

test('filtrando por "ya aplican" dice cuánto compromete aprobarlos',()=>{
  const t=ctx.piePanoramaHardware([{},{},{}],16,'aplican',500);
  assert.match(t,/3 personas/);
  assert.match(t,/\$1\.500/);
});

test('en singular no dice "1 personas"',()=>{
  assert.match(ctx.piePanoramaHardware([{}],16,'aplican',500),/1 persona ·/);
});

test('en los otros grupos dice cuántos de cuántos',()=>{
  assert.equal(ctx.piePanoramaHardware([{},{}],16,'conSaldo',500),'2 de 16 personas');
  assert.equal(ctx.piePanoramaHardware([],16,'aplican',500),'0 de 16 personas');
});

// ── Los grupos viven en un solo lugar ──

test('los cinco estados tienen rótulo, situación y chip',()=>{
  // Con la lista repetida en cada vista, agregar un estado obligaba a tocar
  // tres sitios y se desincronizaban.
  const defs=GRUPOS_HARDWARE;
  assert.equal(defs.length,5);
  defs.forEach(d=>{
    assert.ok(d.id&&d.rotulo&&d.situacion&&d.chip,`${d.id} incompleto`);
  });
  assert.equal(defs.map(d=>d.id).join(','),
    'aplican,esperando,sinFecha,conSaldo,agotaron');
});

test('todo grupo de panoramaHardwareBonus tiene su definición',()=>{
  // Si panoramaHardwareBonus agrega un estado y nadie lo define acá, esas
  // personas desaparecerían de la tabla sin aviso.
  const dePanorama=Object.keys(ctx.panoramaHardwareBonus({personas:[]}));
  const definidos=GRUPOS_HARDWARE.map(d=>d.id);
  assert.equal(dePanorama.slice().sort().join(','),definidos.slice().sort().join(','));
});
