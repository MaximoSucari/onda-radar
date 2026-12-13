# Onda · Oportunidades para Estados Unidos

[Ver el ranking](https://onda-radar.vercel.app/) · [Preparar el primer producto](https://onda-radar.vercel.app/?sell=2b2c18e1b4da) · [Abrir el laboratorio de señales](https://onda-radar.vercel.app/?catalog=1)

La portada compara negocios existentes por evidencia económica en el mercado original. Los diez casos iniciales son preventas financiadas. Para cada una se muestra el monto, los apoyos a ese nivel, qué incluye, la página original y una ciudad donde probar una adaptación. Varias contribuciones pueden pertenecer a una misma persona. El interés local, el costo final, la facturación y la entrega al cliente requieren verificación por separado.

[El conjunto editorial](data/markets.json) incluye las fuentes, el tipo de cambio y las hipótesis de adaptación. El ranking excluye datos incompletos, duplicados y referencias de más de dos años. Ordena primero compras documentadas y después preventas, por cantidad de apoyos y luego por fecha. La conversión a USD es orientativa. El laboratorio de redes sociales sigue separado del ranking.

- **Buscar casos nuevos** lee la categoría de productos de CAMPFIRE y muestra campañas candidatas con precio y conteo por recompensa. La consulta puede estar en caché hasta una hora. Para guardar una copia de trabajo privada ejecutá `node scripts/discover-markets.ts`. La curación de la adaptación comercial y la decisión de incorporarla al ranking se hacen por separado.
- **Revisar fuentes** compara moneda, importe y cantidad en la misma recompensa de cada campaña. La función pública de Vercel solo consulta el catálogo permitido. Los cambios detectados excluyen el caso de la sesión y un sitio inaccesible queda identificado. Para renovar [el informe de comprobación](data/market-checks.json) ejecutá `node scripts/check-markets.ts` y revisá las diferencias antes de desplegar.
- **Proveedores** muestra opciones de catálogo cuando existen y distingue los componentes sueltos del producto completo. `node scripts/check-suppliers.ts --missing` comprueba las fichas nuevas. Sin ese argumento vuelve a verificar el índice. La búsqueda de ofertas nuevas usa la instalación privada.
- **Pruebas**. Ejecutá `npm run build:hosted` y `node scripts/smoke-markets.mjs` para verificar el recorrido y seis anchos de pantalla sin tocar cuentas.

## Demo sin conexión

Abrí [la demo](https://onda-radar.vercel.app/?show=1) una vez con conexión en el navegador del evento. Esperá a ver **Lista sin conexión**. Elegí un negocio y tocá **Iniciar demo**. El recorrido incluye proveedor, ficha, brief, anuncio, compra y ventas con datos precargados. No contacta a las cuentas de producción. Las ventas y la campaña son simulaciones. Los registros de verificación corresponden a la fecha indicada. Los enlaces a sitios de terceros requieren red.

## Shopify en vivo

Elegí **Preparar producto** e **Ingresar con Shopify**. Vercel verifica la cuenta propietaria mediante OAuth, busca el SKU y muestra la ficha ya existente o permite revisar las imágenes, el precio y el texto. Solo una confirmación permite crear un borrador con stock cero. Las imágenes conceptuales subidas pueden ser accesibles por URL. La tienda se fija en el servidor.

Para producción, la app privada usa el mismo dominio de Onda y la ruta `/api/merchant` como URL de inicio y de retorno. La configuración usa `SHOPIFY_STORE`, `SHOPIFY_SHOP_ID`, `SHOPIFY_CLIENT_ID`, `SHOPIFY_CLIENT_SECRET` y `ONDA_SESSION_SECRET` (32 bytes aleatorios en hexadecimal). Definí los secretos en el entorno de producción de Vercel, sin prefijo VITE. Los permisos son `write_products,write_files,write_inventory,read_locations`. Para ejecutar en otra cuenta hay que adaptar el origen en el servidor y el registro de la aplicación.

**Campañas** usa OAuth con PKCE en `/api/creator`, `SIDESHIFT_COMPANY_ID` y `SIDESHIFT_CLIENT_ID`. La cuenta se verifica en SideShift. Antes de crear, Onda muestra el texto completo y busca borradores del mismo nombre. El campo `description` alimenta la pestaña Brief. Onda vuelve a leer el contenido y el estado remoto. No se crean empleos, invitaciones ni pagos.

La instalación local sigue disponible por separado con Shopify CLI y el archivo privado `.onda/shopify-trial.json`. La web de producción funciona sin ese servidor.

La publicación, el procesamiento de pagos, las tarifas de envío y el stock se administran en Shopify. Antes de publicar validá la muestra, el proveedor y las fotos definitivas. Los pedidos del simulador nunca modifican esta tienda.

## Laboratorio y simulador en Vercel

[Señales de Monid](planes/usa/ideas.md) · [Cómo funciona Monid](docs/monid.md)

El laboratorio tiene el informe social guardado, comparación de proveedores y proyectos editables. El simulador permite probar en el navegador los flujos de cotización, creación de tienda, guiones UGC, anuncios y pedidos. La ruta `/?demo=completa` abre el recorrido y `/?demo=completa&step=ugc` lleva directamente a la campaña. `npm run smoke:hosted` verifica ese recorrido sin cuentas privadas.


## Demo completa local

Abrí [la demo completa](http://127.0.0.1:4173/?demo=completa). No hace falta escribir nada. Elegí proveedor, generá una tienda privada en Vendure y alterná entre **Solo UGC** y **UGC + Ads USD 180**. Simulá un clic, hacé una compra de prueba y mostrá cómo cambia el inventario. El panel separa los pedidos de prueba por origen y permite simular una reposición.

Las ideas de productos también se pueden cargar como borrador en una tienda de prueba de Shopify. Onda muestra el último borrador verificado de Shopify y el de SideShift en Kora Creators cuando existen comprobantes locales. La demo funciona sin cuentas externas. No publica, contrata creadores, activa anuncios ni cobra. [Guion de 90 segundos y configuración de Shopify](docs/demo-completa.md) · [Demanda](docs/demanda.png) · [Tienda](docs/tienda.png) · [Ventas](docs/ventas.png).

En las diez ideas del informe, **Simular lanzamiento** abre el recorrido con la ficha correspondiente. En **Proyectos → Mis tiendas** se guardan accesos a las tiendas abiertas en ese navegador.

## Proveedores y rentabilidad

Elegí una idea en el radar para que el agente investigue proveedores en EE. UU. Tocá **Comparar proveedores** para ver precios, mínimos, plazos y la rentabilidad proyectada. La [demo del tablero](http://127.0.0.1:4173/?suppliers=8bad003c3674) permite pasar de 100 a 250 ventas y ver cuándo conviene comprar más unidades. **Buscar en Shopify** busca muestras a pedido. La [guía de proveedores](docs/proveedores.md) explica las fuentes, las limitaciones y los supuestos. Las diez ideas del laboratorio social incluyen ofertas con fecha y fuente.

## Pedir cotizaciones y negociar

Abrí la [bandeja de cotizaciones](http://127.0.0.1:4173/?suppliers=8bad003c3674&quotes=1) o la [demo con respuestas simuladas](http://127.0.0.1:4173/?suppliers=8bad003c3674&quotes=1&example=1). Cada mensaje y contraoferta requiere tu aprobación del destinatario, remitente, asunto y texto completos. Podés usar Gmail manualmente o conectar SMTP e IMAP para enviar y recibir desde Onda. La [guía de cotizaciones](docs/cotizaciones.md) explica los permisos, la lectura, el ranking y la negociación.

## Demo de campañas y costos

Abrí [el paso de creación de campaña UGC](http://127.0.0.1:4173/?demo=completa&step=ugc) o tocá **Campañas**. [Ver el guion de Relay](docs/brief-relay.md). Los canales, el presupuesto simulado y el guion ya tienen sugerencias. En **Costos y operación** podés comparar tres escenarios y volver a tus valores. El [recorrido de un minuto](docs/sideshift.md) explica la conexión exclusiva con Kora Creators y cómo revisar el borrador sin publicar.

## Abrir en esta máquina

Con Node.js 24 y npm, abrí [Onda.command](Onda.command) en macOS. También podés ejecutar estos comandos desde la carpeta del proyecto.

```sh
npm ci
npm run build
npm start
```

Abrí [Onda en el navegador](http://127.0.0.1:4173/). El servidor escucha en la interfaz local. Para desarrollar usá `npm run dev`. La variable `PORT` cambia el puerto. El informe incluido se puede leer sin credenciales. Abrir o recargar la página no inicia búsquedas.

## Generar diez ideas nuevas

1. Comprobá que [Codex CLI](https://developers.openai.com/codex/noninteractive/) esté disponible y autenticado con `codex login status`. Si hace falta, usá `codex login`. El servidor reconoce el binario de la aplicación ChatGPT en macOS, admite `ONDA_CODEX_BIN` y también busca `codex` en el PATH. La síntesis consume cuota de la sesión de Codex.
2. En una instalación nueva creá un archivo privado `.env` a partir de [.env.example](.env.example). Agregá tu [clave de Monid](https://app.monid.ai/access/api-keys) en `MONID_API_KEY`. Conservá cualquier configuración existente. El archivo y la carpeta de trabajo `.onda` están excluidos de Git. Para rotar la clave, actualizá el archivo y reiniciá el servidor.
3. Tocá **Investigar de nuevo** o ejecutá `npm run research`. Puede llevar varios minutos. **Ver fuentes** detalla términos, cantidad de resultados y fallos de cada consulta. El selector al pie de la lista permite volver a informes anteriores. El botón de descarga exporta el informe seleccionado en Markdown.
4. Si la síntesis falla después de reunir señales, `npm run research -- --retry` reutiliza la última recolección pendiente por dos horas. Consume cuota de Codex y evita repetir las búsquedas de Monid.

## De dónde salen las ideas

- Se consultan [19 medios por RSS y Atom](server/us-feeds.ts) de 14 rubros. Codex propone diez problemas y términos en inglés a partir de los titulares del día. Las ideas se generan desde las señales de esa ejecución. Solo se usan los títulos de informes anteriores para pedir ángulos diferentes.
- Cada término habilita una búsqueda gratuita en TikTok, Reddit y YouTube mediante [Monid](https://monid.ai/lp/free-social-api). Se admiten hasta 10 entradas por búsqueda, 30 consultas por informe, 50 por hora móvil y 200 por día UTC. El contador local reserva cada intento y desconoce consumos de otras aplicaciones. Las búsquedas se detienen al detectar errores de autorización o falta de cuota. No se usan rutas pagas.
- Se suman [12 referencias web seleccionadas para el primer informe](data/referencias-usa.json) mientras sigan vigentes. Se eliminan duplicados y se descartan entradas futuras o de más de 45 días. La única excepción para fechas ausentes es la búsqueda mensual de Reddit, que queda marcada como tal. En el informe incluido todas las citas tienen fecha.
- La selección da prioridad a señales de EE. UU., problemas concretos y recencia. Limita la cantidad por medio y rubro. La síntesis recibe títulos, fragmentos y métricas públicas, en un directorio temporal y sin las claves de integración. Las URLs se recuperan de un índice de fuentes. Solo se aceptan diez sectores distintos, sin repetir títulos ni citas y con al menos una señal del rubro por propuesta. Un segundo intento corrige errores de formato o citas. Si falla, queda el informe anterior.
- El mercado objetivo es Estados Unidos. Los resultados sociales pueden provenir de otros países. La posición en la lista es una evaluación cualitativa y los precios son hipótesis. Las señales de atención y las referencias comerciales no acreditan demanda, margen ni crecimiento sostenido. Las comparaciones de las primeras cuatro propuestas del informe incluido se investigaron por separado y llevan la marca **Revisión manual**. No se actualizan automáticamente.

## Datos y permisos

Sin clave o con cuota agotada, el agente todavía puede generar con medios y referencias web si hay suficientes rubros. Con menos de diez, indica el problema. La falta de Codex autenticado impide la generación de un informe nuevo.

Los informes completos se guardan en `.onda/runs/` en JSON y Markdown. Los favoritos y proyectos se guardan en el navegador por origen. La copia [data/ultimo-informe.json](data/ultimo-informe.json) permite abrir la entrega sin el historial privado. Los costos requieren cotización. La conexión de SideShift permite guardar borradores privados después de revisar su contenido. Los correos de cotización solo se envían con aprobación individual. Onda no realiza compras, publica contenidos ni contrata anuncios.

La [demo anterior](http://127.0.0.1:4173/?demo=playa) conserva el catálogo de indumentaria y sus proyectos de ejemplo. Su [documentación](DEMO-PLAYA.md) describe ese flujo independiente.

## Verificación

`npm test` ejecuta pruebas de lógica e integraciones con respuestas simuladas. `npm run build` comprueba TypeScript y compila la interfaz. Con el servidor y Chrome disponibles, `npm run smoke:usa` usa el informe incluido y bloquea las consultas externas. `npm run smoke` verifica la demo de indumentaria.

La prueba de campaña con `npm run smoke:campaign` intercepta las solicitudes a la API en un navegador aislado y usa respuestas simuladas.

La prueba de proveedores con `npm run smoke:supply` recorre las diez ideas, el cambio de lote y proveedor, las muestras, la descarga y la creación de un proyecto con respuestas simuladas.

La prueba de negociación con `npm run smoke:quotes` usa un transporte simulado sin enviar mensajes.

Después de compilar, `npm run smoke:store` levanta un servidor aislado con SQLite temporal y recorre las diez fichas, la exportación CSV, la edición de campaña, el checkout, la atribución y la reposición. Requiere Chrome y bloquea la red externa.
