// Combobox unificado — un <select> nativo (mismo look que el resto de los
// dropdowns del Hub: checkmark y resaltado del navegador) con una opción
// final "Otro (escribir a mano)" que revela un input de texto libre para
// cargar un valor que todavía no está en la lista. Reemplaza los inputs con
// <datalist>, que el navegador dibuja como una lista plana sin ese estilo.
function buildSelectConOtro(id,opciones,valorActual,placeholderOtro,placeholderSelect){
  const enLista=!!valorActual&&opciones.includes(valorActual);
  const esOtro=!!valorActual&&!enLista;
  return`<select class="field-input" id="${id}" onchange="toggleOtroSelect('${id}')">
    <option value="">${placeholderSelect||'Seleccioná…'}</option>
    ${opciones.map(o=>`<option value="${o}"${o===valorActual?' selected':''}>${o}</option>`).join('')}
    <option value="__otro__"${esOtro?' selected':''}>Otro (escribir a mano)</option>
  </select>
  <input class="field-input" id="${id}-otro" placeholder="${placeholderOtro}" value="${esOtro?valorActual:''}" style="margin-top:8px;display:${esOtro?'block':'none'}">`;
}
function toggleOtroSelect(id){
  const sel=document.getElementById(id);
  const otro=document.getElementById(id+'-otro');
  if(!sel||!otro) return;
  otro.style.display=sel.value==='__otro__'?'block':'none';
}
// Reconstruye las opciones de un select armado con buildSelectConOtro()
// preservando lo que ya estaba elegido/tipeado — si ese valor no entra en la
// nueva lista, cae en "Otro" con el texto conservado en vez de perderse.
function poblarSelectConOtro(id,opciones){
  const sel=document.getElementById(id);
  if(!sel) return;
  const valorPrevio=valorSelectOtro(id);
  const enLista=!!valorPrevio&&opciones.includes(valorPrevio);
  const esOtro=!!valorPrevio&&!enLista;
  sel.innerHTML=`<option value="">Seleccioná…</option>${opciones.map(o=>`<option value="${o}"${o===valorPrevio?' selected':''}>${o}</option>`).join('')}<option value="__otro__"${esOtro?' selected':''}>Otro (escribir a mano)</option>`;
  const otro=document.getElementById(id+'-otro');
  if(otro){
    otro.style.display=esOtro?'block':'none';
    if(esOtro) otro.value=valorPrevio;
  }
}
function valorSelectOtro(id){
  const sel=document.getElementById(id);
  if(!sel) return '';
  if(sel.value==='__otro__'){
    const otro=document.getElementById(id+'-otro');
    return otro?otro.value.trim():'';
  }
  return sel.value;
}

// Solo los proyectos activos — los inactivos no se ofrecen para cargar
// gente. `yaCargado` se suma igual aunque esté inactivo: es el valor
// que la persona ya tenía, y degradarlo a "Otro (escribir a mano)" al abrir
// la edición hace parecer que se cargó a mano algo que está bien cargado.
function proyectosDelCache(yaCargado){
  const nombres=(cacheProyectosRaw||[]).filter(proyectoVigente).map(p=>p.fields.Proyecto||'');
  return [...new Set([...nombres,yaCargado||''].filter(Boolean))].sort();
}

// El <select> de nivel se preseleccionaba comparando el valor crudo de Airtable
// contra la lista: un "Lightning " con un espacio de más, o en minúscula, no
// matcheaba ninguna opción y el navegador dejaba marcada la primera (Spark).
// Guardar después escribía Spark encima del nivel real, aunque se hubiera
// entrado a editar otra cosa — así es como alguien que volvió como Lightning
// terminó en Spark por cambiarle el proyecto.
//
// Se normaliza para preseleccionar, y si el valor guardado no es ninguno de los
// cinco (un typo en Airtable, por ejemplo) se agrega como opción en vez de
// descartarlo: queda a la vista y no se pierde al guardar.
function nivelActualDelForm(v){
  const crudo=(v?.['Nivel Loyalty']||'').trim();
  if(!crudo) return '';
  return NIVELES.some(n=>n.toLowerCase()===crudo.toLowerCase())?normalizarNivel(crudo):crudo;
}
function nivelesDelForm(v){
  const actual=nivelActualDelForm(v);
  return NIVELES.includes(actual)||!actual?[...NIVELES]:[...NIVELES,actual];
}

// Form completo de Persona — lo usan "Nueva persona", "Nuevo ingreso" (misma carga,
// es la forma de no tener que completar nada aparte) y la edición desde la
// tarjeta del Kanban de Ingresos/Egresos. mostrarEgreso solo se activa al
// editar: la fecha de egreso se carga desde la pestaña de Egresos, no al
// dar de alta a alguien nuevo.
// Las opciones del campo Acceso. Para cada nivel se prefiere la etiqueta tal
// como ya está escrita en la base: los pedidos van con typecast, así que un
// "Equipo" contra un "equipo" no falla — crea una opción nueva al lado de la
// buena y parte de la gente queda con una y parte con otra.
function opcionesAccesoHub(){
  const enLaBase=new Map();
  (cachePersonasRaw||[]).forEach(p=>{
    const val=(p?.fields?.Acceso||'').trim();
    if(val) enLaBase.set(normalizarNombre(val),val);
  });
  return NIVELES_ACCESO_HUB.map(n=>({
    ...n,
    valor:enLaBase.get(normalizarNombre(n.valor))||n.valor,
  }));
}

// El nivel de acceso al Hub, en la misma ficha donde se carga el ingreso: es
// parte de dar de alta a alguien, no un trámite aparte en Airtable.
//
// Quien no puede concederlo lo ve igual, deshabilitado: saber qué acceso tiene
// una persona es útil para cualquiera que mire su ficha, y esconderlo haría
// creer que el campo no existe.
function bloqueAccesoHubHtml(actual){
  // Si la función no estuviera disponible, el campo sale de sola lectura en
  // vez de romper el formulario entero: ante la duda, no se concede.
  const puede=typeof puedeConcederAcceso==='function'&&puedeConcederAcceso();
  const valor=(actual||'').trim();
  const opciones=opcionesAccesoHub();
  const conocido=opciones.some(o=>normalizarNombre(o.valor)===normalizarNombre(valor));
  return `
<div class="field-group"><label class="field-label">Acceso al Hub</label>
  <select class="field-input" id="f-per-acceso"${puede?'':' disabled'}>
    <option value=""${valor?'':' selected'}>Sin definir — no entra al Hub</option>
    ${opciones.map(o=>`<option value="${o.valor}"${normalizarNombre(o.valor)===normalizarNombre(valor)?' selected':''}>${o.valor} — ${o.detalle}</option>`).join('')}
    ${valor&&!conocido?`<option value="${valor}" selected>${valor} — cargado en Airtable</option>`:''}
  </select>
  <div class="field-hint" style="font-size:11px;color:var(--text3);padding:4px 0 0">${puede
    ?'Sin un nivel cargado, la persona no entra al Hub.'
    :'Solo un usuario Full puede cambiarlo.'}</div>
</div>`;
}

