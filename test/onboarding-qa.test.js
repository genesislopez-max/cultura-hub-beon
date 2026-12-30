'use strict';
// Quien entra con rol técnico Q&A lleva un paso más en el onboarding: agregarlo
// al canal de Slack.
//
// Q&A no es un rol EN EMPRESA —entra como Engineer— sino un rol TÉCNICO, que en
// Airtable es texto libre y multivalor. Por eso se reconoce con tolerancia: QA,
// Q&A, QA Engineer, Automation QA, Quality Assurance.
//
// Lo delicado no es el paso: es que ItemsCompletados guarda POSICIONES. Un paso
// que aparece para unos y no para otros corre esas posiciones si no está al
// final, y los tildes ya guardados pasarían a señalar otra cosa.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {loadApp}=require('../test-helpers/load-app');

const ctx=loadApp(['constants.js','utils.js','state.js','personas.js']);
const ITEMS=vm.runInContext('ITEMS_INGRESO_MAP',ctx);
const ETAPAS=vm.runInContext('ETAPAS_INGRESO',ctx);

// ── Reconocer el rol ──

test('reconoce las grafías con las que se carga Q&A',()=>{
  ['QA','Q&A','q.a.','qa','QA Engineer','Automation QA','QA/QC',
   'Quality Assurance','quality assurance'].forEach(v=>
    assert.equal(ctx.esRolTecnicoQA(v),true,`${v} tendría que reconocerse`));
});

test('no confunde a otros roles que contienen esas letras',()=>{
  // Buscar "qa" adentro del texto convertiría a Kafka en QA.
  ['Kafka','Aqua','DevOps','Backend','Frontend','Data','MERN','iOS','']
    .forEach(v=>assert.equal(ctx.esRolTecnicoQA(v),false,`${v} NO es Q&A`));
  assert.equal(ctx.esRolTecnicoQA(null),false);
  assert.equal(ctx.esRolTecnicoQA(),false);
});

// ── El paso ──

test('el paso existe y está en Primer día',()=>{
  const paso=ITEMS.filter(it=>it.soloQA);
  assert.equal(paso.length,1,'tendría que haber un solo paso de Q&A');
  assert.equal(paso[0].e,'Primer día');
  assert.ok(ETAPAS.includes(paso[0].e),'su etapa tiene que existir');
});

test('el paso va al final del catálogo: después sólo hay pasos agregados más tarde',()=>{
  // Agregarlo en el medio habría corrido las posiciones ya guardadas. Después
  // de él se sumó el de #Devs, que no lo afecta.
  const i=ITEMS.findIndex(it=>it.soloQA);
  assert.ok(i>=0,'tiene que existir');
  assert.deepEqual(ITEMS.slice(i+1).map(it=>it.t).join('|'),'Agregar al canal #Devs en Slack');
});

