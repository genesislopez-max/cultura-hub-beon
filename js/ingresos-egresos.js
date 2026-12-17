
// A partir de cuántos días desde su ingreso una persona deja de estar
// "entrando". El checklist de onboarding dura dos semanas (ver calcularEtapa);
// dos meses es margen de sobra para cargar tarde a alguien que entró hace poco.
const DIAS_ONBOARDING_VIGENTE=60;

// ¿Hace rato que esta persona trabaja en BEON? Lo usan los dos lados del mismo
// problema: no inventarle una tarjeta de ingreso a quien ya está hace años, y
// no borrarle el registro cuando esa tarjeta se elimina.
// Sin Fecha de ingreso no se puede saber, y se responde que no: ese es el caso
// de un alta recién cargada a la que todavía no le pusieron la fecha.
function llevaTiempoEnBeon(fields){
  const ingreso=fields?.['Fecha de ingreso'];
  if(!ingreso) return false;
  const dias=Math.floor((new Date()-new Date(ingreso+'T12:00:00'))/86400000);
  return dias>DIAS_ONBOARDING_VIGENTE;
}

// ¿Esta persona llegó a trabajar en BEON de verdad?
//
// El borrado de un ingreso está pensado para cancelar un alta cargada por error
// —alguien que nunca entró— y por eso arrastra el registro de Personas. Pero el
// mismo botón se puede apretar sobre alguien que sí estuvo, y ahí borra un
// histórico entero sin vuelta atrás desde el Hub. Pasó: una persona con su
// offboarding completo (7/7) desapareció de Personas y quedó su tarjeta de
// Egreso huérfana, sin correo, sin país y sin último día.
//
// Tres señales inequívocas de que la persona existió: tiene fecha de egreso
// cargada, tiene una tarjeta de Egreso en Checklist, o hace rato que trabaja
// acá. Un alta cancelada no tiene ninguna de las tres.
// Se consulta a Airtable en vez de mirar un cache: el borrado es una acción
// rara y destructiva, así que una request de más no importa, y así la
// protección no depende de qué secciones del Hub estén cargadas en ese momento.
// Si la consulta falla, se asume que SÍ tiene historial: ante la duda, no
// borrar (recuperar un registro perdido cuesta mucho más que borrarlo después).
// Devuelve POR QUÉ se considera que existió, no un sí/no: ese texto va al
// cartel de confirmación, así dice qué va a pasar con esta persona en vez de un
// "si tiene historial…" que quien aprieta el botón no puede verificar.
// '' significa que no hay ninguna señal — ahí sí es un alta para cancelar.
async function motivoHistorialEnBeon(nombre,personaRec){
  const f=personaRec?.fields;
  if(f?.['Fecha de egreso']) return `Tiene fecha de egreso cargada (${fmt(f['Fecha de egreso'])}).`;
  // Hace meses (o años) que trabaja acá y nunca se fue: la tarjeta de ingreso
  // puede sobrar, pero la persona no. Sin esto, borrar una tarjeta que el Hub
  // había creado de más se llevaba puesto su registro de Personas y sus eventos.
  if(llevaTiempoEnBeon(f)) return `Trabaja en BEON desde el ${fmt(f['Fecha de ingreso'])}.`;
  // .trim(): el nombre llega del texto de la tarjeta, y un espacio de más hacía
  // que la fórmula no matcheara nada y la persona pasara por inexistente.
  const esc=(nombre||'').trim().replace(/"/g,'\\"');
  try{
    const d=await atGet('Checklist',`&filterByFormula=AND({Tipo}="Egreso",{Persona}="${esc}")`);
    return (d.records||[]).length?'Tiene un offboarding cargado en el Kanban de Egresos.':'';
  }catch(e){
    console.error('No se pudo verificar el historial de',nombre,'—',e.message);
    return 'No se pudo verificar su historial, así que por las dudas no se toca nada más.';
  }
}
async function tieneHistorialEnBeon(nombre,personaRec){
  return !!(await motivoHistorialEnBeon(nombre,personaRec));
}

// Elimina un ingreso: Checklist + Persona + Eventos relacionados.
// Si la persona tiene historial, se borra SOLO la tarjeta: ver
// tieneHistorialEnBeon() para el porqué.
async function deleteIngreso(checklistId, nombre){
  // Por nombre normalizado: el de la tarjeta y el de Personas son dos textos
  // sueltos, y si difieren en una mayúscula o un espacio la protección de abajo
  // no encontraba a la persona y la daba por inexistente.
  const buscado=normalizarNombre(nombre);
  const personaRec=(cachePersonasRaw||[]).find(p=>normalizarNombre(p.fields.Nombre)===buscado);
  const conHistorial=await tieneHistorialEnBeon(nombre,personaRec);

  // 1. Eliminar de Checklist (la tarjeta de ingreso, siempre)
  await atDelete('Checklist', checklistId).catch(()=>{});

  if(!conHistorial){
    // 2. Eliminar de Personas (buscar por nombre exacto)
    const pRecs=await atGet('Personas',`&filterByFormula={Nombre}="${nombre.replace(/"/g,'\\"')}"`).then(d=>d.records||[]).catch(()=>[]);
    await atDeleteBatch('Personas', pRecs.map(r=>r.id));

    // 3. Eliminar Eventos que contengan el nombre en el título
    const eRecs=await atGet('Eventos',`&filterByFormula=FIND("${nombre.replace(/"/g,'\\"')}",{Evento})`).then(d=>d.records||[]).catch(()=>[]);
    await atDeleteBatch('Eventos', eRecs.map(r=>r.id));
  }

  // Limpiar estado local
  delete clState[checklistId];
  delete recMeta[checklistId];

  toast(conHistorial
    ? `Se borró la tarjeta de ingreso de ${nombre}. Su registro en Personas y sus eventos NO se tocaron, porque ya tiene historial en BEON.`
    : `${nombre} eliminado ✓`);
  await loadAll();
}

// ─── PRE-LLENADO FORMULARIO COMPLETO ─────────────────────────────────────────
// Busca el ingreso HR más reciente sin Mail cargado en Personas
async function getUltimoIngresoHR(){
  try{
    // Tomar los registros de Checklist tipo Ingreso ordenados por fecha desc
    const d=await atGet('Checklist','&filterByFormula={Tipo}="Ingreso"&sort[0][field]=Fecha&sort[0][direction]=desc');
    const recs=(d.records||[]).filter(r=>r.fields.Persona);
    if(!recs.length) return null;
    // Para cada uno, ver si la persona tiene Mail vacío en Personas
    for(const r of recs){
      const nombre=(r.fields.Persona||'').trim();
      const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim().toLowerCase()===nombre.toLowerCase());
      if(persona&&!persona.fields.Mail){
        return{
          checklistId: r.id,
          nombre:      persona.fields.Nombre||nombre,
          rol:         persona.fields['Rol en empresa']||'',
          proyecto:    persona.fields.Proyecto||'',
          fecha:       persona.fields['Fecha de ingreso']||r.fields.Fecha||'',
          perfil:      r.fields.Rol||'Otro',
        };
      }
    }
    // Si todos tienen mail, devolver el más reciente igual
    const r=recs[0];
    const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim().toLowerCase()===(r.fields.Persona||'').trim().toLowerCase());
    return{
      checklistId: r.id,
      nombre:      r.fields.Persona||'',
      rol:         persona?.fields['Rol en empresa']||'',
      proyecto:    persona?.fields.Proyecto||'',
      fecha:       persona?.fields['Fecha de ingreso']||r.fields.Fecha||'',
      perfil:      r.fields.Rol||'Otro',
    };
  }catch(e){ return null; }
}

