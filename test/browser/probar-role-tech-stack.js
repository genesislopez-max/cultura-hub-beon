// "Rol técnico" se dividió en Role (uno por persona) y Tech Stack (varios).
//
// Se prueba en el Hub de verdad, con Airtable simulado y la columna ya
// renombrada a "Role" (todavía selección múltiple, como quedó tras renombrar):
//  1. La tabla de Engineers muestra Role y Tech Stack en columnas separadas;
//     de Tech Stack se ven 3 y un "+N más" despliega el resto.
//  2. El filtro de Tech Stack filtra.
//  3. En "Nuevo ingreso", Role es un select con el catálogo cerrado (18).
//  4. Lo que se manda a Airtable: Role como lista (la columna es múltiple) y
//     Tech Stack como lista, con esos nombres de columna exactos.
//  5. Si Airtable rechaza "Tech Stack", la persona se guarda igual sin ese
//     campo y el aviso lo dice: un alta no se puede trabar por esa columna.
//  6. Editar a alguien con varios valores viejos sin tocar Role no los pisa.
//  7. Role tiene "Otro" para escribir uno que no esté en la lista; quien ya
//     tiene un rol fuera de la lista lo ve ahí, y el buscador de Tech Stack
//     está arriba de los chips.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const persona=(id,nombre,role,stack)=>({id,fields:{Nombre:nombre,'Rol en empresa':'Engineer',
  ...(role?{Role:role}:{}),...(stack?{'Tech Stack':stack}:{}),'Fecha de ingreso':'2022-01-01',
  'Nivel Loyalty':'Ray',Mail:`${id}@beon.tech`}});

const T={
  Personas:[
    persona('p1','Camila Ríos',['QA'],['Cypress','Playwright']),
    persona('p2','Lucía Fernández',['Backend'],['Node','AWS','PostgreSQL','Docker','Redis']),
    persona('p3','Martina Paz',null,['React']),
    persona('p4','Tomás Herrera',['QA','MERN'],null),
  ],
  Beneficios:[],'Beneficios Asignados':[],'Presupuesto Loyalty':[],Proyectos:[],Checklist:[],
  Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],Eventos:[],
  'Eventos Feedback':[],'Historial Loyalty':[],
};

async function abrirHub(rechazarStack){
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1400,height:900}});
  const posts=[];
  await page.route('**/api/**',route=>{
    const q=route.request(),u=decodeURIComponent(q.url());
    if(u.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    if(q.method()!=='GET'){
      const body=JSON.parse(q.postData()||'{}');
      const tabla=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
      const campos=body.fields||body.records?.[0]?.fields||{};
      if(tabla==='Personas') posts.push(campos);
      if(tabla==='Personas'&&rechazarStack&&'Tech Stack' in campos)
        return route.fulfill({status:422,contentType:'application/json',
          body:JSON.stringify({error:{type:'UNKNOWN_FIELD_NAME',message:'Unknown field name: "Tech Stack"'}})});
      return route.fulfill({status:200,contentType:'application/json',body:'{"id":"nuevo","fields":{}}'});
    }
    const t=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
    route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[t]||[]})});
  });
  const errores=[];
  // El login de Google no carga en este entorno (red bloqueada): ese error es
  // ajeno a lo que se prueba.
  page.on('pageerror',e=>{ if(!/\bgis\b|google/i.test(e.message)) errores.push(e.message); });
  await page.goto(urlDelHub());
  await page.evaluate(async()=>{
    window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
    document.getElementById('login-screen').style.display='none';
    await cargarSeccionesIniciales();
    await new Promise(r=>setTimeout(r,300));
  });
  return {browser,page,posts,errores};
}