test('el paso dice el canal en palabras, no el ID',()=>{
  // "Agregar a #C0CLJAL7XRU" no le dice nada a quien hace el onboarding.
  const t=ctx.textoPasoCanalQA();
  assert.match(t,/canal de Q&A/);
  assert.doesNotMatch(t,/C0CLJAL7XRU|undefined|null|#/);
});

test('el paso lleva el link directo al canal',()=>{
  const paso=ITEMS.find(it=>it.soloQA);
  assert.equal(paso.l,'https://beonstudio.slack.com/archives/C0CLJAL7XRU');
  assert.equal(ctx.linkCanalQA(),paso.l);
});

test('un ID que no tiene forma de canal no se convierte en link',()=>{
  // Mejor un paso sin link que un link roto, o algo raro dentro de un href.
  assert.match(ctx.linkCanalQA('C0CLJAL7XRU'),/\/archives\/C0CLJAL7XRU$/);
  assert.match(ctx.linkCanalQA('G0ABCDEFG'),/\/archives\/G0ABCDEFG$/,'un canal privado también vale');
  ['','#qa','qa-team','C0CL"><script>','javascript:alert(1)','U02P92EEQ2H']
    .forEach(id=>assert.equal(ctx.linkCanalQA(id),'',`"${id}" no es un ID de canal`));
});

// ── Quién lo ve ──

// Los pasos que se VEN: el de Q&A, para quien no es Q&A, queda en su lugar
// pero inactivo (ver getItemsMap).
const pasosDe=(rol,esQA)=>ctx.getItemsMap('Ingreso',rol,esQA).filter(it=>it.activo!==false).map(it=>it.t);

test('aparece sólo para quien es Q&A',()=>{
  const texto=ctx.textoPasoCanalQA();
  assert.ok(pasosDe('Engineer',true).includes(texto),'un Engineer de Q&A lo ve');
  assert.ok(!pasosDe('Engineer',false).includes(texto),'un Engineer que no es Q&A, no');
});

test('vale para cualquier perfil, no sólo Engineer',()=>{
  // El perfil del checklist sale del rol EN EMPRESA; alguien de Q&A podría
  // entrar cargado como Core Team u Otro y el paso corresponde igual.
  const texto=ctx.textoPasoCanalQA();
  ['Engineer','Core Team','Otro'].forEach(rol=>
    assert.ok(pasosDe(rol,true).includes(texto),`${rol} de Q&A tendría que verlo`));
});

test('sin el dato no aparece: el lado seguro',()=>{
  // Si no se sabe si es Q&A, mostrarlo de más correría posiciones guardadas.
  assert.ok(!pasosDe('Engineer').includes(ctx.textoPasoCanalQA()));
});

test('no se cuela en el checklist de egreso',()=>{
  assert.ok(!ctx.getItems('Egreso','—',true).includes(ctx.textoPasoCanalQA()));
});

// ── Lo que no se puede romper: las posiciones ya guardadas ──

test('los pasos de siempre quedan en la misma posición',()=>{
  // Es LA prueba de este cambio: alguien con el onboarding a medias no puede
  // ver sus tildes corridos porque se agregó un paso.
  // Con o sin Q&A, cada paso ocupa la MISMA posición: el de Q&A está en las
  // dos listas (para quien no es Q&A, oculto). Así cambiarle el Role a alguien
  // no corre ningún tilde, tampoco los de los pasos que van después.
  const sinQA=ctx.getItems('Ingreso','Engineer',false);
  const conQA=ctx.getItems('Ingreso','Engineer',true);
  assert.equal(sinQA.join('|'),conQA.join('|'));
  // Lo único que cambia es si se ve.
  const vSin=pasosDe('Engineer',false), vCon=pasosDe('Engineer',true);
  assert.equal(vCon.length,vSin.length+1,'sólo tendría que sumar uno visible');
  assert.ok(vCon.includes(ctx.textoPasoCanalQA())&&!vSin.includes(ctx.textoPasoCanalQA()));
});

test('el progreso guardado sigue significando lo mismo',()=>{
  // Tres pasos tildados antes de que el de Q&A existiera.
  const guardado=[true,true,true];
  const antes=ctx.contarProgreso('Ingreso','Engineer',guardado,false);
  const despues=ctx.contarProgreso('Ingreso','Engineer',guardado,true);
  assert.equal(antes.comp,despues.comp,'los completados no pueden cambiar');
  assert.equal(despues.total,antes.total+1,'sólo crece el total');
});

test('tildar el paso de Q&A no toca a los demás',()=>{
  const items=ctx.getItems('Ingreso','Engineer',true);
  const chk=Array(items.length).fill(false);
  chk[items.length-1]=true;
  const r=ctx.contarProgreso('Ingreso','Engineer',chk,true);
  assert.equal(r.comp,1,'sólo tendría que contar el de Q&A');
  // El total son los pasos VIGENTES: getItems también devuelve los dados de
  // baja, que se dejan en el array para no correr posiciones guardadas.
  assert.equal(r.total,ctx.getActiveIndexes('Ingreso','Engineer',true).length);
});

test('el paso de Q&A está vigente, no dado de baja',()=>{
  // Si entrara como activo:false sumaría al catálogo sin verse nunca.
  const items=ctx.getItems('Ingreso','Engineer',true);
  const activos=ctx.getActiveIndexes('Ingreso','Engineer',true);
  assert.ok(activos.includes(items.length-1),'el paso de Q&A tiene que contar');
});

// ── Y la etapa que se calcula sola ──

test('el paso de Q&A cuenta para avanzar de etapa',()=>{
  const items=ctx.getItems('Ingreso','Engineer',true);
  const todos=Array(items.length).fill(true);
  assert.equal(ctx.calcularEtapa('Ingreso','Engineer',todos,'',true),'Onboarding completo');
});

test('con el paso de Q&A sin tildar no se da por terminado el primer día',()=>{
  const map=ctx.getItemsMap('Ingreso','Engineer',true);
  const chk=map.map(it=>it.e!=='Primer día');
  const etapa=ctx.calcularEtapa('Ingreso','Engineer',chk,'',true);
  assert.notEqual(etapa,'Onboarding completo',
    'falta un paso de Primer día: no puede estar completo');
});