// Mapa explícito columna → id del DOM (evita bugs con caracteres especiales como í, ó)
// Selector por [data-col] (no por clase) — Ingresos usa .kanban-col, Egresos
// usa .eg-col (rediseño "Egresos Kanban.dc.html"), ambas lo tienen.
function setupDragDrop(boardId){
  const board=document.getElementById(boardId);
  if(!board)return;
  board.querySelectorAll('[data-col]').forEach(col=>{
    col.addEventListener('dragover',e=>{e.preventDefault();col.classList.add('drag-over');});
    col.addEventListener('dragleave',e=>{if(!col.contains(e.relatedTarget))col.classList.remove('drag-over');});
    col.addEventListener('drop',async e=>{
      e.preventDefault();
      col.classList.remove('drag-over');
      // FIX: capturar id ANTES de que dragend lo limpie a null
      const idToMove=dragId;
      if(!idToMove) return;
      const newCol=col.dataset.col;
      if(!newCol) return;
      try{
        await atPatch(`Checklist/${idToMove}`,{EstadoKanban:newCol});
        if(recMeta[idToMove]) recMeta[idToMove].etapa=newCol;
        toast(`Movido a "${newCol}" ✓`);
        await loadKanbans();
      }catch(err){
        toast('Error al mover: '+err.message,true);
      }
    });
  });
}
function renderCard(r,tipo){
  const f=r.fields,rol=f.Rol||'Otro';
  cacheChecklistFields[r.id]=f;
  const st=clState[r.id]||[];
  const esQA=checklistEsQA(f.Persona);
  const {comp,total,pct}=contarProgreso(tipo,rol,st,esQA);
  const rbc=rol==='Engineer'?'badge-blue':rol==='Core Team'?'badge-purple':rol==='Ambos'?'badge-amber':'badge-gray';
  const nombre=f.Persona||'—';
  // Datos en vivo desde Personas (con fallback al denormalizado en Checklist)
  // — así la tarjeta refleja ediciones posteriores sin quedar pegada al dato
  // que había cuando se creó el checklist.
  const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===nombre.trim());
  const pf=persona?.fields||{};
  const proyecto=pf.Proyecto||f.Proyecto;
  const mail=pf.Mail||f.Mail;
  const pais=pf['País']||f['País'];
  // La tarjeta de un ingreso muestra la fecha de ingreso que vive en Personas
  // (más confiable que la copia del Checklist). La de un reingreso no: ahí esa
  // fecha es la de la PRIMERA vez, y la tarjeta quedaba igual a la del paso
  // anterior. Para esas vale su propia fecha, que es cuando volvió.
  const deReingreso=tipo==='Ingreso'&&esTarjetaDeReingreso(r);
  const fechaMostrar=tipo==='Ingreso'?(deReingreso?f.Fecha:(pf['Fecha de ingreso']||f.Fecha)):f.Fecha;
  const cumple=pf['Fecha de cumpleaños'];
  const div=document.createElement('div');
  div.className='kanban-card';
  div.dataset.nombre=nombre.toLowerCase();
  div.dataset.proyecto=(proyecto||'').toLowerCase();
  div.dataset.manager=(pf.Manager||'').toLowerCase();
  // Cuántos pasos le faltan, para el filtro "Con pasos pendientes".
  div.dataset.pendientes=String(total-comp);
  div.innerHTML=`
    <div class="kc-name">${avH(nombre)}${nombre}</div>
    <div class="kc-meta">
      ${proyecto?`📁 ${proyecto}<br>`:''}
      ${mail?`✉️ ${mail}<br>`:''}
      ${pais?`🌎 ${pais}<br>`:''}
      ${fechaMostrar?`📅 ${fmt(fechaMostrar)}<br>`:''}
      ${cumple?`🎂 ${fmt(cumple)}<br>`:''}
      <span class="badge ${rbc}" style="margin-top:3px">${rol}</span>${deReingreso?`<span class="badge badge-amber" style="margin-top:3px;margin-left:4px" title="Ya había trabajado en BEON: el onboarding se hace de nuevo">Reingreso</span>`:''}
    </div>
    <div class="kc-progress">
      <div class="kc-bar"><div class="kc-bar-fill" style="width:${pct}%"></div></div>
      <span class="kc-pct">${comp}/${total}</span>
    </div>
    <div class="kc-actions">
      <button class="kc-btn-edit" title="Editar persona" onclick="event.stopPropagation();abrirEdicionPersona('${nombre.replace(/'/g,"\\'")}')">
        <i class="ti ti-pencil"></i>
      </button>
      <button class="kc-btn-del" title="Eliminar ingreso" onclick="event.stopPropagation();confirmarEliminar('${r.id}','${nombre.replace(/'/g,"\\'")}')">
        <i class="ti ti-trash"></i>
      </button>
    </div>`;
  div.onclick=e=>{if(!e.defaultPrevented)openChecklistFromKanban(r.id,nombre,tipo,rol,f.Fecha,f.EstadoKanban);};
  div.draggable=true;
  div.addEventListener('dragstart',e=>{dragId=r.id;div.classList.add('dragging');e.dataTransfer.effectAllowed='move';});
  div.addEventListener('dragend',()=>{div.classList.remove('dragging');dragId=null;});
  return div;
}

// Último día de una tarjeta de offboarding. El registro de Checklist NO lo
// tiene: su campo "Fecha" es la fecha de aviso. El último día se carga en
// Personas["Fecha de egreso"] (ver el form de offboarding en forms.js), así que
// hay que ir a buscarlo por nombre. Fallback al aviso solo si la persona no
// está en Personas — sin eso, una tarjeta suelta ordenaría como si fuera de
// 1970 y quedaría siempre al final.
function ultimoDiaDeEgreso(rec){
  const nombre=(rec.fields.Persona||'').trim();
  const persona=(cachePersonasRaw||[]).find(p=>(p.fields.Nombre||'').trim()===nombre);
  return persona?.fields['Fecha de egreso']||rec.fields.Fecha||'';
}