// Llena el form de ingreso: dos clicks en Role (el segundo tiene que ganar) y
// un stack nuevo escrito a mano.
async function cargarIngreso(page){
  return page.evaluate(async()=>{
    if(typeof FORMS==='undefined'||!FORMS.ingresos) return {error:'no existe el form de ingresos'};
    _openFormModal(FORMS.ingresos);
    await new Promise(r=>setTimeout(r,200));
    document.getElementById('f-per-nombre').value='Ana Nueva';
    const role=document.getElementById('f-per-role');
    const stack=document.getElementById('f-per-stack');
    if(!role||!stack) return {error:`falta el campo ${!role?'Role':'Tech Stack'} en el form`};
    const opcionesRole=[...role.options].map(o=>o.value).filter(v=>v&&v!=='__otro__');
    role.value='Backend Engineer'; role.dispatchEvent(new Event('change'));
    const chip=(cont,valor)=>[...cont.querySelectorAll('input[type=checkbox]')].find(c=>c.value===valor);
    chip(stack,'Cypress')?.click();
    document.getElementById('f-per-stack-nuevo').value='Mi Stack Nuevo';
    const marcadosRole=[role.value];
    await saveRecord();
    await new Promise(r=>setTimeout(r,300));
    return {marcadosRole,opcionesRole,toast:document.getElementById('toast').textContent};
  });
}

