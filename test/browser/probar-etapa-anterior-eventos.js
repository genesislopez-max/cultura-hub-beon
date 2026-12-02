// Alguien que estuvo en Core Team, se fue, y volvió como Engineer. Arranca de
// cero: lo de su etapa anterior se sigue viendo —estuvo y fue— pero no cuenta
// para los números de hoy.
//
// Lo que esto destapó: su asistencia a Ambassador Week de 2023 le consumía la
// cobertura de vuelo de su etapa actual. En Spark, Ray y Lightning, que tienen
// una sola asistencia con vuelo, eso la dejaba sin ninguna apenas volver.
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  {id:'p1',fields:{Nombre:'Cambió de Área','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2021-03-01','Fecha de egreso':'2024-06-30','Fecha de reingreso':'2025-02-01',
    'Nivel Loyalty':'Ray'}},
  {id:'p2',fields:{Nombre:'Otro Core','Rol en empresa':'Manager','Fecha de ingreso':'2020-01-01','Nivel Loyalty':'Storm'}},
];
const BENEFICIOS=[
  {id:'bCore',fields:{Beneficio:'Beneficio de Core',Categoria:'Bienestar',Valor:600,Grupo:'Core Team',Estado:'Activo','Nivel Loyalty':'Todos'}},
  {id:'bEng',fields:{Beneficio:'AI Tools',Categoria:'Herramientas',Valor:20,Grupo:'Engineers',Estado:'Activo','Nivel Loyalty':'Todos'}},
];
const ASIGNADOS=[
  // De cuando era Core Team
  {id:'aCore',fields:{Persona:'Cambió de Área',Beneficio:['bCore'],Monto:600,'Fecha activación':'2022-01-10',Estado:'Activo'}},
  // De su etapa actual, como Engineer
  {id:'aEng',fields:{Persona:'Cambió de Área',Beneficio:['bEng'],Monto:20,'Fecha activación':'2025-03-01',Estado:'Activo'}},
];
// Eventos de cuando era Core Team
const OFFSITES=[{id:'os1',fields:{Persona:'Cambió de Área',Destino:'Bariloche','Fecha inicio':'2022-11-10'}}];
const GT=[{id:'gt1',fields:{BEONer:'Cambió de Área',Fecha:'2023-05-20',Lugar:'Buenos Aires'}}];
const AW=[{id:'aw1',fields:{Persona:'Cambió de Área','Edición AW':'2023'}}];

