// Proxy hacia el webhook de Slack: valida la sesión antes de mandar el
// mensaje. El webhook (secreto) vive solo acá, como variable de entorno.
const {verifySession}=require('./_lib/session');

module.exports=async(req,res)=>{
  if(req.method!=='POST'){
    res.status(405).json({error:{message:'Método no permitido.'}});
    return;
  }

  const idToken=(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
  const verificado=verifySession(idToken);
  if(!verificado.ok){
    res.status(401).json({error:{message:verificado.error}});
    return;
  }

  // El canal viene del cliente, así que NO se usa para armar el nombre de la
  // variable de entorno: se mapea contra una lista fija. Si no, un body
  // malicioso podría hacer que el server lea cualquier env var.
  //
  // Sin prototipo (Object.create(null)): con un objeto literal, un canal
  // llamado "constructor" o "toString" devuelve algo heredado en vez de
  // undefined, y el código de abajo lo trataría como si fuera un webhook.
  const WEBHOOKS=Object.assign(Object.create(null),{
    // Avisos operativos (ingresos, tareas, offboarding…) → #avisos-cultura.
    general:process.env.SLACK_WEBHOOK,
    // El feedback de la plataforma va a su propio canal (#it-culture-hub), que
    // es quien lo resuelve; si SLACK_WEBHOOK_FEEDBACK no está configurada, cae
    // en el general para no perder el aviso.
    feedback:process.env.SLACK_WEBHOOK_FEEDBACK||process.env.SLACK_WEBHOOK,
    // Las Glassdoor reviews solicitadas van al canal que sigue ese proceso,
    // que es PRIVADO. Por eso no tiene fallback (ver CANALES_SIN_FALLBACK).
    glassdoor:process.env.SLACK_WEBHOOK_GLASSDOOR,
  });

  // Canales cuyo contenido no puede terminar en otro lado si falta la
  // configuración. El fallback al general existe para no perder un aviso, y
  // para #it-culture-hub eso está bien: es un canal del equipo y el contenido
  // es feedback sobre el Hub. Pero un canal privado es privado por algo: ahí
  // mandar el mensaje "a otro lado para no perderlo" es exactamente lo que no
  // hay que hacer. Si falta la variable, no se manda — y se dice.
  //
  // El valor es el nombre de su variable, para poder decir cuál falta sin
  // escribirlo a mano acá abajo: si mañana hay un segundo canal privado,
  // agregarlo a este mapa alcanza y el mensaje nombra la variable correcta.
  const CANALES_SIN_FALLBACK=Object.assign(Object.create(null),{
    glassdoor:'SLACK_WEBHOOK_GLASSDOOR',
  });
  const canalPedido=req.body?.canal;
  const variableDelCanal=CANALES_SIN_FALLBACK[canalPedido];

  // ─── Bot token para los canales privados ───────────────────────────────────
  // Un Incoming Webhook se crea eligiendo el canal de un desplegable, y ese
  // desplegable no ofreció el canal privado de Glassdoor en este workspace
  // (invitar la app al canal no alcanza: el selector depende de permisos de la
  // instalación de la app, no de que la app esté en el canal).
  //
  // chat.postMessage sí puede: postea donde la app esté invitada, nombrando el
  // canal por su ID. Se usa SOLO para los canales sin fallback —los privados—,
  // así que el resto del Hub sigue mandando por webhook y no cambia nada.
  const CANAL_ID_POR_CANAL=Object.assign(Object.create(null),{
    glassdoor:process.env.SLACK_GLASSDOOR_CHANNEL_ID,
  });
  const botToken=process.env.SLACK_BOT_TOKEN;
  const canalId=CANAL_ID_POR_CANAL[canalPedido];
  const usaBot=!!(variableDelCanal&&botToken&&canalId);

  const webhook=WEBHOOKS[canalPedido]||(variableDelCanal?null:WEBHOOKS.general);
  if(!usaBot&&!webhook&&variableDelCanal){
    // 200 y no error: el Hub no falló, falta configurar algo. El cliente lo
    // usa para avisarle a quien hizo la acción, en vez de callarse.
    //
    // Se dice QUÉ falta, que con dos formas posibles de configurarlo es la
    // diferencia entre arreglarlo y adivinar.
    const faltan=[];
    if(!botToken) faltan.push('SLACK_BOT_TOKEN');
    if(!canalId) faltan.push('SLACK_GLASSDOOR_CHANNEL_ID');
    res.status(200).json({skipped:true,motivo:'sin_webhook',
      variable:faltan.join(' y ')||variableDelCanal});
    return;
  }
  // usaBot también cuenta como "hay por dónde mandarlo": sin esto, un canal
  // que se postea con bot token y no tiene webhook se cortaba acá.
  if(!usaBot&&!webhook){
    res.status(200).json({skipped:true}); // Slack es opcional, igual que antes
    return;
  }

  // Ese fallback era invisible: el feedback aparecía en el canal general y no
  // había manera de saber que era por falta de configuración y no por diseño.
  // Se avisa en el propio mensaje. Va el NOMBRE de la variable, nunca su valor.
  // Los nombres de variable están escritos acá, fijos: el canal del body solo
  // elige una entrada de este mapa, nunca arma el nombre.
  const AVISO_FALLBACK=Object.assign(Object.create(null),{
    feedback:{env:'SLACK_WEBHOOK_FEEDBACK',destino:'#it-culture-hub'},
  });
  const canal=canalPedido;
  const aviso=AVISO_FALLBACK[canal];
  const cayoEnGeneral=!!aviso&&!process.env[aviso.env];
  const texto=(req.body?.text||'')+(cayoEnGeneral
    ?`\n\n_⚠️ Esto tendría que llegar a ${aviso.destino}. Falta configurar la variable \`${aviso.env}\` en Vercel con el webhook de ese canal._`
    :'');

  try{
    if(usaBot){
      const r=await fetch('https://slack.com/api/chat.postMessage',{
        method:'POST',
        headers:{'Content-Type':'application/json; charset=utf-8',
          'Authorization':`Bearer ${botToken}`},
        body:JSON.stringify({channel:canalId,text:texto}),
      });
      // chat.postMessage responde 200 aunque falle: el error viene adentro del
      // cuerpo. Sin mirarlo, un "not_in_channel" o un token vencido se leerían
      // como envío exitoso y el aviso se perdería en silencio.
      const data=await r.json().catch(()=>({}));
      if(!data.ok){
        // data.error es un código de Slack ("not_in_channel", "invalid_auth"):
        // dice qué pasa y no incluye el token ni el contenido del mensaje.
        res.status(502).json({error:{message:`Slack rechazó el mensaje: ${data.error||'sin detalle'}`}});
        return;
      }
      res.status(200).json({ok:true});
      return;
    }
    await fetch(webhook,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({text:texto}),
    });
    res.status(200).json({ok:true});
  }catch(e){
    res.status(502).json({error:{message:'No se pudo enviar el mensaje a Slack.'}});
  }
};
