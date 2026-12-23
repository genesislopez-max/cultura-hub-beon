// Tarjeta con detalle de la persona (Beneficios → "Por persona"). Modal
// propio y centrado (#bp-detalle-overlay) — NO reusa el panel lateral
// genérico #sp-panel, que también usa verAVPersona() en
// actividades-virtuales.js con contenido totalmente distinto.
function bpEmptyBox(icon, texto, accion){
  return`<div class="bp-detalle-empty">
    <div class="bp-detalle-empty-icon"><i class="ti ${icon}"></i></div>
    <div class="bp-detalle-empty-text">${texto}</div>
    ${accion?`<button class="bp-detalle-empty-btn" onclick="${accion.onclick}"><i class="ti ti-plus"></i>${accion.label}</button>`:''}
  </div>`;
}

// Orden de la lista de beneficios asignados. Clases de Inglés va primero: es el
// beneficio que más se consulta, y quedaba mezclado en medio de la lista según
// el orden en que Airtable devolvía los registros (que no es ninguno en
// particular). El resto queda alfabético, que es previsible — antes el orden
// cambiaba sin motivo aparente entre una persona y otra.
function ordenarBenefAsignados(filas){
  const prioridad=f=>esBeneficioIngles(f.nombre)?0:1;
  return [...filas].sort((a,b)=>
    prioridad(a)-prioridad(b)||a.nombre.localeCompare(b.nombre,'es',{sensitivity:'base'})
  );
}

// Agrupa las asignaciones por beneficio conservando el orden de
// ordenarBenefAsignados(). Una persona puede tener el mismo beneficio varias
// veces (tres cursos de Udemy, por ejemplo) y listarlos sueltos hacía que la
// card repitiera el mismo título una y otra vez sin dejar claro que son usos
// distintos del mismo beneficio.
//
// Dentro de cada grupo las asignaciones van de la más reciente a la más vieja:
// lo último que hizo la persona es lo que se busca primero.
function agruparBenefAsignados(filas){
  const grupos=new Map();
  for(const fila of ordenarBenefAsignados(filas)){
    if(!grupos.has(fila.nombre)) grupos.set(fila.nombre,{nombre:fila.nombre,benef:fila.benef,items:[]});
    grupos.get(fila.nombre).items.push(fila);
  }
  for(const g of grupos.values()){
    g.items.sort((a,b)=>(b.r.fields['Fecha activación']||'').localeCompare(a.r.fields['Fecha activación']||''));
    // "Activas" son las que siguen corriendo hoy. Una asignación de una etapa
    // anterior en BEON (f.fin) no cuenta, aunque su Estado diga Activo.
    g.activos=g.items.filter(f=>!fueraDePeriodo(f)&&(f.r.fields.Estado||'Activo')==='Activo').length;
    g.cerradas=g.items.filter(f=>f.fin).length;
    g.preIngreso=g.items.filter(f=>f.preIngreso).length;
  }
  return [...grupos.values()];
}

// Fecha en la que la persona terminó en BEON, a partir del nombre (que es lo
// único que recibe verBenefPersona). Vacío si sigue en el equipo o si no está
// en el caché — y con eso toda la card queda igual que antes para quien está
// activo, que es la mayoría de las veces que se abre.
function finEnBeonDe(nombre){
  const p=personaPorNombre(nombre);
  return p&&yaEgreso(p)?(p.fields['Fecha de egreso']||''):'';
}

// Fecha en la que terminó la etapa ANTERIOR de alguien que se fue y volvió.
// Vacío para quien nunca se fue y para quien se fue y no volvió (ese caso lo
// cubre finEnBeonDe, que cierra la card entera).
function finEtapaPreviaDe(nombre){
  const p=personaPorNombre(nombre);
  return p&&reingresoVigente(p)?(p.fields['Fecha de egreso']||''):'';
}

// Cuándo terminó la etapa en BEON a la que pertenece ESTA asignación, o ''
// si sigue corriendo. Si la persona se fue y no volvió, todo cerró con su
// salida; si volvió, solo lo activado hasta el egreso anterior.
function finEtapaDeFila(fields,finEnBeon,finEtapaPrevia){
  const act=fields?.['Fecha activación']||'';
  // Mismo criterio que finEtapaDeBeneficio: lo cargado después de la salida
  // no lo cierra esa salida.
  if(finEnBeon) return act&&act>finEnBeon?'':finEnBeon;
  return finEtapaPrevia&&act&&act<=finEtapaPrevia?finEtapaPrevia:'';
}

// ─── Lo que pasó en una etapa anterior en BEON ───────────────────────────────
// Quien se fue y volvió arranca de cero: lo de su etapa anterior es historial,
// no cuenta para lo de hoy. Con los beneficios ya pasaba; con los eventos no,
// y ahí tenía consecuencia real — una asistencia a Ambassador Week de hace
// tres años le consumía la cobertura de vuelo que le corresponde ahora.
function reingresoDe(nombre){
  const p=personaPorNombre(nombre);
  // fechaDeVuelta y no el campo pelado: la vuelta se puede haber cargado
  // moviendo la Fecha de ingreso en vez de usar Fecha de reingreso.
  return p&&reingresoVigente(p)?fechaDeVuelta(p):'';
}

// Para lo que tiene fecha de verdad: Off Sites, Get Together, actividades.
function esDeEtapaAnterior(fecha,finEtapaPrevia){
  return !!(finEtapaPrevia&&fecha&&fecha<=finEtapaPrevia);
}

// Ambassador Week no guarda fecha: guarda una "Edición AW" de texto libre
// ("diciembre 2021", "2023"). Lo único fechable ahí es el año.
function anioDeEdicionAW(edicion){
  const m=String(edicion||'').match(/\b(19|20)\d{2}\b/);
  return m?Number(m[0]):0;
}
// Se compara contra el AÑO DEL REINGRESO y no contra el del egreso: una
// edición de un año anterior al que volvió pasó seguro antes de volver. Si
// cayeran en el mismo año no se puede saber de qué lado quedó, y ahí se deja
// como está —contando para hoy—, que es lo que venía haciendo.
function awDeEtapaAnterior(edicion,fechaReingreso){
  const anioVuelta=Number(String(fechaReingreso||'').slice(0,4));
  const anioEd=anioDeEdicionAW(edicion);
  return !!(anioVuelta&&anioEd&&anioEd<anioVuelta);
}

// Texto del contador de una sección cuando hay registros de una etapa
// anterior. Decir "0 viajes" con un viaje listado abajo se lee como si se
// hubiera perdido algo: el número tiene que explicar a dónde fue el resto.
function conteoConEtapaAnterior(deHoy,previos,singular,plural){
  const base=`${deHoy} ${deHoy===1?singular:plural}`;
  return previos?`${base} · ${previos} de su etapa anterior`:base;
}

// Marca para las filas de una etapa anterior. No se esconden: la persona
// estuvo y fue, y borrarlo de la vista sería perder su historia.
function chipEtapaAnterior(){
  return ' <span class="badge badge-gray" title="De su etapa anterior en BEON: no cuenta para lo de hoy">etapa anterior</span>';
}

// Aviso de que hay más de una ficha con ese nombre. El Hub junta por nombre
// —los beneficios, los viajes y los eventos se piden así—, de modo que la
// card mezcla la historia de todas. No se puede resolver solo: hay que
// unificarlas en Airtable, y mientras tanto conviene decirlo.
function pillFichasDuplicadasHtml(nombre){
  const cuantas=fichasPorNombre(nombre).length;
  if(cuantas<2) return '';
  return `<span class="bp-detalle-pill" style="background:var(--chip-amber-bg);color:var(--chip-amber-text)" title="Hay ${cuantas} fichas con este nombre en Personas. Todo lo que ves acá junta las ${cuantas}, porque el Hub relaciona por nombre."><i class="ti ti-users"></i>${cuantas} fichas con este nombre</span>`;
}

// Chip "Ex BEONer · hasta <fecha>" del encabezado de la card.
function pillExBeonerHtml(nombre){
  const hasta=finEnBeonDe(nombre);
  if(!hasta) return '';
  return `<span class="bp-detalle-pill" title="Ya no trabaja en BEON"><i class="ti ti-user-off"></i>Ex BEONer · hasta ${fmt(hasta)}</span>`;
}

// Chip para quien se fue y volvió. Sin esto, su card se lee igual que la de
// alguien que nunca se movió, y los beneficios cerrados que aparecen más abajo
// no tienen contra qué explicarse.
function pillReingresoHtml(nombre){
  const p=personaPorNombre(nombre);
  if(!p||!reingresoVigente(p)) return '';
  const fin=p.fields['Fecha de egreso'],vuelta=fechaDeVuelta(p);
  return `<span class="bp-detalle-pill" title="Trabajó antes en BEON hasta el ${fmt(fin)}"><i class="ti ti-rotate-clockwise"></i>Reingresó el ${fmt(vuelta)}</span>`;
}

