const PAG_SIZE=50;
// ─── El paso del canal de Q&A ────────────────────────────────────────────────
//
// Q&A no es un rol EN EMPRESA: quien entra de Q&A entra como Engineer y lleva
// "QA" en Rol técnico, que es un campo de texto libre y multivalor. Por eso se
// reconoce con tolerancia en vez de comparar contra una lista cerrada: en
// Airtable puede figurar como QA, Q&A, QA Engineer, Automation QA o Quality
// Assurance, y todas son la misma persona.
//
// No alcanza con buscar "qa" adentro del texto: "Kafka" lo contiene. Se mira
// la forma compacta para los que son sólo eso ("Q&A" → "qa"), y por palabra
// para los compuestos ("Automation QA").
function esRolTecnicoQA(rol){
  const base=String(rol||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const compacto=base.replace(/[^a-z0-9]/g,'');
  if(!compacto) return false;
  if(compacto==='qa') return true;
  if(base.includes('quality')) return true;
  return base.split(/[^a-z0-9]+/).includes('qa');
}
// El canal de Q&A en Slack, por ID y no por nombre: el nombre de un canal se
// puede cambiar y el ID no, así que el link sigue andando aunque lo renombren.
// El paso dice "el canal de Q&A" en palabras —un ID no le dice nada a quien
// hace el onboarding— y el ID va en el link, que abre el canal directo.
const SLACK_WORKSPACE='https://beonstudio.slack.com';
const CANAL_QA_ID='C0CLJAL7XRU';
function textoPasoCanalQA(){ return 'Agregar al canal de Q&A en Slack'; }
// Sólo arma el link si el ID tiene forma de ID de canal de Slack (C público,
// G privado, seguido de mayúsculas y dígitos). Lo que no tenga esa forma no
// llega a un href: mejor un paso sin link que un link roto.
function linkCanalSlack(idCanal){
  const id=String(idCanal||'').trim();
  return /^[CG][A-Z0-9]{6,}$/.test(id)?`${SLACK_WORKSPACE}/archives/${id}`:'';
}
function linkCanalQA(idCanal=CANAL_QA_ID){ return linkCanalSlack(idCanal); }
// El canal #Devs, para todo ingreso con perfil Engineer. Mismo criterio que el
// de Q&A: por ID, que no cambia si renombran el canal.
const CANAL_DEVS_ID='C02E05G1DLL';

// ─── CHECKLIST MAP ────────────────────────────────────────────────────────────
const ITEMS_INGRESO_MAP=[
  {t:'Agregar al doc de Rewards Program',                                                                                              e:'Pre-ingreso',    r:['todos'],         l:'https://docs.google.com/spreadsheets/d/1VzmvwzYDnBwEOfaai40kzZEbY_M311rpRI-YHndTOWc/edit?gid=304848196#gid=304848196'},
  // No se usan más.
  {t:'Registrar fecha de ingreso en Hub para bienvenida por #general',                                                                 e:'Pre-ingreso',    r:['todos'],         activo:false},
  {t:'Registrar aniversario en Hub (reminder automático)',                                                                              e:'Pre-ingreso',    r:['todos'],         activo:false},
  // Ya automático: sincronizarGlassdoor() (js/glassdoor.js) crea el reminder
  // solo, a partir de la Fecha de ingreso + 4 meses.
  {t:'Registrar 4 meses de ingreso para pedir review Glassdoor',                                                                       e:'Pre-ingreso',    r:['todos'],         activo:false},
  // No se usa más.
  {t:'Agendar cumpleaños en Hub (reminder automático)',                                                                                 e:'Pre-ingreso',    r:['todos'],         activo:false},
  {t:'Agendar cumpleaños en Google Calendar',                                                                                          e:'Pre-ingreso',    r:['todos']},
  {t:'Sumar a lista "Todos los BEONers" en Brevo',                                                                                     e:'Pre-ingreso',    r:['todos'],         l:'https://app.brevo.com/contact/list'},
  {t:'Sumar a lista latam / core team / brasil en Brevo',                                                                              e:'Pre-ingreso',    r:['todos'],         l:'https://app.brevo.com/contact/list'},
  {t:'Sumar a lista por país en Brevo',                                                                                                e:'Pre-ingreso',    r:['todos'],         l:'https://app.brevo.com/contact/list'},
  {t:'Sumar a la lista de mails del sheet accounting',                                                                                 e:'Pre-ingreso',    r:['todos'],         l:'https://docs.google.com/spreadsheets/d/1fjbGd0j52S8JHqB9YNYh2OzChwL3A5TzuK_YPIlFNTY/edit?gid=1841043249#gid=1841043249', activo:false},
  // No se usa más.
  {t:'Agregar a planilla de Beneficios — Engineers',                                                                                   e:'Pre-ingreso',    r:['Engineer','Ambos','todos'], l:'https://docs.google.com/spreadsheets/d/1On6cf5i41qnln4DCBbgXjMj23XJhr4xx0X7cnP4LTQ0/edit?gid=2125161103#gid=2125161103', activo:false},
  {t:'Agregar a planilla de Beneficios — Core Team',                                                                                   e:'Pre-ingreso',    r:['Core Team','Ambos'],       l:'https://docs.google.com/spreadsheets/d/1jJSbyxWeZ4IlVyxId-cLK39waQfprhQknEJ0HGxSojA/edit?gid=2125161103#gid=2125161103'},
  {t:'Enviar mensaje de presentación y pedido de info al nuevo BEONer (CC Culture Leader)',                                            e:'Primer día',     r:['todos'],         l:'https://www.notion.so/beon-tech/Ingreso-y-presentaci-n-2d8e4b56540b80cf9cfdf10e2af7cb85'},
  {t:'Enviar mensaje de bienvenida por #general',                                                                                      e:'Primer día',     r:['todos'],         l:'https://www.notion.so/beon-tech/Ingreso-y-presentaci-n-2d8e4b56540b80cf9cfdf10e2af7cb85'},
  {t:'Enviar mail de bienvenida nivel 1 Loyalty Program en Brevo',                                                                     e:'Primer día',     r:['todos'],         l:'https://www.notion.so/beon-tech/Mail-Bienvenida-Loyalty-Program-2d8e4b56540b800b93d1fdfe22566c67'},
  {t:'Pedirle a Julian Fuks agregar a coreteam@beon.tech',                                                                             e:'Primer día',     r:['Core Team','Ambos']},
  {t:'Agregar al Notion de Core Team',                                                                                                 e:'Primer día',     r:['Core Team','Ambos'], l:'https://www.notion.so/beon-tech/Core-Team-2ca8838de13e4cd38406066d73963f19'},
  {t:'Enviar 14 Lecciones Esenciales a la semana de ingresar',                                                                         e:'Primera semana', r:['Core Team','Ambos']},
  {t:'Revisar LinkedIn del BEONer — si no está actualizado, solicitar actualización por Slack y dejar registro en Trello',              e:'Primera semana', r:['Engineer','Ambos'], l:'https://www.notion.so/beon-tech/Cambio-de-empleo-en-LinkedIn-2d8e4b56540b80eb9d77d6c2b3d03c4f'},
  // Sólo para quien entra con rol técnico Q&A (soloQA). Va ÚLTIMO a propósito:
  // ItemsCompletados guarda posiciones, así que un paso en el medio correría
  // todo lo ya tildado. Último, aparecer o no sólo mueve su propia posición.
  {t:textoPasoCanalQA(),                                                                                                               e:'Primer día', r:['todos'], soloQA:true, l:linkCanalQA()||undefined},
  // Va después del de Q&A, que para quien no es Q&A queda oculto pero en su
  // lugar (ver getItemsMap): así esta posición es la misma sea o no Q&A.
  {t:'Agregar al canal #Devs en Slack',                                                                                                e:'Primer día', r:['Engineer','Ambos'], l:linkCanalSlack(CANAL_DEVS_ID)||undefined},
];
// Los "activo:false" se dejan en el array (no se borran) para no correr el
// índice de los que ya estaban guardados en ItemsCompletados de checklists
// existentes — mismo patrón que ya usa ITEMS_INGRESO_MAP más arriba.
const ITEMS_EGRESO_MAP=[
  // Ya lo dice el título de la tarjeta/etapa — no hace falta un paso aparte.
  {t:'Fecha de offboarding registrada',                   e:'Aviso dado', activo:false},
  {t:'Avisar a Billy',                                    e:'Aviso dado', l:'https://beonstudio.slack.com/team/U02P92EEQ2H'},
  {t:'Avisar a terapeutas',                               e:'Aviso dado'},
  {t:'Avisar a Viviana (portugués)',                      e:'Aviso dado'},
  {t:'Sacar del doc de Rewards Program',                  e:'En proceso', l:'https://docs.google.com/spreadsheets/d/1VzmvwzYDnBwEOfaai40kzZEbY_M311rpRI-YHndTOWc/edit?gid=304848196#gid=304848196'},
  // Ya automático: Cumpleaños/Aniversarios se calculan en vivo desde Personas
  // y excluyen a quien tiene Fecha de egreso — no hay nada que borrar a mano.
  {t:'Eliminar aniversario en Hub',                       e:'En proceso', activo:false},
  {t:'Eliminar cumpleaños en Hub',                        e:'En proceso', activo:false},
  {t:'Sacar cumpleaños del Calendar of Events',           e:'En proceso'},
  // Ya automático: la lista de Glassdoor (js/glassdoor.js) ahora excluye a
  // quien ya egresó, no queda pendiente para siempre.
  {t:'Eliminar reminder de review Glassdoor (si aplica)', e:'En proceso', activo:false},
  // No se usan más.
  {t:'Sacar de la lista de mails del sheet accounting',   e:'En proceso', activo:false},
  {t:'Eliminar de Brevo',                                 e:'En proceso', l:'https://app.brevo.com/contact/list'},
  {t:'Eliminar del Hall of Fame',                         e:'En proceso', l:'https://internal.beon.tech/loyalty-program/hall-of-fame'},
  {t:'Completar sheet métricas offboarding',              e:'En proceso', activo:false},
  {t:'Sacar de AI Tools',                                 e:'En proceso', activo:false},
  {t:'Eliminar de la planilla de Beneficios',             e:'En proceso', activo:false},
];
const ETAPAS_INGRESO=['Pre-ingreso','Primer día','Primera semana','Onboarding completo'];
const ETAPAS_EGRESO=['Aviso dado','En proceso','Offboarding completo'];

// `esQA` decide si entra el paso del canal de Q&A. Va como parámetro y no se
// resuelve acá adentro porque constants.js no conoce el cache de Personas: lo
// resuelve quien llama, con esQADeChecklist() en js/ingresos-egresos.js.
//
// IMPORTANTE: todos los lugares que miran la MISMA tarjeta tienen que pasar el
// mismo valor. ItemsCompletados guarda posiciones, así que si la tarjeta del
// kanban contara con el paso y el modal sin él, los tildes se correrían de
// lugar entre una vista y la otra.
//
// El paso de Q&A, para quien no es Q&A, no se saca: queda en su lugar como
// inactivo (oculto y fuera del progreso). Si se sacara, todo lo que viene
// después —el paso de #Devs— cambiaría de posición según la persona fuera o no
// Q&A, y si le cambiaran el Role los tildes se correrían.
function getItemsMap(tipo,rol,esQA){
  if(tipo==='Egreso') return ITEMS_EGRESO_MAP;
  const seen=new Set(), items=[];
  for(const it of ITEMS_INGRESO_MAP){
    const aplica=it.r.includes('todos')||it.r.includes(rol);
    if(!aplica||seen.has(it.t)) continue;
    seen.add(it.t);
    items.push(it.soloQA&&!esQA?{...it,activo:false}:it);
  }
  return items;
}
function getItems(tipo,rol,esQA){return getItemsMap(tipo,rol,esQA).map(it=>it.t);}

// Posiciones (dentro del array que devuelve getItemsMap) de los ítems vigentes.
// Los ítems dados de baja (activo:false) se dejan en el array para no correr el
// índice de los que ya estaban guardados en ItemsCompletados — simplemente se
// excluyen de lo que se muestra y de lo que cuenta para el progreso.
function getActiveIndexes(tipo,rol,esQA){
  return getItemsMap(tipo,rol,esQA).reduce((a,it,idx)=>{if(it.activo!==false)a.push(idx);return a;},[]);
}
function contarProgreso(tipo,rol,chk,esQA){
  const idxs=getActiveIndexes(tipo,rol,esQA);
  const comp=idxs.filter(i=>chk&&chk[i]).length;
  return {comp,total:idxs.length,pct:idxs.length?Math.round(comp/idxs.length*100):0};
}

function calcularEtapa(tipo,rol,chk,fechaIngreso,esQA){
  const items=getItemsMap(tipo,rol,esQA);
  const etapas=tipo==='Egreso'?ETAPAS_EGRESO:ETAPAS_INGRESO;
  if(tipo==='Ingreso'&&fechaIngreso){
    const dias=Math.floor((new Date()-new Date(fechaIngreso+'T12:00:00'))/86400000);
    if(dias>=14) return 'Onboarding completo';
  }
  for(let i=0;i<etapas.length-1;i++){
    const idxs=items.reduce((a,it,idx)=>{if(it.e===etapas[i]&&it.activo!==false)a.push(idx);return a;},[]);
    if(!idxs.length) continue;
    if(!idxs.every(idx=>chk[idx])) return etapas[i];
  }
  return etapas[etapas.length-1];
}
const AVS=['av-blue','av-purple','av-pink','av-green','av-amber'];
const COL_ID_INGRESO={
  'Pre-ingreso':        'cards-Pre-ingreso',
  'Primer día':         'cards-Primer-día',
  'Primera semana':     'cards-Primera-semana',
  'Onboarding completo':'cards-Onboarding-completo',
};
const COL_CNT_INGRESO={
  'Pre-ingreso':        'kc-Pre-ingreso',
  'Primer día':         'kc-Primer-día',
  'Primera semana':     'kc-Primera-semana',
  'Onboarding completo':'kc-Onboarding-completo',
};
const COL_ID_EGRESO={
  'Aviso dado':          'cards-Aviso-dado',
  'En proceso':          'cards-En-proceso',
  'Offboarding completo':'cards-Offboarding-completo',
};
const COL_CNT_EGRESO={
  'Aviso dado':          'kc-Aviso-dado',
  'En proceso':          'kc-En-proceso',
  'Offboarding completo':'kc-Offboarding-completo',
};
const rolColor={Engineer:'badge-blue',TEM:'badge-purple',Manager:'badge-amber',Lead:'badge-green','Core Team':'badge-purple',Otro:'badge-gray',Supervisor:'badge-amber',COO:'badge-amber',Founder:'badge-amber'};
// Roles que pertenecen a Core Team — usado en Personas y Cumpleaños para
// clasificar a alguien en un grupo u otro.
const CORE_TEAM_ROLES=new Set(['Core Team','Supervisor','TEM','Lead','Manager','COO','Founder']);
// Roles que califican como líder/manager de alguien — usado para poblar el
// selector de "Filtrar por TEM": no se limita al rol "TEM" en sí, porque
// Core Team puede reportarle a un Lead, Manager, Supervisor, COO o Founder.
const LIDER_ROLES=new Set(['TEM','Manager','Lead','Supervisor','COO','Founder']);
const NIVELES=['Spark','Ray','Lightning','Thunder','Storm'];
const nivelEmoji={Spark:'⚡',Ray:'☀️',Lightning:'🌩',Thunder:'🌪',Storm:'🌊'};
const NIVEL_ICONS={Spark:'ti-sparkles',Ray:'ti-sun',Lightning:'ti-bolt',Thunder:'ti-wind',Storm:'ti-cloud-storm'};
const LOYALTY_ORDER=['Spark','Ray','Lightning','Thunder','Storm'];
const AW_RULES={
  Spark:  {asistenciasConVuelo:1, limitadoConVuelo:true},
  Ray:    {asistenciasConVuelo:1, limitadoConVuelo:true},
  Lightning:{asistenciasConVuelo:1, limitadoConVuelo:true},
  Thunder:{asistenciasConVuelo:2, limitadoConVuelo:true},
  Storm:  {asistenciasConVuelo:Infinity, limitadoConVuelo:false},
};
const ADD=['ingresos','egresos','engineers','coreteam','reviews','proyectos','tareas','checklist','beneficios','beneficios-asignados','ambassadors','offsites','gettogether','actividades'];
const ADD_FULL_SECTIONS=['ingresos'];
const LABELS={ingresos:'Nuevo ingreso',egresos:'Nuevo offboarding',engineers:'Nueva persona',coreteam:'Nueva persona',reviews:'Nuevo reminder',proyectos:'Nuevo proyecto',tareas:'Nueva tarea',checklist:'Nuevo checklist',beneficios:'Nuevo beneficio','beneficios-asignados':'Asignar beneficio',ambassadors:'Registrar asistencia AW',offsites:'Registrar Off Site',gettogether:'Registrar Get Together',actividades:'Registrar actividad'};
const TITLES={inicio:'Inicio',engineers:'Engineers & Tech',coreteam:'Core Team',cumpleanos:'Cumpleaños',aniversarios:'Aniversarios',ingresos:'Ingresos — Kanban',egresos:'Offboarding — Kanban',reviews:'Glassdoor Reviews',proyectos:'Proyectos',tareas:'Tareas',exbeoners:'Ex BEONers',checklist:'Checklist Ingreso / Egreso',beneficios:'Beneficios',ambassadors:'Ambassador Week',offsites:'Off Sites',gettogether:'Get Together',actividades:'Asistencia a Actividades',eventoshist:'Eventos'};
// Texto del "eyebrow" arriba del título en el topbar: dice en qué parte del
// Hub estás parada. Lo tienen TODAS las secciones.
//
// Antes lo mostraban nueve de dieciocho, así que al navegar el encabezado
// cambiaba de alto y el contenido saltaba — y en la mitad de las secciones no
// había forma de ubicarse si entrabas por un link directo.
//
// No es el nombre del grupo del menú: es a qué área pertenece la sección. Por
// eso Beneficios dice "People Ops" y no "Beneficios", que repetiría el título.
const EYEBROWS={
  inicio:'Panel del equipo',
  engineers:'Directorio del equipo',coreteam:'Directorio del equipo',
  cumpleanos:'People Ops',aniversarios:'People Ops',reviews:'People Ops',
  eventoshist:'People Ops',beneficios:'People Ops',
  gettogether:'Comunidad BEON',offsites:'Comunidad BEON',
  ambassadors:'Comunidad BEON',actividades:'Comunidad BEON',
  ingresos:'Onboarding',egresos:'Offboarding',
  exbeoners:'Histórico del equipo',
  proyectos:'Gestión',tareas:'Gestión',checklist:'Gestión',
};
// Si algún día se agrega una sección y nadie le pone eyebrow, cae en el nombre
// de su grupo del menú en vez de quedarse sin ninguno: así el encabezado
// mantiene su alto y nunca vuelve a saltar.
const EYEBROW_POR_GRUPO={principal:'Panel del equipo',eventos:'People Ops',gestion:'Gestión',beneficios:'People Ops'};
// Grupo del menú lateral (dropdown) al que pertenece cada sección — usado
// para expandir el grupo automáticamente si showSection() navega a una
// sección que está dentro de un grupo colapsado.
const SECCION_GRUPO={inicio:'principal',engineers:'principal',coreteam:'principal',cumpleanos:'eventos',aniversarios:'eventos',ingresos:'gestion',egresos:'gestion',exbeoners:'gestion',reviews:'gestion',proyectos:'gestion',tareas:'gestion',eventoshist:'gestion',beneficios:'beneficios',ambassadors:'beneficios',offsites:'beneficios',gettogether:'beneficios',actividades:'beneficios'};
// Secciones con acceso restringido por rol — el bloqueo real ya pasa en el
// servidor (api/airtable.js); esto es solo para ocultar la navegación del
// lado del cliente. Una sección que no aparece acá no tiene restricción
// (la ve cualquier rol). Ver js/nav.js: aplicarRestriccionesDeAcceso()/showSection().
// Ojo: es una lista BLANCA por sección, y lo que no figura acá lo ve todo el
// mundo. Por eso 'actividades' y 'eventoshist' tienen entrada aunque no estén
// restringidas para casi nadie: sin ella, quedarían abiertas también para los
// roles que no deben verlas.
//
// El TEM acompaña a los devs: ve Inicio, Engineers & Tech, Cumpleaños,
// Aniversarios, Ex BEONers y todo el grupo Beneficios del menú (Beneficios,
// Ambassador Week, Off Sites, Get Together y Asistencia a Actividades), pero
// siempre solo lo de Engineers — eso lo acota el servidor por grupo, no este
// mapa (ver api/_lib/roles.js y api/airtable.js). Nada más.
// Niveles del campo "Acceso" de Personas, que decide quién entra al Hub y qué
// ve. El servidor los reconoce sin importar mayúsculas ni espacios (ver
// NIVELES_ACCESO en api/_lib/roles.js); esta lista es la que se ofrece al
// cargarlos, con una línea que explica qué da cada uno — sin eso hay que
// acordarse de memoria qué implica "manager".
//
// OJO: la etiqueta tiene que coincidir con la opción del Single Select de
// Airtable. Los pedidos del Hub van con typecast, así que un valor que no
// matchee no falla: crea una opción nueva al lado de la buena. Por eso, cuando
// el valor ya existe en la base se usa el de la base (ver opcionesAccesoHub).
const NIVELES_ACCESO_HUB=[
  {valor:'Full',      detalle:'todo el Hub, y es el único que concede accesos'},
  {valor:'HR',        detalle:'Core Team, sin métricas de beneficios'},
  {valor:'TEM',       detalle:'solo Engineers'},
  {valor:'Manager',   detalle:'los dos grupos, sin métricas de beneficios'},
  {valor:'equipo',    detalle:'lectura amplia, sin Ingresos/Egresos'},
  {valor:'No access', detalle:'no entra al Hub'},
];

const SECCION_ROLES_PERMITIDOS={
  ingresos:new Set(['full','hr']),
  egresos:new Set(['full','hr']),
  // Histórico de gente que ya no está. People Ops, HR y los TEMs, que
  // necesitan consultar el paso por BEON de quienes tuvieron a cargo. El resto
  // del equipo no lo ve.
  //
  // La lista incluye a todo el mundo, Core Team incluido, pero eso no le abre
  // los beneficios al TEM: esos los acota el servidor por grupo
  // (api/_lib/roles.js), así que al abrir la card de un ex BEONer de Core Team
  // no le llega ninguna asignación.
  exbeoners:new Set(['full','hr','tem']),
  reviews:new Set(['full']), // Glassdoor
  cumpleanos:new Set(['full','tem','equipo']),
  aniversarios:new Set(['full','tem','equipo']),
  proyectos:new Set(['full','equipo']),
  tareas:new Set(['full','equipo']),
  ambassadors:new Set(['full','tem','manager','equipo']), // HR no ve Ambassador Week
  offsites:new Set(['full','tem','manager','equipo']), // HR no ve Off Sites
  gettogether:new Set(['full','tem','manager','equipo']), // HR no ve Get Together
  actividades:new Set(['full','tem','hr','manager','equipo']),
  eventoshist:new Set(['full','hr','manager','equipo']),
  coreteam:new Set(['full','hr','manager','equipo']), // TEM no ve la pestaña Core Team
};
// Un proyecto tiene dos estados: Activo e Inactivo. "De Baja" era un tercero
// que significaba exactamente lo mismo que Inactivo, así que ya no se ofrece
// al cargar ni al editar — pero se sigue reconociendo al LEER, para que los
// registros que todavía lo tengan en Airtable se muestren y se filtren bien
// en vez de pasar por activos. Se puede borrar del Single Select de Airtable
// una vez que no quede ninguno con ese valor.
const PROYECTO_ESTADOS=['Activo','Inactivo'];
const PROYECTO_ESTADOS_INACTIVOS=new Set(['De Baja','Inactivo']);
function normalizarEstadoProyecto(estado){
  return PROYECTO_ESTADOS_INACTIVOS.has((estado||'').trim())?'Inactivo':'Activo';
}
function proyectoVigente(r){ return normalizarEstadoProyecto(r?.fields?.Estado)==='Activo'; }

// ─── CATÁLOGO DE ROLE Y TECH STACK ───────────────────────────────────────────
// Definido por People. Role es una lista cerrada: el formulario solo ofrece
// estos. Tech Stack arranca de esta lista pero admite sumar uno nuevo.
// Van en el orden en que los pasó People (los más comunes primero), que es
// como se muestran en el formulario.
//
// Si se agrega un rol, sumarlo acá Y como opción de la columna "Role" en
// Airtable: el Hub no puede leer las opciones de una columna de selección.
const ROLES_CATALOGO=[
  'Full Stack Engineer', 'Backend Engineer', 'QA Engineer', 'Frontend Engineer',
  'Data Analyst', 'DevOps Engineer', 'QA Automation', 'Data Engineer',
  'Mobile Engineer', 'QA Manual', 'AI Engineer', 'Product Manager',
  'Cybersecurity Engineer', 'Data Scientist', 'Implementation Specialist',
  'Project Manager', 'Technical Onboarding Coordinator', 'Technical Support Engineer',
];
const TECH_STACK_CATALOGO=[
  'React', 'Node.js', 'Python', 'JavaScript', '.NET', 'TypeScript', 'Ruby on Rails',
  'Angular', 'AWS', 'Express', 'Golang', 'Java', 'PHP', 'SQL', 'AI Agents', 'MongoDB',
  'React Native', 'Test Automation', 'Next.js', 'Vue.js', 'Azure', 'C#', 'CI/CD',
  'Docker', 'iOS', 'Kotlin', 'Laravel', 'Swift', 'Android Testing', 'API Testing',
  'Cypress', 'Django', 'FastAPI', 'GCP', 'iOS Testing', 'Kubernetes', 'Mobile Testing',
  'PostgreSQL', 'Redis', 'Tailwind CSS', 'Vector Databases', 'Web Testing', 'AI Tools',
  'AWS Lambda', 'AWS SQS', 'BigQuery', 'C++', 'Claude', 'CSS', 'DevOps', 'E2E Testing',
  'Firebase', 'GitLab', 'Jest', 'Kafka', 'Machine Learning', 'Manual Testing', 'MySQL',
  'NestJS', 'Playwright', 'Postman', 'Power BI', 'Redux', 'Regression Testing',
  'REST API', 'Ruby', 'Selenium', 'Spring Boot', 'SQL Server', 'Unit Testing', 'VoIP',
  'Agile', 'Airflow', 'Android', 'Appium', 'ASP.NET', 'AWS Athena', 'AWS Redshift',
  'AWS S3', 'AWS SNS', 'Axios', 'Azure Cosmos DB', 'Braintrust', 'BrightScript',
  'Charles Proxy', 'Cloud Monitoring', 'CrewAI', 'Data Modeling', 'Databricks',
  'Datadog', 'DBeaver', 'Docker Compose', 'Drupal', 'Elixir', 'Ember.js',
  'Entity Framework', 'ETL', 'Figma', 'Flutter', 'GraphQL', 'HashiCorp Vault', 'Helm',
  'Hibernate', 'HTML', 'Jenkins', 'jQuery', 'LangChain', 'Langfuse', 'LLM Fine-Tuning',
  'LLM Guardrails & Output Validation', 'LLM Integration',
  'LLM Tracing & Observability', 'Looker', 'Mobile AI', 'MUI', 'Multimodal AI', 'Neo4j',
  'Oracle', 'Pandas', 'Pytest', 'Qdrant', 'R', 'RAG', 'React Query', 'Sidekiq',
  'Snowflake', 'Solidity', 'Spark', 'SQLite', 'Tableau', 'Terraform', 'Test Planning',
  'Testing Library', 'TestNG', 'TestRail', 'Vercel AI SDK', 'WebdriverIO', 'WordPress',
  'Zustand',
];
