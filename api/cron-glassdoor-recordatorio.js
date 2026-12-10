// Cron diario (ver vercel.json): avisa por Slack qué Glassdoor reviews hay que
// pedir. Hasta ahora no existía: el Hub creaba el reminder en Eventos y lo
// mostraba en la pestaña, y el único mensaje a Slack salía al CREARLO, meses
// antes de la fecha en que había que pedirla. O sea que el recordatorio del día
// no llegaba nunca — había que acordarse de entrar a mirar la pestaña.
//
// Manda UN mensaje por día con todo junto, no uno por persona: son varias a la
// vez y una ráfaga de mensajes se lee peor que una lista.
//
// Dos bloques, porque son dos cosas distintas:
//
//  · "Para pedir hoy": las que vencen hoy.
//  · "Atrasadas": las que ya vencieron y siguen pendientes. No es ruido
//    repetido porque sí: el cron corre de lunes a viernes, así que una que
//    vence sábado o domingo nunca tendría su aviso "de hoy", y sin este
//    bloque se perdería. Además son justo las que se traspapelan.
//
// Se avisa solo de Engineers que están en la empresa hoy: una review de alguien
// que ya se fue no hay que pedirla, y el Hub tampoco la muestra en la pestaña.

const MESES_ES_ABR=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
function fmtFecha(iso){
  if(!iso) return '';
  const [y,m,d]=iso.split('-');
  return `${d} de ${MESES_ES_ABR[Number(m)-1]} de ${y}`;
}

// Mismo criterio que normalizarNombre() en js/utils.js (cliente) — no se
// reimporta porque este archivo corre en Node (CommonJS), no en el browser.
// Los acentos se sacan porque el mismo nombre convive escrito de las dos
// formas entre el título del Evento y la ficha de Personas.
function normalizarNombre(s){
  return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'')
    .replace(/\s+/g,' ').trim().toLowerCase();
}

// El Evento no guarda a la persona: la lleva escrita en el título
// ("📝 Review Glassdoor — Fulano"). Mismo criterio que nombreDeEventoGD().
function nombreDeEvento(titulo){
  return String(titulo||'').replace(/.*—\s*/,'').trim();
}

// Los estados que significan "ya está resuelta". Mismo criterio que la pestaña.
const ESTADOS_RESUELTOS=new Set(['completado','solicitada','no aplica']);
function siguePendiente(fields){
  return !ESTADOS_RESUELTOS.has(String(fields?.Estado||'').trim().toLowerCase());
}

function esEngineerEnLaEmpresa(ficha,hoyStr){
  const f=ficha?.fields||{};
  if(String(f['Rol en empresa']||'').trim()!=='Engineer') return false;
  const ingreso=f['Fecha de ingreso']||'';
  if(ingreso&&ingreso>hoyStr) return false;
  const egreso=f['Fecha de egreso']||'';
  if(!egreso) return true;
  // Si volvió después de irse, sigue en la empresa. Mismo criterio que
  // reingresoVigente() en js/personas.js.
  const vuelta=[f['Fecha de reingreso'],ingreso].filter(d=>d&&d>egreso).sort().pop();
  if(vuelta&&vuelta<=hoyStr) return true;
  return egreso>hoyStr;
}

// Con más de una ficha para el mismo nombre (pasa cuando alguien vuelve con
// otro correo), decide la que está en la empresa hoy — misma idea que
// personaPorNombre() en js/utils.js.
function fichaVigente(fichas,hoyStr){
  if(!fichas||!fichas.length) return null;
  return fichas.find(f=>esEngineerEnLaEmpresa(f,hoyStr))
    ||fichas.slice().sort((a,b)=>String(b.fields?.['Fecha de ingreso']||'')
      .localeCompare(String(a.fields?.['Fecha de ingreso']||'')))[0];
}

// Qué hay que avisar hoy. Aparte del handler para poder probarlo sin red.
function reviewsParaAvisar(eventos,personas,hoyStr){
  const porNombre=new Map();
  (personas||[]).forEach(p=>{
    const k=normalizarNombre(p.fields?.Nombre);
    if(!k) return;
    if(!porNombre.has(k)) porNombre.set(k,[]);
    porNombre.get(k).push(p);
  });

  const hoy=[],atrasadas=[];
  (eventos||[]).forEach(r=>{
    const f=r.fields||{};
    if(f.Tipo!=='Glassdoor') return;
    if(!siguePendiente(f)) return;
    const fecha=f.Fecha||'';
    if(!fecha||fecha>hoyStr) return; // todavía no toca

    const nombre=nombreDeEvento(f.Evento);
    const ficha=fichaVigente(porNombre.get(normalizarNombre(nombre)),hoyStr);
    // Sin ficha no se avisa: la pestaña ya marca esos reminders aparte para
    // que los revise una persona, y no sabemos de quién se trata.
    if(!ficha||!esEngineerEnLaEmpresa(ficha,hoyStr)) return;

    const fila={nombre:(ficha.fields?.Nombre||nombre),fecha};
    if(fecha===hoyStr) hoy.push(fila);
    else atrasadas.push(fila);
  });

  const porFecha=(a,b)=>a.fecha.localeCompare(b.fecha)||a.nombre.localeCompare(b.nombre);
  return {hoy:hoy.sort(porFecha),atrasadas:atrasadas.sort(porFecha)};
}