async function verBenefPersona(nombre, grupo, nivel){
  const overlay=document.getElementById('bp-detalle-overlay');

  document.getElementById('bpd-avatar').textContent=ini(nombre);
  document.getElementById('bpd-nombre').textContent=nombre;
  // La card se abre igual para quien ya no está en BEON (su historial sigue
  // cargado en Airtable). El chip con la fecha de fin evita leer beneficios
  // viejos como si fueran los que tiene hoy.
  document.getElementById('bpd-pills').innerHTML=`
    <span class="bp-detalle-pill"><i class="ti ti-users"></i>${grupo}</span>
    <span class="bp-detalle-pill"><i class="ti ${iconoNivel(nivel)}"></i>${normalizarNivel(nivel)}</span>
    ${pillExBeonerHtml(nombre)}${pillReingresoHtml(nombre)}${pillFichasDuplicadasHtml(nombre)}`;
  document.getElementById('bpd-stats').innerHTML='';
  document.getElementById('bpd-body').innerHTML='<div style="text-align:center;padding:40px 0;color:var(--text3);font-size:13px;">Cargando...</div>';
  overlay.classList.add('open');
  document.body.style.overflow='hidden';

  // Cargar datos en paralelo. Todas estas tablas guardan a la persona por
  // nombre, así que van por pedirPorPersona(), que tolera que el nombre esté
  // escrito con o sin acento y descarta filas de otra persona — ver allá.
  const dePersona=(tabla,campo,qs='')=>pedirPorPersona(tabla,campo,nombre,qs)
    .then(records=>({records})).catch(()=>({records:[]}));
  // El catálogo (cacheBeneficiosRaw) lo llena loadBeneficios(), que es LAZY. Sin
  // él, el campo Beneficio de una asignación se queda en el id crudo del linked
  // record, y con eso el Hub no puede saber QUÉ beneficio es: la fila se
  // degradaba entera —título "recXXXX", "Activo desde" en vez de "Solicitado
  // el", monto "/año" sobre una compra puntual, y sin el link al curso—.
  // Se pide si falta, igual que hace renderResumenPersona() en js/personas.js.
  const faltaCatalogo=!(cacheBeneficiosRaw&&cacheBeneficiosRaw.length);
  const [dBenefAsig, dCap, dAW, dOS, dGT, dAV, dCat] = await Promise.all([
    dePersona('Beneficios Asignados','Persona'),
    dePersona('Capacitaciones','Persona'),
    // Ambassador Week no tiene campo "Fecha" (ver comentario en getEdicionAW,
    // js/ambassador-week.js) — pedir sort[0][field]=Fecha hacía que Airtable
    // rechazara el pedido entero (campo inexistente) y el .catch() de abajo
    // lo convertía en 0 registros silenciosamente, sin importar si la persona
    // sí tenía asistencias cargadas. Se ordena acá abajo por Edición AW.
    dePersona('Ambassador Week','Persona'),
    dePersona('Off Sites','Persona','&sort[0][field]=Fecha inicio&sort[0][direction]=desc'),
    dePersona('Get Together','BEONer','&sort[0][field]=Fecha&sort[0][direction]=desc'),
    dePersona('Asistencia a Actividades','Persona','&sort[0][field]=Fecha&sort[0][direction]=desc'),
    faltaCatalogo?atGet('Beneficios','').catch(()=>null):Promise.resolve(null),
  ]);
  const catalogoBenef=faltaCatalogo?(dCat?.records||[]):cacheBeneficiosRaw;

  const benefAsig=dBenefAsig.records||[];
  spBenefAsigActual=benefAsig;
  const caps=dCap.records||[];
  const awRecs=(dAW.records||[]).sort((a,b)=>(getEdicionAW(b.fields)||'').localeCompare(getEdicionAW(a.fields)||''));
  // Misma suma que usa la tabla "Por persona" y las métricas: los mensuales se
  // anualizan y las credenciales se cuentan una sola vez. Estaba repetida acá
  // con su propio criterio, así que este número podía no coincidir con el de la
  // tabla de la que se abre esta misma card.
  //
  // Hay que pasarle el catálogo: sin él cae en cacheBeneficiosRaw, que está
  // vacío cuando esta card se abre sin haber visitado la sección Beneficios
  // (p. ej. desde Ex BEONers). Y sin catálogo el beneficio queda en el id crudo
  // del linked record, así que no se lo reconoce como mensual ni como
  // credenciales: AI Tools no se anualizaba y las recompartidas se contaban dos
  // veces, justo en el caso en que esta card es la única vista disponible.
  const usadoBenef=sumarMontosAsignados(benefAsig.filter(asignacionVigente),catalogoBenef);
  // Proyecto es un linked record — resolver el ID a nombre acá también,
  // igual que hacen loadOffsites()/loadGetTogether() con su propio caché,
  // para no mostrar el código crudo (recXXXXXXXX) en el resumen.
  const resolverProyecto=f=>{
    if(!Array.isArray(f.Proyecto)) return f;
    const match=(cacheProyectosRaw||[]).find(p=>p.id===f.Proyecto[0]);
    return {...f, Proyecto:match?match.fields.Proyecto:''};
  };
  const osRecs=(dOS.records||[]).map(r=>({...r, fields:resolverProyecto(r.fields)}));
  const gtRecs=(dGT.records||[]).map(r=>({...r, fields:resolverProyecto(r.fields)}));

  // Tope capacitación
  const topeCapEntry=cachePresupuestoLoyalty.find(r=>r.fields.Grupo===grupo&&r.fields.Nivel===nivel);
  const topeCap=topeCapEntry?.fields['Tope anual capacitación']||0;
  // Las certificaciones llegan por dos caminos y la sección miraba uno solo:
  // quien la tenía cargada como beneficio veía "$150" arriba y
  // "Sin certificaciones registradas" acá abajo.
  const certs=certificacionesDeCard(caps,benefAsig,catalogoBenef);
  // La barra cuenta lo que efectivamente se cubrió: una asignación de una
  // etapa anterior en BEON se lista (es parte del historial) pero no consume
  // el tope de hoy.
  const totalCap=certs.filter(c=>c.vigente).reduce((s,c)=>s+c.monto,0);
  const capPct=topeCap>0?Math.min(100,Math.round((totalCap/topeCap)*100)):0;
  const capBarColor=capPct>=90?'var(--critical)':capPct>=70?'var(--warning)':'var(--blue)';

  // Quien se fue y volvió arranca de cero: lo de la etapa anterior se sigue
  // viendo, pero no cuenta para la cobertura ni para los números de hoy.
  const finEtapaPreviaCard=finEtapaPreviaDe(nombre);
  const reingresoCard=reingresoDe(nombre);
  const awPrevia=r=>awDeEtapaAnterior(getEdicionAW(r.fields),reingresoCard);
  const osPrevia=r=>esDeEtapaAnterior(r.fields?.['Fecha inicio'],finEtapaPreviaCard);
  const gtPrevia=r=>esDeEtapaAnterior(r.fields?.Fecha,finEtapaPreviaCard);

  // AW — cuántas veces fue y cobertura
  const awVeces=awRecs.filter(r=>!awPrevia(r)).length;
  const awRegla=AW_RULES[nivel]||AW_RULES.Spark;
  let awCobertura='';
  if(nivel==='Storm') awCobertura='Ilimitadas · 50% vuelo + 100% alojamiento';
  else if(awVeces<awRegla.asistenciasConVuelo) awCobertura=`${awRegla.asistenciasConVuelo-awVeces} restante${awRegla.asistenciasConVuelo-awVeces!==1?'s':''} con vuelo`;
  else awCobertura='Sin cobertura de vuelo disponible';

  // En el histórico de quien ya no está, "activos" no significa nada: se
  // cuentan todos los registros y la etiqueta lo dice.
  const finEnBeon=finEnBeonDe(nombre);
  // Para quien se fue y volvió, el cierre no es de toda la card: se decide
  // asignación por asignación según de qué etapa venga.
  const finEtapaPrevia=finEtapaPreviaDe(nombre);
  // Con varias fichas del mismo nombre, el cierre lo decide la ficha que
  // estaba vigente cuando se cargó el beneficio (finEtapaDeAsignacion), no la
  // de hoy. Si no coincidieran, el badge diría una cosa y el texto otra.
  const variasFichas=fichasPorNombre(nombre).length>1;
  const finDeFila=f=>variasFichas?finEtapaDeAsignacion(f):finEtapaDeFila(f,finEnBeon,finEtapaPrevia);
  const preIngresoDeFila=f=>ingresoPosteriorAAsignacion(f);
  // Las certificaciones no van en esta lista: tienen su propia sección más
  // abajo, con su tope y su detalle. Mostrarlas en los dos lados repetía el
  // mismo registro dos veces en la misma card.
  const benefNoCert=benefAsig.filter(a=>
    consumeTopeBeneficios(beneficioDeAsignacion(a,catalogoBenef).nombre));
  // Beneficios distintos, que es lo que muestra la lista de abajo: agrupa por
  // beneficio, así que 12 cursos de Udemy son UNA fila. El número decía 15
  // arriba de tres filas.
  const benefVigentes=benefNoCert.filter(asignacionVigente);
  const activosCount=beneficiosDistintosAsignados(benefVigentes,catalogoBenef);
  const benefCount=finEnBeon
    ?beneficiosDistintosAsignados(benefNoCert,catalogoBenef)
    :activosCount;
  // El total de asignaciones no se pierde: cada grupo dice cuántos usos tiene,
  // y el stat lo aclara cuando no coinciden.
  const usosCount=finEnBeon?benefNoCert.length:benefVigentes.length;
  const detalleUsos=usosCount!==benefCount
    ? ` title="${usosCount} asignaciones en total: hay beneficios con más de un uso"`:'';
  const benefLabel=finEnBeon?'En su histórico':'Beneficios';
  const nombreEscJs=nombre.replace(/'/g,"\\'");

  document.getElementById('bpd-stats').innerHTML=`
    <div class="bp-detalle-stat"${detalleUsos}><div class="bp-detalle-stat-val">${benefCount}</div><div class="bp-detalle-stat-label">${benefLabel}</div></div>
    <div class="bp-detalle-stat"><div class="bp-detalle-stat-val">$${usadoBenef.toLocaleString('es-AR')}</div><div class="bp-detalle-stat-label">Presupuesto</div></div>
    <div class="bp-detalle-stat"><div class="bp-detalle-stat-val">${osRecs.filter(r=>!osPrevia(r)).length}</div><div class="bp-detalle-stat-label">Viajes</div></div>`;

  let html='';

  // ── Beneficios asignados
  html+=`<div class="bp-detalle-section-head">
    <div class="bp-detalle-section-left">
      <div class="bp-detalle-section-icon" style="background:var(--tinte-eng);color:var(--blue)"><i class="ti ti-gift"></i></div>
      <span class="bp-detalle-section-title">Beneficios asignados</span>
      <span class="bp-detalle-section-badge" style="background:var(--tinte-eng);color:var(--blue)">${benefCount} ${finEnBeon?'en total':'activos'}</span>
    </div>
    <button class="bp-detalle-assign-btn" onclick="abrirAsignarBeneficioPara('${nombreEscJs}')"><i class="ti ti-plus"></i>Asignar</button>
  </div>`;
  if(benefNoCert.length){
    // El nombre del beneficio se resuelve antes de ordenar: el registro guarda
    // un id de linked record, y ordenar por eso no significaría nada.
    const filasBenef=ordenarBenefAsignados(benefNoCert.map(r=>{
      const bId=Array.isArray(r.fields.Beneficio)?r.fields.Beneficio[0]:r.fields.Beneficio;
      const benef=catalogoBenef.find(b=>b.id===bId||b.fields.Beneficio===bId);
      return {r,benef,nombre:benef?.fields.Beneficio||bId||'—',fin:finDeFila(r.fields),preIngreso:preIngresoDeFila(r.fields)};
    }));
    // Una fila por asignación. Se usa suelta cuando el beneficio aparece una
    // sola vez, y dentro del desplegable cuando hay varias del mismo.
    const filaBenefHtml=({r,benef,nombre:bNombre,fin,preIngreso},dentroDeGrupo,primeraFechaCred,sePisa)=>{
      const cat=estiloCategoria(benef?.fields.Categoria);
      // Dentro de un grupo, repetir el nombre del beneficio en cada fila es
      // ruido: ya lo dice el encabezado. Si la asignación tiene Curso cargado
      // (Udemy), ese es el dato que distingue una de otra.
      //
      // El curso se muestra SIEMPRE en los beneficios que lo usan, y si no está
      // cargado se dice: antes la fila sin curso simplemente no lo mencionaba,
      // así que dos cursos de Udemy se leían distinto —uno con el nombre del
      // curso y otro sin— y no se notaba que a ese registro le faltaba el dato.
      const usaCurso=esBeneficioUdemy(bNombre);
      const curso=(r.fields.Curso||'').trim();
      // Dentro de un grupo el encabezado ya dice el beneficio, así que el
      // título de cada fila es el curso. Antes el curso iba de título Y se
      // repetía en la línea de abajo, y la fila a la que le faltaba el nombre
      // se titulaba con el beneficio: tres formas distintas de la misma fila.
      //
      // Ahora el curso aparece UNA sola vez —de título adentro del grupo, en
      // su línea cuando la asignación va suelta— y en los dos casos se puede
      // cargar desde donde esté, porque el id del editor inline va con él.
      const cursoEnTitulo=usaCurso&&dentroDeGrupo;
      const titulo=cursoEnTitulo
        ?`<span id="curso-linea-${r.id}"${curso?'':' style="color:var(--text3);font-weight:500"'}>${contenidoCursoLinea(r.id,curso)}</span>`
        :(dentroDeGrupo?(curso||bNombre):bNombre);
      // En credenciales el costo es uno solo aunque haya varias asignaciones:
      // repetirlo en cada fila del grupo hacía leer un gasto por cada vez que
      // se recompartieron. Va una sola vez, en el encabezado.
      const valor=dentroDeGrupo&&esBeneficioCredenciales(bNombre)?'':montoBenefAsignado(r.fields,benef,bNombre);
      const estado=r.fields.Estado||'Activo';
      const nombreEsc=nombre.replace(/'/g,"\\'"),bNombreEsc=bNombre.replace(/'/g,"\\'");
      const motivoBaja=r.fields['Motivo de baja'];
      // Una fecha anterior al ingreso no describe un período que corrió y
      // terminó: no corrió nunca. Se muestran las dos fechas para que se vea
      // de un vistazo si es un desfasaje de días o un error de años.
      // El aviso del grupo dice qué no cierra; la marca de la fila dice cuáles
      // son. Sin ella hay que comparar las fechas a ojo para saber de cuáles
      // está hablando, que es justo el trabajo que el aviso viene a ahorrar.
      const marcaSePisa=sePisa
        ? ' <span style="color:var(--chip-amber-text)" title="Este período corre a la vez que otro del mismo beneficio: dos no pueden correr juntos">⚠ se superpone con otro período</span>'
        : '';
      const fechaLabel=(preIngreso
        ?periodoAnteriorAlIngreso(r.fields,preIngreso)
        :periodoBenefAsignado(r.fields,bNombre,fin,primeraFechaCred))+marcaSePisa;
      // El link se muestra en los beneficios que lo usan (Blogpost, Udemy):
      // el punto de tenerlo cargado es poder ir a la publicación desde acá.
      const link=esBeneficioConLink(bNombre)
        ?(linkBenefAsignado(r.fields,bNombre)||faltaLinkBenefHtml(bNombre))
        :'';
      const asistencia=asistenciaBenefAsignado(r.fields);
      // El comentario se muestra en la fila y no solo dentro del modal de
      // edición: el sentido de cargarlo es que se vea de un vistazo junto al
      // beneficio, sin tener que abrir cada uno para saber si dice algo.
      const comentario=(r.fields.Comentarios||'').trim();
      return`<div class="bp-detalle-row">
        <div class="bp-detalle-row-icon" style="background:${cat.tinte};color:${cat.accent}"><i class="ti ${cat.icon}"></i></div>
        <div class="bp-detalle-row-mid">
          <div class="bp-detalle-row-title">${titulo}${valor?`<span class="bp-detalle-row-amount">${valor}</span>`:''}</div>
          <div class="bp-detalle-row-sub">${fechaLabel}${asistencia?` · <span title="Asistencia registrada">📊 ${asistencia}</span>`:''}</div>
          ${(usaCurso||curso)&&!cursoEnTitulo?`<div class="bp-detalle-row-coment" id="curso-linea-${r.id}"${curso?'':' style="color:var(--text3)"'}>${contenidoCursoLinea(r.id,curso)}</div>`:''}
          ${comentario?`<div class="bp-detalle-row-coment"><i class="ti ti-message-2"></i><span>${comentario}</span></div>`:''}
          ${link}
        </div>
        ${preIngreso?badgeAnteriorAlIngreso():badgeEstadoBenefHistorico(estado,fin)}
        <div class="bp-detalle-actions">
          <button class="bp-detalle-action-btn" onclick="editarBenefAsignado('${r.id}','${nombreEsc}','${grupo}','${nivel}')" title="Editar"><i class="ti ti-pencil"></i></button>
          <button class="bp-detalle-action-btn danger" onclick="eliminarBenefAsignado('${r.id}','${bNombreEsc}','${nombreEsc}','${grupo}','${nivel}')" title="Eliminar"><i class="ti ti-trash"></i></button>
        </div>
      </div>`;
    };

    // Un beneficio con una sola asignación se muestra tal cual: envolverlo en
    // un desplegable de un elemento sería un click de más para nada. Con dos o
    // más, el grupo se pliega y el encabezado dice cuántas hay.
    html+=`<div class="bp-detalle-rows">${agruparBenefAsignados(filasBenef).map(g=>{
      if(g.items.length===1) return filaBenefHtml(g.items[0]);
      const cat=estiloCategoria(g.benef?.fields.Categoria);
      // Cuál fue la primera vez que se compartieron: con eso cada fila sabe si
      // es el acceso o un recompartido. Sale de las fechas cargadas, no del
      // orden de las filas, que se ordenan por otra cosa.
      const primeraFechaCred=esBeneficioCredenciales(g.nombre)
        ?g.items.map(f=>f.r.fields['Fecha activación']).filter(Boolean).sort()[0]||''
        :'';
      // Dos períodos del mismo beneficio no pueden correr a la vez. Cuando se
      // pisan, el Hub lo dice en vez de mostrar los dos como si cada uno
      // cerrara limpio: cuál de las fechas está mal lo sabe quien lo cargó.
      const periodos=esBeneficioDePeriodo(g.nombre)
        ?g.items.map(f=>({id:f.r.id,desde:f.r.fields['Fecha activación']||'',
            hasta:f.r.fields['Fecha de baja']||''}))
        :[];
      const avisoPeriodos=avisoPeriodosBenef(periodos);
      const idsQueSePisan=idsDePeriodosQueSePisan(periodos);

      return`<details class="bp-grupo">
        <summary class="bp-grupo-sum">
          <div class="bp-detalle-row-icon" style="background:${cat.tinte};color:${cat.accent}"><i class="ti ${cat.icon}"></i></div>
          <div class="bp-grupo-mid">
            <div class="bp-detalle-row-title">${g.nombre}${montoGrupoBenef(g)}</div>
            <div class="bp-detalle-row-sub">${resumenGrupoBenef(g,finEnBeon)}</div>
            ${avisoPeriodos?`<div class="bp-aviso-periodos"><i class="ti ti-alert-triangle"></i><span>${escaparHtml(avisoPeriodos)}</span></div>`:''}
          </div>
          <span class="bp-grupo-count">${g.items.length}</span>
          <i class="ti ti-chevron-down bp-detalle-chev"></i>
        </summary>
        <div class="bp-grupo-items">${g.items.map(f=>filaBenefHtml(f,true,primeraFechaCred,idsQueSePisan.has(f.r.id))).join('')}</div>
      </details>`;
    }).join('')}</div>`;
  } else {
    html+=bpEmptyBox('ti-gift','Sin beneficios asignados',null);
  }

  // ── Capacitaciones
  const capEstilo=estiloCategoria('Aprendizaje');
  html+=`<div class="bp-detalle-section-head">
    <div class="bp-detalle-section-left">
      <div class="bp-detalle-section-icon" style="background:${capEstilo.tinte};color:${capEstilo.accent}"><i class="ti ${capEstilo.icon}"></i></div>
      <span class="bp-detalle-section-title">Certifications Sponsorship</span>
    </div>
  </div>`;
  if(topeCap>0){
    html+=`<div style="margin:0 2px 12px">
      <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text2);margin-bottom:4px">
        <span>Presupuesto usado (anual)</span>
        <span style="font-weight:600;color:${capPct>=90?'var(--critical)':capPct>=70?'var(--warning)':'var(--text)'}">$${totalCap.toLocaleString('es-AR')} / $${topeCap.toLocaleString('es-AR')}</span>
      </div>
      <div style="height:6px;background:var(--border);border-radius:3px;overflow:hidden">
        <div style="width:${capPct}%;height:100%;background:${capBarColor};border-radius:3px;transition:width 0.3s"></div>
      </div>
    </div>`;
  }
  if(certs.length){
    html+=`<div class="bp-detalle-rows">${certs.map(c=>`<div class="bp-detalle-row">
        <div class="bp-detalle-row-icon" style="background:${capEstilo.tinte};color:${capEstilo.accent}"><i class="ti ${capEstilo.icon}"></i></div>
        <div class="bp-detalle-row-mid">
          <div class="bp-detalle-row-title"${c.titulo?'':' style="color:var(--text3);font-weight:500"'}>${tituloCertHtml(c)}</div>
          <div class="bp-detalle-row-sub">${fechaCertTexto(c)}${origenCertTexto(c)}${linkCertHtml(c.url)}</div>
          ${c.comentario?`<div class="bp-detalle-row-coment"><i class="ti ti-message-2"></i><span>${escaparHtml(c.comentario)}</span></div>`:''}
        </div>
        <div class="bp-detalle-row-meta" style="font-weight:700;color:${c.vigente?'var(--blue)':'var(--text3)'}">$${c.monto.toLocaleString('es-AR')}</div>
        ${accionesCertHtml(c,nombre,grupo,nivel)}
      </div>`).join('')}</div>`;
  } else {
    html+=bpEmptyBox(capEstilo.icon,'Sin certificaciones registradas',null);
  }

  // ── Actividades (workshops, webinars, tech tables)
  // Va antes de Ambassador Week / Off Sites / Get Togethers: primero lo
  // formativo, después lo de comunidad. Se deduplican los registros por
  // evento+fecha porque en la carga manual es normal que quede más de una fila
  // de la misma persona para la misma actividad (mismo criterio que
  // agruparAVPorEvento en js/actividades-virtuales.js).
  const avEstilo=estiloCategoria('Aprendizaje');
  const avUnicos=[...new Map((dAV.records||[]).map(r=>[
    `${r.fields.Evento||''}|${r.fields.Fecha||''}`,r,
  ])).values()];
  // Plegada por defecto: es la única sección que crece sin techo (una fila por
  // actividad a la que fue la persona — 28 en un caso real), y desplegada
  // empujaba Ambassador Week, Off Sites y Get Togethers fuera de la vista. El
  // contador queda visible, así que se sabe cuántas hay sin abrirla.
  html+=`<details class="bp-detalle-plegable">
    <summary class="bp-detalle-section-head bp-detalle-section-sum">
      <div class="bp-detalle-section-left">
        <div class="bp-detalle-section-icon" style="background:${avEstilo.tinte};color:${avEstilo.accent}"><i class="ti ti-presentation"></i></div>
        <span class="bp-detalle-section-title">Actividades</span>
        <span class="bp-detalle-section-badge" style="background:${avEstilo.tinte};color:${avEstilo.accent}">${avUnicos.length} asistencia${avUnicos.length!==1?'s':''}</span>
      </div>
      <i class="ti ti-chevron-down bp-detalle-chev"></i>
    </summary>`;
  if(avUnicos.length){
    html+=`<div class="bp-detalle-rows">${avUnicos.map(r=>{
      const f=r.fields;
      return`<div class="bp-detalle-row">
        <div class="bp-detalle-row-icon" style="background:${avEstilo.tinte};color:${avEstilo.accent}"><i class="ti ti-presentation"></i></div>
        <div class="bp-detalle-row-mid">
          <div class="bp-detalle-row-title">${f.Evento||'—'}</div>
          <div class="bp-detalle-row-sub">${f.Fecha?fmt(f.Fecha):'Sin fecha'}${f.Grupo&&f.Grupo!=='Todos'?` · ${f.Grupo}`:''}</div>
        </div>
      </div>`;
    }).join('')}</div>`;
  } else {
    html+=bpEmptyBox('ti-presentation','Sin actividades registradas',null);
  }
  html+=`</details>`;

  // ── Ambassador Week
  html+=`<div class="bp-detalle-section-head">
    <div class="bp-detalle-section-left">
      <div class="bp-detalle-section-icon" style="background:var(--tinte-amber-icon);color:var(--amber)"><i class="ti ti-star"></i></div>
      <span class="bp-detalle-section-title">Ambassador Week</span>
      <span class="bp-detalle-section-badge" style="background:var(--tinte-amber-icon);color:var(--amber)">${conteoConEtapaAnterior(awVeces,awRecs.length-awVeces,'asistencia','asistencias')}</span>
    </div>
  </div>
  <div class="bp-detalle-section-note">${awCobertura}</div>`;
  if(awRecs.length){
    html+=`<div class="bp-detalle-rows">${awRecs.map(r=>{
      const f=r.fields;
      const edicion=getEdicionAW(f)||'—';
      let pctRaw2=f['Porcentaje cubierto'];
      const pct=pctRaw2!=null?(pctRaw2<=1?Math.round(pctRaw2*100):Number(pctRaw2)):null;
      return`<div class="bp-detalle-row">
        <div class="bp-detalle-row-icon" style="background:var(--tinte-amber-icon);color:var(--amber)"><i class="ti ti-star"></i></div>
        <div class="bp-detalle-row-mid"><div class="bp-detalle-row-title">${edicion}${awPrevia(r)?chipEtapaAnterior():''}</div></div>
        <div class="bp-detalle-row-meta" style="font-weight:600;color:${pct===50?'var(--blue)':pct===100?'var(--green)':'var(--text2)'}">${pct!=null?pct+'% vuelo':'—'}</div>
      </div>`;
    }).join('')}</div>`;
  } else {
    html+=bpEmptyBox('ti-star','Sin asistencias registradas',{onclick:`abrirRegistrarAWPara('${nombreEscJs}')`,label:'Registrar'});
  }

  // ── Off Sites
  html+=`<div class="bp-detalle-section-head">
    <div class="bp-detalle-section-left">
      <div class="bp-detalle-section-icon" style="background:var(--tinte-eng);color:var(--blue)"><i class="ti ti-plane"></i></div>
      <span class="bp-detalle-section-title">Off Sites</span>
      <span class="bp-detalle-section-badge" style="background:var(--tinte-eng);color:var(--blue)">${conteoConEtapaAnterior(osRecs.filter(r=>!osPrevia(r)).length,osRecs.filter(osPrevia).length,'viaje','viajes')}</span>
    </div>
  </div>`;
  if(osRecs.length){
    html+=`<div class="bp-detalle-rows">${osRecs.map(r=>{
      const f=r.fields;
      return`<div class="bp-detalle-row">
        <div class="bp-detalle-row-icon" style="background:var(--tinte-eng);color:var(--blue)"><i class="ti ti-plane"></i></div>
        <div class="bp-detalle-row-mid">
          <div class="bp-detalle-row-title">${f.Destino||'—'}${osPrevia(r)?chipEtapaAnterior():''}</div>
          <div class="bp-detalle-row-sub">${f.Proyecto||''}</div>
        </div>
        <div class="bp-detalle-row-meta">${fmt(f['Fecha inicio'])}${f['Días']?' · '+f['Días']+'d':''}</div>
      </div>`;
    }).join('')}</div>`;
  } else {
    html+=bpEmptyBox('ti-plane','Sin off sites registrados',{onclick:`abrirRegistrarOffSitePara('${nombreEscJs}')`,label:'Registrar'});
  }

  // ── Get Together
  html+=`<div class="bp-detalle-section-head">
    <div class="bp-detalle-section-left">
      <div class="bp-detalle-section-icon" style="background:var(--tinte-pink);color:var(--text-pink-accent)"><i class="ti ti-users"></i></div>
      <span class="bp-detalle-section-title">Get Togethers</span>
      <span class="bp-detalle-section-badge" style="background:var(--tinte-pink);color:var(--text-pink-accent)">${conteoConEtapaAnterior(gtRecs.filter(r=>!gtPrevia(r)).length,gtRecs.filter(gtPrevia).length,'encuentro','encuentros')}</span>
    </div>
  </div>`;
  if(gtRecs.length){
    // Sin el Proyecto: un Get Together es un encuentro de BEON, no una
    // actividad del partner en el que la persona trabaja, así que nombrarlo
    // acá sugería una relación que no existe.
    html+=`<div class="bp-detalle-rows">${gtRecs.map(r=>{
      const f=r.fields;
      return`<div class="bp-detalle-row">
        <div class="bp-detalle-row-icon" style="background:var(--tinte-pink);color:var(--text-pink-accent)"><i class="ti ti-users"></i></div>
        <div class="bp-detalle-row-mid">
          <div class="bp-detalle-row-title">${f.Ciudad||'—'}${f['País']?` <span style="font-weight:500;color:var(--text3)">(${f['País']})</span>`:''}${gtPrevia(r)?chipEtapaAnterior():''}</div>
        </div>
        <div class="bp-detalle-row-meta">${fmt(f.Fecha)}</div>
      </div>`;
    }).join('')}</div>`;
  } else {
    html+=bpEmptyBox('ti-users','Sin get togethers registrados',{onclick:`abrirRegistrarGetTogetherPara('${nombreEscJs}')`,label:'Registrar'});
  }

  document.getElementById('bpd-body').innerHTML=html;
}

function closeBenefPersonaDetalle(e){
  if(!e||e.target===document.getElementById('bp-detalle-overlay')){
    document.getElementById('bp-detalle-overlay').classList.remove('open');
    document.body.style.overflow='';
  }
}

// ─── Estados de un beneficio asignado ─────────────────────────────────────────
// "En pausa" es un tercer estado, para el caso real de alguien que dejó de usar
// el beneficio sin darlo de baja (ej. suspendió las clases de inglés unos
// meses). Cuenta como NO activo en todos los filtros del Hub — que comparan
// contra 'Activo', así que no consume presupuesto ni suma a los KPIs — pero se
// muestra distinto de Inactivo y no lleva Fecha de baja, porque no terminó.
const BENEF_ESTADOS=['Activo','En pausa','Inactivo'];
// Los dos estados que admiten un motivo (por qué se pausó o por qué terminó).
const BENEF_ESTADOS_CON_MOTIVO=new Set(['En pausa','Inactivo']);
function badgeEstadoBenef(estado){
  const e=estado||'Activo';
  const clase=e==='Activo'?'badge-green':e==='En pausa'?'badge-amber':'badge-gray';
  return `<span class="badge ${clase}">${e}</span>`;
}
// El histórico de quienes ya no están en BEON casi nunca tiene la baja cargada
// (el beneficio terminó cuando terminó la relación, no hubo un trámite aparte),
// así que los registros siguen diciendo "Activo". Un badge verde en la card de
// alguien que se fue hace dos años afirma algo falso: ahí el estado real es
// "cerró cuando se fue".
// Una fila fuera de período: o es de una etapa que ya terminó, o es anterior
// a que la persona entrara. En los dos casos no corre hoy, y ese es el criterio
// con el que se cuenta y se suma.
function fueraDePeriodo(f){ return !!(f?.fin||f?.preIngreso); }

// Badge de un beneficio con fecha anterior al ingreso. No dice "Cerrado"
// porque no se cerró: nunca llegó a correr, y lo más probable es que la fecha
// esté mal cargada.
function badgeAnteriorAlIngreso(){
  return '<span class="badge badge-amber" title="La fecha es anterior al ingreso de la persona — probablemente esté mal cargada">Fuera de período</span>';
}

// Texto de esa fila. Se muestran las dos fechas juntas: así se ve si es un
// desfasaje de días (algo entregado en la víspera del primer día) o un error
// de años, que es lo que hay que corregir en Airtable.
function periodoAnteriorAlIngreso(fields,ingreso){
  const act=fields['Fecha activación'];
  return `${fmt(act)} · anterior a su ingreso (${fmt(ingreso)})`;
}

// Una certificación puede estar cargada en dos lugares: la tabla
// Capacitaciones, o como una asignación del beneficio "Certifications" en
// Beneficios Asignados. Es el mismo hecho por dos caminos, y la sección
// "Certifications Sponsorship" miraba solo el primero: alguien con su
// certificación cargada como beneficio veía el monto arriba, en la lista de
// beneficios, y "Sin certificaciones registradas" acá abajo.
//
// No se deduplican las que podrían estar en los dos lados. Si una está
// repetida se ve repetida —con su origen al lado, así se sabe cuál borrar—,
// que es mejor que esconder una silenciosamente porque coincidieron la fecha y
// el monto con otra distinta.
function certificacionesDeCard(caps,benefAsig,catalogo){
  const deCapacitaciones=(caps||[]).map(r=>({
    titulo:(r.fields.Descripción||'').trim(),
    comentario:'',
    fecha:r.fields.Fecha||'',
    monto:Number(r.fields.Monto||0),
    url:(r.fields['URL del curso']||'').trim(),
    origen:'Capacitaciones',
    vigente:true,
  }));
  const deBeneficios=(benefAsig||[])
    .filter(a=>esBeneficioCertifications(beneficioDeAsignacion(a,catalogo).nombre))
    .map(a=>{
      const f=a.fields||{};
      const {benef}=beneficioDeAsignacion(a,catalogo);
      return {
        // Qué certificación es: el campo propio. El comentario NO sirve de
        // título: es texto libre donde se anota el pedido ("Compro un curso de
        // Rails específicamente para diversas necesidades del proyecto. Ya lo
        // inicio."), así que usarlo dejaba un párrafo de tres líneas en
        // negrita como nombre del ítem. Va abajo, como comentario, y el título
        // dice que falta cargarlo.
        titulo:(f.Curso||'').trim(),
        comentario:(f.Comentarios||'').trim(),
        fecha:f['Fecha activación']||'',
        monto:f.Monto?Number(f.Monto)||0:Number(benef?.fields?.Valor)||0,
        url:(f.Link||'').trim(),
        origen:'Beneficios',
        vigente:asignacionVigente(a),
        // Para editarla o borrarla desde acá: al salir de la lista de
        // beneficios, esta es la única fila que la representa en la card.
        id:a.id,
        nombreBeneficio:beneficioDeAsignacion(a,catalogo).nombre,
      };
    });
  // De la más reciente a la más vieja, mezclando los dos orígenes: lo último
  // que hizo la persona es lo que se busca primero.
  return [...deCapacitaciones,...deBeneficios]
    .sort((a,b)=>(b.fecha||'').localeCompare(a.fecha||''));
}

// De dónde salió la fila. Solo se aclara en las que vienen de Beneficios: son
// las nuevas acá, y sin esto no se sabría dónde ir a corregir el monto o la
// fecha. Si además quedó fuera de período, se dice.
function origenCertTexto(c){
  if(c.origen!=='Beneficios') return '';
  return c.vigente
    ? ' · <span style="color:var(--text3)" title="Cargada como beneficio asignado">desde Beneficios</span>'
    : ' · <span style="color:var(--text3)" title="Es de una etapa anterior de la persona en BEON: no consume el tope de hoy">desde Beneficios · fuera de período</span>';
}

// La fecha de la fila. Courses / Certifications Sponsorship no es un beneficio
// que "esté activo desde" una fecha: es un tope anual que se gasta por uso —
// cada curso o certificación se usa un día y consume parte del cupo—. Decir
// "Utilizado el" nombra el hecho que la fecha representa.
//
// Antes iba sin ninguna etiqueta: la fila mostraba una fecha suelta ("01 de
// jul de 2026 · desde Beneficios") que no decía qué era esa fecha.
function fechaCertTexto(c){
  return c?.fecha?`Utilizado el ${fmt(c.fecha)}`:'Sin fecha registrada';
}

// El nombre de la certificación. Si no está cargado se dice, en vez de
// inventarle un título con otro campo: así se nota que falta el dato y se lo
// puede cargar con el lápiz de la misma fila.
function tituloCertHtml(c){
  return c.titulo?escaparHtml(c.titulo):'Certificación sin nombre cargado';
}

// Editar y borrar una certificación. Solo tienen botones las que vienen de
// Beneficios: al sacarlas de la lista de beneficios, esta pasó a ser la única
// fila que las representa en la card, y sin esto quedarían sin forma de
// tocarse. Las que vienen de Capacitaciones se cargan en esa tabla y nunca
// tuvieron acciones acá.
function accionesCertHtml(c,nombrePersona,grupo,nivel){
  if(c.origen!=='Beneficios'||!c.id) return '';
  const p=nombrePersona.replace(/'/g,"\\'"),b=(c.nombreBeneficio||'Certifications').replace(/'/g,"\\'");
  return `<div class="bp-detalle-actions">
    <button class="bp-detalle-action-btn" onclick="editarBenefAsignado('${c.id}','${p}','${grupo}','${nivel}')" title="Editar"><i class="ti ti-pencil"></i></button>
    <button class="bp-detalle-action-btn danger" onclick="eliminarBenefAsignado('${c.id}','${b}','${p}','${grupo}','${nivel}')" title="Eliminar"><i class="ti ti-trash"></i></button>
  </div>`;
}

// Mismo criterio que linkBenefAsignado: el href se valida antes de salir, para
// que un campo mal cargado no termine siendo un javascript:.
function linkCertHtml(url){
  if(!url) return '';
  if(!/^https?:\/\//i.test(url)) return ` · <span title="El link cargado no es una URL válida">${escaparHtml(url)}</span>`;
  return ` · <a href="${escaparHtml(url)}" target="_blank" rel="noopener noreferrer" style="color:var(--blue)">Ver curso →</a>`;
}

// Un beneficio que terminó con la salida de la persona dice "Inactivo", igual
// que uno al que le cargaron la baja a mano. Antes decía "Cerrado", un estado
// que no existe en Airtable y que hacía ver como dos cosas distintas lo que es
// la misma: el beneficio ya no corre.
function badgeEstadoBenefHistorico(estado,finEnBeon){
  if(finEnBeon&&(estado||'Activo')==='Activo'){
    return '<span class="badge badge-gray" title="Terminó cuando la persona dejó BEON. El registro todavía figura Activo en Airtable.">Inactivo</span>';
  }
  return badgeEstadoBenef(estado);
}

// Texto del período de un beneficio asignado, según su estado. Los tres casos
// dicen cosas distintas: Activo abre un período sin cerrar, En pausa tiene
// inicio pero no fin (el beneficio no terminó, así que no lleva Fecha de baja),
// e Inactivo es un período cerrado.
//
// Pero hay beneficios que NO corren en el tiempo, y para esos "Activo desde"
// no describe nada: lo que importa es la fecha del hecho puntual que los
// origina. Un blogpost se publicó, un curso de Udemy se solicitó, en
// O'Reilly/Pluralsight se compartieron credenciales, una certificación se
// solicitó para rendirla, y cada compra del Hardware Bonus se usó un día
// contra el tope.
//
// finEnBeon (la fecha en la que la persona dejó BEON, vacía si sigue en el
// equipo) cierra los períodos abiertos del histórico: un beneficio anual que
// quedó en "Activo" porque nadie le cargó la baja no sigue corriendo si la
// persona se fue en 2024. Los beneficios puntuales no lo necesitan: la fecha
// del hecho no cambia.
// Un beneficio que terminó se leía de tres formas distintas según cómo se
// hubiera cargado la baja: "De X hasta su salida (Y)" con badge "Cerrado" si
// el registro seguía en Activo y la persona se había ido, "Usado desde X ·
// Baja: Y" si tenía la baja cargada, y "Solicitado el X · Baja: Y" si era un
// beneficio puntual. Tres formas de decir lo mismo.
//
// Ahora es una sola: cuándo terminó y por qué.
//   Inactivo desde 15 de may de 2026 · Salida de BEON
//   Inactivo desde 11 de dic de 2021 · Baja: Dropped Classes
// La fecha de alta no se pierde: va al final, en gris.
function textoBenefTerminado(fechaFin,motivo,fechaAlta,aviso){
  const partes=[fechaFin?`Inactivo desde ${fmt(fechaFin)}`:'Inactivo · sin fecha de baja'];
  if(motivo) partes.push(motivo);
  // El aviso va pegado a la fecha que cuestiona, antes del dato de alta.
  const base=partes.join(' · ')+(aviso||'');
  return fechaAlta?`${base} <span style="color:var(--text3)">(alta: ${fmt(fechaAlta)})</span>`:base;
}

// Cuándo y por qué terminó un beneficio, o null si sigue corriendo.
//
// finEtapa es la fecha en que terminó la etapa de la persona en BEON a la que
// pertenece el beneficio (vacía si sigue en el equipo). Cuando alguien se va,
// sus beneficios terminan con ella aunque nadie haya entrado a Airtable a
// darlos de baja uno por uno.
function finDeBenefAsignado(fields,finEtapa){
  const estado=fields.Estado||'Activo';
  const fechaBaja=fields['Fecha de baja'];
  const motivoBaja=(fields['Motivo de baja']||'').trim();
  if(estado==='Activo'){
    // El registro quedó en Activo pero la persona ya no está: terminó con ella.
    return finEtapa?{fecha:finEtapa,motivo:'Salida de BEON'}:null;
  }
  if(estado==='En pausa') return null;   // no terminó: está pausado
  // "Salida de BEON" se lee solo; los demás motivos llevan "Baja:" adelante
  // para distinguir el motivo del hecho de haberse ido.
  return {fecha:fechaBaja||'',
    motivo:!motivoBaja?'':(motivoBaja===MOTIVO_SALIDA_BEON?motivoBaja:`Baja: ${motivoBaja}`),
    // Una baja posterior a la salida no puede ser: el beneficio no siguió
    // corriendo después de que la persona se fuera. Se muestra la fecha
    // cargada —no se la corrige sola— con el aviso al lado, que es lo que
    // hace falta para ir a arreglarla.
    posteriorASalida:!!(finEtapa&&fechaBaja&&fechaBaja>finEtapa)?finEtapa:''};
}

// `primeraFechaCredenciales` es la fecha en que se compartieron por primera vez
// dentro del grupo: solo la sabe quien arma el grupo. Sin ella —fila suelta,
// beneficio que no es de credenciales— la fila se describe sola, como siempre.
function periodoBenefAsignado(fields,nombreBeneficio,finEnBeon,primeraFechaCredenciales){
  const estado=fields.Estado||'Activo';
  const fechaAct=fields['Fecha activación'];
  const fechaBaja=fields['Fecha de baja'];
  if(esBeneficioBlogpost(nombreBeneficio)){
    // Se muestra igual en cualquier estado: la fecha de publicación no cambia
    // si después se marca inactivo, y un post publicado no se "cierra".
    return fechaAct?`Fecha de publicación: ${fmt(fechaAct)}`:'Sin fecha de publicación';
  }
  const etiquetaPuntual=esBeneficioUdemy(nombreBeneficio)?'Solicitado el'
    :esBeneficioAIPath(nombreBeneficio)?'Pago de'
    // Una sola palabra para Courses/Certifications en todo el Hub: la sección
    // Certifications Sponsorship dice "Utilizado el", y esta rama tiene que
    // decir lo mismo si alguna vez vuelve a renderizar uno (hoy no los
    // muestra: quedan fuera de la lista por consumeTopeBeneficios).
    :esBeneficioCertifications(nombreBeneficio)?'Utilizado el'
    // La primera dice que se compartieron; las posteriores, que se
    // recompartieron. Son la misma cuenta, no un acceso nuevo.
    :esBeneficioCredenciales(nombreBeneficio)
      ?etiquetaFilaCredenciales(fechaAct,primeraFechaCredenciales)
    :esBeneficioOneTime(nombreBeneficio)?'Usado el':'';

  // Un beneficio puntual NO termina porque la persona se vaya: el curso se
  // compró, las credenciales se compartieron, la compra se hizo. Ese hecho ya
  // ocurrió y su fecha no cambia. Solo se lee como terminado si tiene una baja
  // cargada de verdad (un acceso que se dio de baja, un curso que se canceló).
  const fin=finDeBenefAsignado(fields,etiquetaPuntual?'':finEnBeon);
  if(fin){
    const aviso=fin.posteriorASalida
      ? ` <span style="color:var(--chip-amber-text)" title="La persona dejó BEON antes de esa fecha: el beneficio no pudo seguir corriendo">⚠ posterior a su salida (${fmt(fin.posteriorASalida)})</span>`
      : '';
    return textoBenefTerminado(fin.fecha,fin.motivo,fechaAct,aviso);
  }

  if(etiquetaPuntual){
    if(!fechaAct) return 'Sin fecha registrada';
    // AI Path: Accounting registra sólo el mes de la cuota. Mostrar un día
    // ("1 de sept") diría algo que no se sabe.
    const base=esBeneficioAIPath(nombreBeneficio)
      ?`${etiquetaPuntual} ${fmtMesAnio(fechaAct)}`
      :`${etiquetaPuntual} ${fmt(fechaAct)}`;
    // El hecho ya ocurrió y su fecha no cambia: el curso se compró, las
    // credenciales se compartieron. Pero si la persona dejó BEON, eso no es
    // parte de lo que se le cubre hoy, y el badge ya dice "Inactivo" — sin
    // esta aclaración la fila no explica desde cuándo, y queda leyéndose como
    // algo vigente al lado de un badge que dice lo contrario.
    return finEnBeon?`${base} · inactivo desde su salida (${fmt(finEnBeon)})`:base;
  }
  if(estado==='En pausa'){
    return fechaAct?`En pausa · empezó el ${fmt(fechaAct)}`:'En pausa · sin fecha de inicio';
  }
  return fechaAct?`Activo desde ${fmt(fechaAct)}`:'Sin fecha registrada';
}

// Encabezado del desplegable de un beneficio con varias asignaciones.
// En O'Reilly/Pluralsight, volver a compartir las credenciales (porque cambió
// la contraseña) suma una asignación más, y el encabezado las contaba como
// accesos activos distintos: "2 asignaciones · 2 activas" para una sola
// persona con un solo acceso. Lo que interesa ahí es desde cuándo lo tiene y
// cuántas veces hubo que recompartírselas.
// Monto del encabezado de un grupo. Para lo que se compra por unidad (varios
// cursos de Udemy) el total suma; para credenciales es un pago único, así que
// se muestra el monto del acceso, no la suma de las veces que se recompartió.
function montoGrupoBenef(g){
  const todas=g.items||[];
  // Si parte del grupo quedó cerrada en una etapa anterior en BEON, el monto
  // del encabezado es el que corre HOY. Sumar la etapa vieja decía que a quien
  // se fue y volvió se le cubren $120/mes cuando se le cubren $100. Si NO
  // quedó nada vigente (el histórico de quien ya no está), se suma todo: ahí
  // el encabezado describe lo que llegó a tener, no lo que tiene.
  const vigentes=todas.filter(f=>!fueraDePeriodo(f));
  const items=vigentes.length?vigentes:todas;
  const montoDe=f=>Number(f.r.fields.Monto||g.benef?.fields?.Valor||0);
  if(esBeneficioCredenciales(g.nombre)){
    const monto=items.reduce((max,f)=>Math.max(max,montoDe(f)),0);
    return monto?`<span class="bp-detalle-row-amount">$${monto.toLocaleString('es-AR')}</span>`:'';
  }
  const total=items.reduce((s,f)=>s+montoDe(f),0);
  if(!total) return '';
  // El Hardware Bonus se puede gastar en varias compras hasta el tope: lo útil
  // no es cuánto lleva gastado, sino cuánto le queda. El tope es el Valor del
  // catálogo (el monto de cada fila es una compra parcial).
  const tope=Number(g.benef?.fields?.Valor||0);
  if(esBeneficioOneTime(g.nombre)&&tope){
    return `<span class="bp-detalle-row-amount">$${total.toLocaleString('es-AR')} de $${tope.toLocaleString('es-AR')}</span>`;
  }
  // En un beneficio mensual las asignaciones no son gastos que se suman una
  // vez: son el monto que corre por mes. Alguien a quien le ampliaron AI Tools
  // de $10 a $20 leía "$20 en total", como si fuera un pago único de $20, en
  // vez de los $20/mes que efectivamente tiene. Mismo criterio que la fila
  // (montoBenefAsignado) y que la tarjeta del catálogo (montoCatalogoBenef).
  if(esBeneficioMensual(g.nombre)){
    return `<span class="bp-detalle-row-amount">$${total.toLocaleString('es-AR')}/mes</span>`;
  }
  return `<span class="bp-detalle-row-amount">$${total.toLocaleString('es-AR')} en total</span>`;
}
function resumenGrupoBenef(g,finEnBeon){
  const items=g.items||[];
  // En el histórico de quien ya no está, contar "activas" repite el problema
  // del badge verde: ninguna sigue corriendo.
  if(finEnBeon&&!esBeneficioCredenciales(g.nombre)){
    return `${items.length} registros en su histórico`;
  }
  // Grupo mixto: alguien que volvió y tiene asignaciones de las dos etapas.
  // Decir "3 asignaciones · 3 activas" ahí es justamente lo que se reportó.
  if((g.cerradas||g.preIngreso)&&!esBeneficioCredenciales(g.nombre)){
    const vig=items.length-(g.cerradas||0)-(g.preIngreso||0);
    const partes=[`${vig} vigente${vig!==1?'s':''}`];
    if(g.cerradas) partes.push(`${g.cerradas} de su etapa anterior`);
    if(g.preIngreso) partes.push(`${g.preIngreso} anterior${g.preIngreso!==1?'es':''} a su ingreso`);
    return partes.join(' · ');
  }
  // El mismo texto que el modal del beneficio: una sola función, para que el
  // mismo acceso no se lea distinto según desde dónde se lo mire.
  if(esBeneficioCredenciales(g.nombre)){
    return textoCredencialesCompartidas(items.map(f=>f.r.fields['Fecha activación']));
  }
  return `${items.length} asignaciones${g.activos?` · ${g.activos} activa${g.activos!==1?'s':''}`:''}`;
}

// Monto de un beneficio asignado. Prioridad al Monto propio de la asignación
// (editable) sobre el valor fijo del catálogo — mismo criterio que se usa para
// sumar el total usado.
//
// El "/año" vale para los beneficios anuales, pero no para los que se pagan por
// unidad (ver esBeneficioPorUnidad en js/beneficios.js): en Udemy el monto es
// lo que costó ese curso, no un cupo anual — y con tres cursos juntos el sufijo
// además hacía leer tres montos anuales donde hay tres compras.
function montoBenefAsignado(fields,benefCatalogo,nombreBeneficio){
  const monto=fields.Monto||benefCatalogo?.fields?.Valor;
  if(!monto) return '';
  const cifra=`$${Number(monto).toLocaleString('es-AR')}`;
  if(esBeneficioMensual(nombreBeneficio)) return `${cifra}/mes`;
  return esBeneficioPorUnidad(nombreBeneficio)?cifra:`${cifra}/año`;
}

// ─── El curso de Udemy, completable desde la propia fila ──────────────────────
// El dato falta en bastantes registros, y abrir el modal de edición entero para
// escribir una línea era desproporcionado: la fila que dice "Curso sin cargar"
// se completa ahí mismo.
function contenidoCursoLinea(id,curso){
  const texto=(curso||'').trim();
  if(texto) return `<i class="ti ti-book"></i><span>${escaparHtml(texto)}</span>`;
  // Sin permiso de escritura queda como estaba: el dato falta igual, pero no
  // hay nada que esta persona pueda hacer al respecto.
  return puedeEscribir()
    ? `<i class="ti ti-book"></i><button type="button" class="benef-curso-cargar" onclick="editarCursoInline('${id}')">Curso sin cargar — cargalo</button>`
    : `<i class="ti ti-book"></i><span>Curso sin cargar</span>`;
}
function pintarCursoLinea(id,curso){
  const linea=document.getElementById(`curso-linea-${id}`);
  if(!linea) return;
  linea.style.color=(curso||'').trim()?'':'var(--text3)';
  linea.innerHTML=contenidoCursoLinea(id,curso);
}
function editarCursoInline(id){
  const linea=document.getElementById(`curso-linea-${id}`);
  if(!linea) return;
  const actual=(spBenefAsigActual.find(r=>r.id===id)?.fields?.Curso||'').trim();
  linea.style.color='';
  linea.innerHTML=`<i class="ti ti-book"></i>
    <input class="benef-curso-input" id="curso-input-${id}" placeholder="Nombre del curso"
      onkeydown="if(event.key==='Enter'){event.preventDefault();guardarCursoInline('${id}')}else if(event.key==='Escape')cancelarCursoInline('${id}')">
    <button type="button" class="benef-curso-ok" onclick="guardarCursoInline('${id}')">Guardar</button>
    <button type="button" class="benef-curso-cancelar" onclick="cancelarCursoInline('${id}')" title="Cancelar">×</button>`;
  const input=document.getElementById(`curso-input-${id}`);
  // Por value y no por el atributo: un nombre con comillas rompería el HTML.
  input.value=actual;
  input.focus();
}
function cancelarCursoInline(id){
  pintarCursoLinea(id,spBenefAsigActual.find(r=>r.id===id)?.fields?.Curso||'');
}
async function guardarCursoInline(id){
  const input=document.getElementById(`curso-input-${id}`);
  const valor=(input?.value||'').trim();
  if(!valor){ toast('Escribí el nombre del curso',true); input?.focus(); return; }
  try{
    await atPatch(`Beneficios Asignados/${id}`,{Curso:valor});
  }catch(e){
    toast('No se pudo guardar el curso: '+e.message,true);
    return; // el input queda abierto con lo escrito, para no perderlo
  }
  // Se actualiza el registro que ya tiene la card en memoria en vez de volver a
  // pedir las seis tablas de la persona: lo único que cambió es este campo.
  const rec=spBenefAsigActual.find(r=>r.id===id);
  if(rec) rec.fields.Curso=valor;
  pintarCursoLinea(id,valor);
  toast('Curso guardado ✓');
}

// El campo Link lo comparten Udemy y Blogpost, pero no apuntan a lo mismo: uno
// lleva al curso y el otro a la publicación. El texto era siempre "Ver
// publicación", así que un curso de Udemy invitaba a ver una publicación que no
// existe.
function textoLinkBenefAsignado(nombreBeneficio){
  return esBeneficioUdemy(nombreBeneficio)?'Ver curso':'Ver publicación';
}

// Un curso de Udemy sin link cargado dejaba la fila con un hueco donde las
// demás tienen el acceso al curso, y eso se leía como "este no tiene" en vez
// de "falta cargarlo". Se dice que falta, igual que con el nombre del curso.
//
// Solo en Udemy: es el beneficio donde el link es parte de lo que se espera
// que esté cargado, y es de lo que se pidió estandarizar.
function faltaLinkBenefHtml(nombreBeneficio){
  if(!esBeneficioUdemy(nombreBeneficio)) return '';
  return `<span class="bp-detalle-row-link" style="color:var(--text3)" title="Falta cargar el link del curso"><i class="ti ti-link-off"></i>Sin link al curso</span>`;
}

// Link de un beneficio asignado, listo para poner en la fila. Solo se acepta
// http/https: el valor lo carga una persona en Airtable y un "javascript:" en
// un href se ejecutaría al clickearlo. Si no valida, se muestra como texto
// plano en vez de descartarlo — el dato sigue estando cargado.
function linkBenefAsignado(fields,nombreBeneficio){
  const url=(fields.Link||'').trim();
  if(!url) return '';
  // Regex y no new URL(): el chequeo es una condición de seguridad y no puede
  // depender de que exista una API del entorno — si URL faltara, todos los
  // links válidos se degradarían a texto sin que nadie se entere. Con exigir
  // que arranque en http:// o https:// alcanza para descartar javascript:.
  const ok=/^https?:\/\//i.test(url);
  const texto=textoLinkBenefAsignado(nombreBeneficio);
  return ok
    ? `<a class="bp-detalle-row-link" href="${url.replace(/"/g,'&quot;')}" target="_blank" rel="noopener noreferrer"><i class="ti ti-external-link"></i>${texto}</a>`
    : `<span class="bp-detalle-row-link" title="El link cargado no es una URL válida"><i class="ti ti-link-off"></i>${url}</span>`;
}

// Porcentajes de asistencia del histórico migrado del Sheet — son el dato que
// justifica varias bajas ("removed for low commitment"), así que se muestran
// junto al período. Se comparan contra null/'' y no por truthiness, porque 0%
// de asistencia es un valor real y es justamente el que más importa mostrar.
function asistenciaBenefAsignado(fields){
  const mes=fields['% asistencia mensual'];
  const anio=fields['% asistencia anual'];
  return [
    mes!=null&&mes!==''?`${Math.round(Number(mes))}% mes`:'',
    anio!=null&&anio!==''?`${Math.round(Number(anio))}% año`:'',
  ].filter(Boolean).join(' · ');
}

// Muestra u oculta los campos que dependen del Estado, y ajusta sus labels.
//
// La Fecha de baja solo aparece con Inactivo: "En pausa" admite motivo pero no
// fecha de baja, porque el beneficio no terminó.
function toggleCamposBajaBenef(){
  const estado=document.getElementById('f-eba-estado')?.value||'Activo';

  const fg=document.getElementById('fg-eba-motivo');
  if(fg) fg.style.display=BENEF_ESTADOS_CON_MOTIVO.has(estado)?'block':'none';
  const lbl=document.getElementById('lbl-eba-motivo');
  if(lbl) lbl.textContent=estado==='En pausa'?'Motivo de la pausa':'Motivo de la baja';

  const fgFecha=document.getElementById('fg-eba-fecha-baja');
  if(fgFecha) fgFecha.style.display=estado==='Inactivo'?'block':'none';
  // Al pasar a Inactivo se propone hoy, que es el caso más común, pero queda
  // editable: la fecha real de baja suele ser anterior al momento en que se
  // carga en el Hub. Solo se propone si el campo está vacío, para no pisar una
  // fecha que la persona acaba de escribir o que ya venía guardada.
  const input=document.getElementById('f-eba-fecha-baja');
  if(input&&estado==='Inactivo'&&!input.value) input.value=new Date().toISOString().slice(0,10);
}

// Editar Monto/Fecha activación/Estado de un beneficio ya asignado — el
// registro se busca en spBenefAsigActual (cargado por verBenefPersona) en
// vez de volver a pedirlo a Airtable.
function editarBenefAsignado(id,nombre,grupo,nivel){
  const rec=spBenefAsigActual.find(r=>r.id===id);
  if(!rec) return;
  const f=rec.fields;
  const bId=Array.isArray(f.Beneficio)?f.Beneficio[0]:f.Beneficio;
  const benef=cacheBeneficiosRaw.find(b=>b.id===bId||b.fields.Beneficio===bId);
  const bNombre=benef?.fields.Beneficio||bId||'—';
  const esTerapia=esBeneficioTerapia(bNombre),esUdemy=esBeneficioUdemy(bNombre),esConQuarterAuto=esBeneficioConQuarterAuto(bNombre);
  const esCertif=esBeneficioCertifications(bNombre);
  const esBlogpost=esBeneficioBlogpost(bNombre),esConLink=esBeneficioConLink(bNombre);
  _openFormModal({
    title:`Editar — ${bNombre}`,
    html:()=>`
<div class="field-group"><label class="field-label">Beneficio</label><input class="field-input" value="${bNombre}" disabled></div>
<div class="field-group"><label class="field-label">Monto ($)</label><input class="field-input" id="f-eba-monto" type="number" min="0" value="${f.Monto||''}" placeholder="Valor del catálogo si se deja vacío"></div>
<div class="field-group"><label class="field-label">Fecha activación</label><input class="field-input" id="f-eba-fecha" type="date" value="${f['Fecha activación']||''}"></div>
<div class="field-group"><label class="field-label">Estado</label>
  <select class="field-input" id="f-eba-estado" onchange="toggleCamposBajaBenef()">
    ${BENEF_ESTADOS.map(e=>`<option value="${e}"${(f.Estado||'Activo')===e?' selected':''}>${e}</option>`).join('')}
  </select>
</div>
<div class="field-group" id="fg-eba-fecha-baja" style="display:${f.Estado==='Inactivo'?'block':'none'}">
  <label class="field-label">Fecha de baja</label>
  <input class="field-input" id="f-eba-fecha-baja" type="date" value="${f['Fecha de baja']||''}">
  <div class="field-hint" style="font-size:11px;color:var(--text3);padding:4px 0 0">Cuándo dejó de usar el beneficio. Se propone la fecha de hoy, pero podés poner la real.</div>
</div>
<div class="field-group" id="fg-eba-motivo" style="display:${BENEF_ESTADOS_CON_MOTIVO.has(f.Estado)?'block':'none'}">
  <label class="field-label" id="lbl-eba-motivo">${f.Estado==='En pausa'?'Motivo de la pausa':'Motivo de la baja'}</label>
  <textarea class="field-input" id="f-eba-motivo" placeholder="Ej: dejó de usarlo, cambió de beneficio…">${f['Motivo de baja']||''}</textarea>
</div>
${esTerapia?`
<div class="field-group"><label class="field-label">Frecuencia</label>
  <select class="field-input" id="f-eba-frecuencia">
    <option value="">Seleccioná…</option>
    ${['Semanal','Quincenal','Mensual','Otro'].map(o=>`<option value="${o}"${f.Frecuencia===o?' selected':''}>${o}</option>`).join('')}
  </select>
</div>
<div class="field-group"><label class="field-label">Profesional asignado</label><input class="field-input" id="f-eba-profesional" value="${f['Profesional Asignado']||''}"></div>
`:''}
${esUdemy?`
<div class="field-group"><label class="field-label">Curso</label><input class="field-input" id="f-eba-curso" value="${f.Curso||''}"></div>
<div class="field-hint" style="font-size:11px;color:var(--text3);padding:0 0 8px">El Quarter se recalcula solo si cambiás la Fecha activación.</div>
`:''}
${esConLink?`
<div class="field-group"><label class="field-label">${esBlogpost?'Link a la publicación':'Link'}</label><input class="field-input" id="f-eba-link" type="url" value="${f.Link||''}" placeholder="https://…"></div>
`:''}
${esCertif?`
<div class="field-group"><label class="field-label">Certificación</label>
  <input class="field-input" id="f-eba-curso" value="${f.Curso||''}" placeholder="Ej: AWS Solutions Architect Associate">
</div>
<div class="field-group"><label class="field-label">Comentarios</label>
  <textarea class="field-input" id="f-eba-comentarios" placeholder="Ej: cuándo la rinde, si el monto es estimado, quién la aprobó…">${f.Comentarios||''}</textarea>
</div>
`:''}`,
    save:async()=>{
      const v=id2=>document.getElementById(id2)?.value||'';
      const fecha=v('f-eba-fecha');
      const nuevoEstado=v('f-eba-estado')||'Activo';
      const fields={
        Estado:nuevoEstado,
        'Fecha activación':fecha||null,
        Monto:v('f-eba-monto')?Number(v('f-eba-monto')):null,
      };
      if(BENEF_ESTADOS_CON_MOTIVO.has(nuevoEstado)){
        fields['Motivo de baja']=v('f-eba-motivo')||null;
      } else {
        fields['Motivo de baja']=null;
      }
      if(nuevoEstado==='Inactivo'){
        // La fecha sale del campo, no de new Date(): antes se forzaba a hoy y
        // no había manera de corregirla, así que la fecha real de la baja se
        // terminaba anotando a mano en el motivo. El campo se pre-rellena con
        // hoy (ver toggleCamposBajaBenef), así que dejarlo como viene mantiene
        // el comportamiento anterior sin impedir cambiarlo.
        fields['Fecha de baja']=v('f-eba-fecha-baja')||null;
      } else {
        // "En pausa" no lleva Fecha de baja: el beneficio no terminó. Si venía
        // de Inactivo y se reabre como pausado, se limpia la baja anterior.
        fields['Fecha de baja']=null;
      }
      if(esTerapia){
        fields.Frecuencia=v('f-eba-frecuencia')||null;
        fields['Profesional Asignado']=v('f-eba-profesional')||null;
      }
      // Certifications usa el mismo campo para el nombre: antes no tenía
      // dónde guardarlo y terminaba anotado en Comentarios, que es texto
      // libre del pedido y no el nombre de la certificación.
      if(esUdemy||esCertif) fields.Curso=v('f-eba-curso')||null;
      if(esConLink) fields.Link=v('f-eba-link')||null;
      if(esCertif) fields.Comentarios=v('f-eba-comentarios')||null;
      if(esConQuarterAuto) fields.Quarter=fecha?quarterLabel(fecha):null;
      await atPatch(`Beneficios Asignados/${id}`,fields);
      await verBenefPersona(nombre,grupo,nivel);
      return true;
    },
  });
}

function eliminarBenefAsignado(id,nombreBeneficio,nombre,grupo,nivel){
  // Cuando alguien deja BEON sus beneficios NO se borran: quedan inactivos con
  // su fecha de salida, y eso es el historial de lo que se le cubrió. Borrar
  // uno lo hace desaparecer sin dejar rastro, y ya pasó: un AI Tools que había
  // que marcar inactivo terminó eliminado y no quedó forma de saber que había
  // existido.
  //
  // El cartel no lo impide —a veces hay que borrar un registro cargado por
  // error, que es para lo que está— pero dice qué se está por perder.
  const rec=spBenefAsigActual.find(r=>r.id===id);
  const fin=rec?finEtapaDeFila(rec.fields,finEnBeonDe(nombre),finEtapaPreviaDe(nombre)):'';
  const msg=fin
    ? `${nombre} dejó BEON el ${fmt(fin)}, así que este beneficio ya figura como Inactivo desde esa fecha. Eliminarlo borra el historial de lo que se le cubrió, y no se puede deshacer.`
    : 'Esta acción no se puede deshacer.';
  showConfirm(
    `¿Eliminar "${nombreBeneficio}" de ${nombre}?`,
    msg,
    async()=>{
      await atDelete('Beneficios Asignados',id).catch(()=>{});
      toast('Beneficio eliminado ✓');
      await Promise.all([loadAll(),verBenefPersona(nombre,grupo,nivel)]);
    }
  );
}

function closeSidePanel(){
  document.getElementById('sp-panel').classList.remove('open');
  document.getElementById('sp-overlay').classList.remove('open');
  document.body.style.overflow='';
}
