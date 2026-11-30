// El nivel de acceso al Hub se carga en la ficha de la persona, junto con su
// fecha de ingreso, y solo lo concede un usuario Full.
//
// Esconder el campo no alcanza: HR también escribe en Personas, así que podría
// armar el pedido a mano desde el navegador. Lo que protege es el servidor
// (ver ROLES_CONCEDEN_ACCESO en api/airtable.js) — acá se verifica el
// formulario, y el rechazo tiene su test en test/api-airtable-proxy.test.js.
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  {id:'p1',fields:{Nombre:'Ya Cargada','Rol en empresa':'Engineer','Fecha de ingreso':'2022-01-01',
    Acceso:'TEM','Nivel Loyalty':'Ray'}},
  // Con la etiqueta escrita distinto de la canónica: la del form tiene que
  // salir como está en la base, no crear una opción nueva al guardar.
  {id:'p2',fields:{Nombre:'Otra','Rol en empresa':'Engineer','Fecha de ingreso':'2022-01-01',
    Acceso:'No Access','Nivel Loyalty':'Ray'}},
];
const TABLAS={Personas:PERSONAS,Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],
  Proyectos:[],Checklist:[],Eventos:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],
  'Get Together':[],'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],
  'Eventos Feedback':[],'Historial Loyalty':[]};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  const escrituras=[];
  await page.route('**/api/**',route=>{
    const req=route.request();
    const url=decodeURIComponent(req.url());
    if(url.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    const tabla=((url.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    if(req.method()==='POST'){
      escrituras.push(JSON.parse(req.postData()||'{}').records?.[0]?.fields||{});
      return route.fulfill({status:200,contentType:'application/json',body:'{"records":[{"id":"n","fields":{}}]}'});
    }
    if(req.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:TABLAS[tabla]||[]})});
  });
  await page.goto(urlDelHub());

  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x'; window.puedeEscribir=()=>true;
    document.getElementById('login-screen').style.display='none';
    let rol='full';
    window.rolUsuarioActual=()=>rol;
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(r=>setTimeout(r,ms));
    await esperar(400);
    const limpio=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';

    const abrir=async(form)=>{ _openFormModal(FORMS[form]); await esperar(250);
      const sel=document.getElementById('f-per-acceso');
      return {hay:!!sel, editable:!!sel&&!sel.disabled,
        opciones:sel?[...sel.options].map(o=>o.value).filter(Boolean):[],
        textos:sel?[...sel.options].map(o=>o.textContent.trim()):[],
        hint:limpio(sel?.parentElement?.querySelector('.field-hint'))};
    };

    // 1 · Como Full, dando de alta a alguien
    const comoFull=await abrir('ingresos');
    document.getElementById('f-per-nombre').value='Nueva Dev';
    document.getElementById('f-per-ingreso').value='2026-12-01';
    document.getElementById('f-per-acceso').value='TEM';
    await saveRecord();
    await esperar(400);

    // 2 · El valor ya cargado se preselecciona al editar
    abrirEdicionPersona('Ya Cargada');
    await esperar(300);
    const alEditar=document.getElementById('f-per-acceso')?.value||'';
    closeModal(); await esperar(150);

    // 3 · Como HR: lo ve, pero no lo puede tocar ni se manda al guardar
    rol='hr';
    const comoHr=await abrir('ingresos');
    document.getElementById('f-per-nombre').value='Otra Dev';
    document.getElementById('f-per-ingreso').value='2026-12-02';
    await saveRecord();
    await esperar(400);
    return {comoFull,alEditar,comoHr};
  });

  console.log('Como Full:');
  console.log('   campo editable:',r.comoFull.editable,'· hint:',r.comoFull.hint);
  r.comoFull.textos.forEach(t=>console.log('     ·',t));
  console.log('\nAl editar a alguien que ya tiene nivel: ',r.alEditar);
  console.log('\nComo HR:');
  console.log('   campo visible:',r.comoHr.hay,'· editable:',r.comoHr.editable,'· hint:',r.comoHr.hint);
  console.log('\nLo que se mandó a Personas:');
  escrituras.forEach(f=>console.log('  ',JSON.stringify({Nombre:f.Nombre,Acceso:f.Acceso})));
  await browser.close();

  const fallas=[];
  // Full: lo edita, con los seis niveles y su explicación
  if(!r.comoFull.editable) fallas.push('un usuario Full no puede cargar el acceso');
  if(r.comoFull.opciones.length<6) fallas.push('faltan niveles: '+r.comoFull.opciones.join(', '));
  if(!r.comoFull.textos.some(t=>/Full — .*concede/.test(t))) fallas.push('las opciones no explican qué da cada nivel');
  if(!/no entra al Hub/.test(r.comoFull.hint)) fallas.push('no avisa que sin nivel no entra: '+r.comoFull.hint);
  // La etiqueta sale como está en la base, no como la canónica
  if(!r.comoFull.opciones.includes('No Access')) fallas.push('no usa la etiqueta que ya existe en la base: '+r.comoFull.opciones.join(', '));
  if(r.comoFull.opciones.includes('No access')) fallas.push('ofrece una etiqueta que crearía una opción nueva en Airtable');

  // Se preselecciona el valor cargado
  if(r.alEditar!=='TEM') fallas.push('al editar no muestra el nivel que ya tenía: '+r.alEditar);

  // HR: lo ve pero no lo toca
  if(!r.comoHr.hay) fallas.push('HR no ve el campo, y saber qué acceso tiene alguien es útil');
  if(r.comoHr.editable) fallas.push('HR puede cambiar el nivel de acceso');
  if(!/Full/.test(r.comoHr.hint)) fallas.push('no dice quién sí puede cambiarlo: '+r.comoHr.hint);

  // Y lo que se manda
  const deFull=escrituras.find(f=>f.Nombre==='Nueva Dev');
  const deHr=escrituras.find(f=>f.Nombre==='Otra Dev');
  if(deFull?.Acceso!=='TEM') fallas.push('Full no guardó el nivel: '+JSON.stringify(deFull));
  if(deHr&&'Acceso' in deHr) fallas.push('HR manda el campo igual, y el servidor le rechazaría la edición entera: '+JSON.stringify(deHr));

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ '):'\n✅ El acceso se carga en la ficha, y solo lo concede un usuario Full');
  process.exit(fallas.length?1:0);
})();
