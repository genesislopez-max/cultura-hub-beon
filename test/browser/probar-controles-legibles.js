// Ningún control del Hub se corta su propia etiqueta.
//
// Un filtro que dice "Todos los role…" no sirve: hay que abrirlo para saber
// qué filtra. Y pasaba en los tres anchos que usa el equipo, no sólo en
// pantallas chicas.
//
// Dos causas distintas:
//
//  · Los <select> de Engineers tenían un max-width de 152px que dejaba 94px
//    para el texto. El comentario del propio CSS decía que los acotaba para
//    que la barra no fuera a dos renglones — pero medido, la barra YA ocupaba
//    dos renglones. Se pagaba el recorte sin comprar nada.
//
//  · Los 19 buscadores con .search-input tenían flex:1 dentro de .search-wrap,
//    que es position:relative y NO un contenedor flex. El flex:1 no hacía
//    nada y el input se quedaba en el ancho por defecto de un <input>: 218px
//    adentro de un contenedor de más de 1000px.
//
// Se mide el ancho real del texto con canvas: en un <select> el texto lo pinta
// el widget nativo, así que scrollWidth no sirve para esto.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const persona=(i,nombre,nivel)=>({id:'p'+i,fields:{Nombre:nombre,'Rol en empresa':'Engineer',
  'Fecha de ingreso':'2023-01-10','Nivel Loyalty':nivel,Mail:`p${i}@beon.tech`,Manager:'TEM Uno',
  Seniority:'Senior'}});
const PERSONAS=[
  persona(1,'Lucía Fernández','Ray'),persona(2,'Mateo Álvarez','Spark'),
  persona(3,'Camila Ríos','Thunder'),persona(4,'Tomás Herrera','Storm'),
  {id:'t',fields:{Nombre:'TEM Uno','Rol en empresa':'TEM','Fecha de ingreso':'2020-01-01'}},
];
const BENEFICIOS=[
  {id:'b1',fields:{Beneficio:'Clases de Inglés',Valor:100,Categoría:'Aprendizaje',Grupo:'Engineers',Estado:'Activo'}},
  {id:'b2',fields:{Beneficio:'Udemy',Valor:50,Categoría:'Aprendizaje',Grupo:'Engineers',Estado:'Activo'}},
];
// Un proyecto de nombre largo: es el caso que motivó el max-width original.
const PROYECTOS=[
  {id:'pr1',fields:{Proyecto:'Connectiv Enterprise Platform 6',Cliente:'Connectiv',
    Estado:'Activo',TEM:'TEM Uno','Fecha inicio':'2024-01-01'}},
  {id:'pr2',fields:{Proyecto:'Northwind',Cliente:'Northwind',Estado:'Activo',
    TEM:'TEM Uno','Fecha inicio':'2024-02-01'}},
];
const T={Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':[],Proyectos:PROYECTOS,
  'Presupuesto Loyalty':[],Checklist:[],Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],
  'Get Together':[],'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],Eventos:[],
  'Eventos Feedback':[],'Historial Loyalty':[]};

// Los tres anchos que usa el equipo: una MacBook de 14" reporta 1512px, así
// que los dos cortes del CSS (1600 y 1280) quedan cubiertos de los dos lados.
const ANCHOS=[1280,1480,1760];
const SECCIONES=['engineers','beneficios','tareas','proyectos','reviews'];

(async()=>{
  const browser=await lanzar();
  const fallas=[];
  for(const ancho of ANCHOS){
    const page=await browser.newPage({viewport:{width:ancho,height:960}});
    await page.route('**/api/**',route=>{
      const q=route.request(),u=decodeURIComponent(q.url());
      if(u.includes('/api/slack')) return route.fulfill({status:200,contentType:'application/json',body:'{}'});
      if(q.method()!=='GET') return route.fulfill({status:200,contentType:'application/json',body:'{"records":[]}'});
      const t=((u.match(/path=([^&]+)/)||[])[1]||'').split('/')[0];
      route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({records:T[t]||[]})});
    });
    await page.goto(urlDelHub());
    await page.evaluate(async()=>{
      window.getIdToken=()=>'x';window.puedeEscribir=()=>true;window.rolUsuarioActual=()=>'full';
      document.getElementById('login-screen').style.display='none';
      await cargarSeccionesIniciales();
    });
    await page.waitForTimeout(700);
    console.log(`\n── ${ancho}px ──`);
    for(const sec of SECCIONES){
      await page.evaluate(s=>showSection(s,null),sec);
      await page.waitForTimeout(800);
      const cortados=await page.evaluate(()=>{
        const vis=el=>el.offsetParent!==null&&el.getBoundingClientRect().width>0;
        const ctx=document.createElement('canvas').getContext('2d');
        const mide=(el,txt)=>{
          const cs=getComputedStyle(el);
          ctx.font=`${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          return ctx.measureText(txt).width;
        };
        // La flecha del select y la lupa del buscador viven DENTRO del padding,
        // así que alcanza con descontar el padding una sola vez.
        const hueco=el=>{
          const cs=getComputedStyle(el);
          return el.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
        };
        const malos=[];
        document.querySelectorAll('select').forEach(el=>{
          if(!vis(el)) return;
          const txt=(el.options[el.selectedIndex]||{}).text||'';
          if(txt&&mide(el,txt)>hueco(el))
            malos.push({tipo:'filtro',txt,falta:Math.round(mide(el,txt)-hueco(el))});
        });
        document.querySelectorAll('input[placeholder]').forEach(el=>{
          if(!vis(el)||!el.placeholder) return;
          if(mide(el,el.placeholder)>hueco(el))
            malos.push({tipo:'buscador',txt:el.placeholder,
              falta:Math.round(mide(el,el.placeholder)-hueco(el))});
        });
        return malos;
      });
      const unicos=cortados.filter((v,i,a)=>a.findIndex(x=>x.txt===v.txt)===i);
      if(unicos.length){
        unicos.forEach(c=>{
          console.log(`   ❌ ${sec}: ${c.tipo} "${c.txt}" — le faltan ${c.falta}px`);
          fallas.push(`${ancho}px · ${sec} · ${c.tipo} "${c.txt}" (${c.falta}px)`);
        });
      } else {
        console.log(`   ✅ ${sec}`);
      }
    }
    await page.close();
  }
  await browser.close();
  console.log(fallas.length
    ? `\n❌ ${fallas.length} control(es) se cortan su etiqueta:\n   `+fallas.join('\n   ')
    : '\n✅ Ningún filtro ni buscador se corta su propia etiqueta, en ningún ancho');
  process.exit(fallas.length?1:0);
})();
