# 03 · Pantallas

Navegación inferior fija con 5 pestañas: **Mes · Banco · Atrasos · Histórico · Ajustes** (cada una mide al menos 44 px de alto). Rutas: `/mes` (elige el mes, ver abajo), `/mes/:ym`, `/mes/:ym/pdf` (hoja imprimible del mes, abierto o cerrado, sin la barra de pestañas), `/banco`, `/atrasos`, `/historico`, `/ajustes` (admite `?recurrente=<id>` para abrir ese recurrente), `/login`. La raíz redirige a `/mes`.

**Qué mes abre la pestaña Mes** (`/mes`): el último mes que se estuviera viendo en ella desde que se abrió la app; si aún no se ha visto ninguno, **el mes abierto más tardío** (sin cerrar), aunque sea futuro. P. ej., el 27/12/2026 con diciembre, enero y febrero abiertos, sale febrero de 2027. Si no hay ningún mes abierto, el actual. El último mes visto no se guarda: al recargar o volver a abrir la app se empieza otra vez por el más tardío.

Paleta semántica (variables CSS), con modo claro y oscuro según el sistema:
- `--previsto` naranja (#f59e0b), `--cobrado` verde (#16a34a), `--extra` rojo (#dc2626), `--ok` verde suave y `--ingreso` verde para los importes negativos.
- `--interno` azul (#2563eb), `--hucha` lila (#a855f7), `--grupo` azul (#3b82f6, grupos de pagos) y `--primero` amarillo (#eab308).

## Login
Email + contraseña y botón "Entrar". No hay registro: el usuario se crea en el panel de Supabase. Si falla: "Email o contraseña incorrectos".

## Primera vez (no hay categorías)
Pantalla de bienvenida con dos botones: **"Cargar mi configuración del Excel"** (usa `docs/reference/seed.js`) o "Empezar vacío".

## Mes (`/mes/202612`)
Cabecera: `+  ‹  diciembre 2026  ›  ⚙`: flechas para mes anterior y siguiente, un botón ⚙ con los ajustes del mes y, a la izquierda, un botón **«+» / «−»** (solo con el mes abierto). Si hay algo desplegado (una categoría, una superhucha o un grupo de pagos) muestra «−» y lo oculta todo; si no, muestra «+» y lo despliega todo, también las superhuchas y los grupos de dentro de cada categoría. Después se puede seguir abriendo o cerrando cada fila a mano.

Bajo el ⚙ hay un botón **✓ «Validar pagos»** para repasar el mes con el extracto del banco. Se puede usar **en cualquier momento**, también con el mes cerrado. Abre una lista con **todos** los pagos del mes, del más antiguo al más reciente (por fecha y, el mismo día, por orden de alta), con los **previstos al final** (entre ellos, con el mismo orden), y "Quedan N por validar". Cada pago sale suelto (sin grupos de pagos) con sus colores (punto de estado, lila si es hucha, "1.º", 🚩 y 🔗), el concepto, la fecha, el nombre de su **categoría** y el importe. Las huchas de una misma **superhucha** salen como **un único pago**, igual que en el Mes y en Banco: una línea lila con el alias, "N huchas", la suma (p. ej. *«Gaticos · 4 huchas · 51,00 €»*), el punto de la superhucha, la fecha más reciente de sus huchas y sus categorías (sin repetir, separadas por comas, aunque sean de categorías distintas). Se ordena por esa fecha y, si le queda alguna hucha prevista, va con los previstos. Su ✓ la quita entera y el aviso lleva el alias y la suma (*«Gaticos» (51,00 €) validado.*). El botón **✓** (44 px) lo quita de la lista; "Deshacer" devuelve el último; al lado sale el concepto y el importe del último validado (*«Lisboa» (150,00 €) validado.*). **Las validaciones no se guardan** (ni en la base de datos ni en el navegador): cada vez que se abre «Validar» se empieza de cero, con todos los pagos. Desde aquí no se editan ni se borran pagos. Validar no cambia ningún cálculo ni la pantalla Banco.

**Si el mes no existe:** tarjeta "Este mes aún no está abierto" con una vista previa del arrastre del mes anterior, el número de recurrentes, los abonos de deudas que entran como previstos (número e importe, si hay alguno; spec 07 §5) y el total esperado. Botón **"Abrir diciembre 2026"**.

**Si existe:**
1. **Tarjeta resumen**
   - Arriba, en grande: **Resto** (verde o rojo). Debajo: "Base 2.393,00 € · Arrastre +134,38 €".
   - Tabla Real / Esperado / % para Fijos, Opcionales y Ahorro, con colores según la spec 01 §3.
   - Pie: "A tu cuenta principal: 1.535 €", "Previsto sin cobrar: X €", "Disponible sin previstos: Y €" y "Disponible sin presupuestar: Z €" (spec 01 §3).
   - Si el arrastre no coincide con el resto actual del mes anterior: aviso con un botón "Actualizar arrastre".
2. **Secciones Fijos y Opcionales**, con una fila por categoría:
   - nombre, chip de bolsa si tiene `pool` y **total** a la derecha;
   - barra: parte gastada sólida, parte "remaining" rayada en naranja y, si se pasa de la previsión (haya EXTRA o lo cubra la bolsa), la barra en rojo;
   - texto pequeño: "gastado X · quedan Y previstos", **"EXTRA +Z"** en rojo, o "**se pasa X** (lo cubre la bolsa)" con "se pasa X" en rojo.
   - Al tocar la fila se despliega: el campo presupuesto previsto (`prevision`, editable), el original (**solo lectura**: se cambia en Ajustes › Categorías), la lista de movimientos y los botones "+ Añadir aquí", "Reordenar" (si hay dos pagos o más) y "Agrupar" (si hay dos pagos sueltos o más). "Reordenar" muestra flechas ↑ ↓ de 44 px en cada pago (una superhucha o un grupo de pagos se mueve entero) y "Guardar orden" / "Cancelar". El orden vale solo para ese mes; los pagos nuevos salen al final de su categoría.
   - Al final de la lista, **"+ Categoría solo para este mes"** (no en meses cerrados): nombre, presupuesto y grupo (Opcionales por defecto). Su fila lleva el chip "solo este mes" y, al desplegarla, un botón **"Editar categoría"** (nombre, presupuesto y grupo; si cambia el presupuesto, el original y el previsto pasan a ese importe) con "Borrar" si no tiene movimientos.
3. **Movimiento en lista:** punto de color (naranja = previsto, verde = cobrado, azul = interno), concepto, fecha e importe (los negativos en verde con "+"). Una 🚩 marca el que es el marcador del banco y una etiqueta amarilla "1.º" el primer gasto imputado del mes.
   - Las **huchas** (movimientos de un recurrente con cuotas) se pintan en **lila** (borde izquierdo y fondo suave). El punto sigue indicando el estado. Bajo el concepto, en gris y pequeño, el **saldo** de su hucha hasta ese mes (spec 01 §7): *"Llevas 54,00 €"*, tanto si es suelta como si está dentro de una superhucha. Sale también en los meses cerrados; si la hucha no tiene saldo (aplazada o paga una deuda), no sale nada.
   - Las huchas de una misma **superhucha** se agrupan en una sola línea lila con el alias, el número de huchas, la suma y un punto (previsto si queda alguna prevista, interno si todas son internas, cobrado en otro caso). Al tocarla se despliegan las huchas, cada una editable. Si le queda alguna prevista (y el mes no está cerrado), a la derecha hay un botón **"Pagar"**: muestra el desglose, el total y la fecha (hoy, salvo que el mes ya haya pasado) y pasa todas las previstas a **Interno** o a **Cobrado** de una vez.
     - **Una hucha de una superhucha solo se paga desde la raíz** ("Pagar" aquí o "Cobrado" en Banco). En su formulario, si está prevista, el estado no se puede cambiar (solo sale "Previsto") y no sale "Ya se ha cobrado"; si ya está pagada, solo puede volver a **Previsto** (para deshacer). Bajo el estado: *"Es de la superhucha «Gaticos»: se paga entera desde su línea («Pagar» en el Mes o «Cobrado» en Banco)."* El resto (importe, concepto, fecha…) se sigue editando. Las huchas sueltas (sin superhucha) no cambian.
     - Bajo el alias, en gris y pequeño, el **saldo** de la superhucha hasta ese mes (spec 01 §7): *"Llevas 69,00 €"*. Sale también en los meses cerrados. Si la superhucha no tiene saldo (todas sus huchas son aplazadas o pagan una deuda), no sale nada. El saldo (de la superhucha o de cada hucha) no sale en Banco, en «Validar pagos» ni en el PDF.
   - **Grupos de pagos** (`movements.pay_group`, migración 0009): varios pagos de la misma categoría se ven en una sola línea **azul** con el nombre del grupo, "N pagos", la suma y un punto (mismo criterio que la superhucha). Al tocarla se despliegan los pagos, cada uno editable. Es solo visual: no cambia importes, estados ni cálculos, y en **Banco** cada pago sigue saliendo por separado.
     - "Agrupar" abre un formulario con los pagos sueltos de la categoría (no las huchas de una superhucha ni los de otro grupo) como casillas, el nombre (se propone "Concepto A + Concepto B" con los marcados y se puede cambiar; obligatorio, máximo 60 caracteres, distinto de los otros grupos de la categoría) y el total. Hacen falta al menos dos pagos.
     - La línea del grupo lleva un botón **"Editar"** (no en meses cerrados): el mismo formulario con sus pagos marcados, para renombrar, añadir o quitar pagos, y **"Desagrupar"**.
     - Un pago nuevo nace suelto. Si un pago cambia de categoría, sale del grupo. Un grupo que se queda con un solo pago se ve como pago suelto. La superhucha manda: una hucha de una superhucha nunca va en un grupo de pagos.
4. **Botón flotante "+"**: abre el formulario de movimiento.

**Formulario de movimiento** (modal):
- Importe (`inputmode="decimal"`, con foco automático) e interruptor Gasto/Ingreso. Al escribir, si el importe pasa a negativo se activa "Ingreso", y si vuelve a un número positivo se activa "Gasto". Si se elige "Gasto" a mano con un "-" escrito, se quita el "-". El interruptor decide el signo que se guarda.
- Concepto, con autocompletado a partir de los conceptos usados antes.
- Categoría (desplegable agrupado Fijos/Opcionales; recuerda la última usada).
- Fecha: hoy si cae dentro del mes o si el mes aún no ha empezado; en un mes ya pasado, el día 1.
  - **Mes abierto por adelantado** (p. ej. enero, abierto el 24 de diciembre): se pueden apuntar en él pagos con fecha desde el día 1 del mes actual (01/12) hasta el último del mes (31/01). El pago cuenta en enero, tenga la fecha que tenga. Al elegir "Previsto", si la fecha es la de hoy, pasa al día 1 del mes. Fuera de ese rango: *"La fecha debe ir del 01/12/2026 al 31/01/2027."*.
  - Cuando el mes ya ha empezado, los pagos nuevos solo admiten fechas del mes, pero los ya guardados con fecha anterior la conservan y se pueden editar.
  - Donde solo sale el día (vista de PC y PDF), un pago con fecha de otro mes lleva también el mes: "24/12".
- Estado: segmentado Cobrado (por defecto) / Previsto / Interno. Interno = no pasa por el banco (ajustes como el ingreso ficticio de −10 € que pasa un gasto al mes siguiente, o huchas internas): cuenta como gastado igual que cobrado, pero no sale en la pantalla Banco.
- Al editar, además: Borrar (con confirmación), "Marcar como último revisado en el banco", "Marcar como primer gasto del mes" (o quitar la marca) y, si está previsto, "Ya se ha cobrado" (pasa a cobrado y permite corregir el importe; no sale en una hucha de una superhucha, que se paga desde la raíz).
- **Arrastrar al próximo mes:** al editar un pago o ingreso **previsto**, si el mes siguiente ya está abierto (y ninguno de los dos está cerrado), sale el botón *"Arrastrar a enero 2027 →"*. Pide confirmación diciendo a dónde va, porque no se puede deshacer, y mueve el previsto guardado (no lo que se haya escrito sin guardar):
  - Desaparece del mes actual y pasa al siguiente con fecha del día 1, al final de su categoría y sin grupo de pagos. Sigue previsto, con el mismo importe y los mismos enlaces (recurrente, hucha y abono).
  - Va a la **misma categoría**. Si no existe en el mes siguiente (era solo de este mes, o está inactiva y sin datos), va a la que se llame igual y, si no la hay, a **Ajustes**.
  - El concepto se conserva con *"Mes pasado"* al final ("Netflix Mes pasado"); si ya lo lleva, no se repite.
  - Si era el primer gasto del mes, la marca se quita. El arrastre del mes siguiente no cambia solo: sale el aviso de siempre para actualizarlo.
  - Un gasto pagado por otra persona se lleva sus partes y su grupo (los abonos de esas partes cambian de mes); si alguna ya está pagada, hay que deshacer antes «Me lo ha pagado». El abono pendiente de una deuda no cambia de mes en Atrasos (como en la spec 07 §11).
- **Fecha al cobrar:** cuando un previsto pasa a cobrado (desde el formulario, "Ya se ha cobrado", "Cobrado" en Banco, "Pagar" de una superhucha o "Pagado" en Atrasos), su fecha pasa a la de **hoy** si hoy cae en el mes del movimiento o antes (un previsto de enero cobrado el 24 de diciembre). Si su mes ya ha pasado, se queda la que tenía.
- Si el movimiento es de un abono y se cobra por menos de lo planificado (aquí o en Banco), se abre el diálogo Replanificar de la spec 07 §6.
- **"Lo pagué por otra persona"** (spec 07 §8): casilla en los gastos que no son cuota de hucha ni abono, con "Quién" (deudas "me deben"; las saldadas se reabren; "+ Nueva persona…" la crea en Atrasos con total 0) y "Su parte" (por defecto, el gasto entero). Con "+ Añadir otra persona" el gasto se reparte entre varias personas (una fila por persona, "Tu parte" con lo que queda; spec 07 §8.6). Crea una compensación interna de −parte en la misma categoría, en un grupo azul con el gasto ("Cena · Carlos"), y suma la parte a la deuda. La compensación sale con 🔗 y al tocarla se abre el gasto. Desmarcar la casilla avisa de que al guardar se quita el enlace; borrar el gasto avisa de que también se quita la parte de lo que te debe.

**Ajustes del mes (⚙):** base, ahorro y arrastre editables, "Recalcular arrastre", "Cerrar mes" (solo lectura, reversible) y "Borrar mes" (con doble confirmación). Hay además un botón **"PDF"**, con el mes abierto o cerrado, que abre la hoja imprimible del mes (ver la sección siguiente).

### Mes en pantallas anchas (≥ 1024 px)
Imita la hoja del Excel: una cabecera con el resumen en bloques y, debajo, una tarjeta por categoría con todos sus pagos a la vista. **No hay que desplegar nada.** Por debajo de 1024 px el Mes se queda exactamente como arriba. Solo cambia la maqueta: los cálculos son los mismos y salen de `domain/`.

**Cabecera tipo Excel.** Cinco bloques en una fila, cada uno con su color de fondo suave y una franja arriba (en claro y en oscuro):
1. **Base** (azul): la base en grande, "Arrastre +134,38" y **Caixa** (lo que va a la cuenta principal) en grande.
2. **Fijos** (verde): título con el % sobre la base y, debajo, cada categoría fija con su total, en el orden del Mes (las del mes también). El nombre completo, que puede ocupar dos líneas.
3. **Ahorro** (rosa): título con el %, el ahorro real en grande, "Previsto sin cobrar" (en naranja), "Disponible sin previstos" y "Disponible sin presupuestar".
4. **Opcionales** (dorado): igual que Fijos, con las opcionales.
5. **Resumen** (turquesa): tabla Esperado / Real de Fijos, Opcionales y Ahorro, con el real resaltado en verde o en rojo (spec 01 §3), y **Resto** en grande (verde o rojo).

El aviso "Actualizar arrastre" sale debajo de la cabecera, a todo el ancho. Debajo, una **leyenda** de los colores: Cobrado, Previsto e Interno (fondo de la celda), Hucha (línea lila) y 1.º del mes (borde amarillo de la celda).

**Rejilla de categorías.** Título "Fijos" con "real de esperado" y el botón **"+ Categoría solo para este mes"** (no en meses cerrados), que la crea en ese grupo; debajo, una fila con **todas** las categorías fijas. Debajo, "Opcionales" y una fila con todas las opcionales. Cada fila es una sola línea de tarjetas, en el orden del Mes (`sort`, con las del mes dentro de su grupo). Las dos filas tienen el mismo número de columnas (el de la fila más larga) y el mismo ancho, así que cada tarjeta queda debajo de la de arriba. Una tarjeta mide al menos **160 px** de ancho. Si no caben, la zona de las categorías **se desplaza en horizontal** (las dos filas a la vez); la cabecera no se mueve. Dentro de una fila, todas las tarjetas miden lo que la más alta, y sus pies quedan alineados abajo.

**Tarjeta de una categoría:**
- Arriba, el nombre (puede ocupar dos líneas) y un botón **«+»** que abre el formulario de movimiento con esa categoría. Debajo, los chips (bolsa, "solo este mes") y la barra, igual que en el móvil.
- **Todos los pagos**, cada uno en una línea: el **importe en una celda de color** a la izquierda, sin "€" (verde = cobrado, naranja = previsto, azul = interno; los negativos con "+" y en verde, como en el móvil; borde amarillo = 1.º del mes), el concepto y el día. Las huchas van en una línea lila, como en el móvil. El concepto nunca se recorta con «…»: si no cabe, pasa a la línea siguiente. 🚩 y 🔗 salen como en el móvil. Debajo del concepto de una hucha va su saldo ("Llevas 54,00 €"), igual que en el móvil.
- Las **superhuchas** y los **grupos de pagos** salen siempre abiertos: la línea lila o azul con el nombre, "N huchas" o "N pagos" y la suma, y debajo sus pagos sangrados. En la línea de la superhucha están el saldo y el botón **"Pagar"**, y en la del grupo, **"Editar"**, con las mismas condiciones que en el móvil.
- Si la categoría no tiene pagos: "Sin pagos todavía".
- **Pie:** "Previsto X", el estado ("Quedan Y" en naranja, **"EXTRA +Z"** en rojo o **"Se pasa (lo cubre la bolsa) X"** también en rojo) y la línea **TOTAL** (el total de la categoría, como en el móvil: gastado + lo que queda previsto) en negrita, con una raya encima.
- Al tocar un pago se abre su formulario. Al tocar el nombre de la categoría se abre en un modal su **detalle**, el mismo que se despliega en el móvil: previsto editable, original de solo lectura, "Reordenar", "Agrupar" y, en las del mes, "Editar categoría".

**Otros cambios en pantallas anchas:**
- Sin el botón «+» / «−» de la cabecera, porque no hay nada que desplegar.
- Con el mes cerrado no salen «+», "Pagar", "Editar" ni "+ Categoría solo para este mes".

### "Ver en el mes" (desde Atrasos y Banco)
Abre el mes del abono o del pago y enseña su pago en concreto:
- **Móvil:** solo está desplegada la categoría del pago (y su grupo de pagos o superhucha, si va en uno); el resto, cerrado. La pantalla se desplaza hasta el pago y lo resalta durante **2 segundos**.
- **PC (≥ 1024 px):** se desplaza hasta el pago y resalta durante **2 segundos** la tarjeta de su categoría y el pago.

Solo pasa al llegar por ese botón: al recargar o volver atrás no se repite. Si el pago ya no existe, se abre el mes sin resaltar nada.

## PDF del mes (`/mes/202611/pdf`)
Una **sola hoja A4 apaisada**, imprimible, con todo el mes (abierto o cerrado) y **sin perder ningún dato**: todos los pagos, cada uno con su importe, su día y su estado, y ningún texto recortado con «…». Se guarda como PDF con "Imprimir" del navegador (CSS `@media print`, sin dependencias nuevas). Nunca ocupa más de una hoja: si el mes no cabe, se compacta por pasos (§ Encaje) y, como último recurso, baja la letra.

**Pantalla.** Ruta `/mes/:ym/pdf`, fuera del marco de pestañas (sin barra inferior). Muestra la hoja tal cual se imprimirá, a lo ancho de la pantalla, y encima dos botones de 44 px que no salen al imprimir: **"Imprimir / Guardar PDF"** (`window.print()`) y **"Volver"** (al mes). No hace falta cerrar el mes: un mes abierto se exporta tal como está en ese momento, con sus previstos. Si el mes no existe, en vez de la hoja sale "Este mes no existe" con "Volver". Mientras está abierta, `document.title` es `Cuentas 2026-11` (los navegadores lo proponen como nombre del fichero) y al salir se restaura. Usa los datos que ya carga el Mes: no hay tablas, migraciones ni consultas nuevas.

**Impresión.** `@page { size: A4 landscape; margin: 10mm }` (área útil de 277 × 190 mm), `print-color-adjust: exact` para que salgan los fondos de color, y siempre en **modo claro**, aunque el móvil esté en modo oscuro. Letra `system-ui`, como la app.

**Contenido de la hoja**, de arriba abajo:
1. **Cabecera:** "Cuentas · noviembre 2026" a la izquierda y, a la derecha, "Mes cerrado" o "Mes abierto".
2. **Resumen** (siempre al mismo tamaño, nunca se compacta): Resto en grande (verde o rojo), Fijos, Opcionales y Ahorro con real, "esperado" y %, "Base · arrastre", y una línea con "A tu cuenta principal", "Previsto sin cobrar" y "Presupuesto sin gastar". Mismos cálculos y colores que la tarjeta resumen del Mes.
3. **Leyenda:** ● cobrado, ○ previsto, ■ interno, "1.º", 🔗 enlazado a Atrasos, borde lila = hucha, borde azul = grupo de pagos. Cada estado se distingue por **color y forma**, para que se entienda impreso en blanco y negro.
4. **Zona de pagos**, en columnas que se llenan de arriba abajo y de izquierda a derecha: "Fijos" con su total real, sus categorías, y después "Opcionales" igual. Las categorías van en el orden del Mes (`sort`), y las del mes (`categories.month_id`) dentro de su grupo, con el chip "solo este mes".
   - **Cabecera de categoría:** nombre, chips (bolsa, "solo este mes", "otra cuenta") y total a la derecha; debajo, el texto pequeño del Mes ("gastado X · quedaron Y sin gastar", **"EXTRA +Z"** en rojo, "se pasa X (lo cubre la bolsa)" o "N pagos") y la barra, si la categoría tiene presupuesto (`original > 0` o `prevision > 0`).
   - **Pago:** punto de estado, concepto, día ("02/11") e importe (los negativos en verde con "+"). Se conservan "1.º" y 🔗. **No** salen la 🚩 del banco ni el validado. Las huchas llevan el borde y el fondo lila.
   - **Superhuchas y grupos de pagos**, siempre desplegados: la línea lila o azul con el nombre, "N huchas" o "N pagos", la suma y el punto (mismo criterio que en el Mes), y debajo sus pagos sangrados. Un bloque así no se parte entre dos columnas.
   - Si una categoría continúa en la columna siguiente, esa columna empieza con "Comida (sigue)".
5. **Pie:** a la izquierda "Exportado el 9 dic 2026 · todos los pagos"; a la derecha, si se ha compactado, "Compactado: …" con los pasos usados, y siempre "letra de los pagos a 6,4 pt". **Sin número de página** (siempre es una).

### Encaje en una hoja
La zona de pagos se maqueta a un ancho `W / k` y se escala con `transform: scale(k)`. Con `k = 1` la letra de los pagos mide 11 px (8,3 pt impresos). La escala baja de 1 a **`k_min = 0,73` (unos 6 pt, el mínimo para leer en papel)** en pasos de 0,01. Con cada `k`, el número de columnas es `max(4, ⌊(W/k + 22) / (250 + 22)⌋)` (columnas de al menos 250 px sin escalar y separadas 22 px). El resumen no se escala.

Se prueba cada paso solo si el anterior no cabe con ninguna `k` entre 1 y `k_min`. Cada paso parte otra vez de `k = 1`.

| Paso | Qué cambia | Texto del pie |
|---|---|---|
| 1 | Todo desplegado, un pago por línea. | — |
| 2 | Nombres cortos en dos subcolumnas y nombres largos repetidos en una línea (ver abajo). | "nombres cortos en dos subcolumnas, nombres largos repetidos en una línea" |
| 3 | Además, superhuchas y grupos en formato de lista: la línea lila o azul y, debajo, "Hucha vacuna Quasi (11/12) 4,50 · Hucha vacuna Termi (2/12) 4,50 · …" (concepto e importe de cada uno). | "…, superhuchas y grupos en una línea" |
| Último recurso | El paso 3 con `k` por debajo de `k_min`, hasta 0,30. Encima de "Imprimir" sale el aviso "Este mes sale a 5,3 pt, por debajo de lo cómodo para imprimir". | el del paso 3 |

**Paso 2, en detalle** (dentro de cada categoría):
- **Nombre corto:** un pago suelto cuya celda (punto, concepto, día "02" e importe sin "€") cabe **en una línea** en media columna. Se decide midiendo, no contando letras. Si una categoría tiene **4 o más** pagos cortos, van de dos en dos por fila, **por filas** (izquierda y luego derecha), en el orden de la categoría. Las filas ocupan el sitio del primero de ellos, y los demás pagos de la categoría conservan su orden. Con 3 o menos, cada uno sigue en su línea.
- **Nombres largos repetidos:** los pagos sueltos que **no** son cortos y comparten nombre en la misma categoría (sin distinguir mayúsculas, tildes ni espacios sobrantes) van en una línea con el nombre una vez, "×N" y la suma; debajo, sus importes por orden de fecha con el día en gris delante: "Hamburguesa Glovo ×3 · 27,45 €" / "04 9,40 · 06 9,75 · 22 8,30". Un previsto lleva "○" y va en naranja, un interno lleva "■" y va en azul, un negativo va en verde con "+", y el "1.º" va pegado a su importe. El punto de la línea sigue el criterio de la superhucha. La línea ocupa el sitio del primero de esos pagos.
- Nunca entran en subcolumnas ni en listas las huchas, los pagos enlazados (abono de deuda o compensación de "Lo pagué por otra persona") ni los pagos de una superhucha o de un grupo de pagos.

**Reparto en columnas** (`fitColumns`): los bloques se colocan seguidos. Un bloque va a la columna siguiente si no cabe en lo que queda. Una cabecera de categoría (o de "Fijos" / "Opcionales") va pegada a su primer bloque: si no caben juntos, pasan los dos a la columna siguiente. Un bloque que no cabe en una columna vacía hace que no quepa. Al continuar una categoría en otra columna, se añade antes su línea "(sigue)". Cuando cabe, se busca (búsqueda binaria) la menor altura de columna con la que sigue cabiendo, para que las columnas acaben a la misma altura.

**Dónde va cada cosa.** La lógica es pura y va en `src/domain/printSheet.ts`, con tests: los bloques de cada paso (subcolumnas, listas, "(sigue)"), `fitColumns` y la elección de paso y escala. Para eso recibe una medida `PrintMeasure` con `heights(bloques, ancho)` (el alto de cada bloque) y `fitsHalf(pagos, ancho)` (si la celda corta de cada pago cabe en una línea en media columna), que la vista implementa midiendo en el DOM (un contenedor oculto con los mismos componentes y estilos de impresión) y que los tests sustituyen por medidas fijas. La pantalla solo mide y pinta.

### Casos de prueba
Con la medida falsa de los tests: cada línea de pago mide 10, una cabecera de categoría 30 y una línea "(sigue)" 10. La medida falsa también decide qué nombres caben en media columna (los "cortos" de cada caso).

| Caso | Entrada | Resultado |
|---|---|---|
| PDF-1 | `fitColumns`, 2 columnas de 60: [cabecera A, 10, 10, cabecera B, 10, 10, 10] | Cabe. Columna 1: A, 10, 10 (50). La cabecera B no va sola al hueco de 10: columna 2: B, 10, 10, 10 (60). |
| PDF-2 | El mismo de PDF-1 con columnas de 55 | No cabe. |
| PDF-3 | `fitColumns`, 2 columnas de 50: [cabecera Comida, 6 pagos] | Cabe. Columna 1: cabecera y 2 pagos (50). Columna 2: "Comida (sigue)" y 4 pagos (50). |
| PDF-4 | Paso 2, categoría con 5 pagos cortos 1‥5 | Filas (1, 2), (3, 4), (5, vacío). |
| PDF-5 | Paso 2, categoría con 3 pagos cortos | Sin subcolumnas: tres líneas. |
| PDF-6 | Paso 2: "Hamburguesa Glovo" el 22 (8,30 €), el 4 (9,40 €) y el 6 (9,75 €), nombre largo | Una línea "Hamburguesa Glovo ×3 · 27,45 €" con "04 9,40 · 06 9,75 · 22 8,30". |
| PDF-7 | Paso 2: "amazon" 13,00 €, "Amazon " 10,50 € y "Amazon devolución" −9,99 €, todos largos | "Amazon ×2 · 23,50 €" (13,00 y 10,50); "Amazon devolución" sigue en su línea, en verde, con "+9,99". |
| PDF-8 | Paso 2: dos pagos "Cena con Carlos", uno enlazado a una deuda | No se juntan: cada uno en su línea. |
| PDF-9 | Mes que cabe con el paso 1 y `k = 1` | Paso 1, 8,3 pt, el pie sin "Compactado". |
| PDF-10 | Mes que no cabe con ningún paso a `k_min` | Último recurso: paso 3 con `k < 0,73` y el aviso con el tamaño en pt (una cifra decimal, coma decimal). |
| PDF-11 | Cualquier paso | La suma de los importes que aparecen en la hoja de cada categoría es igual a su `spent`, y aparecen todos los movimientos del mes. |

## Banco (`/banco`)
Ver spec 04.

## Atrasos (`/atrasos`)
Ver spec 07 §6: balance, pagos aplazados (al tocar uno se abre en Ajustes › Recurrentes), te deben / debes, detalle de la deuda, nueva deuda, "Añadir al mes" y Replanificar.

## Histórico (`/historico`)
Lista de meses del más reciente al más antiguo, con: mes, resto (con color), fijos, opcionales, ahorro y % de cada uno. Al tocar uno se abre ese mes. En los meses cerrados que ya han terminado, un botón **"Borrar datos"** borra su detalle y deja el resumen, con doble confirmación (spec 08). Arriba, un gráfico simple del resto por mes (fase opcional).

## Ajustes (`/ajustes`)
- **General:** base y ahorro por defecto.
- **Categorías:** lista agrupada y formulario con nombre, grupo, presupuesto mensual (si cambia, se recalculan `original = max(presupuesto, Σ recurrentes activos)` y `prevision = presupuesto` en el mes actual y los siguientes ya abiertos que no estén cerrados; los meses anteriores no se tocan; las categorías inactivas no se propagan), bolsa compartida (texto con sugerencias de las existentes), "se paga desde otra cuenta", activa y orden. Borrar solo si no tiene movimientos; si los tiene, se ofrece desactivarla.
- **Recurrentes:** lista agrupada por categoría y formulario con concepto, categoría, importe, "Es hucha o anualidad" (N cuotas + mes de la cuota 1 + superhucha opcional, con sugerencias de las existentes, + casilla "Pago aplazado (ya lo pagué)", spec 07), "Nace como" (Previsto por defecto / Cobrado / Interno) y activo. Nota visible: "Los cambios se aplican a los meses que abras a partir de ahora".
  - **Saldo de las huchas** (spec 01 §7): en la lista, cada hucha con saldo muestra *"Llevas 54,00 € · 12/12"* (el contador es el del mes natural actual; sin contador si la hucha está inactiva). En el formulario, dentro de "Es hucha o anualidad" y oculto si está marcado "Pago aplazado", el campo **"Saldo inicial"** (importe ≥ 0, vacío = 0) con la ayuda *"Lo que ya llevabas ahorrado antes de apuntar sus cuotas aquí. Cuenta en esa vuelta."* Si esa vuelta ya acabó, el campo sale a **0** y en solo lectura, con la ayuda *"Empezó otra vuelta: el saldo inicial vuelve a 0. Para sumar dinero de más, enlaza un gasto a la hucha."*; el importe guardado no se borra, porque los meses de la vuelta anterior lo siguen usando. Debajo, el saldo actual en solo lectura. En una hucha que paga una deuda, el campo se oculta como el saldo.
- **Datos:** "Descargar copia de seguridad (JSON)" (incluye deudas y abonos) y "Cerrar sesión".
