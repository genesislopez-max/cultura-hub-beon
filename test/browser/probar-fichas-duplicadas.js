// Cuando alguien vuelve a BEON se le suele cargar una ficha nueva —cambió el
// correo, cambió de área— y la vieja queda. El Hub relaciona todo por nombre,
// así que con dos fichas tomaba la primera: casi siempre la vieja, con su
// fecha de egreso. La persona aparecía como ex BEONer, con el presupuesto en
// cero y sus beneficios "en su histórico", estando activa.
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  {id:'pVieja',fields:{Nombre:'Alejandra Mestayer',Mail:'ale.vieja@beon.tech','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2025-01-01','Fecha de egreso':'2026-10-26','Nivel Loyalty':'Spark'}},
  {id:'pNueva',fields:{Nombre:'Alejandra Mestayer',Mail:'alejandra.mestayer@beon.tech','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2026-11-01','Nivel Loyalty':'Spark'}},
];
const BENEFICIOS=[
  {id:'bPt',fields:{Beneficio:'Clases de Portugués',Categoria:'Formación',Valor:200,Grupo:'Ambos',Estado:'Activo','Nivel Loyalty':'Todos'}},
  {id:'bUd',fields:{Beneficio:'Udemy Courses',Categoria:'Formación',Valor:50,Grupo:'Ambos',Estado:'Activo','Nivel Loyalty':'Todos'}},
];
const ASIGNADOS=[
  {id:'a1',fields:{Persona:'Alejandra Mestayer',Beneficio:['bPt'],Monto:200,'Fecha activación':'2025-09-01',
    Estado:'Inactivo','Fecha de baja':'2026-09-04','Motivo de baja':'No quiere hacer mas clases'}},
  {id:'a2',fields:{Persona:'Alejandra Mestayer',Beneficio:['bUd'],Monto:11.99,'Fecha activación':'2026-11-30',Estado:'Activo'}},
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
    await verBenefPersona('Alejandra Mestayer','Engineers','Spark');
    await new Promise(r=>setTimeout(r,450));
    return {
      cual:personaPorNombre('Alejandra Mestayer')?.id,
      mailQueUsa:personaPorNombre('Alejandra Mestayer')?.fields?.Mail,
      enEngineers:[...document.querySelectorAll('#tbody-personas tr')].filter(t=>/Alejandra/.test(t.textContent)).length,
      enTablaBenef:[...document.querySelectorAll('#tbody-benef-personas tr')].filter(t=>/Alejandra/.test(t.textContent)).length,
      chips:limpio(document.getElementById('bpd-pills')),
      stats:limpio(document.getElementById('bpd-stats')),
      filas:[...document.querySelectorAll('#bpd-body .bp-detalle-row')].slice(0,2).map(el=>({
        t:limpio(el.querySelector('.bp-detalle-row-title')),
        s:limpio(el.querySelector('.bp-detalle-row-sub')),
        b:limpio(el.querySelector('.badge'))})),
    };
  });
  console.log('Registro que usa el Hub   :',r.cual,'·',r.mailQueUsa);
  console.log('Chips :',r.chips);
  console.log('Stats :',r.stats);
  r.filas.forEach(f=>console.log(`\n   ${f.t}  [${f.b}]\n     ${f.s}`));
  await browser.close();

  const fallas=[];
  const udemy=r.filas.find(f=>/Udemy/.test(f.t));
  const portu=r.filas.find(f=>/Portugués/.test(f.t));

  // 1 · Usa la ficha vigente, no la vieja
  if(r.cual!=='pNueva') fallas.push('usa la ficha vieja: '+r.cual);
  if(r.mailQueUsa!=='alejandra.mestayer@beon.tech') fallas.push('muestra el correo viejo: '+r.mailQueUsa);
  if(/Ex BEONer/.test(r.chips)) fallas.push('la da por ex BEONer estando activa: '+r.chips);
  if(/En su histórico/.test(r.stats)) fallas.push('cuenta sus beneficios como histórico: '+r.stats);

  // 2 · Y lo dice, porque unificarlas es trabajo de Airtable
  if(!/2 fichas con este nombre/.test(r.chips)) fallas.push('no avisa del duplicado: '+r.chips);

  // 3 · Lo cargado en la ficha nueva corre
  if(!udemy||udemy.b!=='Activo') fallas.push('el beneficio de su ficha nueva no figura activo: '+udemy?.b);
  if(!/\$11,99/.test(r.stats)) fallas.push('no suma al presupuesto: '+r.stats);
  if(!/1Beneficios/.test(r.stats.replace(/\s/g,''))) fallas.push('no lo cuenta: '+r.stats);

  // 4 · Lo de la ficha anterior se juzga contra ESA ficha, no contra la nueva
  if(!portu) fallas.push('se perdió el beneficio de su ficha anterior');
  if(portu&&/Fuera de período/.test(portu.b)) fallas.push('marca como fecha mal cargada algo que viene de su ficha anterior: '+portu.s);
  if(portu&&!/No quiere hacer mas clases/.test(portu.s)) fallas.push('se perdió el motivo de su baja: '+portu.s);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ '):'\n✅ Usa la ficha vigente, avisa del duplicado, y cada beneficio se juzga contra la suya');
  process.exit(fallas.length?1:0);
})();
