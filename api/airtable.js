// Proxy hacia Airtable: valida la sesión del navegador y recién ahí reenvía
// el pedido a Airtable usando el token que vive solo acá (variables de
// entorno de Vercel) — el token nunca se manda al cliente.
//
// La sesión que llega acá es el token propio que emite api/session.js (no el
// ID token de Google directamente) — ver api/_lib/session.js para el porqué.
//
// La tabla/registro de Airtable viaja como query param ?path=... en vez de
// como parte de la URL (ej. antes /api/airtable/Tabla/recXXX, con una función
// catch-all anidada) porque ese ruteo dinámico no terminó de resolver bien en
// este proyecto — Vercel devolvía 404 propio (sin llegar a ejecutar la
// función) para cualquier pedido con más de un segmento de path. Con un
// endpoint fijo + query param no depende de esa resolución de rutas.
const {verifySession}=require('./_lib/session');
const {grupoDeRolEmpresa}=require('./_lib/roles');

// Control de acceso por rol — ver api/_lib/roles.js para cómo se resuelven
// "rol"/"grupoBeneficios" (una sola vez, en el login, embebidos en el token
// de sesión).
//
// - Ingresos/Egresos (tabla Checklist): exclusivo de full/hr.
// - Glassdoor (registros de Tipo "Glassdoor" en Eventos): exclusivo de full.
// - Beneficios/Presupuesto Loyalty/Beneficios Asignados: si el rol tiene
//   grupoBeneficios seteado (hr → fijo "Core Team"; tem → fijo "Engineers";
//   equipo → su propio grupo), solo ve los registros de ese grupo (o
//   "Ambos"/sin grupo). Full y manager no tienen grupoBeneficios — ven los
//   dos grupos.
const TABLAS_INGRESOS_EGRESOS=new Set(['Checklist']);
const ROLES_VEN_INGRESOS_EGRESOS=new Set(['full','hr']);
const TABLAS_GRUPO_BENEFICIOS=new Set(['Beneficios','Presupuesto Loyalty','Beneficios Asignados']);

// Tablas cuyo registro habla de UNA persona, con el nombre del campo que la
// identifica. Para un rol acotado a un grupo, el registro de alguien del otro
// grupo no tiene por qué llegarle: son las secciones del menú "Beneficios"
// (Ambassador Week, Off Sites, Get Together, Asistencia a Actividades).
//
// Se filtra por GRUPO y no bloqueando la tabla entera, porque la card de
// beneficios de cada persona lee estas mismas tablas para mostrar sus viajes
// y sus Get Togethers: bloquearlas rompería la pantalla que el rol sí tiene.
const TABLAS_GRUPO_PERSONA={
  'Ambassador Week':'Persona',
  'Off Sites':'Persona',
  'Get Together':'BEONer',
  'Asistencia a Actividades':'Persona',
};

// Grupo fijo por rol, para los roles cuya restricción NO depende de quién es
// la persona sino de su nivel de acceso. El token ya trae grupoBeneficios
// resuelto en el login, pero una sesión firmada ANTES de que el rol quedara
// restringido lo trae en null, y el proxy le creería: la restricción no
// empezaría a valer hasta que esa persona volviera a loguearse. Derivarlo
// también del rol cierra esa ventana sin obligar a nadie a cerrar sesión.
const GRUPO_BENEFICIOS_POR_ROL={hr:'Core Team',tem:'Engineers'};

// Roles a los que SÍ se les filtran las tablas de personas (ver
// TABLAS_GRUPO_PERSONA más abajo). Es un mapa aparte y no el de arriba a
// propósito: una cosa es qué beneficios se le cubren a cada grupo, y otra
// distinta es a quién se le esconde la vida en común de la empresa.
const GRUPO_PERSONA_POR_ROL={tem:'Engineers'};
function grupoBeneficiosEfectivo(rol,grupoDelToken){
  return GRUPO_BENEFICIOS_POR_ROL[rol]||grupoDelToken||null;
}

