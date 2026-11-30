// Un beneficio que terminó se lee de una sola forma, venga de donde venga:
// cuándo terminó y por qué. Antes había tres textos distintos para lo mismo
// —"De X hasta su salida (Y)" con badge "Cerrado", "Usado desde X · Baja: Y",
// "Solicitado el X · Baja: Y"— según cómo se hubiera cargado la baja.
//
// Los tres casos que se reportaron:
//   · terminó con la salida y el registro quedó en Activo (badge "Cerrado")
//   · la baja se cargó con fecha posterior a la salida
//   · baja propia, con su motivo
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  // Se fue el 15/05/2026 y no volvió
  {id:'p1',fields:{Nombre:'Jhonatan Laguna','Rol en empresa':'Engineer','Fecha de ingreso':'2023-01-01',
    'Fecha de egreso':'2026-05-15','Nivel Loyalty':'Ray'}},
  // Se fue el 17/09/2026 y volvió el 01/10/2026
  {id:'p2',fields:{Nombre:'Henry Gomez Lofiero','Rol en empresa':'Engineer','Fecha de ingreso':'2021-03-01',
    'Fecha de egreso':'2026-09-17','Fecha de reingreso':'2026-10-01','Nivel Loyalty':'Lightning'}},
  // Sigue en BEON: su beneficio se dio de baja por un motivo propio
  {id:'p3',fields:{Nombre:'Ana Activa','Rol en empresa':'Engineer','Fecha de ingreso':'2020-01-01','Nivel Loyalty':'Thunder'}},
  // Se fue y volvió, con puntuales viejos que nunca se marcaron
  {id:'p4',fields:{Nombre:'Volvio Acá','Rol en empresa':'Engineer','Fecha de ingreso':'2022-01-01',
    'Fecha de egreso':'2025-02-28','Fecha de reingreso':'2025-09-01','Nivel Loyalty':'Ray'}},
];
const BENEFICIOS=[
  {id:'bAI',fields:{Beneficio:'AI Tools',Categoria:'Herramientas',Valor:20,Grupo:'Ambos',Estado:'Activo'}},
  {id:'bUd',fields:{Beneficio:'Udemy Courses',Categoria:'Formación',Valor:50,Grupo:'Ambos',Estado:'Activo'}},
];
const ASIGNADOS=[
  // Jhonatan: fecha bien, pero el registro sigue en "Activo" y el Hub lo rotula "Cerrado"
  {id:'a1',fields:{Persona:'Jhonatan Laguna',Beneficio:['bAI'],Monto:10,'Fecha activación':'2025-06-02',Estado:'Activo'}},
  // Henry: le cargaron la baja a mano, con fecha posterior a su salida
  {id:'a2',fields:{Persona:'Henry Gomez Lofiero',Beneficio:['bAI'],Monto:20,'Fecha activación':'2024-01-15',
    Estado:'Inactivo','Fecha de baja':'2026-10-15'}},
  {id:'a3',fields:{Persona:'Henry Gomez Lofiero',Beneficio:['bAI'],Monto:100,'Fecha activación':'2026-10-05',Estado:'Activo'}},
  // Ana: baja normal, con su motivo
  {id:'a4',fields:{Persona:'Ana Activa',Beneficio:['bUd'],Monto:50,'Fecha activación':'2021-03-01',
    Estado:'Inactivo','Fecha de baja':'2021-12-11','Motivo de baja':'Dropped Classes'}},
  // De la etapa vieja de quien volvió: un puntual nunca marcado
  {id:'a5',fields:{Persona:'Volvio Acá',Beneficio:['bUd'],Monto:50,'Fecha activación':'2024-02-10',Estado:'Activo'}},
  // Y uno de su etapa nueva, que sí corre
  {id:'a6',fields:{Persona:'Volvio Acá',Beneficio:['bAI'],Monto:20,'Fecha activación':'2025-10-01',Estado:'Activo'}},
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
    const esperar=ms=>new Promise(r=>setTimeout(r,ms));
    await esperar(400);
    const limpio=el=>el?el.textContent.replace(/\s+/g,' ').trim():'';
    let activosDeLaCard='';
    const card=async(nombre,nivel)=>{
      await verBenefPersona(nombre,'Engineers & Tech',nivel);
      await esperar(450);
      const filas=[...document.querySelectorAll('#bpd-body .bp-detalle-row')].slice(0,3).map(el=>({
        titulo:limpio(el.querySelector('.bp-detalle-row-title')),
        sub:limpio(el.querySelector('.bp-detalle-row-sub')),
        badge:limpio(el.querySelector('.badge')),
      }));
      activosDeLaCard=limpio(document.querySelector('.bp-detalle-section-badge'));
      document.getElementById('bp-detalle-overlay').classList.remove('open');
      return filas;
    };
    // El cartel al intentar borrar el beneficio de alguien que ya no está
    await verBenefPersona('Jhonatan Laguna','Engineers & Tech','Ray');
    await esperar(450);
    const tacho=[...document.querySelectorAll('#bpd-body .bp-detalle-action-btn.danger')][0];
    let cartel='';
    if(tacho){ tacho.click(); await esperar(250);
      cartel=limpio(document.getElementById('confirm-overlay'));
      document.getElementById('confirm-overlay')?.classList.remove('open'); }
    document.getElementById('bp-detalle-overlay').classList.remove('open');
    // El contador se guarda JUSTO después de su card: card() lo pisa en cada
    // llamada, y leerlo al final daba el de la última persona renderizada.
    const volvio=await card('Volvio Acá','Ray');
    const volvioActivos=activosDeLaCard;
    return {cartel,volvio,volvioActivos,
            jho:await card('Jhonatan Laguna','Ray'),
            henry:await card('Henry Gomez Lofiero','Lightning'),
            ana:await card('Ana Activa','Thunder')};
  });
  const mostrar=(k,filas)=>{console.log(`\n── ${k} ──`);
    filas.forEach(f=>console.log(`   ${f.titulo}\n     ${f.sub}\n     [${f.badge}]`));};
  mostrar('Jhonatan Laguna — se fue el 15/05/2026',r.jho);
  mostrar('Henry Gomez Lofiero — se fue el 17/09/2026, baja cargada el 15/10/2026',r.henry);
  mostrar('Ana Activa — sigue en BEON, baja con motivo propio',r.ana);
  mostrar('Volvio Acá — se fue el 28/02/2025 y volvió · '+r.volvioActivos,r.volvio);
  console.log('\n── Cartel al borrar el beneficio de alguien que ya no está ──\n  ',r.cartel);
  await browser.close();

  const fallas=[];
  const jho=r.jho[0], ana=r.ana[0];
  const henryVieja=r.henry.find(f=>/\$20/.test(f.titulo)), henryNueva=r.henry.find(f=>/\$100/.test(f.titulo));

  // 1 · Terminó con la salida: el estado es "Inactivo", no uno inventado
  if(jho.badge!=='Inactivo') fallas.push('el badge no dice Inactivo: '+jho.badge);
  if(!/^Inactivo desde 15 de may de 2026 · Salida de BEON/.test(jho.sub)) fallas.push('no se lee cuándo terminó y por qué: '+jho.sub);
  if(!/alta: 02 de jun de 2025/.test(jho.sub)) fallas.push('se perdió la fecha de alta: '+jho.sub);

  // 2 · Baja propia con motivo: MISMO formato
  if(ana.badge!=='Inactivo') fallas.push('el badge de una baja normal cambió: '+ana.badge);
  if(!/^Inactivo desde 11 de dic de 2021 · Baja: Dropped Classes/.test(ana.sub)) fallas.push('la baja con motivo no sigue el mismo formato: '+ana.sub);
  if(/"Dropped Classes"/.test(ana.sub)) fallas.push('el motivo aparece dos veces en la fila: '+ana.sub);

  // 3 · Una baja posterior a la salida se señala, no se corrige sola
  if(!/^Inactivo desde 15 de oct de 2026/.test(henryVieja.sub)) fallas.push('no muestra la fecha tal como está cargada: '+henryVieja.sub);
  if(!/posterior a su salida \(17 de sept de 2026\)/.test(henryVieja.sub)) fallas.push('no señala que la baja es posterior a la salida: '+henryVieja.sub);
  // Y lo del reingreso sigue intacto
  if(henryNueva.badge!=='Activo'||!/^Activo desde 05 de oct de 2026/.test(henryNueva.sub)) fallas.push('se tocó el beneficio de su nueva etapa: '+henryNueva.sub);

  // 4 · Borrar el de alguien que ya no está dice qué se pierde
  if(!/ya figura como Inactivo/.test(r.cartel)) fallas.push('el cartel no dice que el beneficio ya figura inactivo: '+r.cartel);
  if(!/borra el historial/.test(r.cartel)) fallas.push('el cartel no advierte que se pierde el historial: '+r.cartel);

  // 5 · Quien vuelve no tiene que ver nada de su etapa anterior como activo
  if(!/^1 activos/.test(r.volvioActivos)) fallas.push('al volver le cuenta algo de su etapa anterior: '+r.volvioActivos);
  const viejoPuntual=r.volvio.find(f=>/Udemy/.test(f.titulo));
  if(viejoPuntual&&viejoPuntual.badge!=='Inactivo') fallas.push('el puntual viejo figura activo: '+viejoPuntual.badge);
  // Y su fila tiene que explicar desde cuándo, no solo el badge
  if(viejoPuntual&&!/inactivo desde su salida \(28 de feb de 2025\)/.test(viejoPuntual.sub)) fallas.push('el puntual dice Inactivo pero no desde cuándo: '+viejoPuntual.sub);
  const nuevo=r.volvio.find(f=>/AI Tools/.test(f.titulo));
  if(nuevo&&nuevo.badge!=='Activo') fallas.push('el de su etapa nueva no figura activo: '+nuevo.badge);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ '):'\n✅ Todo lo que terminó se lee igual: cuándo y por qué, con el estado real');
  process.exit(fallas.length?1:0);
})();