const TABLAS={Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':ASIGNADOS,
  'Off Sites':OFFSITES,'Get Together':GT,'Ambassador Week':AW,'Presupuesto Loyalty':[],
  Proyectos:[],Checklist:[],Eventos:[],Capacitaciones:[],'Asistencia a Actividades':[],
  'Meet our Teams':[],Tareas:[],'Eventos Feedback':[],'Historial Loyalty':[]};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1100}});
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
      records=records.filter(r=>norm(r.fields.Persona||r.fields.BEONer).includes(m[1]));}
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records})});
  });
  await page.goto(urlDelHub());

  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x'; window.puedeEscribir=()=>true; window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales(); await cargarSeccionLazy('beneficios');
    await new Promise(r=>setTimeout(r,500));
    const limpio=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
    const p=cachePersonasRaw.find(x=>x.fields.Nombre==='Cambió de Área');

    await verBenefPersona('Cambió de Área','Engineers','Ray');
    await new Promise(r=>setTimeout(r,500));
    const nodos=[...document.getElementById('bpd-body').children];
    const seccion=titulo=>{
      const i=nodos.findIndex(n=>n.classList.contains('bp-detalle-section-head')&&new RegExp(titulo).test(n.textContent||''));
      if(i<0) return [];
      const j=nodos.findIndex((n,k)=>k>i&&n.classList.contains('bp-detalle-section-head'));
      return nodos.slice(i+1,j<0?undefined:j).map(limpio).filter(Boolean);
    };
    return {
      grupoHoy:getRolGroup(p.fields['Rol en empresa']),
      chips:limpio(document.getElementById('bpd-pills')),
      stats:limpio(document.getElementById('bpd-stats')),
      benef:[...document.querySelectorAll('#bpd-body .bp-detalle-row')].slice(0,2).map(el=>({
        t:limpio(el.querySelector('.bp-detalle-row-title')),
        s:limpio(el.querySelector('.bp-detalle-row-sub')),
        b:limpio(el.querySelector('.badge'))})),
      cabezales:[...document.querySelectorAll('#bpd-body .bp-detalle-section-head')].map(limpio),
      offsites:seccion('Off Sites'),
      gt:seccion('Get Together'),
      aw:seccion('Ambassador Week'),
    };
  });
  console.log('Persona: Core Team hasta 30/06/2024 · volvió como Engineer el 01/02/2025');
  console.log('Chips :',r.chips);
  console.log('Stats :',r.stats);
  console.log('\nBeneficios:');
  r.benef.forEach(f=>console.log(`   ${f.t}\n     ${f.s}  [${f.b}]`));
  console.log('\nContadores de cada sección:');
  r.cabezales.forEach(c=>console.log('   ',c));
  console.log('\nOff Sites:'); r.offsites.forEach(l=>console.log('   ',l));
  console.log('Get Together:'); r.gt.forEach(l=>console.log('   ',l));
  console.log('Ambassador Week:'); r.aw.forEach(l=>console.log('   ',l));
  await browser.close();

  const fallas=[];
  const aw=r.aw.join(' ⏎ '), os=r.offsites.join(' ⏎ '), gt=r.gt.join(' ⏎ ');

  // 1 · Lo que motivó todo: su cobertura de vuelo está intacta
  if(!/1 restante con vuelo/.test(aw)) fallas.push('la AW de su etapa anterior le sigue consumiendo la cobertura: '+aw);
  if(/Sin cobertura/.test(aw)) fallas.push('dice que no tiene vuelo cuando sí le corresponde: '+aw);

  // 2 · Pero el evento no desaparece: estuvo y fue
  if(!/2023/.test(aw)) fallas.push('se perdió la AW de su etapa anterior, que es parte de su historia');
  if(!/etapa anterior/.test(aw)) fallas.push('no se aclara de qué etapa viene: '+aw);
  if(!/Bariloche/.test(os)||!/etapa anterior/.test(os)) fallas.push('el Off Site viejo no queda marcado: '+os);
  if(!/etapa anterior/.test(gt)) fallas.push('el Get Together viejo no queda marcado: '+gt);

  // 3 · Y no cuenta en los números de hoy
  if(!/0Viajes/.test(r.stats.replace(/\s/g,''))) fallas.push('el viaje de su etapa anterior cuenta como de ahora: '+r.stats);

  // 4 · Lo de su etapa actual, intacto
  if(!/1Beneficios/.test(r.stats.replace(/\s/g,''))) fallas.push('no cuenta el beneficio de su etapa actual: '+r.stats);
  const nuevo=r.benef.find(f=>/AI Tools/.test(f.t));
  if(!nuevo||nuevo.b!=='Activo') fallas.push('se tocó el beneficio de su etapa actual');
  // El de Core Team sigue cerrado como ya estaba
  const viejoBenef=r.benef.find(f=>/Core/.test(f.t));
  if(!viejoBenef||viejoBenef.b!=='Inactivo') fallas.push('el beneficio de Core Team no figura Inactivo');

  // Nada se pierde: el contador explica a dónde fue el resto
  const cab=r.cabezales.join(' ⏎ ');
  if(!/0 viajes · 1 de su etapa anterior/.test(cab)) fallas.push('el contador de viajes no dice dónde quedó el viejo: '+cab);
  if(!/de su etapa anterior/.test(cab.match(/Ambassador Week[^⏎]*/)?.[0]||'')) fallas.push('el de AW tampoco: '+cab);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ '):'\n✅ Lo de la etapa anterior se ve, queda marcado, y no descuenta nada de hoy');
  process.exit(fallas.length?1:0);
})();
