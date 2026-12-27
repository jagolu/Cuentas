# 04 · Cuadrar con el banco

## Cómo lo hacía en el Excel
- **Amarillo:** primer gasto apuntado del mes.
- **Morado:** último gasto apuntado. Marca hasta dónde he revisado el extracto, para continuar desde ahí la próxima vez.
- **Magenta:** gastos que estaban en naranja (previstos) y que el banco cobró después del morado.

## Cómo funciona en la app
0. **Primer gasto del mes (amarillo):** `months.first_movement_id`, uno por mes, se marca desde el formulario del movimiento y se ve como "1.º". Los movimientos `interno` (azul) no pasan por el banco y no salen en esta pantalla.
1. **Marcador:** `settings.bank_checkpoint_id` apunta al último movimiento revisado. Hay uno solo, global (no uno por mes). Se pone desde el formulario de un movimiento ("Marcar como último revisado") o desde la pantalla Banco.
2. **Previstos pendientes:** todos los movimientos `previsto` de **todos** los meses abiertos, agrupados por mes. Cada uno tiene un botón **"Cobrado"**, que abre un mini formulario con el importe real (por defecto, el previsto) y la fecha, y lo pasa a `cobrado`. Al lado, un botón **"Importe"** permite cambiar el importe del previsto sin cobrarlo (sigue en `previsto`).
   - Las huchas de una misma **superhucha** salen como **un único pago** (p. ej. "▸ Gaticos · 4 huchas · 51,00 €"), porque es una sola transferencia. Su **"Cobrado"** pide solo la fecha y pasa todas a `cobrado` sin cambiar importes. Al tocar la línea se despliega el desglose; cada hucha solo conserva **"Importe"** (para corregir una sola sin cobrarla): una superhucha se cobra **solo** desde la raíz.
3. **Apuntados desde la última revisión:** los movimientos `cobrado` cuyo **momento de cobro** (`cleared_at`, migración 0017) es posterior al del marcador. Sirve para comprobar qué se metió después. Entran:
   - los apuntados ya cobrados después de cobrar el marcador;
   - los previstos que pasaron a "Cobrado" después de cobrar el marcador.

   No entran los apuntados antes aunque el marcador se creara antes que ellos: un previsto creado el día 1 al abrir el mes y cobrado el día 10 cuenta desde el día 10. "Cambiar marcador" ordena también por momento de cobro.

## Pantalla `/banco`
```
┌ Último revisado en el banco ───────────────┐
│ 🚩 03/12  amazon ana 2         49,99 €     │
│ diciembre 2026 · Inútiles                  │
│ [Cambiar marcador]                         │
└────────────────────────────────────────────┘
Previstos sin cobrar (5) · 535,44 €
  diciembre 2026
   ● Lisboa                150,00 €  [Cobrado]
   ● Electricista          300,00 €  [Cobrado]
   …
Apuntados después del marcador (3)
   …
```
"Cambiar marcador" muestra los últimos 30 movimientos cobrados para elegir uno.

- Los previstos de un mes **cerrado** salen en la lista con la etiqueta "cerrado", pero sin botones "Cobrado" ni "Importe" (sí "Ver en el mes"). Para cobrarlos hay que reabrir el mes.
- **"Ver en el mes"** sale en el marcador, en cada previsto (también en los meses cerrados) y en cada apuntado después del marcador: abre su mes y resalta el pago (spec 03 § "Ver en el mes"). En una superhucha lleva a su primera hucha prevista, y cada hucha del desglose tiene el suyo. No sale si los datos de ese mes se borraron (spec 08).
- Si no hay marcador, "Apuntados después del marcador" no muestra nada: solo un aviso y el botón "Elegir marcador".

## Flujo habitual
Abro la app del banco → busco el movimiento 🚩 → apunto en la app los cargos posteriores → los previstos que aparezcan en el extracto los paso a "Cobrado" → marco el último cargo como nuevo 🚩.

## Futuro (fase opcional)
Importar el extracto de CaixaBank (CSV o Excel), proponer emparejamientos con los previstos por importe y fecha (±5 días) y crear el resto como movimientos sin categoría para clasificarlos.