(async()=>{
  const fallas=[];

  // ── 1 y 2: tabla y filtro ──
  {
    const {browser,page,errores}=await abrirHub(false);
    const tabla=await page.evaluate(async()=>{
      showSection('engineers',null);
      await new Promise(r=>setTimeout(r,400));
      const filas=()=>[...document.querySelectorAll('#tbody-personas-eng .et-row')].map(f=>f.innerText.replace(/\s+/g,' ').trim());
      const antes=filas();
      // Columnas separadas y alineadas con su encabezado, y "+N más" en Tech Stack.
      const ths=[...document.querySelectorAll('#page-engineers .et-thead > div')];
      const thStack=ths.find(d=>d.textContent.trim()==='Tech Stack');
      const thRole=ths.find(d=>d.textContent.trim()==='Role');
      const filaLucia=[...document.querySelectorAll('#tbody-personas-eng .et-row')].find(f=>f.textContent.includes('Lucía'));
      const celda=filaLucia?.querySelector('.et-stack-cell');
      const visibles=()=>celda?[...celda.querySelectorAll('.stack-tag')].filter(t=>t.offsetParent!==null).length:0;
      const col={
        hayColumnas:!!thStack&&!!thRole,
        alineada:!!thStack&&!!celda&&Math.abs(thStack.getBoundingClientRect().left-celda.getBoundingClientRect().left)<2,
        roleSinStack:!!filaLucia&&!filaLucia.querySelector('.et-rol-cell .stack-tag'),
        visiblesAntes:visibles(),
        boton:celda?.querySelector('.stack-mas')?.textContent||'',
      };
      celda?.querySelector('.stack-mas')?.click();
      col.visiblesAbierto=visibles();
      col.botonAbierto=celda?.querySelector('.stack-mas')?.textContent||'';
      celda?.querySelector('.stack-mas')?.click();
      col.visiblesCerrado=visibles();
      const sel=document.getElementById('personas-stack-eng');
      const opciones=sel?[...sel.options].map(o=>o.value):null;
      if(sel){ sel.value='AWS'; sel.dispatchEvent(new Event('change')); }
      await new Promise(r=>setTimeout(r,200));
      return {antes,opciones,despues:filas(),col};
    });
    console.log('Filas:',tabla.antes);
    const camila=tabla.antes.find(f=>f.includes('Camila'))||'';
    if(!/QA/.test(camila)||!/Cypress/.test(camila)) fallas.push(`la fila de Camila no muestra Role y Tech Stack: "${camila}"`);
    const martina=tabla.antes.find(f=>f.includes('Martina'))||'';
    if(!/Sin role/.test(martina)) fallas.push(`sin Role cargado debería decir "Sin role": "${martina}"`);
    const c=tabla.col;
    console.log('Columnas:',c);
    if(!c.hayColumnas) fallas.push('la tabla no tiene columnas separadas "Role" y "Tech Stack"');
    else{
      if(!c.alineada) fallas.push('la celda de Tech Stack no está alineada con su encabezado');
      if(!c.roleSinStack) fallas.push('el Tech Stack sigue apareciendo dentro de la celda de Role');
      if(c.visiblesAntes!==3) fallas.push(`Lucía tiene 5 tecnologías: deberían verse 3 de entrada, se ven ${c.visiblesAntes}`);
      if(c.boton!=='+2 más') fallas.push(`el botón debería decir "+2 más", dice "${c.boton}"`);
      if(c.visiblesAbierto!==5||c.botonAbierto!=='ver menos') fallas.push(`"+2 más" debería mostrar las 5 y cambiar a "ver menos": ${c.visiblesAbierto} / "${c.botonAbierto}"`);
      if(c.visiblesCerrado!==3) fallas.push(`"ver menos" debería volver a 3, quedan ${c.visiblesCerrado}`);
    }
    if(!tabla.opciones) fallas.push('no existe el filtro de Tech Stack');
    else if(!tabla.opciones.includes('AWS')) fallas.push(`el filtro de Tech Stack no ofrece AWS: ${tabla.opciones}`);
    if(tabla.opciones&&(tabla.despues.length!==1||!tabla.despues[0].includes('Lucía')))
      fallas.push(`filtrar por AWS debería dejar solo a Lucía: ${JSON.stringify(tabla.despues)}`);
    if(errores.length) fallas.push('errores en la página: '+errores.join(' | '));
    await browser.close();
  }

  // ── 3 y 4: alta normal ──
  {
    const {browser,page,posts,errores}=await abrirHub(false);
    const r=await cargarIngreso(page);
    console.log('Alta normal:',r,posts);
    if(r.error) fallas.push(r.error);
    else{
      // Role es una lista cerrada: el select ofrece exactamente el catálogo.
      if(r.opcionesRole.length!==18||r.opcionesRole[0]!=='Full Stack Engineer')
        fallas.push(`el select de Role no ofrece el catálogo de 18: ${r.opcionesRole.length} opciones`);
      if(r.marcadosRole.join(',')!=='Backend Engineer') fallas.push(`no se pudo elegir Backend Engineer: ${r.marcadosRole}`);
      const f=posts[0]||{};
      if(JSON.stringify(f.Role)!=='["Backend Engineer"]') fallas.push(`Role mandado: ${JSON.stringify(f.Role)} (esperado ["Backend Engineer"])`);
      if(JSON.stringify(f['Tech Stack'])!=='["Cypress","Mi Stack Nuevo"]') fallas.push(`Tech Stack mandado: ${JSON.stringify(f['Tech Stack'])}`);
      if('Rol técnico' in f) fallas.push('todavía escribe en "Rol técnico"');
    }
    if(errores.length) fallas.push('errores en la página: '+errores.join(' | '));
    await browser.close();
  }

  // ── 5: Airtable rechaza Tech Stack ──
  {
    const {browser,page,posts,errores}=await abrirHub(true);
    const r=await cargarIngreso(page);
    console.log('Con Tech Stack rechazado:',r,posts);
    if(!r.error){
      const ultimo=posts[posts.length-1]||{};
      if(posts.length!==2||ultimo.Nombre!=='Ana Nueva'||'Tech Stack' in ultimo)
        fallas.push(`debería reintentar una vez sin Tech Stack: ${JSON.stringify(posts)}`);
      if(!/sin Tech Stack/.test(r.toast)) fallas.push(`el aviso no dice qué quedó sin guardar: "${r.toast}"`);
    }
    if(errores.length) fallas.push('errores en la página: '+errores.join(' | '));
    await browser.close();
  }

  // ── 6: editar a alguien con varios valores viejos sin tocar Role ──
  {
    const {browser,page,posts,errores}=await abrirHub(false);
    const r=await page.evaluate(async()=>{
      abrirEdicionPersona('Tomás Herrera');
      await new Promise(r=>setTimeout(r,200));
      const aviso=document.getElementById('f-per-role-aviso')?.textContent||'';
      const sel=document.getElementById('f-per-role')?.value;
      await saveRecord();
      await new Promise(r=>setTimeout(r,300));
      return {aviso,sel};
    });
    console.log('Edición de Tomás (QA + MERN):',r,posts);
    const f=posts[0]||{};
    if(!posts.length) fallas.push('la edición de Tomás no guardó nada');
    else if('Role' in f) fallas.push(`editar sin tocar Role no debería pisar sus dos valores: mandó ${JSON.stringify(f.Role)}`);
    if(!/QA, MERN/.test(r.aviso)) fallas.push(`falta el aviso de valores viejos: "${r.aviso}"`);
    if(errores.length) fallas.push('errores en la página: '+errores.join(' | '));
    await browser.close();
  }

  // ── 7: "Otro" en Role, alguien con un rol fuera de la lista, y el buscador
  //       de Tech Stack arriba de los chips ──
  {
    const {browser,page,posts,errores}=await abrirHub(false);
    const r=await page.evaluate(async()=>{
      const espera=ms=>new Promise(r=>setTimeout(r,ms));
      const out={};
      // a) Alta con un rol escrito a mano
      _openFormModal(FORMS.ingresos); await espera(200);
      document.getElementById('f-per-nombre').value='Rol Nuevo';
      const sel=document.getElementById('f-per-role');
      out.hayOtro=!!sel&&[...sel.options].some(o=>o.value==='__otro__');
      if(!out.hayOtro) return out;
      sel.value='__otro__'; sel.dispatchEvent(new Event('change'));
      const otro=document.getElementById('f-per-role-otro');
      out.inputVisible=!!otro&&otro.offsetParent!==null;
      if(otro) otro.value='Scrum Master';
      // c) buscador arriba de los chips
      const buscador=document.getElementById('f-per-stack-nuevo').getBoundingClientRect();
      const chips=document.querySelector('#f-per-stack .roltec-chips').getBoundingClientRect();
      out.buscadorArriba=buscador.bottom<=chips.top;
      await saveRecord(); await espera(300);
      // b) Camila tiene "QA", que no está en la lista: se abre en Otro con el texto
      abrirEdicionPersona('Camila Ríos'); await espera(200);
      out.camilaSel=document.getElementById('f-per-role').value;
      out.camilaTexto=document.getElementById('f-per-role-otro').value;
      await saveRecord(); await espera(300);
      return out;
    });
    console.log('Otro / fuera de la lista / buscador:',r,posts);
    if(!r.hayOtro) fallas.push('el select de Role no tiene la opción "Otro"');
    else{
      if(!r.inputVisible) fallas.push('elegir "Otro" no muestra el campo para escribir el rol');
      if(JSON.stringify(posts[0]?.Role)!=='["Scrum Master"]') fallas.push(`Role escrito a mano: mandó ${JSON.stringify(posts[0]?.Role)} (esperado ["Scrum Master"])`);
      if(r.camilaSel!=='__otro__'||r.camilaTexto!=='QA') fallas.push(`un rol fuera de la lista debería abrirse en "Otro" con el texto: ${r.camilaSel} / "${r.camilaTexto}"`);
      if(JSON.stringify(posts[1]?.Role)!=='["QA"]') fallas.push(`guardar a Camila sin tocar debería conservar "QA": mandó ${JSON.stringify(posts[1]?.Role)}`);
      if(!r.buscadorArriba) fallas.push('el buscador de Tech Stack no está arriba de los chips');
    }
    if(errores.length) fallas.push('errores en la página: '+errores.join(' | '));
    await browser.close();
  }

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ Role y Tech Stack se muestran, se filtran y se guardan; una columna rechazada no traba el alta');
  process.exit(fallas.length?1:0);
})();