function diasDeAtraso(fecha,hoyStr){
  return Math.round((new Date(hoyStr+'T12:00:00')-new Date(fecha+'T12:00:00'))/86400000);
}

function mensajeSlack({hoy,atrasadas},hoyStr){
  const partes=[];
  if(hoy.length){
    partes.push(`*Para pedir hoy (${hoy.length}):*\n`+
      hoy.map(r=>`• ${r.nombre}`).join('\n'));
  }
  if(atrasadas.length){
    partes.push(`*Atrasadas (${atrasadas.length}):*\n`+
      atrasadas.map(r=>{
        const d=diasDeAtraso(r.fecha,hoyStr);
        return `• ${r.nombre} — vencía el ${fmtFecha(r.fecha)} (hace ${d} día${d!==1?'s':''})`;
      }).join('\n'));
  }
  if(!partes.length) return '';
  return `📝 *Glassdoor reviews para pedir*\n\n${partes.join('\n\n')}`;
}

module.exports=async(req,res,opts={})=>{
  const secret=process.env.CRON_SECRET;
  if(secret){
    const auth=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
    if(auth!==secret){
      res.status(401).json({error:{message:'No autorizado.'}});
      return;
    }
  }

  const token=process.env.AIRTABLE_TOKEN;
  const base=process.env.AIRTABLE_BASE;
  if(!token||!base){
    res.status(500).json({error:{message:'El servidor no tiene configurado Airtable (faltan variables de entorno).'}});
    return;
  }
  const webhook=process.env.SLACK_WEBHOOK;
  if(!webhook){
    res.status(200).json({skipped:true}); // Slack es opcional, igual que en el resto de los cron
    return;
  }

  // Argentina no tiene horario de verano desde 2009 — UTC-3 fijo todo el año.
  const hoy=opts.hoy||new Date(Date.now()-3*60*60*1000);
  const hoyStr=hoy.toISOString().slice(0,10);

  // Solo los reminders que ya vencieron o vencen hoy: lo que falta no se pide.
  const formula=encodeURIComponent(
    `AND({Tipo}="Glassdoor",{Fecha}<=DATETIME_PARSE("${hoyStr}","YYYY-MM-DD"))`
  );
  let eventos=[],personas=[];
  try{
    const [evRes,perRes]=await Promise.all([
      fetch(`https://api.airtable.com/v0/${base}/Eventos?filterByFormula=${formula}`,
        {headers:{'Authorization':`Bearer ${token}`}}),
      fetch(`https://api.airtable.com/v0/${base}/Personas`,
        {headers:{'Authorization':`Bearer ${token}`}}),
    ]);
    eventos=(await evRes.json()).records||[];
    personas=(await perRes.json()).records||[];
  }catch(e){
    res.status(502).json({error:{message:'No se pudo consultar Airtable.'}});
    return;
  }

  const reviews=reviewsParaAvisar(eventos,personas,hoyStr);
  const texto=mensajeSlack(reviews,hoyStr);
  if(!texto){
    res.status(200).json({ok:true,notificados:0,hoy:0,atrasadas:0});
    return;
  }

  try{
    await fetch(webhook,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text:texto}),
    });
  }catch(e){
    console.error('No se pudo avisar a Slack las Glassdoor reviews:',e.message);
    res.status(502).json({error:{message:'No se pudo avisar a Slack.'}});
    return;
  }

  res.status(200).json({ok:true,notificados:reviews.hoy.length+reviews.atrasadas.length,
    hoy:reviews.hoy.length,atrasadas:reviews.atrasadas.length});
};

// Para los tests.
module.exports.reviewsParaAvisar=reviewsParaAvisar;
module.exports.mensajeSlack=mensajeSlack;
module.exports.nombreDeEvento=nombreDeEvento;
module.exports.esEngineerEnLaEmpresa=esEngineerEnLaEmpresa;
