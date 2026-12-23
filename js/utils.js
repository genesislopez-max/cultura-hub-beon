// ─── UTILS ───────────────────────────────────────────────────────────────────
function setBanner(msg,type='info'){
  const b=document.getElementById('banner'),sp=document.getElementById('banner-spinner');
  document.getElementById('banner-msg').textContent=msg;
  b.className='banner banner-'+type;
  sp.style.display=type==='info'?'block':'none';
  if(type!=='info')setTimeout(()=>b.style.display='none',4000);
}
function toast(msg,err=false){
  const t=document.getElementById('toast');
  t.textContent=msg;t.style.background=err?'var(--red)':'var(--dark)';
  t.classList.add('show');setTimeout(()=>t.classList.remove('show'),3500);
}
// Sólo mes y año ("sept 2024"), para datos donde no se sabe el día.
function fmtMesAnio(d){
  if(!d) return '—';
  const dt=new Date(String(d).slice(0,10)+'T12:00:00');
  if(isNaN(dt)) return '—';
  return dt.toLocaleDateString('es-AR',{month:'short',year:'numeric'}).replace('.','');
}
function fmt(d){if(!d)return'—';const dt=new Date(d+'T12:00:00');return dt.toLocaleDateString('es-AR',{day:'2-digit',month:'short',year:'numeric'});}

// ¿Esta persona ya había ingresado (y todavía no se había ido) en la fecha
// dada? Se usa para calcular "% de asistencia" sin tener que guardar una fila
// por cada persona que NO asistió a un evento — el universo de gente
// "disponible para asistir" se calcula al vuelo a partir de Personas.
function personaActivaEnFecha(persona,fechaStr){
  if(!fechaStr) return true;
  const f=persona.fields||{};
  const fecha=new Date(fechaStr+'T12:00:00');
  const ingreso=f['Fecha de ingreso']?new Date(f['Fecha de ingreso']+'T00:00:00'):null;
  const egreso=f['Fecha de egreso']?new Date(f['Fecha de egreso']+'T00:00:00'):null;
  const reingreso=f['Fecha de reingreso']?new Date(f['Fecha de reingreso']+'T00:00:00'):null;
  if(ingreso&&fecha<ingreso) return false;
  if(egreso&&fecha>=egreso){
    // Se fue — salvo que haya vuelto después y la fecha que se está mirando sea
    // posterior al reingreso. Sin esto, alguien que reingresó figuraba como no
    // activo en todo lo que pregunta "quién estaba el día X".
    const volvio=reingreso&&reingreso>egreso&&fecha>=reingreso;
    if(!volvio) return false;
  }
  return true;
}
function daysTo(ds){
  if(!ds)return 9999;
  const now=new Date();now.setHours(0,0,0,0);
  let d=new Date(ds+'T12:00:00');d.setHours(0,0,0,0);d.setFullYear(now.getFullYear());
  if(d<now)d.setFullYear(now.getFullYear()+1);
  return Math.round((d-now)/86400000);
}
function safeStr(n){return Array.isArray(n)?n[0]||'':typeof n==='string'?n:String(n||'');}
// Para meter en el HTML algo que vino de Airtable (nombres, títulos, motivos).
// Vivía en side-panel.js, que carga último: cualquier archivo anterior que la
// necesitara dependía de un orden de carga que no se ve desde el código.
function escaparHtml(s){
  return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function av(n){const s=safeStr(n);return AVS[s.split('').reduce((a,c)=>a+c.charCodeAt(0),0)%AVS.length];}
function ini(n){const s=safeStr(n)||'?';return s.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();}
function avH(n){const s=safeStr(n);return`<div class="avatar ${av(s)}">${ini(s)}</div>`;}

// ─── TEM (Manager a cargo) ───────────────────────────────────────────────────
// Lista de TEMs distintos sobre TODAS las personas (activas e históricas) —
// fuente única para poblar cualquier select de "Filtrar por TEM" en tablas
// que no tienen ya su propio dataset acotado (ver poblarFiltrosPersonas()
// en personas.js para las tablas que sí lo tienen).
function listaTEMs(){
  // Antes se armaba con los valores distintos del campo Manager de cualquier
  // persona activa — pero ese campo solo indica "a quién le reporta", y
  // puede apuntar a alguien sin ningún rol de liderazgo real, colándose como
  // opción del selector sin serlo. Tampoco alcanza con limitarlo al rol
  // "TEM" en sí: Core Team puede reportarle a un Lead/Manager/Supervisor/
  // COO/Founder también — LIDER_ROLES cubre todos esos roles de liderazgo.
  return[...new Set(cachePersonasRaw.filter(p=>!yaEgreso(p)&&LIDER_ROLES.has((p.fields['Rol en empresa']||'').trim())).map(p=>p.fields.Nombre).filter(Boolean))].sort();
}
// Normaliza un nombre para comparar sin que un espacio de más, una mayúscula
// distinta o un acento haga fallar la búsqueda (ej. el nombre tipeado a mano en
// Ambassador Week/Off Sites/Get Together no coincide caracter a caracter con el
// de Personas) — misma idea que normalizarValor() en api/_lib/roles.js.
//
// Los acentos se sacan porque el mismo nombre convive escrito de las dos formas
// en tablas distintas: "Jesús Figueroa" en Personas y "Jesus Figueroa" en
// Ambassador Week. Sin esto, la persona no se reconocía y su registro
// desaparecía del historial, su ficha decía "Sin registros", y el Hub le
// ofrecía cobertura de vuelo que en realidad ya había usado.
function sinAcentos(s){
  return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'');
}
function normalizarNombre(s){
  return sinAcentos(s).replace(/\s+/g,' ').trim().toLowerCase();
}

