// Reminders de Glassdoor ("Sincronizar Glassdoor" abajo) viven en la tabla
// Eventos (Tipo="Glassdoor") — esta pestaña es exclusiva de Glassdoor.
async function loadReviews(){
  // Ancla al mediodía (no medianoche) para que coincida con el T12:00:00 con el
  // que se parsean las fechas de los eventos — si no, un evento de hoy queda a
  // 12hs de diferencia y Math.round() lo redondea a "en 1 día" en vez de "Hoy".
  const hoy=new Date();hoy.setHours(12,0,0,0);

  const d=await atGet('Eventos','&sort[0][field]=Fecha&sort[0][direction]=asc');
  const allRecs=d.records||[];

  // Solo Engineers activos — cruzar con cachePersonasRaw. Alguien que ya
  // egresó no tiene que seguir apareciendo como pendiente de Glassdoor (el
  // offboarding ya se encarga de eso, no hace falta borrar el reminder a mano).
  // Si todavía no hay Personas cargadas no se filtra nada: más vale mostrar de
  // más que esconder reminders por un cache a medio llenar.
  const hayEngineers=cachePersonasRaw.some(p=>esEngineerActivoGD(p));
  // Todos los reminders de Glassdoor, sin filtrar por persona. La lista de la
  // pestaña muestra solo los de Engineers activos, pero el aviso de nombres
  // desparejos necesita ver también los que no resuelven contra ninguna ficha
  // —que son justamente los que hay que mirar—, y ésos no entran a gdRecs.
  cacheGDTodos=allRecs.filter(r=>r.fields.Tipo==='Glassdoor');
  const gdRecs=cacheGDTodos.filter(r=>{
    const nombre=nombreDeEventoGD(r.fields);
    if(!nombre||!hayEngineers) return true;
    return esEngineerActivoGD(personaPorNombre(nombre));
  });
  cacheGDRecs=gdRecs;

  // Métricas
  const pendientes=gdRecs.filter(r=>!['Completado','Solicitada','No aplica'].includes(r.fields.Estado));
  document.getElementById('rv-gd-pend').textContent=pendientes.length;
  document.getElementById('rv-badge-gd').textContent=`${gdRecs.length} engineers`;

  // Próxima a solicitar
  const proximasOrd=pendientes.slice().sort((a,b)=>(a.fields.Fecha||'').localeCompare(b.fields.Fecha||''));
  const proxima=proximasOrd[0];
  if(proxima){
    const nombre=nombreDeEventoGD(proxima.fields);
    const dias=proxima.fields.Fecha?Math.round((new Date(proxima.fields.Fecha+'T12:00:00')-hoy)/86400000):null;
    document.getElementById('rv-gd-prox').textContent=nombre;
    document.getElementById('rv-gd-prox-dias').textContent=dias===0?'¡Hoy!':dias===1?'Mañana':dias!==null?`en ${dias} días`:'sin fecha';
  } else {
    document.getElementById('rv-gd-prox').textContent='—';
    document.getElementById('rv-gd-prox-dias').textContent='al día';
  }

  // Card de Inicio
  document.getElementById('sc-glassdoor').textContent=pendientes.length;
  const listEl=document.getElementById('sc-list-glassdoor');
  const moreEl=document.getElementById('sc-more-glassdoor');
  listEl.innerHTML=proximasOrd.slice(0,5).map(r=>{
    const nombre=nombreDeEventoGD(r.fields)||r.fields.Evento||'—';
    return `<div class="sc-list-item">${avH(nombre)}<span class="sc-list-item-name">${nombre}</span></div>`;
  }).join('');
  moreEl.style.display=pendientes.length>5?'flex':'none';

  poblarGDManagers();
  filtrarGD();
  renderAvisoNombresGD();
}

