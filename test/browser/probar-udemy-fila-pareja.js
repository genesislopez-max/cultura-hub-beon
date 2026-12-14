// Las filas de Udemy tienen que leerse todas igual.
//
// Antes cada una salía distinta según qué datos tuviera cargados: dentro de un
// grupo el curso iba de título Y se repetía en la línea de abajo, y la fila a
// la que le faltaba el nombre se titulaba con el beneficio ("Udemy Courses")
// mientras sus vecinas se titulaban con el curso. Tres formas de la misma fila.
//
// Lo que se verifica: que el curso aparezca UNA sola vez, que las tres cosas
// que importan —nombre del curso, link y monto— estén siempre (y que se diga
// cuando falta una, en vez de dejar un hueco), y que el nombre se pueda cargar
// desde donde esté, que es lo que se rompería al moverlo de lugar.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const A=new Date().getFullYear();
const PERSONAS=[{id:'p1',fields:{Nombre:'Ana Perez','Rol en empresa':'Engineer',
  'Fecha de ingreso':`${A-2}-01-01`,'Nivel Loyalty':'Ray',Mail:'ana@beon.tech'}}];
const BENEFICIOS=[
  {id:'b1',fields:{Beneficio:'Udemy Courses',Valor:50,Categoría:'Aprendizaje',Grupo:'Engineers'}},
  {id:'b2',fields:{Beneficio:'Blogpost',Valor:100,Categoría:'Aprendizaje',Grupo:'Engineers'}},
  {id:'b3',fields:{Beneficio:'Terapia',Valor:600,Categoría:'Bienestar',Grupo:'Engineers'}},
];
const asig=(id,benef,extra)=>({id,fields:{Persona:'Ana Perez',Beneficio:benef,Estado:'Activo',
  'Fecha activación':`${A}-03-10`,...extra}});

// Cuatro de Udemy: se agrupan, y entre ellas falta un dato distinto cada vez.
const VARIAS=[
  asig('u1','Udemy Courses',{Curso:'Kubernetes CKAD',Link:'https://udemy.com/ckad',Monto:50}),
  asig('u2','Udemy Courses',{Link:'https://udemy.com/x',Monto:40}),              // sin nombre
  asig('u3','Udemy Courses',{Curso:'Terraform Deep Dive',Monto:30}),             // sin link
  asig('u4','Udemy Courses',{Curso:'Go Avanzado',Link:'https://udemy.com/go'}),  // sin monto
  asig('bp1','Blogpost',{Link:'https://blog.beon.tech/post',Monto:100}),
  asig('t1','Terapia',{Monto:600}),
];
// Una sola de Udemy: no se agrupa, así que la fila va suelta.
const UNA=[asig('u1','Udemy Courses',{Curso:'Kubernetes CKAD',Link:'https://udemy.com/ckad',Monto:50})];

function tablas(asignaciones){
  return {Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':asignaciones,
    'Presupuesto Loyalty':[],Proyectos:[],Checklist:[],Capacitaciones:[],'Ambassador Week':[],
    'Off Sites':[],'Get Together':[],'Asistencia a Actividades':[],'Meet our Teams':[],
    Tareas:[],Eventos:[],'Eventos Feedback':[],'Historial Loyalty':[]};
}

async function abrir(asignaciones,despues){
  const T=tablas(asignaciones);
  const escrituras=[];
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(u.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    const path=(u.match(/path=([^&]+)/)||[])[1]||'';
    const [tabla,recId]=path.split('/');
    if(q.method()==='PATCH'){
      const fields=JSON.parse(q.postData()||'{}').fields||{};
      escrituras.push(fields);
      const rec=(T[tabla]||[]).find(x=>x.id===recId);
      if(rec) Object.assign(rec.fields,fields);
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:recId,fields})});
    }
    if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[tabla]||[]})});
  });
  await page.goto(urlDelHub());
  const r=await page.evaluate(async(hacer)=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    const esperar=ms=>new Promise(res=>setTimeout(res,ms));
    await esperar(400);
    showSection('beneficios',null);
    await esperar(700);
    verBenefPersona('Ana Perez','Engineers','Ray');
    await esperar(500);
    // El grupo de Udemy viene plegado: hay que abrirlo para ver sus filas.
    document.querySelectorAll('#bp-detalle-overlay details.bp-grupo').forEach(d=>{d.open=true;});
    await esperar(200);

    const lim=e=>e?e.textContent.replace(/\s+/g,' ').trim():'';
    const leer=()=>[...document.querySelectorAll('#bp-detalle-overlay .bp-detalle-row')].map(f=>({
      titulo:lim(f.querySelector('.bp-detalle-row-title')),
      monto:lim(f.querySelector('.bp-detalle-row-amount')),
      sub:lim(f.querySelector('.bp-detalle-row-sub')),
      lineas:[...f.querySelectorAll('.bp-detalle-row-coment')].map(lim),
      link:lim(f.querySelector('.bp-detalle-row-link')),
    }));
    const filas=leer();

    let guardado=null;
    if(hacer==='cargar-curso'){
      // Cargar el nombre desde donde esté el botón, que es lo que se rompería
      // al mover el curso de la línea al título.
      const btn=document.querySelector('#bp-detalle-overlay .benef-curso-cargar');
      if(btn){
        btn.click();
        await esperar(200);
        const input=document.querySelector('#bp-detalle-overlay .benef-curso-input, #bp-detalle-overlay input[type="text"]');
        if(input){
          input.value='Curso Recién Cargado';
          input.dispatchEvent(new Event('input',{bubbles:true}));
          input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
          await esperar(700);
        }
        guardado={huboInput:!!input,filas:leer()};
      } else {
        guardado={huboInput:false,filas:leer(),sinBoton:true};
      }
    }
    return {filas,guardado};
  },despues);
  await browser.close();
  return {...r,escrituras};
}