function buildPersonaCompletaHTML(v={},mostrarEgreso=false,ocultarNivel=false){
  const proyectos=proyectosDelCache(v.Proyecto);
  const opt=(val,cur)=>`<option value="${val}"${val===(cur||'')?' selected':''}>${val}</option>`;
  // COO/Founder ya no se pueden asignar al dar de alta — son roles fijos de
  // 1 persona. Si ya estaba cargado así (edición), se deja la opción para
  // no perderlo sin querer al guardar.
  const rolActual=v['Rol en empresa'];
  const rolesBase=['Engineer','Core Team','Supervisor','TEM','Lead','Manager'];
  const roles=(rolActual==='COO'||rolActual==='Founder')?[...rolesBase,rolActual]:rolesBase;
  return`
<div class="field-group"><label class="field-label">Nombre *</label><input class="field-input" id="f-per-nombre" placeholder="Nombre y apellido" value="${v.Nombre||''}"></div>
<div class="field-group"><label class="field-label">BEON mail</label><input class="field-input" id="f-per-mail" type="email" placeholder="nombre@beon.tech" value="${v.Mail||''}"></div>
<div class="field-group"><label class="field-label">Rol en empresa *</label>
  <select class="field-input" id="f-per-rol" onchange="actualizarManagerOptions()">
    ${roles.map(r=>opt(r,rolActual)).join('')}
  </select>
</div>
<div class="field-group"><label class="field-label">Área</label>
  ${buildSelectConOtro('f-per-area',areasCargadas(),areaDe({fields:v}),'Ej: People, Finance')}
  <div class="field-hint" style="font-size:11px;color:var(--text3);padding:4px 0 0">En qué equipo está. Es sobre todo de Core Team; Tareas usa "People" para saber a quién se le puede asignar una.</div>
</div>
<div class="field-group"><label class="field-label">Role</label>
  ${buildRolesTecnicosHTML(v)}
  <div class="field-hint" style="font-size:11px;color:var(--text3);padding:4px 0 0">Qué hace la persona: uno solo. Si no está en la lista, elegí «Otro» y escribilo. Distinto del rol en empresa: lo llevan los Engineers y también quien en Core Team tenga un perfil técnico.</div>
</div>
<div class="field-group"><label class="field-label">Tech Stack</label>
  ${buildTechStackHTML(v)}
  <div class="field-hint" style="font-size:11px;color:var(--text3);padding:4px 0 0">Con qué trabaja. Se puede marcar más de uno. Buscalo arriba; si no está, Enter lo agrega.</div>
</div>
${ocultarNivel?'':`<div class="field-group"><label class="field-label">Nivel Loyalty</label>
  <select class="field-input" id="f-per-nivel">
    ${nivelesDelForm(v).map(n=>opt(n,nivelActualDelForm(v))).join('')}
  </select>
</div>`}
<div class="field-group"><label class="field-label">Proyecto</label>
  ${buildSelectConOtro('f-per-proyecto',proyectos,v.Proyecto||'','Ej: Atlas')}
</div>
<div class="field-group"><label class="field-label">País</label><input class="field-input" id="f-per-pais" placeholder="Ej: Argentina" value="${v['País']||''}"></div>
<div class="field-group"><label class="field-label">Ciudad</label><input class="field-input" id="f-per-ciudad" placeholder="Ej: Buenos Aires" value="${v.Ciudad||''}"></div>
<div class="field-group"><label class="field-label">Manager</label>
  ${buildSelectConOtro('f-per-manager',[],v.Manager||'','TEM / Manager a cargo')}
</div>
<div class="field-group"><label class="field-label">Fecha de ingreso</label><input class="field-input" id="f-per-ingreso" type="date" value="${v['Fecha de ingreso']||''}"></div>
<div class="field-group"><label class="field-label">Fecha de cumpleaños</label><input class="field-input" id="f-per-cumple" type="date" value="${v['Fecha de cumpleaños']||''}"></div>
${mostrarEgreso?`<div class="field-group"><label class="field-label">Fecha de egreso (último día)</label><input class="field-input" id="f-per-egreso" type="date" value="${v['Fecha de egreso']||''}"></div>`:''}
${bloqueAccesoHubHtml(v.Acceso)}
<div class="field-group"><label class="field-label">Comentarios</label><textarea class="field-input" id="f-per-comentarios" placeholder="Notas sobre el ingreso">${v.Comentarios||''}</textarea></div>
`;
}
// Sugerencias de Manager según el Rol en empresa elegido: Engineers ven a
// los TEM, Core Team ve a Supervisor/Lead/Manager/Founder/COO. Solo gente que
// sigue en BEON — a quien ya pasó su último día no se le asigna a nadie más.
// El manager que la persona ya tenía se conserva aunque hoy no sea candidato
// (se fue, o cambió de rol) para no degradarlo a "Otro (escribir a mano)".
const ROLES_MANAGER_ENGINEER=new Set(['TEM']);
const ROLES_MANAGER_CORE=new Set(['Supervisor','Lead','Manager','Founder','COO']);
// La lista se elegía comparando el rol EXACTO contra 'Engineer' o 'Core Team',
// así que para un Lead, un TEM, un Manager o un Supervisor no había ninguna
// lista: el select de Manager quedaba vacío y a esa gente no se le podía
// asignar nadie desde el Hub. Ahora decide por GRUPO —el mismo getRolGroup()
// que usa el resto— y entonces todos los roles de Core Team ven la lista de
// Core Team.
//
// excluir: la persona que se está editando no puede ser su propio manager.
function managersCandidatos(rol,excluir){
  const rolesValidos=getRolGroup((rol||'').trim())==='Engineers'?ROLES_MANAGER_ENGINEER:ROLES_MANAGER_CORE;
  const yo=normalizarNombre(excluir);
  return nombresPersonas(p=>esPersonaActiva(p)
    &&rolesValidos.has((p.fields['Rol en empresa']||'').trim())
    &&(!yo||normalizarNombre(p.fields.Nombre)!==yo));
}
function actualizarManagerOptions(){
  if(!document.getElementById('f-per-manager')) return;
  const candidatos=managersCandidatos(
    document.getElementById('f-per-rol')?.value,
    document.getElementById('f-per-nombre')?.value);
  const yaCargado=valorSelectOtro('f-per-manager');
  poblarSelectConOtro('f-per-manager',[...new Set([...candidatos,yaCargado].filter(Boolean))].sort());
}

// Los selects de Proyecto y Manager se arman con cacheProyectosRaw y
// cachePersonasRaw, que recién se llenan al terminar la carga inicial. Pero el
// botón para dar de alta a alguien ya está visible y clickeable mientras esa
// carga corre (con la base real tarda varios segundos), así que el form se
// podía abrir con las dos listas vacías — y se quedaban vacías para siempre,
// porque nadie las volvía a armar cuando los datos llegaban.
// Ahora: si falta algo, se muestran como "Cargando…" y se rearman solas.
async function montarFormPersona(){
  actualizarManagerOptions();
  if((cachePersonasRaw||[]).length&&(cacheProyectosRaw||[]).length) return;
  marcarSelectsPersonaCargando(true);
  if(!await esperarDatosDelForm()) return;
  marcarSelectsPersonaCargando(false);
  poblarSelectConOtro('f-per-proyecto',proyectosDelCache(valorSelectOtro('f-per-proyecto')));
  actualizarManagerOptions();
}
// Espera a tener los datos que alimentan los selects: si la carga inicial está
// en curso la acompaña (no duplica los pedidos), y si nunca corrió o falló pide
// solo las tablas que falten. Devuelve false si mientras tanto el usuario cerró
// el form o abrió otro, así el que llama no toca un DOM que ya no está.
async function esperarDatosDelForm(){
  const formAlAbrir=window._activeForm;
  try{
    if(cargaInicialEnCurso) await cargaInicialEnCurso;
    else{
      const pendientes=[];
      if(!(cachePersonasRaw||[]).length) pendientes.push(loadPersonas());
      if(!(cacheProyectosRaw||[]).length) pendientes.push(loadProyectos());
      await Promise.all(pendientes);
    }
  }catch(e){
    console.error('No se pudieron cargar los datos del formulario:',e);
  }
  return window._activeForm===formAlAbrir;
}
// Misma carrera en los forms que listan personas (Nuevo offboarding, Nuevo
// checklist, reminder de Glassdoor): el <select> se rearma cuando llegan.
// Gente que sigue en BEON. A quien ya pasó su último día no se le carga nada
// nuevo, pero sí sigue apareciendo en los eventos que se completan hacia atrás
// (Ambassador Week, Off Sites, Get Togethers), que por eso no usan este filtro.
function esPersonaActiva(p){ return !yaEgreso(p); }
function esEngineerActivo(p){ return esPersonaActiva(p)&&(p.fields['Rol en empresa']||'').trim()==='Engineer'; }
function nombresPersonas(filtro){
  const recs=filtro?(cachePersonasRaw||[]).filter(filtro):(cachePersonasRaw||[]);
  return [...new Set(recs.map(p=>p.fields.Nombre||'').filter(Boolean))].sort();
}
function opcionesPersonas(filtro,seleccionada){
  return`<option value="">Seleccioná una persona…</option>${nombresPersonas(filtro).map(n=>`<option value="${n}"${n===seleccionada?' selected':''}>${n}</option>`).join('')}`;
}
// Ambassador Week, Off Sites y Get Together se cargan muchas veces hacia atrás,
// así que no pueden listar solo al equipo de hoy: un Off Site de 2024 puede ser
// de alguien que ya no está. Pero mezclarlos en una lista sola hacía que al
// registrar algo de ahora aparecieran, entre medio, personas que hace rato no
// están en BEON.
//
// Van en dos grupos: primero el equipo, y los que se fueron al final, separados
// y rotulados. Se sigue pudiendo cargar el histórico, sin que estorben.
function opcionesPersonasPorEstado(seleccionada){
  const opt=n=>`<option value="${n}"${n===seleccionada?' selected':''}>${n}</option>`;
  const enBeon=nombresPersonas(p=>!yaEgreso(p));
  const exBeoners=nombresPersonas(yaEgreso);
  return `<option value="">Seleccioná una persona…</option>`
    +(enBeon.length?`<optgroup label="En BEON">${enBeon.map(opt).join('')}</optgroup>`:'')
    +(exBeoners.length?`<optgroup label="Ya no están en BEON">${exBeoners.map(opt).join('')}</optgroup>`:'');
}
// conOtro: el select se armó con buildSelectConOtro() y lleva su opción final.
// idProyectos: el form también trae un select de proyectos que rearmar.
async function montarSelectPersonas(id,filtro,conOtro,idProyectos){
  const sel=document.getElementById(id);
  if(!sel) return;
  if((cachePersonasRaw||[]).length&&(!idProyectos||(cacheProyectosRaw||[]).length)) return;
  sel.disabled=true;
  if(sel.options[0]&&!sel.options[0].value) sel.options[0].textContent='Cargando…';
  if(!await esperarDatosDelForm()) return;
  const selAhora=document.getElementById(id);
  if(!selAhora) return;
  selAhora.disabled=false;
  if(conOtro) poblarSelectConOtro(id,nombresPersonas(filtro));
  else if(filtro==='porEstado') selAhora.innerHTML=opcionesPersonasPorEstado(selAhora.value);
  else selAhora.innerHTML=opcionesPersonas(filtro,selAhora.value);
  if(idProyectos) fillProyectosSelect(idProyectos,document.getElementById(idProyectos)?.value);
}
function marcarSelectsPersonaCargando(cargando){
  ['f-per-proyecto','f-per-manager'].forEach(id=>{
    const sel=document.getElementById(id);
    if(!sel) return;
    sel.disabled=cargando;
    const placeholder=sel.options[0];
    if(placeholder&&!placeholder.value) placeholder.textContent=cargando?'Cargando…':'Seleccioná…';
  });
}