// ─── Sincronización / limpieza de reminders de Glassdoor ─────────────────────
async function sincronizarGlassdoor(){
  const btn=document.getElementById('btn-sync-reminders');
  btn.disabled=true;btn.innerHTML='<i class="ti ti-loader"></i> Sincronizando...';

  const [personasData,eventosData]=await Promise.all([
    atGet('Personas','&sort[0][field]=Nombre&sort[0][direction]=asc').catch(()=>({records:[]})),
    atGet('Eventos').catch(()=>({records:[]}))
  ]);

  const personas=personasData.records||[];
  const eventosExistentes=eventosData.records||[];

  let creados=0,omitidos=0,sinFecha=0,noAplica=0;

  for(const p of personas){
    const f=p.fields;
    const nombre=(f.Nombre||'').trim();
    if(!nombre){omitidos++;continue;}

    const rol=(f['Rol en empresa']||'').trim();
    if(rol!=='Engineer'){noAplica++;continue;}

    const fechaIngreso=f['Fecha de ingreso']||'';

    const eventosPer=eventosExistentes.filter(e=>(e.fields.Evento||'').includes(nombre));
    const tieneGlass=eventosPer.some(e=>(e.fields.Evento||'').toLowerCase().includes('glassdoor'));

    if(fechaIngreso){
      const ing=new Date(fechaIngreso+'T12:00:00');
      const hoy=new Date();

      if(!tieneGlass){
        const gdDate=new Date(ing);gdDate.setMonth(gdDate.getMonth()+4);
        if(gdDate>=hoy){
          try{
            const fechaGd=gdDate.toISOString().split('T')[0];
            await atPost('Eventos',{Evento:`📝 Review Glassdoor — ${nombre}`,Tipo:'Glassdoor',Fecha:fechaGd,Estado:'Pendiente'});
            creados++;
            sendSlack(`📝 *Reminder de Glassdoor creado*\n${nombre} — a solicitar el ${fmt(fechaGd)}`);
          }catch(e){console.error('GD error',nombre,e.message);}
        } else { omitidos++; }
      } else { omitidos++; }
    } else { sinFecha++; }
  }

  btn.disabled=false;btn.innerHTML='<i class="ti ti-refresh"></i> Sincronizar Glassdoor';
  const msg=`✅ Glassdoor sincronizado: ${creados} reminders creados, ${omitidos} ya existían o ya vencieron${sinFecha?' · '+sinFecha+' sin fecha de ingreso':''}${noAplica?' · '+noAplica+' omitidos (no son Engineers)':''}`;
  // El chequeo de nombres va DESPUÉS de recargar, para mirar lo que acaba de
  // quedar en la base (incluidos los reminders recién creados). Y va en el
  // mismo toast, no en uno aparte: el toast es un solo elemento, así que un
  // segundo mensaje pisaría al primero y se perdería el resultado del sync.
  await loadReviews();
  const faltante=hayNombresPendientesGD();
  toast(`${msg} · ${textoChequeoNombresGD(cacheGDTodos.length,desajustesDeNombreGD(cacheGDTodos),eventosGDSinFicha(cacheGDTodos))}`,faltante);
}

async function limpiarGlassdoorCoreTeam(){
  const btn=document.getElementById('btn-clean-reminders');
  btn.disabled=true;btn.innerHTML='<i class="ti ti-loader"></i> Limpiando...';

  const [dEventos,dPersonas]=await Promise.all([
    atGet('Eventos','&filterByFormula=FIND("glassdoor",LOWER({Evento}))').catch(()=>({records:[]})),
    atGet('Personas').catch(()=>({records:[]}))
  ]);

  // Este botón BORRA registros, así que el cruce por nombre tiene que ser el
  // mismo de toda la pestaña: con la comparación exacta anterior, un acento de
  // diferencia entre el título del evento y la ficha ("Jesus"/"Jesús") daba
  // "no es Engineer" y se llevaba puesto el reminder de un engineer.
  const engineers=new Set(
    (dPersonas.records||[])
      .filter(p=>(p.fields['Rol en empresa']||'').trim()==='Engineer')
      .map(p=>normalizarNombre(p.fields.Nombre))
      .filter(Boolean)
  );

  const aEliminar=(dEventos.records||[]).filter(r=>{
    const nombre=normalizarNombre(nombreDeEventoGD(r.fields));
    return nombre&&!engineers.has(nombre);
  });

  if(!aEliminar.length){
    toast('✅ No hay reminders de Glassdoor para Core Team — todo limpio.');
    btn.disabled=false;btn.innerHTML='<i class="ti ti-trash"></i> Limpiar Core Team';
    return;
  }

  const confirmado=confirm(`Se van a eliminar ${aEliminar.length} reminder${aEliminar.length!==1?'s':''} de Glassdoor de personas que no son Engineers. ¿Continuar?`);
  if(!confirmado){
    btn.disabled=false;btn.innerHTML='<i class="ti ti-trash"></i> Limpiar Core Team';
    return;
  }

  let eliminados=0;
  for(const r of aEliminar){
    try{
      await atDelete('Eventos',r.id);
      eliminados++;
    }catch(e){console.error('Error eliminando reminder:',r.id,e.message);}
  }

  btn.disabled=false;btn.innerHTML='<i class="ti ti-trash"></i> Limpiar Core Team';
  toast(`✅ ${eliminados} reminder${eliminados!==1?'s':''} de Core Team eliminados.`);
  await loadReviews();
}