// Diseño "Egresos Kanban.dc.html" (claude.ai/design) — tarjeta rediseñada,
// exclusiva de Egresos (Ingresos sigue con renderCard()/.kanban-card). Misma
// fuente de datos que renderCard: Personas en vivo con fallback a lo
// denormalizado en Checklist.
function renderEgresoCard(r){
  const f=r.fields,rol=f.Rol||'Otro';
  cacheChecklistFields[r.id]=f;
  const st=clState[r.id]||[];
  const {comp,total,pct}=contarProgreso('Egreso',rol,st);
  const rbc=rol==='Engineer'?'badge-blue':rol==='Core Team'?'badge-purple':rol==='Ambos'?'badge-amber':'badge-gray';
  const nombre=f.Persona||'—';
  const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===nombre.trim());
  const pf=persona?.fields||{};
  const proyecto=pf.Proyecto||f.Proyecto;
  const mail=pf.Mail||f.Mail;
  const pais=pf['País']||f['País'];
  const completo=pct===100;
  const metaRows=[
    mail&&{icon:'ti-mail',label:'Correo',value:mail},
    pais&&{icon:'ti-world',label:'País',value:pais},
    // Son dos fechas distintas y la tarjeta mostraba la equivocada: el registro
    // de Checklist guarda en "Fecha" la fecha de AVISO, y el último día vive en
    // Personas["Fecha de egreso"] (ver el form de offboarding en forms.js). La
    // tarjeta mostraba la de aviso con el label "Fecha de salida", así que no
    // coincidía con lo cargado. Acá va solo el último día, que es el dato que
    // se busca de un vistazo; el aviso aparece al abrir la tarjeta.
    pf['Fecha de egreso']&&{icon:'ti-calendar-x',label:'Último día',value:fmt(pf['Fecha de egreso'])},
  ].filter(Boolean);
  // Sin registro en Personas la tarjeta se dibujaba a medias y en silencio: sin
  // correo, sin país y sin último día, como si esos datos no estuvieran
  // cargados. Es un estado roto —la tarjeta apunta a alguien que no existe en
  // la base— y tiene que decirlo, no disimularlo. Pasó de verdad: borrar una
  // tarjeta de Ingreso borra también a la persona, y su tarjeta de Egreso queda
  // huérfana (ver deleteIngreso).
  const sinPersona=!persona;
  const div=document.createElement('div');
  div.className='eg-card';
  div.dataset.nombre=nombre.toLowerCase();
  div.dataset.proyecto=(proyecto||'').toLowerCase();
  div.dataset.manager=(pf.Manager||'').toLowerCase();
  // Cuántos pasos le faltan, para el filtro "Con pasos pendientes".
  div.dataset.pendientes=String(total-comp);
  div.innerHTML=`
    <div class="eg-card-top">
      ${avH(nombre)}
      <div class="eg-card-info">
        <div class="eg-card-name">${nombre}</div>
        ${proyecto?`<div class="eg-card-proj"><i class="ti ti-folder"></i><span>${proyecto}</span></div>`:''}
      </div>
      <span class="badge ${rbc}">${rol}</span>
    </div>
    ${sinPersona?`<div class="eg-sin-persona"><i class="ti ti-alert-triangle"></i><span><strong>${nombre}</strong> no está en la tabla Personas — la tarjeta quedó sin sus datos. Revisá el historial de Airtable para recuperar el registro.</span></div>`:''}
    ${metaRows.length?`<div class="eg-meta">
      ${metaRows.map(m=>`<div class="eg-meta-row"><i class="ti ${m.icon}"></i><span class="eg-meta-label">${m.label}</span><span class="eg-meta-val">${m.value}</span></div>`).join('')}
    </div>`:''}
    <div class="eg-progress">
      <div class="eg-progress-top">
        <span class="eg-progress-label"><i class="ti ti-list-check"></i>Checklist de salida</span>
        <span class="eg-progress-frac" style="color:${completo?'var(--green)':'var(--blue)'}">${comp}/${total}</span>
      </div>
      <div class="eg-progress-track"><div class="eg-progress-fill" style="width:${pct}%;background:${completo?'var(--green)':'linear-gradient(90deg,var(--blue),var(--purple))'}"></div></div>
    </div>
    <div class="eg-actions">
      <button class="eg-btn-edit" title="Editar persona" onclick="event.stopPropagation();abrirEdicionPersona('${nombre.replace(/'/g,"\\'")}')"><i class="ti ti-pencil"></i></button>
      <button class="eg-btn-del" title="Eliminar offboarding" onclick="event.stopPropagation();confirmarEliminarEgreso('${r.id}','${nombre.replace(/'/g,"\\'")}')"><i class="ti ti-trash"></i></button>
    </div>`;
  div.onclick=e=>{if(!e.defaultPrevented)openChecklistFromKanban(r.id,nombre,'Egreso',rol,f.Fecha,f.EstadoKanban);};
  div.draggable=true;
  div.addEventListener('dragstart',e=>{dragId=r.id;div.classList.add('dragging');e.dataTransfer.effectAllowed='move';});
  div.addEventListener('dragend',()=>{div.classList.remove('dragging');dragId=null;});
  return div;
}

// Cargas históricas ("Cargar persona histórica" en Personas) traen la Fecha
// de egreso puesta desde que se crean pero, a propósito, nunca tienen
// registro en Checklist (ver forms.js) — por eso no aparecían en este board
// aunque ya no estén activas. Se muestran como tarjeta de solo lectura en
// "Offboarding completo" (no hay checklist que trackear ni etapa que mover):
// sin drag y con un solo botón de Editar persona, que es donde se puede
// corregir o borrar la Fecha de egreso si hizo falta cargarla por error.
function renderEgresoHistoricoCard(p){
  const f=p.fields,rol=f['Rol en empresa']||'Otro';
  const rbc=rol==='Engineer'?'badge-blue':rol==='Core Team'?'badge-purple':rol==='Ambos'?'badge-amber':'badge-gray';
  const nombre=f.Nombre||'—';
  const metaRows=[
    f.Mail&&{icon:'ti-mail',label:'Correo',value:f.Mail},
    f['País']&&{icon:'ti-world',label:'País',value:f['País']},
    f['Fecha de egreso']&&{icon:'ti-calendar-x',label:'Último día',value:fmt(f['Fecha de egreso'])},
  ].filter(Boolean);
  const div=document.createElement('div');
  div.className='eg-card';
  div.dataset.nombre=nombre.toLowerCase();
  div.dataset.proyecto=(f.Proyecto||'').toLowerCase();
  div.dataset.manager=(f.Manager||'').toLowerCase();
  div.innerHTML=`
    <div class="eg-card-top">
      ${avH(nombre)}
      <div class="eg-card-info">
        <div class="eg-card-name">${nombre}</div>
        ${f.Proyecto?`<div class="eg-card-proj"><i class="ti ti-folder"></i><span>${f.Proyecto}</span></div>`:''}
      </div>
      <span class="badge ${rbc}">${rol}</span>
    </div>
    ${metaRows.length?`<div class="eg-meta">
      ${metaRows.map(m=>`<div class="eg-meta-row"><i class="ti ${m.icon}"></i><span class="eg-meta-label">${m.label}</span><span class="eg-meta-val">${m.value}</span></div>`).join('')}
    </div>`:''}
    <div class="eg-progress">
      <div class="eg-progress-top">
        <span class="eg-progress-label"><i class="ti ti-history"></i>Carga histórica</span>
        <span class="eg-progress-frac" style="color:var(--text3)">Sin checklist</span>
      </div>
    </div>
    <div class="eg-actions">
      <button class="eg-btn-edit" title="Editar persona" onclick="event.stopPropagation();abrirEdicionPersona('${nombre.replace(/'/g,"\\'")}')"><i class="ti ti-pencil"></i></button>
    </div>`;
  div.onclick=e=>{if(!e.defaultPrevented)abrirEdicionPersona(nombre);};
  return div;
}

// Filtro por nombre/proyecto sobre las tarjetas ya renderizadas — no hace
// falta volver a pedir los datos ni re-renderizar el board, solo mostrar/
// ocultar cards vía sus data-attributes.
function filtrarKanbanChecklist(boardId,inputId,temSelectId,pendientesSelectId){
  const q=(document.getElementById(inputId)?.value||'').trim().toLowerCase();
  const tem=(temSelectId?document.getElementById(temSelectId)?.value:'')||'';
  const soloPendientes=(pendientesSelectId?document.getElementById(pendientesSelectId)?.value:'')||'';
  const board=document.getElementById(boardId);
  if(!board) return;
  // Ingresos usa .kanban-card, Egresos usa .eg-card (rediseño "Egresos
  // Kanban.dc.html") — ambas tienen los mismos data-nombre/proyecto/manager.
  board.querySelectorAll('.kanban-card, .eg-card').forEach(card=>{
    const matchQ=!q||(card.dataset.nombre||'').includes(q)||(card.dataset.proyecto||'').includes(q);
    const matchTem=!tem||(card.dataset.manager||'')===tem.toLowerCase();
    // data-pendientes lo escribe renderCard con cuántos pasos faltan. Se
    // compara contra '0' y no se parsea: una tarjeta sin el dato (por ejemplo
    // las de Egreso, que no usan este filtro) no debe desaparecer.
    const matchPend=!soloPendientes||(card.dataset.pendientes||'0')!=='0';
    card.style.display=matchQ&&matchTem&&matchPend?'':'none';
  });
  // El contador de cada columna tiene que seguir al filtro: si no, decía "4"
  // arriba de una columna con una sola tarjeta a la vista.
  board.querySelectorAll('[data-col]').forEach(col=>{
    const visibles=[...col.querySelectorAll('.kanban-card, .eg-card')].filter(c=>c.style.display!=='none').length;
    const cnt=col.querySelector('.kanban-col-count, .eg-col-count');
    if(cnt) cnt.textContent=visibles;
  });
}
function filtrarIngresos(){ filtrarKanbanChecklist('kb-ingresos','ingresos-search','ingresos-tem','ingresos-pendientes'); }
function filtrarEgresos(){ filtrarKanbanChecklist('kb-egresos','egresos-search','egresos-tem'); }

