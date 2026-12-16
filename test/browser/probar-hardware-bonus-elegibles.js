// Hardware Bonus: quién ya aplica y todavía no lo recibió.
//
// Se habilita por tiempo EN EL NIVEL (Thunder 12 meses, Storm 6), no por
// antigüedad en BEON, y es un tope de única vez: quien ya lo gastó entero no
// vuelve a aplicar. Hasta acá el Hub mostraba quién TIENE el beneficio, pero
// no quién ya cumple el tiempo, que es la lista que hace falta para ofrecerlo.
//
// Se verifica el modal del beneficio en el catálogo y el aviso al asignárselo
// a alguien que ya agotó el tope.
'use strict';
const {lanzar,urlDelHub}=require('./_comun');

const HOY=new Date();
const iso=d=>d.toISOString().slice(0,10);
const haceMeses=n=>{const d=new Date(HOY);d.setMonth(d.getMonth()-n);return iso(d);};

const persona=(nombre,nivel,extra={})=>({id:'p-'+nombre.replace(/\s/g,''),
  fields:{Nombre:nombre,'Rol en empresa':'Engineer','Fecha de ingreso':'2020-01-01',
    'Nivel Loyalty':nivel,Manager:'TEM Uno',...extra}});
const cambio=(nombre,nivel,fecha)=>({id:'h-'+nombre.replace(/\s/g,'')+fecha,
  fields:{Persona:nombre,'Nivel anterior':'Lightning','Nivel nuevo':nivel,Fecha:fecha}});

