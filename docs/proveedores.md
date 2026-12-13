# De la idea al primer lote en EE. UU.

[Ver el tablero familiar](http://127.0.0.1:4173/?suppliers=8bad003c3674) · [Ver la captura](proveedores.png) · [Leer la comparación descargada](../planes/usa/proveedores.md)

## Demo de un minuto

1. En el radar elegí **Relevos para la hora difícil** y tocá **Comparar proveedores**. Onda calcula el resultado con 100 ventas del kit a USD 24. Los costos sugeridos se editan en **Ajustar costos estimados**.
2. En **100** mirá la primera fila. [4AllPromos](https://www.4allpromos.com/product/laminated-memo-board-8-12-x-11-magnetic) publica USD 1,57 por tablero con producción de siete días hábiles desde la aprobación. El pedido de 100 cuesta USD 157 antes de preparación, envío y tarjetas. El escenario agrega USD 25 por preparación, USD 25 por flete de entrada y USD 3 por kit para armado y faltantes. Con USD 200 de videos, cobro, envío al cliente, publicidad y otros fijos, el resultado estimado es USD 680 antes de impuestos. El tránsito es adicional.
3. Tocá **25**. Como hay que comprar 100 tableros, la caja cae a −USD 157 y quedan USD 136,50 en inventario. Tocá **250**. El agente detecta que [Identity Links](https://www.identity-links.com/desktop-office/dry-erase-boards/laminated-magnetic-memo-board) ofrece 300 a USD 0,98 por unidad. La compra cuesta USD 294 antes del flete. Las 50 piezas sobrantes quedan en inventario.
4. Seleccioná [Eagle Crest en Faire](https://www.faire.com/product/p_2bhhs2sr9e). El mínimo publicado es USD 150 por pedido y el precio mayorista requiere registro. [Waitz en Thomasnet](https://www.thomasnet.com/suppliers/usa/magnetic-boards-5951801) también queda pendiente de cotización. Ninguna oferta sin tarifa entra al ranking de rentabilidad.
5. Probá **Buscar en Shopify** para ver muestras de tiendas con envíos desde EE. UU. a Miami. Elegí una oferta mayorista con precio y tocá **Crear proyecto con estos costos**. Quedan guardados la selección y los supuestos en el navegador. Podés descargar la comparación en Markdown o ir al borrador de campaña.

## Búsqueda automática

Seleccionar una oportunidad del radar inicia la investigación en segundo plano. Onda recupera la idea del informe local, entrega al agente los datos del producto y le pide buscar fuentes comerciales públicas en inglés. Para productos consulta fichas directas y busca alternativas en Faire y Thomasnet. Para software y servicios busca herramientas, planes mensuales o equipos de trabajo. La ubicación en EE. UU. puede ser la sede o la operación comercial. El país de fabricación puede ser diferente.

Se usa [Codex CLI](https://developers.openai.com/codex/noninteractive/) con búsqueda web en vivo, sesión efímera y entorno de solo lectura. Requiere una sesión autenticada y consume su cuota. Los enlaces de las fichas nuevas deben coincidir con páginas abiertas por la herramienta web. El agente interpreta las condiciones y puede equivocarse. Las referencias permiten revisar precios, tamaños y alcance. Faire y Thomasnet se consultan a través de páginas públicas. No se accede a tarifas privadas.

Se incluyen 28 ofertas para las diez ideas de la demo en [data/supply](../data/supply). Las búsquedas de cada idea se reutilizan durante 24 horas en la carpeta privada local de Onda. **Actualizar precios** fuerza una consulta nueva. Se ejecutan dos búsquedas como máximo en paralelo. Cada búsqueda tiene hasta cinco minutos. Los resultados anteriores siguen disponibles ante fallos. La fecha de cada ficha permite distinguir los datos anteriores de los resultados nuevos.

**Buscar en Shopify** consulta directamente el [MCP de Shopify Global Catalog](https://shopify.dev/docs/agents/catalog/global-catalog) por iniciativa del comprador. Se usa el acceso anónimo de demostración, sujeto a [límites de uso](https://shopify.dev/docs/agents/profiles/auth-and-rate-limiting). El destino de ejemplo es Miami, FL 33101. La interfaz muestra hasta cuatro resultados con atribución del comercio y ventana de entrega cuando esté disponible. Estos precios minoristas sirven para evaluar muestras. Los resultados se descartan al salir de la pantalla o a los nueve minutos y quedan fuera del archivo descargado y de los márgenes mayoristas.

## Qué significa cada número

- **Cantidad**. Se redondea a paquetes enteros, respetando piezas por venta, mínimo de unidades, mínimo en dólares y primera escala con precio. Se compara si conviene pasar a una escala superior para gastar menos en total. Un mínimo desconocido se identifica como tal.
- **Plazo**. Se identifica la etapa informada, que puede ser producción, despacho, entrega o activación. Si falta el tiempo de tránsito no hay fecha garantizada.
- **Caja**. Ingresos del mes menos el desembolso por la compra completa, flete de entrada, preparación, componentes faltantes para las ventas realizadas, despacho, cobro, publicidad, videos y otros fijos. Se ordena de mayor a menor caja.
- **Ganancia estimada antes de impuestos**. Caja más el valor al costo de las piezas sin vender, incluida su proporción del flete de entrada. El margen divide esa ganancia por la facturación. El cálculo de recuperación informa cuántas ventas se necesitan para cubrir la compra y los fijos. Una pérdida es un resultado posible.
- **Servicios y software**. Se imputa un mes de la herramienta o el equipo completo una vez. Se presupone que el volumen cabe en el plan. Se estima por separado la operación por venta. Hay que comprobar capacidad, desarrollo, límites por uso, licencias y trabajo real.
- **Alcance**. La demanda y los costos faltantes son supuestos editables. Las fichas públicas no garantizan precio final, stock, impuestos, devoluciones ni entrega. La importación a un proyecto conserva ventas y stock previos y protege los costos ya validados. Una simulación no confirma la cotización.

Las búsquedas son de solo lectura. La [bandeja de cotizaciones](cotizaciones.md) permite pedir presupuestos y negociar con aprobación para cada correo. Onda no compra, paga ni publica. Los casos simulados se verifican con `npm test` y `npm run smoke:supply`.
