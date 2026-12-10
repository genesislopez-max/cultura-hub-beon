// Eliminar un evento desde la pestaña de Eventos.
//
// Acá un evento NO es un registro: la lista se arma agrupando las filas de
// asistencia de "Asistencia a Actividades" (Evento+Fecha) y de "Get Together"
// (Ciudad+Fecha). Eliminarlo es borrar todas esas filas —y con ellas el
// registro de que esas personas asistieron—, así que lo que se verifica no es
// solo que el botón exista: que el cartel diga cuántas filas y de qué tabla,
// que borre exactamente ésas y ninguna de otro evento, que se lleve también el
// puntaje, y que un "Cancelar" no toque nada.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const A=new Date().getFullYear();
const persona=(id,nombre)=>({id,fields:{Nombre:nombre,'Rol en empresa':'Engineer',
  'Fecha de ingreso':`${A-2}-01-01`,'Nivel Loyalty':'Ray'}});

const PERSONAS=[persona('p1','Ana Perez'),persona('p2','Juan Diaz'),persona('p3','Carla Ok')];

// Evento a eliminar: 3 asistencias en Actividades.
const AV=[
  {id:'av1',fields:{Persona:['p1'],Evento:'Halloween Showdown',Fecha:`${A}-10-29`,Grupo:'Todos'}},
  {id:'av2',fields:{Persona:['p2'],Evento:'Halloween Showdown',Fecha:`${A}-10-29`,Grupo:'Todos'}},
  {id:'av3',fields:{Persona:['p3'],Evento:'Halloween Showdown',Fecha:`${A}-10-29`,Grupo:'Todos'}},
  // Otro evento, que NO se tiene que tocar.
  {id:'av4',fields:{Persona:['p1'],Evento:'Copilot Workshop',Fecha:`${A}-11-10`,Grupo:'Todos'}},
  // Mismo nombre, otra fecha: tampoco se toca.
  {id:'av5',fields:{Persona:['p2'],Evento:'Halloween Showdown',Fecha:`${A-1}-10-29`,Grupo:'Todos'}},
];
// Un Get Together, para verificar que se resuelve por Ciudad+Fecha.
const GT=[
  {id:'gt1',fields:{BEONer:['p1'],Ciudad:'Córdoba',Fecha:`${A}-09-15`,'País':'Argentina'}},
  {id:'gt2',fields:{BEONer:['p2'],Ciudad:'Córdoba',Fecha:`${A}-09-15`,'País':'Argentina'}},
  {id:'gt3',fields:{BEONer:['p3'],Ciudad:'Rosario',Fecha:`${A}-09-15`,'País':'Argentina'}},
];
const FEEDBACK=[
  {id:'fb1',fields:{Fuente:'Actividades',Evento:'Halloween Showdown',Fecha:`${A}-10-29`,
    Puntaje:4.5,Respuestas:12,Comentario:'Estuvo buenísimo'}},
  {id:'fb2',fields:{Fuente:'Actividades',Evento:'Copilot Workshop',Fecha:`${A}-11-10`,Puntaje:4.8}},
];

function tablas(){
  return {Personas:PERSONAS.map(p=>({...p,fields:{...p.fields}})),
    'Asistencia a Actividades':AV.map(r=>({...r,fields:{...r.fields}})),
    'Get Together':GT.map(r=>({...r,fields:{...r.fields}})),
    'Eventos Feedback':FEEDBACK.map(r=>({...r,fields:{...r.fields}})),
    Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],Proyectos:[],
    Checklist:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],
    'Meet our Teams':[],Tareas:[],Eventos:[],'Historial Loyalty':[]};
}

// Abre el Hub, entra a Eventos, abre un evento y aprieta "Eliminar el evento".
async function correr({aceptar,evento,fecha}){
  const T=tablas();
  const borrados=[];
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  await page.route('**/api/**',route=>{
    const q=route.request();
    const url=decodeURIComponent(q.url());
    if(url.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    const path=(url.match(/path=([^&]+)/)||[])[1]||'';
    const [tabla,recId]=path.split('/');
    if(q.method()==='DELETE'){
      // Airtable borra de a uno (…/rec) o en lote (?records[]=…&records[]=…).
      const ids=recId?[recId]:[...url.matchAll(/records\[\]=([^&]+)/g)].map(m=>m[1]);
      ids.forEach(id=>{
        borrados.push({tabla,id});
        const i=(T[tabla]||[]).findIndex(r=>r.id===id);
        if(i>=0) T[tabla].splice(i,1);
      });
      return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    }
    if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[tabla]||[]})});
  });
  await page.goto(urlDelHub());

  const r=await page.evaluate(async({aceptar,evento,fecha})=>{
    window.getIdToken=()=>'x'; window.puedeEscribir=()=>true; window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(res=>setTimeout(res,ms));
    await esperar(400);
    showSection('eventoshist',null);
    await esperar(700);

    const filas=()=>[...document.querySelectorAll('#ev-tbody .ev-row strong')].map(e=>e.textContent.trim());
    const antes=filas();
    const total=()=>document.getElementById('ev-total').textContent;
    const totalAntes=total();

    const fila=[...document.querySelectorAll('#ev-tbody .ev-row')]
      .find(tr=>tr.dataset.evento===evento&&tr.dataset.fecha===fecha);
    if(!fila) return {error:'no se encontró la fila del evento',antes};
    fila.click();
    await esperar(300);

    const btn=document.getElementById('ev-puntaje-btn-eliminar');
    if(!btn) return {error:'no existe el botón de eliminar',antes};
    const visible=btn.style.display!=='none';
    const etiquetaBorrarPuntaje=(document.getElementById('ev-puntaje-btn-borrar')||{}).textContent||'';

    let textoConfirm='';
    window.confirm=t=>{textoConfirm=t;return aceptar;};
    await eliminarEventoCompleto();
    await esperar(900);

    return {antes,totalAntes,visible,textoConfirm,etiquetaBorrarPuntaje,
      despues:filas(),totalDespues:total(),
      modalAbierto:document.getElementById('ev-puntaje-overlay').style.display==='flex'};
  },{aceptar,evento,fecha});

  await browser.close();
  return {...r,borrados,restante:T};
}