// El cartel dice qué va a pasar CON ESTA PERSONA, no las dos ramas posibles.
// Antes enumeraba las condiciones ("si tiene fecha de egreso o un offboarding
// cargado…") y quedaba en quien apretaba adivinar en cuál caía — justo cuando
// la rama equivocada borra un registro que no se recupera desde el Hub.
// El motivo se resuelve antes de abrir el cartel; para alguien que ya está hace
// rato en BEON sale del cache, sin esperar nada.
async function confirmarEliminar(checklistId, nombre){
  const buscado=normalizarNombre(nombre);
  const personaRec=(cachePersonasRaw||[]).find(p=>normalizarNombre(p.fields.Nombre)===buscado);
  const motivo=await motivoHistorialEnBeon(nombre,personaRec);
  showConfirm(
    motivo?`¿Eliminar la tarjeta de ingreso de ${nombre}?`:`¿Eliminar el ingreso de ${nombre}?`,
    motivo
      ?`Se borra solo la tarjeta del Kanban. El registro de ${nombre} en Personas, sus beneficios y sus eventos quedan intactos.\n\n${motivo}`
      :`Sirve para cancelar un alta cargada por error. Se borra la tarjeta y TAMBIÉN el registro de ${nombre} en Personas y sus reminders/eventos — eso no se puede deshacer desde el Hub.\n\nNo tiene ninguna señal de haber trabajado acá: ni fecha de egreso, ni offboarding cargado, ni antigüedad.`,
    ()=>deleteIngreso(checklistId, nombre)
  );
}

// A diferencia de un Ingreso (donde cancelar el alta significa que la
// persona nunca estuvo de verdad, así que se borra todo), cancelar un
// Offboarding es deshacer un registro de salida de alguien que sigue en la
// empresa — NO hay que borrar su Persona ni sus eventos, solo la tarjeta de
// Checklist y la Fecha de egreso que quedó cargada.
function confirmarEliminarEgreso(checklistId, nombre){
  showConfirm(
    `¿Eliminar el offboarding de ${nombre}?`,
    `Se borrará solo el registro de Checklist y se le va a quitar la Fecha de egreso a ${nombre}, que vuelve a figurar como activo. No se toca su registro en Personas ni sus eventos (cumpleaños, aniversario, etc.).`,
    ()=>deleteEgreso(checklistId, nombre)
  );
}
async function deleteEgreso(checklistId, nombre){
  await atDelete('Checklist', checklistId).catch(()=>{});

  const pRecs=await atGet('Personas',`&filterByFormula={Nombre}="${nombre.replace(/"/g,'\\"')}"`).then(d=>d.records||[]).catch(()=>[]);
  // La fecha que tenía antes de borrarla: es la que identifica los beneficios
  // que cerró el Hub por ese egreso.
  const egresoPrevio=pRecs[0]?.fields?.['Fecha de egreso']||'';
  for(const p of pRecs){
    await atPatch(`Personas/${p.id}`,{'Fecha de egreso':''}).catch(()=>{});
  }
  // Si la persona vuelve a figurar activa, sus beneficios también. Se reabren
  // solo los que cerró el Hub con esa fecha: una baja que cargó alguien a mano
  // no se toca.
  const reabiertos=await reabrirBeneficiosPorEgreso(nombre,egresoPrevio);

  delete clState[checklistId];
  delete recMeta[checklistId];

  toast(`Offboarding de ${nombre} eliminado ✓ — vuelve a figurar como activo${textoBeneficiosReabiertos(reabiertos)}`);
  await loadAll();
}

async function loadKanbans(){
  await Promise.all([loadKanbanIngresos(),loadKanbanEgresos()]);
}

// FIX PRINCIPAL: sincroniza personas que están en Personas pero no en Checklist
// Guarda Proyecto/Mail/País en una tarjeta de Checklist sin que una sola columna
// que no exista en Airtable (ej: "Unknown field name") tire abajo a las demás.
// Prueba todo junto primero (1 sola llamada); si falla, reintenta de a un campo
// para salvar los que sí son válidos y avisar puntualmente cuál no lo es.
async function guardarDatosDenormalizados(checklistId,campos,nombre){
  if(!Object.keys(campos).length) return;
  try{
    await atPatch(`Checklist/${checklistId}`,campos);
  }catch(e){
    for(const [campo,valor] of Object.entries(campos)){
      await atPatch(`Checklist/${checklistId}`,{[campo]:valor}).catch(e2=>{
        console.error(`La columna "${campo}" no existe (o no coincide el nombre) en la tabla Checklist — agregala en Airtable para que se vea en la tarjeta de "${nombre}". Error: ${e2.message}`);
      });
    }
  }
}

// Qué perfil de checklist le toca a un rol. El checklist de ingreso tiene
// ítems distintos para Engineer y para Core Team (ver ITEMS_INGRESO_MAP), y
// esta traducción la necesitan los dos lugares que crean tarjetas: la sincro
// automática de Personas y el reingreso de un ex BEONer.
// ¿Esta tarjeta de ingreso es de alguien con rol técnico Q&A? Se resuelve por
// NOMBRE contra Personas, que es donde vive el rol técnico: el Checklist sólo
// guarda el perfil (Engineer / Core Team / Otro), que no lo distingue.
//
// Si la persona no está en el cache, devuelve false: el paso no aparece. Es el
// lado seguro — mostrarlo de más en una tarjeta que no corresponde correría la
// posición de todo lo ya tildado.
function checklistEsQA(nombrePersona){
  const n=normalizarNombre(nombrePersona);
  if(!n) return false;
  const p=(cachePersonasRaw||[]).find(x=>normalizarNombre(x.fields?.Nombre)===n);
  return !!p&&rolesTecnicos(p).some(esRolTecnicoQA);
}
// Lo mismo a partir del id de la tarjeta, para los lugares que sólo tienen eso.
function esQADeChecklist(id){
  return checklistEsQA((cacheChecklistFields[id]||{}).Persona);
}

function perfilChecklistDeRol(rol){
  if(rol==='Engineer') return 'Engineer';
  return (rol==='Core Team'||rol==='Manager'||rol==='Lead')?'Core Team':'Otro';
}

