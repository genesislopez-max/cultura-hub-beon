// Emparejar el nombre de los reminders de Glassdoor con la ficha de cada
// persona. El Hub ya los resuelve bien aunque estén escritos distinto; lo que
// queda desparejo es el dato guardado en Airtable.
//
// Acá se mira el circuito entero: que el aviso aparezca y diga lo que
// corresponde, que el botón escriba exactamente los títulos que mostró el
// cartel de confirmación, que no toque fechas ni estados, que no toque los
// reminders que no resuelven a nadie, y que el aviso se vaya cuando ya no
// queda nada que emparejar.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const ANIO=new Date().getFullYear();

const PERSONAS=[
  // Escrito con acento en la ficha, sin acento en el evento.
  {id:'pJ',fields:{Nombre:'Jesús Figueroa','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${ANIO-2}-01-01`,Manager:'TEM Actual','Nivel Loyalty':'Ray'}},
  // Dos fichas: la vigente escribe el apellido con acento.
  {id:'pAnaVieja',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${ANIO-4}-01-01`,'Fecha de egreso':`${ANIO-2}-06-30`,Manager:'TEM Anterior'}},
  {id:'pAnaNueva',fields:{Nombre:'Ana Pérez','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${ANIO-1}-08-01`,Manager:'TEM Actual','Nivel Loyalty':'Ray'}},
  // Éste ya está bien escrito: no se tiene que tocar.
  {id:'pOk',fields:{Nombre:'Carla Ok','Rol en empresa':'Engineer',
    'Fecha de ingreso':`${ANIO-1}-01-01`,Manager:'TEM Actual','Nivel Loyalty':'Ray'}},
  {id:'t2',fields:{Nombre:'TEM Actual','Rol en empresa':'TEM','Fecha de ingreso':`${ANIO-6}-01-01`}},
];

const EVENTOS=[
  {id:'evJesus',fields:{Evento:'📝 Review Glassdoor — Jesus Figueroa',Tipo:'Glassdoor',
    Fecha:`${ANIO+1}-03-11`,Estado:'Pendiente'}},
  {id:'evAna',fields:{Evento:'📝 Review Glassdoor — Ana Perez',Tipo:'Glassdoor',
    Fecha:`${ANIO+1}-03-10`,Estado:'Pendiente'}},
  {id:'evOk',fields:{Evento:'📝 Review Glassdoor — Carla Ok',Tipo:'Glassdoor',
    Fecha:`${ANIO+1}-03-12`,Estado:'Pendiente'}},
  // No corresponde a ninguna ficha: hay que mirarlo a mano, no tocarlo.
  {id:'evFantasma',fields:{Evento:'📝 Review Glassdoor — Pedro Gomez',Tipo:'Glassdoor',
    Fecha:`${ANIO+1}-03-13`,Estado:'Pendiente'}},
  // Otro tipo de evento con el mismo formato: tampoco se toca.
  {id:'evCumple',fields:{Evento:'🎂 Cumpleaños — Jesus Figueroa',Tipo:'Cumpleaños',
    Fecha:`${ANIO+1}-04-01`}},
];

const TABLAS={
  Personas:PERSONAS,Eventos:EVENTOS,
  Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],Proyectos:[],
  Checklist:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],'Eventos Feedback':[],
  'Historial Loyalty':[],
};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  const patches=[];

  await page.route('**/api/**',route=>{
    const req=route.request();
    const url=decodeURIComponent(req.url());
    if(url.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    const path=(url.match(/path=([^&]+)/)||[])[1]||'';
    const [tabla,recId]=path.split('/');
    if(req.method()==='PATCH'){
      const fields=JSON.parse(req.postData()||'{}').fields||{};
      patches.push({tabla,recId,fields});
      const rec=(TABLAS[tabla]||[]).find(r=>r.id===recId);
      if(rec) Object.assign(rec.fields,fields);  // Airtable guardaría esto
      return route.fulfill({status:200,contentType:'application/json',
        body:JSON.stringify({id:recId,fields})});
    }
    if(req.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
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

    const aviso=()=>(document.getElementById('gd-aviso-nombres')||{}).textContent||'';
    const avisoAntes=aviso().replace(/\s+/g,' ').trim();
    const hayBoton=!!document.getElementById('btn-emparejar-nombres');

    // Lo que el cartel le va a mostrar a la persona antes de escribir.
    let textoConfirm='';
    window.confirm=t=>{textoConfirm=t;return true;};

    await emparejarNombresGD();
    await esperar(800);

    return{avisoAntes,hayBoton,textoConfirm,
      avisoDespues:aviso().replace(/\s+/g,' ').trim(),
      filas:[...document.querySelectorAll('#tbody-glassdoor .gd-name')].map(e=>e.textContent.trim())};
  });

  console.log('Aviso antes :',r.avisoAntes||'(vacío)');
  console.log('Confirmación:\n'+r.textoConfirm.split('\n').map(l=>'   '+l).join('\n'));
  console.log('Escrituras  :',JSON.stringify(patches));
  console.log('Aviso después:',r.avisoDespues||'(vacío)');
  console.log('Filas        :',r.filas.join(' | '));
  await browser.close();

  const fallas=[];
  const escrito=id=>patches.find(p=>p.recId===id);

  // 1 · El aviso aparece, distingue los dos casos y ofrece el botón
  if(!/escrito distinto/.test(r.avisoAntes)) fallas.push('el aviso no menciona los nombres desparejos: '+r.avisoAntes);
  if(!/Pedro Gomez/.test(r.avisoAntes)) fallas.push('el aviso no nombra al reminder sin ficha');
  if(!/no corresponde a ninguna ficha/.test(r.avisoAntes)) fallas.push('el aviso no separa el caso que hay que mirar a mano');
  if(!r.hayBoton) fallas.push('no aparece el botón para emparejar');

  // 2 · El cartel dice lo mismo que después hace
  if(!/Jesus Figueroa {2}→ {2}Jesús Figueroa/.test(r.textoConfirm)) fallas.push('la confirmación no muestra el cambio de Jesús');
  if(!/Ana Perez {2}→ {2}Ana Pérez/.test(r.textoConfirm)) fallas.push('la confirmación no muestra el cambio de Ana');
  if(/Pedro Gomez/.test(r.textoConfirm)) fallas.push('la confirmación incluye un reminder que no se puede emparejar');

  // 3 · Escribe exactamente eso, conservando el prefijo del título
  if(patches.length!==2) fallas.push(`escribió ${patches.length} registros en vez de 2`);
  if(patches.some(p=>p.tabla!=='Eventos')) fallas.push('escribió fuera de la tabla Eventos');
  if(escrito('evJesus')?.fields?.Evento!=='📝 Review Glassdoor — Jesús Figueroa')
    fallas.push('el título de Jesús quedó mal: '+JSON.stringify(escrito('evJesus')?.fields));
  // Con dos fichas tiene que usar la grafía de la vigente.
  if(escrito('evAna')?.fields?.Evento!=='📝 Review Glassdoor — Ana Pérez')
    fallas.push('el título de Ana no usa la grafía de la ficha vigente: '+JSON.stringify(escrito('evAna')?.fields));

  // 4 · No toca nada más
  if(escrito('evOk')) fallas.push('tocó un reminder que ya estaba bien escrito');
  if(escrito('evFantasma')) fallas.push('tocó el reminder que no corresponde a ninguna ficha');
  if(escrito('evCumple')) fallas.push('tocó un evento que no es de Glassdoor');
  const camposDeMas=patches.filter(p=>Object.keys(p.fields).join()!=='Evento');
  if(camposDeMas.length) fallas.push('escribió campos además del título: '+JSON.stringify(camposDeMas));

  // 5 · Después queda solo lo que hay que mirar a mano
  if(/escrito distinto/.test(r.avisoDespues)) fallas.push('el aviso sigue pidiendo emparejar: '+r.avisoDespues);
  if(!/Pedro Gomez/.test(r.avisoDespues)) fallas.push('el aviso perdió el caso que hay que mirar a mano: '+r.avisoDespues);
  if(!r.filas.includes('Jesús Figueroa')) fallas.push('la lista no quedó con el nombre emparejado: '+r.filas.join(', '));

  console.log(fallas.length
    ? '\n❌ '+fallas.join('\n❌ ')
    : '\n✅ Empareja solo lo que sabe de quién es, escribe lo que mostró, y deja listado lo que hay que mirar a mano');
  process.exit(fallas.length?1:0);
})();