// El valor de una columna que apunta a una persona puede llegar como texto, o
// como linked record (un array con el id del registro). Varias secciones lo
// resolvían por su cuenta; acá en un solo lugar.
function nombreDePersonaRef(valor){
  const v=Array.isArray(valor)?valor[0]:valor;
  const txt=String(v||'');
  if(/^rec[A-Za-z0-9]{14}$/.test(txt)){
    const p=(cachePersonasRaw||[]).find(x=>x.id===txt);
    return p?.fields?.Nombre||txt;
  }
  return txt;
}

// Pide las filas de una tabla que corresponden a una persona.
//
// Estas tablas guardan a la persona por NOMBRE, y se consultaban con FIND(),
// que compara caracter a caracter: un acento distinto entre Personas y esa
// tabla devolvía cero filas y el Hub mostraba "sin registros" sobre datos que
// sí estaban cargados. Y FIND() además matchea por pedazo, así que el nombre de
// alguien contenido en otro ("Ana" dentro de "Ana María") traía filas ajenas.
//
// Por eso: la fórmula compara en minúsculas y sin acentos (Airtable no tiene
// función de normalizar: se reemplaza letra por letra), y lo que vuelve se
// filtra acá por nombre normalizado, que es el mismo criterio que usa el resto
// del Hub. Si la fórmula no le gusta a Airtable, se reintenta con el FIND de
// siempre: nunca queda peor que antes.
const ACENTOS_AIRTABLE=[['á','a'],['é','e'],['í','i'],['ó','o'],['ú','u'],['ü','u'],['ñ','n']];
function campoNormalizadoAirtable(campo){
  return ACENTOS_AIRTABLE.reduce((expr,[con,sin])=>`SUBSTITUTE(${expr},"${con}","${sin}")`,`LOWER({${campo}})`);
}
async function pedirPorPersona(tabla,campo,nombre,qsExtra=''){
  const buscado=normalizarNombre(nombre);
  const esc=s=>String(s||'').replace(/"/g,'\\"');
  const pedir=qs=>atGet(tabla,qs).then(d=>d.records||[]);
  let recs;
  try{
    recs=await pedir(`&filterByFormula=FIND("${esc(buscado)}",${campoNormalizadoAirtable(campo)})${qsExtra}`);
  }catch(e){
    console.warn(`Búsqueda sin acentos no soportada en "${tabla}" — se reintenta con el nombre tal cual:`,e.message);
    recs=await pedir(`&filterByFormula=FIND("${esc(nombre)}",{${campo}})${qsExtra}`).catch(()=>[]);
  }
  return recs.filter(r=>normalizarNombre(nombreDePersonaRef(r.fields?.[campo]))===buscado);
}
// Resuelve el TEM de una persona a partir de su nombre — para tablas cuyas
// filas ya no son el registro de Personas completo (ej. Off Sites, Get
// Together: ahí solo queda el nombre resuelto, hay que volver a buscarlo).
function managerDePersona(nombre){
  const buscado=normalizarNombre(nombre);
  const p=cachePersonasRaw.find(x=>normalizarNombre(x.fields.Nombre)===buscado);
  return p?.fields.Manager||'';
}
// Si la persona ya no está en la empresa (Fecha de egreso pasada), los
// listados "por persona"/historial no deben mostrarla — mismo criterio que
// ya usan Personas/Cumpleaños/Aniversarios/Beneficios "Por persona".
// El registro de Personas que corresponde a un nombre (o a un linked record
// sin resolver), o undefined. El match es por nombre normalizado: acentos,
// mayúsculas y espacios de más no tienen que decidir si se encuentra o no.
// Todas las fichas que coinciden con ese nombre. Normalmente es una sola,
// pero puede haber más: cuando alguien vuelve a BEON se le suele cargar una
// ficha nueva (cambió el correo, cambió de área) y la vieja queda.
function fichasPorNombre(nombre){
  const buscado=normalizarNombre(nombreDePersonaRef(nombre));
  if(!buscado) return [];
  return (cachePersonasRaw||[]).filter(x=>normalizarNombre(x.fields.Nombre)===buscado);
}

// La ficha que representa a esa persona HOY. Con varias del mismo nombre, el
// Hub tomaba la primera que encontraba, que suele ser la más vieja: la de
// alguien que volvió quedaba leída desde su ficha anterior, con su fecha de
// egreso, y aparecía como ex BEONer con el presupuesto en cero.
//
// Entre varias gana la que está en el equipo hoy, y entre esas la de ingreso
// más reciente. Si ninguna está activa se devuelve la de ingreso más nuevo,
// que es la última que describió a esa persona.
function personaPorNombre(nombre){
  const fichas=fichasPorNombre(nombre);
  if(fichas.length<2) return fichas[0];
  const porIngreso=(a,b)=>String(b.fields?.['Fecha de ingreso']||'').localeCompare(String(a.fields?.['Fecha de ingreso']||''));
  const enElEquipo=fichas.filter(estaEnElEquipo).sort(porIngreso);
  return enElEquipo[0]||fichas.slice().sort(porIngreso)[0];
}
function personaActiva(nombre){
  const p=personaPorNombre(nombre);
  return!!p&&!yaEgreso(p);
}
// ¿Este nombre corresponde a alguien de la tabla Personas? Sirve para separar
// "ya no está en BEON" (se esconde) de "no se puede identificar" (se muestra
// igual, porque el registro existe y esconderlo lo haría desaparecer sin que
// nadie se entere).
function personaConocida(nombre){
  const buscado=normalizarNombre(nombre);
  return (cachePersonasRaw||[]).some(x=>normalizarNombre(x.fields.Nombre)===buscado);
}
// Badge "ex" para las secciones históricas (Off Sites), donde a quien ya se fue
// SÍ hay que mostrarlo — pasó de verdad — pero conviene aclarar que no sigue en
// BEON. Devuelve '' si la persona sigue activa o si no se la puede identificar
// (ej. el linked record quedó apuntando a una persona borrada de la tabla).
function badgeExBeoner(nombre){
  const buscado=normalizarNombre(nombre);
  const p=cachePersonasRaw.find(x=>normalizarNombre(x.fields.Nombre)===buscado);
  if(!p||!yaEgreso(p)) return '';
  return `<span class="badge badge-gray" style="margin-left:7px;font-size:10px" title="Ya no trabaja en BEON">ex</span>`;
}
// Nombre a mostrar para un registro histórico cuyo vínculo con Personas está
// incompleto: sin el campo Persona cargado, o apuntando a un record borrado
// (en ese caso Airtable nos deja solo el ID crudo, que no le sirve a nadie).
// Mostrar un placeholder explícito evita la celda en blanco, que se lee como
// un bug de la app en vez de como un dato que falta cargar.
function nombrePersonaHistorico(nombre){
  const n=(nombre||'').trim();
  if(!n) return '<span style="color:var(--text3);font-style:italic">Sin persona asignada</span>';
  if(/^rec[A-Za-z0-9]{14}$/.test(n)) return '<span style="color:var(--text3);font-style:italic">Persona no encontrada</span>';
  return n;
}
// ─── NOMBRES QUE NO COINCIDEN CON NADIE ───────────────────────────────────────
// Ambassador Week, Off Sites y Get Together guardan a la persona por nombre, y
// en buena parte de los registros está tipeado a mano. Cuando ese nombre no
// coincide con ninguno de Personas —un acento o una letra de más, o alguien que
// nunca se cargó— el registro queda huérfano: no se le puede resolver el nivel,
// ni el manager, ni sumarlo a su historial. Antes eso no se veía; ahora la fila
// se marca y cada sección ofrece un filtro para juntarlos.
//
// Un nombre vacío o un id crudo NO entran acá: son otro problema (el vínculo
// nunca se cargó, o apunta a un registro borrado) y nombrePersonaHistorico() ya
// los explica en la propia celda.
function registroSinFicha(nombre){
  const n=(nombre||'').trim();
  if(!n||/^rec[A-Za-z0-9]{14}$/.test(n)) return false;
  return !personaConocida(n);
}
function badgeSinFicha(nombre){
  return registroSinFicha(nombre)
    ? `<span class="badge badge-amber" style="margin-left:7px;font-size:10px" title="Este nombre no coincide con ninguna persona de la tabla Personas — revisá cómo está escrito">sin ficha</span>`
    : '';
}
// El filtro lleva la cuenta en su propia etiqueta: antes de abrirlo ya se sabe
// si hay algo que corregir, sin tener que recorrer el historial a ojo. Si no
// queda ninguno la opción se deshabilita, y si justo estaba aplicada se
// desactiva sola para no dejar la tabla vacía sin motivo visible.
function actualizarFiltroSinFicha(selectId,cantidad){
  const sel=document.getElementById(selectId);
  if(!sel) return;
  const opcion=[...sel.options].find(o=>o.value==='sin-ficha');
  if(!opcion) return;
  opcion.textContent=cantidad?`Solo los que no tienen ficha (${cantidad})`:'Sin registros sin ficha';
  opcion.disabled=!cantidad;
  if(!cantidad&&sel.value==='sin-ficha') sel.value='';
}

// Puebla un <select id="selectId"> con "Todos los managers" + la lista de
// listaTEMs(), preservando la selección vigente si sigue siendo válida.
// El copy dice "managers" y no "TEMs" porque este selector se usa en tablas
// donde la persona puede reportarle a cualquier líder (TEM, Lead, Manager,
// etc.) — "TEM" como tal solo aplica en Engineers & Tech (ver
// poblarFiltrosPersonas() en personas.js, que sí distingue por grupo).
function poblarSelectorTEM(selectId){
  const sel=document.getElementById(selectId);
  if(!sel) return;
  const actual=sel.value;
  const tems=listaTEMs();
  sel.innerHTML='<option value="">Todos los managers</option>'+tems.map(t=>`<option value="${t}">${t}</option>`).join('');
  if(tems.includes(actual)) sel.value=actual;
}

// ─── MÉTRICAS POR TRIMESTRE (Beneficios / Off Sites / Get Together / AW) ──────
const MESES_ES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

// Puebla un <select> de años con el año actual + los años detectados en los
// datos, preservando la selección vigente si sigue siendo una opción válida.
function poblarSelectorAnio(selectId,anios){
  const sel=document.getElementById(selectId);
  if(!sel) return;
  const actual=sel.value;
  const todos=new Set([new Date().getFullYear(),...anios]);
  sel.innerHTML=[...todos].sort((a,b)=>b-a).map(a=>`<option value="${a}"${String(a)===actual?' selected':''}>${a}</option>`).join('');
}

// Rango [inicio,fin] del trimestre calendario q (1-4) del año dado.
function rangoTrimestre(anio,q){
  const mesInicio=(q-1)*3;
  return {inicio:new Date(anio,mesInicio,1),fin:new Date(anio,mesInicio+3,0)};
}

// 'YYYY-MM-DD' -> 'Q1 2023' — usado donde se necesita mostrar/guardar el
// trimestre de una fecha en el mismo formato que se maneja fuera del Hub.
function quarterLabel(fechaStr){
  if(!fechaStr) return '';
  const d=new Date(fechaStr+'T12:00:00');
  return `Q${Math.floor(d.getMonth()/3)+1} ${d.getFullYear()}`;
}

// Ambassador Week no tiene un campo de fecha real, solo "Edición AW" a mano
// (ej. "diciembre 2021") — intenta interpretarlo como fecha para poder
// agruparlo por trimestre. Devuelve 'YYYY-MM-01' o null si no lo reconoce.
function parsearEdicionAW(texto){
  if(!texto) return null;
  const m=String(texto).toLowerCase().match(/([a-záéíóúñ]+)\D{0,3}(\d{4})/i);
  if(!m) return null;
  const palabra=m[1];
  const mesIdx=MESES_ES.findIndex(mes=>mes.startsWith(palabra)||palabra.startsWith(mes));
  if(mesIdx===-1) return null;
  return `${m[2]}-${String(mesIdx+1).padStart(2,'0')}-01`;
}
// ─── REPETICIÓN DE TAREAS ──────────────────────────────────────────────────────
// L M M J V S D → valores de Date.getDay() (0=domingo)
const DIAS_SEMANA_ES=['L','M','M','J','V','S','D'];
const DIAS_SEMANA_VALORES=[1,2,3,4,5,6,0];

// Ocurrencias ADICIONALES (sin incluir fechaInicioStr) para una tarea que se
// repite, acotadas a un horizonte fijo por frecuencia para no crear tareas
// indefinidamente hacia el futuro. diasSemana es un array de valores de
// Date.getDay() (solo se usa si frecuencia==='semanal'); si viene vacío se usa
// el día de la semana de la fecha de inicio.
function generarFechasRecurrentes(fechaInicioStr,frecuencia,diasSemana){
  const inicio=new Date(fechaInicioStr+'T12:00:00');
  const toStr=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const fechas=[];
  if(frecuencia==='diaria'){
    for(let i=1;i<=30;i++){
      const d=new Date(inicio);d.setDate(d.getDate()+i);
      fechas.push(toStr(d));
    }
  }else if(frecuencia==='semanal'){
    const dias=(diasSemana&&diasSemana.length)?diasSemana:[inicio.getDay()];
    const fin=new Date(inicio);fin.setDate(fin.getDate()+7*8);
    const cursor=new Date(inicio);cursor.setDate(cursor.getDate()+1);
    while(cursor<=fin){
      if(dias.includes(cursor.getDay())) fechas.push(toStr(cursor));
      cursor.setDate(cursor.getDate()+1);
    }
  }else if(frecuencia==='mensual'){
    for(let i=1;i<=12;i++){
      const d=new Date(inicio);d.setMonth(d.getMonth()+i);
      fechas.push(toStr(d));
    }
  }else if(frecuencia==='anual'){
    for(let i=1;i<=5;i++){
      const d=new Date(inicio);d.setFullYear(d.getFullYear()+i);
      fechas.push(toStr(d));
    }
  }
  return fechas;
}

// Ocurrencias ADICIONALES para la repetición "Personalizado": cada `intervalo`
// unidades (día/semana/mes/año), hasta `cantidad` ocurrencias. Para
// unidad==='semana' respeta los días elegidos (diasSemana) en lugar de
// repetir siempre el mismo día de la semana de inicio.
function generarFechasPersonalizadas(fechaInicioStr,intervalo,unidad,diasSemana,cantidad){
  const inicio=new Date(fechaInicioStr+'T12:00:00');
  const toStr=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const n=Math.max(1,Math.min(cantidad||1,104));
  const paso=Math.max(1,intervalo||1);
  const fechas=[];
  if(unidad==='semana'){
    const dias=[...(diasSemana&&diasSemana.length?diasSemana:[inicio.getDay()])].sort((a,b)=>((a+6)%7)-((b+6)%7));
    const dowLunes=(inicio.getDay()+6)%7;
    const lunesBase=new Date(inicio);lunesBase.setDate(lunesBase.getDate()-dowLunes);
    let semana=0,tope=0;
    while(fechas.length<n&&tope<1000){
      if(semana%paso===0){
        for(const dv of dias){
          const offset=(dv+6)%7;
          const d=new Date(lunesBase);d.setDate(d.getDate()+semana*7+offset);
          if(d>inicio&&fechas.length<n) fechas.push(toStr(d));
        }
      }
      semana++;tope++;
    }
  }else{
    for(let i=1;i<=n;i++){
      const d=new Date(inicio);
      if(unidad==='dia') d.setDate(d.getDate()+paso*i);
      else if(unidad==='mes') d.setMonth(d.getMonth()+paso*i);
      else if(unidad==='anio') d.setFullYear(d.getFullYear()+paso*i);
      fechas.push(toStr(d));
    }
  }
  return fechas.sort();
}

// Próxima ocurrencia (una sola fecha) a partir de la fecha de la tarea que se
// acaba de completar y su config de repetición guardada — usado para crear
// la siguiente tarea recién cuando se marca "Hecho" la actual (en vez de
// generar todo el lote por adelantado). Devuelve null si no repite más
// (personalizada con restantes agotado).
function proximaFechaRepeticion(fechaBaseStr,config){
  if(!config||!config.frecuencia) return null;
  if(config.frecuencia==='personalizada'){
    if(config.restantes!=null&&config.restantes<=0) return null;
    const fechas=generarFechasPersonalizadas(fechaBaseStr,config.intervalo||1,config.unidad||'dia',config.dias||[],1);
    return fechas[0]||null;
  }
  const fechas=generarFechasRecurrentes(fechaBaseStr,config.frecuencia,config.dias||[]);
  return fechas[0]||null;
}

// ─── CONFIRM DIALOG ──────────────────────────────────────────────────────────
function showConfirm(title, msg, onOk){
  document.getElementById('confirm-title').textContent=title;
  document.getElementById('confirm-msg').textContent=msg;
  const btn=document.getElementById('confirm-ok');
  // Clonar para limpiar listeners previos
  const newBtn=btn.cloneNode(true);
  btn.parentNode.replaceChild(newBtn,btn);
  newBtn.onclick=async()=>{
    newBtn.disabled=true;
    newBtn.innerHTML='<i class="ti ti-loader" style="animation:spin 0.8s linear infinite"></i> Eliminando...';
    try{ await onOk(); }finally{ closeConfirm(); }
  };
  document.getElementById('confirm-overlay').classList.add('open');
}
function closeConfirm(){
  document.getElementById('confirm-overlay').classList.remove('open');
  document.getElementById('confirm-ok').disabled=false;
  document.getElementById('confirm-ok').innerHTML='<i class="ti ti-trash"></i>Eliminar';
}
function getRolGroup(rol){
  const core=['Core Team','Supervisor','TEM','Lead','Manager','COO','Founder'];
  return core.includes(rol)?'Core Team':'Engineers';
}