async function sincronizarPersonasEnKanban(personasRecs){
  const checklistRecs=await atGet('Checklist','&filterByFormula={Tipo}="Ingreso"').then(d=>d.records||[]).catch(()=>[]);
  const checklistPorNombre=new Map(checklistRecs.map(r=>[(r.fields.Persona||'').trim().toLowerCase(),r]));
  // Una persona puede tener más de una tarjeta de ingreso: la de cuando entró
  // y la de cuando volvió. El mapa de arriba se queda con una sola, así que
  // para saber si le falta la de ESTA vuelta hacen falta todas.
  const tarjetasPorNombre=new Map();
  checklistRecs.forEach(r=>{
    const clave=(r.fields.Persona||'').trim().toLowerCase();
    if(!tarjetasPorNombre.has(clave)) tarjetasPorNombre.set(clave,[]);
    tarjetasPorNombre.get(clave).push(r);
  });
  for(const p of personasRecs){
    const nombre=(p.fields.Nombre||'').trim();
    if(!nombre) continue;
    const rol=p.fields['Rol en empresa']||'Otro';
    const denormalizados={};
    if(p.fields.Proyecto) denormalizados.Proyecto=p.fields.Proyecto;
    if(p.fields.Mail) denormalizados.Mail=p.fields.Mail;
    if(p.fields['País']) denormalizados['País']=p.fields['País'];

    // Reingresó y todavía no tiene la tarjeta de esta vuelta. Va ANTES de las
    // dos ramas de abajo porque las dos lo dejaban afuera: "ya tiene tarjeta"
    // da por buena la del paso anterior, y el corte por Fecha de egreso aplica
    // a quien volvió, porque esa fecha se conserva a propósito. Sin esto,
    // alguien que reingresó no aparecía nunca en el Kanban de Ingresos.
    const reingreso=reingresoVigente(p)?(p.fields['Fecha de reingreso']||''):'';
    if(reingreso){
      const deEstaVuelta=(tarjetasPorNombre.get(nombre.toLowerCase())||[])
        .some(r=>(r.fields.Fecha||'')>=reingreso);
      if(!deEstaVuelta){
        try{
          const nuevo=await atPost('Checklist',{
            Persona:nombre,
            Tipo:'Ingreso',
            Rol:perfilChecklistDeRol(rol),
            Fecha:reingreso,
            EstadoKanban:'Pre-ingreso',
          });
          // Sin aviso a Slack: el reingreso ya se anunció cuando se registró, y
          // acá se está completando lo que faltaba, no dando una noticia nueva.
          const idNuevo=nuevo?.records?.[0]?.id;
          if(idNuevo) await guardarDatosDenormalizados(idNuevo,denormalizados,nombre);
        }catch(e){
          console.error(`Error creando el checklist de reingreso de "${nombre}":`,e);
        }
      }
      continue;
    }

    const existente=checklistPorNombre.get(nombre.toLowerCase());
    if(existente){
      // Ya tiene tarjeta en el Kanban — si le faltan datos que Personas ya tiene
      // (por ejemplo, se completaron después con "Editar"), los copiamos ahora.
      const faltantes={};
      for(const campo of ['Proyecto','Mail','País']){
        if(denormalizados[campo]&&!existente.fields[campo]) faltantes[campo]=denormalizados[campo];
      }
      await guardarDatosDenormalizados(existente.id,faltantes,nombre);
      continue;
    }

    // Cargas históricas (formulario "Cargar persona histórica") ya traen la
    // Fecha de egreso puesta desde que se crean — no hay nada que onboardear
    // para alguien que ya se fue, así que no se crea tarjeta ni se avisa por
    // Slack. Si más adelante se le carga un egreso real por el flujo normal,
    // esta rama ya no aplica porque para entonces sí va a tener checklist.
    if(p.fields['Fecha de egreso']) continue;

    // Alguien que hace meses (o años) está en BEON no está entrando: su
    // onboarding pasó mucho antes de que existiera el Hub, o su tarjeta se
    // archivó en su momento. Sin este corte, cualquier persona que apareciera
    // en Personas sin tarjeta —una carga tardía, un registro rehecho, un
    // nombre corregido— se convertía en un "Pre-ingreso" y se anunciaba por
    // Slack como ingreso nuevo. Pasó con alguien que nunca se había ido.
    if(llevaTiempoEnBeon(p.fields)) continue;

    // No tiene checklist todavía → creamos primero lo esencial, así la tarjeta
    // y el aviso de Slack no dependen de que Proyecto/Mail/País existan como
    // columnas en Airtable (eso se intenta aparte, es "nice to have").
    const perfilChecklist=perfilChecklistDeRol(rol);
    const camposBase={
      Persona:nombre,
      Tipo:'Ingreso',
      Rol:perfilChecklist,
      Fecha:p.fields['Fecha de ingreso']||undefined,
      EstadoKanban:'Pre-ingreso',
    };
    let nuevo;
    try{
      nuevo=await atPost('Checklist',camposBase);
    }catch(e){
      console.error(`Error creando el checklist de "${nombre}":`,e);
      toast(`⚠️ No se pudo crear el checklist de ${nombre}: ${e.message}`,true);
      continue;
    }
    const detalle=[rol,p.fields.Proyecto,p.fields['Fecha de ingreso']?`ingresa el ${fmt(p.fields['Fecha de ingreso'])}`:''].filter(Boolean).join(' · ');
    sendSlack(`🎉 *Nuevo ingreso registrado en el Hub*\n${nombre}${detalle?' — '+detalle:''}`);
    const idNuevo=nuevo?.records?.[0]?.id;
    if(idNuevo) await guardarDatosDenormalizados(idNuevo,denormalizados,nombre);
  }
}

// ¿Esta tarjeta de ingreso es la de un reingreso? Es la que arranca en la fecha
// en que la persona volvió (o después). No hay un campo que lo marque: se
// deduce de Personas, que es donde viven las fechas.
function esTarjetaDeReingreso(r){
  const fecha=r?.fields?.Fecha||'';
  if(!fecha) return false;
  const nombre=normalizarNombre(r?.fields?.Persona);
  if(!nombre) return false;
  const p=(cachePersonasRaw||[]).find(x=>normalizarNombre(x.fields.Nombre)===nombre);
  if(!p||!reingresoVigente(p)) return false;
  return fecha>=(p.fields['Fecha de reingreso']||'');
}

async function loadKanbanIngresos(){
  const d=await atGet('Checklist','&filterByFormula={Tipo}="Ingreso"').catch(()=>({records:[]}));
  const recs=d.records||[];
  document.getElementById('bc-ingresos').textContent=recs.length;

  recs.forEach(r=>{
    const items=getItems('Ingreso',r.fields.Rol||'Otro',checklistEsQA(r.fields.Persona));
    const saved=r.fields.ItemsCompletados?JSON.parse(r.fields.ItemsCompletados):[];
    clState[r.id]=items.map((_,i)=>saved[i]===true);
    recMeta[r.id]={tipo:'Ingreso',rol:r.fields.Rol||'Otro',fecha:r.fields.Fecha||'',etapa:r.fields.EstadoKanban||'Pre-ingreso'};
  });

  // Avance automático: una tarjeta pasa a "Onboarding completo" cuando sus
  // pasos están completos, y solo por eso.
  //
  // Antes también pasaba sola a los 15 días del ingreso, y no se limitaba a
  // mover la tarjeta: marcaba los 14 ítems como hechos y lo guardaba en
  // Airtable. Un onboarding a medias terminaba archivado como completo y sin
  // forma de saber qué había quedado pendiente, que es justo lo que hay que
  // poder ver. La regla de los 14 días que tiene calcularEtapa() hacía lo mismo
  // por otro camino, así que acá la etapa se calcula sin pasarle fecha: sale de
  // los ítems tildados.
  //
  // Solo avanza, nunca retrocede: si alguien arrastró la tarjeta a mano a una
  // columna más adelantada, se respeta.
  for(const r of recs){
    const etapaCalc=calcularEtapa('Ingreso',r.fields.Rol||'Otro',clState[r.id],'',checklistEsQA(r.fields.Persona));
    if(etapaCalc==='Onboarding completo' && r.fields.EstadoKanban!=='Onboarding completo'){
      await atPatch(`Checklist/${r.id}`,{EstadoKanban:etapaCalc}).catch(()=>{});
      r.fields.EstadoKanban=etapaCalc;
      if(recMeta[r.id]) recMeta[r.id].etapa=etapaCalc;
    }
  }

  // Limpiar columnas usando mapa explícito
  Object.values(COL_ID_INGRESO).forEach(cid=>{
    const el=document.getElementById(cid);
    if(el) el.innerHTML='';
  });
  Object.values(COL_CNT_INGRESO).forEach(cid=>{
    const el=document.getElementById(cid);
    if(el) el.textContent='0';
  });

  // Ordenar por fecha de ingreso: más cercana primero
  recs.sort((a,b)=>{
    const fa=a.fields.Fecha||'9999', fb=b.fields.Fecha||'9999';
    return fa.localeCompare(fb);
  });

  const counts={};
  for(const r of recs){
    // Normalizar EstadoKanban — si vacío o inválido, forzar Pre-ingreso
    let col=(r.fields.EstadoKanban||'').trim();
    if(!ETAPAS_INGRESO.includes(col)){
      col='Pre-ingreso';
      await atPatch(`Checklist/${r.id}`,{EstadoKanban:'Pre-ingreso'}).catch(()=>{});
      r.fields.EstadoKanban='Pre-ingreso';
      if(recMeta[r.id]) recMeta[r.id].etapa='Pre-ingreso';
    }
    counts[col]=(counts[col]||0)+1;
    // Usar mapa explícito para evitar bugs con caracteres especiales (í, ó, etc.)
    const cid=COL_ID_INGRESO[col];
    const el=cid?document.getElementById(cid):null;
    if(el) el.appendChild(renderCard(r,'Ingreso'));
  }

  ETAPAS_INGRESO.forEach(col=>{
    const cid=COL_ID_INGRESO[col];
    const cnt=COL_CNT_INGRESO[col];
    if(cnt) document.getElementById(cnt).textContent=counts[col]||0;
    if(cid&&!counts[col]) document.getElementById(cid).innerHTML='<div class="kanban-empty">Sin tarjetas</div>';
  });
  setupDragDrop('kb-ingresos');
  poblarSelectorTEM('ingresos-tem');
  // El tablero se rearma entero: si había un filtro puesto, se vuelve a
  // aplicar para no mostrar de golpe todas las tarjetas otra vez.
  filtrarIngresos();

  // Card inicio — ingresos del mes
  const now=new Date();
  const ingresosDelMes=recs.filter(r=>{
    const f=r.fields.Fecha;if(!f)return false;
    const d=new Date(f+'T12:00:00');
    return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();
  });
  document.getElementById('sc-ingresos').textContent=ingresosDelMes.length;
  document.getElementById('sc-ingresos-sub').textContent=ingresosDelMes.length===1?'ingreso este mes':'ingresos este mes';
  const listEl=document.getElementById('sc-list-ingresos');
  const moreEl=document.getElementById('sc-more-ingresos');
  const top5=ingresosDelMes.slice(0,5);
  listEl.innerHTML=top5.map(r=>`<div class="sc-list-item">${avH(r.fields.Persona||'—')}<span class="sc-list-item-name">${r.fields.Persona||'—'}</span></div>`).join('');
  moreEl.style.display=ingresosDelMes.length>5?'flex':'none';
  if(ingresosDelMes.length>5) moreEl.innerHTML=`Ver los ${ingresosDelMes.length} <i class="ti ti-arrow-right"></i>`;
}