// esEdicion=true permite vaciar un campo para borrarlo; en alta simplemente se omite
function leerPersonaCompletaForm(esEdicion){
  const v=id=>document.getElementById(id)?.value||'';
  if(!v('f-per-nombre')){toast('El nombre es obligatorio',true);return null;}
  const fields={Nombre:v('f-per-nombre'),'Rol en empresa':v('f-per-rol')||'Engineer'};
  // El nivel solo se escribe si el form lo ofreció y hay un valor elegido. En
  // un alta se arranca en Spark; en una edición, NO se pone un default: si por
  // lo que sea el select no trae valor, hay que dejar el nivel como está en vez
  // de pisarlo con el más bajo.
  const nivelElegido=v('f-per-nivel');
  if(nivelElegido) fields['Nivel Loyalty']=nivelElegido;
  else if(!esEdicion) fields['Nivel Loyalty']='Spark';
  const setTexto=(campo,id)=>{const val=v(id);if(val) fields[campo]=val; else if(esEdicion) fields[campo]='';};
  const setTextoSelectOtro=(campo,id)=>{const val=valorSelectOtro(id);if(val) fields[campo]=val; else if(esEdicion) fields[campo]='';};
  setTexto('Mail','f-per-mail');
  setTextoSelectOtro('Proyecto','f-per-proyecto');
  setTextoSelectOtro('Área','f-per-area');
  Object.assign(fields,camposRoleYStack(esEdicion));
  setTexto('País','f-per-pais');
  setTexto('Ciudad','f-per-ciudad');
  setTextoSelectOtro('Manager','f-per-manager');
  setTexto('Comentarios','f-per-comentarios');
  const setFecha=(campo,id)=>{const val=v(id);if(val) fields[campo]=val; else if(esEdicion) fields[campo]=null;};
  setFecha('Fecha de ingreso','f-per-ingreso');
  setFecha('Fecha de cumpleaños','f-per-cumple');
  setFecha('Fecha de egreso','f-per-egreso');
  // Si no puede concederlo, el campo ni se manda: el servidor rechazaría el
  // pedido entero y se perdería el resto de la edición.
  if(typeof puedeConcederAcceso==='function'&&puedeConcederAcceso()) fields.Acceso=v('f-per-acceso')||null;
  return fields;
}
// Editar una persona ya creada — se abre desde la tarjeta del Kanban de
// Ingresos/Egresos, para no tener que completar datos aparte.
function abrirEdicionPersona(nombre){
  const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===nombre.trim());
  if(!persona){toast(`No encontré a "${nombre}" en Personas`,true);return;}
  _openFormModal({
    title:`Editar — ${nombre}`,
    html:()=>buildPersonaCompletaHTML(persona.fields,true),
    onMount:montarFormPersona,
    save:async()=>{
      const fields=leerPersonaCompletaForm(true);
      if(!fields) return false;
      // La fecha de egreso también se puede cargar desde acá, no solo desde el
      // form de offboarding: si no, por este camino los beneficios quedarían
      // corriendo. Solo cuando la fecha CAMBIA — guardar otro campo no tiene
      // por qué volver a tocar los beneficios.
      const egresoAntes=persona.fields['Fecha de egreso']||'';
      const egresoAhora=fields['Fecha de egreso']||'';
      const avisoCampos=await guardarPersonaAirtable('PATCH',`Personas/${persona.id}`,fields);
      if(egresoAhora&&egresoAhora!==egresoAntes){
        return `${avisoCampos||'Guardado ✓'}${textoBeneficiosCerrados(await cerrarBeneficiosPorEgreso(nombre,egresoAhora))}`;
      }
      if(!egresoAhora&&egresoAntes){
        // Se le quitó la fecha: vuelve a figurar activa, y lo que cerró el Hub
        // con esa fecha se reabre.
        return `${avisoCampos||'Guardado ✓'}${textoBeneficiosReabiertos(await reabrirBeneficiosPorEgreso(nombre,egresoAntes))}`;
      }
      return avisoCampos||true;
    },
  });
}

