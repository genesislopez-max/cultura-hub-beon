# Campo `Estado` en la tabla Personas de Airtable

`Estado` es un campo **fórmula** de la tabla Personas. Dice si la persona está **Activo** o es **Ex BEONer**, con el mismo criterio que usa el Hub.

La fórmula está en [`formula-estado-personas.txt`](formula-estado-personas.txt). Se copia y se pega tal cual en Airtable. El archivo no lleva comentarios porque el editor de fórmulas de Airtable no los acepta.

## Por qué existe

Cuando alguien vuelve a BEON, el botón **Reingreso** de Ex BEONers carga la `Fecha de reingreso` y **deja la `Fecha de egreso`**. Lo hace a propósito: esa fecha es el registro de su paso anterior, y varias partes del Hub la usan para separar lo de esa etapa de lo de ahora (beneficios, Ambassador Week, eventos).

El Hub combina las dos fechas y sabe que la persona está activa. La tabla de Airtable no las combinaba: la fila seguía mostrando una fecha de egreso cargada, así que quien volvía seguía pareciendo ex BEONer. Pasaba a simple vista y también en cualquier vista filtrada por "sin fecha de egreso".

La fórmula hace esa combinación dentro de Airtable. No agrega ningún dato nuevo que se pueda desincronizar: sale de las mismas fechas que lee el Hub.

## La regla

Es la misma que `yaEgreso()` en `js/personas.js`:

- **Sin fecha de egreso**: activo.
- **Con fecha de egreso a futuro**: activo. Se va, pero todavía no se fue.
- **Con fecha de egreso cumplida**: es Ex BEONer, salvo que haya una **vuelta** ya cumplida. Una vuelta es una fecha de entrada posterior al egreso. Puede estar en `Fecha de reingreso` o, para cargas viejas, en `Fecha de ingreso` (hubo reingresos que se cargaron moviendo esa fecha).
- **Un reingreso a futuro** no reactiva a la persona hasta ese día. Ese día la fórmula pasa a "Activo" sola, sin que nadie toque nada.

## Si cambia la regla del Hub

`test/formula-estado-personas.test.js` **lee este mismo archivo .txt**, lo evalúa y lo compara con `yaEgreso()` en cientos de combinaciones de fechas. Si alguien cambia la regla del Hub sin cambiar la fórmula, o al revés, la prueba falla.

Cuando falle por un cambio legítimo, hay que hacer dos cosas:

1. Actualizar el `.txt`.
2. **Pegar la fórmula nueva en Airtable.** La prueba sólo puede verificar el archivo del repo, no lo que hay cargado en la base.

## Un detalle de Airtable

`TODAY()` usa la hora UTC. Para Argentina (UTC−3), un reingreso puede pasar a "Activo" hasta 3 horas antes de la medianoche local. Sólo afecta el día exacto del cambio.
