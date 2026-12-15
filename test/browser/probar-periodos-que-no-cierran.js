// Períodos del mismo beneficio que no cierran entre sí.
//
// El caso reportado: Facundo Benielli con dos registros de Clases de Inglés,
// uno del 06/04/2021 al 26/08/2026 y otro del 04/06/2021 al 11/12/2021. El
// primero lo muestra más de 5 años en clases y se come entero al segundo.
// Encima 06/04 y 04/06 son los mismos números con el día y el mes cruzados,
// así que puede ser un mismo registro cargado dos veces.
//
// Antes el Hub mostraba los dos como si cada uno cerrara limpio y no decía
// nada. Ahora avisa —no corrige: cuál de las fechas está mal lo sabe quien la
// cargó— y marca cuáles son las filas involucradas.
//
// Se verifica también que un beneficio que se paga por unidad NO se revise
// así: dos cursos de Udemy el mismo mes no son un error, son dos cursos.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const PERSONAS=[
  {id:'p1',fields:{Nombre:'Facundo Benielli','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2021-01-01','Nivel Loyalty':'Ray',Mail:'f@beon.tech',Manager:'TEM Uno'}},
  {id:'p2',fields:{Nombre:'Persona Prolija','Rol en empresa':'Engineer',
    'Fecha de ingreso':'2021-01-01','Nivel Loyalty':'Ray',Mail:'p@beon.tech',Manager:'TEM Uno'}},
  {id:'t',fields:{Nombre:'TEM Uno','Rol en empresa':'TEM','Fecha de ingreso':'2020-01-01'}},
];
const BENEFICIOS=[
  {id:'bEN',fields:{Beneficio:'Clases de Inglés',Valor:100,Categoría:'Aprendizaje',Grupo:'Engineers',Estado:'Activo'}},
  {id:'bUD',fields:{Beneficio:'Udemy',Valor:50,Categoría:'Aprendizaje',Grupo:'Engineers',Estado:'Activo'}},
];
const ing=(id,persona,desde,hasta)=>({id,fields:{Persona:persona,Beneficio:'Clases de Inglés',
  'Fecha activación':desde,'Fecha de baja':hasta,Estado:'Inactivo',
  'Motivo de baja':'Dropped Classes',Monto:100}});
const ASIGNADOS=[
  // Los dos registros del reporte.
  ing('a1','Facundo Benielli','2021-04-06','2026-08-26'),
  ing('a2','Facundo Benielli','2021-06-04','2021-12-11'),
  // Alguien que arrancó, dejó y volvió, con las fechas bien: no se avisa nada.
  ing('b1','Persona Prolija','2021-04-06','2021-12-11'),
  ing('b2','Persona Prolija','2022-03-01','2022-11-30'),
  // Dos cursos de Udemy del mismo mes: eso no es una superposición.
  {id:'u1',fields:{Persona:'Persona Prolija',Beneficio:'Udemy','Fecha activación':'2023-03-01',
    Estado:'Activo',Monto:50,Curso:'Kubernetes'}},
  {id:'u2',fields:{Persona:'Persona Prolija',Beneficio:'Udemy','Fecha activación':'2023-03-15',
    Estado:'Activo',Monto:50,Curso:'Terraform'}},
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

    const leerCard=async(nombre)=>{
      verBenefPersona(nombre,'Engineers','Ray');
      await esperar(500);
      const ov=document.getElementById('bp-detalle-overlay');
      const grupos=[...ov.querySelectorAll('.bp-grupo')].map(d=>({
        titulo:lim(d.querySelector('.bp-detalle-row-title')),
        aviso:lim(d.querySelector('.bp-aviso-periodos')),
        filas:[...d.querySelectorAll('.bp-grupo-items .bp-detalle-row-sub')].map(lim),
      }));
      closeBenefPersonaDetalle();
      await esperar(200);
      return grupos;
    };
    return {facundo:await leerCard('Facundo Benielli'),prolija:await leerCard('Persona Prolija')};
  });

  const mostrar=(quien,grupos)=>{
    console.log(`\n── Card de ${quien} ──`);
    grupos.forEach(g=>{
      console.log('   grupo:',g.titulo);
      console.log('   aviso:',g.aviso||'(ninguno)');
      g.filas.forEach(f=>console.log('     fila:',f));
    });
  };
  mostrar('Facundo',r.facundo);
  mostrar('Persona Prolija',r.prolija);
  await browser.close();

  const fallas=[];
  const ingFacundo=r.facundo.find(g=>/Clases de Inglés/.test(g.titulo));
  const ingProlija=r.prolija.find(g=>/Clases de Inglés/.test(g.titulo));
  const udemy=r.prolija.find(g=>/Udemy/.test(g.titulo));

  // 1 · El caso reportado se avisa
  if(!ingFacundo) fallas.push('no se encontró el grupo de Clases de Inglés de Facundo');
  if(ingFacundo&&!ingFacundo.aviso)
    fallas.push('los dos períodos se pisan y el Hub no dice nada');
  if(ingFacundo&&!/Dos períodos se superponen/.test(ingFacundo.aviso))
    fallas.push('el aviso no dice que se superponen: '+ingFacundo.aviso);

  // 2 · Nombrados en orden cronológico, para que "el primero" sea el primero
  if(ingFacundo&&!/uno del 06 de abr de 2021 al 26 de ago de 2026 y otro del 04 de jun de 2021 al 11 de dic de 2021/
      .test(ingFacundo.aviso))
    fallas.push('el aviso no nombra los dos períodos en orden: '+ingFacundo.aviso);
  if(ingFacundo&&!/la baja del primero tendría que ser anterior al alta del segundo/.test(ingFacundo.aviso))
    fallas.push('el aviso no dice qué habría que revisar: '+ingFacundo.aviso);

  // 3 · Y lo del día y el mes cruzados, que es la otra explicación posible
  if(ingFacundo&&!/06 de abr de 2021 y 04 de jun de 2021 son los mismos números con el día y el mes cambiados de lugar/
      .test(ingFacundo.aviso))
    fallas.push('no menciona que las fechas pueden estar cruzadas: '+ingFacundo.aviso);

  // 4 · Y se ve CUÁLES son las filas, sin comparar fechas a ojo
  const marcadas=(ingFacundo?.filas||[]).filter(f=>/se superpone con otro período/.test(f));
  if(marcadas.length!==2)
    fallas.push(`tendrían que estar marcadas las 2 filas, están ${marcadas.length}`);

  // 5 · Quien tiene las fechas bien no ve ningún aviso
  if(!ingProlija) fallas.push('no se encontró el grupo de Clases de Inglés de Persona Prolija');
  if(ingProlija&&ingProlija.aviso)
    fallas.push('avisa de una persona que dejó y volvió con las fechas bien: '+ingProlija.aviso);
  if((ingProlija?.filas||[]).some(f=>/se superpone/.test(f)))
    fallas.push('marca filas que están bien: '+ingProlija.filas.join(' | '));

  // 6 · Y un beneficio por unidad no se revisa así
  if(!udemy) fallas.push('no se encontró el grupo de Udemy');
  if(udemy&&udemy.aviso)
    fallas.push('trata dos cursos de Udemy como una superposición: '+udemy.aviso);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ Los períodos que se pisan se avisan y se marcan; los que cierran bien y los beneficios por unidad no');
  process.exit(fallas.length?1:0);
})();
