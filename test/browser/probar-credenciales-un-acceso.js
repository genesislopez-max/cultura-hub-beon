// O'Reilly / Pluralsight: un acceso por persona, no uno por recompartido.
//
// Volver a compartir las credenciales —porque cambió la contraseña— suma una
// asignación más, pero no es otro acceso. La card de la persona ya lo
// resolvía; el modal del beneficio en el catálogo no, y ahí la misma persona
// aparecía tantas veces como recompartidos tuviera.
//
// El caso reportado: Nicolás con dos "accesos activos" de O'Reilly, uno del
// 26/07/2024 y otro del 11/07/2025.
//
// Se verifica también que el modal de un beneficio que NO es de credenciales
// siga mostrando una fila por asignación —tres cursos de Udemy son tres cosas
// distintas— pero contando personas en el contador, que decía "personas" y
// contaba asignaciones.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const persona=(id,nombre)=>({id,fields:{Nombre:nombre,'Rol en empresa':'Engineer',
  'Fecha de ingreso':'2023-01-01','Nivel Loyalty':'Ray',Mail:`${id}@beon.tech`,Manager:'TEM Uno'}});

const PERSONAS=[
  persona('p1','Nicolas Michels'),
  persona('p2','Otra Persona'),
  {id:'t',fields:{Nombre:'TEM Uno','Rol en empresa':'TEM','Fecha de ingreso':'2020-01-01'}},
];
const BENEFICIOS=[
  {id:'bOR',fields:{Beneficio:"O'Reilly",Valor:500,Categoría:'Aprendizaje',Grupo:'Engineers',Estado:'Activo'}},
  {id:'bUD',fields:{Beneficio:'Udemy',Valor:50,Categoría:'Aprendizaje',Grupo:'Engineers',Estado:'Activo'}},
];
const ASIGNADOS=[
  // A Nicolás se le recompartieron las credenciales un año después.
  {id:'a1',fields:{Persona:'Nicolas Michels',Beneficio:"O'Reilly",'Fecha activación':'2024-07-26',Estado:'Activo',Monto:500}},
  {id:'a2',fields:{Persona:'Nicolas Michels',Beneficio:"O'Reilly",'Fecha activación':'2025-07-11',Estado:'Activo',Monto:500}},
  {id:'a3',fields:{Persona:'Otra Persona',Beneficio:"O'Reilly",'Fecha activación':'2025-01-15',Estado:'Activo',Monto:500}},
  // Dos cursos de Udemy de la misma persona: eso SÍ son dos cosas distintas.
  {id:'a4',fields:{Persona:'Nicolas Michels',Beneficio:'Udemy','Fecha activación':'2025-03-01',Estado:'Activo',Monto:50,Curso:'Kubernetes'}},
  {id:'a5',fields:{Persona:'Nicolas Michels',Beneficio:'Udemy','Fecha activación':'2025-09-01',Estado:'Activo',Monto:50,Curso:'Terraform'}},
];
const T={Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':ASIGNADOS,
  'Presupuesto Loyalty':[],Proyectos:[],Checklist:[],Capacitaciones:[],'Ambassador Week':[],
  'Off Sites':[],'Get Together':[],'Asistencia a Actividades':[],'Meet our Teams':[],
  Tareas:[],Eventos:[],'Eventos Feedback':[],'Historial Loyalty':[]};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(u.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    const t=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[t]||[]})});
  });
  await page.goto(urlDelHub());

  const r=await page.evaluate(async()=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(res=>setTimeout(res,ms));
    await esperar(400);
    showSection('beneficios',null);
    await esperar(800);
    const lim=e=>e?e.textContent.replace(/\s+/g,' ').trim():'';

    const leerModal=async(id)=>{
      abrirBenefDetalleModal(id,'Engineers');
      await esperar(300);
      const body=document.getElementById('benef-detalle-body');
      // El contenido del modal pasó de una lista de divs a una tabla: la
      // cuenta va arriba y cada persona es un <tr>.
      const encabezado=lim(body.querySelector('.pn-cuenta'));
      const filas=[...body.querySelectorAll('.pn-tabla tbody tr')].map(lim);
      cerrarBenefDetalleModal();
      await esperar(150);
      return {encabezado,filas};
    };
    const oreilly=await leerModal('bOR');
    const udemy=await leerModal('bUD');

    // Y la card de la persona, que ya lo resolvía: tiene que seguir igual.
    verBenefPersona('Nicolas Michels','Engineers','Ray');
    await esperar(500);
    const grupos=[...document.querySelectorAll('#bp-detalle-overlay .bp-grupo-sum')].map(lim);
    const stats=lim(document.getElementById('bpd-stats'));
    // Y las filas de adentro del grupo, que son las que el reporte leyó como
    // dos accesos activos.
    const filasOR=[...document.querySelectorAll('#bp-detalle-overlay .bp-grupo')]
      .filter(d=>/O'Reilly/.test(d.textContent))
      .flatMap(d=>[...d.querySelectorAll('.bp-grupo-items .bp-detalle-row-sub')].map(lim));
    return {oreilly,udemy,grupos,stats,filasOR};
  });

  console.log("── Modal de O'Reilly ──");
  console.log('   '+r.oreilly.encabezado);
  r.oreilly.filas.forEach(f=>console.log('   · '+f));
  console.log('\n── Modal de Udemy ──');
  console.log('   '+r.udemy.encabezado);
  r.udemy.filas.forEach(f=>console.log('   · '+f));
  console.log('\n── Card de Nicolás ──');
  console.log('   stats:',r.stats);
  r.grupos.forEach(g=>console.log('   grupo:',g));
  r.filasOR.forEach(f=>console.log("   fila O'Reilly:",f));
  await browser.close();

  const fallas=[];
  const nico=r.oreilly.filas.filter(f=>/Nicolas Michels/.test(f));

  // 1 · Un acceso por persona, no uno por recompartido
  if(nico.length!==1) fallas.push(`Nicolás aparece ${nico.length} veces en O'Reilly: tendría que ser una`);
  if(!/^2 personas con acceso/.test(r.oreilly.encabezado))
    fallas.push('el contador no dice 2 personas: '+r.oreilly.encabezado);
  if(r.oreilly.filas.length!==2)
    fallas.push(`hay ${r.oreilly.filas.length} filas en vez de 2`);

  // 2 · Se ve a quién y desde cuándo la PRIMERA vez, más el recompartido
  if(nico[0]&&!/Compartidas el 26 de jul de 2024/.test(nico[0]))
    fallas.push('no muestra la primera vez que se compartieron: '+nico[0]);
  if(nico[0]&&!/recompartidas 1 vez/.test(nico[0]))
    fallas.push('no dice que se recompartieron: '+nico[0]);
  if(nico[0]&&/11 de jul de 2025/.test(nico[0]))
    fallas.push('muestra la fecha del recompartido como si fuera el inicio: '+nico[0]);

  // 3 · Y el costo es uno solo, no uno por vez
  if(nico[0]&&!/\$500/.test(nico[0])) fallas.push('se perdió el costo del acceso: '+nico[0]);
  if(nico[0]&&/\$1\.000|\$1000/.test(nico[0]))
    fallas.push('suma el costo por cada recompartido: '+nico[0]);

  // 4 · Un beneficio que NO es de credenciales mantiene una fila por asignación
  if(r.udemy.filas.length!==2)
    fallas.push(`Udemy tendría que mostrar sus 2 cursos: muestra ${r.udemy.filas.length}`);
  if(!/Kubernetes/.test(r.udemy.filas.join(' '))||!/Terraform/.test(r.udemy.filas.join(' ')))
    fallas.push('se perdió alguno de los cursos: '+r.udemy.filas.join(' | '));
  // …pero el contador cuenta PERSONAS, que es lo que dice que cuenta
  if(!/^1 persona usando este beneficio/.test(r.udemy.encabezado))
    fallas.push('el contador de Udemy cuenta asignaciones y no personas: '+r.udemy.encabezado);
  if(!/2 asignaciones/.test(r.udemy.encabezado))
    fallas.push('no aclara cuántas asignaciones hay cuando difieren: '+r.udemy.encabezado);

  // 5 · La card sigue diciendo lo mismo que el modal
  const grupoOR=r.grupos.find(g=>/O'Reilly/.test(g));
  if(!grupoOR) fallas.push("la card perdió el grupo de O'Reilly");
  if(grupoOR&&!/Compartidas el 26 de jul de 2024 · recompartidas 1 vez/.test(grupoOR))
    fallas.push('la card ya no dice lo mismo que el modal: '+grupoOR);
  if(!/1Beneficios/.test((r.stats||'').replace(/\s/g,''))&&!/2Beneficios/.test((r.stats||'').replace(/\s/g,'')))
    fallas.push('no se pudo leer el conteo de beneficios de la card: '+r.stats);

  // 6 · Y las filas de adentro: una es el acceso, la otra el recompartido
  const primera=r.filasOR.find(f=>/26 de jul de 2024/.test(f));
  const segunda=r.filasOR.find(f=>/11 de jul de 2025/.test(f));
  if(!primera||!segunda)
    fallas.push('no se encontraron las dos filas del grupo: '+r.filasOR.join(' | '));
  if(primera&&!/^Credenciales compartidas el/.test(primera))
    fallas.push('la primera fila no dice que ahí se compartieron: '+primera);
  if(segunda&&!/^Recompartidas el/.test(segunda))
    fallas.push('la segunda fila se lee como otro acceso y no como un recompartido: '+segunda);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :"\n✅ Un acceso por persona con su primera fecha y sus recompartidos; los beneficios por unidad siguen mostrando cada uno");
  process.exit(fallas.length?1:0);
})();