// ¿Esta persona se fue y volvió? Se busca en el caché de Personas, que es
// donde viven las fechas; si no está (nombre que no matchea, caché todavía sin
// cargar), se asume que no volvió y la tarjeta se muestra como siempre.
function volvioABeon(nombrePersona){
  const nombre=normalizarNombre(nombrePersona);
  if(!nombre) return false;
  const p=(cachePersonasRaw||[]).find(x=>normalizarNombre(x.fields.Nombre)===nombre);
  return !!p&&reingresoVigente(p);
}

async function loadKanbanEgresos(){
  const d=await atGet('Checklist','&filterByFormula={Tipo}="Egreso"').catch(()=>({records:[]}));
  // La tarjeta de quien después volvió a BEON no se borra —el offboarding
  // ocurrió y queda registrado— pero sale del tablero: dejarla ahí mostraría
  // en Offboarding a alguien que está trabajando hoy.
  const recs=(d.records||[]).filter(r=>!volvioABeon(r.fields.Persona));

  recs.forEach(r=>{
    const items=getItems('Egreso','—');
    const saved=r.fields.ItemsCompletados?JSON.parse(r.fields.ItemsCompletados):[];
    clState[r.id]=items.map((_,i)=>saved[i]===true);
    recMeta[r.id]={tipo:'Egreso',rol:'—',fecha:r.fields.Fecha||'',etapa:r.fields.EstadoKanban||'Aviso dado'};
  });

  Object.values(COL_ID_EGRESO).forEach(cid=>{
    const el=document.getElementById(cid);
    if(el) el.innerHTML='';
  });
  Object.values(COL_CNT_EGRESO).forEach(cid=>{
    const el=document.getElementById(cid);
    if(el) el.textContent='0';
  });

  // Agrupar por columna antes de ordenar: "Offboarding completo" ya pasó, así
  // que tiene más sentido ver lo más reciente arriba; las columnas todavía
  // activas (Aviso dado/En proceso) se quedan con la fecha más próxima
  // primero, para priorizar lo urgente.
  const porColumna={};
  recs.forEach(r=>{
    let col=(r.fields.EstadoKanban||'').trim();
    if(!ETAPAS_EGRESO.includes(col)) col='Aviso dado';
    (porColumna[col]=porColumna[col]||[]).push(r);
  });

  const counts={};
  ['Aviso dado','En proceso'].forEach(col=>{
    const items=porColumna[col]||[];
    items.sort((a,b)=>(a.fields.Fecha||'9999').localeCompare(b.fields.Fecha||'9999'));
    counts[col]=items.length;
    const cid=COL_ID_EGRESO[col];
    const el=cid?document.getElementById(cid):null;
    if(el) items.forEach(r=>el.appendChild(renderEgresoCard(r)));
  });

  // "Offboarding completo" mezcla dos fuentes (Checklist y cargas históricas
  // sin registro en Checklist) — se combinan primero para ordenar por fecha
  // real de la más reciente a la más vieja, en vez de que cada fuente quede
  // ordenada por separado y las históricas siempre abajo.
  //
  // Las dos ordenan por ÚLTIMO DÍA. Antes las de Checklist entraban con su
  // campo Fecha, que es la fecha de aviso: se comparaba el aviso de una contra
  // el último día de la otra, dos cosas distintas, y el orden salía mal (el
  // aviso puede ser meses anterior a la salida). Si la persona no está en
  // Personas se cae al aviso, que es lo único que queda.
  const nombresConChecklist=new Set(recs.map(r=>(r.fields.Persona||'').trim().toLowerCase()));
  // Quien volvió a BEON sale del tablero por los dos caminos: el de arriba
  // filtra las tarjetas de Checklist, y este las "cargas históricas" (gente con
  // Fecha de egreso y sin tarjeta). Sin esto, alguien que reingresó seguía
  // figurando en Offboarding completo mientras trabajaba.
  const historicos=cachePersonasRaw.filter(p=>p.fields['Fecha de egreso']&&!reingresoVigente(p)&&!nombresConChecklist.has((p.fields.Nombre||'').trim().toLowerCase()));
  const completos=[
    ...(porColumna['Offboarding completo']||[]).map(r=>({fecha:ultimoDiaDeEgreso(r),render:()=>renderEgresoCard(r)})),
    ...historicos.map(p=>({fecha:p.fields['Fecha de egreso']||'',render:()=>renderEgresoHistoricoCard(p)})),
  ].sort((a,b)=>b.fecha.localeCompare(a.fecha));
  counts['Offboarding completo']=completos.length;
  const elCompleto=document.getElementById(COL_ID_EGRESO['Offboarding completo']);
  if(elCompleto) completos.forEach(item=>elCompleto.appendChild(item.render()));
  document.getElementById('bc-egresos').textContent=recs.length+historicos.length;

  ETAPAS_EGRESO.forEach(col=>{
    const cid=COL_ID_EGRESO[col];
    const cnt=COL_CNT_EGRESO[col];
    if(cnt) document.getElementById(cnt).textContent=counts[col]||0;
    if(cid&&!counts[col]) document.getElementById(cid).innerHTML='<div class="eg-empty"><div class="eg-empty-icon"><i class="ti ti-inbox"></i></div><div class="eg-empty-label">Sin tarjetas</div></div>';
  });
  setupDragDrop('kb-egresos');
  poblarSelectorTEM('egresos-tem');
  // Mismo criterio que el board de Ingresos: se rearma entero, así que hay que
  // volver a aplicar el filtro o al guardar algo reaparecen todas las tarjetas.
  filtrarEgresos();

  const now=new Date();
  const esteM=recs.filter(r=>{
    const f=r.fields.Fecha;if(!f)return false;
    const d=new Date(f+'T12:00:00');
    return d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear();
  });
  document.getElementById('me-offboard-mes').textContent=esteM.length;
  document.getElementById('me-offboard-total').textContent=recs.length+historicos.length;

  // Directo desde Personas (no desde las tarjetas del Kanban) para que
  // entre todo el histórico: incluye tanto los offboardings hechos acá como
  // las "cargas históricas" de gente que ya no estaba desde antes de usar el
  // Hub — esas nunca tienen tarjeta de Checklist a propósito (ver forms.js),
  // pero sí tienen Fecha de ingreso/egreso cargadas. De paso usa la Fecha de
  // egreso real (último día) en vez de la fecha de aviso del Checklist.
  const estadias=cachePersonasRaw.map(p=>{
    const fi=p.fields['Fecha de ingreso'],fe=p.fields['Fecha de egreso'];
    if(!fi||!fe)return null;
    // Mismo criterio que el tablero: quien volvió no es un offboarding, así que
    // tampoco entra en el promedio de estadía de esta pantalla.
    if(reingresoVigente(p))return null;
    const m=(new Date(fe+'T12:00:00')-new Date(fi+'T12:00:00'))/(1000*60*60*24*30.44);
    return m>0?m:null;
  }).filter(Boolean);
  const prom=estadias.length?Math.round(estadias.reduce((a,b)=>a+b,0)/estadias.length):null;
  document.getElementById('me-estadia').textContent=prom||'—';

  // Card inicio
  document.getElementById('sc-offboard').textContent=esteM.length;
  document.getElementById('sc-offboard-sub').textContent=esteM.length===1?'offboarding este mes':'offboardings este mes';
  const listEl=document.getElementById('sc-list-offboard');
  const moreEl=document.getElementById('sc-more-offboard');
  listEl.innerHTML=esteM.slice(0,5).map(r=>`<div class="sc-list-item">${avH(r.fields.Persona||'—')}<span class="sc-list-item-name">${r.fields.Persona||'—'}</span></div>`).join('');
  moreEl.style.display=esteM.length>5?'flex':'none';
}

