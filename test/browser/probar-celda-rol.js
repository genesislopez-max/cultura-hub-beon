// La celda "Rol" lleva el rol en empresa y, al lado, uno o más roles técnicos.
//
// Los badges iban sueltos con un margin horizontal. Mientras entran en una
// línea se ve bien, pero cuando la columna se angosta y bajan de línea ese
// margin no separa nada: las cápsulas quedan pegadas una encima de otra.
//
// Se mide la separación REAL entre cápsulas en píxeles, en una ventana angosta
// —que es cuando se rompía— y en una ancha, donde van en la misma línea.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const SEPARACION_MINIMA=4;

const persona=(id,nombre,rol,tecnicos)=>({id,fields:{Nombre:nombre,'Rol en empresa':rol,
  ...(tecnicos?{'Rol técnico':tecnicos}:{}),'Fecha de ingreso':'2022-01-01',
  'Nivel Loyalty':'Ray',Mail:`${id}@beon.tech`,'Área':'Tech'}});

const T={
  Personas:[
    persona('p1','Ana Core','Core Team',['Full Stack Engineer']),
    persona('p2','Juan Lead','Lead',['Backend Engineer','Data Engineer']),
    persona('p3','Eva Sola','Manager',null),
  ],
  Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],Proyectos:[],Checklist:[],
  Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],Eventos:[],
  'Eventos Feedback':[],'Historial Loyalty':[],
};

async function medir(ancho){
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:ancho,height:900}});
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(u.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    const t=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[t]||[]})});
  });
  await page.goto(urlDelHub());
  const filas=await page.evaluate(async()=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    await new Promise(r=>setTimeout(r,400));
    showSection('coreteam',null);
    await new Promise(r=>setTimeout(r,500));
    // Por posición y no por clase: así la medición vale aunque cambie el
    // nombre de la clase de la celda.
    return [...document.querySelectorAll('#tbody-personas-core .et-row > div:nth-child(2)')].map(celda=>{
      const cajas=[...celda.querySelectorAll('.badge')].map(b=>b.getBoundingClientRect());
      const huecos=[];
      for(let i=1;i<cajas.length;i++){
        const a=cajas[i-1],b=cajas[i];
        const mismaLinea=Math.abs(a.top-b.top)<4;
        huecos.push({mismaLinea,hueco:Math.round(mismaLinea?b.left-a.right:b.top-a.bottom)});
      }
      return {texto:celda.textContent.replace(/\s+/g,' ').trim(),capsulas:cajas.length,huecos};
    });
  });
  await browser.close();
  return filas;
}

(async()=>{
  const fallas=[];
  for(const [etiqueta,ancho] of [['angosta',1100],['ancha',1800]]){
    const filas=await medir(ancho);
    console.log(`\n── Ventana ${etiqueta} (${ancho}px) ──`);
    filas.forEach(f=>console.log('   '+f.texto+' → '+
      (f.huecos.map(h=>`${h.mismaLinea?'horizontal':'vertical'} ${h.hueco}px`).join(' | ')||'(una sola cápsula)')));

    if(!filas.length){ fallas.push(`(${etiqueta}) no se renderizó ninguna fila`); continue; }
    if(!filas.some(f=>f.capsulas>=2))
      fallas.push(`(${etiqueta}) ninguna fila tiene dos cápsulas: la prueba no estaría midiendo nada`);
    filas.forEach(f=>f.huecos.forEach(h=>{
      if(h.hueco<SEPARACION_MINIMA)
        fallas.push(`(${etiqueta}) cápsulas pegadas en "${f.texto}": ${h.hueco}px ${h.mismaLinea?'horizontales':'verticales'}`);
    }));
    // La fila sin rol técnico tiene que seguir mostrando su rol en empresa.
    const sola=filas.find(f=>/Manager/.test(f.texto));
    if(!sola||sola.capsulas!==1) fallas.push(`(${etiqueta}) la fila sin rol técnico perdió su badge de rol`);
  }

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :`\n✅ Las cápsulas de Rol mantienen al menos ${SEPARACION_MINIMA}px entre sí, en una línea o en varias`);
  process.exit(fallas.length?1:0);
})();
