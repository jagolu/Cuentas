# 03 · Pantallas

Navegación inferior fija con 5 pestañas: **Mes · Banco · Atrasos · Histórico · Ajustes** (cada una mide al menos 44 px de alto). Rutas: `/mes/:ym`, `/banco`, `/atrasos`, `/historico`, `/ajustes` (admite `?recurrente=<id>` para abrir ese recurrente), `/login`. La raíz redirige al mes actual.

Paleta semántica (variables CSS), con modo claro y oscuro según el sistema:
- `--previsto` naranja (#f59e0b), `--cobrado` verde (#16a34a), `--extra` rojo (#dc2626), `--ok` verde suave y `--ingreso` verde para los importes negativos.
- `--interno` azul (#2563eb), `--hucha` lila (#a855f7), `--grupo` azul (#3b82f6, grupos de pagos) y `--primero` amarillo (#eab308).

## Login
Email + contraseña y botón "Entrar". No hay registro: el usuario se crea en el panel de Supabase. Si falla: "Email o contraseña incorrectos".

## Primera vez (no hay categorías)
Pantalla de bienvenida con dos botones: **"Cargar mi configuración del Excel"** (usa `docs/reference/seed.js`) o "Empezar vacío".

## Mes (`/mes/202612`)
Cabecera: `+  ‹  diciembre 2026  ›  ⚙`: flechas para mes anterior y siguiente, un botón ⚙ con los ajustes del mes y, a la izquierda, un botón **«+» / «−»** (solo con el mes abierto). Si hay algo desplegado (una categoría, una superhucha o un grupo de pagos) muestra «−» y lo oculta todo; si no, muestra «+» y lo despliega todo, también las superhuchas y los grupos de dentro de cada categoría. Después se puede seguir abriendo o cerrando cada fila a mano.

Bajo el ⚙ hay un botón **✓ «Validar pagos»** (solo con el mes abierto) para repasar el mes con el extracto del banco (migración 0011, `movements.validated`). Abre una lista con los pagos del mes **sin validar**, del más antiguo al más reciente (por fecha y, el mismo día, por orden de alta), con "Quedan N por validar". Cada pago sale suelto (sin grupos de pagos ni superhuchas) con sus colores (punto de estado, lila si es hucha, "1.º", 🚩 y 🔗), el concepto, la fecha, el nombre de su **categoría** y el importe. El botón **✓** (44 px) lo marca como validado y lo quita de la lista; "Deshacer" devuelve el último. Desde aquí no se editan ni se borran pagos. En un mes cerrado la lista es de solo lectura (sin ✓). Validar no cambia ningún cálculo ni la pantalla Banco.

**Si el mes no existe:** tarjeta "Este mes aún no está abierto" con una vista previa del arrastre del mes anterior, el número de recurrentes, los abonos de deudas que entran como previstos (número e importe, si hay alguno; spec 07 §5) y el total esperado. Botón **"Abrir diciembre 2026"**.

**Si existe:**
1. **Tarjeta resumen**
   - Arriba, en grande: **Resto** (verde o rojo). Debajo: "Base 2.393,00 € · Arrastre +134,38 €".
   - Tabla Real / Esperado / % para Fijos, Opcionales y Ahorro, con colores según la spec 01 §3.
   - Pie: "A tu cuenta principal: 1.535 €", "Previsto sin cobrar: X €" y "Presupuesto sin gastar aún: Y €".
   - Si el arrastre no coincide con el resto actual del mes anterior: aviso con un botón "Actualizar arrastre".
2. **Secciones Fijos y Opcionales**, con una fila por categoría:
   - nombre, chip de bolsa si tiene `pool` y **total** a la derecha;
   - barra: parte gastada sólida, parte "remaining" rayada en naranja y, si hay exceso, la barra en rojo;
   - texto pequeño: "gastado X · quedan Y previstos", **"EXTRA +Z"** en rojo, o "se pasa X (lo cubre la bolsa)".
   - Al tocar la fila se despliega: el campo presupuesto previsto (`prevision`, editable), el original (**solo lectura**: se cambia en Ajustes › Categorías), la lista de movimientos y los botones "+ Añadir aquí", "Reordenar" (si hay dos pagos o más) y "Agrupar" (si hay dos pagos sueltos o más). "Reordenar" muestra flechas ↑ ↓ de 44 px en cada pago (una superhucha o un grupo de pagos se mueve entero) y "Guardar orden" / "Cancelar". El orden vale solo para ese mes; los pagos nuevos salen al final de su categoría.
   - Al final de la lista, **"+ Categoría solo para este mes"** (no en meses cerrados): nombre, presupuesto y grupo (Opcionales por defecto). Su fila lleva el chip "solo este mes" y, al desplegarla, un botón **"Editar categoría"** (nombre, presupuesto y grupo; si cambia el presupuesto, el original y el previsto pasan a ese importe) con "Borrar" si no tiene movimientos.
3. **Movimiento en lista:** punto de color (naranja = previsto, verde = cobrado, azul = interno), concepto, fecha e importe (los negativos en verde con "+"). Una 🚩 marca el que es el marcador del banco y una etiqueta amarilla "1.º" el primer gasto imputado del mes.
   - Las **huchas** (movimientos de un recurrente con cuotas) se pintan en **lila** (borde izquierdo y fondo suave). El punto sigue indicando el estado.
   - Las huchas de una misma **superhucha** se agrupan en una sola línea lila con el alias, el número de huchas, la suma y un punto (previsto si queda alguna prevista, interno si todas son internas, cobrado en otro caso). Al tocarla se despliegan las huchas, cada una editable. Si le queda alguna prevista (y el mes no está cerrado), a la derecha hay un botón **"Pagar"**: muestra el desglose, el total y la fecha (hoy si es del mes) y pasa todas las previstas a **Interno** o a **Cobrado** de una vez.
   - **Grupos de pagos** (`movements.pay_group`, migración 0009): varios pagos de la misma categoría se ven en una sola línea **azul** con el nombre del grupo, "N pagos", la suma y un punto (mismo criterio que la superhucha). Al tocarla se despliegan los pagos, cada uno editable. Es solo visual: no cambia importes, estados ni cálculos, y en **Banco** cada pago sigue saliendo por separado.
     - "Agrupar" abre un formulario con los pagos sueltos de la categoría (no las huchas de una superhucha ni los de otro grupo) como casillas, el nombre (se propone "Concepto A + Concepto B" con los marcados y se puede cambiar; obligatorio, máximo 60 caracteres, distinto de los otros grupos de la categoría) y el total. Hacen falta al menos dos pagos.
     - La línea del grupo lleva un botón **"Editar"** (no en meses cerrados): el mismo formulario con sus pagos marcados, para renombrar, añadir o quitar pagos, y **"Desagrupar"**.
     - Un pago nuevo nace suelto. Si un pago cambia de categoría, sale del grupo. Un grupo que se queda con un solo pago se ve como pago suelto. La superhucha manda: una hucha de una superhucha nunca va en un grupo de pagos.
4. **Botón flotante "+"**: abre el formulario de movimiento.

**Formulario de movimiento** (modal):
- Importe (`inputmode="decimal"`, con foco automático) e interruptor Gasto/Ingreso. Al escribir, si el importe pasa a negativo se activa "Ingreso", y si vuelve a un número positivo se activa "Gasto". Si se elige "Gasto" a mano con un "-" escrito, se quita el "-". El interruptor decide el signo que se guarda.
- Concepto, con autocompletado a partir de los conceptos usados antes.
- Categoría (desplegable agrupado Fijos/Opcionales; recuerda la última usada).
- Fecha: hoy si cae dentro del mes; si no, el día 1.
- Estado: segmentado Cobrado (por defecto) / Previsto / Interno. Interno = no pasa por el banco (ajustes como el ingreso ficticio de −10 € que pasa un gasto al mes siguiente, o huchas internas): cuenta como gastado igual que cobrado, pero no sale en la pantalla Banco.
- Al editar, además: Borrar (con confirmación), "Marcar como último revisado en el banco", "Marcar como primer gasto del mes" (o quitar la marca) y, si está previsto, "Ya se ha cobrado" (pasa a cobrado y permite corregir el importe).
- Si el movimiento es de un abono y se cobra por menos de lo planificado (aquí o en Banco), se abre el diálogo Replanificar de la spec 07 §6.
- **"Lo pagué por otra persona"** (spec 07 §8): casilla en los gastos que no son cuota de hucha ni abono, con "Quién" (deudas "me deben"; las saldadas se reabren; "+ Nueva persona…" la crea en Atrasos con total 0) y "Su parte" (por defecto, el gasto entero). Crea una compensación interna de −parte en la misma categoría, en un grupo azul con el gasto ("Cena · Carlos"), y suma la parte a la deuda. La compensación sale con 🔗 y al tocarla se abre el gasto. Desmarcar la casilla avisa de que al guardar se quita el enlace; borrar el gasto avisa de que también se quita la parte de lo que te debe.

**Ajustes del mes (⚙):** base, ahorro y arrastre editables, "Recalcular arrastre", "Cerrar mes" (solo lectura, reversible) y "Borrar mes" (con doble confirmación).

## Banco (`/banco`)
Ver spec 04.

## Atrasos (`/atrasos`)
Ver spec 07 §6: balance, pagos aplazados (al tocar uno se abre en Ajustes › Recurrentes), te deben / debes, detalle de la deuda, nueva deuda, "Añadir al mes" y Replanificar.

## Histórico (`/historico`)
Lista de meses del más reciente al más antiguo, con: mes, resto (con color), fijos, opcionales, ahorro y % de cada uno. Al tocar uno se abre ese mes. Arriba, un gráfico simple del resto por mes (fase opcional).

## Ajustes (`/ajustes`)
- **General:** base y ahorro por defecto.
- **Categorías:** lista agrupada y formulario con nombre, grupo, presupuesto mensual (si cambia, se recalculan `original = max(presupuesto, Σ recurrentes activos)` y `prevision = presupuesto` en el mes actual y los siguientes ya abiertos que no estén cerrados; los meses anteriores no se tocan; las categorías inactivas no se propagan), bolsa compartida (texto con sugerencias de las existentes), "se paga desde otra cuenta", activa y orden. Borrar solo si no tiene movimientos; si los tiene, se ofrece desactivarla.
- **Recurrentes:** lista agrupada por categoría y formulario con concepto, categoría, importe, "Es hucha o anualidad" (N cuotas + mes de la cuota 1 + superhucha opcional, con sugerencias de las existentes, + casilla "Pago aplazado (ya lo pagué)", spec 07), "Nace como" (Previsto por defecto / Cobrado / Interno) y activo. Nota visible: "Los cambios se aplican a los meses que abras a partir de ahora".
- **Datos:** "Descargar copia de seguridad (JSON)" (incluye deudas y abonos) y "Cerrar sesión".
