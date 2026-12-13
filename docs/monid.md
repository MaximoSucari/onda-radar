# Búsquedas sociales con Monid

Revisión del 13 de diciembre de 2026.

El [adaptador](../server/monid.ts) consulta publicaciones públicas a través de Monid, un proveedor externo. Hace una búsqueda por plataforma y término, con hasta diez resultados. No publica, envía mensajes ni consulta perfiles.

## Acceso y cuota

La [API de Monid](https://docs.monid.ai/api/overview.html) requiere una [clave del espacio de trabajo](https://app.monid.ai/access/api-keys) en el servidor. Para estas consultas alcanza con esa clave. Las [pruebas web sin registro](https://monid.ai/free-tools) cubren otras herramientas. Si falta la clave, el adaptador devuelve `auth` sin hacer pedidos.

Monid anuncia [50 llamadas por hora y 200 por día](https://monid.ai/lp/free-social-api) compartidas entre las tres redes y 300 por día entre todas sus herramientas gratuitas. El contador diario se reinicia a las 00 UTC. Para diez rubros, una consulta por rubro y plataforma consume hasta 30 llamadas. Otras aplicaciones del mismo espacio pueden consumir parte de la cuota.

## Qué consulta

Cada ejecución usa [POST /v1/run](https://docs.monid.ai/api/run.html) con el proveedor `sft`, el término de búsqueda y una ruta fija. El adaptador solo admite estas tres rutas.

| Red                                          | Ruta                   | Alcance                                                                                                                                                       |
| -------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Reddit](https://monid.ai/free-reddit-api)   | `/free/reddit/search`  | Publicaciones del [último mes por defecto](https://monid.ai/free-social-media-scraper). El conteo de votos positivos, si está presente, se guarda en `likes`. |
| [TikTok](https://monid.ai/free-tiktok-api)   | `/free/tiktok/search`  | Ventana de una semana con `postedWithin: "this-week"` y orden por `sortBy: "most-liked"`.                                                                     |
| [YouTube](https://monid.ai/free-youtube-api) | `/free/youtube/search` | Orden de relevancia. Pueden aparecer videos viejos.                                                                                                           |

**Cómo interpretar las señales.** Revisá la fecha de publicación y el lugar antes de atribuir una oportunidad al mercado estadounidense. Una consulta en inglés puede devolver resultados globales. Si faltan la fecha, la región o una métrica, quedan sin informar. Las vistas y los comentarios indican atención. Para estimar ventas hacen falta datos de pedidos o una prueba local.

El adaptador conserva el título, un fragmento de contexto, el enlace a la publicación y las métricas disponibles. Elimina parámetros de seguimiento, descarta enlaces ajenos a la plataforma y omite campos de perfil. Algunos enlaces de TikTok incluyen el identificador público de la cuenta. El filtrado de texto reduce la exposición de datos de contacto sin garantizar anonimato. Antes de reutilizar contenido comercialmente, revisá los permisos de cada fuente. Por ejemplo, Reddit detalla [las condiciones para integrar sus datos en productos comerciales](https://support.reddithelp.com/hc/en-us/articles/14945211791892-Developer-Platform-Accessing-Reddit-Data).

## Pruebas y fallas

Ejecutá `node --test test/monid.test.ts` con Node 24. Las pruebas simulan todas las respuestas de red y no gastan cuota. Verifican autenticación, rutas, errores del proveedor, formato de resultados, enlaces y límite de tiempo.

El adaptador distingue una búsqueda vacía (`ok`) de un problema de autorización (`auth`), un límite de uso (`limited`) y una falla de red o formato (`error`). Revisa tanto la respuesta HTTP de Monid como el estado del proveedor. Corta a los 60 segundos, sin reintentos automáticos ni alternativas pagas. Una ejecución pendiente con HTTP 202 queda identificada como tal en el motivo del error.

## Prueba real del 13 de diciembre

El informe incluido registró 29 respuestas completas en 30 búsquedas gratuitas. Una consulta a Reddit agotó los 60 segundos. Monid entregó videos en `output.videos` y publicaciones en `output.posts`. En Reddit una respuesta HTTP 404 con ejecución completada, cantidad cero y código `not_found` corresponde a una búsqueda sin resultados. Las consultas cortas ayudan porque una publicación debe contener todos los términos.

Se conservaron 100 TikToks, 2 publicaciones de Reddit y 14 videos de YouTube con fecha verificable. Otras 12 referencias web, entre ellas consultas de Reddit, se etiquetaron como web. El informe distingue las señales reunidas de las que finalmente se citan. El código también contempla que algunas respuestas de Reddit tienen `postedAt: null`. Para las siguientes consultas las etiqueta como procedentes del filtro mensual sin fecha exacta. Nunca se asigna la fecha de hoy a una publicación sin fecha.

La cobertura de este informe es histórica. El alcance, los formatos y los límites de la API pueden cambiar.