// El Evento de Glassdoor no guarda a la persona: la lleva escrita en el título
// ("Glassdoor Review — Fulano") y hay que cruzarla contra Personas por nombre.
//
// Ese cruce se hacía con una comparación exacta (`Nombre.trim()===nombre`) y
// quedándose con la PRIMERA ficha que apareciera. Las dos cosas fallaban:
//
//  · con un acento de diferencia entre el título del evento y la ficha
//    ("Jesus"/"Jesús") no encontraba a nadie, y el reminder desaparecía de la
//    pestaña entero — no es que mostrara el dato mal, es que el engineer no
//    figuraba en la lista ni en el contador;
//  · con dos fichas de la misma persona (la de siempre: cambió de correo y se
//    le cargó una nueva) tomaba la vieja, así que al cambiarle el TEM en la
//    ficha vigente Glassdoor seguía mostrando el TEM anterior.
//
// personaPorNombre() resuelve las dos: compara con el nombre normalizado y,
// cuando hay varias fichas, se queda con la que está en el equipo hoy. Es el
// mismo criterio que usan Beneficios, la card de la persona y Ex BEONers.
function nombreDeEventoGD(f){
  return (f?.Evento||'').replace(/.*—\s*/,'').trim();
}
function personaDeEventoGD(f){
  return personaPorNombre(nombreDeEventoGD(f));
}
function esEngineerActivoGD(p){
  return !!p&&!yaEgreso(p)&&(p.fields?.['Rol en empresa']||'').trim()==='Engineer';
}
function managerDeEventoGD(f){
  return personaDeEventoGD(f)?.fields?.Manager||'';
}

// ─── EMPAREJAR LOS NOMBRES DE LOS EVENTOS CON LAS FICHAS ─────────────────────
// El Hub ya resuelve bien aunque el título del evento esté escrito distinto de
// la ficha ("Jesus"/"Jesús"), pero el dato guardado en Airtable sigue
// desparejo: quien mire la tabla Eventos a mano ve un nombre que no existe en
// Personas. Esto empareja lo guardado, sin cambiar nada de cómo se muestra.
//
// Son dos situaciones distintas y NO se tratan igual:
//
//  · el nombre resuelve a una ficha pero está escrito distinto → se puede
//    reescribir solo, porque sabemos de quién se trata;
//  · el nombre no resuelve a ninguna ficha → no se toca. Puede ser alguien que
//    ya no está, un nombre mal tipeado o una persona que nunca se cargó, y
//    adivinar acá sería pegarle el reminder a la persona equivocada. Se listan
//    para que los mire una persona.

// Reescribe el título conservando todo lo de antes del guión (el emoji y el
// "Review Glassdoor —"), que cambia según cuándo se creó el reminder.
function tituloGDConNombre(titulo,nombre){
  const t=String(titulo||'');
  const i=t.lastIndexOf('—');
  return i===-1?t:t.slice(0,i+1)+' '+String(nombre||'').trim();
}

