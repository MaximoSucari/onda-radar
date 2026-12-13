# Cotizaciones y negociación

[Abrir la bandeja del tablero](http://127.0.0.1:4173/?suppliers=8bad003c3674&quotes=1) · [Probar con dos respuestas simuladas](http://127.0.0.1:4173/?suppliers=8bad003c3674&quotes=1&example=1) · [Ver la captura](cotizaciones.png)

## Recorrido para la demo

1. En **Comparar proveedores**, elegí **Pedir y comparar cotizaciones**. Usá **Ver ejemplo** para comparar dos respuestas ficticias sin conexión al correo. El ejemplo no guarda nada ni permite enviar.
2. Con 100 ventas, compará el costo de los pedidos. En el ejemplo, el menor precio por pieza deja menos efectivo porque tiene más gastos de preparación y flete.
3. Elegí **Preparar contraoferta**. El agente redacta en inglés una solicitud de bonificación del flete. Podés cambiar el texto y el volumen. Para volver a la bandeja real, elegí **Salir de la demo**.

## Pedir un presupuesto

Seleccioná un proveedor. La cantidad sugerida considera la unidad de venta, paquetes, mínimos y escalas públicas. En los productos físicos se sugiere entrega en Miami, FL 33101. Verificá la referencia del producto, el destino, la cantidad y cualquier dato de firma antes de aprobar.

El [directorio inicial](../data/contactos-usa.json) contiene 11 buzones comerciales con enlaces a las fuentes. Si falta un buzón, **Buscar correo oficial** hace una consulta web con Codex. Se buscan direcciones genéricas del mismo dominio que la ficha. Si la primera lectura no expone la dirección en el fragmento visible, se solicita una segunda lectura independiente de la página. Onda identifica el resultado como sugerido. Si el agente no lo confirma, queda disponible la carga manual. En directorios como Faire y Thomasnet usá el correo comercial del vendedor, si lo tenés.

En **Revisar mensaje** se exhiben remitente, destinatario, asunto con identificador de hilo y cuerpo completo con enlaces. Se admite un solo destinatario por vez, sin copias ni adjuntos. Para enviar hay que confirmar la revisión y aprobar expresamente ese correo. Cada contraoferta requiere otra aprobación. Cambiar el mensaje, el destinatario, la cuenta o la versión de la conversación invalida la autorización. La revisión dura 15 minutos. **Volver a editar** descarta la autorización y conserva el borrador local.

## Dos formas de usar Gmail

- **Manual**. Tras **Aprobar y abrir Gmail**, revisá la cuenta, la firma que agrega tu cliente y el mensaje antes de enviarlo en Gmail. El texto del borrador se pasa al redactor en la URL y puede quedar en el historial del navegador. Si bloqueaste la ventana, podés reabrir el borrador desde el panel. Después de enviarlo, marcá **Confirmo que lo envié** en Onda. Usá **Cargar respuesta** para pegar el texto recibido.
- **Directo**. Tocá **Conectar Gmail** en la bandeja local. Si Google lo permite, generá una [contraseña de aplicación](https://support.google.com/accounts/answer/185833) y escribila únicamente en el formulario local. La cuenta debe admitir SMTP e IMAP. No uses la contraseña habitual ni pegues credenciales en un chat. Onda verifica los accesos sin enviar correos y mantiene la contraseña de aplicación en memoria hasta desconectar o detener el servidor. Cerrar la pestaña no detiene el servidor. Para revocar la contraseña, administrala en tu cuenta de Google. Cada **Aprobar y enviar** solicita un único envío SMTP. La aceptación del servidor no acredita entrega.

Para un servidor de correo propio, copiá la sección de correo de [la configuración de ejemplo](../.env.example) al archivo privado `.env` y reiniciá el servidor. El remitente es la dirección de autenticación. Se utiliza TLS con verificación de certificados. Las opciones predeterminadas son SMTP 465 e IMAP 993. También se admiten los puertos 587 y 143 con STARTTLS obligatorio. Un envío incierto queda bloqueado hasta que revises la carpeta Enviados y registres qué pasó.

## Comparar y negociar

- Con IMAP configurado, **Sincronizar correo** busca respuestas de texto en la bandeja de entrada. Mientras esta pantalla esté visible se consulta cada dos minutos. Se revisan hasta 32 hilos y las 12 últimas coincidencias por hilo. Deben coincidir el correo del proveedor, tu cuenta, la fecha y el código del asunto. Se omiten los adjuntos, HTML sin texto, autorrespuestas y mensajes con señales de autenticación fallida. Los mensajes de otra dirección o con asunto cambiado se pueden cargar manualmente.
- El extractor local en inglés y español propone datos para revisar. Pegá solo el texto de la propuesta si recibiste un PDF. Confirmá alcance, moneda, precio por paquete, piezas por paquete, cantidad, mínimo, flete, preparación, vigencia y plazo total en días hábiles. Usá cero exclusivamente para cargos confirmados como gratuitos. Revisá aparte impuestos, muestras, requisitos y rubros extra.
- **Confirmar y comparar** calcula el resultado estimado con el pedido exacto de cada proveedor, sin extrapolar precios a otro volumen. Solo se considera la última respuesta por proveedor. Las propuestas incompletas, vencidas o insuficientes quedan fuera de la recomendación. El criterio principal es el mayor efectivo restante al cierre del mes. A igual caja, gana el menor plazo total y luego el mayor resultado.
- **Negociar** prepara un mensaje editable para aclarar datos pendientes, bonificar preparación o flete, o sugerir un descuento del 5 %. **Usar oferta en proyecto** guarda los costos para la simulación. No autoriza compras, reservas, pagos ni aceptación de condiciones.

## Privacidad y pruebas

La carpeta privada `.onda/quotes/` guarda la dirección sugerida, los borradores revisados, las respuestas y las condiciones locales en archivos con permisos restringidos. Los textos se guardan sin cifrado adicional en la máquina. Esta carpeta queda fuera de Git y de la entrega. La conexión temporal no guarda la contraseña en archivos. La configuración persistente por `.env` sí conserva credenciales locales y debe mantenerse privada.

`npm test` prueba el transporte, la sesión, los permisos, la negociación y el cálculo. `npm run smoke:quotes` usa un navegador aislado, un directorio temporal y transporte simulado. No necesita credenciales. La prueba cubre cambios de mensaje, aprobación individual, comparación de dos respuestas, contraoferta, selección para el proyecto y anchos móviles.
