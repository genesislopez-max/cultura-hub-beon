// El cierre automático arregla de acá en adelante. Lo cargado antes sigue
// figurando Activo en Airtable, y sin una lista habría que abrir la card de
// cada ex BEONer para encontrarlo.
//
// La lista se arma con el MISMO criterio que la automación, así que es
// literalmente "lo que el offboarding habría cerrado".
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  // Se fue y no volvió: su AI Tools quedó en Activo
  {id:'p1',fields:{Nombre:'Jhonatan Laguna','Rol en empresa':'Engineer','Fecha de ingreso':'2023-01-01',
    'Fecha de egreso':'2026-05-15','Nivel Loyalty':'Ray'}},
  // Se fue y volvió: lo de su etapa anterior también cuenta
  {id:'p2',fields:{Nombre:'Oscar Ortiz','Rol en empresa':'Engineer','Fecha de ingreso':'2022-05-01',
    'Fecha de egreso':'2025-02-28','Fecha de reingreso':'2025-09-01','Nivel Loyalty':'Ray'}},
  // Se fue, pero ya le dieron de baja todo: NO tiene que aparecer
  {id:'p3',fields:{Nombre:'Ya Corregido','Rol en empresa':'Engineer','Fecha de ingreso':'2021-01-01',
    'Fecha de egreso':'2024-03-31','Nivel Loyalty':'Spark'}},
  // Sigue en BEON: no tiene nada que ver acá
  {id:'p4',fields:{Nombre:'Sigue Acá','Rol en empresa':'Engineer','Fecha de ingreso':'2022-01-01','Nivel Loyalty':'Thunder'}},
];
const BENEFICIOS=[
  {id:'bAI',fields:{Beneficio:'AI Tools',Categoria:'Herramientas',Valor:20,Grupo:'Ambos',Estado:'Activo'}},
  {id:'bUd',fields:{Beneficio:'Udemy Courses',Categoria:'Formación',Valor:50,Grupo:'Ambos',Estado:'Activo'}},
];
const ASIGNADOS=[
  {id:'a1',fields:{Persona:'Jhonatan Laguna',Beneficio:['bAI'],Monto:10,'Fecha activación':'2025-06-02',Estado:'Activo'}},
  {id:'a2',fields:{Persona:'Jhonatan Laguna',Beneficio:['bUd'],Monto:50,'Fecha activación':'2024-02-10',Estado:'Activo'}},
  // De la etapa vieja de Oscar
  {id:'a3',fields:{Persona:'Oscar Ortiz',Beneficio:['bAI'],Monto:10,'Fecha activación':'2023-10-18',Estado:'Activo'}},
  // De su etapa NUEVA: no se toca
  {id:'a4',fields:{Persona:'Oscar Ortiz',Beneficio:['bAI'],Monto:20,'Fecha activación':'2025-10-01',Estado:'Activo'}},
  // Ya tiene su baja: fuera de la lista
  {id:'a5',fields:{Persona:'Ya Corregido',Beneficio:['bAI'],Monto:10,'Fecha activación':'2022-01-01',
    Estado:'Inactivo','Fecha de baja':'2024-03-31','Motivo de baja':'Salida de BEON'}},
  {id:'a6',fields:{Persona:'Sigue Acá',Beneficio:['bAI'],Monto:20,'Fecha activación':'2023-01-01',Estado:'Activo'}},
];
const TABLAS={Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':ASIGNADOS,'Presupuesto Loyalty':[],
  Proyectos:[],Checklist:[],Eventos:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],'Eventos Feedback':[],'Historial Loyalty':[]};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  await page.route('**/api/**',route=>{
    const req=route.request();
    const url=decodeURIComponent(req.url());
    if(url.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    const tabla=((url.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    if(req.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:TABLAS[tabla]||[]})});
  });
  await page.goto(urlDelHub());

  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x'; window.puedeEscribir=()=>true; window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales(); await cargarSeccionLazy('beneficios');
    await new Promise(r=>setTimeout(r,500));
    const limpio=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
    const aviso=limpio(document.getElementById('benef-aviso-sin-baja'));
    abrirListadoSinBaja();
    await new Promise(r=>setTimeout(r,200));
    return {aviso,
      abierto:document.getElementById('sinbaja-overlay')?.classList.contains('open'),
      badge:limpio(document.getElementById('sinbaja-badge')),
      cuerpo:limpio(document.getElementById('sinbaja-body')),
      lineas:[...document.querySelectorAll('#sinbaja-body > div')].map(limpio)};
  });

  console.log('Aviso en Beneficios:\n  ',r.aviso);
  console.log('\nListado (',r.badge,'):');
  r.lineas.forEach(l=>console.log('   ·',l));
  await browser.close();

  const fallas=[];
  // Jhonatan (2 beneficios) + Oscar (1 de su etapa vieja) = 3, en 2 personas
  if(!/3 beneficios/.test(r.aviso)||!/2 personas/.test(r.aviso)) fallas.push('el aviso no cuenta bien: '+r.aviso);
  if(!r.abierto) fallas.push('el listado no se abre');
  if(!/3 beneficios en 2 personas/.test(r.badge)) fallas.push('el encabezado del listado no cuenta bien: '+r.badge);

  // Cada persona con SU fecha de baja, que es el dato para ir a corregir
  if(!/Jhonatan Laguna baja el 15 de may de 2026/.test(r.cuerpo)) fallas.push('falta Jhonatan con su fecha: '+r.cuerpo);
  if(!/Oscar Ortiz baja el 28 de feb de 2025/.test(r.cuerpo)) fallas.push('falta Oscar con la fecha de su etapa anterior: '+r.cuerpo);
  if(!/reingresó/.test(r.cuerpo)) fallas.push('no se aclara que Oscar volvió, que es por qué su fecha es la vieja');

  // Y qué beneficios son
  if(!/AI Tools/.test(r.cuerpo)||!/Udemy Courses/.test(r.cuerpo)) fallas.push('no dice qué beneficios son: '+r.cuerpo);
  if(!/alta: 18 de oct de 2023/.test(r.cuerpo)) fallas.push('no muestra la fecha de alta para identificar el registro');

  // Lo que NO tiene que estar
  if(/Ya Corregido/.test(r.cuerpo)) fallas.push('lista a alguien que ya tiene la baja cargada');
  if(/Sigue Acá/.test(r.cuerpo)) fallas.push('lista a alguien que sigue en BEON');
  // El de la etapa nueva de Oscar no se cierra: solo tiene UNA línea
  const lineaOscar=r.lineas.find(l=>/Oscar Ortiz/.test(l))||'';
  if((lineaOscar.match(/AI Tools/g)||[]).length!==1) fallas.push('incluye el beneficio de su etapa nueva: '+lineaOscar);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ '):'\n✅ El listado dice a quién, qué y con qué fecha corregir');
  process.exit(fallas.length?1:0);
})();
