# Cultura Hub — Decisiones pendientes

Lo que quedó esperando una definición. Cada una dice **cómo funciona hoy**, para que
no decidir también sea una opción informada: si no se toca nada, queda lo de la
columna "hoy".

Última actualización: 14 de diciembre de 2026.

---

## 1. Eliminar un evento: ¿tiene que poder deshacerse?

**Hoy.** Eliminar un evento borra todas sus filas de asistencia y su puntaje. No hay
deshacer: si después se necesita, hay que volver a cargar las asistencias a mano, una
por persona.

**La alternativa.** Marcarlo como oculto en vez de borrarlo: sale del histórico y de
las métricas, pero las asistencias quedan guardadas y se puede revertir.

**Lo que cuesta.** Un campo nuevo en la tabla de Airtable, y que el Hub lo respete en
todas las vistas que hoy leen esas tablas.

**Para decidirlo.** ¿Alguna vez hizo falta recuperar algo borrado por error, o el
borrado siempre fue intencional?

---

## 2. Hardware Bonus: ¿el tope avisa o bloquea?

**Hoy.** Al asignárselo a alguien que ya usó los $500, el cartel lo dice fuerte
("ya usó $500 de $500: agotó el tope") pero **deja guardar**.

**La alternativa.** Impedir el guardado.

**Por qué quedó así.** Puede haber una excepción aprobada, y el resto del Hub avisa en
vez de impedir — cambiarlo acá rompería esa consistencia. Pero si el tope es una regla
dura de verdad, corresponde que lo sea también en el Hub.

**Lo que cuesta.** Poco: es el mismo cartel, rechazando el guardado.

---

## 3. Hardware Bonus: ¿la elegibilidad se pierde al ascender?

**Hoy.** Se cuenta el tiempo en el nivel **actual** (Thunder 12 meses, Storm 6), tal
como se pidió. Consecuencia: alguien que estuvo 2 años en Thunder, nunca pidió el
bonus y ascendió a Storm hace 3 meses figura como "todavía no cumple", aunque ya
calificaba antes de ascender.

**La alternativa.** Que una vez alcanzada, la elegibilidad no se pierda.

**Lo que cuesta.** Acotado, pero depende de que el historial de niveles esté completo
— ver el punto 7.

**Para decidirlo.** ¿Es un caso real en el equipo o una hipótesis?

---

## 4. Fichas duplicadas: ¿se unifican?

**Hoy.** Alejandra Mestayer tiene dos fichas (cambió de correo). El Hub las resuelve
bien —usa la vigente y avisa del duplicado con un chip en su card—, así que no hay
nada roto. Quedó explícitamente en "todavía no unifiquemos".

**La alternativa.** Unificarlas en Airtable, pasando a la ficha nueva lo que cuelga de
la vieja.

**Lo que cuesta.** Trabajo manual en Airtable, y perder la separación entre sus dos
etapas en BEON, que hoy se ve por separado.

**Para decidirlo.** Si aparecen más casos, conviene definir un criterio general en vez
de resolverlos uno por uno.

---

## 5. Vínculos reales entre registros: ¿cuándo?

**Hoy.** El Hub relaciona a las personas **por su nombre escrito**, no por su registro.
Este quarter se unificó el criterio de resolución, así que los síntomas conocidos están
cerrados. Pero la causa sigue ahí: cada ficha duplicada o cada nombre escrito distinto
es una recaída esperando.

**La alternativa.** Migrar a linked records de verdad.

**Lo que cuesta.** Es el trabajo más grande de la lista y no se ve en ninguna pantalla.

**Para decidirlo.** La señal para encararlo es que vuelva a aparecer un problema de
esta familia. Si pasa, conviene no tratarlo como un bug suelto.

---

## 6. Q1 2027: ¿cuáles de las cinco propuestas entran?

Del deck de resultados. No entran las cinco; la idea es elegir dos o tres.

| # | Propuesta | Esfuerzo |
|---|---|---|
| 1 | Correos automáticos del ciclo de vida | medio |
| 2 | Onboarding con responsable y vencimiento | bajo |
| 3 | Presupuesto con proyección y alertas | bajo |
| 4 | Informe de quarter automático | bajo |
| 5 | Vínculos reales entre registros (punto 5 de esta lista) | alto |

---

## 7. Recordatorios de Glassdoor: ¿se acota el bloque de atrasadas?

**Hoy.** El cron manda, de lunes a viernes, las reviews para pedir hoy y **todas** las
atrasadas pendientes. El primer mensaje puede venir largo: son todas las que vencieron
desde que el Hub existe y nunca se avisaron.