// ─── CHECKLIST DETAIL ─────────────────────────────────────────────────────────
function openChecklistFromKanban(id,nombre,tipo,rol,fecha,etapa){
  // Abrir overlay de checklist sin cambiar sección
  const overlay=document.getElementById('cl-overlay');
  overlay.style.display='flex';
  document.body.style.overflow='hidden';
  openChecklistInline(id,nombre,tipo,rol,fecha,etapa);
}

function closeChecklistOverlay(){
  document.getElementById('cl-overlay').style.display='none';
  document.body.style.overflow='';
  // Refrescar kanban para reflejar progreso
  loadKanbans();
}
function openChecklist(id,nombre,tipo,rol,fecha,etapa){
  openChecklistFromKanban(id,nombre,tipo,rol,fecha,etapa);
}

function openChecklistInline(id,nombre,tipo,rol,fecha,etapa){
  document.getElementById('cl-nombre').textContent=nombre;
  document.getElementById('cl-badge').className=`badge ${tipo==='Ingreso'?'badge-green':'badge-red'}`;
  document.getElementById('cl-badge').textContent=tipo;
  // En Egreso el subtítulo lleva el último día — la misma fecha que muestra la
  // tarjeta del Kanban. El parámetro `fecha` que llega desde la tarjeta es el
  // campo Fecha del Checklist, o sea el aviso: mostrarlo acá (sin label, entre
  // tipo y rol) hacía que el modal contradijera a la tarjeta. El aviso va
  // etiquetado en la barra de info, abajo. En Ingreso `fecha` ya es la fecha
  // de ingreso, que es la que corresponde.
  const fechaTitulo=tipo==='Egreso'?(ultimoDiaDeEgreso({fields:cacheChecklistFields[id]||{}})||fecha):fecha;
  document.getElementById('cl-subtitle').textContent=`${tipo} · ${rol}${fechaTitulo?' · '+fmt(fechaTitulo):''}`;
  renderClInfoBar(id);
  const items=getItems(tipo,rol,esQADeChecklist(id));
  if(!clState[id]) clState[id]=Array(items.length).fill(false);
  clState[id]=items.map((_,i)=>clState[id][i]===true);
  renderChecklistItemsInline(id,tipo,rol,fecha||'');
}

// Muestra Proyecto/Mail/País/Cumpleaños arriba del checklist, para no tener
// que volver a la tarjeta del Kanban mientras se van completando los ítems.
// Proyecto/Mail/País se leen en vivo desde Personas (mismo criterio que
// renderCard) para no mostrar un dato viejo si se editó después.
//
// En Egreso se suma la fecha de aviso, etiquetada. La tarjeta del Kanban
// muestra solo el último día, que es lo que se busca de un vistazo; el aviso
// es dato del trámite y aparece acá, al abrir la tarjeta. La fecha de ingreso
// no se repite — ya está arriba en el subtítulo.
function renderClInfoBar(id){
  const bar=document.getElementById('cl-info-bar');
  if(!bar) return;
  const f=cacheChecklistFields[id]||{};
  const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===(f.Persona||'').trim());
  const pf=persona?.fields||{};
  const datos=[
    (pf.Proyecto||f.Proyecto)&&`📁 ${pf.Proyecto||f.Proyecto}`,
    (pf.Mail||f.Mail)&&`✉️ ${pf.Mail||f.Mail}`,
    (pf['País']||f['País'])&&`🌎 ${pf['País']||f['País']}`,
    pf['Fecha de cumpleaños']&&`🎂 ${fmt(pf['Fecha de cumpleaños'])}`,
    f.Tipo==='Egreso'&&f.Fecha&&`📣 Aviso: ${fmt(f.Fecha)}`,
  ].filter(Boolean);
  if(!datos.length){bar.style.display='none';bar.innerHTML='';return;}
  bar.style.display='flex';
  bar.innerHTML=datos.map(d=>`<span>${d}</span>`).join('');
}

function renderChecklistItemsInline(id,tipo,rol,fecha){
  const esQA=esQADeChecklist(id);
  const items=getItemsMap(tipo,rol,esQA);
  const etapas=tipo==='Egreso'?ETAPAS_EGRESO:ETAPAS_INGRESO;
  if(!clState[id]) clState[id]=Array(items.length).fill(false);
  clState[id]=items.map((_,i)=>clState[id][i]===true);
  const {comp,total,pct}=contarProgreso(tipo,rol,clState[id],esQA);
  document.getElementById('cl-progress').textContent=`${comp}/${total} completados (${pct}%)`;
  document.getElementById('cl-progress').className=`badge ${pct===100?'badge-green':pct>0?'badge-amber':'badge-red'}`;
  let html='';
  etapas.forEach(etapa=>{
    if(tipo==='Ingreso'&&etapa==='Onboarding completo') return;
    const its=items.filter(it=>it.e===etapa&&it.activo!==false);
    if(!its.length) return;
    const idxs=its.map(it=>items.indexOf(it));
    const ec=idxs.filter(i=>clState[id][i]).length;
    const eb=ec===idxs.length?'badge-green':ec>0?'badge-amber':'badge-gray';
    html+=`<div class="cl-etapa-header"><span>${etapa}</span><span class="cl-etapa-badge ${eb}">${ec}/${idxs.length}</span></div>`;
    html+=its.map(it=>{
      const i=items.indexOf(it);
      const checked=clState[id][i]===true;
      // El link vive ADENTRO de la fila, y la fila entera tilda el paso al
      // hacerle click. Sin frenar la propagación, abrir el link también
      // marcaba el paso como hecho —y lo guardaba en Airtable— sin que nadie lo
      // hubiera tildado. renderChecklistItems() ya lo hacía bien; esta no.
      // rel=noopener: la pestaña nueva no tiene por qué poder tocar el Hub.
      const lnk=it.l?` <a href="${it.l}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--blue);font-size:11px;margin-left:6px;text-decoration:none">↗ Link</a>`:'';
      return`<div class="cl-item ${checked?'cl-item-done':''}" onclick="toggleItemInline('${id}','${tipo}','${rol}','${fecha}',${i})">
        <div class="cl-check ${checked?'cl-check-done':''}">${checked?'✓':''}</div>
        <span>${it.t}${lnk}</span>
      </div>`;
    }).join('');
  });
  document.getElementById('cl-items').innerHTML=html;
}

