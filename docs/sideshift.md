# Onda y SideShift

## Mostrar la demo en un minuto

[Abrir el paso UGC](http://127.0.0.1:4173/?demo=completa&step=ugc) · [Ver la pantalla sin conexión](ugc.png) · [Leer el brief de Relay](brief-relay.md)

1. **Elegí el plan.** Onda parte del producto y su audiencia. Para Relay propone TikTok e Instagram, dos creadores y un video vertical de 30 segundos por persona. Probá cinco creadores. La producción simulada sube de USD 200 a USD 500. Volvé a dos.
2. **Mostrá cómo cambia la idea creativa.** Elegí **Problema**. El guion abre con dos adultos que creen que el otro se ocupa de las tareas. Tocá las tres tomas para mostrar el ritmo sugerido. En **Demostración**, la secuencia abre con la merienda, sigue con el tablero y termina con el cambio de turno. **Editar** permite ajustar el texto en inglés.
3. **Revisá el borrador.** Con **Problema** elegido y una conexión a Kora Creators, tocá **Revisar borrador**. Mostrá la cuenta, las fechas, el guion y los canales. **Guardar borrador privado** es la única acción que solicita crear el borrador. Para presentar sin guardar, elegí **Volver**. Sin conexión, **Ver brief** muestra la versión local completa.
4. **Mostrá el resultado.** Volvé a **Demostración**. Si SideShift verificó la misma propuesta, usá **Ver borrador** y **Abrir en SideShift**. Para evitar duplicados, Onda recupera el borrador existente. Los cambios de presupuesto son locales y no crean una campaña nueva.
5. **Pasá a Ads.** En la [demo completa](demo-completa.md) elegí **Simular UGC + Ads**. Si abriste el paso UGC directamente, **Crear tienda y simular Ads** prepara la tienda privada en Vendure. La plataforma elegida para la prueba de compra se guarda aparte de los destinos del brief. No se publican videos ni se contacta a nadie.

El [editor independiente](http://127.0.0.1:4173/?demo=campana) también permite cambiar de idea y revisar los costos. Las imágenes son conceptuales. Las duraciones por toma son sugerencias para presentar en Onda.

## Conexión y aislamiento

En esta instalación ya se autorizó **Kora Creators**. En otra copia abrí **Integraciones → Conectar SideShift**, elegí solo Kora Creators y dejá el acceso a clientes en **This company only**. El registro de la aplicación local se realiza mediante [OAuth 2.1 con PKCE](https://docs.sideshift.app/quickstart). El servidor valida estado, emisor y cookie de sesión. El token se renueva al usar la conexión.

Se solicitan cuatro permisos. `settings:read` identifica la empresa, `campaigns:read` consulta campañas y verifica el borrador, `campaigns:write` permite crearlo y `video-submissions:read` consulta entregas. Onda muestra solo las cantidades devueltas en la primera página, con un máximo de 25 de cada tipo. Los permisos del proveedor abarcan más acciones que las implementadas. La única operación de escritura de campañas de Onda es crear un borrador.

El servidor comprueba el nombre de la empresa con `GET /company`, fija su identificador en la primera conexión y lo vuelve a validar. Rechaza cuentas con otro nombre o identificador y nunca solicita operaciones delegadas. Las credenciales, el identificador y los recibos se guardan en archivos de acceso privado dentro de `.onda/shift`, excluidos de Git y del ZIP. La integración de Estados Unidos funciona por OAuth. La antigua demo de playa conserva su conector de lectura por variable de entorno.

## Garantías y límites

- El flujo genera una vista previa de diez minutos y un solo uso. Al confirmar, el servidor vuelve a comprobar la empresa y los permisos y usa exactamente la propuesta revisada. Una clave de idempotencia y un recibo local evitan repetir una creación idéntica. Si el servidor no confirma una escritura, revisá la cuenta antes de volver a intentar.
- La [creación de campañas](https://docs.sideshift.app/platform/oauth/campaigns/create-a-campaign) siempre especifica `status: draft` y `analyticsOnly: true`. Solo se mandan nombre, fechas, plataformas, piezas mínimas por creador y guion. El presupuesto y la cantidad de creadores son sugerencias locales. No hay llamadas para publicar en el marketplace, enviar invitaciones o mensajes, contratar, pautar o pagar.
- El 13 de diciembre de 2026 se creó una única prueba en Kora Creators. La API devolvió el guion completo. El [listado de campañas](https://docs.sideshift.app/platform/oauth/campaigns/list-campaigns) encontró el identificador con el filtro `draft` y lo excluyó con `active`. El panel web agrupó la ficha en **Active** con la etiqueta **Off Marketplace**, sin creadores, publicaciones ni gasto. Es posible que los borradores del editor web aparezcan en otra pestaña. Publicar en el marketplace es una operación separada que Onda no habilita.
- Si el detalle omite el estado, Onda contrasta los dos filtros por identificador. Si ambos dan el mismo resultado, mantiene el estado sin confirmar. La visibilidad pública se comprobó manualmente para la prueba. Onda no supervisa cambios posteriores hechos en el panel del proveedor.
- Las diez propuestas iniciales tienen tres guiones específicos por idea. Las propuestas nuevas adaptan plantillas a su nombre, rubro, tipo y apertura. Las fechas son editables. El inicio sugerido es el día siguiente en UTC.