const FORMS={
  actividades:{title:'Registrar actividad virtual',html:()=>`
<div class="field-group"><label class="field-label">Evento *</label><input class="field-input" id="f-av-evento" placeholder="Ej: Bingo Halloween"></div>
<div class="field-group"><label class="field-label">Fecha *</label><input class="field-input" id="f-av-fecha" type="date" onchange="renderListaAsistentesAV()"></div>
<div class="field-group"><label class="field-label">Dirigido a *</label>
  <select class="field-input" id="f-av-grupo" onchange="renderListaAsistentesAV()">
    <option value="Todos">Todos</option>
    <option value="Engineers & Tech">Engineers &amp; Tech</option>
    <option value="Core Team">Core Team</option>
  </select>
  <div class="field-hint">Se usa para calcular el % de asistencia sobre el grupo correcto, no sobre toda la empresa.</div>
</div>
<div class="field-group">
  <label class="field-label">Asistentes *</label>
  <div class="field-hint" style="margin-top:0;margin-bottom:8px">Solo se muestra a quienes ya estaban activos en BEON en la Fecha elegida.</div>
  <div class="search-wrap" style="margin-bottom:8px">
    <i class="ti ti-search search-icon"></i>
    <input class="search-input" id="f-av-buscar" placeholder="Buscar persona…" oninput="filtrarListaAsistentesAV()">
  </div>
  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
    <span class="field-hint" id="f-av-contador">0 seleccionados</span>
    <button type="button" onclick="toggleSeleccionarTodosAV()" style="background:none;border:none;color:var(--blue);font-size:12px;font-weight:600;cursor:pointer">Seleccionar todos</button>
  </div>
  <div id="f-av-lista" style="max-height:220px;overflow-y:auto;border:1px solid var(--border);border-radius:9px;padding:6px 10px;"></div>
</div>
`,
    onMount:()=>{ avAsistentesPreseleccionados=new Set(); renderListaAsistentesAV(); },
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      const evento=v('f-av-evento').trim();
      const fecha=v('f-av-fecha');
      const grupo=v('f-av-grupo')||'Todos';
      if(!evento){toast('El evento es obligatorio',true);return false;}
      if(!fecha){toast('La fecha es obligatoria',true);return false;}
      const nombres=asistentesSeleccionadosAV();
      if(!nombres.length){toast('Seleccioná al menos un asistente',true);return false;}
      for(const nombre of nombres){
        const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===nombre.trim());
        if(!persona) continue;
        await atPost('Asistencia a Actividades',{Persona:[persona.id],Evento:evento,Fecha:fecha,Grupo:grupo});
      }
      return true;
    }},

  ambassadors:{title:'Registrar asistencia AW',
    onMount:()=>montarSelectPersonas('f-aw-persona','porEstado'),
    html:()=>{
    const ediciones=[...new Set(cacheAWRaw.map(r=>r.fields['Edición AW']||'').filter(Boolean))].sort();
    return`
<div class="field-group"><label class="field-label">Persona *</label>
  <select class="field-input" id="f-aw-persona" onchange="previewAWPct()">${opcionesPersonasPorEstado('')}</select>
</div>
<div class="field-group"><label class="field-label">Edición AW *</label>
  ${buildSelectConOtro('f-aw-edicion',ediciones,'','Ej: diciembre 2021')}
</div>
<div class="field-group"><label class="field-label">Acompañantes</label>
  <input class="field-input" id="f-aw-acomp" type="number" min="0" placeholder="0 si fue solo/a">
</div>
<div id="aw-pct-preview" style="padding:8px 0;font-size:12px;color:var(--text3)">Seleccioná una persona para ver la cobertura que le corresponde.</div>
`;},
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      if(!v('f-aw-persona')){toast('Seleccioná una persona',true);return false;}
      const edicion=valorSelectOtro('f-aw-edicion');
      if(!edicion){toast('La edición AW es obligatoria',true);return false;}
      const persona=cachePersonasRaw.find(p=>p.fields.Nombre===v('f-aw-persona'));
      const nivel=persona?.fields['Nivel Loyalty']||'Spark';
      const pctCalculado=calcPctVuelo(v('f-aw-persona'),nivel,cacheAWRaw);
      const fields={Persona:v('f-aw-persona'),'Edición AW':edicion,'Porcentaje cubierto':pctCalculado};
      if(v('f-aw-acomp')) fields['Acompañantes']=Number(v('f-aw-acomp'));
      await atPost('Ambassador Week',fields);return true;
    }},

  'beneficios-asignados':{title:'Asignar beneficio',html:()=>{
    return`
<div class="field-group"><label class="field-label">Persona *</label>
  <div class="search-wrap" style="margin-bottom:6px">
    <i class="ti ti-search search-icon"></i>
    <input class="search-input" id="f-ba-persona-buscar" placeholder="Buscar persona…" oninput="filtrarPersonaAsignacion()">
  </div>
  <select class="field-input" id="f-ba-persona" onchange="actualizarBeneficiosPorPersona()">
    <option value="">Seleccioná una persona…</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Beneficio *</label>
  <select class="field-input" id="f-ba-beneficio" onchange="actualizarMontoBenef();toggleCamposTerapia();toggleCamposLink();toggleCamposComentarios();actualizarAvisoAmpliacion();">
    <option value="">Seleccioná un beneficio…</option>
  </select>
  <div class="field-hint" id="f-ba-beneficio-hint" style="font-size:11px;color:var(--text3);padding:4px 0 0"></div>
</div>
<div class="benef-ya-tiene" id="f-ba-ya-tiene" style="display:none"></div>
<div class="field-group"><label class="field-label" id="f-ba-monto-label">Monto ($)</label>
  <input class="field-input" id="f-ba-monto" type="number" min="0" placeholder="Se autocompleta si el beneficio tiene valor fijo" oninput="actualizarLabelMontoBenef()">
</div>
<div class="field-group"><label class="field-label">Fecha activación</label><input class="field-input" id="f-ba-fecha" type="date"></div>
<div id="fg-ba-terapia" style="display:none">
  <div class="field-group"><label class="field-label">Frecuencia</label>
    <select class="field-input" id="f-ba-frecuencia">
      <option value="">Seleccioná…</option>
      <option value="Semanal">Semanal</option>
      <option value="Quincenal">Quincenal</option>
      <option value="Mensual">Mensual</option>
      <option value="Otro">Otro</option>
    </select>
  </div>
  <div class="field-group"><label class="field-label">Profesional asignado</label><input class="field-input" id="f-ba-profesional" placeholder="Nombre del/de la profesional"></div>
</div>
<div id="fg-ba-comentarios" style="display:none">
  <div class="field-group"><label class="field-label">Comentarios</label>
    <textarea class="field-input" id="f-ba-comentarios" placeholder="Ej: cuándo la rinde, si el monto es estimado, quién la aprobó…"></textarea>
  </div>
</div>
<div id="fg-ba-curso" style="display:none">
  <div class="field-group"><label class="field-label" id="f-ba-curso-label">Curso</label><input class="field-input" id="f-ba-curso-nombre" placeholder="Ej: CompTIA Pentest+ PT0-002 (Ethical Hacking)"></div>
  <div class="field-hint" id="f-ba-curso-hint" style="font-size:11px;color:var(--text3);padding:0 0 8px">El Quarter se calcula solo a partir de la Fecha activación — no hace falta escribirlo.</div>
</div>
<div id="fg-ba-link" style="display:none">
  <div class="field-group"><label class="field-label">Link</label><input class="field-input" id="f-ba-link" type="url" placeholder="https://…"></div>
</div>
<div class="field-hint" style="font-size:11px;color:var(--text3);padding:0 0 8px">Si el beneficio tiene valor fijo en el catálogo, se autocompleta. Podés modificarlo.</div>
`;},
    onMount:()=>{ filtrarPersonaAsignacion(); actualizarBeneficiosPorPersona(); },
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      const nombrePersona=v('f-ba-persona'), nombreBeneficio=v('f-ba-beneficio');
      if(!nombrePersona){toast('La persona es obligatoria',true);return false;}
      if(!nombreBeneficio){toast('El beneficio es obligatorio',true);return false;}
      const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===nombrePersona.trim());
      const beneficio=cacheBeneficiosRaw.find(b=>b.fields.Beneficio===nombreBeneficio);
      if(!persona||!beneficio){toast('No se encontró la persona o el beneficio seleccionado',true);return false;}
      // Persona y Beneficio son linked records en Airtable — van como array de IDs, no como texto.
      const fields={Persona:[persona.id],Beneficio:[beneficio.id],Estado:'Activo'};
      const fecha=v('f-ba-fecha');
      if(fecha) fields['Fecha activación']=fecha;
      if(v('f-ba-monto')) fields.Monto=Number(v('f-ba-monto'));
      if(esBeneficioTerapia(nombreBeneficio)){
        if(v('f-ba-frecuencia')) fields.Frecuencia=v('f-ba-frecuencia');
        if(v('f-ba-profesional')) fields['Profesional Asignado']=v('f-ba-profesional');
      }
      // Mismo criterio que lo que MUESTRA el form (toggleCamposLink): con la
      // condición más angosta, el nombre de una certificación se escribía, se
      // veía en el form y se perdía al guardar.
      if(esBeneficioConNombrePropio(nombreBeneficio)&&v('f-ba-curso-nombre')) fields.Curso=v('f-ba-curso-nombre');
      // El Link lo comparten Udemy (curso) y Blogpost (publicación).
      if(esBeneficioConLink(nombreBeneficio)&&v('f-ba-link')) fields.Link=v('f-ba-link');
      // esBeneficioConComentario y no esBeneficioCertifications: el campo se
      // MUESTRA para todos los que lo tienen (ver toggleCamposComentarios),
      // así que con la condición más angosta el comentario de un Hardware
      // Bonus se escribía, se veía en el form y se perdía al guardar.
      if(esBeneficioConComentario(nombreBeneficio)&&v('f-ba-comentarios')){
        fields.Comentarios=v('f-ba-comentarios');
      }
      if(esBeneficioConQuarterAuto(nombreBeneficio)&&fecha) fields.Quarter=quarterLabel(fecha);
      await atPost('Beneficios Asignados',fields);
      sendSlack(`🎁 *Beneficio asignado en el Hub*\n${nombrePersona} — ${nombreBeneficio}`);
      return true;
    }},

  beneficios:{title:'Nuevo beneficio al catálogo',html:()=>`
<div class="field-group"><label class="field-label">Nombre *</label><input class="field-input" id="f-nombre" placeholder="Ej: Prepaga médica"></div>
<div class="field-group"><label class="field-label">Grupo</label>
  <select class="field-input" id="f-grupo">
    <option value="Ambos">Ambos grupos</option>
    <option value="Engineers">Engineers</option>
    <option value="Core Team">Core Team</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Categoría</label>
  <select class="field-input" id="f-cat">
    <option>Salud</option><option>Bienestar</option><option>Aprendizaje</option><option>Tiempo</option><option>Equipamiento</option><option>Otro</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Nivel mínimo Loyalty</label>
  <select class="field-input" id="f-loyalty">
    <option value="">Todos los niveles</option>
    <option value="Spark">⚡ Spark</option>
    <option value="Ray">☀️ Ray</option>
    <option value="Lightning">🌩 Lightning</option>
    <option value="Thunder">🌪 Thunder</option>
    <option value="Storm">🌊 Storm</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Valor mensual ($)</label><input class="field-input" id="f-valor" type="number" min="0" placeholder="Ej: 4200 — dejá vacío si no tiene valor fijo"></div>
<div class="field-group"><label class="field-label">Descripción</label><textarea class="field-input" id="f-desc" placeholder="Breve descripción del beneficio"></textarea></div>`,
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      if(!v('f-nombre')){toast('El nombre es obligatorio',true);return false;}
      const fields={Beneficio:v('f-nombre'),Grupo:v('f-grupo'),Categoría:v('f-cat'),Descripción:v('f-desc'),Estado:'Activo'};
      if(v('f-loyalty')) fields['Nivel Loyalty']=v('f-loyalty');
      if(v('f-valor')) fields.Valor=Number(v('f-valor'));
      await atPost('Beneficios',fields);return true;
    }},

  gettogether:{title:'Registrar Get Together',
    onMount:()=>montarSelectPersonas('f-gt-persona','porEstado',false,'f-gt-proyecto'),
    html:()=>{
    const proyectos=proyectosDelCache();
    const paises=[...new Set(cacheGetTogetherRaw.map(r=>r.fields['País']||'').filter(Boolean))].sort();
    return`
<div class="field-group"><label class="field-label">BEONer *</label>
  <select class="field-input" id="f-gt-persona">${opcionesPersonasPorEstado('')}</select>
</div>
<div class="field-group"><label class="field-label">País *</label>
  ${buildSelectConOtro('f-gt-pais',paises,'','Ej: Argentina')}
</div>
<div class="field-group"><label class="field-label">Ciudad *</label><input class="field-input" id="f-gt-ciudad" placeholder="Ej: Buenos Aires"></div>
<div class="field-group"><label class="field-label">Proyecto</label>
  <select class="field-input" id="f-gt-proyecto">
    <option value="">Sin proyecto</option>
    ${proyectos.map(p=>`<option value="${p}">${p}</option>`).join('')}
  </select>
</div>
<div class="field-group"><label class="field-label">Fecha *</label><input class="field-input" id="f-gt-fecha" type="date"></div>
`;},
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      if(!v('f-gt-persona')){toast('Seleccioná una persona',true);return false;}
      const pais=valorSelectOtro('f-gt-pais');
      if(!pais){toast('El país es obligatorio',true);return false;}
      if(!v('f-gt-ciudad')){toast('La ciudad es obligatoria',true);return false;}
      if(!v('f-gt-fecha')){toast('La fecha es obligatoria',true);return false;}
      const fields={BEONer:v('f-gt-persona'),'País':pais,Ciudad:v('f-gt-ciudad'),Fecha:v('f-gt-fecha')};
      if(v('f-gt-proyecto')) fields.Proyecto=v('f-gt-proyecto');
      await atPost('Get Together',fields);return true;
    }},

  engineers:{title:'Nueva persona',html:()=>buildPersonaCompletaHTML(),
    onMount:montarFormPersona,
    save:async()=>{
      const fields=leerPersonaCompletaForm(false);
      if(!fields) return false;
      return (await guardarPersonaAirtable('POST','Personas',fields))||true;
    }},

  proyectos:{title:'Nuevo proyecto',html:()=>`
<div class="field-group"><label class="field-label">Nombre *</label><input class="field-input" id="f-proy-nombre" placeholder="Ej: Atlas"></div>
<div class="field-group"><label class="field-label">Fecha de inicio</label><input class="field-input" id="f-proy-fecha" type="date"></div>
<div class="field-group"><label class="field-label">Estado</label>
  <select class="field-input" id="f-proy-estado" onchange="toggleFechaFinProyecto('f-proy')">
    ${PROYECTO_ESTADOS.map(e=>`<option value="${e}">${e}</option>`).join('')}
  </select>
</div>
${campoFechaFinProyecto('f-proy','Activo','')}`,
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      if(!v('f-proy-nombre')){toast('El nombre es obligatorio',true);return false;}
      const fields={Proyecto:v('f-proy-nombre'),Estado:v('f-proy-estado')||'Activo'};
      if(v('f-proy-fecha')) fields['Fecha de Inicio']=v('f-proy-fecha');
      const fin=fechaFinAGuardar(fields.Estado,v('f-proy-fin'),null);
      if(fin) fields['Fecha de fin']=fin;
      await atPost('Proyectos',fields);return true;
    }},

  // "Nuevo ingreso" es la carga más completa — mismos campos que "Nueva persona".
  // El checklist en el Kanban se crea solo al recargar (sincronizarPersonasEnKanban),
  // ya con el proyecto/mail/país copiados para que se vean en la tarjeta.
  ingresos:{title:'Nuevo ingreso',html:()=>buildPersonaCompletaHTML(),
    onMount:montarFormPersona,
    save:async()=>{
      const fields=leerPersonaCompletaForm(false);
      if(!fields) return false;
      return (await guardarPersonaAirtable('POST','Personas',fields))||true;
    }},

  // Carga silenciosa para gente que ya no está en BEON — mismo form que
  // "Nueva persona" pero mostrando también Fecha de egreso, que es la que
  // sincronizarPersonasEnKanban() usa para reconocer que es un alta histórica
  // y así NO crear tarjeta de Kanban ni mandar el Slack de "Nuevo ingreso".
  historico:{title:'Cargar persona histórica',html:()=>`
<div class="field-hint" style="margin-bottom:14px">Para gente que ya no está en BEON. No se crea tarjeta en los Kanban de Ingresos/Egresos ni se avisa por Slack — queda cargada en silencio para poder asignarle después los eventos a los que asistió mientras estuvo.</div>
`+buildPersonaCompletaHTML({},true,true),
    onMount:montarFormPersona,
    save:async()=>{
      const fields=leerPersonaCompletaForm(false);
      if(!fields) return false;
      delete fields['Nivel Loyalty']; // no aplica a alguien que ya no está — no se pide en este form
      if(!fields['Fecha de egreso']){toast('La fecha de egreso es obligatoria en una carga histórica',true);return false;}
      return (await guardarPersonaAirtable('POST','Personas',fields))||true;
    }},

  egresos:{title:'Nuevo offboarding',
    // Solo gente activa hoy — alguien que ya tiene Fecha de egreso cargada no
    // tiene que volver a aparecer acá (ver yaEgreso() en js/personas.js).
    onMount:()=>montarSelectPersonas('f-egr-persona',esPersonaActiva),
    html:()=>`
<div class="field-group"><label class="field-label">Persona *</label>
  <select class="field-input" id="f-egr-persona">
    ${opcionesPersonas(esPersonaActiva)}
  </select>
</div>
<div class="field-group"><label class="field-label">Fecha de aviso *</label><input class="field-input" id="f-egr-fecha" type="date"></div>
<div class="field-group"><label class="field-label">Fecha del último día *</label><input class="field-input" id="f-egr-ultimo-dia" type="date"></div>
<div class="field-hint">A partir de esa fecha, la persona deja de contar como activa en Personas.</div>
`,
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      const nombre=v('f-egr-persona');
      if(!nombre){toast('La persona es obligatoria',true);return false;}
      if(!v('f-egr-fecha')){toast('La fecha de aviso es obligatoria',true);return false;}
      if(!v('f-egr-ultimo-dia')){toast('La fecha del último día es obligatoria',true);return false;}
      await atPost('Checklist',{Persona:nombre,Tipo:'Egreso',Fecha:v('f-egr-fecha'),EstadoKanban:'Aviso dado'});
      const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===nombre.trim());
      if(persona) await atPatch(`Personas/${persona.id}`,{'Fecha de egreso':v('f-egr-ultimo-dia')});
      // Sus beneficios dejan de correr con ella. Hacerlo acá es lo que evita
      // que dependa de que alguien se acuerde de marcarlos a mano después.
      const cerrados=await cerrarBeneficiosPorEgreso(nombre,v('f-egr-ultimo-dia'));
      sendSlack(`👋 *Offboarding registrado en el Hub*\n${nombre} — último día: ${fmt(v('f-egr-ultimo-dia'))}`);
      // Refresca el board de Offboarding ya mismo — si esperamos al loadAll()
      // genérico (recarga todo el Hub en cadena), la tarjeta nueva tarda
      // varios segundos en aparecer y da la sensación de que no se guardó.
      await loadKanbanEgresos();
      return `Offboarding registrado ✓${textoBeneficiosCerrados(cerrados)}`;
    }},

  checklist:{title:'Nuevo checklist',
    onMount:()=>montarSelectPersonas('f-cl-persona',esPersonaActiva,true),
    html:()=>{
    const personas=nombresPersonas(esPersonaActiva);
    return`
<div class="field-group"><label class="field-label">Tipo *</label>
  <select class="field-input" id="f-tipo" onchange="toggleRol()">
    <option value="Ingreso">Ingreso</option>
    <option value="Egreso">Offboarding</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Persona *</label>
  ${buildSelectConOtro('f-cl-persona',personas,'','Nombre de la persona')}
</div>
<div class="field-group" id="fg-rol"><label class="field-label">Rol</label>
  <select class="field-input" id="f-cl-rol">
    <option value="Engineer">Engineer</option>
    <option value="Core Team">Core Team</option>
    <option value="Ambos">Ambos</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Fecha *</label><input class="field-input" id="f-cl-fecha" type="date"></div>
<div class="field-hint" id="rem-preview">El checklist se inicia en la primera etapa y se completa desde el Kanban de Ingresos/Egresos.</div>
`;},
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      const tipo=v('f-tipo')||'Ingreso';
      const persona=valorSelectOtro('f-cl-persona');
      if(!persona){toast('La persona es obligatoria',true);return false;}
      if(!v('f-cl-fecha')){toast('La fecha es obligatoria',true);return false;}
      const fields={Persona:persona,Tipo:tipo,Fecha:v('f-cl-fecha'),EstadoKanban:tipo==='Egreso'?'Aviso dado':'Pre-ingreso'};
      if(tipo==='Ingreso') fields.Rol=v('f-cl-rol')||'Engineer';
      await atPost('Checklist',fields);return true;
    }},

  reviews:{title:'Nuevo reminder de Glassdoor',
    onMount:()=>montarSelectPersonas('f-rv-persona',esEngineerActivo),
    html:()=>`
<div class="field-group" id="fg-rv-persona"><label class="field-label">Persona *</label>
  <select class="field-input" id="f-rv-persona">
    ${opcionesPersonas(esEngineerActivo)}
  </select>
</div>
<div class="field-group"><label class="field-label">Fecha *</label><input class="field-input" id="f-rv-fecha" type="date"></div>
`,
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      const fecha=v('f-rv-fecha');
      if(!fecha){toast('La fecha es obligatoria',true);return false;}
      const persona=v('f-rv-persona');
      if(!persona){toast('Seleccioná una persona',true);return false;}
      const evento=`📝 Review Glassdoor — ${persona}`;
      await atPost('Eventos',{Evento:evento,Tipo:'Glassdoor',Fecha:fecha,Estado:'Pendiente'});
      sendSlack(`📝 *Reminder de Glassdoor creado*\n${persona} — a solicitar el ${fmt(fecha)}`);
      return true;
    }},

  tareas:{title:'Nueva tarea',html:()=>{
    const personas=personasAreaPeople();
    return`
<div class="field-group"><label class="field-label">Título *</label><input class="field-input" id="f-tar-titulo" placeholder="Ej: Preparar presentación AW"></div>
<div class="field-group"><label class="field-label">Asignado a *</label>
  <select class="field-input" id="f-tar-asignado">
    <option value="">Seleccioná una persona…</option>
    ${personas.map(n=>`<option value="${n}">${n}</option>`).join('')}
  </select>
  ${!personas.length?'<div class="field-hint" style="color:var(--critical)">No hay nadie con Área = "People" cargado en Airtable todavía — completá ese campo en Personas para poder asignar tareas.</div>':''}
</div>
<div class="field-group">
  <label class="field-label">Fecha límite *</label>
  <div style="display:flex;gap:8px;">
    <input class="field-input" id="f-tar-fecha" type="date" style="flex:1" onchange="actualizarHintRepeticionTarea()">
    <input class="field-input" id="f-tar-hora" type="time" style="flex:0 0 110px" title="Horario (opcional)">
    <button type="button" class="repeat-toggle-btn" id="f-tar-repetir-btn" title="Configurar repetición" onclick="toggleRepeticionTarea()"><i class="ti ti-repeat"></i></button>
  </div>
  <div class="repeat-panel" id="f-tar-repeat-panel" style="display:none">
    <label class="field-label" style="margin-bottom:5px">Repetir</label>
    <select class="field-input" id="f-tar-frecuencia" onchange="onFrecuenciaTareaChange()">
      <option value="">No repetir</option>
      <option value="diaria">Diariamente</option>
      <option value="semanal">Semanalmente</option>
      <option value="mensual">Mensualmente</option>
      <option value="anual">Anualmente</option>
      <option value="personalizada">Personalizado…</option>
    </select>
    <div id="f-tar-personalizado-row" class="personalizado-row" style="display:none">
      <span>Repetir cada</span>
      <input class="field-input" id="f-tar-intervalo" type="number" min="1" value="1" style="width:60px" oninput="actualizarHintRepeticionTarea()">
      <select class="field-input" id="f-tar-unidad" style="width:auto" onchange="onUnidadPersonalizadaChange()">
        <option value="dia">día(s)</option>
        <option value="semana">semana(s)</option>
        <option value="mes">mes(es)</option>
        <option value="anio">año(s)</option>
      </select>
    </div>
    <div id="f-tar-dias-row" class="dias-semana-row" style="display:none">
      ${DIAS_SEMANA_ES.map((d,i)=>`<button type="button" class="dia-chip" data-dia="${DIAS_SEMANA_VALORES[i]}" onclick="toggleDiaTarea(this)">${d}</button>`).join('')}
    </div>
    <div id="f-tar-cantidad-row" class="personalizado-row" style="display:none">
      <span>Termina después de</span>
      <input class="field-input" id="f-tar-cantidad" type="number" min="1" max="104" value="10" style="width:60px" oninput="actualizarHintRepeticionTarea()">
      <span>repeticiones</span>
    </div>
    <div class="field-hint" id="f-tar-repeat-hint"></div>
  </div>
</div>
<div class="field-group"><label class="field-label">Descripción</label><textarea class="field-input" id="f-tar-desc" placeholder="Detalles de la tarea"></textarea></div>
`;},
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      const titulo=v('f-tar-titulo'),asignado=v('f-tar-asignado'),fecha=v('f-tar-fecha'),hora=v('f-tar-hora');
      if(!titulo){toast('El título es obligatorio',true);return false;}
      if(!asignado){toast('Asigná la tarea a alguien',true);return false;}
      if(!fecha){toast('La fecha límite es obligatoria',true);return false;}
      const campos={Título:titulo,Asignado:asignado,Fecha:fecha,Descripción:v('f-tar-desc'),Estado:'Por hacer'};
      if(hora) campos.Hora=hora;
      const frecuencia=v('f-tar-frecuencia');
      if(frecuencia){
        const config={frecuencia,dias:diasSemanaSeleccionados()};
        if(frecuencia==='personalizada'){
          config.intervalo=Math.max(1,Number(v('f-tar-intervalo'))||1);
          config.unidad=v('f-tar-unidad')||'dia';
          config.restantes=Math.max(1,Math.min(104,Number(v('f-tar-cantidad'))||10));
        }
        campos.RepeticionConfig=JSON.stringify(config);
      }
      await atPost('Tareas',campos);
      sendSlack(`✅ *Nueva tarea asignada*\n*${titulo}* — ${asignado} (vence el ${fmt(fecha)})${frecuencia?`\n🔁 Se repite — la siguiente se crea sola cuando la marques como Hecha`:''}`);
      return true;
    }},

  offsites:{title:'Registrar Off Site',
    onMount:()=>montarSelectPersonas('f-os-persona','porEstado',false,'f-os-proyecto'),
    html:()=>{
    const proyectos=proyectosDelCache();
    return`
<div class="field-group"><label class="field-label">Persona *</label>
  <select class="field-input" id="f-os-persona">${opcionesPersonasPorEstado('')}</select>
</div>
<div class="field-group"><label class="field-label">Proyecto</label>
  <select class="field-input" id="f-os-proyecto">
    <option value="">Sin proyecto</option>
    ${proyectos.map(p=>`<option value="${p}">${p}</option>`).join('')}
  </select>
</div>
<div class="field-group"><label class="field-label">Destino *</label><input class="field-input" id="f-os-destino" placeholder="Ej: Miami, USA"></div>
<div class="field-group"><label class="field-label">Fecha inicio *</label><input class="field-input" id="f-os-inicio" type="date"></div>
<div class="field-group"><label class="field-label">Fecha fin *</label><input class="field-input" id="f-os-fin" type="date"></div>
<div class="field-group"><label class="field-label">Descripción</label><textarea class="field-input" id="f-os-desc" placeholder="Notas del viaje"></textarea></div>
`;},
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      if(!v('f-os-persona')){toast('La persona es obligatoria',true);return false;}
      if(!v('f-os-destino')){toast('El destino es obligatorio',true);return false;}
      if(!v('f-os-inicio')||!v('f-os-fin')){toast('Las fechas de inicio y fin son obligatorias',true);return false;}
      const fields={Persona:v('f-os-persona'),Destino:v('f-os-destino'),'Fecha inicio':v('f-os-inicio'),'Fecha fin':v('f-os-fin')};
      if(v('f-os-proyecto')) fields.Proyecto=v('f-os-proyecto');
      if(v('f-os-desc')) fields.Descripción=v('f-os-desc');
      await atPost('Off Sites',fields);
      sendSlack(`✈️ *Off Site registrado en el Hub*\n${v('f-os-persona')} — ${v('f-os-destino')} (${fmt(v('f-os-inicio'))} → ${fmt(v('f-os-fin'))})`);
      return true;
    }},

  // Accesible desde cualquier pantalla (botón en el sidebar, no depende de
  // ninguna sección) — Persona/Mail se completan solos con la sesión activa.
  // El aviso a Slack sale de textoFeedbackSlack() (más abajo en este archivo).
  // sinRecargar: el feedback no alimenta ninguna sección, así que no hace
  // falta el loadAll() que corre saveRecord() por defecto — ver el porqué allá.
  feedback:{title:'Enviar feedback',sinRecargar:true,html:()=>`
<div class="field-group"><label class="field-label">Categoría *</label>
  <select class="field-input" id="f-fb-categoria">
    <option value="Sugerencia">Sugerencia</option>
    <option value="Bug">Bug</option>
    <option value="Otro">Otro</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Mensaje *</label><textarea class="field-input" id="f-fb-mensaje" placeholder="Contanos qué mejorarías, qué encontraste raro, o qué te gustaría que el Hub tenga…" rows="5"></textarea></div>
`,
    save:async()=>{
      const v=id=>document.getElementById(id)?.value||'';
      const mensaje=v('f-fb-mensaje').trim();
      if(!mensaje){toast('El mensaje es obligatorio',true);return false;}
      const u=usuarioActual();
      const hoy=new Date().toISOString().slice(0,10);
      const categoria=v('f-fb-categoria')||'Otro';
      const textoSlack=textoFeedbackSlack(categoria,u,mensaje);
      // El aviso a Slack va SIEMPRE, incluso si Airtable rechaza el guardado
      // (típicamente porque falta la tabla "Feedback" o alguno de sus campos).
      // Antes atPost() tiraba antes de llegar acá y el feedback se perdía
      // entero: la persona veía un error y su mensaje no quedaba en ningún
      // lado. Slack es justamente el canal por el que People Ops se entera, así
      // que es el peor momento para no mandarlo.
      try{
        await atPost(TABLA_FEEDBACK,{Fecha:hoy,Persona:u.nombre||u.email||'',Mail:u.email||'',Categoría:categoria,Mensaje:mensaje});
      }catch(err){
        console.error('No se pudo guardar el feedback en Airtable:',err.message);
        await sendSlack(`${textoSlack}\n\n_⚠️ No se pudo guardar en la tabla "Feedback" de Airtable: ${err.message}_`,'feedback');
        toast('Tu feedback llegó a People Ops por Slack, pero no se pudo guardar en Airtable. Ya estamos avisados.',true);
        return false; // no muestra "Guardado ✓", porque no se guardó
      }
      sendSlack(textoSlack,'feedback');
      return true;
    }}
};
FORMS.coreteam=FORMS.engineers; // Engineers & Tech y Core Team comparten el mismo alta de persona

