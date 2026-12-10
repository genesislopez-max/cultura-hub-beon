// "Sincronizar Glassdoor" tiene que decir SIEMPRE cómo quedaron los nombres.
//
// El aviso de arriba de la tabla aparece solo cuando hay algo que corregir, así
// que cuando está todo bien no queda ninguna señal: quien entra a chequear no
// puede distinguir "está todo en orden" de "esto no anda". El sync es el botón
// que ya se usa para poner la pestaña al día, así que el chequeo va ahí.
//
// Va en el MISMO toast que el resultado del sync, no en uno aparte: el toast es
// un solo elemento, y un segundo mensaje pisaría al primero.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');
const A=new Date().getFullYear();

const TEM={id:'t',fields:{Nombre:'TEM X','Rol en empresa':'TEM','Fecha de ingreso':`${A-6}-01-01`}};
const OK={id:'p1',fields:{Nombre:'Carla Ok','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${A-1}-01-01`,Manager:'TEM X','Nivel Loyalty':'Ray'}};
const JESUS={id:'p2',fields:{Nombre:'Jesús Figueroa','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${A-2}-01-01`,Manager:'TEM X','Nivel Loyalty':'Ray'}};

const evOk={id:'evOk',fields:{Evento:'📝 Review Glassdoor — Carla Ok',Tipo:'Glassdoor',
  Fecha:`${A+1}-03-01`,Estado:'Pendiente'}};
const evJesusMal={id:'evJ',fields:{Evento:'📝 Review Glassdoor — Jesus Figueroa',Tipo:'Glassdoor',
  Fecha:`${A+1}-03-02`,Estado:'Pendiente'}};
const evJesusOk={id:'evJ',fields:{Evento:'📝 Review Glassdoor — Jesús Figueroa',Tipo:'Glassdoor',
  Fecha:`${A+1}-03-02`,Estado:'Pendiente'}};
const evHuerfano={id:'evH',fields:{Evento:'📝 Review Glassdoor — Pedro Gomez',Tipo:'Glassdoor',
  Fecha:`${A+1}-03-03`,Estado:'Pendiente'}};

async function correr(eventos){
  const T={Personas:[OK,JESUS,TEM],Eventos:eventos,
    Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],Proyectos:[],Checklist:[],
    Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
    'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],'Eventos Feedback':[],
    'Historial Loyalty':[]};
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:900}});
  const posts=[];
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(u.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    const tabla=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    if(q.method()==='POST'){ posts.push(tabla); return route.fulfill({status:200,contentType:'application/json',body:'{"id":"nuevo","fields":{}}'}); }
    if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[tabla]||[]})});
  });
  await page.goto(urlDelHub());
  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(res=>setTimeout(res,ms));
    await esperar(400);
    showSection('reviews',null); await esperar(300);
    await sincronizarGlassdoor(); await esperar(900);
    const t=document.getElementById('toast');
    return{toast:(t.textContent||'').replace(/\s+/g,' ').trim(),
      visible:t.classList.contains('show'),
      rojo:/red/.test(t.style.background||'')};
  });
  await browser.close();
  return r;
}

(async()=>{
  const fallas=[];

  // 1 · Todo en orden: tiene que decirlo igual, sin alarmar
  const bien=await correr([evOk,evJesusOk]);
  console.log('Todo en orden →',bien.toast);
  if(!/Glassdoor sincronizado/.test(bien.toast)) fallas.push('se perdió el resultado del sync: '+bien.toast);
  if(!/nombres al día: los 2 reminders coinciden con su ficha/.test(bien.toast))
    fallas.push('no informa que los nombres están al día: '+bien.toast);
  if(!bien.visible) fallas.push('el mensaje no llegó a mostrarse');
  if(bien.rojo) fallas.push('marca como error algo que está en orden');

  // 2 · Con algo pendiente: lo dice y manda al aviso
  const mal=await correr([evOk,evJesusMal,evHuerfano]);
  console.log('Con pendientes →',mal.toast);
  if(!/Glassdoor sincronizado/.test(mal.toast)) fallas.push('se perdió el resultado del sync: '+mal.toast);
  if(!/1 con el nombre escrito distinto/.test(mal.toast)) fallas.push('no cuenta los nombres desparejos: '+mal.toast);
  if(!/1 sin ficha en Personas \(Pedro Gomez\)/.test(mal.toast)) fallas.push('no nombra al huérfano: '+mal.toast);
  if(!/mirá el aviso arriba de la tabla/.test(mal.toast)) fallas.push('no dice dónde mirar: '+mal.toast);
  if(/al día/.test(mal.toast)) fallas.push('dice que está al día habiendo pendientes: '+mal.toast);
  if(!mal.rojo) fallas.push('no destaca que quedó algo pendiente');

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ El sync informa siempre cómo quedaron los nombres, haya o no haya algo que corregir');
  process.exit(fallas.length?1:0);
})();
