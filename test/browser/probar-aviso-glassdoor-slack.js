// Al marcar una Glassdoor review como solicitada tiene que llegar un aviso al
// canal que sigue ese proceso.
//
// Se puede marcar de DOS formas —el botón "Solicitada" de la fila, que usa la
// fecha de hoy, y el modal, donde se elige la fecha—, así que lo que importa
// es que las dos avisen y digan lo mismo. Y que el aviso salga DESPUÉS de que
// Airtable confirmó: anunciar algo que no se guardó es peor que no anunciarlo.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const A=new Date().getFullYear();
const PERSONAS=[
  {id:'p1',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${A-2}-01-01`,Manager:'Juan Diaz','Nivel Loyalty':'Ray'}},
  {id:'p2',fields:{Nombre:'Bruno Lopez','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${A-2}-01-01`,Manager:'Juan Diaz','Nivel Loyalty':'Ray'}},
  {id:'t1',fields:{Nombre:'Juan Diaz','Rol en empresa':'TEM','Fecha de ingreso':`${A-5}-01-01`}},
];
const EVENTOS=[
  {id:'ev1',fields:{Evento:'📝 Review Glassdoor — Ana Perez',Tipo:'Glassdoor',
    Fecha:`${A}-12-01`,Estado:'Pendiente'}},
  {id:'ev2',fields:{Evento:'📝 Review Glassdoor — Bruno Lopez',Tipo:'Glassdoor',
    Fecha:`${A}-12-02`,Estado:'Pendiente'}},
];

function tablas(){
  return {Personas:PERSONAS,Eventos:EVENTOS.map(r=>({...r,fields:{...r.fields}})),
    Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],Proyectos:[],
    Checklist:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
    'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],'Eventos Feedback':[],
    'Historial Loyalty':[]};
}

// camino: 'boton' marca desde la fila, 'modal' guarda una fecha elegida.
// fallaAirtable: el PATCH devuelve error, para ver que NO se avise.
// sinWebhook: el servidor responde como cuando falta SLACK_WEBHOOK_GLASSDOOR
//   (el canal es privado, así que no manda el mensaje a ningún otro lado).
async function correr({camino,fallaAirtable,sinWebhook}){
  const T=tablas();
  const slack=[];
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(u.includes('/api/slack')){
      slack.push(JSON.parse(q.postData()||'{}'));
      return route.fulfill({status:200,contentType:'application/json',
        body:sinWebhook
          ?'{"skipped":true,"motivo":"sin_webhook","variable":"SLACK_WEBHOOK_GLASSDOOR"}'
          :'{"ok":true}'});
    }
    const path=(u.match(/path=([^&]+)/)||[])[1]||'';
    const [tabla,recId]=path.split('/');
    if(q.method()==='PATCH'){
      if(fallaAirtable) return route.fulfill({status:500,contentType:'application/json',
        body:'{"error":{"message":"Airtable se cayó"}}'});
      const fields=JSON.parse(q.postData()||'{}').fields||{};
      const rec=(T[tabla]||[]).find(r=>r.id===recId);
      if(rec) Object.assign(rec.fields,fields);
      return route.fulfill({status:200,contentType:'application/json',
        body:JSON.stringify({id:recId,fields})});
    }
    if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[tabla]||[]})});
  });
  await page.goto(urlDelHub());

  const r=await page.evaluate(async({camino})=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(res=>setTimeout(res,ms));
    await esperar(400);
    showSection('reviews',null);
    await esperar(400);

    if(camino==='boton'){
      const btn=[...document.querySelectorAll('#tbody-glassdoor .gd-btn-solicitada')][0];
      if(!btn) return {error:'no hay botón "Solicitada" en la fila'};
      btn.click();
      await esperar(900);
    } else {
      openGDModal('ev1');
      await esperar(300);
      const input=document.getElementById('gd-modal-fecha');
      if(!input) return {error:'no hay input de fecha en el modal'};
      input.value=`${new Date().getFullYear()}-12-10`;
      await guardarFechaGD();
      await esperar(900);
    }
    const t=document.getElementById('toast');
    return {toast:(t?.textContent||'').replace(/\s+/g,' ').trim(),
      toastRojo:/red/.test(t?.style?.background||'')};
  },{camino});

  await browser.close();
  return {...r,slack,eventos:T.Eventos};
}

