// Glassdoor cruza cada reminder con la ficha de la persona por el nombre que
// lleva escrito el título del evento ("Review Glassdoor — Fulano"). Ese cruce
// se hacía con comparación exacta y quedándose con la primera ficha que
// apareciera, y fallaba de dos formas:
//
//  · con dos fichas de la misma persona (cambió de correo, se le cargó una
//    nueva) leía la vieja: al cambiarle el TEM en la ficha vigente, Glassdoor
//    seguía mostrando el anterior;
//  · con un acento de diferencia entre el evento y la ficha ("Jesus"/"Jesús")
//    no encontraba a nadie y el reminder se caía de la lista entero.
//
// La suite cubre la lógica; acá se mira lo que ve la persona: las filas, el
// contador del header, el filtro por manager y el modal del engineer.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const ANIO=new Date().getFullYear();

// Ana volvió a BEON con otro correo: quedaron dos fichas y la vieja va primera.
const FICHA_VIEJA={id:'pVieja',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-4}-01-01`,'Fecha de egreso':`${ANIO-2}-06-30`,
  Manager:'TEM Anterior','Nivel Loyalty':'Ray',Proyecto:'Proyecto Viejo'}};
const FICHA_NUEVA={id:'pNueva',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-1}-08-01`,Manager:'TEM Actual','Nivel Loyalty':'Ray',
  Proyecto:'Proyecto Nuevo'}};
// A Jesús el evento lo tiene cargado sin acento.
const JESUS={id:'pJesus',fields:{Nombre:'Jesús Figueroa','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-2}-01-01`,Manager:'TEM Actual','Nivel Loyalty':'Ray'}};
// Y alguien que sí se fue: su reminder no tiene que seguir apareciendo.
const EGRESADO={id:'pEx',fields:{Nombre:'Ex Engineer','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${ANIO-5}-01-01`,'Fecha de egreso':`${ANIO-1}-01-01`,Manager:'TEM Actual'}};
const TEMS=[
  {id:'t1',fields:{Nombre:'TEM Anterior','Rol en empresa':'TEM','Fecha de ingreso':`${ANIO-6}-01-01`}},
  {id:'t2',fields:{Nombre:'TEM Actual','Rol en empresa':'TEM','Fecha de ingreso':`${ANIO-6}-01-01`}},
];

const EVENTOS=[
  {id:'evAna',fields:{Evento:'📝 Review Glassdoor — Ana Perez',Tipo:'Glassdoor',
    Fecha:`${ANIO+1}-03-10`,Estado:'Pendiente'}},
  {id:'evJesus',fields:{Evento:'📝 Review Glassdoor — Jesus Figueroa',Tipo:'Glassdoor',
    Fecha:`${ANIO+1}-03-11`,Estado:'Pendiente'}},
  {id:'evEx',fields:{Evento:'📝 Review Glassdoor — Ex Engineer',Tipo:'Glassdoor',
    Fecha:`${ANIO+1}-03-12`,Estado:'Pendiente'}},
];

const TABLAS={
  Personas:[FICHA_VIEJA,FICHA_NUEVA,JESUS,EGRESADO,...TEMS],
  Eventos:EVENTOS,
  Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],Proyectos:[],
  Checklist:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],'Eventos Feedback':[],
  'Historial Loyalty':[],
};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});

  await page.route('**/api/**',route=>{
    const req=route.request();
    const url=decodeURIComponent(req.url());
    if(url.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    if(req.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    const tabla=((url.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    route.fulfill({status:200,contentType:'application/json',
      body:JSON.stringify({records:TABLAS[tabla]||[]})});
  });

  await page.goto(urlDelHub());

  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x';
    window.puedeEscribir=()=>true;
    window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(res=>setTimeout(res,ms));
    await esperar(400);
    showSection('reviews',null);
    await esperar(300);

    const modalDe=id=>{
      openGDModal(id);
      const txt=document.getElementById('gd-modal-body').textContent;
      return{abierto:document.getElementById('gd-modal-nombre').textContent,
        tem:(txt.match(/TEM \/ Manager(.*?)Fecha a solicitar/)||[])[1]||'',
        proyecto:(txt.match(/Proyecto(.*?)Ingreso/)||[])[1]||''};
    };
    const ana=modalDe('evAna'); closeGDModal();
    const jesus=modalDe('evJesus'); closeGDModal();

    return{
      filas:[...document.querySelectorAll('#tbody-glassdoor .gd-name')].map(e=>e.textContent.trim()),
      badge:(document.getElementById('rv-badge-gd')||{}).textContent||'',
      filtro:[...(document.getElementById('gd-manager')||{options:[]}).options].map(o=>o.value).filter(Boolean),
      ana,jesus,
    };
  });

  console.log('Filas    :',r.filas.join(' | ')||'(ninguna)');
  console.log('Header   :',r.badge);
  console.log('Filtro   :',r.filtro.join(', ')||'(vacío)');
  console.log('Modal Ana:',JSON.stringify(r.ana));
  console.log('Modal Jes:',JSON.stringify(r.jesus));
  await browser.close();

  const fallas=[];

  // 1 · Con dos fichas manda la vigente: su TEM, su proyecto, y sigue en la lista
  if(!r.filas.includes('Ana Perez')) fallas.push('Ana Perez no aparece en la lista');
  if(r.ana.abierto!=='Ana Perez') fallas.push('el modal de Ana no abrió: '+r.ana.abierto);
  if(r.ana.tem!=='TEM Actual') fallas.push('el modal muestra el TEM de la ficha vieja: '+r.ana.tem);
  if(r.ana.proyecto!=='Proyecto Nuevo') fallas.push('el modal muestra el proyecto de la ficha vieja: '+r.ana.proyecto);

  // 2 · Un acento de diferencia no borra a la persona de la pestaña
  if(!r.filas.includes('Jesus Figueroa')) fallas.push('el reminder de Jesús desapareció por el acento');
  if(r.jesus.abierto!=='Jesus Figueroa') fallas.push('el modal de Jesús no abrió: '+r.jesus.abierto);
  if(r.jesus.tem!=='TEM Actual') fallas.push('Jesús queda sin TEM por el acento: '+r.jesus.tem);

  // 3 · Quien se fue de verdad sí sale
  if(r.filas.includes('Ex Engineer')) fallas.push('sigue mostrando el reminder de alguien que egresó');
  if(!/2 engineers/.test(r.badge)) fallas.push('el contador del header no coincide: '+r.badge);

  // 4 · El filtro por manager ofrece el TEM de hoy, no el de la ficha vieja
  if(!r.filtro.includes('TEM Actual')) fallas.push('el filtro no ofrece el TEM actual: '+r.filtro.join(', '));
  if(r.filtro.includes('TEM Anterior')) fallas.push('el filtro todavía ofrece el TEM de la ficha vieja');

  console.log(fallas.length
    ? '\n❌ '+fallas.join('\n❌ ')
    : '\n✅ Glassdoor resuelve la persona por nombre normalizado y ficha vigente: TEM al día, nadie se pierde por un acento');
  process.exit(fallas.length?1:0);
})();
