# Onda · Demo de indumentaria

Onda es un prototipo local para una tienda que busca su próximo lanzamiento. Convierte señales editoriales y de búsqueda en una lista priorizada de diez ideas de moda de playa. Al elegir una, prepara un plan de abastecimiento, una prueba comercial y una simulación de stock.

**Arrancaría con una tienda que ya cobre y despache en Estados Unidos.** Miami es el mercado piloto. Buenos Aires permite repetir la prueba con mayoristas locales. El producto para venderle al comerciante es la selección de un SKU viable con una explicación y un costo de prueba acotado. El primer resultado medible sería cuánto tarda en validar la muestra y conseguir diez ventas con contribución positiva.

## Abrir la demo

En macOS, con Node.js 24 y npm, podés abrir [Onda.command](Onda.command). Si ya está corriendo, abre el navegador. En el primer inicio instala dependencias y compila. Mantené la terminal abierta mientras la uses. También podés iniciarla desde este directorio con los siguientes comandos.

```sh
npm ci
npm run build
npm start
```

Abrí [Onda en el navegador](http://127.0.0.1:4173/?demo=playa). Para desarrollo usá `npm run dev` en lugar de arrancar el servidor compilado. Se puede definir otro puerto con `PORT`. Los proyectos y las señales manuales se guardan en el navegador, por origen. El servidor escucha únicamente en la máquina local. La demo se puede abrir sin claves.

[Ver una captura del radar](docs/radar.png)

## Qué mostrar en 90 segundos

1. **Detectar.** Abrí las fuentes junto a Actualizar. Mostrá el titular, el enlace y la fecha de una coincidencia. El 13 de diciembre de 2026, [TN Estilo](https://tn.com.ar/arc/outboundfeeds/rss/category/estilo/?outputType=xml) aportó bikinis vichy y a rayas, y [ELLE Brasil](https://elle.com.br/feed) aportó etiquetas de playa y lunares. Los titulares van rotando. La [captura de la consulta inicial](planes/us-vichy/radar.json) permite revisar la prueba.
2. **Comparar.** Elegí **Bikini vichy → Comparar mercados**. Printful permite preparar una unidad estampada para Miami. Praga vende otro corte, con un mínimo monetario para pedidos surtidos. En ambos mercados hay que confirmar variantes y plazos. La [comparación de mercados](docs/mercados.md) explica qué dato refutaría la elección.
3. **Probar el margen.** En **Preparar lanzamiento** cambiá el CAC o usá el talle más caro. Con el [precio de Printful](https://www.printful.com/custom/womens/swimwear/all-over-print-recycled-string-bikini) desde USD 28,04, envío desde USD 4,69 y supuestos de precio de USD 64, otros costos variables de USD 5 y adquisición de USD 15, quedan **USD 11,27 por venta**. Son 18 ventas para cubrir USD 200 de producción de videos. La variante de USD 38,04 deja USD 1,27 al mantener lo demás fijo. El costo de un plan mensual, la muestra, otros gastos generales y los impuestos que falten se cubren aparte. En Costos se puede sumar un mes de SideShift Starter. En ese escenario hacen falta 45 ventas para recuperar USD 499. La pantalla no estima utilidad neta.
4. **Preparar la ejecución.** En Proveedores descargá la estampa para adaptarla a la plantilla del fabricante. En Campaña revisá guiones, textos y condiciones de uso. Medí primero altas en lista por visita con dos públicos a precio constante. Con tienda activa, medí pedidos pagados únicos y contribución por pieza. Las dos combinaciones de plataforma y video permiten priorizar pruebas posteriores. Para aislar el efecto del video hay que correr ambos en el mismo canal.
5. **Operar.** En Stock ajustá cuatro semanas, plazo, reserva y unidades en camino. En producción bajo demanda no se proponen compras para reponer. En Tienda descargá el [CSV en borrador](planes/us-vichy/shopify.csv), con una única variante base, en moneda de la tienda. [Shopify documenta el formato de importación](https://help.shopify.com/en/manual/products/import-export/using-csv). No sobrescribas fichas existentes. Falta probar la importación real y completar talles, fotografías, inventario y logística.

## Qué está conectado

| Etapa | Qué hace hoy | Qué falta para operar |
| --- | --- | --- |
| Detección | Tres RSS editoriales, Google Trends para Florida, CABA y el estado de Río de Janeiro. Entrada manual de enlaces, con descripción y fecha. | Para TikTok y Reddit hace falta acceso para fines comerciales. Mercado Libre acepta un token opcional. [Fuentes y permisos](docs/senales.md). |
| Sourcing | Precios por variante de seis bases Printful con disponibilidad en EE. UU. y datos de tres referencias argentinas de Praga y Proverbio. Otros proveedores, comparables y búsquedas se muestran por separado. | Confirmar flete al destino, impuestos, cantidad por talle, mínimos y muestra. Las fichas públicas pueden cambiar. [Comparación y alternativas](docs/abastecimiento.md). |
| UGC y anuncios | Guion, variantes con UTM, control manual de marca y cálculo de contribución. Con clave de SideShift lee hasta 25 campañas. | Validar la cuenta. Kora y SideShift tienen costos propios. Los MCP de pauta se investigaron y quedan fuera de la ejecución. [Integraciones y presupuesto](docs/creadores.md). |
| Tienda | Borrador local, CSV y lectura opcional de Shopify por SKU. Pronóstico con cuatro semanas, simuladas hasta cargar datos. | Probar con credenciales autorizadas, agregar atribución de ventas, tiempos de llegada y validación de devoluciones. |

La regla de prioridad suma hasta 30 por fuentes distintas, 20 por actualidad, 10 por origen externo, 30 por abastecimiento y 10 por una coincidencia fechada en los feeds. Es una heurística de exploración. Varias publicaciones pueden cubrir el mismo evento. No hay entrenamiento estadístico ni una estimación validada de afinidad cultural. Las diez ideas iniciales son curadas. Dos reglas adicionales detectan estampas en señales de hasta 45 días. El origen indica una referencia geográfica y puede ser el país del medio. El sistema no estima automáticamente demanda a partir de vistas.

La pestaña abierta revisa fuentes cada 15 minutos y muestra novedades dentro de la interfaz. El servidor reutiliza las señales por un minuto y los catálogos por quince. No hay vigilancia con el navegador cerrado. La falta de una fuente se aísla. Los precios de referencia se distinguen de las lecturas actuales. Las imágenes son ilustrativas, generadas con [ImageGen y estos prompts](docs/arte.md).

## Configurar y probar

Copiá `.env.example` a `.env` si necesitás activar las lecturas privadas y reiniciá el servidor. Las variables son opcionales y quedan del lado del servidor. Usá `SHOPIFY_STORE` y `SHOPIFY_ADMIN_TOKEN` con `read_products` y `read_orders`, `SIDESHIFT_API_KEY` con `campaigns:read` y `MELI_ACCESS_TOKEN` para tendencias de trajes de baño de Argentina. Ninguna requiere permisos de escritura para las funciones implementadas.

```sh
npm test
npm run build
npm run plan -- us vichy
npm run plan -- ar argollas
```

El comando de planes consulta las fuentes y regenera la carpeta del mercado y producto elegidos debajo de `planes/`. No toma cambios del navegador. Con el servidor abierto y Google Chrome instalado, `npm run smoke` recorre la interfaz en una sesión aislada y simula una respuesta parcial de Shopify. Los conectores autenticados se probaron con respuestas simuladas.

## Para el siguiente piloto

Usaría un comercio con tienda, historial y medios de cobro habilitados. Antes de comprar, confirmaría la muestra, contrastaría dos proveedores independientes y calcularía el CAC admisible por talle descontando los costos fijos por unidad. Después de diez pedidos con entrega verificable, compararía margen realizado, devoluciones y tiempo a la primera venta frente a un producto comparable de la tienda. Con tan pocos pedidos, el resultado sirve para elegir la siguiente prueba.

Todo queda en borrador. Para contactar a alguien o publicar se debe mostrar el remitente, los destinatarios o audiencia, el asunto, el contenido completo, los enlaces, los adjuntos y cada variante, y obtener autorización explícita de ese envío. Los pedidos, pagos, contratos y campañas activas quedan deshabilitados. Antes de producción se necesitan autenticación por comercio, separación de datos, registro de aprobaciones, límites de gasto y deduplicación de operaciones.