// Los que se pueden emparejar solos.
function desajustesDeNombreGD(eventos){
  return (eventos||[]).map(r=>{
    const f=r?.fields||{};
    if(f.Tipo!=='Glassdoor') return null;
    const titulo=f.Evento||'';
    const enEvento=nombreDeEventoGD(f);
    // Sin guión no hay prefijo que conservar: el título entero sería el
    // nombre, y reescribirlo le cambiaría el formato al registro.
    if(!enEvento||!titulo.includes('—')) return null;
    const persona=personaPorNombre(enEvento);
    const enFicha=(persona?.fields?.Nombre||'').trim();
    if(!enFicha||enFicha===enEvento) return null;
    return {id:r.id,titulo,enEvento,enFicha,tituloNuevo:tituloGDConNombre(titulo,enFicha)};
  }).filter(Boolean);
}

// Los que hay que mirar a mano.
function eventosGDSinFicha(eventos){
  return (eventos||[]).map(r=>{
    const f=r?.fields||{};
    if(f.Tipo!=='Glassdoor') return null;
    const nombre=nombreDeEventoGD(f);
    if(!nombre||personaPorNombre(nombre)) return null;
    return {id:r.id,titulo:f.Evento||'',nombre};
  }).filter(Boolean);
}

// ¿Queda algo de nombres por resolver?
function hayNombresPendientesGD(){
  return !!(desajustesDeNombreGD(cacheGDTodos).length||eventosGDSinFicha(cacheGDTodos).length);
}

// El aviso de arriba de la tabla aparece solo cuando hay algo, así que cuando
// está todo bien no queda ninguna señal: no se distingue "está todo en orden"
// de "esto no anda". Por eso "Sincronizar Glassdoor" —que es el botón que ya
// se usa para poner la pestaña al día— dice siempre cómo quedaron los nombres,
// haya o no haya algo que corregir.
function textoChequeoNombresGD(total,desajustes,sinFicha){
  if(!total) return 'todavía no hay reminders de Glassdoor cargados';
  if(!desajustes.length&&!sinFicha.length)
    return `nombres al día: ${total===1?'el único reminder coincide':`los ${total} reminders coinciden`} con su ficha`;
  const partes=[];
  if(desajustes.length) partes.push(`${desajustes.length} con el nombre escrito distinto que la ficha`);
  if(sinFicha.length) partes.push(`${sinFicha.length} sin ficha en Personas (${sinFicha.slice(0,3).map(e=>e.nombre).join(', ')}${sinFicha.length>3?'…':''})`);
  return `⚠️ nombres: ${partes.join(' y ')} — mirá el aviso arriba de la tabla`;
}

// El texto del aviso. Aparte del render para poder probarlo sin DOM: lo que
// dice el cartel y lo que después hace el botón tienen que coincidir.
function textoAvisoNombresGD(desajustes,sinFicha){
  const partes=[];
  if(desajustes.length){
    const n=desajustes.length;
    partes.push(`<b>${n} reminder${n!==1?'s':''}</b> ${n!==1?'tienen':'tiene'} el nombre escrito distinto que la ficha de la persona (por ejemplo, <b>${escaparHtml(desajustes[0].enEvento)}</b> en vez de <b>${escaparHtml(desajustes[0].enFicha)}</b>). El Hub ya los resuelve bien; lo que queda desparejo es el dato guardado en Airtable.`);
  }
  if(sinFicha.length){
    const n=sinFicha.length;
    partes.push(`<b>${n} reminder${n!==1?'s':''}</b> ${n!==1?'no corresponden':'no corresponde'} a ninguna ficha de Personas (${sinFicha.slice(0,3).map(e=>escaparHtml(e.nombre)).join(', ')}${n>3?` y ${n-3} más`:''}). Ésos no se tocan: puede ser alguien que ya no está o un nombre mal cargado, y hay que mirarlos a mano.`);
  }
  return partes.join(' ');
}

function renderAvisoNombresGD(){
  const cont=document.getElementById('gd-aviso-nombres');
  if(!cont) return;
  const desajustes=desajustesDeNombreGD(cacheGDTodos);
  const sinFicha=eventosGDSinFicha(cacheGDTodos);
  if(!desajustes.length&&!sinFicha.length){ cont.innerHTML=''; return; }
  // El botón solo para quien puede escribir: el servidor igual rechaza el
  // PATCH, pero ofrecer una acción que va a fallar no ayuda a nadie.
  const boton=desajustes.length&&typeof puedeEscribir==='function'&&puedeEscribir()
    ?`<button id="btn-emparejar-nombres" onclick="emparejarNombresGD()" style="background:none;border:none;padding:0;margin-left:4px;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer">Emparejarlos</button>`
    :'';
  cont.innerHTML=`<div style="display:flex;gap:8px;align-items:flex-start;margin:0 0 10px;padding:10px 12px;border-radius:10px;background:var(--chip-amber-bg);color:var(--chip-amber-text);font-size:12px;line-height:1.5">
    <i class="ti ti-user-question" style="font-size:15px;flex-shrink:0;margin-top:1px"></i>
    <span>${textoAvisoNombresGD(desajustes,sinFicha)}${boton}</span>
  </div>`;
}

