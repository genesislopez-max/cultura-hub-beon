// ─── BENEFICIOS con filtro por grupo ─────────────────────────────────────────
// ── CACHE BENEFICIOS COMPLETO ────────────────────────────────────────────────
async function loadBeneficios(){
  const [dBenef, dAsig, dPres] = await Promise.all([
    atGet('Beneficios','&sort[0][field]=Beneficio&sort[0][direction]=asc'),
    atGet('Beneficios Asignados'),
    atGet('Presupuesto Loyalty')
  ]);
  cacheBeneficiosRaw=dBenef.records||[];
  cachePresupuestoLoyalty=dPres.records||[];

  // Resolver linked records en Beneficios Asignados
  cacheBenefAsignados=(dAsig.records||[]).map(r=>{
    const f={...r.fields};
    // Persona: si es linked record (array de IDs), resolver a nombre
    if(Array.isArray(f.Persona)){
      const id=f.Persona[0];
      const match=cachePersonasRaw.find(p=>p.id===id);
      f.Persona=match?match.fields.Nombre:id;
    }
    // Beneficio: si es linked record (array de IDs), resolver a nombre
    if(Array.isArray(f.Beneficio)){
      const id=f.Beneficio[0];
      const match=cacheBeneficiosRaw.find(b=>b.id===id);
      f.Beneficio=match?match.fields.Beneficio:id;
    }
    return {...r, fields:f};
  });
  const tabCount=document.getElementById('benef-tab-count-catalogo');
  if(tabCount) tabCount.textContent=cacheBeneficiosRaw.length;
  poblarFiltroBeneficioNombre();
  poblarSelectorTEM('benef-persona-tem');
  renderBenefCatalogo();
  renderBenefPersonas();
  renderBenefMetricas();
}

function poblarFiltroBeneficioNombre(){
  const sel=document.getElementById('benef-nombre');
  if(!sel) return;
  const actual=sel.value;
  const nombres=[...new Set(cacheBeneficiosRaw.map(b=>b.fields.Beneficio).filter(Boolean))].sort();
  sel.innerHTML='<option value="">Todos los beneficios</option>'+nombres.map(n=>`<option value="${n}"${n===actual?' selected':''}>${n}</option>`).join('');
}

// El botón "+" de arriba abre un form distinto según el tab activo: alta de
// beneficio al catálogo en "Catálogo", o asignación de un beneficio a una
// persona puntual en "Por persona" (FORMS['beneficios-asignados'] ya existía
// pero no estaba conectado a ningún botón).
// HR y Manager no ven la pestaña de Métricas (cinturón de seguridad además
// de ocultar el botón — por si algo la dispara directamente).
const BENEF_ROLES_SIN_METRICAS=new Set(['hr','manager']);
// Roles que solo pueden ver un grupo de Beneficios. Es el espejo en el cliente
// de lo que ya aplica el servidor (api/_lib/roles.js): acá no protege nada,
// solo evita ofrecer una vista que vendría vacía.
const GRUPO_BENEFICIOS_FIJO={hr:'Core Team',tem:'Engineers'};

// Se llama al arrancar (ver aplicarRestriccionesDeAcceso() en nav.js) —
// oculta/fija controles de Beneficios según el rol. Los elementos ya están
// en el DOM desde que carga index.html, así que no hace falta esperar a
// loadBeneficios() (que recién corre cuando el usuario entra a la sección).
function aplicarRestriccionesBeneficios(){
  const rol=rolUsuarioActual();
  if(BENEF_ROLES_SIN_METRICAS.has(rol)){
    document.querySelector('.benef-tab[onclick*="metricas"]')?.style.setProperty('display','none');
  }
  // El grupo queda fijo para quien solo puede ver uno: el servidor ya no le
  // manda los beneficios del otro, así que dejar el selector libre solo
  // ofrecería una vista que vuelve vacía.
  const grupoFijo=GRUPO_BENEFICIOS_FIJO[rol];
  if(grupoFijo){
    const sel=document.getElementById('benef-persona-grupo');
    if(sel){ sel.value=grupoFijo; sel.disabled=true; }
  }
}

function switchBenefTab(tab, btn){
  if(tab==='metricas'&&BENEF_ROLES_SIN_METRICAS.has(rolUsuarioActual())){
    tab='catalogo';
    btn=document.querySelector('.benef-tab[onclick*="catalogo"]');
  }
  document.querySelectorAll('.benef-tab').forEach(b=>b.classList.remove('active'));
  if(btn) btn.classList.add('active');
  document.getElementById('benef-tab-catalogo').style.display=tab==='catalogo'?'':'none';
  document.getElementById('benef-tab-personas').style.display=tab==='personas'?'':'none';
  const tabMetricas=document.getElementById('benef-tab-metricas');
  if(tabMetricas) tabMetricas.style.display=tab==='metricas'?'':'none';
  const ab=document.getElementById('btn-add');
  if(ab) ab.style.display=tab==='metricas'?'none':'flex';
  if(tab==='metricas'){
    poblarAnioBenefQ();
    if(!benefMetricasInicializado){
      const hoy=new Date();
      const selAnio=document.getElementById('benefq-anio');
      if(selAnio) selAnio.value=String(hoy.getFullYear());
      document.getElementById('benefq-trimestre').value=String(Math.floor(hoy.getMonth()/3)+1);
      benefMetricasInicializado=true;
    }
    renderBenefUsoActual();
    renderBenefMetricasQ();
    return;
  }
  const formKey=tab==='personas'?'beneficios-asignados':'beneficios';
  currentForm=FORMS[formKey];
  const lbl=document.getElementById('btn-label');
  if(lbl) lbl.textContent=LABELS[formKey];
}

// ─── MÉTRICAS POR TRIMESTRE ───────────────────────────────────────────────────
// "Alta" = una asignación (Beneficios Asignados) cuya Fecha de activación cae
// dentro del trimestre elegido — mide cuánto se usó cada beneficio en ese
// período, más allá de si sigue activo hoy.
function poblarAnioBenefQ(){
  const sel=document.getElementById('benefq-anio');
  if(!sel) return;
  const anios=new Set([new Date().getFullYear()]);
  cacheBenefAsignados.forEach(r=>{
    const f=r.fields['Fecha activación'];
    if(f) anios.add(new Date(f+'T12:00:00').getFullYear());
  });
  const actual=sel.value;
  sel.innerHTML=[...anios].sort((a,b)=>b-a).map(a=>`<option value="${a}"${String(a)===actual?' selected':''}>${a}</option>`).join('');
}

// ─── USO ACTUAL DEL CATÁLOGO ──────────────────────────────────────────────────
// "Qué porcentaje de la gente está usando X" es una pregunta distinta de las
// del trimestre: no mide movimiento de un período sino el estado de hoy, o sea
// cuántas personas tienen ese beneficio ACTIVO ahora mismo.
//
// El denominador no es todo el equipo: un beneficio de Core Team medido contra
// los 40 del equipo daría un porcentaje bajo que no dice nada. Se cuenta sobre
// las personas a las que les corresponde — su grupo y su nivel Loyalty, el
// mismo criterio con el que el Hub lista los beneficios accesibles de cada uno.
function personasActivasParaMetricas(grupoFil){
  return (cachePersonasRaw||[]).filter(p=>
    estaEnElEquipo(p)&&(!grupoFil||getRolGroup(p.fields['Rol en empresa']||'')===grupoFil));
}

function beneficioAplicaAPersona(b,p){
  const grupoBenef=b?.fields?.Grupo||'Ambos';
  const grupoOk=grupoBenef==='Ambos'||grupoBenef===getRolGroup(p?.fields?.['Rol en empresa']||'');
  return grupoOk&&tieneAccesoBeneficio(normalizarNivel(p?.fields?.['Nivel Loyalty']),b?.fields?.['Nivel Loyalty']||'Todos');
}

function usoActualBeneficios(grupoFil){
  const equipo=personasActivasParaMetricas(grupoFil);
  const porNombre=new Map(equipo.map(p=>[normalizarNombre(p.fields.Nombre),p]));
  const asignacionesActivas=(cacheBenefAsignados||[]).filter(asignacionVigente);

  return (cacheBeneficiosRaw||[])
    .filter(b=>(b.fields.Estado||'Activo')==='Activo')
    .map(b=>{
      const nombre=b.fields.Beneficio||'';
      // Solo gente del equipo de hoy: quien ya se fue sigue teniendo su
      // asignación cargada y no puede contar como que lo está usando.
      const usando=new Set();
      asignacionesActivas.forEach(a=>{
        if(valorVinculado(a.fields.Beneficio)!==nombre) return;
        const persona=normalizarNombre(valorVinculado(a.fields.Persona));
        if(persona&&porNombre.has(persona)) usando.add(persona);
      });
      const elegibles=new Set(equipo.filter(p=>beneficioAplicaAPersona(b,p)).map(p=>normalizarNombre(p.fields.Nombre)));
      // Quien ya lo tiene cuenta como elegible aunque su nivel no llegue: se dan
      // excepciones, y sin esto el porcentaje podía pasar de 100.
      usando.forEach(n=>elegibles.add(n));

      const porGrupo={};
      usando.forEach(n=>{
        const grupo=getRolGroup(porNombre.get(n)?.fields?.['Rol en empresa']||'');
        if(grupo) porGrupo[grupo]=(porGrupo[grupo]||0)+1;
      });

      return {
        nombre,
        usando:usando.size,
        elegibles:elegibles.size,
        pct:elegibles.size?Math.round(usando.size/elegibles.size*100):0,
        porGrupo,
      };
    })
    // Los que no le corresponden a nadie del grupo elegido van al final: su 0%
    // no es "nadie lo usa", es "acá no aplica", y arriba ensucian la lectura.
    .sort((a,b)=>(b.elegibles?1:0)-(a.elegibles?1:0)||b.pct-a.pct||b.usando-a.usando||a.nombre.localeCompare(b.nombre));
}

function renderBenefUsoActual(){
  const cont=document.getElementById('benefuso-container');
  if(!cont) return;
  const grupoFil=document.getElementById('benefuso-grupo')?.value||'';
  const filas=usoActualBeneficios(grupoFil);
  if(!filas.length){
    cont.innerHTML='<div style="padding:24px;text-align:center;color:var(--text3);font-size:13px;">No hay beneficios activos en el catálogo.</div>';
    return;
  }
  cont.innerHTML=`<div style="padding:10px 18px 0;font-size:11.5px;color:var(--text3);line-height:1.5">
      Quiénes lo tienen activo hoy, sobre las personas del equipo a las que les corresponde (su grupo y su nivel Loyalty). No es del trimestre: es la foto de este momento.
    </div>
    <table class="data-table"><thead><tr><th>Beneficio</th><th>Personas usándolo</th><th>% de quienes pueden tenerlo</th></tr></thead><tbody>
    ${filas.map(({nombre,usando,elegibles,pct,porGrupo})=>{
      const desglose=grupoFil?'':desgloseGrupoTexto(porGrupo);
      const color=pct>=60?'var(--green)':pct>=25?'var(--blue)':'var(--text3)';
      // Sin nadie a quien le corresponda, un 0% se leería como "nadie lo usa"
      // cuando lo que pasa es que ese beneficio no es para este grupo.
      if(!elegibles){
        return`<tr><td>${nombre}</td>
        <td style="color:var(--text3)">—</td>
        <td><span style="font-size:12px;color:var(--text3)">No le corresponde a este grupo</span></td></tr>`;
      }
      return`<tr><td>${nombre}</td>
      <td style="font-weight:600">${usando}<span style="font-weight:400;font-size:11px;color:var(--text3)"> de ${elegibles}</span>
        ${desglose?`<div style="font-weight:400;font-size:11px;color:var(--text3)">${desglose}</div>`:''}</td>
      <td>
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="flex:1;max-width:140px;height:6px;background:var(--border);border-radius:3px;overflow:hidden"><div style="width:${pct}%;height:100%;background:${color};border-radius:3px"></div></div>
          <span style="font-size:12px;color:var(--text2)">${pct}%</span>
        </div>
      </td></tr>`;
    }).join('')}
  </tbody></table>`;
}

function renderBenefMetricasQ(){
  const anio=Number(document.getElementById('benefq-anio')?.value)||new Date().getFullYear();
  const q=Number(document.getElementById('benefq-trimestre')?.value)||1;
  const mesInicio=(q-1)*3;
  const inicio=new Date(anio,mesInicio,1);
  const fin=new Date(anio,mesInicio+3,0); // último día del 3er mes del trimestre

  // El grupo sale de la persona que recibió el beneficio, no del campo Grupo
  // del catálogo: ese dice a quién le CORRESPONDE el beneficio (y "Ambos" no
  // dice nada), mientras que acá se está midiendo quién lo usó.
  const grupoFil=document.getElementById('benefq-grupo')?.value||'';
  const delGrupo=r=>!grupoFil||grupoDeAsignacion(r)===grupoFil;

  const conFecha=cacheBenefAsignados.filter(r=>r.fields['Fecha activación']&&delGrupo(r));
  document.getElementById('bq-sinfecha').textContent=cacheBenefAsignados.filter(r=>!r.fields['Fecha activación']&&delGrupo(r)).length;

  const altasQ=conFecha.filter(r=>{
    const f=new Date(r.fields['Fecha activación']+'T12:00:00');
    return f>=inicio&&f<=fin;
  });
  document.getElementById('bq-altas').textContent=altasQ.length;
  document.getElementById('bq-altas-sub').textContent=`Q${q} ${anio}${grupoFil?` · ${grupoFil}`:''}`;

  document.getElementById('bq-personas').textContent=personasUnicasQ(altasQ);

  const ranking=rankingBenefQ(altasQ);
  // "Más usado" por personas distintas y no por cantidad de filas: una fila no
  // significa lo mismo en cada beneficio (ver rankingBenefQ).
  const top=beneficioMasUsadoQ(ranking);
  document.getElementById('bq-top').textContent=top?top.nombre:'—';
  document.getElementById('bq-top-sub').textContent=top
    ?`${top.personas} persona${top.personas!==1?'s':''} · ${top.altas} alta${top.altas!==1?'s':''}`
    :'Sin altas en este período';

  const cont=document.getElementById('benefq-ranking-container');
  if(!cont) return;
  if(!ranking.length){
    cont.innerHTML='<div style="padding:24px;text-align:center;color:var(--text3);font-size:13px;">Sin altas registradas en este trimestre.</div>';
    return;
  }
  const totalAltas=altasQ.length;
  const totalPersonas=personasUnicasQ(altasQ);
  cont.innerHTML=`${avisoCargasQ(altasQ)}
  <table class="data-table"><thead><tr><th>Beneficio</th><th>Altas en el Q</th><th title="Entre paréntesis, qué parte de la gente con alta en el Q recibió este beneficio">Personas</th><th title="Qué parte de las altas del trimestre es este beneficio">% de las altas</th></tr></thead><tbody>
    ${ranking.map(({nombre,altas,personas,retroactivas,porGrupo})=>{
      const pct=totalAltas?Math.round(altas/totalAltas*100):0;
      // Con un grupo elegido, desglosar sería repetir el mismo número.
      const desglose=grupoFil?'':desgloseGrupoTexto(porGrupo);
      const cobertura=coberturaBenefQ(personas,totalPersonas);
      return`<tr><td>${nombre}</td>
      <td style="font-weight:600">${altas}${retroactivas?`<span style="font-weight:400;font-size:11px;color:var(--text3)" title="Se cargaron más de ${DIAS_CARGA_RETROACTIVA} días después de la fecha que declaran"> · ${retroactivas} retro</span>`:''}</td>
      <td style="font-weight:600">${personas}${cobertura?`<span style="font-weight:400;font-size:11px;color:var(--text3)" title="De las ${totalPersonas} personas con alta en el Q"> · ${cobertura}%</span>`:''}${desglose?`<div style="font-weight:400;font-size:11px;color:var(--text3)">${desglose}</div>`:''}</td>
      <td>
        <div style="display:flex;align-items:center;gap:8px;">
          <div style="flex:1;max-width:140px;height:6px;background:var(--border);border-radius:3px;overflow:hidden"><div style="width:${pct}%;height:100%;background:var(--blue);border-radius:3px"></div></div>
          <span style="font-size:12px;color:var(--text2)">${pct}%</span>
        </div>
      </td></tr>`;
    }).join('')}
  </tbody></table>`;
}

// ─── Cómo leer el ranking del trimestre ───────────────────────────────────────
// Una fila de Beneficios Asignados no significa lo mismo en cada beneficio:
// Blogposts genera una por publicación (una persona con 4 posts son 4 altas) y
// Udemy una por curso, mientras que Terapia o Clases de Inglés generan UNA sola
// por persona que dura todo el año. Contando filas, los beneficios que se
// registran por unidad encabezan el ranking por cómo se cargan y no por cuánta
// gente los usa. Por eso cada fila muestra también las personas distintas, que
// sí se puede comparar entre beneficios.
function personasUnicasQ(altasQ){
  const personas=new Set();
  (altasQ||[]).forEach(r=>{
    const nombre=normalizarNombre(valorVinculado(r.fields?.Persona));
    if(nombre) personas.add(nombre);
  });
  return personas.size;
}

// A qué grupo pertenece una asignación: el de la PERSONA que la recibió. El
// campo Grupo del catálogo dice a quién le corresponde el beneficio —y "Ambos"
// no distingue nada—, así que no sirve para medir quién lo usó.
// Devuelve '' si la persona no está en el caché: mejor no clasificarla que
// meterla en el grupo equivocado (getRolGroup manda todo lo que no reconoce a
// Engineers, y un nombre que no matchea caería ahí en silencio).
function grupoDeAsignacion(r){
  const nombre=normalizarNombre(valorVinculado(r?.fields?.Persona));
  if(!nombre) return '';
  const persona=(cachePersonasRaw||[]).find(p=>normalizarNombre(p.fields.Nombre)===nombre);
  return persona?getRolGroup(persona.fields['Rol en empresa']||''):'';
}