(async()=>{
  const fallas=[];
  const anio=new Date().getFullYear();

  // ── 1 · Desde el botón de la fila ──
  const b=await correr({camino:'boton'});
  console.log('── Botón "Solicitada" ──');
  console.log('   a Slack:',JSON.stringify(b.slack,null,1));
  if(b.error) fallas.push(b.error);
  if(b.slack.length!==1) fallas.push(`el botón mandó ${b.slack.length} mensajes a Slack en vez de 1`);
  const m1=b.slack[0]||{};
  if(m1.canal!=='glassdoor') fallas.push(`no va al canal de Glassdoor: "${m1.canal}"`);
  if(!/Glassdoor review solicitada/.test(m1.text||'')) fallas.push('el mensaje no dice de qué se trata');
  if(!/Ana Perez/.test(m1.text||'')) fallas.push('el mensaje no dice de quién es: '+m1.text);
  if(!/TEM: Juan Diaz/.test(m1.text||'')) fallas.push('el mensaje no dice el TEM: '+m1.text);
  if(!/Solicitada el /.test(m1.text||'')) fallas.push('el mensaje no dice cuándo se pidió: '+m1.text);
  if(!new RegExp(`prevista para el 01 de dic de ${anio}`).test(m1.text||''))
    fallas.push('el mensaje no dice para cuándo estaba prevista: '+m1.text);

  // ── 2 · Desde el modal, con una fecha elegida ──
  const m=await correr({camino:'modal'});
  console.log('\n── Modal con fecha elegida ──');
  console.log('   a Slack:',JSON.stringify(m.slack,null,1));
  if(m.error) fallas.push(m.error);
  if(m.slack.length!==1) fallas.push(`el modal mandó ${m.slack.length} mensajes a Slack en vez de 1`);
  const m2=m.slack[0]||{};
  if(m2.canal!=='glassdoor') fallas.push(`desde el modal no va al canal de Glassdoor: "${m2.canal}"`);
  // Los dos caminos dicen lo mismo, salvo la fecha, que es lo único que cambia
  if(!new RegExp(`Solicitada el 10 de dic de ${anio}`).test(m2.text||''))
    fallas.push('el modal no usa la fecha elegida: '+m2.text);
  const forma=t=>(t||'').replace(/\d{2} de \w+ de \d{4}/g,'FECHA');
  if(forma(m1.text)!==forma(m2.text))
    fallas.push(`los dos caminos dicen cosas distintas:\n      botón: ${forma(m1.text)}\n      modal: ${forma(m2.text)}`);

  // ── 3 · Si Airtable falla, no se anuncia nada ──
  const f=await correr({camino:'boton',fallaAirtable:true});
  console.log('\n── Con Airtable caído ──');
  console.log('   a Slack:',JSON.stringify(f.slack));
  if(f.slack.length) fallas.push('avisó a Slack algo que no se llegó a guardar: '+JSON.stringify(f.slack));

  // ── 4 · Sin la variable configurada: el canal es privado, así que el
  //        mensaje no va a ningún otro lado — y el Hub lo dice en vez de
  //        callárselo, que si no la review queda marcada y nadie se entera.
  const s=await correr({camino:'boton',sinWebhook:true});
  console.log('\n── Sin SLACK_WEBHOOK_GLASSDOOR configurada ──');
  console.log('   toast:',s.toast);
  if(!/marcada como solicitada/.test(s.toast||''))
    fallas.push('se perdió la confirmación de que la review quedó marcada: '+s.toast);
  if(!/no se avisó a Slack/.test(s.toast||''))
    fallas.push('no se dice que el aviso no salió: '+s.toast);
  if(!/SLACK_WEBHOOK_GLASSDOOR/.test(s.toast||''))
    fallas.push('no se dice qué variable falta: '+s.toast);
  if(!s.toastRojo) fallas.push('el aviso de que algo quedó sin hacer no se destaca');

  // Y con todo bien configurado, ese aviso no aparece
  if(/no se avisó a Slack/.test(b.toast||''))
    fallas.push('aparece el aviso de configuración cuando el mensaje sí salió: '+b.toast);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ Las dos formas avisan al canal privado y dicen lo mismo; no se avisa si el guardado falló, y si falta el webhook no se manda a otro canal: se dice');
  process.exit(fallas.length?1:0);
})();