// ─── Solo lectura para los equipos ────────────────────────────────────────────
// Hasta acá el rol definía qué se VE, pero casi no qué se puede CAMBIAR: el rol
// "equipo" podía crear personas, beneficios, asignaciones, proyectos y tareas.
// Con varios equipos editando, los cambios se vuelven intrackeables, así que la
// escritura queda para People Ops (full) y HR.
const ROLES_PUEDEN_ESCRIBIR=new Set(['full','hr']);
// Excepción: el feedback de la plataforma lo tiene que poder mandar cualquiera
// — es el canal para avisar justamente que algo no se puede hacer.
const TABLAS_ESCRIBE_CUALQUIERA=new Set(['Feedback - Plataforma']);

// El campo que decide quién entra al Hub y con qué nivel. Solo lo concede
// "full": si lo pudiera tocar HR —que también escribe en Personas— podría
// darse a sí misma acceso total, y esconder el campo en el formulario no
// impediría nada, porque el pedido se puede armar a mano desde el navegador.
const CAMPO_ACCESO='Acceso';
const ROLES_CONCEDEN_ACCESO=new Set(['full']);

// Los dos formatos que manda el Hub: PATCH {fields}, POST {records:[{fields}]}.
function camposEscritos(body){
  const propios=body&&typeof body==='object'?body.fields:null;
  const deRegistros=(body?.records||[]).map(r=>r?.fields).filter(Boolean);
  return [propios,...deRegistros].filter(Boolean);
}
function intentaEscribirAcceso(tabla,body){
  if(tabla!=='Personas') return false;
  return camposEscritos(body).some(f=>Object.prototype.hasOwnProperty.call(f,CAMPO_ACCESO));
}
const METODOS_LECTURA=new Set(['GET','HEAD','OPTIONS']);

function pasaFiltroGrupo(grupoRecord,grupoPermitido){
  return !grupoRecord||grupoRecord===grupoPermitido||grupoRecord==='Ambos';
}

// Beneficios Asignados no tiene su propio campo Grupo — se resuelve por el
// Beneficio vinculado (linked record → id → Beneficios.Grupo). Fetch directo
// y aparte (tabla chica), solo cuando hace falta filtrar por grupo. Devuelve
// null si Airtable no respondió — el caller falla cerrado en ese caso (no
// dejar pasar registros que no se pudieron verificar).
async function fetchGrupoPorBeneficioId(token,base){
  try{
    const r=await fetch(`https://api.airtable.com/v0/${base}/Beneficios`,{headers:{'Authorization':`Bearer ${token}`}});
    if(!r.ok) return null;
    const data=await r.json();
    const mapa={};
    (data.records||[]).forEach(rec=>{ mapa[rec.id]=rec.fields?.Grupo||''; });
    return mapa;
  }catch(e){
    return null;
  }
}