// "3 Eng · 1 Core" debajo de las personas, para ver la división sin tener que
// cambiar el selector y comparar de memoria. Vacío si todas son del mismo
// grupo: ahí el número de arriba ya lo dice.
function desgloseGrupoTexto(porGrupo){
  const eng=porGrupo?.Engineers||0;
  const core=porGrupo?.['Core Team']||0;
  if(!eng||!core) return '';
  return `${eng} Eng · ${core} Core`;
}

function rankingBenefQ(altasQ){
  const porBenef=new Map();
  (altasQ||[]).forEach(r=>{
    const nombre=valorVinculado(r.fields?.Beneficio);
    if(!nombre) return;
    if(!porBenef.has(nombre)){
      porBenef.set(nombre,{nombre,altas:0,personas:new Set(),retroactivas:0,porGrupo:{}});
    }
    const entrada=porBenef.get(nombre);
    entrada.altas++;
    const persona=normalizarNombre(valorVinculado(r.fields?.Persona));
    if(persona&&!entrada.personas.has(persona)){
      entrada.personas.add(persona);
      // Se cuenta una vez por persona, no por fila: si no, cuatro blogposts de
      // la misma persona darían "4 Eng" al lado de "1 persona".
      const grupo=grupoDeAsignacion(r);
      if(grupo) entrada.porGrupo[grupo]=(entrada.porGrupo[grupo]||0)+1;
    }
    if(esAltaRetroactiva(r)) entrada.retroactivas++;
  });
  return [...porBenef.values()]
    .map(e=>({nombre:e.nombre,altas:e.altas,personas:e.personas.size,retroactivas:e.retroactivas,porGrupo:e.porGrupo}))
    .sort((a,b)=>b.altas-a.altas||b.personas-a.personas||a.nombre.localeCompare(b.nombre));
}

// La tarjeta "Beneficio más usado" se resuelve por personas distintas: es la
// única de las dos cifras que compara peras con peras.
// Las dos cifras del ranking son porcentajes de cosas distintas y se estaban
// leyendo como la misma: "1 persona · 4%" hacía pensar que ese 4% era de gente,
// cuando el 4% es la porción de las ALTAS del trimestre (1 de 25). El de gente
// es otro: 1 de 21 personas con alta en el Q = 5%.
//
// La columna dice ahora "% de las altas" (suma 100%) y la cobertura va al lado
// de las personas: qué parte de la gente con alta en el Q recibió ese
// beneficio. Esta NO suma 100%, porque una persona puede recibir varios.
function coberturaBenefQ(personas,totalPersonas){
  if(!personas||!totalPersonas) return 0;
  return Math.round(personas/totalPersonas*100);
}

function beneficioMasUsadoQ(ranking){
  if(!(ranking||[]).length) return null;
  return [...ranking].sort((a,b)=>b.personas-a.personas||b.altas-a.altas||a.nombre.localeCompare(b.nombre))[0];
}

// ─── Altas cargadas retroactivamente ──────────────────────────────────────────
// El trimestre se calcula con la Fecha activación, que es la fecha del hecho.
// Pero subir histórico crea hoy registros que declaran fechas de antes, y si
// esa fecha cae en el trimestre que se está mirando, se mezclan con las altas
// reales del período sin ninguna marca.
//
// Airtable devuelve en cada registro cuándo se creó (createdTime) y el Hub lo
// venía ignorando. La distancia entre esa fecha y la que declara el registro
// separa una cosa de la otra: cargar un beneficio el día que se da deja días de
// diferencia; subir el histórico de dos años deja meses.
//
// No dice que el dato esté mal —un blogpost de julio cargado en septiembre es
// correcto y también sale marcado— dice que el registro no se cargó en el
// momento, que es justo lo que hay que saber antes de leer el ranking como uso
// del trimestre.
const DIAS_CARGA_RETROACTIVA=30;

function diasEntreActivacionYCarga(r){
  const activacion=r?.fields?.['Fecha activación'];
  const creado=r?.createdTime;
  if(!activacion||!creado) return null;
  const msActivacion=new Date(activacion+'T12:00:00').getTime();
  const msCreado=new Date(creado).getTime();
  if(isNaN(msActivacion)||isNaN(msCreado)) return null;
  const dias=Math.round((msCreado-msActivacion)/86400000);
  // La fecha de activación se ancla al mediodía, así que una carga hecha esa
  // misma mañana da una diferencia negativa chiquita que redondea a -0. Son
  // cero días, no "menos cero".
  return dias===0?0:dias;
}

function esAltaRetroactiva(r,dias=DIAS_CARGA_RETROACTIVA){
  const distancia=diasEntreActivacionYCarga(r);
  return distancia!=null&&distancia>dias;
}

// La distancia entre las dos fechas no alcanza sola: si la carga de histórico
// puso como Fecha activación el día en que se subió, el registro declara una
// fecha de este trimestre Y se creó ese mismo día, así que no se marca como
// retroactivo aunque el hecho sea viejo. Lo que delata esa carga es otra cosa:
// un montón de altas creadas todas el mismo día.
//
// Se pide un mínimo absoluto y además que sea una porción grande del trimestre,
// para no avisar por un martes en que People Ops cargó cinco beneficios.
const MIN_ALTAS_MISMO_DIA=5;
const PCT_ALTAS_MISMO_DIA=0.3;

function diaDeCarga(r){ return (r?.createdTime||'').slice(0,10); }

function mayorCargaEnBloqueQ(altasQ,minimo=MIN_ALTAS_MISMO_DIA,porcion=PCT_ALTAS_MISMO_DIA){
  const total=(altasQ||[]).length;
  if(!total) return null;
  const porDia=new Map();
  (altasQ||[]).forEach(r=>{
    const dia=diaDeCarga(r);
    if(dia) porDia.set(dia,(porDia.get(dia)||0)+1);
  });
  let mayor=null;
  porDia.forEach((cantidad,dia)=>{
    if(cantidad<minimo||cantidad<total*porcion) return;
    if(!mayor||cantidad>mayor.cantidad) mayor={dia,cantidad};
  });
  return mayor;
}

function avisoCargasQ(altasQ){
  const total=(altasQ||[]).length;
  const retro=(altasQ||[]).filter(r=>esAltaRetroactiva(r)).length;
  const bloque=mayorCargaEnBloqueQ(altasQ);
  if(!retro&&!bloque) return '';
  const frases=[];
  if(retro){
    frases.push(`<b>${retro} de ${total} altas</b> se cargaron retroactivamente: el registro se creó más de ${DIAS_CARGA_RETROACTIVA} días después de la fecha que declara.`);
  }
  if(bloque){
    frases.push(`<b>${bloque.cantidad} de ${total}</b> se cargaron todas el mismo día (${fmt(bloque.dia)}).`);
  }
  return `<div class="benefq-aviso-cargas" style="display:flex;gap:8px;align-items:flex-start;margin:0 0 10px;padding:10px 12px;border-radius:10px;background:var(--chip-amber-bg);color:var(--chip-amber-text);font-size:12px;line-height:1.5">
    <i class="ti ti-history" style="font-size:15px;flex-shrink:0;margin-top:1px"></i>
    <span>${frases.join(' ')} Suele pasar al subir histórico, y hace que el ranking no se lea como el uso real del período.</span>
  </div>`;
}

function renderBenefMetricas(){
  const activos=cacheBeneficiosRaw.filter(r=>(r.fields.Estado||'Activo')==='Activo').length;
  document.getElementById('mb-activos').textContent=activos;

  // Presupuesto total usado = suma de valores de beneficios asignados activos
  const totalUsado=sumarMontosAsignados(cacheBenefAsignados.filter(asignacionVigente));
  // "Resto del equipo", HR y Manager ven el catálogo/asignaciones de su
  // grupo, pero no el agregado de gasto total — se oculta la tarjeta entera
  // (no solo el número) para no dejar la etiqueta sin nada al lado. TEM y
  // Full sí lo ven.
  const presupuestoEl=document.getElementById('mb-presupuesto');
  const presupuestoCard=presupuestoEl?.closest('.metric');
  if(['equipo','hr','manager'].includes(rolUsuarioActual())){
    if(presupuestoCard) presupuestoCard.style.display='none';
  } else {
    if(presupuestoCard) presupuestoCard.style.display='';
    if(presupuestoEl) presupuestoEl.textContent=totalUsado>0?`$${totalUsado.toLocaleString('es-AR')}`:'—';
  }

  // Personas con/sin beneficios — solo sobre el equipo activo hoy, igual
  // criterio (yaEgreso) que el resto de las vistas de Beneficios.
  const nombresActivos=new Set(cachePersonasRaw.filter(estaEnElEquipo).map(p=>(p.fields.Nombre||'').trim()));
  const personasConBenef=new Set(cacheBenefAsignados.filter(asignacionVigente).map(a=>{
    const nombre=Array.isArray(a.fields.Persona)?a.fields.Persona[0]:a.fields.Persona;
    return (nombre||'').trim();
  }).filter(nombre=>nombresActivos.has(nombre)));
  const totalPersonas=nombresActivos.size;
  document.getElementById('mb-personas').textContent=personasConBenef.size;
  document.getElementById('mb-personas-sub').textContent=`de ${totalPersonas} en el equipo`;
  document.getElementById('mb-sinbenef').textContent=Math.max(0,totalPersonas-personasConBenef.size);
}


// Niveles Loyalty en orden
function tieneAccesoBeneficio(nivelPersona, nivelBeneficio){
  if(!nivelBeneficio||nivelBeneficio==='Todos') return true;
  const idxPersona=LOYALTY_ORDER.indexOf(nivelPersona);
  const idxBenef=LOYALTY_ORDER.indexOf(nivelBeneficio);
  return idxPersona>=idxBenef;
}
// Color + ícono por categoría, para que las tarjetas del catálogo se
// distingan de un vistazo (ver diseño "Catálogo de beneficios" en
// claude.ai/design). "Otro" usa un tinte neutro fijo porque no tiene un par
// de variables temáticas propio como el resto.
const CATEGORIA_ESTILO={
  'Salud':{tinte:'var(--tinte-eng)',accent:'var(--blue)',icon:'ti-heart'},
  'Bienestar':{tinte:'var(--tinte-core)',accent:'var(--purple)',icon:'ti-brain'},
  'Aprendizaje':{tinte:'var(--tinte-teal)',accent:'var(--text-teal-accent)',icon:'ti-school'},
  'Tiempo':{tinte:'var(--tinte-pink)',accent:'var(--text-pink-accent)',icon:'ti-beach'},
};
const CATEGORIA_OTRO={tinte:'rgba(139,147,167,0.14)',accent:'var(--text3)',icon:'ti-package'};
function estiloCategoria(cat){ return CATEGORIA_ESTILO[cat]||CATEGORIA_OTRO; }

function filtrarBeneficios(){
  renderBenefCatalogo();
}

// Limpiar un filtro puntual desde su chip, o todos de una con "Limpiar todo"
// (no toca el buscador de texto libre ni el filtro de "Beneficio" puntual,
// que ya dejan el catálogo reducido por su cuenta).
function limpiarFiltroBenefCatalogo(campo){
  const el=document.getElementById(`benef-${campo}`);
  if(el) el.value='';
  renderBenefCatalogo();
}
function limpiarTodosFiltrosBenefCatalogo(){
  ['grupo','cat','loyalty','estado'].forEach(campo=>{
    const el=document.getElementById(`benef-${campo}`);
    if(el) el.value='';
  });
  renderBenefCatalogo();
}

function renderBenefCatalogo(){
  const q=(document.getElementById('benef-search')?.value||'').toLowerCase();
  const nombreFil=document.getElementById('benef-nombre')?.value||'';
  const grupo=document.getElementById('benef-grupo')?.value||'';
  const cat=document.getElementById('benef-cat')?.value||'';
  const loyalty=document.getElementById('benef-loyalty')?.value||'';
  const estado=document.getElementById('benef-estado')?.value||'';

  let recs=cacheBeneficiosRaw.filter(r=>{
    const f=r.fields;
    const g=f.Grupo||'Ambos';
    const matchQ=!q||(f.Beneficio||'').toLowerCase().includes(q)||(f.Descripción||'').toLowerCase().includes(q);
    const matchNombre=!nombreFil||f.Beneficio===nombreFil;
    const matchG=!grupo||g===grupo||g==='Ambos';
    const matchC=!cat||(f.Categoría||'')=== cat;
    // Filtro loyalty: mostrar beneficios accesibles desde ese nivel o superiores
    const matchL=!loyalty||tieneAccesoBeneficio(loyalty, f['Nivel Loyalty']||'Todos');
    const matchE=!estado||(f.Estado||'Activo')===estado;
    return matchQ&&matchNombre&&matchG&&matchC&&matchL&&matchE;
  });

  document.getElementById('badge-beneficios-h').textContent=`${recs.length} beneficios`;

  const chipsCont=document.getElementById('benef-chips-container');
  if(chipsCont){
    const chips=[];
    if(grupo) chips.push({campo:'grupo',label:grupo});
    if(cat) chips.push({campo:'cat',label:cat});
    if(loyalty) chips.push({campo:'loyalty',label:`Nivel: ${loyalty}`});
    if(estado) chips.push({campo:'estado',label:estado});
    if(chips.length){
      chipsCont.style.display='flex';
      chipsCont.innerHTML=`<span style="font-size:12px;color:var(--text3);font-weight:500">Filtros activos:</span>`
        +chips.map(c=>`<button onclick="limpiarFiltroBenefCatalogo('${c.campo}')" style="display:flex;align-items:center;gap:6px;padding:5px 8px 5px 12px;border-radius:999px;border:1px solid var(--chip-eng);background:var(--tinte-eng);color:var(--text-eng-accent);font-family:'Plus Jakarta Sans',sans-serif;font-size:12px;font-weight:600;cursor:pointer;">${c.label}<i class="ti ti-x" style="font-size:12px"></i></button>`).join('')
        +`<button onclick="limpiarTodosFiltrosBenefCatalogo()" style="background:none;border:none;color:var(--text3);font-size:12px;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:2px;">Limpiar todo</button>`;
    } else {
      chipsCont.style.display='none';
      chipsCont.innerHTML='';
    }
  }

  // Agrupar por grupo para render dividido
  const engineers=recs.filter(r=>{const g=r.fields.Grupo||'Ambos';return g==='Engineers'||g==='Ambos';});
  const coreTeam=recs.filter(r=>{const g=r.fields.Grupo||'Ambos';return g==='Core Team'||g==='Ambos';});

  // seccionGrupo es el grupo de la sección donde se está pintando esta
  // tarjeta (Engineers o Core Team) — un beneficio "Ambos" aparece en las
  // dos secciones, así que el modal de "quién lo tiene" de cada una se
  // acota a su propio grupo (si no, mostraría los dos grupos mezclados).
  function benefCard(r,seccionGrupo){
    const f=r.fields;
    const g=f.Grupo||'Ambos';
    const nivel=f['Nivel Loyalty']||'';
    const valor=montoCatalogoBenef(f,seccionGrupo);
    const activo=(f.Estado||'Activo')==='Activo';
    const est=estiloCategoria(f.Categoría);
    const statusBg=activo?'var(--chip-green-bg)':'var(--chip-amber-bg)';
    const statusFg=activo?'var(--chip-green-text)':'var(--chip-amber-text)';
    const statusDot=activo?'var(--green)':'var(--amber)';
    return`<div class="tr-clickable" onclick="abrirBenefDetalleModal('${r.id}','${seccionGrupo}')" style="position:relative;background:var(--bg2);border:1px solid var(--border);border-radius:14px;padding:16px;overflow:hidden;">
      <div style="position:absolute;inset:0 auto 0 0;width:3px;background:${est.accent}"></div>
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px">
        <div style="width:40px;height:40px;border-radius:11px;display:flex;align-items:center;justify-content:center;background:${est.tinte}">
          <i class="ti ${est.icon}" style="font-size:19px;color:${est.accent}"></i>
        </div>
        <div style="display:flex;align-items:center;gap:6px">
          <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 9px;border-radius:999px;font-size:11px;font-weight:600;background:${statusBg};color:${statusFg}">
            <span style="width:6px;height:6px;border-radius:999px;background:${statusDot}"></span>${activo?'Activo':'Inactivo'}
          </span>
          <button onclick="event.stopPropagation();editarBeneficio('${r.id}')" title="Editar beneficio" style="background:none;border:none;cursor:pointer;color:var(--text3);padding:2px;line-height:1;flex-shrink:0;"><i class="ti ti-pencil" style="font-size:15px"></i></button>
        </div>
      </div>
      <div style="font-size:14.5px;font-weight:700;color:var(--text);margin-bottom:4px">${f.Beneficio||'—'}</div>
      <div style="font-size:12px;line-height:1.5;color:var(--text3);margin-bottom:12px;min-height:32px">${f.Descripción||''}</div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding-top:12px;border-top:1px solid var(--border)">
        <span style="font-size:11px;font-weight:600;color:${est.accent};padding:3px 8px;border-radius:6px;background:${est.tinte}">${f.Categoría||'—'}</span>
        ${chipPeriodicidadBenef(f.Beneficio)}
        <span style="font-size:11px;font-weight:500;color:var(--text2);padding:3px 8px;border-radius:6px;background:var(--bg)">${(!nivel||nivel==='Todos')?'Todos los niveles':`desde ${nivel}`}</span>
        <span style="font-size:11px;font-weight:500;color:var(--text2);padding:3px 8px;border-radius:6px;background:var(--bg)">${g}</span>
        ${valor?`<span style="margin-left:auto;font-size:12px;font-weight:600;color:var(--text2)">${valor}</span>`:''}
      </div>
    </div>`;
  }

  const container=document.getElementById('benef-catalogo-container');
  if(!recs.length){
    container.innerHTML='<div style="padding:24px;text-align:center;color:var(--text3);font-size:13px;">Sin resultados</div>';
    return;
  }

  const gridOpen='<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;padding:16px 18px">';

  // Mismo tratamiento visual (tarjeta redondeada + header en degradado) que
  // ya usan los grupos de mes en Cumpleaños/Aniversarios — adentro, en vez de
  // una tabla, ahora va una grilla de tarjetas de beneficio.
  let html='';
  if(engineers.length){
    html+=`<div style="border-radius:10px;overflow:hidden;border:1px solid var(--border);margin:14px 14px 22px;">
      <div style="padding:14px 18px;background:linear-gradient(90deg,var(--tinte-eng) 0%,var(--bg2) 100%);border-left:3px solid var(--blue);display:flex;align-items:center;gap:12px;">
        <span style="font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:var(--blue)">Engineers & Tech</span>
        <span style="flex:1;height:1px;background:var(--border)"></span>
        <span class="badge badge-blue">${engineers.length} beneficio${engineers.length!==1?'s':''}</span>
      </div>
      ${gridOpen}${engineers.map(r=>benefCard(r,'Engineers')).join('')}</div>
    </div>`;
  }
  if(coreTeam.length){
    html+=`<div style="border-radius:10px;overflow:hidden;border:1px solid var(--border);margin:0 14px 14px;">
      <div style="padding:14px 18px;background:linear-gradient(90deg,var(--tinte-core) 0%,var(--bg2) 100%);border-left:3px solid var(--purple);display:flex;align-items:center;gap:12px;">
        <span style="font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:var(--purple)">Core Team</span>
        <span style="flex:1;height:1px;background:var(--border)"></span>
        <span class="badge badge-purple">${coreTeam.length} beneficio${coreTeam.length!==1?'s':''}</span>
      </div>
      ${gridOpen}${coreTeam.map(r=>benefCard(r,'Core Team')).join('')}</div>
    </div>`;
  }
  container.innerHTML=html;
}

