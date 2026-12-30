// Onboarding: quien entra con rol técnico Q&A lleva un paso más.
//
// Q&A no es un rol EN EMPRESA —entra como Engineer— sino un rol TÉCNICO, que
// vive en Personas y no en el Checklist. El Checklist sólo guarda el perfil
// (Engineer / Core Team / Otro), que no distingue a un Q&A de cualquier otro
// Engineer: por eso hay que resolverlo por nombre contra Personas.
//
// Lo que este chequeo protege de verdad: que la tarjeta del kanban y el modal
// cuenten LOS MISMOS pasos. ItemsCompletados guarda posiciones, así que si una
// vista contara con el paso de Q&A y la otra sin él, los tildes guardados
// pasarían a señalar otro paso.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const persona=(id,nombre,rolTec)=>({id,fields:{Nombre:nombre,'Rol en empresa':'Engineer',
  'Fecha de ingreso':'2026-12-01','Nivel Loyalty':'Spark',Mail:`${id}@beon.tech`,
  Manager:'TEM Uno','Rol técnico':rolTec}});

const PERSONAS=[
  // Las grafías con las que puede estar cargado el rol.
  persona('q1','Quintina Aguirre',['QA']),
  persona('q2','Quimey Arce',['Q&A']),
  persona('q3','Quirino Ávila',['QA Engineer','MERN']),
  persona('q4','Queta Alonso',['Automation QA']),
  // Y gente que NO es Q&A, incluida una que contiene las letras.
  persona('n1','Nadia Backend',['Backend']),
  persona('n2','Nicolás Kafka',['Kafka','DevOps']),
  {id:'t',fields:{Nombre:'TEM Uno','Rol en empresa':'TEM','Fecha de ingreso':'2019-01-01'}},
];
const CHECKLIST=PERSONAS.filter(p=>p.id!=='t').map((p,i)=>({id:'cl'+i,
  fields:{Persona:p.fields.Nombre,Tipo:'Ingreso',Rol:'Engineer',
    Fecha:'2026-12-01',EstadoKanban:'Pre-ingreso'}}));

