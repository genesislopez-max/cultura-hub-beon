// Al registrar un offboarding, los beneficios de la persona pasan solos a
// Inactivo con su fecha de salida. Antes dependía de que alguien se acordara
// de marcarlos a mano uno por uno, y el mismo caso se resolvió de tres formas
// distintas: uno quedó en Activo, otro con la baja mal fechada, y un tercero
// se eliminó.
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  {id:'p1',fields:{Nombre:'Se Va','Rol en empresa':'Engineer','Fecha de ingreso':'2022-01-01','Nivel Loyalty':'Ray'}},
];
const BENEFICIOS=[
  {id:'bAI',fields:{Beneficio:'AI Tools',Categoria:'Herramientas',Valor:20,Grupo:'Ambos',Estado:'Activo'}},
  {id:'bUd',fields:{Beneficio:'Udemy Courses',Categoria:'Formación',Valor:50,Grupo:'Ambos',Estado:'Activo'}},
];
const ASIGNADOS=[
  // Corriendo: hay que cerrarlas
  {id:'aAI',fields:{Persona:'Se Va',Beneficio:['bAI'],Monto:20,'Fecha activación':'2023-05-01',Estado:'Activo'}},
  {id:'aUd',fields:{Persona:'Se Va',Beneficio:['bUd'],Monto:50,'Fecha activación':'2024-02-10',Estado:'Activo'}},
  // Ya tiene su baja cargada por alguien, con su motivo: NO se toca
  {id:'aBaja',fields:{Persona:'Se Va',Beneficio:['bUd'],Monto:50,'Fecha activación':'2022-03-01',
    Estado:'Inactivo','Fecha de baja':'2022-12-11','Motivo de baja':'Dropped Classes'}},
];
const TABLAS={Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':ASIGNADOS,'Presupuesto Loyalty':[],
  Proyectos:[],Checklist:[],Eventos:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],'Eventos Feedback':[],'Historial Loyalty':[]};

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
      if(rec) Object.assign(rec.fields,fields);
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:recId,fields})});
    }
    if(req.method()==='POST') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[{"id":"n","fields":{}}]}'});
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
    const esperar=ms=>new Promise(r=>setTimeout(r,ms));
    await esperar(400);

    // Se registra el offboarding como lo haría una persona
    _openFormModal(FORMS.egresos);
    await esperar(300);
    document.getElementById('f-egr-persona').value='Se Va';
    document.getElementById('f-egr-fecha').value='2026-04-01';
    document.getElementById('f-egr-ultimo-dia').value='2026-05-15';
    await saveRecord();
    await esperar(600);
    const toastTexto=document.getElementById('toast')?.textContent||'';

    // Y cómo queda la card
    await verBenefPersona('Se Va','Engineers & Tech','Ray');
    await esperar(500);
    const limpio=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
    const filas=[...document.querySelectorAll('#bpd-body .bp-detalle-row')].slice(0,3).map(el=>({
      titulo:limpio(el.querySelector('.bp-detalle-row-title')),
      sub:limpio(el.querySelector('.bp-detalle-row-sub')),
      badge:limpio(el.querySelector('.badge')),
    }));
    return {toastTexto,filas};
  });

  console.log('Toast al registrar el offboarding:\n  ',r.toastTexto);
  console.log('\nLo que se escribió en Beneficios Asignados:');
  patches.filter(p=>p.tabla==='Beneficios Asignados').forEach(p=>console.log(`   ${p.recId}:`,JSON.stringify(p.fields)));
  console.log('\nCard de la persona:');
  r.filas.forEach(f=>console.log(`   ${f.titulo}\n     ${f.sub}\n     [${f.badge}]`));
  await browser.close();

  const fallas=[];
  const benef=patches.filter(p=>p.tabla==='Beneficios Asignados');
  const porId=id=>benef.find(p=>p.recId===id);

  // Las dos que corrían se cierran con la fecha de salida y su motivo
  for(const id of ['aAI','aUd']){
    const p=porId(id);
    if(!p){ fallas.push(`no se cerró ${id}`); continue; }
    if(p.fields.Estado!=='Inactivo') fallas.push(`${id} no quedó Inactivo: `+JSON.stringify(p.fields));
    if(p.fields['Fecha de baja']!=='2026-05-15') fallas.push(`${id} no usa la fecha de salida: `+JSON.stringify(p.fields));
    if(p.fields['Motivo de baja']!=='Salida de BEON') fallas.push(`${id} no dice por qué terminó: `+JSON.stringify(p.fields));
  }
  // La que ya tenía su baja no se toca: ese dato lo puso alguien a propósito
  if(porId('aBaja')) fallas.push('pisó una baja cargada a mano: '+JSON.stringify(porId('aBaja').fields));
  if(benef.length!==2) fallas.push('tocó registros de más: '+benef.length);

  // Y la escritura se ve: no puede pasar en silencio
  if(!/2 beneficios pasaron a Inactivo/.test(r.toastTexto)) fallas.push('no avisa cuántos beneficios tocó: '+r.toastTexto);

  // En la card se leen como corresponde
  const ai=r.filas.find(f=>/AI Tools/.test(f.titulo));
  if(ai&&ai.badge!=='Inactivo') fallas.push('la card no los muestra Inactivos: '+ai.badge);
  if(ai&&!/^Inactivo desde 15 de may de 2026 · Salida de BEON/.test(ai.sub)) fallas.push('no se lee cuándo terminó y por qué: '+ai.sub);
  // El motivo propio no lleva "Baja:" cuando es la salida, pero sí cuando es otro
  const otra=r.filas.find(f=>/Dropped/.test(f.sub));
  if(otra&&!/Baja: Dropped Classes/.test(otra.sub)) fallas.push('se perdió el motivo cargado a mano: '+otra?.sub);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ '):'\n✅ El offboarding cierra los beneficios solo, con fecha y motivo, y lo dice');
  process.exit(fallas.length?1:0);
})();