// ─── Feedback de la plataforma ────────────────────────────────────────────────
// El nombre de la tabla en Airtable es "Feedback - Plataforma", con guión y
// espacios. No es "Feedback" (así estaba antes, y Airtable respondía 403
// INVALID_PERMISSIONS_OR_MODEL_NOT_FOUND, que se lee como un problema de
// permisos y no de nombre) ni "Eventos Feedback", que es otra tabla distinta:
// esa guarda el puntaje de satisfacción de cada evento (ver js/eventos.js).
const TABLA_FEEDBACK='Feedback - Plataforma';

const FEEDBACK_EMOJI={Sugerencia:'💡',Bug:'🐛',Otro:'💬'};

// Arma el texto del aviso. Separada del save() para poder testearla sin DOM.
// El mensaje del usuario va como blockquote de Slack: hay que prefijar CADA
// línea con "> ", porque si el feedback es multilínea Slack solo citaría la
// primera y el resto saldría como texto suelto pegado al aviso.
function textoFeedbackSlack(categoria,usuario,mensaje){
  const cat=categoria||'Otro';
  const nombre=(usuario?.nombre||'').trim();
  const mail=(usuario?.email||'').trim();
  const quien=nombre&&mail?`${nombre} · ${mail}`:(nombre||mail||'Alguien del equipo');
  const cita=String(mensaje||'').trim().split('\n').map(l=>`> ${l}`).join('\n');
  return `${FEEDBACK_EMOJI[cat]||'💬'} *Nuevo feedback en el Hub — ${cat}*\n${quien}\n${cita}`;
}

