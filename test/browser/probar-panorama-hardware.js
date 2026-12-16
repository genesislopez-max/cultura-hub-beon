// El modal del Hardware Bonus: una fila por persona y las tarjetas filtran.
//
// Antes eran cinco bloques apilados en una caja de 480px: con dieciséis
// personas en Thunder o Storm había que scrollear 744px —2,8 veces la caja—
// y quien ya había comprado algo aparecía DOS veces, arriba con el monto
// suelto ("$180") y abajo con otro texto ("usó $180 · le quedan $320").
//
// Se verifica también que un beneficio que NO es Hardware Bonus siga
// mostrando su lista, ahora en tabla.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const HOY='2026-12-16';
const mesesAtras=n=>{const d=new Date(HOY+'T12:00:00');d.setMonth(d.getMonth()-n);
  return d.toISOString().slice(0,10);};
const TEMS=['Diego Salas','Paula Iriarte'];
const persona=(id,nombre,nivel,tem)=>({id,fields:{Nombre:nombre,'Rol en empresa':'Engineer',
  'Fecha de ingreso':'2021-03-15','Nivel Loyalty':nivel,Mail:`${id}@beon.tech`,
  Manager:tem,Seniority:'Senior'}});

// Cuatro ya aplican, tres todavía no, dos sin fecha, uno con saldo, uno agotó.
const PLAN=[
  ['h1','Lucía Fernández','Thunder',26,0],
  ['h2','Mateo Álvarez','Storm',19,0],
  ['h3','Camila Ríos','Thunder',15,0],
  ['h4','Tomás Herrera','Storm',9,0],
  ['h5','Valentina Sosa','Thunder',10,0],
  ['h6','Joaquín Medina','Storm',4,0],
  ['h7','Martina Paz','Thunder',3,0],
  ['h8','Emilia Vega','Thunder',null,0],
  ['h9','Nicolás Ortiz','Storm',null,0],
  ['h10','Agustina Mora','Thunder',20,180],
  ['h11','Renata Díaz','Storm',20,500],
];
const PERSONAS=[],HISTORIAL=[],ASIGNADOS=[];
PLAN.forEach(([id,nombre,nivel,meses,usado],i)=>{
  PERSONAS.push(persona(id,nombre,nivel,TEMS[i%2]));
  if(meses!=null) HISTORIAL.push({id:'hl'+id,fields:{Persona:nombre,'Nivel nuevo':nivel,
    'Nivel anterior':'Ray',Fecha:mesesAtras(meses)}});
  if(usado) ASIGNADOS.push({id:'a'+id,fields:{Persona:nombre,Beneficio:'Hardware Bonus',
    'Fecha activación':mesesAtras(6),Estado:'Activo',Monto:usado}});
});
TEMS.forEach((t,k)=>PERSONAS.push({id:'t'+k,fields:{Nombre:t,'Rol en empresa':'TEM',
  'Fecha de ingreso':'2019-01-01','Nivel Loyalty':'Storm'}}));
// Y un beneficio que no es Hardware Bonus, para ver que no se rompió.
['Lucía Fernández','Camila Ríos'].forEach((n,k)=>ASIGNADOS.push({id:'ai'+k,
  fields:{Persona:n,Beneficio:'Clases de Inglés','Fecha activación':'2025-03-10',
  Estado:'Activo',Monto:100,Frecuencia:'2 por semana'}}));

const BENEFICIOS=[
  {id:'bHW',fields:{Beneficio:'Hardware Bonus',Valor:500,Categoría:'Equipamiento',Grupo:'Engineers',Estado:'Activo'}},
  {id:'bEN',fields:{Beneficio:'Clases de Inglés',Valor:100,Categoría:'Aprendizaje',Grupo:'Engineers',Estado:'Activo'}},
];
const T={Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':ASIGNADOS,
  'Historial Loyalty':HISTORIAL,'Presupuesto Loyalty':[],Proyectos:[],Checklist:[],
  Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],Eventos:[],'Eventos Feedback':[]};