async function toggleItemInline(id,tipo,rol,fecha,idx){
  clState[id][idx]=!clState[id][idx];
  // Guardar en Airtable
  await atPatch(`Checklist/${id}`,{ItemsCompletados:JSON.stringify(clState[id])}).catch(()=>{});
  // Avance automático de etapa si corresponde
  const etapaCalc=calcularEtapa(tipo,rol,clState[id],fecha,esQADeChecklist(id));
  const recMeta_entry=recMeta[id];
  if(recMeta_entry&&etapaCalc!==recMeta_entry.etapa){
    await atPatch(`Checklist/${id}`,{EstadoKanban:etapaCalc}).catch(()=>{});
    recMeta_entry.etapa=etapaCalc;
  }
  renderChecklistItemsInline(id,tipo,rol,fecha);
}
function renderChecklistItems(id,tipo,rol,fecha){
  const esQA=esQADeChecklist(id);
  const items=getItemsMap(tipo,rol,esQA);
  const etapas=tipo==='Egreso'?ETAPAS_EGRESO:ETAPAS_INGRESO;
  if(!clState[id]) clState[id]=Array(items.length).fill(false);
  clState[id]=items.map((_,i)=>clState[id][i]===true);
  const {comp,total,pct}=contarProgreso(tipo,rol,clState[id],esQA);
  document.getElementById('detail-progress').textContent=`${comp}/${total} completados (${pct}%)`;
  document.getElementById('detail-progress').className=`badge ${pct===100?'badge-green':pct>0?'badge-amber':'badge-red'}`;
  let html='';
  etapas.forEach(etapa=>{
    if(tipo==='Ingreso'&&etapa==='Onboarding completo') return;
    const its=items.filter(it=>it.e===etapa&&it.activo!==false);
    if(!its.length) return;
    const idxs=its.map(it=>items.indexOf(it));
    const ec=idxs.filter(i=>clState[id][i]).length;
    const eb=ec===idxs.length?'badge-green':ec>0?'badge-amber':'badge-gray';
    html+=`<div class="cl-etapa-header"><span>${etapa}</span><span class="cl-etapa-badge ${eb}">${ec}/${idxs.length}</span></div>`;
    its.forEach(it=>{
      const idx=items.indexOf(it);const ck=clState[id][idx];
      const linkBtn=it.l?`<a href="${it.l}" target="_blank" onclick="event.stopPropagation()" style="flex-shrink:0;color:var(--blue);opacity:0.6;font-size:14px;line-height:1;text-decoration:none;" title="Abrir referencia"><i class="ti ti-external-link"></i></a>`:'';
      html+=`<div class="cl-item">
        <div class="cl-check ${ck?'done':''}" onclick="toggleItem('${id}',${idx},'${tipo}','${rol}','${fecha}')">
          ${ck?'<i class="ti ti-check" style="color:#fff;font-size:12px;"></i>':''}
        </div>
        <span class="cl-text ${ck?'done':''}" style="flex:1">${it.t}</span>
        ${linkBtn}
      </div>`;
    });
  });
  document.getElementById('detail-items').innerHTML=html;
}
async function toggleItem(id,idx,tipo,rol,fecha){
  const items=getItems(tipo,rol,esQADeChecklist(id));
  if(!clState[id]) clState[id]=Array(items.length).fill(false);
  clState[id]=items.map((_,i)=>clState[id][i]===true);
  clState[id][idx]=!clState[id][idx];
  renderChecklistItems(id,tipo,rol,fecha);

  // Actualizar barra de progreso en la tarjeta del kanban sin recargar todo
  updateCardProgress(id,tipo,rol);

  await atPatch(`Checklist/${id}`,{ItemsCompletados:JSON.stringify(clState[id])}).catch(()=>{});

  const etapaCalc=calcularEtapa(tipo,rol,clState[id],fecha,esQADeChecklist(id));
  const etapaActual=recMeta[id]?.etapa;
  if(etapaCalc&&etapaCalc!==etapaActual){
    await atPatch(`Checklist/${id}`,{EstadoKanban:etapaCalc}).catch(()=>{});
    if(recMeta[id]) recMeta[id].etapa=etapaCalc;
    toast(`✓ Avanzó a "${etapaCalc}"`);
    // Recargar kanban para mover la tarjeta a la nueva columna
    await loadKanbans();
  }
}

// Actualiza solo la barra de progreso de una tarjeta ya renderizada en el kanban
function updateCardProgress(id,tipo,rol){
  const st=clState[id]||[];
  const {comp,total,pct}=contarProgreso(tipo,rol,st,esQADeChecklist(id));
  // Buscar la tarjeta en el DOM por data o por búsqueda de texto del nombre
  const allCards=document.querySelectorAll('.kanban-card');
  allCards.forEach(card=>{
    // Identificar la tarjeta por el onclick registrado en recMeta
    const meta=recMeta[id];
    if(!meta) return;
    const nameEl=card.querySelector('.kc-name');
    if(!nameEl||!nameEl.textContent.includes(meta.rol||'')) return;
    // Solo actualizar si es la tarjeta correcta (verificar por texto del nombre)
    const barFill=card.querySelector('.kc-bar-fill');
    const pctEl=card.querySelector('.kc-pct');
    if(barFill) barFill.style.width=pct+'%';
    if(pctEl) pctEl.textContent=`${comp}/${total}`;
  });
}
function closeChecklist(){
  document.getElementById('checklist-list-view').style.display='block';
  document.getElementById('checklist-detail-view').style.display='none';
  document.getElementById('btn-add').style.display='flex';
  const seccAct=document.querySelector('.section-page.active');
  if(seccAct&&seccAct.id==='page-checklist'){
    document.getElementById('btn-add-full').style.display='none';
  }
}
async function loadChecklist(){
  const d=await atGet('Checklist').catch(()=>({records:[]}));
  const recs=d.records||[];
  document.getElementById('badge-checklist-h').textContent=`${recs.length} registros`;
  const tb=document.getElementById('tbody-checklist');
  if(!recs.length){tb.innerHTML='<tr class="empty-row"><td colspan="7">No hay registros</td></tr>';return;}
  tb.innerHTML=recs.map(r=>{
    const f=r.fields,tipo=f.Tipo||'Ingreso',rol=f.Rol||'Otro';
    cacheChecklistFields[r.id]=f;
    const esQA=checklistEsQA(f.Persona);
    const items=getItems(tipo,rol,esQA);
    const saved=f.ItemsCompletados?JSON.parse(f.ItemsCompletados):[];
    clState[r.id]=items.map((_,i)=>saved[i]===true);
    recMeta[r.id]={tipo,rol,fecha:f.Fecha||'',etapa:f.EstadoKanban||''};
    const {comp,total,pct}=contarProgreso(tipo,rol,clState[r.id],esQA);
    const eb=pct===100?'badge-green':pct>0?'badge-amber':'badge-red';
    const tb2=tipo==='Ingreso'?'badge-green':'badge-red';
    const rb=rol==='Engineer'?'badge-blue':rol==='Core Team'?'badge-purple':rol==='Ambos'?'badge-amber':'badge-gray';
    return`<tr>
      <td>${avH(f.Persona)}${f.Persona||'—'}</td>
      <td><span class="badge ${tb2}">${tipo==='Egreso'?'Offboarding':tipo}</span></td>
      <td><span class="badge ${rb}">${rol}</span></td>
      <td>${fmt(f.Fecha)}</td>
      <td><span class="badge ${eb}">${pct===100?'Completo ✓':pct>0?'En progreso':'Pendiente'}</span></td>
      <td style="min-width:120px"><div style="display:flex;align-items:center;gap:8px;"><div style="flex:1;height:6px;background:var(--border);border-radius:3px;overflow:hidden;"><div style="height:100%;width:${pct}%;background:var(--blue);border-radius:3px"></div></div><span style="font-size:11px;color:var(--text2)">${comp}/${total}</span></div></td>
      <td><button onclick="openChecklist('${r.id}','${(f.Persona||'').replace(/'/g,"\\'")}','${tipo}','${rol}','${f.Fecha||''}','${f.EstadoKanban||''}')" style="background:none;border:1px solid var(--border);border-radius:7px;padding:5px 10px;font-size:12px;font-weight:600;color:var(--blue);cursor:pointer;font-family:'Plus Jakarta Sans',sans-serif;">Ver →</button></td>
    </tr>`;
  }).join('');
}