// ─── ROLE Y TECH STACK ───────────────────────────────────────────────────────
// Tech Stack usa chips: varias opciones, un input que busca y, si no hay
// coincidencia, agrega una nueva con Enter. Role es un select (ver abajo).
const CHIPS_PERSONA={
  'f-per-stack':{placeholder:'Buscar o agregar (ej: React, AWS, Cypress)'},
};
function buildChipsPersonaHTML(id,actuales,cargados){
  const cfg=CHIPS_PERSONA[id];
  // Los que ya tiene esta persona van primero aunque no estén en el catálogo
  // (por ejemplo si se los cargaron a mano en Airtable con otro nombre).
  const opciones=[...new Set([...actuales,...cargados])];
  const chip=t=>`<label class="roltec-chip"><input type="checkbox" value="${escaparHtml(t)}"${actuales.includes(t)?' checked':''}>${escaparHtml(t)}</label>`;
  // El buscador va ARRIBA: con más de cien opciones, abajo quedaba fuera de
  // la vista y había que scrollear la lista entera para encontrarlo.
  return`<div id="${id}" data-roltec="1">
    <input class="field-input" id="${id}-nuevo" placeholder="${cfg.placeholder}" oninput="filtrarChipsPersona('${id}')" onkeydown="if(event.key==='Enter'){event.preventDefault();agregarChipPersona('${id}');}">
    <div id="${id}-aviso" style="display:none;font-size:11px;color:var(--text3);padding:4px 0 0"></div>
    <div class="roltec-chips" style="margin-top:8px">${opciones.map(chip).join('')}<button type="button" class="roltec-otro" onclick="enfocarChipNuevo('${id}')" title="Cargar uno que todavía no está en la lista">+ Otro</button></div>
  </div>`;
}
// Role: uno solo, de la lista de People (ROLES_CATALOGO) → un select. Para un
// rol que todavía no está en la lista, "Otro (escribir a mano)" abre un input,
// igual que en Área. Lo que la persona ya tenga fuera del catálogo (de la
// época de "Rol técnico", o cargado a mano) se abre en "Otro" con el texto
// puesto, así no se pierde al guardar sin querer.
function buildRolesTecnicosHTML(v){
  const actuales=rolesTecnicos({fields:v||{}});
  const principal=rolDelCatalogo(actuales.find(x=>rolDelCatalogo(x)!==null)||actuales[0]||'')??(actuales[0]||'');
  const esOtro=!!principal&&rolDelCatalogo(principal)===null;
  const opt=r=>`<option value="${escaparHtml(r)}"${r===principal?' selected':''}>${escaparHtml(r)}</option>`;
  const aviso=actuales.length>1
    ?`Tenía ${actuales.join(', ')} de cuando era "Rol técnico". Elegí su rol y pasá lo demás a Tech Stack; si no tocás este campo, queda como está.`:'';
  return`<select class="field-input" id="f-per-role" data-inicial="${escaparHtml(principal)}" data-cantidad="${actuales.length}" onchange="cambioRolePersona()">
    <option value="">Sin cargar</option>
    ${ROLES_CATALOGO.map(opt).join('')}
    <option value="__otro__"${esOtro?' selected':''}>Otro (escribir a mano)</option>
  </select>
  <input class="field-input" id="f-per-role-otro" placeholder="Escribí el rol (ej: Scrum Master)" value="${esOtro?escaparHtml(principal):''}" style="margin-top:8px;display:${esOtro?'block':'none'}" oninput="document.getElementById('f-per-role-aviso').style.display='none'">
  <div id="f-per-role-aviso" style="${aviso?'':'display:none;'}font-size:11px;color:var(--amber);padding:4px 0 0">${escaparHtml(aviso)}</div>`;
}
// El nombre tal como está en el catálogo (sin importar mayúsculas), o null si
// no está. Así "qa engineer" escrito en "Otro" se guarda como "QA Engineer".
function rolDelCatalogo(x){
  const t=String(x||'').trim().toLowerCase();
  return t?(ROLES_CATALOGO.find(r=>r.toLowerCase()===t)??null):null;
}
function cambioRolePersona(){
  const sel=document.getElementById('f-per-role');
  const otro=document.getElementById('f-per-role-otro');
  const aviso=document.getElementById('f-per-role-aviso');
  if(otro){
    otro.style.display=sel?.value==='__otro__'?'block':'none';
    if(sel?.value==='__otro__') otro.focus();
  }
  if(aviso) aviso.style.display='none';
}
// Tech Stack: primero el catálogo (en el orden de People), después lo que
// haya cargado fuera de él. Lo que ya tiene la persona va adelante de todo.
function buildTechStackHTML(v){
  const actuales=techStack({fields:v||{}});
  const opciones=[...TECH_STACK_CATALOGO];
  const yaEsta=x=>opciones.some(o=>o.toLowerCase()===x.toLowerCase());
  techStacksCargados().forEach(x=>{ if(!yaEsta(x)) opciones.push(x); });
  const elegidos=actuales.map(x=>opciones.find(o=>o.toLowerCase()===x.toLowerCase())||x);
  return buildChipsPersonaHTML('f-per-stack',elegidos,opciones);
}