// Persona → grupo, a partir de Personas. Se indexa de dos formas, porque
// estas tablas guardan a la persona de dos maneras distintas:
// - por NOMBRE escrito a mano (Off Sites, Ambassador Week…): mismo criterio de
//   normalización que el cliente (acentos, mayúsculas y espacios de más),
//   porque "Jesús" y "Jesus" son la misma persona.
// - por VÍNCULO a Personas (Get Together.BEONer, y cualquier otra que se haya
//   pasado a "link to another record"): Airtable no manda el nombre sino el
//   ID del registro ("recXXXX"). Comparar ese ID contra nombres no matcheaba
//   nunca y, al fallar cerrado, el TEM veía la sección entera vacía.
//
// Personas tiene más de 100 registros, que es lo que Airtable devuelve por
// página: se recorren todas. Con solo la primera, quien cayera en la segunda
// quedaba sin grupo y sus registros desaparecían para el TEM.
function normalizarNombrePersona(valor){
  const v=Array.isArray(valor)?valor[0]:valor;
  return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\s+/g,' ').trim().toLowerCase();
}
const MAX_PAGINAS_PERSONAS=50;
// El mapa se guarda un minuto en memoria. Cada página de una tabla (100
// registros) es un pedido aparte al proxy, y cada uno volvía a leer Personas
// entera: Asistencia a Actividades, con muchas páginas, multiplicaba los
// pedidos a Airtable, que corta a los 5 por segundo. Cuando cortaba, esa
// página llegaba vacía y la sección se veía incompleta sin ningún aviso.
// Pedidos simultáneos comparten la misma lectura en curso.
const VIGENCIA_GRUPOS_MS=60*1000;
let cacheGrupos={base:null,vence:0,mapa:null,enCurso:null};
function limpiarCacheGrupos(){ cacheGrupos={base:null,vence:0,mapa:null,enCurso:null}; }
async function grupoPorPersonaCacheado(token,base){
  const ahora=Date.now();
  if(cacheGrupos.base===base&&cacheGrupos.mapa&&ahora<cacheGrupos.vence) return cacheGrupos.mapa;
  if(cacheGrupos.base===base&&cacheGrupos.enCurso) return cacheGrupos.enCurso;
  const enCurso=fetchGrupoPorPersona(token,base).then(mapa=>{
    // Un fallo no se guarda: el próximo pedido vuelve a intentar.
    cacheGrupos=mapa?{base,vence:Date.now()+VIGENCIA_GRUPOS_MS,mapa,enCurso:null}:{base:null,vence:0,mapa:null,enCurso:null};
    return mapa;
  });
  cacheGrupos={...cacheGrupos,base,enCurso};
  return enCurso;
}
async function fetchGrupoPorPersona(token,base){
  try{
    const porNombre={}, porId={};
    let offset='';
    for(let pagina=0;pagina<MAX_PAGINAS_PERSONAS;pagina++){
      const url=`https://api.airtable.com/v0/${base}/Personas${offset?`?offset=${encodeURIComponent(offset)}`:''}`;
      const r=await fetch(url,{headers:{'Authorization':`Bearer ${token}`}});
      if(!r.ok) return null;
      const data=await r.json();
      (data.records||[]).forEach(rec=>{
        const grupo=grupoDeRolEmpresa(rec.fields?.['Rol en empresa']||'');
        const nombre=normalizarNombrePersona(rec.fields?.Nombre);
        if(nombre) porNombre[nombre]=grupo;
        if(rec.id) porId[rec.id]=grupo;
      });
      if(!data.offset) return {porNombre,porId};
      offset=data.offset;
    }
    return null; // demasiadas páginas: algo anda mal, se falla cerrado
  }catch(e){
    return null;
  }
}

// El grupo de quien figura en un registro, sea por vínculo o por nombre.
const RE_ID_AIRTABLE=/^rec[A-Za-z0-9]{14}$/;
function grupoDeReferencia(valor,mapa){
  const v=String((Array.isArray(valor)?valor[0]:valor)||'').trim();
  if(!v) return undefined;
  if(RE_ID_AIRTABLE.test(v)||mapa.porId[v]) return mapa.porId[v];
  return mapa.porNombre[normalizarNombrePersona(v)];
}

// Deja solo los registros de gente del grupo permitido. Alguien que no
// matchea con nadie de Personas NO pasa: no se puede afirmar de qué grupo es,
// y en una restricción de acceso la duda se resuelve del lado seguro.
// Devuelve null si no se pudo resolver el grupo de nadie: el caller responde
// con error en vez de una página vacía, para que el Hub avise y deje
// reintentar (una página vacía se confundía con "no hay registros").
async function filtrarPorGrupoDePersona(tabla,campo,grupoPermitido,data,token,base){
  const mapa=await grupoPorPersonaCacheado(token,base);
  if(!mapa) return null;
  data.records=(data.records||[]).filter(r=>grupoDeReferencia(r.fields?.[campo],mapa)===grupoPermitido);
  return data;
}