const T={Personas:PERSONAS,Checklist:CHECKLIST,Beneficios:[],'Beneficios Asignados':[],
  'Historial Loyalty':[],'Presupuesto Loyalty':[],Proyectos:[],Capacitaciones:[],
  'Ambassador Week':[],'Off Sites':[],'Get Together':[],'Asistencia a Actividades':[],
  'Meet our Teams':[],Tareas:[],Eventos:[],'Eventos Feedback':[]};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1480,height:1000}});
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(u.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    const t=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[t]||[]})});
  });
  await page.goto(urlDelHub());

  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(res=>setTimeout(res,ms));
    await esperar(400);
    showSection('ingresos',null);
    await esperar(1000);
    const lim=e=>((e?.innerText)||(e?.textContent)||'').replace(/\s+/g,' ').trim();
    // Si la función no existe, el chequeo lo dice en vez de reventar: una
    // falla legible dice qué falta, un ReferenceError obliga a reconstruirlo.
    const textoPaso=typeof textoPasoCanalQA==='function'?textoPasoCanalQA():'';

    // Cada tarjeta del kanban, con su progreso tal como se ve.
    const tarjetas=[...document.querySelectorAll('#page-ingresos .kanban-card')].map(c=>({
      nombre:lim(c.querySelector('.kc-name')),
      progreso:lim(c.querySelector('.kc-pct')),
    }));

    // Y el modal de cada una: los pasos que lista y su contador.
    const modales={};
    // Las tarjetas guardan su id en cacheChecklistFields al renderizarse.
    for(const [id,f] of Object.entries(cacheChecklistFields||{})){
      if((f.Tipo||'Ingreso')!=='Ingreso') continue;
      openChecklistFromKanban(id,f.Persona,'Ingreso',f.Rol,f.Fecha,f.EstadoKanban);
      await esperar(220);
      modales[f.Persona]={
        pasos:[...document.querySelectorAll('#cl-items .cl-item, #cl-items label')].map(lim).filter(Boolean),
        contador:lim(document.getElementById('cl-progress')),
        // Sin texto que buscar no "tiene el paso": includes('') da siempre
        // true y el chequeo reportaría que todos lo tienen.
        tienePaso:!!textoPaso&&lim(document.getElementById('cl-items')).includes(textoPaso),
        // El link al canal de Q&A, si está. Se busca ESE canal y no cualquier
        // link a Slack: el paso de #Devs también lleva uno.
        linkCanal:([...document.querySelectorAll('#cl-items a[href*="/archives/C0CLJAL7XRU"]')]
          .map(a=>a.getAttribute('href'))[0])||'',
        linkDevs:([...document.querySelectorAll('#cl-items a[href*="/archives/C02E05G1DLL"]')]
          .map(a=>a.getAttribute('href'))[0])||'',
      };
      closeChecklistOverlay();
      await esperar(150);
    }
    return {tarjetas,modales,textoPaso};
  });

  console.log('── Paso que se busca ──\n   "'+r.textoPaso+'"');
  console.log('\n── Tarjetas del kanban ──');
  r.tarjetas.forEach(t=>console.log(`   ${t.nombre} · ${t.progreso}`));
  console.log('\n── ¿Lista el paso el modal de cada uno? ──');
  Object.entries(r.modales).forEach(([n,m])=>
    console.log(`   ${m.tienePaso?'✔':'·'} ${n} · ${m.contador}`));
  await browser.close();

  const fallas=[];
  const QA=['Quintina Aguirre','Quimey Arce','Quirino Ávila','Queta Alonso'];
  const NO_QA=['Nadia Backend','Nicolás Kafka'];

  if(!r.textoPaso){
    fallas.push('no existe textoPasoCanalQA(): el paso del canal no está definido');
  } else if(!/canal/i.test(r.textoPaso)){
    fallas.push('el texto del paso no habla del canal: "'+r.textoPaso+'"');
  }

  // 1 · Lo ve quien es Q&A, con cualquiera de las grafías
  if(r.textoPaso) QA.forEach(n=>{
    const m=r.modales[n];
    if(!m) fallas.push(`no se abrió el checklist de ${n}`);
    else if(!m.tienePaso) fallas.push(`${n} es Q&A y no ve el paso del canal`);
  });

  // 2 · Y no lo ve quien no lo es — incluida "Kafka", que contiene las letras
  NO_QA.forEach(n=>{
    const m=r.modales[n];
    if(!m) fallas.push(`no se abrió el checklist de ${n}`);
    else if(m.tienePaso) fallas.push(`${n} NO es Q&A y le aparece el paso del canal`);
  });

  // 2b · Y el paso lleva el link directo al canal de Q&A
  if(r.textoPaso) QA.forEach(n=>{
    const m=r.modales[n];
    if(m&&m.linkCanal!=='https://beonstudio.slack.com/archives/C0CLJAL7XRU')
      fallas.push(`el paso de ${n} no linkea al canal de Q&A: "${m.linkCanal}"`);
  });
  NO_QA.forEach(n=>{
    const m=r.modales[n];
    if(m&&m.linkCanal) fallas.push(`${n} no es Q&A y tiene el link al canal`);
  });

  // 2c · Todas las tarjetas son de perfil Engineer: todas llevan #Devs, sean o
  //      no Q&A.
  [...QA,...NO_QA].forEach(n=>{
    const m=r.modales[n];
    if(m&&m.linkDevs!=='https://beonstudio.slack.com/archives/C02E05G1DLL')
      fallas.push(`${n} es Engineer y no tiene el paso de #Devs con su link`);
  });

  // 3 · Lo que de verdad importa: la tarjeta y el modal cuentan lo mismo.
  //     Si se desincronizaran, los tildes guardados señalarían otro paso.
  const totalDe=txt=>{const m=/(\d+)\s*\/\s*(\d+)/.exec(txt)||/de\s*(\d+)/.exec(txt);return m?m[m.length-1]:null;};
  r.tarjetas.forEach(t=>{
    const modal=r.modales[t.nombre];
    if(!modal) return;
    const enTarjeta=totalDe(t.progreso);
    const enModal=(/(\d+)\/(\d+)/.exec(modal.contador)||[])[2];
    if(!enTarjeta||!enModal)
      fallas.push(`no se pudo leer el progreso de ${t.nombre}: tarjeta "${t.progreso}" modal "${modal.contador}"`);
    else if(enTarjeta!==enModal)
      fallas.push(`${t.nombre}: la tarjeta cuenta ${enTarjeta} pasos y el modal ${enModal}`);
  });

  // 4 · Y quien es Q&A tiene exactamente un paso más que quien no
  const total=n=>{const m=r.modales[n];return m?Number((/(\d+)\/(\d+)/.exec(m.contador)||[])[2]):null;};
  const tQA=total(QA[0]),tNo=total(NO_QA[0]);
  if(tQA!==null&&tNo!==null&&tQA!==tNo+1)
    fallas.push(`Q&A tendría que tener un paso más: ${tQA} contra ${tNo}`);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ El paso del canal aparece sólo para Q&A, y la tarjeta y el modal cuentan los mismos pasos');
  process.exit(fallas.length?1:0);
})();