// Lo que el cartel de confirmación le muestra a la persona antes de escribir.
function confirmacionEmparejarGD(desajustes){
  const muestra=desajustes.slice(0,8).map(d=>`  ${d.enEvento}  →  ${d.enFicha}`).join('\n');
  const resto=desajustes.length>8?`\n  …y ${desajustes.length-8} más`:'';
  return `Se va a reescribir el nombre de ${desajustes.length} reminder${desajustes.length!==1?'s':''} de Glassdoor para que coincida con la ficha de cada persona:\n\n${muestra}${resto}\n\nNo cambia ninguna fecha ni ningún estado: solo el nombre del título.`;
}

async function emparejarNombresGD(){
  const desajustes=desajustesDeNombreGD(cacheGDTodos);
  if(!desajustes.length){ toast('No hay nombres para emparejar.'); return; }
  if(!confirm(confirmacionEmparejarGD(desajustes))) return;

  const btn=document.getElementById('btn-emparejar-nombres');
  if(btn){ btn.disabled=true; btn.textContent='Emparejando…'; }

  let hechos=0;
  const fallados=[];
  for(const d of desajustes){
    try{
      await atPatch(`Eventos/${d.id}`,{Evento:d.tituloNuevo});
      hechos++;
    }catch(e){
      fallados.push(d.enEvento);
      console.error('Error emparejando el nombre del reminder:',d.id,e.message);
    }
  }

  // Nunca decir "listo" si alguno no se pudo: el que lo lee tiene que saber
  // que quedó trabajo sin hacer.
  if(fallados.length) toast(`⚠️ ${hechos} emparejado${hechos!==1?'s':''}, ${fallados.length} sin poder: ${fallados.slice(0,3).join(', ')}`,true);
  else toast(`✅ ${hechos} nombre${hechos!==1?'s':''} emparejado${hechos!==1?'s':''} con la ficha.`);

  await loadReviews();
}
function poblarGDManagers(){
  const sel=document.getElementById('gd-manager');
  if(!sel) return;
  const actual=sel.value;
  const managers=[...new Set(cacheGDRecs.map(r=>managerDeEventoGD(r.fields)).filter(Boolean))].sort();
  sel.innerHTML='<option value="">Todos los managers</option>'+managers.map(m=>`<option value="${m}"${m===actual?' selected':''}>${m}</option>`).join('');
}
function filtrarGD(){
  const q=(document.getElementById('gd-search')?.value||'').toLowerCase();
  const estadoFil=document.getElementById('gd-estado')?.value||'';
  const managerFil=document.getElementById('gd-manager')?.value||'';
  const hoy=new Date();hoy.setHours(0,0,0,0);
  const filtrados=cacheGDRecs.filter(r=>{
    const nombre=(r.fields.Evento||'').toLowerCase();
    const estado=(r.fields.Estado||'Pendiente').toLowerCase();
    const matchQ=!q||nombre.includes(q);
    const matchE=!estadoFil||(estadoFil==='pendiente'&&estado!=='completado'&&estado!=='no aplica')||(estadoFil==='solicitada'&&estado==='completado')||(estadoFil==='no-aplica'&&estado==='no aplica');
    const matchM=!managerFil||managerDeEventoGD(r.fields)===managerFil;
    return matchQ&&matchE&&matchM;
  }).sort((a,b)=>(a.fields.Fecha||'').localeCompare(b.fields.Fecha||''));
  const tb=document.getElementById('tbody-glassdoor');
  if(!tb) return;
  const hoy2=new Date();hoy2.setHours(12,0,0,0); // ver comentario en loadReviews()
  tb.innerHTML=filtrados.map((r)=>{
    const f=r.fields;
    const nombre=nombreDeEventoGD(f)||f.Evento||'—';
    const solicitada=f.Estado==='Completado'||f.Estado==='Solicitada';
    const noAplica=f.Estado==='No aplica';
    const diasRestantes=f.Fecha?Math.round((new Date(f.Fecha+'T12:00:00')-hoy2)/86400000):null;
    let diasStr='';
    if(!solicitada&&!noAplica&&diasRestantes!==null){
      if(diasRestantes<0) diasStr='<span class="gd-due-pill gd-due-critical"> · vencida</span>';
      else if(diasRestantes===0) diasStr='<span class="gd-due-pill gd-due-critical" style="font-weight:700"> · Hoy</span>';
      else if(diasRestantes<=30) diasStr=`<span class="gd-due-pill"> · en ${diasRestantes}d</span>`;
    }
    const fechaSol=f['Fecha solicitada']||f['fecha_solicitada']||f['FechaSolicitada']||'';
    // La fecha sugerida se puede reprogramar siempre (incluso ya solicitada o
    // marcada "No aplica"), para poder corregir un error de carga.
    const fechaCell=`<div class="gd-fecha-cell" onclick="event.stopPropagation()"><input type="date" class="gd-date" value="${f.Fecha||''}" onchange="cambiarFechaGD('${r.id}',this.value)">${diasStr}</div>`;
    const estadoCell=noAplica
      ?'<div><span class="badge badge-red"><span class="gd-dot"></span>No aplica</span></div>'
      :`<div><span class="badge ${solicitada?'badge-green':'badge-amber'}"><span class="gd-dot"></span>${solicitada?'Solicitada':'Pendiente'}</span></div>`;
    let acciones='';
    if(noAplica){
      acciones=`<button class="gd-btn-revert" onclick="revertirGDNoAplica('${r.id}')">Revertir</button>`;
    } else if(solicitada){
      acciones=`<button class="gd-btn-revert" onclick="revertirGDSolicitada('${r.id}')" title="Volver a Pendiente y borrar la fecha en que se marcó como solicitada">Revertir a Pendiente</button>`;
    } else {
      acciones=`<button class="gd-btn-solicitada" onclick="marcarGDSolicitada('${r.id}')">Solicitada</button>
      <button class="gd-btn-noaplica" onclick="marcarGDNoAplica('${r.id}')" title="Se va de la empresa u otro motivo por el que no corresponde pedirla">No aplica</button>`;
    }
    return`<div class="gd-row" style="opacity:${solicitada||noAplica?'0.65':'1'}" onclick="openGDModal('${r.id}')">
      <div class="gd-persona-cell">${avH(nombre)}<span class="gd-name">${nombre}</span></div>
      ${fechaCell}
      ${estadoCell}
      <div class="gd-req-date" style="color:${fechaSol?'var(--text)':'var(--text3)'};font-weight:${fechaSol?'600':'400'}">${fechaSol?fmt(fechaSol):'—'}</div>
      <div class="gd-acciones" onclick="event.stopPropagation()">${acciones}</div>
    </div>`;
  }).join('')||'<div class="gd-empty"><div class="gd-empty-icon"><i class="ti ti-search-off"></i></div><div class="gd-empty-title">Sin resultados</div><div class="gd-empty-sub">Ajustá la búsqueda o los filtros</div></div>';
}