(async()=>{
  const fallas=[];
  const A2=new Date().getFullYear();

  // ── 1 · Eliminar un evento de Actividades ──
  const r=await correr({aceptar:true,evento:'Halloween Showdown',fecha:`${A2}-10-29`});
  console.log('Antes      :',r.antes?.join(' | '));
  console.log('Confirmación:\n'+(r.textoConfirm||'(ninguna)').split('\n').map(l=>'   '+l).join('\n'));
  console.log('Borrados   :',JSON.stringify(r.borrados));
  console.log('Después    :',r.despues?.join(' | '));
  console.log('Total      :',r.totalAntes,'→',r.totalDespues);

  if(r.error) fallas.push(r.error);
  if(!r.visible) fallas.push('el botón de eliminar no se ve con permiso de escritura');

  // El cartel tiene que decir qué se lleva puesto, con números
  if(!/3 registros de asistencia en "Asistencia a Actividades"/.test(r.textoConfirm||''))
    fallas.push('el cartel no dice cuántas asistencias ni de qué tabla');
  if(!/puntaje/.test(r.textoConfirm||'')) fallas.push('el cartel no avisa que también borra el puntaje');
  if(!/No se puede deshacer/.test(r.textoConfirm||'')) fallas.push('el cartel no avisa que es irreversible');
  if(!/Halloween Showdown/.test(r.textoConfirm||'')) fallas.push('el cartel no nombra el evento');

  // Borra exactamente las filas de ese evento, y el puntaje
  const ids=r.borrados.filter(b=>b.tabla==='Asistencia a Actividades').map(b=>b.id).sort().join(',');
  if(ids!=='av1,av2,av3') fallas.push('no borró exactamente las asistencias del evento: '+ids);
  if(!r.borrados.some(b=>b.tabla==='Eventos Feedback'&&b.id==='fb1')) fallas.push('no borró el puntaje del evento');

  // Y no toca nada de otro evento ni de otra fecha
  const quedanAV=(r.restante['Asistencia a Actividades']||[]).map(x=>x.id).sort().join(',');
  if(quedanAV!=='av4,av5') fallas.push('se llevó puesto otro evento o la misma actividad de otro año: quedan '+quedanAV);
  if((r.restante['Eventos Feedback']||[]).map(x=>x.id).join(',')!=='fb2') fallas.push('borró el puntaje de otro evento');
  if((r.restante['Get Together']||[]).length!==3) fallas.push('tocó registros de Get Together');

  // La lista y el contador quedan al día, y el modal se cierra
  if((r.despues||[]).includes('Halloween Showdown')&&!(r.despues||[]).length>1)
    fallas.push('el evento sigue en la lista');
  if((r.despues||[]).filter(n=>n==='Halloween Showdown').length!==1)
    fallas.push('tendría que quedar solo el Halloween del año anterior: '+(r.despues||[]).join(' | '));
  if(r.modalAbierto) fallas.push('el modal quedó abierto después de eliminar');

  // ── 2 · Cancelar no toca nada ──
  const c=await correr({aceptar:false,evento:'Copilot Workshop',fecha:`${A2}-11-10`});
  console.log('\nCancelando → borrados:',JSON.stringify(c.borrados));
  if(c.borrados.length) fallas.push('cancelar borró igual: '+JSON.stringify(c.borrados));
  if((c.despues||[]).length!==(c.antes||[]).length) fallas.push('cancelar cambió la lista');

  // ── 3 · Un Get Together se resuelve por Ciudad+Fecha ──
  const g=await correr({aceptar:true,evento:'Get Together — Córdoba',fecha:`${A2}-09-15`});
  console.log('\nGet Together → borrados:',JSON.stringify(g.borrados));
  const idsGT=g.borrados.filter(b=>b.tabla==='Get Together').map(b=>b.id).sort().join(',');
  if(idsGT!=='gt1,gt2') fallas.push('en Get Together no borró exactamente los de esa ciudad y fecha: '+idsGT);
  if((g.restante['Get Together']||[]).map(x=>x.id).join(',')!=='gt3') fallas.push('se llevó el Get Together de otra ciudad');
  if((g.restante['Asistencia a Actividades']||[]).length!==5) fallas.push('tocó Asistencia a Actividades al borrar un Get Together');

  // ── 4 · Las dos acciones del modal no se confunden ──
  if(!/puntaje/i.test(r.etiquetaBorrarPuntaje||''))
    fallas.push('el botón que borra solo el puntaje no lo dice: "'+r.etiquetaBorrarPuntaje+'"');

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ Elimina el evento con sus asistencias y su puntaje, avisa qué se lleva, y no toca ningún otro evento');
  process.exit(fallas.length?1:0);
})();