(async()=>{
  const browser=await lanzar();
  const page=await browser.newPage({viewport:{width:1480,height:1000}});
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
    const leer=()=>{
      const body=document.getElementById('benef-detalle-body');
      return {
        resumen:[...body.querySelectorAll('.pn-celda')].map(lim),
        tarjetas:[...body.querySelectorAll('.pn-tj')].map(b=>({
          txt:lim(b),activa:b.getAttribute('aria-pressed')==='true'})),
        filas:[...body.querySelectorAll('.pn-tabla tbody tr')].map(tr=>
          [...tr.children].map(lim)),
        pie:lim(body.querySelector('.pn-pie-tabla')),
        scroll:body.scrollHeight-body.clientHeight,
      };
    };

    abrirBenefDetalleModal('bHW','Engineers');
    await esperar(350);
    const inicial=leer();

    // Tocar "Todas" muestra a todo el mundo.
    // Si la tarjeta no está, se informa en vez de reventar: una falla legible
    // dice qué pasó, un TypeError obliga a reconstruirlo.
    const tocar=async txt=>{
      const b=[...document.querySelectorAll('.pn-tj')].find(x=>lim(x).includes(txt));
      if(!b) return {sinTarjeta:txt,resumen:[],tarjetas:[],filas:[],pie:'',scroll:0};
      b.click(); await esperar(300); return leer();
    };
    const todas=await tocar('Todas');
    const saldo=await tocar('Les queda saldo');
    // Volver a tocar la activa vuelve a "todas": no quedar encerrada.
    const destocar=await tocar('Les queda saldo');
    const porCumplir=await tocar('Por cumplir');

    // El filtro por TEM tiene que seguir funcionando con el panorama abierto.
    await tocar('Todas');
    const sel=document.getElementById('benef-detalle-tem');
    sel.value='Diego Salas';sel.dispatchEvent(new Event('change'));
    await esperar(350);
    const porTem=leer();
    sel.value='';sel.dispatchEvent(new Event('change'));
    await esperar(300);

    // Con la tabla recorrida hasta el fondo, el resumen y las tarjetas tienen
    // que seguir arriba: son el conteo de lo que se mira y el filtro, así que
    // irse de pantalla obliga a volver al principio para cambiar de grupo.
    await tocar('Todas');
    const body=document.getElementById('benef-detalle-body');
    const fijo=body.querySelector('.pn-fijo');
    const alFondo=!fijo?{sinBloque:true}:(()=>{
      body.scrollTop=body.scrollHeight;
      const caja=body.getBoundingClientRect();
      const b=fijo.getBoundingClientRect();
      const tarjeta=body.querySelector('.pn-tj').getBoundingClientRect();
      // El encabezado de la tabla tiene que quedar justo debajo del bloque, no
      // escondido atrás ni flotando en el medio.
      const th=body.querySelector('.pn-tabla thead th');
      const thTop=th?Math.round(th.getBoundingClientRect().top-caja.top):null;
      return {
        scrolleo:body.scrollTop,
        distanciaAlBorde:Math.round(b.top-caja.top),
        altoFijo:Math.round(b.height),
        altoCaja:body.clientHeight,
        tarjetaVisible:tarjeta.top>=caja.top-1&&tarjeta.bottom<=caja.bottom+1,
        thTop,
        thTexto:th?th.textContent.trim():'',
        // Si la caja recortara el desborde a lo ancho en vez de dejarlo
        // scrollear, la última columna quedaría inalcanzable.
        ultimaColumnaAlcanzable:body.scrollWidth<=body.clientWidth
          ||getComputedStyle(body).overflowX!=='visible',
      };
    })();

    cerrarBenefDetalleModal();
    await esperar(200);
    abrirBenefDetalleModal('bEN','Engineers');
    await esperar(350);
    const ingles=leer();
    const subIngles=lim(document.getElementById('benef-detalle-sub'));
    cerrarBenefDetalleModal();
    return {inicial,todas,saldo,destocar,porCumplir,porTem,ingles,subIngles,alFondo};
  });

  const mostrar=(t,d)=>{
    console.log(`\n── ${t} ──`);
    if(d.resumen?.length) d.resumen.forEach(c=>console.log('   resumen:',c));
    if(d.tarjetas?.length) console.log('   tarjetas:',d.tarjetas.map(x=>(x.activa?'▸':' ')+x.txt).join(' | '));
    d.filas.forEach(f=>console.log('   ·',f.join(' | ')));
    console.log('   pie:',d.pie);
  };
  mostrar('Hardware Bonus al abrir',r.inicial);
  mostrar('Tocando "Todas"',r.todas);
  mostrar('Tocando "Les queda saldo"',r.saldo);
  mostrar('Tocando "Por cumplir"',r.porCumplir);
  mostrar('Filtrado por Diego Salas',r.porTem);
  mostrar('Clases de Inglés',r.ingles);
  console.log('\n── Con la tabla al fondo ──');
  if(r.alFondo.sinBloque) console.log('   (no hay bloque fijo)');
  else console.log(`   scrolleó ${r.alFondo.scrolleo}px · el bloque fijo quedó a `
    +`${r.alFondo.distanciaAlBorde}px del borde · ocupa ${r.alFondo.altoFijo}px de ${r.alFondo.altoCaja}px `
    +`(${Math.round(r.alFondo.altoFijo/r.alFondo.altoCaja*100)}%)`
    +` · encabezado "${r.alFondo.thTexto}" en ${r.alFondo.thTop}px`);
  await browser.close();

  const fallas=[];
  const texto=d=>d.filas.map(f=>f.join(' ')).join(' | ');
  [['Todas',r.todas],['Les queda saldo',r.saldo],['Por cumplir',r.porCumplir]]
    .forEach(([n,d])=>{ if(d.sinTarjeta) fallas.push(`no existe la tarjeta "${n}"`); });

  // 1 · Arranca en lo accionable y entra sin scrollear
  if(!r.inicial.tarjetas.find(t=>t.activa&&/Ya aplican/.test(t.txt)))
    fallas.push('no arranca filtrado en "Ya aplican"');
  if(r.inicial.filas.length!==4)
    fallas.push(`al abrir muestra ${r.inicial.filas.length} filas, tendrían que ser los 4 que ya aplican`);
  // No se exige scroll cero —depende del alto de fila y del viewport— sino que
  // la vista por defecto entre sin recorrerla: antes eran 744px, 2,8 veces la
  // caja. Un margen de 40px cubre un renglón que se desborde sin dejar pasar
  // una regresión de verdad.
  if(r.inicial.scroll>40)
    fallas.push(`la vista por defecto pide ${r.inicial.scroll}px de scroll`);

  // 2 · Los números de decisión están arriba
  const res=r.inicial.resumen.join(' ');
  if(!/11\s*personas alcanzadas/.test(res)) fallas.push('el resumen no dice cuántas personas alcanza: '+res);
  if(!/\$2\.000/.test(res)) fallas.push('no dice cuánto compromete aprobar a los que aplican: '+res);
  if(!/\$680/.test(res)) fallas.push('no dice cuánto se usó ya ($180 + $500): '+res);
  if(!/2\s*sin fecha de cambio de nivel/.test(res)) fallas.push('no cuenta a los que no tienen fecha: '+res);

  // 3 · Nadie aparece dos veces — el problema de fondo
  const nombres=r.todas.filas.map(f=>f[0]);
  const repetidos=[...new Set(nombres.filter((v,i,a)=>a.indexOf(v)!==i))];
  if(repetidos.length) fallas.push('alguien aparece más de una vez: '+repetidos.join(', '));
  if(r.todas.filas.length!==11)
    fallas.push(`"Todas" muestra ${r.todas.filas.length} filas, tendrían que ser 11`);
  const agustina=r.todas.filas.filter(f=>/Agustina/.test(f[0]));
  if(agustina.length!==1) fallas.push(`Agustina aparece ${agustina.length} veces`);
  if(agustina[0]&&!/Le queda saldo/.test(agustina[0].join(' ')))
    fallas.push('Agustina no trae su situación en la fila: '+agustina[0].join(' | '));
  if(agustina[0]&&!/\$180 de \$500/.test(agustina[0].join(' ')))
    fallas.push('no se ve cuánto usó del tope: '+agustina[0].join(' | '));
  if(agustina[0]&&!/Le quedan \$320 para usar/.test(agustina[0].join(' ')))
    fallas.push('no dice cuánto le queda para usar: '+agustina[0].join(' | '));
  const renata=r.todas.filas.find(f=>/Renata/.test(f[0]));
  if(renata&&!/No corresponde darle más/.test(renata.join(' ')))
    fallas.push('a quien agotó el tope no se le dice qué hacer: '+renata.join(' | '));

  // 4 · Las tarjetas filtran de verdad
  if(r.saldo.filas.length!==1||!/Agustina/.test(texto(r.saldo)))
    fallas.push('"Les queda saldo" no filtró a Agustina sola: '+texto(r.saldo));
  if(r.destocar.filas.length!==11)
    fallas.push('tocar la tarjeta activa no vuelve a mostrarlas a todas');
  if(r.porCumplir.filas.length!==3)
    fallas.push(`"Por cumplir" muestra ${r.porCumplir.filas.length} filas, tendrían que ser 3`);

  // 5 · "Por cumplir" dice la fecha, no sólo los meses
  if(!/de \w+ de 20\d\d/.test(texto(r.porCumplir)))
    fallas.push('"Por cumplir" no dice en qué fecha aplica: '+texto(r.porCumplir));

  // 6 · El pie trae la decisión
  if(!/aprobarlas a todas compromete .*\$2\.000/.test(r.inicial.pie))
    fallas.push('el pie no dice cuánto compromete: '+r.inicial.pie);

  // 7 · El resumen y las tarjetas quedan fijos al recorrer la tabla
  if(r.alFondo.sinBloque)
    fallas.push('no existe el bloque fijo con el resumen y las tarjetas');
  else if(!r.alFondo.scrolleo)
    fallas.push('la tabla no llegó a scrollear: el caso no se probó');
  if(!r.alFondo.sinBloque&&r.alFondo.distanciaAlBorde>1)
    fallas.push(`al llegar al fondo el bloque se fue ${r.alFondo.distanciaAlBorde}px del borde`);
  if(!r.alFondo.sinBloque&&!r.alFondo.tarjetaVisible)
    fallas.push('las tarjetas no quedan a la vista al recorrer la tabla');
  // Y no puede comerse la caja: si el bloque fijo pasa de la mitad, no queda
  // tabla que mirar, que es justamente lo que se vino a ver.
  if(!r.alFondo.sinBloque&&r.alFondo.altoFijo>r.alFondo.altoCaja*0.5)
    fallas.push(`el bloque fijo ocupa ${r.alFondo.altoFijo}px de ${r.alFondo.altoCaja}px de caja`);
  // Y el encabezado de columnas, fijo justo debajo del bloque.
  if(!r.alFondo.sinBloque){
    if(r.alFondo.thTop===null)
      fallas.push('no se encontró el encabezado de la tabla');
    else if(Math.abs(r.alFondo.thTop-r.alFondo.altoFijo)>2)
      fallas.push(`el encabezado quedó en ${r.alFondo.thTop}px y el bloque mide `
        +`${r.alFondo.altoFijo}px: tendría que quedar justo debajo`);
    if(r.alFondo.thTexto!=='Persona')
      fallas.push('el encabezado fijo no es el de la tabla: "'+r.alFondo.thTexto+'"');
    if(!r.alFondo.ultimaColumnaAlcanzable)
      fallas.push('la última columna queda recortada sin forma de llegar a ella');
  }

  // 8 · El filtro por TEM sigue andando
  if(!r.porTem.filas.length||r.porTem.filas.length>=11)
    fallas.push(`filtrar por TEM no redujo la lista (${r.porTem.filas.length} de 11)`);

  // 9 · Un beneficio que no es Hardware Bonus sigue funcionando
  if(r.ingles.filas.length!==2)
    fallas.push(`Clases de Inglés muestra ${r.ingles.filas.length} filas, tendrían que ser 2`);
  if(!/2 por semana/.test(texto(r.ingles)))
    fallas.push('Clases de Inglés perdió el detalle de la asignación: '+texto(r.ingles));
  if(r.ingles.tarjetas.length)
    fallas.push('un beneficio común no tendría que mostrar las tarjetas del panorama');
  if(!/Quién tiene este beneficio/.test(r.subIngles))
    fallas.push('el subtítulo de un beneficio común cambió: '+r.subIngles);

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ Una fila por persona, las tarjetas filtran y los números de decisión están arriba');
  process.exit(fallas.length?1:0);
})();