function openGDModal(id){
  const rec=cacheGDRecs.find(r=>r.id===id);
  if(!rec) return;
  gdModalId=id;
  const f=rec.fields;
  const nombre=nombreDeEventoGD(f);

  // Ficha de la persona — por nombre normalizado y, si tiene más de una, la
  // que está vigente (ver el comentario de personaDeEventoGD).
  const pf=personaDeEventoGD(f)?.fields||{};

  document.getElementById('gd-modal-nombre').textContent=nombre;

  // Info de la persona
  let bodyHtml='';
  bodyHtml+=`<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:4px">`;
  bodyHtml+=`<div><div style="font-size:11px;font-weight:600;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">Proyecto</div><div style="font-size:13px">${pf.Proyecto||'—'}</div></div>`;
  bodyHtml+=`<div><div style="font-size:11px;font-weight:600;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">Ingreso</div><div style="font-size:13px">${fmt(pf['Fecha de ingreso'])||'—'}</div></div>`;
  bodyHtml+=`<div><div style="font-size:11px;font-weight:600;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">TEM / Manager</div><div style="font-size:13px">${pf.Manager||'—'}</div></div>`;
  bodyHtml+=`<div><div style="font-size:11px;font-weight:600;color:var(--text3);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">Fecha a solicitar</div><div style="font-size:13px;font-weight:600;color:var(--blue)">${fmt(f.Fecha)||'—'}</div></div>`;
  bodyHtml+=`</div>`;
  document.getElementById('gd-modal-body').innerHTML=bodyHtml;

  // Fecha solicitada actual
  const fechaSol=f['Fecha solicitada']||'';
  const inputFecha=document.getElementById('gd-modal-fecha');
  inputFecha.value=fechaSol||'';
  const labelFecha=document.getElementById('gd-modal-fecha-actual');
  labelFecha.textContent=fechaSol?`Ya registrada: ${fmt(fechaSol)}`:'';

  document.getElementById('gd-modal-overlay').style.display='flex';
}

