// Un beneficio cargado DESPUÉS de la fecha de salida de la persona salía
// "inactivo desde su salida": inactivo desde antes de existir. Pasó con
// alguien que volvió a BEON y a quien todavía no se le había cargado la vuelta.
//
// Y la vuelta se puede cargar de dos maneras —en "Fecha de reingreso" o
// moviendo la "Fecha de ingreso"—: las dos tienen que valer, porque leer solo
// la primera dejaba a la persona como ex BEONer para siempre.
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  {id:'p1',fields:{Nombre:'Alejandra Mestayer','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2025-01-01','Fecha de egreso':'2026-10-26','Nivel Loyalty':'Spark'}},
  // Misma situación, pero con la vuelta cargada moviendo la Fecha de ingreso
  {id:'p2',fields:{Nombre:'Con Ingreso Nuevo','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2026-11-01','Fecha de egreso':'2026-10-26','Nivel Loyalty':'Spark'}},
  // Y con el campo que corresponde
  {id:'p3',fields:{Nombre:'Con Reingreso','Rol en empresa':'Engineer','Fecha de ingreso':'2025-01-01',
    'Fecha de egreso':'2026-10-26','Fecha de reingreso':'2026-11-01','Nivel Loyalty':'Spark'}},
];
const BENEFICIOS=[
  {id:'bPt',fields:{Beneficio:'Clases de Portugués',Categoria:'Formación',Valor:200,Grupo:'Ambos',Estado:'Activo','Nivel Loyalty':'Todos'}},
  {id:'bUd',fields:{Beneficio:'Udemy Courses',Categoria:'Formación',Valor:50,Grupo:'Ambos',Estado:'Activo','Nivel Loyalty':'Todos'}},
];
const ASIGNADOS=[
  // Dado de baja a mano, antes de su salida: está bien así
  {id:'a1',fields:{Persona:'Alejandra Mestayer',Beneficio:['bPt'],Monto:200,'Fecha activación':'2025-09-01',
    Estado:'Inactivo','Fecha de baja':'2026-09-04','Motivo de baja':'No quiere hacer mas clases, fecha baja 4/9'}},
  // Cargado DESPUÉS de la fecha de salida: este es el que tiene que estar activo
  {id:'a2',fields:{Persona:'Alejandra Mestayer',Beneficio:['bUd'],Monto:11.99,'Fecha activación':'2026-11-30',
    Estado:'Activo',Curso:'PMP Exam Prep Course 35 PDUs/Hours Updated for the 2026 Exam',Link:'https://udemy.com/pmp'}},
  {id:'a3',fields:{Persona:'Con Ingreso Nuevo',Beneficio:['bUd'],Monto:11.99,'Fecha activación':'2026-11-30',Estado:'Activo'}},
  {id:'a4',fields:{Persona:'Con Reingreso',Beneficio:['bUd'],Monto:11.99,'Fecha activación':'2026-11-30',Estado:'Activo'}},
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
    let records=TABLAS[tabla]||[];
    const form=(url.match(/filterByFormula=(.*?)(?:&sort|$)/)||[])[1]||'';
    const m=form.match(/FIND\("([^"]*)"/);
    if(m){const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
      records=records.filter(r=>norm(r.fields.Persona).includes(m[1]));}
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records})});
  });
  await page.goto(urlDelHub());
  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x'; window.puedeEscribir=()=>true; window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales(); await cargarSeccionLazy('beneficios');
    await new Promise(r=>setTimeout(r,500));
    const limpio=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
    const ver=async n=>{ await verBenefPersona(n,'Engineers','Spark'); await new Promise(r=>setTimeout(r,450));
      const o={n,chips:limpio(document.getElementById('bpd-pills')),stats:limpio(document.getElementById('bpd-stats')),
        fila:limpio(document.querySelectorAll('#bpd-body .bp-detalle-row')[0])};
      document.getElementById('bp-detalle-overlay').classList.remove('open'); return o; };
    const otras=[await ver('Con Ingreso Nuevo'),await ver('Con Reingreso')];
    await verBenefPersona('Alejandra Mestayer','Engineers','Spark');
    await new Promise(r=>setTimeout(r,450));
    return {otras,chips:limpio(document.getElementById('bpd-pills')),
      stats:limpio(document.getElementById('bpd-stats')),
      badge:limpio(document.querySelector('.bp-detalle-section-badge')),
      filas:[...document.querySelectorAll('#bpd-body .bp-detalle-row')].slice(0,2).map(el=>({
        t:limpio(el.querySelector('.bp-detalle-row-title')),
        s:limpio(el.querySelector('.bp-detalle-row-sub')),
        b:limpio(el.querySelector('.badge'))}))};
  });
  console.log('Sin la vuelta cargada todavía:');
  console.log('   chips:',r.chips);
  console.log('   stats:',r.stats);
  r.filas.forEach(f=>console.log(`   ${f.t}  [${f.b}]\n     ${f.s}`));
  console.log('\nCon la vuelta cargada, de las dos formas:');
  r.otras.forEach(o=>console.log(` ${o.n}\n   chips: ${o.chips}\n   stats: ${o.stats}`));
  await browser.close();

  const fallas=[];
  const udemy=r.filas.find(f=>/Udemy/.test(f.t));
  const portu=r.filas.find(f=>/Portugués/.test(f.t));

  // 1 · El beneficio posterior a la salida figura activo
  if(!udemy) fallas.push('no aparece el beneficio nuevo');
  if(udemy&&udemy.b!=='Activo') fallas.push('el beneficio cargado después de su salida figura '+udemy.b);
  if(udemy&&/inactivo desde su salida/.test(udemy.s)) fallas.push('dice inactivo desde antes de existir: '+udemy.s);
  if(udemy&&!/^Solicitado el 30 de nov de 2026$/.test(udemy.s)) fallas.push('la fila no se lee limpia: '+udemy.s);
  if(!/\$11,99/.test(r.stats)) fallas.push('no suma al presupuesto: '+r.stats);

  // 2 · Lo que ya estaba bien no se toca
  if(portu&&portu.b!=='Inactivo') fallas.push('se reactivó una baja cargada a mano: '+portu.b);
  if(portu&&!/No quiere hacer mas clases/.test(portu.s)) fallas.push('se perdió el motivo de esa baja');

  // 3 · Las dos formas de cargar la vuelta valen igual
  r.otras.forEach(o=>{
    if(/Ex BEONer/.test(o.chips)) fallas.push(`${o.n}: sigue figurando ex BEONer con la vuelta cargada`);
    if(!/Reingresó el 01 de nov de 2026/.test(o.chips)) fallas.push(`${o.n}: el chip no dice cuándo volvió — ${o.chips}`);
    if(!/1Beneficios/.test(o.stats.replace(/\s/g,''))) fallas.push(`${o.n}: no cuenta su beneficio — ${o.stats}`);
  });

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ '):'\n✅ Lo cargado después de la salida figura activo, y la vuelta vale de las dos formas');
  process.exit(fallas.length?1:0);
})();
