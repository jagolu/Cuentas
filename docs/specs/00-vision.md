# 00 · Visión

## Problema
Desde hace 6 años llevo mis cuentas en una hoja de Google Sheets: cada mes copio una plantilla ("Default"), apunto gastos desde el extracto del banco y la hoja calcula cuánto llevo, cuánto me queda por categoría y cuánto sobra o falta. La plantilla ha ido creciendo, tiene fórmulas frágiles (algunas sobrescritas a mano) y cada mes es un fichero distinto.

## Objetivo
Una app web personal, usable desde el móvil, que haga exactamente lo mismo que la hoja pero:
- sin copiar plantillas: al abrir un mes se generan solos los gastos recurrentes como "previstos";
- sin fórmulas que romper: los cálculos están en código testeado;
- con el histórico consultable y comparable entre meses;
- con ayuda para cuadrar con el banco (sin colores manuales).

## Usuario
Solo yo. Un único usuario con email y contraseña. No hay registro público.

## Fuera de alcance (por ahora)
- Importar el histórico de los 6 años (la plantilla ha cambiado demasiado).
- Multiusuario o compartir con otra persona.
- Conexión automática con el banco. Se valora más adelante importar un CSV de CaixaBank (fase opcional del roadmap).
- Apps nativas: basta con una PWA instalable.

## Principios
1. **Mismos números que el Excel.** Los casos de `06-casos-prueba.md` deben dar exactamente esos importes.
2. **Lo previsto cuenta como gastado.** Si gasto menos, mejor; si gasto más, se ve el EXTRA.
3. **Rápido de apuntar.** Añadir un gasto desde el móvil en menos de 10 segundos.
4. **Gratis.** Cloudflare + Supabase en plan gratuito.