function closeGDModal(){
  document.getElementById('gd-modal-overlay').style.display='none';
  gdModalId=null;
}

// ─── AVISO A SLACK AL SOLICITAR LA REVIEW ────────────────────────────────────
// Marcar una review como solicitada se puede hacer de dos formas —el botón de
// la fila, que usa la fecha de hoy, y el modal, donde se elige la fecha—, así
// que el aviso vive en un solo lugar: si cada camino armara el suyo,
// terminarían diciendo cosas distintas sobre el mismo hecho.
//
// Va a su propio canal ("glassdoor"), que se configura con la variable
// SLACK_WEBHOOK_GLASSDOOR en Vercel. Sin esa variable el mensaje no se pierde:
// cae en el canal general con un aviso que dice qué falta configurar.

// El texto del mensaje. Aparte del envío para poder probarlo sin red.
function textoSlackGlassdoorSolicitada(fields,fechaSolicitada){
  const nombre=nombreDeEventoGD(fields)||'Alguien';
  const tem=managerDeEventoGD(fields);
  const prevista=fields?.Fecha||'';
  const lineas=[`📝 *Glassdoor review solicitada*`,
    `*${nombre}*${tem?` · TEM: ${tem}`:''}`];
  // La fecha prevista es el dato que dice si se pidió a tiempo o tarde, que es
  // justamente lo que el canal necesita ver de un vistazo.
  lineas.push(`Solicitada el ${fmt(fechaSolicitada)}`+
    (prevista?` · estaba prevista para el ${fmt(prevista)}`:''));
  return lineas.join('\n');
}

// El canal de Glassdoor es privado, así que NO tiene fallback: si falta la
// variable, el servidor no manda el mensaje a ningún otro lado. Pero entonces
// el aviso no salió y nadie se enteraría, así que se devuelve un texto para
// pegarle al toast de la acción — un segundo toast pisaría al primero.
async function avisarGlassdoorSolicitada(rec,fechaSolicitada){
  if(!rec) return '';
  const r=await sendSlack(textoSlackGlassdoorSolicitada(rec.fields||{},fechaSolicitada),'glassdoor');
  return r&&r.skipped&&r.motivo==='sin_webhook'
    ? ` · ⚠️ no se avisó a Slack: falta configurar ${r.variable||'el webhook del canal'} en Vercel`
    : '';
}

async function guardarFechaGD(){
  const fecha=document.getElementById('gd-modal-fecha')?.value;
  if(!fecha||!gdModalId){ toast('Ingresá una fecha',true); return; }
  try{
    await atPatch(`Eventos/${gdModalId}`,{Estado:'Completado','Fecha solicitada':fecha});
  }catch(e){
    toast(`⚠️ Error: ${e.message}`,true);
    return;
  }
  // Actualizar cache local
  const rec=cacheGDRecs.find(r=>r.id===gdModalId);
  // El aviso sale DESPUÉS de que Airtable confirmó: anunciar en Slack algo que
  // no se guardó es peor que no anunciarlo.
  const avisoSlack=await avisarGlassdoorSolicitada(rec,fecha);
  if(rec){ rec.fields.Estado='Completado'; rec.fields['Fecha solicitada']=fecha; }
  document.getElementById('gd-modal-fecha-actual').textContent=`Ya registrada: ${fmt(fecha)}`;
  toast('✅ Fecha guardada correctamente'+avisoSlack,!!avisoSlack);
  filtrarGD();
}

