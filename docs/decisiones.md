# Decisiones

| # | Decisión | Motivo |
|---|---|---|
| 1 | Cloudflare + Supabase (plan gratuito). Al principio era Vercel; se cambió a Cloudflare Workers en la fase 6, antes del primer despliegue. | App independiente, gratis y con login. Supabase da Postgres + Auth + RLS sin backend propio. |
| 2 | Sin backend propio: el navegador habla con Supabase y la seguridad la pone RLS | Menos piezas que mantener. Con un solo usuario es suficiente. |
| 3 | No se importa el histórico de 6 años | La plantilla ha cambiado mucho a lo largo del tiempo. Se empieza limpio desde el mes actual. |
| 4 | Los "colores" se sustituyen por `status` + un marcador del banco | Los colores eran marcas manuales para cuadrar con el extracto. |
| 5 | `original` y `prevision` separados por mes | Reproduce los dos bloques del Excel (filas 117–133 y 89–105). |
| 6 | Bolsas compartidas por texto (`pool`) | Generaliza las fórmulas IFS a N categorías. Con 2 da el mismo resultado. |
| 7 | El arrastre va en `months.carry_over` y no dentro de Ajustes | Más claro. El resto final es el mismo que en el Excel. |
| 8 | Arreglos frente al Excel: el aviso de ahorro (apuntaba a V14, vacía) y los contadores X/12 manuales | Errores detectados al analizar la hoja. |
| 9 | Sin `remaining` en categorías sin presupuesto propio | En el Excel, Común, Mensualidades y Ajustes no tenían línea "(PREV)". Verificado con diciembre (resto −57,68). |