// "Otro" no abre nada aparte: lleva al mismo input, que es donde se escribe el
// valor nuevo. Existe porque sin él la posibilidad no se ve — el input parece
// solo un buscador.
function enfocarChipNuevo(id){
  const input=document.getElementById(`${id}-nuevo`);
  const aviso=document.getElementById(`${id}-aviso`);
  if(!input) return;
  input.focus();
  if(aviso&&!input.value.trim()){
    aviso.style.display='block';
    aviso.textContent='Escribí el nuevo y apretá Enter — queda disponible para el resto del equipo.';
  }
}

// Tipear filtra; si no queda ninguno, Enter lo crea. Los ya tildados no se
// esconden nunca: perder de vista lo elegido es peor que un chip de más.
function filtrarChipsPersona(id){
  const q=(document.getElementById(`${id}-nuevo`)?.value||'').trim().toLowerCase();
  const cont=document.querySelector(`#${id} .roltec-chips`);
  const aviso=document.getElementById(`${id}-aviso`);
  if(!cont) return;
  let coincidencias=0, exacto=false;
  cont.querySelectorAll('.roltec-chip').forEach(chip=>{
    const check=chip.querySelector('input[type=checkbox]');
    const valor=(check?.value||'').toLowerCase();
    if(valor===q) exacto=true;
    const coincide=!q||valor.includes(q);
    if(coincide&&q) coincidencias++;
    chip.style.display=(coincide||check?.checked)?'':'none';
  });
  if(!aviso) return;
  if(q&&!exacto){
    aviso.style.display='block';
    aviso.textContent=coincidencias?`Enter para agregar «${q}» como nuevo`:`No hay ninguno que coincida — Enter para agregar «${q}»`;
  } else {
    aviso.style.display='none';
  }
}