const PERSONAS=[
  // Aplican: Thunder con 18 meses, Storm con 9.
  persona('Ana Thunder','Thunder'),
  persona('Bruno Storm','Storm'),
  // Todavía no: Thunder con 3 meses, Storm con 2.
  persona('Carla Espera','Thunder'),
  persona('Diego Espera','Storm'),
  // Sin registro de cuándo llegó al nivel.
  persona('Elena SinFecha','Storm'),
  // Ya gastó el tope entero.
  persona('Fabio Agotado','Storm'),
  // Gastó una parte.
  persona('Gina Parcial','Storm'),
  // Nivel que no habilita el beneficio.
  persona('Hugo Ray','Ray'),
  // Ya no está en BEON.
  persona('Ines ExBeon','Storm',{'Fecha de egreso':'2026-01-31'}),
  {id:'t1',fields:{Nombre:'TEM Uno','Rol en empresa':'TEM','Fecha de ingreso':'2019-01-01'}},
];
const HISTORIAL=[
  cambio('Ana Thunder','Thunder',haceMeses(18)),
  cambio('Bruno Storm','Storm',haceMeses(9)),
  cambio('Carla Espera','Thunder',haceMeses(3)),
  cambio('Diego Espera','Storm',haceMeses(2)),
  cambio('Fabio Agotado','Storm',haceMeses(12)),
  cambio('Gina Parcial','Storm',haceMeses(12)),
  cambio('Ines ExBeon','Storm',haceMeses(24)),
];
const BENEFICIOS=[
  {id:'bHW',fields:{Beneficio:'Hardware Bonus',Valor:500,Categoría:'Bienestar',
    Grupo:'Engineers',Estado:'Activo',Descripción:'Tope único para equipamiento'}},
];
const ASIGNADOS=[
  {id:'a1',fields:{Persona:'Fabio Agotado',Beneficio:'Hardware Bonus',Monto:300,Estado:'Activo','Fecha activación':haceMeses(6)}},
  {id:'a2',fields:{Persona:'Fabio Agotado',Beneficio:'Hardware Bonus',Monto:200,Estado:'Activo','Fecha activación':haceMeses(2)}},
  {id:'a3',fields:{Persona:'Gina Parcial',Beneficio:'Hardware Bonus',Monto:120,Estado:'Activo','Fecha activación':haceMeses(4)}},
];
const T={Personas:PERSONAS,Beneficios:BENEFICIOS,'Beneficios Asignados':ASIGNADOS,
  'Historial Loyalty':HISTORIAL,'Presupuesto Loyalty':[],Proyectos:[],Checklist:[],
  Capacitaciones:[],'Ambassador Week':[],'Off Sites':[],'Get Together':[],
  'Asistencia a Actividades':[],'Meet our Teams':[],Tareas:[],Eventos:[],
  'Eventos Feedback':[]};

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
    await esperar(700);

    // El modal del beneficio, como lo abre un click en su tarjeta del catálogo.
    // Abre filtrado en "ya aplican", así que se pide "Todas" para ver a todos.
    abrirBenefDetalleModal('bHW','Engineers');
    await esperar(300);
    filtrarPanoramaHardware('todos');
    await esperar(300);
    const body=document.getElementById('benef-detalle-body');
    // innerText y no textContent: el "desde ..." es un bloque debajo del chip
    // de nivel, y textContent los pega sin separación ("Thunderdesde 16 de…").
    const lim=e=>((e?.innerText)||(e?.textContent)||'').replace(/\s+/g,' ').trim();
    // El contenido pasó de bloques apilados a una tabla con una fila por
    // persona: el grupo ahora es el chip de la columna "Situación". Se agrupa
    // por ese chip para seguir verificando lo mismo.
    const bloques={};
    [...body.querySelectorAll('.pn-tabla tbody tr')].forEach(tr=>{
      const situacion=lim(tr.children[2]);
      (bloques[situacion]=bloques[situacion]||[]).push(lim(tr));
    });
    // Los conteos de cada grupo ahora viven en las tarjetas de arriba.
    const tarjetas=[...body.querySelectorAll('.pn-tj')].map(lim);
    const texto=lim(body)+' '+tarjetas.join(' ');
    cerrarBenefDetalleModal();

    // Y el aviso al asignárselo a quien ya agotó el tope.
    abrirAsignarBeneficioPara('Fabio Agotado');
    await esperar(400);
    const selBenef=document.getElementById('f-ba-beneficio');
    if(selBenef){ selBenef.value='Hardware Bonus'; selBenef.dispatchEvent(new Event('change')); }
    await esperar(300);
    const avisoAgotado=(document.getElementById('f-ba-ya-tiene')?.textContent||'').replace(/\s+/g,' ').trim();
    closeModal();
    await esperar(200);

    // Contraste: alguien que no tiene nada no debería ver ese cartel.
    abrirAsignarBeneficioPara('Ana Thunder');
    await esperar(400);
    const sel2=document.getElementById('f-ba-beneficio');
    if(sel2){ sel2.value='Hardware Bonus'; sel2.dispatchEvent(new Event('change')); }
    await esperar(300);
    const avisoLimpio=document.getElementById('f-ba-ya-tiene');
    const hayAvisoLimpio=avisoLimpio&&avisoLimpio.style.display!=='none'&&(avisoLimpio.textContent||'').trim();

    return {texto,bloques,tarjetas,avisoAgotado,hayAvisoLimpio:!!hayAvisoLimpio};
  });

  console.log('── Tarjetas ──\n   '+r.tarjetas.join(' | '));
  console.log('── Filas por situación ──');
  Object.entries(r.bloques).forEach(([t,filas])=>{
    console.log('   '+t);
    filas.forEach(f=>console.log('      · '+f));
  });
  console.log('\n── Aviso al asignárselo a quien agotó el tope ──\n   '+(r.avisoAgotado||'(ninguno)'));
  console.log('── ¿Aparece ese aviso con alguien sin nada? ──  '+(r.hayAvisoLimpio?'sí':'no'));
  await browser.close();

  const fallas=[];
  const bloque=re=>Object.entries(r.bloques).find(([t])=>re.test(t));
  const filasDe=re=>(bloque(re)||[null,[]])[1];
  const en=(re,nombre)=>filasDe(re).some(f=>f.includes(nombre));

  // 1 · La regla se explica en el propio modal
  if(!/Thunder: 12 meses/.test(r.texto)||!/Storm: 6 meses/.test(r.texto))
    fallas.push('el modal no explica la regla de habilitación');

  // 2 · Quiénes ya aplican, con desde cuándo
  const aplican=bloque(/Ya aplica/);
  if(!aplican) fallas.push('no está el grupo de los que ya aplican');
  if(!en(/Ya aplica/,'Ana Thunder')) fallas.push('Thunder con 18 meses no figura como que aplica');
  if(!en(/Ya aplica/,'Bruno Storm')) fallas.push('Storm con 9 meses no figura como que aplica');
  if(!r.tarjetas.some(t=>/^2\s*Ya aplican$/.test(t)))
    fallas.push('la tarjeta de los que aplican no cuenta 2: '+r.tarjetas.join(' | '));
  if(!filasDe(/Ya aplica/).some(f=>/Thunder desde \d/.test(f)))
    fallas.push('no dice desde cuándo está en el nivel: '+filasDe(/Ya aplica/).join(' | '));

  // 3 · Los que todavía no, con cuánto falta
  if(!en(/Por cumplir/,'Carla Espera')) fallas.push('Thunder con 3 meses no figura como que todavía no');
  if(!en(/Por cumplir/,'Diego Espera')) fallas.push('Storm con 2 meses no figura como que todavía no');
  if(!filasDe(/Por cumplir/).every(f=>/\d+ de \d+ meses/.test(f)))
    fallas.push('no dice cuánto lleva de lo que se pide: '+filasDe(/Por cumplir/).join(' | '));
  if(!filasDe(/Por cumplir/).every(f=>/aplica el \d+ de \w+ de 20\d\d/.test(f)))
    fallas.push('no dice en qué fecha aplica: '+filasDe(/Por cumplir/).join(' | '));

  // 4 · El que no tiene fecha de cambio va aparte, no se lo da por cumplido
  if(!en(/Falta el dato/,'Elena SinFecha')) fallas.push('quien no tiene registro de nivel no se lista aparte');
  if(en(/Ya aplica/,'Elena SinFecha')) fallas.push('se da por cumplido a alguien sin fecha registrada');

  // 5 · El tope
  if(!en(/Agotó el tope/,'Fabio Agotado')) fallas.push('quien gastó 300+200=500 no figura como agotado');
  if(!filasDe(/Agotó el tope/).some(f=>/no corresponde darle más/i.test(f)))
    fallas.push('no se dice que no corresponde darle más');
  if(!en(/Le queda saldo/,'Gina Parcial')) fallas.push('quien gastó una parte no figura con saldo');
  if(!filasDe(/Le queda saldo/).some(f=>/\$380/.test(f)))
    fallas.push('no dice cuánto saldo le queda (500-120): '+filasDe(/Le queda saldo/).join(' | '));

  // 6 · Y no se cuela quien no corresponde
  if(/Hugo Ray/.test(r.texto)) fallas.push('se coló alguien de un nivel que no habilita el beneficio');
  if(/Ines ExBeon/.test(r.texto)) fallas.push('se coló alguien que ya dejó BEON');

  // 7 · El aviso al asignar
  if(!/agotó el tope/.test(r.avisoAgotado)) fallas.push('al asignárselo a quien agotó el tope no se avisa: '+r.avisoAgotado);
  if(!/\$500 de \$500/.test(r.avisoAgotado)) fallas.push('el aviso no dice cuánto usó de cuánto: '+r.avisoAgotado);
  if(r.hayAvisoLimpio) fallas.push('aparece el aviso de tope con alguien que no tiene ninguna compra');

  console.log(fallas.length?'\n❌ '+fallas.join('\n❌ ')
    :'\n✅ El modal dice quién ya aplica, quién todavía no, a quién hay que mirar a mano y quién agotó el tope');
  process.exit(fallas.length?1:0);
})();