// grupoFiltro acota la lista de personas a Engineers/Core Team — clave para
// un beneficio "Ambos" (ej. clase de inglés), donde el catálogo tiene una
// sola tarjeta por grupo pero conviene poder ver solo quiénes de cada uno
// lo usan.
function personasActivasBeneficio(nombreBeneficio,grupoFiltro,temFiltro){
  return cacheBenefAsignados.filter(a=>{
    const bNombre=typeof a.fields.Beneficio==='string'?a.fields.Beneficio:(Array.isArray(a.fields.Beneficio)?a.fields.Beneficio[0]:'');
    if(bNombre!==nombreBeneficio||(a.fields.Estado||'Activo')!=='Activo') return false;
    const nombrePersona=typeof a.fields.Persona==='string'?a.fields.Persona:(Array.isArray(a.fields.Persona)?a.fields.Persona[0]:'');
    if(!personaActiva(nombrePersona)) return false;
    if(grupoFiltro==='Engineers'||grupoFiltro==='Core Team'){
      const persona=(cachePersonasRaw||[]).find(p=>(p.fields.Nombre||'').trim()===(nombrePersona||'').trim());
      if(!persona||getRolGroup(persona.fields['Rol en empresa']||'')!==grupoFiltro) return false;
    }
    if(temFiltro&&managerDePersona(nombrePersona)!==temFiltro) return false;
    return true;
  });
}

// Clickear una tarjeta del catálogo abre este modal con la lista de personas
// que tienen ese beneficio activo (Beneficios Asignados) — reemplaza el
// expand-inline que tenía la vista de tabla, que no tiene dónde "empujar"
// contenido en una grilla de tarjetas.
function abrirBenefDetalleModal(id,seccionGrupo){
  const r=cacheBeneficiosRaw.find(b=>b.id===id);
  if(!r) return;
  // El panorama arranca en "ya aplican": es la decisión que se viene a tomar.
  benefDetalleActual={r,grupoFiltro:seccionGrupo,filtroHW:'aplican'};
  document.getElementById('benef-detalle-titulo').textContent=r.fields.Beneficio||'—';
  // En Hardware Bonus la mitad del contenido es justamente quién NO lo tiene,
  // así que "Quién tiene este beneficio" decía menos de lo que se muestra.
  const sub=document.getElementById('benef-detalle-sub');
  if(sub) sub.textContent=(esBeneficioOneTime(r.fields.Beneficio)
    ?'Quién lo tiene, quién ya aplica y quién todavía no'
    :'Quién tiene este beneficio')
    +` · ${PERIODICIDADES[periodicidadBenef(r.fields.Beneficio)].etiqueta}: ${ayudaPeriodicidadBenef(r.fields.Beneficio).replace(/^./,c=>c.toLowerCase())}`;
  poblarSelectorTEM('benef-detalle-tem');
  document.getElementById('benef-detalle-tem').value='';
  pintarBenefDetalle('');
  document.getElementById('benef-detalle-overlay').style.display='flex';
}
function cerrarBenefDetalleModal(){
  document.getElementById('benef-detalle-overlay').style.display='none';
  benefDetalleActual=null;
  soltarMedidorPanorama();
}
// Un solo lugar que pinta el cuerpo del modal: así la medida del bloque fijo
// —de la que cuelga el encabezado de la tabla— se recalcula en cada render y
// no sólo al abrirlo.
function pintarBenefDetalle(temFiltro){
  if(!benefDetalleActual) return;
  document.getElementById('benef-detalle-body').innerHTML=contenidoBenefDetalle(
    benefDetalleActual.r,benefDetalleActual.grupoFiltro,temFiltro,benefDetalleActual.filtroHW);
  medirBloqueFijoPanorama();
}
// Re-renderiza el detalle abierto cuando se cambia el select de TEM, sin
// volver a abrir el modal (benefDetalleActual guarda el beneficio/grupo vigente).
function filtrarBenefDetalle(){
  if(!benefDetalleActual) return;
  pintarBenefDetalle(document.getElementById('benef-detalle-tem')?.value||'');
}

// ── El encabezado de la tabla, fijo debajo del bloque del resumen ───────────
//
// El `top` del encabezado es el alto del bloque fijo, y ese alto no es un
// número que se pueda escribir a mano: el resumen se reacomoda en una o dos
// filas según el ancho, y las tarjetas también. Se mide y se vuelve a medir
// cuando cambia.
//
// Si la medición fallara, el encabezado queda en top:0 y se esconde DEBAJO del
// bloque, que tiene más z-index. Se pierde el encabezado, que es lo que había
// antes — pero no queda flotando en el medio de la tabla, que sería peor.
let medidorPanorama=null;
function soltarMedidorPanorama(){
  if(medidorPanorama){ medidorPanorama.disconnect(); medidorPanorama=null; }
}
function medirBloqueFijoPanorama(){
  soltarMedidorPanorama();
  const body=document.getElementById('benef-detalle-body');
  if(!body) return;
  const fijo=body.querySelector('.pn-fijo');
  if(!fijo){ body.style.removeProperty('--pn-fijo-alto'); return; }
  const medir=()=>body.style.setProperty('--pn-fijo-alto',
    `${Math.round(fijo.getBoundingClientRect().height)}px`);
  medir();
  // El alto cambia al redimensionar la ventana aunque no se vuelva a pintar.
  if(typeof ResizeObserver!=='undefined'){
    medidorPanorama=new ResizeObserver(medir);
    medidorPanorama.observe(fijo);
  }
}
// La tabla que usan los beneficios que NO son Hardware Bonus. Antes era una
// lista de divs con el detalle pegado a la derecha: con largos muy distintos
// no se podía comparar leyendo en vertical. Mismas columnas para todos.
function tablaBenefDetalleHtml(encabezados,filas){
  return `<div class="pn-caja"><div class="pn-tabla-scroll">
    <table class="pn-tabla">
      <thead><tr>${encabezados.map(h=>`<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${filas.join('')}</tbody>
    </table></div></div>`;
}
function contenidoBenefDetalle(r,grupoFiltro,temFiltro,filtroHW){
  const nombreBenef=r.fields.Beneficio;
  // El Hardware Bonus no se contesta con "quién lo tiene": se habilita por
  // tiempo en el nivel, así que lo que hace falta es quién ya cumple y todavía
  // no lo recibió. Su panorama ya incluye a quienes compraron algo, con su
  // saldo, así que no se lista aparte: cada persona aparece una sola vez.
  if(esBeneficioOneTime(nombreBenef)){
    return panoramaHardwareHtml(r,grupoFiltro,temFiltro,filtroHW||'aplican');
  }
  const activos=personasActivasBeneficio(nombreBenef,grupoFiltro,temFiltro);
  if(!activos.length){
    const sufijoGrupo=(grupoFiltro==='Engineers'||grupoFiltro==='Core Team')?` de ${grupoFiltro}`:'';
    return `<div class="pn-vacio">Nadie${sufijoGrupo} tiene este beneficio activo en este momento.</div>`;
  }
  // En credenciales, una fila POR PERSONA: volver a compartirlas no es otro
  // acceso. Antes la misma persona aparecía tantas veces como recompartidos
  // tuviera, y el contador la contaba una vez por cada uno.
  if(esBeneficioCredenciales(nombreBenef)){
    const accesos=accesosPorPersonaCredenciales(activos);
    const filas=accesos.map(p=>`<tr>
      <td><span class="pn-persona">${avH(p.nombre)}${escaparHtml(p.nombre)}</span></td>
      <td class="pn-detalle">${textoCredencialesCompartidas(p.fechas)}</td>
      <td class="pn-tope"><span class="pn-tope-txt">${p.monto?`$${p.monto.toLocaleString('es-AR')}`:'—'}</span></td>
    </tr>`);
    return `<div class="pn-cuenta">${accesos.length} persona${accesos.length!==1?'s':''} con acceso</div>
      ${tablaBenefDetalleHtml(['Persona','Acceso','Costo'],filas)}`;
  }
  const filas=activos.map(a=>{
    const nombre=valorVinculado(a.fields.Persona)||'—';
    const monto=a.fields.Monto?`$${Number(a.fields.Monto).toLocaleString('es-AR')}`:'—';
    const extra=[a.fields.Frecuencia,a.fields['Profesional Asignado'],a.fields.Curso,a.fields.Quarter]
      .filter(Boolean).map(escaparHtml).join(' · ');
    return `<tr>
      <td><span class="pn-persona">${avH(nombre)}${escaparHtml(nombre)}</span></td>
      <td class="pn-detalle">${extra||'<span style="color:var(--text3)">—</span>'}</td>
      <td class="pn-tope"><span class="pn-tope-txt">${monto}</span></td>
    </tr>`;
  });
  // El encabezado decía "personas" y contaba ASIGNACIONES: alguien con tres
  // cursos de Udemy se contaba como tres personas. Ahora cuenta personas, y
  // aclara el total de asignaciones cuando no coinciden.
  const personas=new Set(activos.map(a=>normalizarNombre(valorVinculado(a.fields?.Persona)))).size;
  const sufijo=activos.length!==personas?` · ${activos.length} asignaciones`:'';
  return `<div class="pn-cuenta">${personas} persona${personas!==1?'s':''} usando este beneficio${sufijo}</div>
    ${tablaBenefDetalleHtml(['Persona','Detalle','Monto'],filas)}`;
}

// ─── El panorama del Hardware Bonus dentro del modal del beneficio ────────────
//
// Antes eran cinco bloques apilados, y quien ya había comprado algo aparecía
// dos veces: arriba en "personas usando este beneficio" con el monto suelto, y
// abajo en "les queda saldo" con otro texto. Ahora es UNA tabla con una fila
// por persona y su estado en una columna, más las tarjetas de arriba, que son
// el resumen y a la vez el filtro.
function tarjetasPanoramaHardwareHtml(panorama,filtro){
  const filas=filasPanoramaHardware(panorama);
  const defs=[{id:'todos',rotulo:'Todas'}].concat(GRUPOS_HARDWARE);
  return `<div class="pn-tarjetas">${defs.map(def=>{
    const n=def.id==='todos'?filas.length:(panorama?.[def.id]||[]).length;
    const activa=def.id===filtro;
    return `<button type="button" class="pn-tj pn-tj-${def.id}" aria-pressed="${activa}"
      onclick="filtrarPanoramaHardware('${def.id}')">
      <span class="pn-tj-top"><span class="pn-tj-punto"></span><span class="pn-tj-num">${n}</span></span>
      <span class="pn-tj-rot">${def.rotulo}</span></button>`;
  }).join('')}</div>`;
}
function filaPanoramaHardwareHtml(p,tope){
  const def=GRUPOS_HARDWARE.find(d=>d.id===p.grupo)||{situacion:'—',chip:'chip-gris'};
  return `<tr>
    <td><span class="pn-persona">${avH(p.nombre)}${escaparHtml(p.nombre)}</span></td>
    <td><span class="chip chip-nivel">${escaparHtml(p.nivel||'—')}</span>${
      p.desde?`<span class="pn-desde">desde ${fmt(p.desde)}</span>`:''}</td>
    <td><span class="chip ${def.chip}">${def.situacion}</span></td>
    <td class="pn-detalle">${detallePanoramaHardware(p)}</td>
    <td class="pn-tope">${topePanoramaHardwareHtml(p,tope)}</td>
  </tr>`;
}
// El pie dice lo que se decide: con el filtro en "ya aplican", cuánto
// compromete aprobarlos a todos.
function piePanoramaHardware(visibles,total,filtro,tope){
  if(filtro==='aplican'&&visibles.length){
    const plata=`$${(visibles.length*(Number(tope)||0)).toLocaleString('es-AR')}`;
    return `${visibles.length} ${visibles.length===1?'persona':'personas'} · aprobarlas a todas compromete <strong>${plata}</strong>`;
  }
  return `${visibles.length} de ${total} ${total===1?'persona':'personas'}`;
}
function panoramaHardwareHtml(r,grupoFiltro,temFiltro,filtro){
  const tope=Number(r?.fields?.Valor)||0;
  const g=panoramaHardwareBonus({
    nombreBeneficio:r?.fields?.Beneficio,tope,
    personas:cachePersonasRaw,asignaciones:cacheBenefAsignados,
    catalogo:cacheBeneficiosRaw,historial:cacheHistorialLoyaltyRaw,
    grupo:grupoFiltro,tem:temFiltro,
  });
  const filas=filasPanoramaHardware(g);
  const reglas=`<div class="pn-reglas">
    <span class="pn-regla">Tope <b>$${tope.toLocaleString('es-AR')}</b> por persona</span>
    <span class="pn-regla">Thunder: <b>${MESES_HARDWARE_POR_NIVEL.Thunder} meses</b> en el nivel</span>
    <span class="pn-regla">Storm: <b>${MESES_HARDWARE_POR_NIVEL.Storm} meses</b></span>
  </div>`;
  if(!filas.length){
    return `${reglas}<div class="pn-vacio">Nadie en Thunder o Storm por ahora.</div>`;
  }
  const s=resumenPanoramaHardware(g,tope);
  const resumen=`<div class="pn-resumen">
    <div class="pn-celda"><p class="pn-rot">En Thunder o Storm</p>
      <p class="pn-num">${s.total}</p>
      <p class="pn-pie">personas alcanzadas por el beneficio</p></div>
    <div class="pn-celda"><p class="pn-rot">Listos para ofrecerles</p>
      <p class="pn-num" style="color:var(--green)">${s.listos}</p>
      <p class="pn-pie">${s.listos
        ?`comprometen <strong>$${s.comprometido.toLocaleString('es-AR')}</strong> si se aprueban`
        :'nadie cumple el tiempo todavía'}</p></div>
    <div class="pn-celda"><p class="pn-rot">Ya usaron</p>
      <p class="pn-num">$${s.usado.toLocaleString('es-AR')}</p>
      <p class="pn-pie">${s.conGasto
        ?`de $${s.asignado.toLocaleString('es-AR')} asignados a ${s.conGasto} ${s.conGasto===1?'persona':'personas'}`
        :'nadie compró nada todavía'}</p></div>
    <div class="pn-celda"><p class="pn-rot">Falta el dato</p>
      <p class="pn-num"${s.sinFecha?' style="color:var(--chip-amber-text)"':''}>${s.sinFecha}</p>
      <p class="pn-pie">${s.sinFecha
        ?'sin fecha de cambio de nivel en Airtable'
        :'todos tienen su fecha de nivel'}</p></div>
  </div>`;
  const visibles=filtro==='todos'?filas:filas.filter(p=>p.grupo===filtro);
  const cuerpo=visibles.length
    ?`<div class="pn-tabla-scroll"><table class="pn-tabla">
        <thead><tr><th>Persona</th><th>Nivel</th><th>Situación</th><th>Detalle</th><th>Tope usado</th></tr></thead>
        <tbody>${visibles.map(p=>filaPanoramaHardwareHtml(p,tope)).join('')}</tbody>
      </table></div>`
    :`<div class="pn-vacio">Nadie en este grupo.</div>`;
  // El resumen y las tarjetas quedan fijos arriba al recorrer la tabla: son el
  // conteo de lo que se está mirando y el filtro, así que irse de pantalla
  // obligaba a volver al principio para cambiar de grupo. Las reglas del
  // beneficio no van adentro: se leen una vez y gastarían alto fijo.
  return `${reglas}
    <div class="pn-fijo">${resumen}${tarjetasPanoramaHardwareHtml(g,filtro)}</div>
    <div class="pn-caja">${cuerpo}
      <div class="pn-pie-tabla">${piePanoramaHardware(visibles,filas.length,filtro,tope)}</div>
    </div>`;
}
// Tocar una tarjeta filtra la tabla sin volver a abrir el modal. Tocar la que
// ya está activa vuelve a mostrarlas a todas, para no dejar a nadie encerrado
// en un grupo sin botón de salida.
function filtrarPanoramaHardware(id){
  if(!benefDetalleActual) return;
  benefDetalleActual.filtroHW=benefDetalleActual.filtroHW===id?'todos':id;
  filtrarBenefDetalle();
}

// Editar un beneficio ya existente en el catálogo (no una asignación puntual
// a una persona — para eso está editarBenefAsignado en side-panel.js). Mismos
// campos que "Nuevo beneficio" (FORMS['beneficios']) más el Estado, que ahí
// se fuerza a "Activo" al crear y acá sí se puede pasar a "Inactivo".
// ─── UNIFICAR DOS BENEFICIOS DEL CATÁLOGO ─────────────────────────────────────
// El catálogo es un espejo de la tabla Beneficios: si hay cinco tarjetas de AI
// Tools es porque hay cinco registros. Borrarlos a mano en Airtable deja sin
// vínculo a las asignaciones que les apuntaban (en el Hub pasan a verse como
// "—" y dejan de contar como mensuales), así que el borrado no es el problema:
// el problema es mover primero lo que cuelga de ellos.
//
// Esto hace las dos cosas en orden: repunta cada asignación al beneficio que
// queda y recién entonces elimina el registro. Si alguna no se puede mover, no
// borra nada.
//
// Solo para el rol full, y no por prolijidad: HR lee "Beneficios Asignados"
// filtrado a Core Team (ver api/airtable.js), así que al unificar un beneficio
// de Engineers vería cero asignaciones que mover y borraría el registro
// dejándolas huérfanas. Full ve las dos.
function puedeUnificarBeneficios(){ return rolUsuarioActual()==='full'; }

// Dos registros se pueden llamar igual — es justamente el caso que motivó
// esto. El nombre solo no alcanza para elegir a cuál unificar, así que la
// opción agrega grupo y valor para distinguirlos.
function opcionUnificarLabel(b){
  const f=b.fields||{};
  const partes=[f.Grupo||'Ambos'];
  if(f.Valor) partes.push(`$${Number(f.Valor).toLocaleString('es-AR')}`);
  if((f.Estado||'Activo')!=='Activo') partes.push('Inactivo');
  return `${f.Beneficio||'—'} · ${partes.join(' · ')}`;
}

function bloqueUnificarHtml(r){
  if(!puedeUnificarBeneficios()) return '';
  const otros=(cacheBeneficiosRaw||[]).filter(b=>b.id!==r.id)
    .sort((a,b)=>(a.fields.Beneficio||'').localeCompare(b.fields.Beneficio||''));
  if(!otros.length) return '';
  return `
<div style="border-top:1px solid var(--border);margin-top:16px;padding-top:14px">
  <label class="field-label">Unificar con otro beneficio</label>
  <div class="field-hint" style="font-size:11px;color:var(--text3);padding:0 0 8px">
    Mueve las asignaciones de este beneficio al que elijas y después elimina esta tarjeta del catálogo. Sirve para dejar una sola card cuando quedaron variantes del mismo beneficio.
  </div>
  <select class="field-input" id="f-eb-unificar-destino">
    <option value="">Elegí el beneficio que queda…</option>
    ${otros.map(b=>`<option value="${b.id}">${opcionUnificarLabel(b)}</option>`).join('')}
  </select>
  <button type="button" onclick="unificarBeneficio('${r.id}')" style="margin-top:8px;width:100%;padding:8px;border-radius:9px;border:1px solid var(--critical);background:none;color:var(--critical);font-family:'Plus Jakarta Sans',sans-serif;font-size:12.5px;font-weight:600;cursor:pointer">
    <i class="ti ti-arrow-merge"></i> Unificar y eliminar esta tarjeta
  </button>
</div>`;
}

// Las asignaciones que cuelgan de un beneficio, por ID y no por nombre:
// cacheBenefAsignados ya resolvió el campo Beneficio a texto, y con dos
// registros que se llaman igual el nombre no distingue cuál es cuál.
function asignacionesDeBeneficio(records,benefId){
  return (records||[]).filter(r=>{
    const campo=r.fields?.Beneficio;
    const ids=Array.isArray(campo)?campo:(campo?[campo]:[]);
    return ids.includes(benefId);
  });
}

// Qué se le escribe a una asignación que cambia de beneficio. Si el nombre
// viejo decía algo que el nuevo no dice —"AI Tools – Claude" contra "AI
// Tools"— ese dato se pierde al repuntar, así que se guarda en Comentarios.
// Un comentario ya cargado no se pisa: lo escribió alguien a propósito.
function camposUnificarAsignacion(asignacion,destinoId,nombreOrigen,nombreDestino){
  const fields={Beneficio:[destinoId]};
  const comentario=(asignacion.fields?.Comentarios||'').trim();
  if(!comentario&&nombreOrigen&&nombreOrigen!==nombreDestino) fields.Comentarios=nombreOrigen;
  return fields;
}

async function unificarBeneficio(id){
  if(!puedeUnificarBeneficios()){ toast('Solo People Ops puede unificar beneficios',true); return; }
  const destinoId=document.getElementById('f-eb-unificar-destino')?.value||'';
  if(!destinoId){ toast('Elegí con qué beneficio unificar',true); return; }
  if(destinoId===id){ toast('Elegí un beneficio distinto',true); return; }
  const origen=(cacheBeneficiosRaw||[]).find(b=>b.id===id);
  const destino=(cacheBeneficiosRaw||[]).find(b=>b.id===destinoId);
  if(!origen||!destino){ toast('No se encontró el beneficio',true); return; }
  const nombreOrigen=(origen.fields.Beneficio||'').trim();
  const nombreDestino=(destino.fields.Beneficio||'').trim();

  let asignaciones=[];
  try{
    // Crudo de Airtable y no del cache: acá el campo Beneficio llega como
    // array de IDs, que es lo único que distingue dos registros homónimos.
    const d=await atGet('Beneficios Asignados');
    asignaciones=asignacionesDeBeneficio(d.records,id);
  }catch(e){
    toast('No se pudieron leer las asignaciones: '+e.message,true);
    return;
  }

  // "asignación" pierde la tilde en plural: sumarle "es" da "asignaciónes".
  const n=asignaciones.length;
  const detalle=n
    ? `${n} ${n===1?'asignación pasa':'asignaciones pasan'} a "${nombreDestino}"`
    : 'No tiene asignaciones cargadas';
  const nota=asignaciones.length&&nombreOrigen!==nombreDestino
    ? ` Las que no tengan comentario van a guardar "${nombreOrigen}" ahí, para no perder el dato.`
    : '';
  showConfirm(
    'Unificar beneficio',
    `${detalle}, y después "${nombreOrigen}" se elimina del catálogo.${nota} No se puede deshacer.`,
    async()=>{
      const fallidas=[];
      for(const a of asignaciones){
        try{
          await atPatch(`Beneficios Asignados/${a.id}`,camposUnificarAsignacion(a,destinoId,nombreOrigen,nombreDestino));
        }catch(e){
          fallidas.push(a.id);
        }
      }
      // Si quedó alguna sin mover, no se borra nada: borrar acá dejaría esas
      // asignaciones colgando de un registro que ya no existe, que es
      // exactamente lo que este flujo evita.
      if(fallidas.length){
        toast(`Se movieron ${asignaciones.length-fallidas.length} de ${asignaciones.length}. No se eliminó nada — reintentá.`,true);
        await loadBeneficios();
        return;
      }
      try{
        await atDelete('Beneficios',id);
      }catch(e){
        toast('Las asignaciones se movieron, pero no se pudo eliminar la tarjeta: '+e.message,true);
        await loadBeneficios();
        return;
      }
      closeModal();
      toast(`"${nombreOrigen}" unificado con "${nombreDestino}" ✓`);
      await loadBeneficios();
    }
  );
}

function editarBeneficio(id){
  const r=cacheBeneficiosRaw.find(b=>b.id===id);
  if(!r) return;
  const f=r.fields;
  _openFormModal({
    title:`Editar — ${f.Beneficio||'beneficio'}`,
    html:()=>`
<div class="field-group"><label class="field-label">Nombre *</label><input class="field-input" id="f-eb-nombre" value="${(f.Beneficio||'').replace(/"/g,'&quot;')}"></div>
<div class="field-group"><label class="field-label">Grupo</label>
  <select class="field-input" id="f-eb-grupo">
    <option value="Ambos"${(f.Grupo||'Ambos')==='Ambos'?' selected':''}>Ambos grupos</option>
    <option value="Engineers"${f.Grupo==='Engineers'?' selected':''}>Engineers</option>
    <option value="Core Team"${f.Grupo==='Core Team'?' selected':''}>Core Team</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Categoría</label>
  <select class="field-input" id="f-eb-cat">
    ${['Salud','Bienestar','Aprendizaje','Tiempo','Equipamiento','Otro'].map(c=>`<option${f.Categoría===c?' selected':''}>${c}</option>`).join('')}
  </select>