// Suma lo escrito como un chip más, ya tildado. No se guarda nada acá: recién
// se escribe cuando se guarda la persona.
function agregarChipPersona(id){
  const input=document.getElementById(`${id}-nuevo`);
  const cont=document.querySelector(`#${id} .roltec-chips`);
  if(!input||!cont) return;
  const valor=(input.value||'').trim();
  if(!valor) return;
  let check=[...cont.querySelectorAll('input[type=checkbox]')]
    .find(c=>c.value.toLowerCase()===valor.toLowerCase());
  if(!check){
    const label=document.createElement('label');
    label.className='roltec-chip';
    check=document.createElement('input');
    check.type='checkbox'; check.value=valor;
    label.append(check,document.createTextNode(valor));
    cont.insertBefore(label,cont.querySelector('.roltec-otro'));
  }
  check.checked=true;
  input.value='';
  filtrarChipsPersona(id); // vuelve a mostrar todos, ya sin el filtro escrito
}

// undefined = el form no tiene el campo, no se toca nada.
function leerChipsPersona(id){
  const cont=document.getElementById(id);
  if(!cont) return undefined;
  const marcados=[...cont.querySelectorAll('input[type=checkbox]')].filter(c=>c.checked).map(c=>c.value);
  // Lo que quedó escrito y sin confirmar con Enter también cuenta: nadie
  // debería perder lo que tipeó por no apretar una tecla.
  const pendiente=(document.getElementById(`${id}-nuevo`)?.value||'').trim();
  if(pendiente&&!marcados.some(m=>m.toLowerCase()===pendiente.toLowerCase())) marcados.push(pendiente);
  return marcados;
}
// Devuelve [] / [rol], o undefined si no hay que tocar Role: el form no tiene
// el campo, o la persona tenía varios valores viejos y nadie cambió el select
// (escribir uno solo borraría los otros sin que nadie lo haya decidido).
function leerRolesTecnicosForm(){
  const sel=document.getElementById('f-per-role');
  if(!sel) return undefined;
  const escrito=(document.getElementById('f-per-role-otro')?.value||'').trim();
  const valor=sel.value==='__otro__'?(rolDelCatalogo(escrito)??escrito):(sel.value||'');
  if(Number(sel.dataset.cantidad||0)>1&&valor===(sel.dataset.inicial||'')) return undefined;
  return valor?[valor]:[];
}
function leerTechStackForm(){ return leerChipsPersona('f-per-stack'); }

// Arma los campos de Role y Tech Stack para Airtable.
// - Role va como array si la columna sigue siendo selección múltiple, y como
//   texto si ya es selección única (un array ahí lo rechaza Airtable).
// - Vacío: en una edición se borra (null); en un alta ni se manda.
function camposRoleYStack(esEdicion){
  const out={};
  const role=leerRolesTecnicosForm();
  if(role!==undefined){
    const campo=nombreCampoRole();
    if(!role.length){ if(esEdicion) out[campo]=null; }
    else out[campo]=(roleEsSeleccionMultiple()||role.length>1)?role:role[0];
  }
  const stack=leerTechStackForm();
  if(stack!==undefined){
    const campo=nombreCampoTechStack();
    if(stack.length) out[campo]=stack;
    else if(esEdicion) out[campo]=null;
  }
  return out;
}

// Guarda una persona sin que Role o Tech Stack puedan trabar el alta entera.
// Si Airtable rechaza alguno de esos dos (la columna no existe con ese nombre,
// o el valor no entra en su tipo), se prueba una vez con el otro formato y, si
// tampoco, se guarda todo lo demás y se avisa qué quedó sin guardar.
// Devuelve el aviso (texto) o '' si se guardó completo.
async function guardarPersonaAirtable(metodo,ruta,fields){
  const enviar=f=>metodo==='PATCH'?atPatch(ruta,f):atPost(ruta,f);
  const camposDudosos=[...CAMPOS_ROLE,...CAMPOS_TECH_STACK].filter(c=>c in fields);
  const formatoProbado=new Set();
  let intento={...fields};
  for(let vuelta=0;vuelta<=camposDudosos.length*2;vuelta++){
    try{
      await enviar(intento);
      const faltan=camposDudosos.filter(c=>!(c in intento));
      return faltan.length?`Guardado ✓ — pero sin ${faltan.join(' ni ')}: Airtable no lo aceptó. Revisá el nombre y el tipo de esa columna.`:'';
    }catch(e){
      const msg=String(e?.message||'');
      // Airtable nombra el campo a veces entre comillas y a veces no.
      const culpable=camposDudosos.find(c=>c in intento&&msg.includes(c));
      if(!culpable||(e.status&&e.status!==422)) throw e;
      const v=intento[culpable];
      // Primer rechazo por el VALOR (no por el nombre): se prueba el otro
      // formato, texto↔lista, por si la columna es de otro tipo del esperado.
      if(!/unknown field/i.test(msg)&&!formatoProbado.has(culpable)&&v!=null){
        formatoProbado.add(culpable);
        intento={...intento,[culpable]:Array.isArray(v)?(v.length===1?v[0]:v.join(', ')):[v]};
        continue;
      }
      const {[culpable]:_,...resto}=intento;
      intento=resto;
    }
  }
  throw new Error('No se pudo guardar la persona en Airtable.');
}