**La alternativa.** Mostrar sólo las de los últimos 30 días y resumir el resto en una
línea ("y 14 más de antes").

**Para decidirlo.** Hay que ver el primer mensaje real antes de elegir un corte. Quedó
pendiente de que llegue.

---

# Pendientes de carga de datos

No son decisiones: es trabajo en Airtable que el Hub no puede hacer solo.

- **Certificaciones sin nombre.** Varias figuran como "Certificación sin nombre
  cargado" en Certifications Sponsorship. Se completan desde el lápiz de la propia
  fila, sin abrir el formulario entero.

- **Cursos de Udemy sin nombre o sin link.** Desde que las filas de Udemy se
  estandarizaron, el dato que falta tiene nombre: la fila dice "Curso sin cargar" o
  "Sin link al curso" en vez de verse distinta sin explicar por qué. El nombre se
  carga desde la propia fila; el link, desde el lápiz. **Primer paso: abrir unas
  cuantas cards y ver cuán seguido aparece** — antes no se podía medir.

- **Fechas de cambio de nivel faltantes.** El Hardware Bonus necesita saber desde
  cuándo está cada persona en su nivel, y eso sólo existe para los cambios que pasaron
  por el Hub. Quienes llegaron a Thunder o Storm antes aparecen en el grupo "Sin fecha
  de cambio de nivel registrada". **Primer paso: abrir el modal y ver qué tamaño tiene
  ese grupo** — eso dice si se completa a mano o si conviene otra cosa.

- **Períodos que se superponen.** El Hub ahora avisa cuando dos períodos del mismo
  beneficio corren a la vez, pero no los corrige: cuál de las dos fechas está mal lo
  sabe quien la cargó. El caso que lo destapó es **Facundo Benielli en Clases de
  Inglés** —del 06/04/2021 al 26/08/2026 y del 04/06/2021 al 11/12/2021—, y tiene dos
  lecturas posibles que hay que resolver contra el histórico:
  - **Arrancó, dejó, volvió y volvió a dejar.** Entonces la baja del primer período
    está mal: tendría que ser anterior al 04/06/2021.
  - **Es un mismo registro cargado dos veces** con el día y el mes cruzados (06/04 y
    04/06 son los mismos números). Entonces sobra uno.

  **Primer paso: abrir unas cuantas cards de Clases de Inglés y ver cuántos avisos
  aparecen** — eso dice si es el caso de Facundo solo o un problema de carga más
  general.

---

# Ya decidido (para no volver a discutirlo)

- **Acceso al Hub cerrado por defecto.** Sin nivel explícito, no se entra. El TEM ve
  sólo Engineers; HR sigue viendo todo en Asistencia a Actividades.
- **El TEM ve sólo la asistencia de Engineers** en Asistencia a Actividades (y lo
  mismo en Off Sites, Get Together y Ambassador Week). Como no recibe los datos de
  Core Team, las cifras de Core Team en las métricas le muestran "—" en vez de un 0%
  que se leería como "no fue nadie".
- **Reingresos en Airtable:** el botón Reingreso deja la Fecha de egreso (es el
  registro de su paso anterior) y agrega la Fecha de reingreso. Para que la tabla
  Personas muestre quién está activo, se usa un campo **fórmula** `Estado` que combina
  las fechas con la misma regla que el Hub, en vez de que el Hub escriba un estado
  aparte que podría desincronizarse. La fórmula y su explicación están en
  `docs/airtable/`, y una prueba falla si la fórmula y la regla del Hub quedan
  desparejas. Si alguna vez se cambia, hay que volver a pegarla en Airtable.
- **Pluralsight / O'Reilly:** cada vez que se comparten las credenciales queda una
  asignación —eso no se toca, es el registro de qué pasó y cuándo—, pero el Hub las
  lee como **un acceso por persona**: la fecha que se muestra es la primera vez que
  se las compartieron y al lado dice cuántas veces se recompartieron. El costo se
  cobra una sola vez, porque es una licencia y no un pago por vez. El equipo sigue
  revisando la lista semanalmente.
- **Certificaciones:** se ven sólo en Certifications Sponsorship, no duplicadas en la
  lista de beneficios, y pesan contra el tope de capacitación. La fecha dice
  "Utilizado el", porque es un tope que se gasta por uso y no un período que corre.
- **Udemy:** todas las filas muestran lo mismo —nombre del curso, link y monto— y
  cuando falta alguno, lo dicen. El curso aparece una sola vez: de título dentro de
  un grupo, en su línea cuando la asignación va suelta.
- **El caso Core Team → Engineers:** quien vuelve con otro rol arranca de cero, pero
  toda la información de su etapa anterior se conserva y se muestra marcada.
