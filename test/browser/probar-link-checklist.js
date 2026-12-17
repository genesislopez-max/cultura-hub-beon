// Abrir el link de un paso del onboarding no tiene que tildar el paso.
//
// En el modal del kanban el "↗ Link" vive ADENTRO de la fila del paso, y la
// fila entera tilda o destilda al hacerle click. Sin frenar la propagación,
// abrir el link también marcaba el paso como hecho y lo guardaba en Airtable:
// quien hacía click en "Agregar al canal de Q&A" para ir al canal se
// encontraba con el paso tildado sin haberlo hecho. Dos clicks lo destildaban.
//
// Se prueban dos links: el del canal de Q&A, que fue el que se reportó, y el
// primero a Notion, que ya existía y tenía el mismo problema.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  {id:'q1',fields:{Nombre:'Quintina Aguirre','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2026-12-01','Nivel Loyalty':'Spark',Mail:'q@beon.tech',
    Manager:'TEM Uno','Rol técnico':['QA']}},
  {id:'t',fields:{Nombre:'TEM Uno','Rol en empresa':'TEM','Fecha de ingreso':'2019-01-01'}},
];
const CHECKLIST=[{id:'cl0',fields:{Persona:'Quintina Aguirre',Tipo:'Ingreso',
  Rol:'Engineer',Fecha:'2026-12-01',EstadoKanban:'Pre-ingreso'}}];
const T={Personas:PERSONAS,Checklist:CHECKLIST};

const LINKS=[
  {nombre:'canal de Q&A',selector:'#cl-items a[href*="slack.com/archives/C0CLJAL7XRU"]'},
  {nombre:'un paso con link a Notion',selector:'#cl-items a[href*="notion.so"]'},
];

(async()=>{
  const browser=await lanzar();
  const ctx=await browser.newContext({viewport:{width:1400,height:900}});
  const page=await ctx.newPage();
  const escrituras=[];
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(q.method()!=='GET'){
      escrituras.push(`${q.method()} ${(u.match(/path=([^&]+)/)||[])[1]||''}`);
      return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    }
    const t=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[t]||[]})});
  });
  // Las pestañas que se abran no salen a internet: sólo se registra la URL.
  await ctx.route(/^https:\/\/(beonstudio\.slack\.com|www\.notion\.so)\//,
    r=>r.fulfill({status:200,body:'ok'}));
  await page.goto(urlDelHub());
  await page.evaluate(async()=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
  });
  await page.waitForTimeout(500);
  await page.evaluate(()=>showSection('ingresos',null));
  await page.waitForTimeout(900);
  await page.evaluate(()=>openChecklistFromKanban('cl0','Quintina Aguirre','Ingreso',
    'Engineer','2026-12-01','Pre-ingreso'));
  await page.waitForTimeout(500);

  const progreso=()=>page.evaluate(()=>document.getElementById('cl-progress')?.textContent||'');
  const fallas=[];
  for(const l of LINKS){
    const existe=await page.$(l.selector);
    if(!existe){ fallas.push(`no está el link de ${l.nombre}`); continue; }
    const antes=await progreso();
    const previas=escrituras.length;
    const [pestana]=await Promise.all([
      ctx.waitForEvent('page',{timeout:4000}).catch(()=>null),
      page.click(l.selector),
    ]);
    await page.waitForTimeout(700);
    const despues=await progreso();
    const nuevas=escrituras.slice(previas);
    console.log(`── ${l.nombre} ──\n   pestaña: ${pestana?pestana.url():'NO SE ABRIÓ'}`
      +`\n   progreso: "${antes}" → "${despues}"\n   escrituras por el click: ${nuevas.length?nuevas.join(', '):'ninguna'}`);
    if(!pestana) fallas.push(`el link de ${l.nombre} no abrió ninguna pestaña`);
    if(antes!==despues) fallas.push(`abrir el link de ${l.nombre} cambió el progreso: "${antes}" → "${despues}"`);
    if(nuevas.length) fallas.push(`abrir el link de ${l.nombre} escribió en Airtable: ${nuevas.join(', ')}`);
    if(pestana) await pestana.close();
  }
  await browser.close();

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ Los links de los pasos abren su destino sin tildar el paso');
  process.exit(fallas.length?1:0);
})();