async function marcarGDSolicitada(id){
  const hoy=new Date().toISOString().split('T')[0];
  try{
    // Marcar como Completado en Airtable (es el estado válido para "ya gestionada")
    await atPatch(`Eventos/${id}`,{Estado:'Completado','Fecha solicitada':hoy});
  }catch(e){
    toast(`⚠️ Error: ${e.message}`,true);
    return;
  }
  // Actualizar cache local — marcar visualmente como Solicitada
  const rec=cacheGDRecs.find(r=>r.id===id);
  const avisoSlack=await avisarGlassdoorSolicitada(rec,hoy);
  if(rec){ rec.fields.Estado='Completado'; rec.fields['Fecha solicitada']=hoy; }
  toast('✅ Glassdoor review marcada como solicitada'+avisoSlack,!!avisoSlack);
  filtrarGD();
}

// Reprograma la fecha sugerida cuando el momento original no es bueno
// (ej. la persona está en medio de una entrega) — patchea directo el campo
// Fecha del reminder, sin tocar el Estado.
async function cambiarFechaGD(id,nuevaFecha){
  if(!nuevaFecha) return;
  try{
    await atPatch(`Eventos/${id}`,{Fecha:nuevaFecha});
  }catch(e){
    toast(`⚠️ Error: ${e.message}`,true);
    return;
  }
  const rec=cacheGDRecs.find(r=>r.id===id);
  if(rec) rec.fields.Fecha=nuevaFecha;
  toast('✅ Fecha actualizada');
  filtrarGD();
}

// "No aplica": para cuando avisan que no corresponde pedir la review (ej. la
// persona se va de la empresa) — saca el reminder de "pendientes" sin
// eliminarlo, y queda reversible por si la situación cambia.
async function marcarGDNoAplica(id){
  const rec=cacheGDRecs.find(r=>r.id===id);
  const nombre=rec?nombreDeEventoGD(rec.fields):'';
  if(!confirm(`¿Marcar como "No aplica" el reminder de Glassdoor de ${nombre||'esta persona'}?`)) return;
  try{
    await atPatch(`Eventos/${id}`,{Estado:'No aplica'});
  }catch(e){
    toast(`⚠️ Error: ${e.message}`,true);
    return;
  }
  if(rec) rec.fields.Estado='No aplica';
  toast('✅ Marcado como "No aplica"');
  filtrarGD();
}

async function revertirGDNoAplica(id){
  try{
    await atPatch(`Eventos/${id}`,{Estado:'Pendiente'});
  }catch(e){
    toast(`⚠️ Error: ${e.message}`,true);
    return;
  }
  const rec=cacheGDRecs.find(r=>r.id===id);
  if(rec) rec.fields.Estado='Pendiente';
  toast('✅ Reminder reactivado');
  filtrarGD();
}

// Para corregir un "Solicitada" que no correspondía (ej. quedó así por el
// auto-completado de fecha vencida, o un click de más) — vuelve a Pendiente
// y borra la Fecha solicitada, ya que no fue algo que realmente se hizo.
async function revertirGDSolicitada(id){
  if(!confirm('¿Volver a "Pendiente"? Se borra la fecha en que se había marcado como solicitada.')) return;
  try{
    await atPatch(`Eventos/${id}`,{Estado:'Pendiente','Fecha solicitada':null});
  }catch(e){
    toast(`⚠️ Error: ${e.message}`,true);
    return;
  }
  const rec=cacheGDRecs.find(r=>r.id===id);
  if(rec){ rec.fields.Estado='Pendiente'; rec.fields['Fecha solicitada']=null; }
  toast('✅ Reminder vuelto a "Pendiente"');
  filtrarGD();
}