</div>
<div class="field-group"><label class="field-label">Nivel mínimo Loyalty</label>
  <select class="field-input" id="f-eb-loyalty">
    <option value=""${!f['Nivel Loyalty']||f['Nivel Loyalty']==='Todos'?' selected':''}>Todos los niveles</option>
    <option value="Spark"${f['Nivel Loyalty']==='Spark'?' selected':''}>⚡ Spark</option>
    <option value="Ray"${f['Nivel Loyalty']==='Ray'?' selected':''}>☀️ Ray</option>
    <option value="Lightning"${f['Nivel Loyalty']==='Lightning'?' selected':''}>🌩 Lightning</option>
    <option value="Thunder"${f['Nivel Loyalty']==='Thunder'?' selected':''}>🌪 Thunder</option>
    <option value="Storm"${f['Nivel Loyalty']==='Storm'?' selected':''}>🌊 Storm</option>
  </select>
</div>
<div class="field-group"><label class="field-label">Valor mensual ($)</label><input class="field-input" id="f-eb-valor" type="number" min="0" value="${f.Valor||''}" placeholder="Dejá vacío si no tiene valor fijo"></div>
<div class="field-group"><label class="field-label">Descripción</label><textarea class="field-input" id="f-eb-desc" placeholder="Breve descripción del beneficio">${f.Descripción||''}</textarea></div>
<div class="field-group"><label class="field-label">Estado</label>
  <select class="field-input" id="f-eb-estado">
    <option value="Activo"${(f.Estado||'Activo')==='Activo'?' selected':''}>Activo</option>
    <option value="Inactivo"${f.Estado==='Inactivo'?' selected':''}>Inactivo</option>
  </select>