const mostrar=(t,filas)=>{
  console.log(`\n── ${t} ──`);
  filas.forEach(f=>{
    console.log(`   ${f.titulo}`);
    console.log(`     ${f.sub}  ·  link: ${f.link||'(nada)'}`);
    f.lineas.forEach(l=>console.log(`     línea: ${l}`));
  });
};

(async()=>{
  const fallas=[];

  // ── 1 · Varias asignaciones: el grupo ──
  const g=await abrir(VARIAS,'cargar-curso');
  mostrar('Cuatro cursos de Udemy agrupados',g.filas);

  const udemy=g.filas.filter(f=>!/Blogpost|Terapia/.test(f.titulo)&&!/Terapia/.test(f.sub)
    &&/Solicitado el/.test(f.sub));
  if(udemy.length!==4) fallas.push(`se esperaban 4 filas de Udemy y hay ${udemy.length}`);

  // El curso aparece UNA sola vez: si está en el título, no se repite abajo
  udemy.forEach(f=>{
    const nombre=f.titulo.replace(f.monto,'').trim();
    if(f.lineas.some(l=>l===nombre&&nombre))
      fallas.push(`el curso se repite como título y como línea: "${nombre}"`);
    if(f.lineas.length) fallas.push(`la fila tiene una línea de curso de más: ${f.lineas.join(' | ')}`);
  });

  // Las tres cosas están siempre, y se dice cuál falta
  udemy.forEach(f=>{
    if(!f.titulo.trim()) fallas.push('una fila de Udemy quedó sin título');
    if(!f.monto) fallas.push(`"${f.titulo}" no muestra el monto`);
    if(!f.link) fallas.push(`"${f.titulo}" no dice nada del link: queda un hueco`);
  });
  if(!udemy.some(f=>/Kubernetes CKAD/.test(f.titulo))) fallas.push('no se ve el nombre del curso en el título');
  if(!udemy.some(f=>/sin cargar/.test(f.titulo))) fallas.push('no se avisa del curso sin nombre');
  if(!udemy.some(f=>/Sin link al curso/.test(f.link))) fallas.push('no se avisa del curso sin link');
  if(!udemy.every(f=>/^(Ver curso|Sin link al curso)$/.test(f.link)))
    fallas.push('alguna fila de Udemy no usa el texto de link que corresponde: '+udemy.map(f=>f.link).join(' | '));

  // El blogpost conserva lo suyo, que es otra cosa
  const bp=g.filas.find(f=>/Blogpost/.test(f.titulo));
  if(!bp||!/Ver publicación/.test(bp.link)) fallas.push('el blogpost perdió su "Ver publicación"');
  if(bp&&!/Fecha de publicación/.test(bp.sub)) fallas.push('el blogpost perdió su fecha de publicación');

  // ── 2 · Y el nombre se puede cargar desde donde esté ──
  console.log('\n── Cargar el nombre que faltaba ──');
  console.log('   ¿apareció el input?',g.guardado?.huboInput);
  console.log('   se guardó:',JSON.stringify(g.escrituras));
  if(!g.guardado?.huboInput) fallas.push('no se puede cargar el curso desde el título: no apareció el input');
  if(g.escrituras.find(f=>'Curso' in f)?.Curso!=='Curso Recién Cargado')
    fallas.push('no guardó el nombre cargado: '+JSON.stringify(g.escrituras));

  // ── 3 · Una sola asignación: la fila va suelta ──
  const u=await abrir(UNA);
  mostrar('Un solo curso de Udemy',u.filas);
  const sola=u.filas[0];
  if(!sola) fallas.push('no se renderizó la fila suelta');
  if(sola&&!/Udemy/.test(sola.titulo))
    fallas.push('suelta, la fila no dice de qué beneficio es: '+sola.titulo);
  if(sola&&!sola.lineas.some(l=>/Kubernetes CKAD/.test(l)))
    fallas.push('suelta, la fila no muestra el nombre del curso: '+sola.lineas.join(' | '));
  if(sola&&!/Ver curso/.test(sola.link)) fallas.push('suelta, la fila perdió el link');
  if(sola&&!sola.monto) fallas.push('suelta, la fila perdió el monto');

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ Todas las filas de Udemy muestran nombre del curso, link y monto, el curso aparece una sola vez y se puede cargar desde donde esté');
  process.exit(fallas.length?1:0);
})();
