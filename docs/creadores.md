# De la idea al primer video que vende

Relevamiento del 13 de diciembre de 2026. Los precios son referencias públicas en dólares estadounidenses. El flujo implementado para EE. UU. y su prueba con una cuenta real están en [la guía de SideShift](sideshift.md). Lo que sigue documenta las alternativas y la demo anterior.

**Para la demo** prepararía dos versiones del mismo video, una que muestre cómo se usa el producto y otra que responda una duda de compra. Usaría una página y una oferta idénticas con un identificador por pieza. El agente recomienda cuál probar con pauta según las compras que dejan margen, con una advertencia cuando todavía hay pocos datos. La viralidad no se puede garantizar.

## Qué elegir

| Opción | Qué resuelve | Condición para usarla |
| --- | --- | --- |
| [SideShift](https://docs.sideshift.app/mcp-server) | API y MCP para campañas, creadores, contenido y pagos. Conviene si el negocio ya tiene cuenta. | [Starter](https://sideshift.app/plans/brands) cuesta USD 299 por mes en modalidad mensual, más creadores. [Managed](https://sideshift.app/managed) suma un responsable de campaña y orienta a presupuestar USD 20.000 mensuales de entrada, incluida la producción. Contratar ese servicio es una decisión aparte. |
| [Kora Creators](https://www.koracreators.com/sobre-kora) | Selección local, producción, revisión y pagos a creadores en Argentina. | [Mínimo publicado de USD 1.300](https://www.koracreators.com/guias/precios-ugc). El [canal para marcas](https://www.koracreators.com/contacto) es un formulario. No encontré una API o MCP público verificable. Dejaría el brief listo para revisión. |
| [TikTok One](https://ads.tiktok.com/resources/help/article/how-to-create-a-new-creator-marketing-project-in-tiktok-one) | Alternativa para buscar creadores, revisar entregas y sincronizar videos autorizados con Ads Manager. | Exige verificar la empresa y depende de la región de la cuenta. Comprobar disponibilidad antes de presupuestar. |

## Conector de lectura de la demo de playa

El [adaptador del servidor](../server/sideshift.ts) consulta solo la [primera página de 25 campañas](https://docs.sideshift.app/platform/oauth/campaigns/list-campaigns). Para una marca con suscripción activa y acceso de administrador, crear una [clave de prueba](https://docs.sideshift.app/self-use) limitada a esa empresa con `campaigns:read`. Configurar `SIDESHIFT_API_KEY` únicamente en el proceso del servidor. Si falta la clave, queda desconectado. Si la cuenta no tiene campañas, queda conectada con la lista vacía. Una respuesta sin estado se muestra como «Sin informar».

Para conectar otras marcas conviene usar OAuth 2.1 con PKCE. El [MCP de SideShift](https://docs.sideshift.app/mcp-server) está en `https://app.sideshift.app/api/mcp`. Como primer paso, verificar la empresa y los permisos con `whoami`. Para revisar entregas alcanzaría con [`video-submissions:read`](https://docs.sideshift.app/platform/oauth/video-submissions/list-video-submissions). Registrar una [solicitud de cambios](https://docs.sideshift.app/platform/oauth/video-submissions/review-a-video-submission) puede notificar al creador.

**Ejemplo de borrador local** para una futura integración con [`POST /campaigns`](https://docs.sideshift.app/platform/oauth/campaigns/create-a-campaign). La API asume `active` si se omite el estado. Publicar una búsqueda en el marketplace es otra operación. La demo no ejecuta ninguna de las dos.

```json
{
  "name": "Buenos Aires · Bikini reversible · Prueba de dos videos",
  "status": "draft",
  "startsAt": "2027-01-10",
  "requirements": { "platforms": ["tiktok"] },
  "paymentStructure": { "type": "fixed", "analyticsOnly": true }
}
```

## De la revisión a la pauta

1. **Revisar la pieza.** El responsable de marca puede marcar afirmaciones sin respaldo, falta de identificación publicitaria, uso de música sin permiso o un llamado a la acción que contradiga el stock real. Guardar derechos de reutilización, canales y vencimiento por pieza. Para [Spark Ads](https://ads.tiktok.com/resources/help/article/spark-ads-faq?lang=en&redirected=2), además hace falta autorización de la publicación o una cuenta vinculada.
2. **Separar publicación y pauta.** [Instagram](https://developers.facebook.com/documentation/instagram-platform/content-publishing) permite publicar Reels en cuentas profesionales autorizadas. [TikTok Direct Post](https://developers.tiktok.com/docs/en/content-posting-api-get-started?enter_method=left_navigation) exige `video.publish` y restringe el contenido a privado hasta aprobar la auditoría de la aplicación.
3. **Elegir un solo canal de ejecución por anuncio.** Con cuentas autorizadas, [Meta Ads MCP](https://business-auth.facebook.com/business/tools/ads-mcp-server) usa `https://mcp.facebook.com/ads` y crea campañas en borrador por defecto. [TikTok for Business MCP](https://ads.tiktok.com/resources/help/article/about-tiktok-for-business-mcp-server?lang=en&redirected=2) ofrece informes y gestión en `https://business-api.tiktok.com/open_mcp/tt-ads-mcp-layer`. Si se centraliza la pauta en [SideShift](https://docs.sideshift.app/self-use), deshabilitar el lanzamiento en vivo en la clave y fijar un tope de presupuesto. Esos controles de la clave no se trasladan a OAuth.
4. **Cerrar la medición.** Cruzar identificador de pieza, UTM y código de creador con [órdenes verificadas en Shopify](https://docs.sideshift.app/platform/shopify-integration). Contar cada orden una sola vez. Restar devoluciones, costos variables, producción y pauta para comparar contribución por pieza. Sin ventas, mostrar el gasto acumulado y dejar el costo por adquisición sin calcular.

**Control de salida.** Antes de enviar, invitar, responder o publicar, mostrar remitente, destinatarios o audiencia, asunto, texto completo, enlaces, archivos y variantes personalizadas. Esperar aprobación explícita de ese envío. Para pagar o activar pauta, revisar también beneficiario o cuenta, importe, moneda, plazo y límite. Los [pagos de contratos](https://docs.sideshift.app/platform/oauth/payouts/execute-contract-payouts) requieren una clave de idempotencia y revisar cada resultado, incluso con HTTP 200. La [API de scraping y Connect en producción](https://sideshift.app/terms-of-service) requieren acuerdos específicos.