async function filtrarPorGrupoBeneficios(tabla,grupoPermitido,data,token,base){
  if(tabla==='Beneficios'||tabla==='Presupuesto Loyalty'){
    data.records=(data.records||[]).filter(r=>pasaFiltroGrupo(r.fields?.Grupo,grupoPermitido));
    return data;
  }
  // tabla==='Beneficios Asignados'
  const mapa=await fetchGrupoPorBeneficioId(token,base);
  if(!mapa){
    data.records=[]; // fail closed — no se pudo resolver el grupo de nadie
    return data;
  }
  data.records=(data.records||[]).filter(r=>{
    const ids=Array.isArray(r.fields?.Beneficio)?r.fields.Beneficio:(r.fields?.Beneficio?[r.fields.Beneficio]:[]);
    if(!ids.length) return true; // sin beneficio vinculado, nada que filtrar
    return ids.some(id=>pasaFiltroGrupo(mapa[id],grupoPermitido));
  });
  return data;
}

function filtrarGlassdoor(data){
  data.records=(data.records||[]).filter(r=>r.fields?.Tipo!=='Glassdoor');
  return data;
}

module.exports=async(req,res)=>{
  const idToken=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  const verificado=verifySession(idToken);
  if(!verificado.ok){
    res.status(401).json({error:{message:verificado.error}});
    return;
  }
  // Un token sin rol se trata como el nivel más restrictivo hasta que esa
  // persona vuelva a loguearse. Decía eso mismo pero caía en "equipo", que no
  // es el más restrictivo sino uno que ve 13 de las 17 secciones.
  const rol=verificado.rol||'bloqueado';
  const grupoBeneficios=grupoBeneficiosEfectivo(rol,verificado.grupoBeneficios);

  // "No access" (Acceso="No access" en Personas): bloqueo total, para
  // cualquier tabla — cinturón de seguridad además del bloqueo del lado del
  // cliente (ver js/auth.js), por si alguien llega a este endpoint sin pasar
  // por la pantalla bloqueada.
  if(rol==='bloqueado'){
    if(req.method==='GET') res.status(200).json({records:[]});
    else res.status(403).json({error:{message:'No autorizado.'}});
    return;
  }

  const token=process.env.AIRTABLE_TOKEN;
  const base=process.env.AIRTABLE_BASE;
  if(!token||!base){
    res.status(500).json({error:{message:'El servidor no tiene configurado Airtable (faltan variables de entorno).'}});
    return;
  }

  const {path,...resto}=req.query;
  if(!path){
    res.status(400).json({error:{message:'Falta indicar la tabla de Airtable.'}});
    return;
  }

  const tabla=String(path).split('/')[0];

  // Solo lectura para los roles que no escriben. Va antes de cualquier otro
  // chequeo de tabla porque es transversal: aplica a toda la base, no a una
  // tabla puntual. Se responde 403 con un mensaje explicativo (no el "No
  // autorizado." genérico) para que quien lo reciba entienda que es por rol y
  // no un error de configuración.
  // Se rechaza en vez de ignorar el campo en silencio: quien lo intentó tiene
  // que enterarse de que no se guardó, y no creer que quedó aplicado.
  if(!METODOS_LECTURA.has(req.method)&&!ROLES_CONCEDEN_ACCESO.has(rol)&&intentaEscribirAcceso(tabla,req.body)){
    res.status(403).json({error:{origen:'hub',message:'El nivel de acceso al Hub solo lo puede cambiar un usuario Full.'}});
    return;
  }
  if(!METODOS_LECTURA.has(req.method)&&!ROLES_PUEDEN_ESCRIBIR.has(rol)&&!TABLAS_ESCRIBE_CUALQUIERA.has(tabla)){
    // origen:'hub' marca que el error lo generamos nosotros y no Airtable, para
    // que el cliente lo muestre tal cual (ver atRequest en js/api.js).
    res.status(403).json({error:{origen:'hub',message:'Tu usuario es de solo lectura. Escribile a People Ops para que carguen el cambio.'}});
    return;
  }

  if(TABLAS_INGRESOS_EGRESOS.has(tabla)&&!ROLES_VEN_INGRESOS_EGRESOS.has(rol)){
    if(req.method==='GET'){
      // Degradación silenciosa — sin esto, un Promise.all() en el cliente
      // que pide esta tabla junto con otras rompería la carga entera.
      res.status(200).json({records:[]});
    } else {
      // Escritura a una tabla restringida: la UI ya no debería exponer estos
      // flujos para este rol — esto es un cinturón de seguridad, no el
      // camino esperado.
      res.status(403).json({error:{message:'No autorizado.'}});
    }
    return;
  }

  const qs=new URLSearchParams();
  for(const [key,val] of Object.entries(resto)){
    if(Array.isArray(val)) val.forEach(v=>qs.append(key,v));
    else qs.append(key,val);
  }
  const qsStr=qs.toString();
  const airtableUrl=`https://api.airtable.com/v0/${base}/${path}${qsStr?`?${qsStr}`:''}`;

  let airtableRes;
  try{
    airtableRes=await fetch(airtableUrl,{
      method:req.method,
      headers:{'Authorization':`Bearer ${token}`,'Content-Type':'application/json'},
      body:(req.method!=='GET'&&req.method!=='DELETE')?JSON.stringify(req.body):undefined,
    });
  }catch(e){
    res.status(502).json({error:{message:'No se pudo conectar con Airtable.'}});
    return;
  }

  const text=await airtableRes.text();

  if(req.method==='GET'&&airtableRes.ok){
    let data=null;
    try{ data=JSON.parse(text); }catch(e){ data=null; }
    if(data){
      if(tabla==='Eventos'&&rol!=='full'){
        res.status(airtableRes.status).json(filtrarGlassdoor(data));
        return;
      }
      if(grupoBeneficios&&TABLAS_GRUPO_BENEFICIOS.has(tabla)){
        const filtrado=await filtrarPorGrupoBeneficios(tabla,grupoBeneficios,data,token,base);
        res.status(airtableRes.status).json(filtrado);
        return;
      }
      // Ojo con el alcance: esto NO va por grupoBeneficios, que lo tienen
      // también "equipo" y "hr".
      //
      // - "equipo": ahí el grupo sale de la ficha de la persona y sirve para
      //   acotar BENEFICIOS, no para partir la vida en común. Off Sites y Get
      //   Together son de toda la empresa: a alguien de Engineers no se le
      //   esconden los viajes de Core Team.
      // - "hr": sigue viendo todo en Asistencia a Actividades, que es la única
      //   de estas cuatro secciones que tiene en el menú.
      //
      // Queda solo el TEM, cuya restricción sí es de acceso: acompaña a los
      // devs y no ve lo de Core Team.
      const grupoFijoDelRol=GRUPO_PERSONA_POR_ROL[rol];
      if(grupoFijoDelRol&&TABLAS_GRUPO_PERSONA[tabla]){
        const filtrado=await filtrarPorGrupoDePersona(
          tabla,TABLAS_GRUPO_PERSONA[tabla],grupoFijoDelRol,data,token,base);
        if(!filtrado){
          // Falla cerrado: no se manda nada sin verificar. Pero con error, no
          // con una lista vacía que parece "no hay registros".
          res.status(503).json({error:{origen:'hub',message:'No se pudo verificar a qué grupo pertenece cada persona. Volvé a entrar a la sección en unos segundos.'}});
          return;
        }
        res.status(airtableRes.status).json(filtrado);
        return;
      }
    }
  }

  res.status(airtableRes.status);
  res.setHeader('Content-Type','application/json');
  res.send(text);
};

module.exports.grupoBeneficiosEfectivo=grupoBeneficiosEfectivo;
module.exports.normalizarNombrePersona=normalizarNombrePersona;
module.exports.limpiarCacheGrupos=limpiarCacheGrupos;
module.exports.intentaEscribirAcceso=intentaEscribirAcceso;