</div>
${bloqueUnificarHtml(r)}`,
    save:async()=>{
      const v=id2=>document.getElementById(id2)?.value||'';
      if(!v('f-eb-nombre')){toast('El nombre es obligatorio',true);return false;}
      const fields={
        Beneficio:v('f-eb-nombre'),
        Grupo:v('f-eb-grupo'),
        Categoría:v('f-eb-cat'),
        Descripción:v('f-eb-desc'),
        Estado:v('f-eb-estado')||'Activo',
        'Nivel Loyalty':v('f-eb-loyalty')||null,
        Valor:v('f-eb-valor')?Number(v('f-eb-valor')):null,
      };
      await atPatch(`Beneficios/${id}`,fields);
      return true;
    },
  });
}

// Filtra en vivo el select de Persona del form de asignación a medida que se
// tipea en el buscador — evita tener que scrollear una lista larga.
function filtrarPersonaAsignacion(){
  const q=(document.getElementById('f-ba-persona-buscar')?.value||'').toLowerCase();
  const sel=document.getElementById('f-ba-persona');
  if(!sel) return;
  const actual=sel.value;
  const nombres=[...new Set((cachePersonasRaw||[]).map(p=>p.fields.Nombre||'').filter(Boolean))].sort();
  const filtrados=q?nombres.filter(n=>n.toLowerCase().includes(q)):nombres;
  sel.innerHTML='<option value="">Seleccioná una persona…</option>'+filtrados.map(n=>`<option value="${n}"${n===actual?' selected':''}>${n}</option>`).join('');
  if(!filtrados.includes(actual)) actualizarBeneficiosPorPersona();
}

// Filtra el select de Beneficio según el grupo (Engineers/Core Team) de la
// persona elegida en el form de asignación — así no se ofrecen beneficios
// que no le corresponden a su grupo.
function actualizarBeneficiosPorPersona(){
  const nombrePersona=document.getElementById('f-ba-persona')?.value||'';
  const persona=cachePersonasRaw.find(p=>(p.fields.Nombre||'').trim()===nombrePersona.trim());
  const grupo=persona?getRolGroup(persona.fields['Rol en empresa']||''):null;
  const activos=cacheBeneficiosRaw.filter(b=>(b.fields.Estado||'Activo')==='Activo');
  const filtrados=grupo?activos.filter(b=>{const g=b.fields.Grupo||'Ambos';return g==='Ambos'||g===grupo;}):activos;
  const nombres=filtrados.map(b=>b.fields.Beneficio||'').filter(Boolean).sort();
  const sel=document.getElementById('f-ba-beneficio');
  if(!sel) return;
  const actual=sel.value;
  sel.innerHTML='<option value="">Seleccioná un beneficio…</option>'+nombres.map(n=>`<option value="${n}"${n===actual?' selected':''}>${n}</option>`).join('');
  const hint=document.getElementById('f-ba-beneficio-hint');
  if(hint) hint.textContent=grupo?`Mostrando beneficios de ${grupo}`:'Elegí una persona para filtrar por su grupo';
  if(!nombres.includes(actual)){ actualizarMontoBenef(); toggleCamposTerapia(); toggleCamposLink(); toggleCamposComentarios(); }
  // Las asignaciones que ya tiene se traen acá y no en el onMount del form:
  // abrirAsignarBeneficioPara() (el botón "+ Asignar" de la card de una
  // persona) define su PROPIO onMount y pisa el del form, así que por ese
  // camino —el más natural, con la persona ya elegida— no se pedían nunca y el
  // aviso de "ya tiene este beneficio" no aparecía. Todo lo que cambia de
  // persona pasa por esta función, así que es el lugar que no se puede saltear.
  cargarAsignacionesPersonaForm();
}

// Terapia es el único beneficio que hoy necesita datos extra al asignarlo
// (Frecuencia y Profesional asignado) — se identifica por nombre en vez de
// por un campo aparte en el catálogo, ya que es un caso puntual.
function esBeneficioTerapia(nombreBeneficio){
  return (nombreBeneficio||'').trim().toLowerCase()==='terapia';
}
function toggleCamposTerapia(){
  const nombre=document.getElementById('f-ba-beneficio')?.value||'';
  const fg=document.getElementById('fg-ba-terapia');
  if(fg) fg.style.display=esBeneficioTerapia(nombre)?'block':'none';
}
// Udemy necesita Curso y Link al asignarlo — O'Reilly y Pluralsight en la
// práctica nunca cargan un link, así que no se les pide (piden Enterprise:
// no hay nada individual que enlazar). El Quarter de los tres se calcula
// solo a partir de la Fecha activación (ver quarterLabel en utils.js), sin
// tipearlo, aunque no tengan campos propios en el formulario.
// Las tildes se convierten a su letra base (normalize NFD + quitar los signos
// diacríticos) en vez de borrarse: con el replace a secas, "Inglés" quedaba
// como "ingls" y no matcheaba contra "ingles". Para los beneficios sin tildes
// (Udemy, Blogpost) el resultado es el mismo que antes.
function normalizarBeneficioKey(nombreBeneficio){
  return (nombreBeneficio||'').trim().toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/[^a-z0-9]/g,'');
}
// startsWith y no igualdad exacta: en el catálogo el beneficio figura como
// "Udemy" en unos registros y como "Udemy Courses" en otros (y el histórico de
// ex BEONers trae las dos formas). Con la comparación exacta, la variante con
// sufijo se quedaba sin el trato de compra puntual y volvía a mostrar
// "Activo desde" y "/año".
function esBeneficioUdemy(nombreBeneficio){
  return normalizarBeneficioKey(nombreBeneficio).startsWith('udemy');
}
function esBeneficioConQuarterAuto(nombreBeneficio){
  return esBeneficioUdemy(nombreBeneficio)||esBeneficioCredenciales(nombreBeneficio);
}
// Blogpost no es un beneficio anual como el resto: se paga por cada publicación.
// Por eso el monto va sin "/año", la fecha es la de publicación (y no un
// "activo desde"), y lleva el link al post — ver los helpers de presentación en
// js/side-panel.js.
// Un workshop (o taller) es un evento puntual: alguien que hizo dos tiene dos
// registros, no dos períodos que "corren a la vez". Se paga por uso.
function esBeneficioWorkshop(nombreBeneficio){
  const k=normalizarBeneficioKey(nombreBeneficio);
  return k.includes('workshop')||k.includes('taller');
}
// AI Path: el programa de cursos de IA. Se paga en cuotas mensuales (por
// ejemplo $50 en sept, oct, nov y dic): cada cuota es un pago aparte, no un
// período que corre. Accounting registra sólo el mes, no el día.
function esBeneficioAIPath(nombreBeneficio){
  return normalizarBeneficioKey(nombreBeneficio).startsWith('aipath');
}
function esBeneficioBlogpost(nombreBeneficio){
  const k=normalizarBeneficioKey(nombreBeneficio);
  return k==='blogpost'||k==='blogposts';
}
// O'Reilly y Pluralsight no son un beneficio que "esté activo": lo que se hace
// es compartir las credenciales de una licencia. Por eso la fecha dice cuándo
// se compartieron, y volver a compartirlas (porque cambió la contraseña) es
// una renovación del mismo acceso, no un segundo beneficio activo.
// Los campos Persona/Beneficio de una asignación son linked records: llegan
// como array de un elemento, salvo cuando loadBeneficios ya los resolvió a
// texto. El patrón estaba repetido en media docena de lugares.
function valorVinculado(campo){
  return typeof campo==='string'?campo:(Array.isArray(campo)?campo[0]||'':'');
}
// Lo que aporta una asignación al gasto ANUAL: su Monto propio si está cargado,
// si no el Valor del catálogo.
//
// Los mensuales (AI Tools) van por 12: el monto cargado es lo que sale por mes
// —se carga una sola vez, nadie anota nada cada mes— así que sumarlo tal cual
// contaba USD 20 al año donde el gasto real son 240. La card sigue mostrando el
// monto mensual, que es como se habla del beneficio; acá se anualiza solo para
// el presupuesto.
// El campo Beneficio de una asignación a veces llega resuelto a texto
// (cacheBenefAsignados, que loadBeneficios resuelve) y a veces como el id crudo
// del linked record (la card de la persona, que pide a Airtable directo). Con
// el id, NADA de lo que depende de saber qué beneficio es funcionaba: no se lo
// reconocía como mensual, así que AI Tools no se anualizaba y el presupuesto de
// la card salía 12 veces más chico que el de la sección Beneficios para la
// misma persona; y tampoco se deduplicaban las credenciales.
// Es la misma causa raíz del "Activo desde" de Udemy (ver verBenefPersona).
function beneficioDeAsignacion(a,catalogo){
  const ref=valorVinculado(a?.fields?.Beneficio);
  const benef=(catalogo||cacheBeneficiosRaw||[]).find(b=>b.id===ref||b.fields?.Beneficio===ref);
  return {benef,nombre:benef?.fields?.Beneficio||ref||''};
}
function montoDeAsignacion(a,catalogo){
  const {benef,nombre}=beneficioDeAsignacion(a,catalogo);
  const propio=a.fields.Monto
    ?Number(a.fields.Monto)||0
    :Number(benef?.fields?.Valor)||0;
  return esBeneficioMensual(nombre)?propio*12:propio;
}
// ¿Cuándo se cerró esta asignación por el lado de la persona? Devuelve la
// fecha de fin de la etapa en BEON a la que pertenece, si esa etapa ya
// terminó, y '' si sigue corriendo.
//
// Mirar solo el campo Estado no alcanza: cuando alguien se va, nadie entra a
// Airtable a marcar Inactivo cada uno de sus beneficios, así que quedan en
// "Activo" para siempre. Esto los cierra con el dato que sí está cargado —la
// fecha de egreso— sin tocar los registros.
// Con varias fichas del mismo nombre, la que manda para un beneficio no es la
// de hoy sino la que estaba vigente cuando se cargó. Sin esto, lo que se le
// cubrió en su etapa anterior se juzga contra la ficha nueva y sale marcado
// como una fecha mal cargada, cuando es historia legítima.
function fichaVigenteEnFecha(nombre,fecha){
  const fichas=fichasPorNombre(nombre);
  if(fichas.length<2||!fecha) return personaPorNombre(nombre);
  return fichas.find(f=>personaActivaEnFecha(f,fecha))||personaPorNombre(nombre);
}
function finEtapaDeAsignacion(fields){
  const fecha=fields?.['Fecha activación']||'';
  const persona=fichaVigenteEnFecha(fields?.Persona??fields?.BEONer,fecha);
  if(!persona) return '';
  return finEtapaDeBeneficio(persona,fecha);
}
// ¿Esta asignación es anterior a que la persona entrara a BEON? Devuelve la
// fecha de ingreso si lo es, '' si no.
function ingresoPosteriorAAsignacion(fields){
  const fecha=fields?.['Fecha activación']||'';
  // Misma idea: contra la ficha que estaba vigente ese día. Un beneficio de la
  // ficha anterior no es una fecha anterior al ingreso, es de antes.
  const persona=fichaVigenteEnFecha(fields?.Persona??fields?.BEONer,fecha);
  if(!persona) return '';
  return beneficioAnteriorAlIngreso(persona,fecha);
}
// Una asignación está vigente si está en Activo Y cae dentro de una etapa de
// la persona en BEON: ni antes de haber entrado, ni en una etapa que ya
// terminó. Es el criterio único de "lo que hoy se le cubre": presupuesto,
// métricas, tabla por persona, card y el aviso de ampliación.
function asignacionVigente(a){
  const f=a?.fields||{};
  return (f.Estado||'Activo')==='Activo'&&!finEtapaDeAsignacion(f)&&!ingresoPosteriorAAsignacion(f);
}

// Las asignaciones con fecha anterior al ingreso de su persona. Son casi
// siempre un error de fecha, así que no alcanza con dejarlas inactivas: si no
// se las puede encontrar, nadie las corrige y el dato queda mal para siempre.
function asignacionesAnterioresAlIngreso(asignaciones){
  return (asignaciones||cacheBenefAsignados||[]).filter(a=>ingresoPosteriorAAsignacion(a?.fields||{}));
}
// Total usado. O'Reilly/Pluralsight se pagan UNA sola vez por persona: volver
// a compartirle las credenciales (porque cambió la contraseña) deja otra
// asignación cargada, pero no es otro gasto. Sin esta deduplicación, cada
// recompartida inflaba el presupuesto usado de esa persona y el total del
// equipo. Entre las asignaciones del mismo acceso se toma el monto más alto,
// que es el que tiene el dato cuando las otras quedaron en blanco.
//
// Las certificaciones quedan afuera: se cubren contra el "Tope anual
// capacitación", no contra el de beneficios. Se siguen viendo en la lista de
// beneficios de la persona —están asignadas— pero el monto se cuenta una sola
// vez, en Certifications Sponsorship, que es el tope que efectivamente
// consumen.
//
// AI Path tampoco: es un programa de la empresa, no parte del cupo anual de
// beneficios de cada persona. Sí aparece en su lista de beneficios.
function consumeTopeBeneficios(nombreBeneficio){
  return !esBeneficioCertifications(nombreBeneficio)&&!esBeneficioAIPath(nombreBeneficio);
}
// Qué va en la lista de beneficios de la card de una persona. Es otra
// pregunta que la del tope: AI Path no consume el tope pero se lista igual.
// Sólo las certificaciones van aparte, en su propia sección.
function vaEnListaDeBeneficios(nombreBeneficio){
  return !esBeneficioCertifications(nombreBeneficio);
}
// ─── Cierre automático al dejar BEON ─────────────────────────────────────────
// Cuando alguien deja BEON sus beneficios dejan de correr, pero eso dependía
// de que alguien se acordara de marcarlos a mano, uno por uno. El resultado
// fueron tres formas distintas de resolver el mismo caso: uno quedó en Activo,
// a otro le cargaron una baja con fecha equivocada, y un tercero se eliminó.
//
// Ahora lo hace el Hub al registrar el egreso: Estado Inactivo, Fecha de baja
// igual a la fecha de salida, y el motivo que lo explica.
const MOTIVO_SALIDA_BEON='Salida de BEON';

// Las que hay que cerrar: las que siguen activas y venían de antes de la
// salida. Una asignación con su baja ya cargada no se toca —ese dato lo puso
// alguien a propósito—, y una posterior a la fecha de salida tampoco: es de la
// etapa siguiente de una persona que se fue y volvió.
function asignacionesACerrarPorEgreso(asignaciones,fechaEgreso){
  return (asignaciones||[]).filter(a=>{
    const f=a?.fields||{};
    if((f.Estado||'Activo')!=='Activo') return false;
    const act=f['Fecha activación']||'';
    return !act||act<=fechaEgreso;
  });
}

// Pasa a Inactivo los beneficios de alguien que deja BEON. Devuelve cuántos
// tocó, para poder decirlo: una escritura en varios registros a la vez no
// puede pasar sin que se vea.
//
// Si no se pueden leer las asignaciones no se escribe nada: cerrar a ciegas
// sería peor que no cerrar.
async function cerrarBeneficiosPorEgreso(nombre,fechaEgreso){
  if(!nombre||!fechaEgreso) return 0;
  const asignaciones=await pedirPorPersona('Beneficios Asignados','Persona',nombre).catch(()=>null);
  if(!asignaciones) return 0;
  let cerrados=0;
  for(const a of asignacionesACerrarPorEgreso(asignaciones,fechaEgreso)){
    const ok=await atPatch(`Beneficios Asignados/${a.id}`,{
      Estado:'Inactivo',
      'Fecha de baja':fechaEgreso,
      'Motivo de baja':MOTIVO_SALIDA_BEON,
    }).then(()=>true).catch(()=>false);
    if(ok) cerrados++;
  }
  return cerrados;
}

// Las que reabrir si se deshace el egreso: SOLO las que cerró esta automación
// en esa misma fecha. Una baja que cargó una persona a mano no se toca, aunque
// coincida la fecha: no fue el Hub quien la puso y no le corresponde deshacerla.
function asignacionesAReabrirPorEgreso(asignaciones,fechaEgreso){
  return (asignaciones||[]).filter(a=>{
    const f=a?.fields||{};
    return f['Motivo de baja']===MOTIVO_SALIDA_BEON&&f['Fecha de baja']===fechaEgreso;
  });
}

async function reabrirBeneficiosPorEgreso(nombre,fechaEgreso){
  if(!nombre||!fechaEgreso) return 0;
  const asignaciones=await pedirPorPersona('Beneficios Asignados','Persona',nombre).catch(()=>null);
  if(!asignaciones) return 0;
  let reabiertos=0;
  for(const a of asignacionesAReabrirPorEgreso(asignaciones,fechaEgreso)){
    const ok=await atPatch(`Beneficios Asignados/${a.id}`,{
      Estado:'Activo','Fecha de baja':null,'Motivo de baja':null,
    }).then(()=>true).catch(()=>false);
    if(ok) reabiertos++;
  }
  return reabiertos;
}

// Texto para el toast. Decir "3 beneficios pasaron a Inactivo" es la única
// forma de que una escritura en varios registros no quede invisible.
function textoBeneficiosCerrados(cantidad){
  if(!cantidad) return '';
  return ` — ${cantidad} beneficio${cantidad!==1?'s':''} ${cantidad!==1?'pasaron':'pasó'} a Inactivo`;
}
function textoBeneficiosReabiertos(cantidad){
  if(!cantidad) return '';
  return ` — ${cantidad} beneficio${cantidad!==1?'s':''} ${cantidad!==1?'vuelven':'vuelve'} a Activo`;
}

// ─── Lo que quedó sin cerrar de antes ────────────────────────────────────────
// El cierre automático corre al registrar un offboarding, así que arregla de
// acá en adelante. Lo cargado antes sigue figurando Activo en Airtable, y sin
// una lista habría que abrir la card de cada ex BEONer para encontrarlo.
//
// Se arma con el MISMO criterio que usa la automación
// (asignacionesACerrarPorEgreso), así que la lista es literalmente "lo que el
// offboarding habría cerrado": si decidiera distinto, la lista cambiaría con
// ella y no habría dos criterios que mantener en sincronía.
function fechaFinDeEtapaCerrada(persona){
  if(!persona) return '';
  if(yaEgreso(persona)) return persona.fields['Fecha de egreso']||'';
  // Se fue y volvió: la etapa anterior igual terminó.
  if(reingresoVigente(persona)) return persona.fields['Fecha de egreso']||'';
  return '';
}

// Una entrada por persona: su fecha de salida y qué beneficios le quedaron sin
// dar de baja. Ordenadas por salida más reciente primero, que es por donde
// conviene empezar a corregir.
function beneficiosSinBajaDeExBeoners(personas,asignaciones,catalogo){
  const gente=personas||cachePersonasRaw||[];
  const todas=asignaciones||cacheBenefAsignados||[];
  const porPersona=new Map();
  todas.forEach(a=>{
    const clave=normalizarNombre(nombreDePersonaRef(a?.fields?.Persona));
    if(!clave) return;
    if(!porPersona.has(clave)) porPersona.set(clave,[]);
    porPersona.get(clave).push(a);
  });
  const filas=[];
  gente.forEach(p=>{
    const fin=fechaFinDeEtapaCerrada(p);
    if(!fin) return;
    const suyas=porPersona.get(normalizarNombre(p.fields?.Nombre))||[];
    const pendientes=asignacionesACerrarPorEgreso(suyas,fin);
    if(!pendientes.length) return;
    filas.push({
      nombre:p.fields?.Nombre||'',
      fin,
      volvio:reingresoVigente(p),
      items:pendientes.map(a=>({
        beneficio:beneficioDeAsignacion(a,catalogo||cacheBeneficiosRaw).nombre||'—',
        alta:a.fields?.['Fecha activación']||'',
        monto:Number(a.fields?.Monto||0),
      })),
    });
  });
  return filas.sort((a,b)=>(b.fin||'').localeCompare(a.fin||''));
}

function totalBeneficiosSinBaja(filas){
  return (filas||[]).reduce((s,f)=>s+f.items.length,0);
}

// Cuántos beneficios DISTINTOS tiene la persona, no cuántas asignaciones.
// Alguien con 12 cursos de Udemy y las credenciales de O'Reilly recompartidas
// dos veces tiene 3 beneficios, no 15: son tres cosas que se le cubren, con
// varios usos cada una.
//
// Contar asignaciones hacía que "15 asignados / 6 disponibles" comparara dos
// unidades distintas —asignaciones contra beneficios— y la barra se iba al
// 250%. Es también lo que muestra la lista de la card, que agrupa por
// beneficio: ahí el número decía 15 arriba de tres filas.
function beneficiosDistintosAsignados(asignaciones,catalogo){
  const claves=new Set();
  (asignaciones||[]).forEach(a=>{
    const k=normalizarBeneficioKey(beneficioDeAsignacion(a,catalogo).nombre);
    if(k) claves.add(k);
  });
  return claves.size;
}
function sumarMontosAsignados(asignaciones,catalogo){
  let total=0;
  const credenciales=new Map();
  (asignaciones||[]).forEach(a=>{
    const monto=montoDeAsignacion(a,catalogo);
    const bNombre=beneficioDeAsignacion(a,catalogo).nombre;
    if(!consumeTopeBeneficios(bNombre)) return;
    if(!esBeneficioCredenciales(bNombre)){ total+=monto; return; }
    const clave=`${normalizarNombre(valorVinculado(a.fields.Persona))}|${normalizarBeneficioKey(bNombre)}`;
    credenciales.set(clave,Math.max(credenciales.get(clave)||0,monto));
  });
  credenciales.forEach(m=>{ total+=m; });
  return total;
}
// Valor de una tarjeta del catálogo. La tarjeta escribía "/mes" para todos, así
// que Terapia ($600 al año) se leía como $600 por mes y el Hardware Bonus
// ($500 de tope por única vez) como un gasto mensual — el mismo problema que ya
// se había arreglado en la card de cada persona, pero del lado del catálogo.
// Cada beneficio dice en qué unidad está su Valor:
//   AI Tools → por mes · Hardware Bonus → tope de única vez
//   por unidad (Udemy, Certifications, credenciales) → lo que sale cada uno
//   el resto (Terapia, Clases de Inglés…) → cupo anual
function montoCatalogoBenef(f,grupo){
  const nombre=f?.Beneficio||'';
  // Certifications es un tope anual por nivel: decir "$X c/u" con el Valor del
  // catálogo contradecía a la ficha ("Presupuesto usado (anual)").
  if(esBeneficioCertifications(nombre)){
    const rango=topeAnualCertificationsTexto(grupo);
    if(rango) return rango;
    const v=Number(f?.Valor||0);
    return v?`$${v.toLocaleString('es-AR')}/año`:'';
  }
  const valor=Number(f?.Valor||0);
  if(!valor) return '';
  const cifra=`$${valor.toLocaleString('es-AR')}`;
  if(esBeneficioMensual(nombre)) return `${cifra}/mes`;
  if(esBeneficioOneTime(nombre)) return `${cifra} de tope`;
  return esBeneficioPorUnidad(nombre)?`${cifra} c/u`:`${cifra}/año`;
}
function esBeneficioCredenciales(nombreBeneficio){
  const k=normalizarBeneficioKey(nombreBeneficio);
  return k==='oreilly'||k==='pluralsight';
}
// Lo que se dice de un acceso por credenciales: desde cuándo lo tiene la
// persona y cuántas veces hubo que volver a compartírselas. Volver a
// compartirlas —porque cambió la contraseña— suma una asignación más, pero NO
// es otro acceso: es el mismo, recompartido.
//
// Vive acá y no en cada vista porque lo usan la card de la persona y el modal
// del beneficio. Con una copia en cada lado, el mismo acceso terminaba leyéndose
// como "compartidas el 26/07/2024 · recompartidas 1 vez" en un lado y como dos
// accesos activos en el otro, que es justo lo que se reportó.
//
// Recibe la fecha de CADA asignación (puede haber vacías): la primera fecha
// sale de las que tienen, y la cuenta de recompartidos de cuántas asignaciones
// hay, que es el hecho que se quiere contar.
function textoCredencialesCompartidas(fechasDeCadaAsignacion){
  const todas=fechasDeCadaAsignacion||[];
  const conFecha=todas.filter(Boolean).slice().sort();
  const partes=[conFecha.length?`Compartidas el ${fmt(conFecha[0])}`:'Sin fecha registrada'];
  const recompartidas=Math.max(todas.length-1,0);
  if(recompartidas>0) partes.push(`recompartidas ${recompartidas} ${recompartidas===1?'vez':'veces'}`);
  return partes.join(' · ');
}
// Dentro del grupo de la card, cada asignación sigue siendo una fila propia
// —hay que poder editarla y borrarla—, pero las posteriores a la primera no
// son otro acceso: son la misma cuenta recompartida. Nombrarlas distinto es lo
// que evita que dos filas activas se lean como dos beneficios activos, que es
// exactamente lo que se reportó.
function etiquetaFilaCredenciales(fechaDeLaFila,primeraFecha){
  return fechaDeLaFila&&primeraFecha&&fechaDeLaFila>primeraFecha
    ?'Recompartidas el':'Credenciales compartidas el';
}
// Un acceso por persona, con sus fechas juntas. El orden es por la primera
// vez que se compartió: quien lo tiene hace más tiempo, primero.
function accesosPorPersonaCredenciales(asignaciones){
  const porPersona=new Map();
  (asignaciones||[]).forEach(a=>{
    const nombre=(valorVinculado(a?.fields?.Persona)||'—').trim();
    const clave=normalizarNombre(nombre)||nombre;
    if(!porPersona.has(clave)) porPersona.set(clave,{nombre,fechas:[],montos:[]});
    const e=porPersona.get(clave);
    e.fechas.push(a?.fields?.['Fecha activación']||'');
    if(a?.fields?.Monto) e.montos.push(Number(a.fields.Monto)||0);
  });
  return [...porPersona.values()].map(e=>({
    nombre:e.nombre,
    fechas:e.fechas,
    desde:e.fechas.filter(Boolean).slice().sort()[0]||'',
    // El costo es uno solo aunque se hayan recompartido: es una licencia, no
    // un pago por cada vez. Sumarlos inflaba el gasto del beneficio.
    monto:e.montos.length?Math.max(...e.montos):0,
  })).sort((a,b)=>(a.desde||'').localeCompare(b.desde||''));
}
// ── Períodos que no cierran entre sí ─────────────────────────────────────────
//
// Clases de Inglés, Terapia y AI Tools describen un período que corrió: arrancó
// una fecha y terminó otra. Los que se pagan por unidad —un curso, una compra,
// unas credenciales compartidas— no: son hechos sueltos, y que haya dos el
// mismo día no tiene nada de raro.
//
// Esa diferencia ya la sabe esBeneficioPorUnidad, así que se reusa en vez de
// mantener otra lista de nombres que después se desincroniza.
//
// AI Tools tampoco: sus asignaciones se SUMAN. Ampliarle a alguien de $10 a
// $20 por mes deja una segunda asignación de $10 que corre junto con la
// primera, y el encabezado del grupo ya lo muestra así ("$20/mes"). Que
// coexistan es lo correcto, no una fecha mal cargada.
function esBeneficioDePeriodo(nombreBeneficio){
  return !esBeneficioPorUnidad(nombreBeneficio)&&!esBeneficioMensual(nombreBeneficio);
}

// Un período sin baja no terminó: llega hasta hoy y sigue. Para compararlo con
// otro hace falta un tope, y este es el que no se alcanza nunca.
const FIN_ABIERTO='9999-12-31';

// Dos períodos del mismo beneficio NO pueden correr a la vez: nadie tiene dos
// veces Clases de Inglés al mismo tiempo. Si se pisan, alguna fecha está mal.
//
// Que uno termine el mismo día que empieza el otro no es pisarse: es dejar y
// volver. Por eso la comparación es estricta.
function periodosSePisan(a,b){
  if(!a||!b||!a.desde||!b.desde) return false;  // sin alta no hay período
  return a.desde<(b.hasta||FIN_ABIERTO)&&b.desde<(a.hasta||FIN_ABIERTO);
}

// Los pares que se pisan, de a dos, para poder nombrarlos en el aviso. Cada
// par va en orden cronológico: el aviso habla del "primero" y del "segundo", y
// si salieran en el orden en que están cargados esas palabras señalarían al
// período equivocado.
function paresQueSePisan(periodos){
  const pares=[],lista=periodos||[];
  for(let i=0;i<lista.length;i++)
    for(let j=i+1;j<lista.length;j++)
      if(periodosSePisan(lista[i],lista[j]))
        pares.push([lista[i],lista[j]].sort((a,b)=>(a.desde||'').localeCompare(b.desde||'')));
  return pares;
}

// 06/04/2021 y 04/06/2021 son los mismos números con el día y el mes cambiados
// de lugar. Cuando aparecen en dos registros del mismo beneficio, la
// explicación más probable no es que haya pasado dos veces: es el mismo dato
// cargado dos veces, una con el formato de fecha cruzado.
//
// Sólo se puede confundir cuando los dos números son días válidos como mes, o
// sea 12 o menos — y si día y mes son iguales (05/05) no hay nada que cruzar.
function fechasConDiaYMesCruzados(a,b){
  if(!a||!b||a===b) return false;
  const x=String(a).split('-'),y=String(b).split('-');
  if(x.length!==3||y.length!==3) return false;
  // Los dos números tienen que poder ser un mes: un 26 leído como mes no
  // existe, así que un 26 no se confundió con nada.
  const puedeSerMes=n=>Number(n)>=1&&Number(n)<=12;
  if(!puedeSerMes(x[1])||!puedeSerMes(x[2])) return false;
  return x[0]===y[0]&&x[1]===y[2]&&x[2]===y[1]&&x[1]!==x[2];
}

// Se comparan alta contra alta y baja contra baja: una alta cruzada con una
// baja sería otra cosa, no el mismo dato cargado dos veces.
function paresConFechaCruzada(periodos){
  const pares=[],lista=periodos||[];
  for(let i=0;i<lista.length;i++)
    for(let j=i+1;j<lista.length;j++){
      const a=lista[i],b=lista[j];
      if(fechasConDiaYMesCruzados(a.desde,b.desde)||fechasConDiaYMesCruzados(a.hasta,b.hasta))
        pares.push([a,b]);
    }
  return pares;
}

function textoPeriodoBenef(p){
  if(!p||!p.desde) return 'un período sin fecha de alta';
  return p.hasta?`del ${fmt(p.desde)} al ${fmt(p.hasta)}`:`del ${fmt(p.desde)}, sin baja cargada`;
}

// El aviso que se muestra sobre el grupo. Dice QUÉ no cierra y deja la
// corrección en manos de quien sabe qué pasó: el Hub no tiene cómo saber cuál
// de las dos fechas está mal, y adivinar sería peor que avisar.
function avisoPeriodosBenef(periodos){
  const pisan=paresQueSePisan(periodos),cruzados=paresConFechaCruzada(periodos);
  if(!pisan.length&&!cruzados.length) return '';
  const partes=[];
  if(pisan.length){
    const [a,b]=pisan[0];
    partes.push(pisan.length===1
      ?`Dos períodos se superponen: uno ${textoPeriodoBenef(a)} y otro ${textoPeriodoBenef(b)}. Si arrancó, dejó y volvió, la baja del primero tendría que ser anterior al alta del segundo.`
      :`Hay ${pisan.length} pares de períodos que se superponen. Dos no pueden correr a la vez: alguna fecha está mal cargada.`);
  }
  if(cruzados.length){
    const [a,b]=cruzados[0];
    const par=(fechasConDiaYMesCruzados(a.desde,b.desde)?[a.desde,b.desde]:[a.hasta,b.hasta])
      .slice().sort();
    partes.push(`${fmt(par[0])} y ${fmt(par[1])} son los mismos números con el día y el mes cambiados de lugar: puede ser un mismo registro cargado dos veces con el formato de fecha cruzado.`);
  }
  return partes.join(' ');
}

// Los ids de las filas que participan de alguna superposición, para marcarlas
// una por una: con el aviso arriba pero sin marca abajo, hay que ir comparando
// fechas a ojo para saber de cuáles habla.
function idsDePeriodosQueSePisan(periodos){
  const ids=new Set();
  paresQueSePisan(periodos).forEach(([a,b])=>{ids.add(a.id);ids.add(b.id);});
  return ids;
}

// Clases de Inglés: el beneficio más consultado, así que encabeza la lista del
// detalle de cada persona (ver ordenarBenefAsignados en js/side-panel.js).
function esBeneficioIngles(nombreBeneficio){
  const k=normalizarBeneficioKey(nombreBeneficio);
  return k.includes('ingles')||k.includes('english');
}
// El campo Link lo comparten Udemy (link al curso) y Blogpost (link al post).
// "Curso" en cambio es solo de Udemy.
function esBeneficioConLink(nombreBeneficio){
  return esBeneficioUdemy(nombreBeneficio)||esBeneficioBlogpost(nombreBeneficio);
}
// Beneficios donde cada asignación tiene un nombre propio, que se guarda en el
// campo Curso: qué curso de Udemy es, qué certificación es. Certifications no
// lo tenía al asignar, así que el nombre terminaba anotado en Comentarios —que
// es el texto libre del pedido— y la fila de Certifications Sponsorship quedaba
// sin nombre que mostrar.
function esBeneficioConNombrePropio(nombreBeneficio){
  return esBeneficioUdemy(nombreBeneficio)||esBeneficioCertifications(nombreBeneficio);
}
// Un curso y una certificación no se llaman igual, y la etiqueta del campo es
// lo único que dice qué se espera ahí.
function etiquetaNombrePropio(nombreBeneficio){
  return esBeneficioCertifications(nombreBeneficio)?'Certificación':'Curso';
}
function placeholderNombrePropio(nombreBeneficio){
  return esBeneficioCertifications(nombreBeneficio)
    ?'Ej: AWS Solutions Architect Associate'
    :'Ej: CompTIA Pentest+ PT0-002 (Ethical Hacking)';
}
function toggleCamposLink(){
  const nombre=document.getElementById('f-ba-beneficio')?.value||'';
  const fgLink=document.getElementById('fg-ba-link');
  if(fgLink) fgLink.style.display=esBeneficioConLink(nombre)?'block':'none';
  const fgCurso=document.getElementById('fg-ba-curso');
  if(fgCurso) fgCurso.style.display=esBeneficioConNombrePropio(nombre)?'block':'none';
  const lbl=document.getElementById('f-ba-curso-label');
  if(lbl) lbl.textContent=etiquetaNombrePropio(nombre);
  const inp=document.getElementById('f-ba-curso-nombre');
  if(inp) inp.placeholder=placeholderNombrePropio(nombre);
  // El Quarter se calcula solo en Udemy y credenciales, no en Certifications:
  // la aclaración solo aplica donde es cierta.
  const hint=document.getElementById('f-ba-curso-hint');
  if(hint) hint.style.display=esBeneficioConQuarterAuto(nombre)?'block':'none';
}
// Certifications necesita un espacio libre al asignarlo: qué certificación es,
// si la rinde en una fecha puntual, si el monto es estimado… No entra en un
// campo estructurado como los de Terapia o Udemy, porque cada certificación es
// un caso distinto. normalizarBeneficioKey saca espacios, tildes y mayúsculas,
// así que matchea "Certifications", "certifications" o "Certification".
// AI Tools se cobra POR MES, no por año: son USD 20 mensuales. Mostrarlo con
// "/año" hacía leer el costo anual donde está el mensual.
function esBeneficioMensual(nombreBeneficio){
  return normalizarBeneficioKey(nombreBeneficio).startsWith('aitools');
}
// Hardware Bonus es de única vez, con un tope que se puede ir gastando en
// varias compras hasta agotarlo (una silla hoy, un monitor en dos meses). No es
// un cupo que se renueve cada año, así que no lleva "/año"; y como las compras
// suman contra el mismo tope, se agrupan igual que los beneficios por unidad.
function esBeneficioOneTime(nombreBeneficio){
  return normalizarBeneficioKey(nombreBeneficio).startsWith('hardware');
}
// ─── Periodicidad: una sola respuesta para "¿cada cuánto?" ────────────────────
// En el catálogo convivían "/año", "c/u", "de tope" y "/mes" sin una etiqueta
// que dijera de qué tipo es cada beneficio, y Certifications se leía "c/u" en
// la tarjeta pero "Presupuesto usado (anual)" en la ficha de cada persona.
// Esta función es la que decide; la tarjeta, el modal y la ficha la usan.
//   Anual     → un cupo que se renueva cada año (Terapia, Clases de Inglés…).
//               Certifications también: es un tope anual según el nivel, que
//               se va gastando con cada certificación.
//   Mensual   → AI Tools.
//   Única vez → Hardware Bonus (un tope que se gasta en una o varias compras).
//   Por uso   → Udemy, Blogpost, Workshops, AI Path, O'Reilly y Pluralsight: cada uso es un pago
//               aparte (volver a compartir las mismas credenciales no cuenta
//               como otro uso: ver sumarMontosAsignados).
const PERIODICIDADES={
  anual:    {etiqueta:'Anual',    icono:'ti-refresh',        ayuda:'Se renueva cada año'},
  mensual:  {etiqueta:'Mensual',  icono:'ti-calendar-month', ayuda:'Se cubre por mes'},
  unica:    {etiqueta:'Única vez',icono:'ti-flag',           ayuda:'Se otorga una sola vez'},
  porUso:   {etiqueta:'Por uso',  icono:'ti-receipt',        ayuda:'Cada uso es un pago aparte'},
};
function periodicidadBenef(nombreBeneficio){
  if(esBeneficioMensual(nombreBeneficio)) return 'mensual';
  if(esBeneficioOneTime(nombreBeneficio)) return 'unica';
  if(esBeneficioCertifications(nombreBeneficio)) return 'anual';
  if(esBeneficioPorUnidad(nombreBeneficio)) return 'porUso';
  return 'anual';
}
function ayudaPeriodicidadBenef(nombreBeneficio){
  if(esBeneficioCertifications(nombreBeneficio)) return 'Tope anual según el nivel: se va gastando con cada certificación';
  if(esBeneficioOneTime(nombreBeneficio)) return 'Un tope por única vez, que se puede gastar en varias compras';
  if(esBeneficioCredenciales(nombreBeneficio)) return 'Cada acceso es un pago aparte; volver a compartir las mismas credenciales no cuenta como otro';
  return PERIODICIDADES[periodicidadBenef(nombreBeneficio)].ayuda;
}
function chipPeriodicidadBenef(nombreBeneficio){
  const p=PERIODICIDADES[periodicidadBenef(nombreBeneficio)];
  return `<span class="chip-periodo" title="${escaparHtml(ayudaPeriodicidadBenef(nombreBeneficio))}"><i class="ti ${p.icono}"></i>${p.etiqueta}</span>`;
}
// Certifications: el tope lo pone el nivel (Presupuesto Loyalty → "Tope anual
// capacitación"), no el Valor del catálogo. Se muestra el rango del grupo.
function topeAnualCertificationsTexto(grupo){
  const topes=(cachePresupuestoLoyalty||[])
    .filter(r=>!grupo||grupo==='Ambos'||r.fields.Grupo===grupo)
    .map(r=>Number(r.fields['Tope anual capacitación']||0)).filter(t=>t>0);
  if(!topes.length) return '';
  const min=Math.min(...topes), max=Math.max(...topes);
  const f=n=>`$${n.toLocaleString('es-AR')}`;
  return min===max?`${f(min)}/año`:`${f(min)} a ${f(max)}/año`;
}

// Beneficios que se pagan por unidad y no por año: el monto es lo que costó
// ESA cosa concreta —un curso de Udemy, una certificación, una publicación, una
// compra del Hardware Bonus— y no un cupo anual. Mostrarlos con "/año" dice
// algo que no es cierto, y encima engaña al leer varias asignaciones juntas
// (tres cursos de Udemy no son tres montos anuales, son tres compras).
//
// El resto (Terapia, Clases de Inglés…) sí son anuales y conservan el sufijo.
// Ver montoBenefAsignado() en js/side-panel.js.
function esBeneficioPorUnidad(nombreBeneficio){
  // esBeneficioConQuarterAuto ya agrupa a Udemy, O'Reilly y Pluralsight, y por
  // el mismo motivo: son compras puntuales que se imputan al trimestre en que
  // se hicieron. Reusarlo evita mantener dos listas con los mismos tres
  // nombres que después se desincronizan.
  return esBeneficioConQuarterAuto(nombreBeneficio)
    ||esBeneficioBlogpost(nombreBeneficio)
    ||esBeneficioWorkshop(nombreBeneficio)
    ||esBeneficioAIPath(nombreBeneficio)
    ||esBeneficioCertifications(nombreBeneficio)
    ||esBeneficioOneTime(nombreBeneficio);
}
// En Airtable este beneficio aparece con varios nombres según quién lo cargó
// ("Certifications", "Courses/Certifications", "Cursos y Certificaciones"), y
// el histórico de ex BEONers suma las variantes viejas. Se matchea por la raíz
// "certific" en vez de una lista cerrada de nombres, más "Courses"/"Cursos"
// sueltos. La comparación exacta con "courses" deja afuera a "Udemy Courses",
// que es otro beneficio.
function esBeneficioCertifications(nombreBeneficio){
  const k=normalizarBeneficioKey(nombreBeneficio);
  return k.includes('certific')||k==='courses'||k==='cursos';
}
// El comentario libre lo necesitan los beneficios donde cada asignación es un
// caso distinto: qué certificación es, qué se compró con el Hardware Bonus y
// cuánto queda del tope, o qué herramienta usa cada uno ahora que AI Tools es
// una sola card del catálogo y no una por herramienta. No entra en un campo
// estructurado como los de Terapia o Udemy.
function esBeneficioConComentario(nombreBeneficio){
  return esBeneficioCertifications(nombreBeneficio)
    ||esBeneficioOneTime(nombreBeneficio)
    ||esBeneficioMensual(nombreBeneficio);
}
function toggleCamposComentarios(){
  const nombre=document.getElementById('f-ba-beneficio')?.value||'';
  const fg=document.getElementById('fg-ba-comentarios');
  if(fg) fg.style.display=esBeneficioConComentario(nombre)?'block':'none';
}
function actualizarMontoBenef(){
  const sel=document.getElementById('f-ba-beneficio');
  if(!sel) return;
  const nombre=sel.value;
  const benef=cacheBeneficiosRaw.find(b=>b.fields.Beneficio===nombre);
  const montoInput=document.getElementById('f-ba-monto');
  if(montoInput&&benef?.fields.Valor){
    montoInput.value=Number(benef.fields.Valor);
    montoInput.placeholder='Valor del catálogo (podés modificarlo)';
  } else if(montoInput){
    montoInput.value='';
    montoInput.placeholder='Ingresá el monto para esta persona';
  }
}

// ─── Ampliar el monto de un beneficio que la persona ya tiene ─────────────────
// Cuando a alguien le aprueban MÁS plata sobre un beneficio que ya tiene (a
// Anthony Dugarte le habilitaron $10/mes de AI Tools en 2023 y le aprobaron
// $10 más en 2026), lo que corresponde es dejar los dos registros: así se ve
// desde cuándo tiene cada parte. Pero nada en el Hub lo decía, y el encabezado
// de la card lee dos asignaciones como "2 asignaciones · 2 activas", que suena
// a duplicado. Resultado: la ampliación no se cargaba y la persona figuraba con
// el monto viejo.
//
// Acá el form lo dice y lo ofrece. No se agrega ningún campo ni tabla: ampliar
// escribe exactamente la misma asignación que siempre, con el monto adicional.
// Lo que cambia es el encuadre — se pide cuánto se SUMA, y se muestra en cuánto
// queda.
let asignacionesPersonaForm=[];
async function cargarAsignacionesPersonaForm(){
  const nombre=document.getElementById('f-ba-persona')?.value||'';
  asignacionesPersonaForm=[];
  if(nombre){
    // Se pide a Airtable en vez de mirar cacheBenefAsignados: ese cache lo
    // llena loadBeneficios(), que es lazy, y este form también se abre desde la
    // card de una persona sin haber pasado por la sección Beneficios.
    asignacionesPersonaForm=await pedirPorPersona('Beneficios Asignados','Persona',nombre).catch(()=>[]);
  }
  actualizarAvisoAmpliacion();
}
function asignacionesActivasDelBeneficio(nombreBeneficio){
  if(!nombreBeneficio) return [];
  const clave=normalizarBeneficioKey(nombreBeneficio);
  return asignacionesPersonaForm.filter(a=>
    asignacionVigente(a)&&
    normalizarBeneficioKey(beneficioDeAsignacion(a,cacheBeneficiosRaw).nombre)===clave);
}
// Solo se ofrece ampliar donde los montos se acumulan en un monto vigente: en
// un mensual, $10 + $10 son $20 por mes. En lo que se compra por unidad (un
// curso de Udemy, una certificación) cada asignación es una compra distinta, no
// una ampliación de la anterior.
function admiteAmpliacion(nombreBeneficio){
  return esBeneficioMensual(nombreBeneficio);
}
function montoVigenteBenef(asignaciones,nombreBeneficio){
  const benef=cacheBeneficiosRaw.find(b=>b.fields.Beneficio===nombreBeneficio);
  return asignaciones.reduce((s,a)=>s+Number(a.fields?.Monto||benef?.fields?.Valor||0),0);
}
function unidadMontoBenef(nombreBeneficio){
  if(esBeneficioMensual(nombreBeneficio)) return '/mes';
  if(esBeneficioOneTime(nombreBeneficio)) return '';
  return esBeneficioPorUnidad(nombreBeneficio)?'':'/año';
}
function textoMontoBenef(monto,nombreBeneficio){
  return `$${Number(monto||0).toLocaleString('es-AR')}${unidadMontoBenef(nombreBeneficio)}`;
}
function ampliacionElegida(){
  return !!document.getElementById('f-ba-ampliar')?.checked;
}
function actualizarAvisoAmpliacion(){
  const aviso=document.getElementById('f-ba-ya-tiene');
  if(!aviso) return;
  const nombreBeneficio=document.getElementById('f-ba-beneficio')?.value||'';
  const activas=asignacionesActivasDelBeneficio(nombreBeneficio);
  if(!activas.length){
    aviso.style.display='none';
    aviso.innerHTML='';
    actualizarLabelMontoBenef();
    return;
  }
  const desde=activas.map(a=>a.fields?.['Fecha activación']).filter(Boolean).sort()[0];
  const vigente=montoVigenteBenef(activas,nombreBeneficio);
  const nombrePersona=document.getElementById('f-ba-persona')?.value||'esta persona';
  aviso.style.display='block';

  // El Hardware Bonus es un tope de única vez: quien ya lo gastó entero no
  // tendría que recibir más. El guardado no se bloquea —puede haber una
  // excepción aprobada— pero el cartel lo dice en vez del genérico "ya tiene
  // este beneficio", que se lee como un recordatorio y no como un freno.
  if(esBeneficioOneTime(nombreBeneficio)){
    const benef=cacheBeneficiosRaw.find(b=>b.fields.Beneficio===nombreBeneficio);
    const tope=Number(benef?.fields?.Valor)||0;
    const usado=usadoDelTope(nombrePersona,nombreBeneficio,cacheBenefAsignados,cacheBeneficiosRaw);
    if(tope&&usado>=tope){
      aviso.innerHTML=`<div>${textoTopeHardwareAgotado(nombrePersona,usado,tope)}</div>
        <div class="field-hint" style="margin-top:4px">Si igual corresponde cargarlo, va a quedar por encima del tope.</div>`;
      actualizarLabelMontoBenef();
      return;
    }
  }

  aviso.innerHTML=`
    <div><strong>${nombrePersona}</strong> ya tiene ${nombreBeneficio}${vigente?`: ${textoMontoBenef(vigente,nombreBeneficio)}`:''}${desde?` desde el ${fmt(desde)}`:''}.</div>
    ${admiteAmpliacion(nombreBeneficio)
      ?`<label style="display:flex;align-items:center;gap:7px;margin-top:7px;cursor:pointer">
          <input type="checkbox" id="f-ba-ampliar" checked onchange="actualizarLabelMontoBenef()">
          <span>Es una ampliación del monto que ya tiene</span>
        </label>
        <div class="field-hint" id="f-ba-ampliar-hint" style="margin-top:4px"></div>`
      :`<div class="field-hint" style="margin-top:4px">Si cargás otra, van a quedar las dos — revisá que no sea una repetida.</div>`}`;
  actualizarLabelMontoBenef();
}
// Con la ampliación tildada, el Monto deja de ser "cuánto tiene" y pasa a ser
// "cuánto se le suma": sin decirlo, escribir el total ahí lo duplicaría.
function actualizarLabelMontoBenef(){
  const nombreBeneficio=document.getElementById('f-ba-beneficio')?.value||'';
  const label=document.getElementById('f-ba-monto-label');
  const hint=document.getElementById('f-ba-ampliar-hint');
  const ampliando=ampliacionElegida();
  if(label) label.textContent=ampliando?'Monto adicional ($)':'Monto ($)';
  if(!hint) return;
  if(!ampliando){ hint.textContent=''; return; }
  const activas=asignacionesActivasDelBeneficio(nombreBeneficio);
  const vigente=montoVigenteBenef(activas,nombreBeneficio);
  const adicional=Number(document.getElementById('f-ba-monto')?.value||0);
  hint.textContent=adicional
    ? `Queda en ${textoMontoBenef(vigente+adicional,nombreBeneficio)} (${textoMontoBenef(vigente,nombreBeneficio)} + ${textoMontoBenef(adicional,nombreBeneficio)}).`
    : `Escribí cuánto se le suma a los ${textoMontoBenef(vigente,nombreBeneficio)} que ya tiene.`;
}

// Atajo desde la tabla "Por persona" — abre el mismo form de "Asignar
// beneficio" pero con la persona ya elegida (y el select de Beneficio ya
// filtrado por su grupo), para no tener que volver a buscarla ahí.
function abrirAsignarBeneficioPara(nombre){
  _openFormModal({
    ...FORMS['beneficios-asignados'],
    onMount:()=>{
      filtrarPersonaAsignacion();
      const sel=document.getElementById('f-ba-persona');
      if(sel) sel.value=nombre;
      actualizarBeneficiosPorPersona();
    },
  });
}

// Mismos atajos que abrirAsignarBeneficioPara — se usan desde los estados
// vacíos de la tarjeta de detalle de persona (ver verBenefPersona() en
// side-panel.js) para no tener que volver a buscar a la persona ahí.
function abrirRegistrarAWPara(nombre){
  _openFormModal({...FORMS['ambassadors'], onMount:()=>{
    const sel=document.getElementById('f-aw-persona');
    if(sel) sel.value=nombre;
  }});
}
function abrirRegistrarOffSitePara(nombre){
  _openFormModal({...FORMS['offsites'], onMount:()=>{
    const sel=document.getElementById('f-os-persona');
    if(sel) sel.value=nombre;
  }});
}
function abrirRegistrarGetTogetherPara(nombre){
  _openFormModal({...FORMS['gettogether'], onMount:()=>{
    const sel=document.getElementById('f-gt-persona');
    if(sel) sel.value=nombre;
  }});
}

function filtrarBenefPersonas(){ pagBenefPersonas.page=0; renderBenefPersonas(); }

function cambiarPaginaBenefPersonas(dir){
  pagBenefPersonas.page=Math.max(0,pagBenefPersonas.page+dir);
  renderBenefPersonas();
  document.getElementById('benef-tab-personas')?.scrollIntoView({behavior:'smooth',block:'start'});
}

// Filtro de permanencia de la tabla "Por persona":
//   ''      → el equipo de hoy (lo de siempre, y lo que ve quien no toca nada)
//   'ex'    → solo quienes ya no están en BEON
//   'todos' → el histórico completo
// Es solo de visualización: las métricas y el presupuesto del equipo siguen
// contando únicamente a la gente activa (ver renderBenefMetricas), así que
// mirar el histórico no mueve ningún número.
function coincideEstadoBenefPersona(p,estadoFil){
  if(estadoFil==='todos') return true;
  return estadoFil==='ex'?yaEgreso(p):estaEnElEquipo(p);
}

// Chip "Ex BEONer" con la fecha de fin, para que al ver el histórico se
// distinga de un vistazo a quién sigue en el equipo. Vacío para quien está
// activo: en la vista por defecto no aparece nada nuevo.
function badgeExBeonerHtml(p){
  if(!yaEgreso(p)) return '';
  const hasta=p.fields['Fecha de egreso'];
  return `<span class="badge badge-gray" style="margin-left:6px;font-size:10px" title="Ya no trabaja en BEON">Ex BEONer${hasta?` · hasta ${fmt(hasta)}`:''}</span>`;
}

// Qué decir cuando no hay filas. "Sin resultados" a secas hacía pensar que la
// persona no estaba cargada, cuando lo que pasaba es que el filtro de
// permanencia la dejaba afuera — el caso típico es buscar a alguien que ya no
// está en BEON con la vista por defecto.
function textoVacioBenefPersonas(estadoFil,coincideFiltros){
  if(estadoFil==='todos') return 'Sin resultados';
  const ocultos=(cachePersonasRaw||[]).filter(p=>!coincideEstadoBenefPersona(p,estadoFil)&&coincideFiltros(p)).length;
  if(!ocultos) return 'Sin resultados';
  return `Sin resultados. Hay ${ocultos} ${ocultos===1?'persona que coincide':'personas que coinciden'} en «Todos (histórico)».`;
}

// Dejarlos inactivos arregla los números, pero el dato sigue mal cargado en
// Airtable. Sin esto habría que abrir la card de cada persona para encontrarlos,
// así que no los corregiría nadie: el aviso dice cuántos son y quiénes, que es
// lo que hace falta para ir a arreglarlos.
function renderAvisoPreIngreso(){
  const cont=document.getElementById('benef-aviso-pre-ingreso');
  if(!cont) return;
  const fuera=asignacionesAnterioresAlIngreso();
  if(!fuera.length){ cont.innerHTML=''; return; }
  const personas=[...new Set(fuera.map(a=>nombreDePersonaRef(a.fields.Persona)).filter(Boolean))];
  const lista=personas.slice(0,6).join(', ');
  const resto=personas.length-6;
  cont.innerHTML=`<div style="display:flex;gap:8px;align-items:flex-start;margin:0 0 10px;padding:10px 12px;border-radius:10px;background:var(--chip-amber-bg);color:var(--chip-amber-text);font-size:12px;line-height:1.5">
    <i class="ti ti-calendar-exclamation" style="font-size:15px;flex-shrink:0;margin-top:1px"></i>
    <span><b>${fuera.length} beneficio${fuera.length!==1?'s':''}</b> con fecha anterior al ingreso de su persona
    (${lista}${resto>0?` y ${resto} más`:''}). No cuentan como activos ni suman al presupuesto, pero la fecha
    conviene corregirla: abriendo la card de la persona se ve cuál es, marcada como <b>Fuera de período</b>.</span>
  </div>`;
}

// Aviso del pendiente, al lado del de fechas anteriores al ingreso.
function renderAvisoSinBaja(){
  const cont=document.getElementById('benef-aviso-sin-baja');
  if(!cont) return;
  const filas=beneficiosSinBajaDeExBeoners();
  const total=totalBeneficiosSinBaja(filas);
  if(!total){ cont.innerHTML=''; return; }
  cont.innerHTML=`<div style="display:flex;gap:8px;align-items:flex-start;margin:0 0 10px;padding:10px 12px;border-radius:10px;background:var(--chip-amber-bg);color:var(--chip-amber-text);font-size:12px;line-height:1.5">
    <i class="ti ti-user-off" style="font-size:15px;flex-shrink:0;margin-top:1px"></i>
    <span><b>${total} beneficio${total!==1?'s':''}</b> de <b>${filas.length} persona${filas.length!==1?'s':''}</b> que ya dejaron BEON
    siguen figurando Activos en Airtable. En la card ya se ven como Inactivos, pero el registro no lo dice.
    Desde ahora el offboarding los cierra solo; estos son los de antes.
    <button onclick="abrirListadoSinBaja()" style="background:none;border:none;padding:0;margin-left:4px;color:inherit;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer">Ver el listado</button></span>
  </div>`;
}

function abrirListadoSinBaja(){
  renderListadoSinBaja();
  document.getElementById('sinbaja-overlay')?.classList.add('open');
}
function cerrarListadoSinBaja(e){
  if(e&&e.target!==document.getElementById('sinbaja-overlay')) return;
  document.getElementById('sinbaja-overlay')?.classList.remove('open');
}

// El listado dice, por persona, qué corregir y CON QUÉ FECHA: sin eso habría
// que ir a buscar la fecha de salida de cada una a su ficha.
function renderListadoSinBaja(){
  const cont=document.getElementById('sinbaja-body');
  const badge=document.getElementById('sinbaja-badge');
  if(!cont) return;
  const filas=beneficiosSinBajaDeExBeoners();
  const total=totalBeneficiosSinBaja(filas);
  if(badge) badge.textContent=total
    ?`${total} beneficio${total!==1?'s':''} en ${filas.length} persona${filas.length!==1?'s':''}`
    :'Sin pendientes';
  if(!total){
    cont.innerHTML=bpEmptyBox('ti-checks','No quedó ninguno sin dar de baja',null);
    return;
  }
  cont.innerHTML=filas.map(f=>`<div style="padding:10px 0;border-bottom:1px solid var(--border)">
    <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap">
      <span style="font-weight:600">${escaparHtml(f.nombre)}</span>
      <span style="font-size:12px;color:var(--text2)">baja el <b>${fmt(f.fin)}</b></span>
      ${f.volvio?'<span class="badge badge-gray" title="Se fue y volvió: esto es de su etapa anterior">reingresó</span>':''}
    </div>
    ${f.items.map(i=>`<div style="font-size:12px;color:var(--text2);margin-top:3px">
      · ${escaparHtml(i.beneficio)}${i.monto?` — $${i.monto.toLocaleString('es-AR')}`:''}
      ${i.alta?`<span style="color:var(--text3)">(alta: ${fmt(i.alta)})</span>`:''}
    </div>`).join('')}
  </div>`).join('');
}

function renderBenefPersonas(){
  renderAvisoPreIngreso();
  renderAvisoSinBaja();
  const q=(document.getElementById('benef-persona-search')?.value||'').toLowerCase();
  // HR solo ve Core Team y el TEM solo Engineers — se fuerza el filtro sin
  // importar lo que diga el selector (que además queda deshabilitado, ver
  // aplicarRestriccionesBeneficios()).
  const grupoFil=GRUPO_BENEFICIOS_FIJO[rolUsuarioActual()]||(document.getElementById('benef-persona-grupo')?.value||'');
  const loyaltyFil=document.getElementById('benef-persona-loyalty')?.value||'';
  const temFil=document.getElementById('benef-persona-tem')?.value||'';
  // Quién entra en la lista. Por defecto ('') solo el equipo de hoy, que es
  // como venía funcionando: las métricas, el presupuesto y esta tabla hablan
  // del equipo activo. El histórico de quienes ya no están sigue cargado en
  // Airtable y ahora se puede ver acá, pero hay que pedirlo — así no se mezcla
  // con el día a día ni infla los números de nadie.
  const estadoFil=document.getElementById('benef-persona-estado')?.value||'';

  // Construir mapa de topes por grupo+nivel desde cachePresupuestoLoyalty
  const topeMap={};
  cachePresupuestoLoyalty.forEach(r=>{
    const g=r.fields.Grupo||'', n=r.fields.Nivel||'', t=Number(r.fields['Tope anual beneficios']||0);
    topeMap[`${g}|${n}`]=t;
  });

  // Los filtros de siempre, aparte del de permanencia: así se puede contar a
  // quién quedó afuera SOLO por ese último y avisarlo cuando la lista queda
  // vacía — buscar a alguien que ya no está en BEON devolvía "Sin resultados"
  // a secas, que se lee como "no está cargado" cuando en realidad está.
  const coincideFiltros=p=>{
    const nombre=(p.fields.Nombre||'').toLowerCase();
    const grupo=getRolGroup(p.fields['Rol en empresa']||'');
    // normalizarNivel y no el valor crudo: con un "Thunder " cargado con un
    // espacio de más, el filtro por nivel nunca matcheaba a esa persona.
    const nivel=normalizarNivel(p.fields['Nivel Loyalty']);
    return (!q||nombre.includes(q))
      &&(!grupoFil||grupo===grupoFil)
      &&(!loyaltyFil||nivel===loyaltyFil)
      &&(!temFil||(p.fields.Manager||'')===temFil);
  };
  const personas=cachePersonasRaw.filter(p=>coincideEstadoBenefPersona(p,estadoFil)&&coincideFiltros(p));

  document.getElementById('badge-benef-personas').textContent=
    `${personas.length} ${estadoFil==='ex'?'ex BEONers':'personas'}`;

  const bar=document.getElementById('pag-bar-benef-personas');
  const tb=document.getElementById('tbody-benef-personas');
  if(!personas.length){
    tb.innerHTML=`<tr class="empty-row"><td colspan="6">${textoVacioBenefPersonas(estadoFil,coincideFiltros)}</td></tr>`;
    if(bar) bar.style.display='none';
    return;
  }

  // Con el historial cargado, "Por persona" puede tener cientos de filas —
  // se pagina de a PAG_SIZE, mismo criterio que Engineers & Tech/Core Team.
  const totalPags=Math.ceil(personas.length/PAG_SIZE);
  if(pagBenefPersonas.page>=totalPags) pagBenefPersonas.page=totalPags-1;
  const inicio=pagBenefPersonas.page*PAG_SIZE, fin=Math.min(inicio+PAG_SIZE,personas.length);
  const personasPagina=personas.slice(inicio,fin);

  if(totalPags>1){
    if(bar) bar.style.display='flex';
    const info=document.getElementById('pag-info-benef-personas');
    if(info) info.textContent=`${inicio+1}–${fin} de ${personas.length} personas`;
    const btnPrev=document.getElementById('pag-prev-benef-personas');
    const btnNext=document.getElementById('pag-next-benef-personas');
    if(btnPrev) btnPrev.disabled=pagBenefPersonas.page===0;
    if(btnNext) btnNext.disabled=pagBenefPersonas.page>=totalPags-1;
  } else {
    if(bar) bar.style.display='none';
  }

  tb.innerHTML=personasPagina.map((p,idx)=>{
    const f=p.fields;
    const nombre=f.Nombre||'—';
    const grupo=getRolGroup(f['Rol en empresa']||'');
    // Crudo, un nivel con espacios rompía tres cosas a la vez: la clave del
    // topeMap no matcheaba (tope 0 → "Sin tope"), tieneAccesoBeneficio() no
    // reconocía el nivel, y el badge caía a gris con ícono de medalla.
    const nivel=normalizarNivel(f['Nivel Loyalty']);
    const tope=topeMap[`${grupo}|${nivel}`]||0;

    // Beneficios accesibles según nivel + asignados activos
    const beneficiosAccesibles=cacheBeneficiosRaw.filter(b=>{
      const g=b.fields.Grupo||'Ambos';
      const grupoOk=g===grupo||g==='Ambos';
      const nivelOk=tieneAccesoBeneficio(nivel, b.fields['Nivel Loyalty']||'Todos');
      return grupoOk&&nivelOk&&(b.fields.Estado||'Activo')==='Activo';
    });
    // Beneficios asignados activos para esta persona
    const asignados=cacheBenefAsignados.filter(a=>{
      const pNombre=typeof a.fields.Persona==='string'?a.fields.Persona:(Array.isArray(a.fields.Persona)?a.fields.Persona[0]:'');
      return pNombre.trim()===nombre.trim()&&asignacionVigente(a);
    });

    const usado=sumarMontosAsignados(asignados);

    const pct=tope>0?Math.min(100,Math.round((usado/tope)*100)):0;
    const barColor=pct>=90?'var(--critical)':pct>=70?'var(--warning)':'var(--blue)';
    const usadoStr=usado>0?`$${usado.toLocaleString('es-AR')}`:'$0';
    const topeStr=tope>0?`$${tope.toLocaleString('es-AR')}`:'Sin tope';

    const grupoBadge=grupo==='Engineers'?'badge-blue':'badge-purple';
    const bg=idx%2===0?'background:var(--bg2)':'';
    // Beneficios distintos, que es la misma unidad que "disponibles". El total
    // de asignaciones no se pierde: va en el title del número.
    const asignadosDistintos=beneficiosDistintosAsignados(asignados,cacheBeneficiosRaw);
    const activeW=beneficiosAccesibles.length
      ?Math.min(100,Math.round(asignadosDistintos/beneficiosAccesibles.length*100)):0;
    const detalleUsos=asignados.length!==asignadosDistintos
      ?` title="${asignados.length} asignaciones en total: hay beneficios con más de un uso"`:'';

    return`<tr class="tr-clickable benef-per-tr" style="${bg}" onclick="verBenefPersona('${nombre.replace(/'/g,"\\'")}','${grupo}','${nivel}')">
      <td>${avH(nombre)}${nombre}${badgeExBeonerHtml(p)}</td>
      <td><span class="badge ${grupoBadge}">${grupo}</span></td>
      <td>${badgeNivelHtml(nivel,'badge benef-per-nivel-badge')}</td>
      <td style="font-size:13px">
        <span style="font-weight:600"${detalleUsos}>${asignadosDistintos}</span>
        <span style="color:var(--text3);font-size:11px"> asignados / ${beneficiosAccesibles.length} disponibles</span>
        <div class="benef-per-bar-track"><div class="benef-per-bar-fill" style="width:${activeW}%"></div></div>
      </td>
      <td style="min-width:180px">
        <div style="display:flex;align-items:center;gap:8px">
          <div style="flex:1;height:5px;background:var(--border);border-radius:3px;overflow:hidden">
            <div style="width:${pct}%;height:100%;background:${barColor};border-radius:3px;transition:width 0.3s"></div>
          </div>
          <span style="font-size:12px;color:${pct>=90?'var(--critical)':pct>=70?'var(--warning)':'var(--text2)'};font-weight:${pct>=70?'600':'400'};white-space:nowrap">${usadoStr} / ${topeStr}</span>
        </div>
      </td>
      <td style="white-space:nowrap">
        <div class="benef-per-actions">
          <button class="benef-per-ver-btn" onclick="event.stopPropagation();verBenefPersona('${nombre.replace(/'/g,"\'")}','${grupo}','${nivel}')">Ver<i class="ti ti-arrow-right"></i></button>
          <button class="benef-per-asignar-btn" onclick="event.stopPropagation();abrirAsignarBeneficioPara('${nombre.replace(/'/g,"\'")}')"><i class="ti ti-plus"></i>Asignar</button>
        </div>
      </td>
    </tr>`;
  }).join('');
}

// ─── HARDWARE BONUS: QUIÉN YA APLICA ──────────────────────────────────────────
// El Hardware Bonus no se habilita por antigüedad en BEON sino por tiempo EN EL
// NIVEL: Thunder a los 12 meses en el nivel, Storm a los 6. Los niveles de
// abajo no lo tienen. Y como es un tope de única vez, quien ya lo gastó entero
// no vuelve a aplicar.
//
// Hasta acá eso había que llevarlo a mano: el Hub mostraba quién TIENE el
// beneficio, pero no quién ya cumple el tiempo y todavía no lo recibió, que es
// justamente la lista que hace falta para ir a ofrecerlo.
const MESES_HARDWARE_POR_NIVEL={Thunder:12,Storm:6};

// Meses cumplidos entre dos fechas ISO. "Cumplidos": del 15 de enero al 14 de
// julio son 5 meses, no 6 — el mes se cumple el día 15.
function mesesCumplidos(desde,hasta){
  const a=String(desde||'').split('-').map(Number);
  const b=String(hasta||'').split('-').map(Number);
  if(a.length!==3||b.length!==3||!a[0]||!b[0]||a.some(isNaN)||b.some(isNaN)) return null;
  let meses=(b[0]-a[0])*12+(b[1]-a[1]);
  if(b[2]<a[2]) meses--;
  return meses;
}

// Desde cuándo está la persona en su nivel actual, según "Historial Loyalty".
// Devuelve '' si no hay registro, y eso NO se completa con una fecha inventada:
// el nivel es un campo manual en Personas y el historial solo tiene los cambios
// que pasaron por el Hub, así que de quien ya estaba en ese nivel desde antes
// no hay fecha. Decir "no sabemos" es la única respuesta honesta, y esas
// personas se listan aparte para mirarlas a mano.
function enNivelDesde(nombre,nivel,historial){
  const buscado=normalizarNombre(valorVinculado(nombre));
  const nivelN=normalizarNivel(nivel);
  if(!buscado) return '';
  const fechas=(historial||(typeof cacheHistorialLoyaltyRaw!=='undefined'?cacheHistorialLoyaltyRaw:[])||[])
    .filter(r=>{
      const f=r?.fields||{};
      return normalizarNombre(valorVinculado(f.Persona))===buscado
        &&normalizarNivel(f['Nivel nuevo'])===nivelN;
    })
    .map(r=>(r.fields||{}).Fecha||'').filter(Boolean).sort();
  return fechas[fechas.length-1]||'';
}

// Cuánto gastó una persona del tope. Cuentan TODAS sus asignaciones de este
// beneficio, activas o no: el dinero ya se gastó aunque después se marcara
// inactiva la fila.
function usadoDelTope(nombrePersona,nombreBeneficio,asignaciones,catalogo){
  const buscado=normalizarNombre(valorVinculado(nombrePersona));
  const claveBenef=normalizarBeneficioKey(nombreBeneficio);
  return (asignaciones||[]).reduce((total,a)=>{
    const f=a?.fields||{};
    if(normalizarNombre(valorVinculado(f.Persona))!==buscado) return total;
    const {benef,nombre}=beneficioDeAsignacion(a,catalogo);
    if(normalizarBeneficioKey(nombre)!==claveBenef) return total;
    return total+(Number(f.Monto)||Number(benef?.fields?.Valor)||0);
  },0);
}

// El panorama completo, en grupos que dicen cosas distintas:
//   aplican   — cumplen el tiempo en su nivel y no recibieron nada: a ofrecer
//   esperando — están en un nivel que lo habilita pero todavía no cumplen
//   sinFecha  — no hay registro de cuándo llegaron al nivel: revisar a mano
//   conSaldo  — ya usaron una parte del tope y les queda
//   agotaron  — gastaron el tope entero: no corresponde darles más
function panoramaHardwareBonus(opciones){
  const o=opciones||{};
  const hoy=o.hoy||new Date().toISOString().slice(0,10);
  const tope=Number(o.tope)||0;
  const personas=o.personas||[];
  const grupos={aplican:[],esperando:[],sinFecha:[],conSaldo:[],agotaron:[]};

  personas.forEach(p=>{
    const f=p?.fields||{};
    const nombre=(f.Nombre||'').trim();
    if(!nombre||!estaEnElEquipo(p)) return;
    if(o.grupo==='Engineers'||o.grupo==='Core Team'){
      if(getRolGroup(f['Rol en empresa']||'')!==o.grupo) return;
    }
    if(o.tem&&(f.Manager||'')!==o.tem) return;

    const nivel=normalizarNivel(f['Nivel Loyalty']);
    const usado=usadoDelTope(nombre,o.nombreBeneficio,o.asignaciones,o.catalogo);
    if(usado>0){
      const fila={nombre,nivel,usado,restante:Math.max(tope-usado,0)};
      if(tope&&usado>=tope) grupos.agotaron.push(fila);
      else grupos.conSaldo.push(fila);
      return;
    }

    const requisito=MESES_HARDWARE_POR_NIVEL[nivel];
    if(!requisito) return;   // su nivel todavía no habilita el beneficio
    const desde=enNivelDesde(nombre,nivel,o.historial);
    if(!desde){ grupos.sinFecha.push({nombre,nivel,requisito}); return; }
    const meses=mesesCumplidos(desde,hoy);
    if(meses==null){ grupos.sinFecha.push({nombre,nivel,requisito}); return; }
    if(meses>=requisito) grupos.aplican.push({nombre,nivel,desde,meses,requisito});
    else grupos.esperando.push({nombre,nivel,desde,meses,requisito,faltan:requisito-meses});
  });

  // Los que esperaron más tiempo primero: son los que hace más que corresponde
  // ofrecérselo. Los que están por cumplir, de más cerca a más lejos.
  grupos.aplican.sort((a,b)=>(a.desde||'').localeCompare(b.desde||''));
  grupos.esperando.sort((a,b)=>a.faltan-b.faltan||a.nombre.localeCompare(b.nombre));
  grupos.sinFecha.sort((a,b)=>a.nombre.localeCompare(b.nombre));
  grupos.conSaldo.sort((a,b)=>b.restante-a.restante);
  grupos.agotaron.sort((a,b)=>a.nombre.localeCompare(b.nombre));
  return grupos;
}

// Cuándo cumple el tiempo en el nivel. Con la fecha se puede agendar; "en 2
// meses" obliga a rehacer la cuenta cada vez que se mira el modal.
//
// Usa la misma regla que mesesCumplidos —el mes se cumple el día— incluido el
// caso en que ese día no existe en el mes de destino: quien pasó a Thunder un
// 31 de enero cumple el mes el 1º de marzo, no el 28 de febrero, que es
// exactamente lo que responde mesesCumplidos para esas fechas.
function fechaAplicaHardware(desde,requisito){
  const p=String(desde||'').split('-').map(Number);
  const req=Number(requisito);
  if(p.length!==3||p.some(n=>!n||isNaN(n))||!req||isNaN(req)) return '';
  const [anioDesde,mesDesde,dia]=p;
  const corridos=(mesDesde-1)+req;
  const anio=anioDesde+Math.floor(corridos/12),mes=(corridos%12)+1;
  const ultimoDelMes=new Date(Date.UTC(anio,mes,0)).getUTCDate();
  if(dia<=ultimoDelMes){
    return `${anio}-${String(mes).padStart(2,'0')}-${String(dia).padStart(2,'0')}`;
  }
  return new Date(Date.UTC(anio,mes,1)).toISOString().slice(0,10);
}

// Los cinco estados posibles, en un solo lugar: los usan las tarjetas que
// filtran, el chip de cada fila y el conteo. Con la lista repetida en cada
// lado, agregar un estado obligaba a tocar tres sitios y se desincronizaban.
const GRUPOS_HARDWARE=[
  {id:'aplican',rotulo:'Ya aplican',situacion:'Ya aplica',chip:'chip-verde'},
  {id:'esperando',rotulo:'Por cumplir',situacion:'Por cumplir',chip:'chip-gris'},
  {id:'sinFecha',rotulo:'Falta la fecha',situacion:'Falta el dato',chip:'chip-ambar'},
  {id:'conSaldo',rotulo:'Les queda saldo',situacion:'Le queda saldo',chip:'chip-azul'},
  {id:'agotaron',rotulo:'Agotaron el tope',situacion:'Agotó el tope',chip:'chip-gris'},
];

// Una fila por persona, con su estado adentro. Antes quien ya había comprado
// algo salía DOS veces —en "personas usando este beneficio" con el monto suelto
// y otra vez en "les queda saldo" con otro texto—, así que el mismo hecho se
// leía como dos.
function filasPanoramaHardware(panorama){
  const g=panorama||{};
  return GRUPOS_HARDWARE.flatMap(def=>(g[def.id]||[]).map(p=>({...p,grupo:def.id})));
}

// Los números de decisión: a cuántos les corresponde y cuánto compromete
// aprobarlos. Estaban sólo implícitos en la cantidad de filas de cada grupo.
function resumenPanoramaHardware(panorama,tope){
  const filas=filasPanoramaHardware(panorama);
  const t=Number(tope)||0;
  const conGasto=filas.filter(p=>p.usado>0);
  return {
    total:filas.length,
    listos:(panorama?.aplican||[]).length,
    // Cada persona que ya aplica puede usar el tope entero: eso es lo que se
    // compromete si se aprueban todas.
    comprometido:(panorama?.aplican||[]).length*t,
    usado:conGasto.reduce((s,p)=>s+(Number(p.usado)||0),0),
    conGasto:conGasto.length,
    asignado:conGasto.length*t,
    sinFecha:(panorama?.sinFecha||[]).length,
  };
}

// Qué dice la columna "Detalle" de cada fila, según su estado.
function detallePanoramaHardware(p){
  if(!p) return '';
  if(p.grupo==='aplican')
    return `<span class="pn-fuerte">${p.meses} meses</span> en ${escaparHtml(p.nivel)} · pide ${p.requisito}`;
  if(p.grupo==='esperando'){
    const cuando=fechaAplicaHardware(p.desde,p.requisito);
    return `${p.meses} de ${p.requisito} meses · aplica ${cuando?`el <span class="pn-fuerte">${fmt(cuando)}</span>`:textoFaltaHardware(p.faltan)}`;
  }
  if(p.grupo==='sinFecha') return 'No hay registro del cambio de nivel';
  // Para quien ya compró algo, el cuánto va en la columna del tope. Acá va lo
  // que hay que hacer con eso, que es el dato que se viene a buscar.
  if(p.grupo==='agotaron') return 'No corresponde darle más';
  const restante=Number(p.restante)||0;
  return restante
    ?`Le quedan <span class="pn-fuerte">$${restante.toLocaleString('es-AR')}</span> para usar`
    :'Le quedan $0 para usar';
}

// Cuánto del tope lleva usado, con barra. Ver el largo de la barra ahorra
// leer dos cifras y restarlas.
function topePanoramaHardwareHtml(p,tope){
  const t=Number(tope)||0;
  const usado=Number(p?.usado)||0;
  if(!usado) return `<span class="pn-tope-txt">$${t.toLocaleString('es-AR')} disponibles</span>`;
  const pct=t?Math.min(Math.round(usado/t*100),100):100;
  return `<span class="pn-tope-txt">$${usado.toLocaleString('es-AR')} de $${t.toLocaleString('es-AR')}</span>
    <span class="pn-barra"><span style="width:${pct}%"></span></span>`;
}

// Cuánto falta, en palabras. "en 1 mes" se lee mejor que "faltan 1 meses".
function textoFaltaHardware(faltan){
  if(faltan<=0) return 'ya cumple';
  return faltan===1?'en 1 mes':`en ${faltan} meses`;
}

// El aviso al asignar: quien ya gastó el tope entero no tendría que recibir
// más. No se bloquea el guardado —puede haber una excepción aprobada— pero el
// cartel lo dice fuerte, en vez del genérico "ya tiene este beneficio".
function textoTopeHardwareAgotado(nombrePersona,usado,tope){
  const u=`$${Number(usado).toLocaleString('es-AR')}`;
  const t=`$${Number(tope).toLocaleString('es-AR')}`;
  return `<strong>${nombrePersona}</strong> ya usó ${u} de ${t}: agotó el tope del Hardware Bonus.`;
}
