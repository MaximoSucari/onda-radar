# ¿Conviene arrancar en Estados Unidos?

**Sí, para el primer piloto elegiría una tienda que ya venda y despache en EE. UU.** El cliente inicial sería un comerciante con cobros habilitados que busca su próximo producto. El equipo puede operar desde Buenos Aires. Así el hackathon se concentra en detectar una oportunidad y estimar si deja margen.

## Cuánto más grande es el mercado

Datos del Banco Mundial para 2024, último año con los tres indicadores disponibles para ambos países al 13 de diciembre de 2026.

| Indicador | EE. UU. | Argentina |
| --- | ---: | ---: |
| [Población](https://api.worldbank.org/v2/country/ARG;USA/indicator/SP.POP.TOTL?date=2024:2025&format=json) | 340,0 millones | 45,7 millones |
| [Personas que usan internet](https://api.worldbank.org/v2/country/ARG;USA/indicator/IT.NET.USER.ZS?date=2024:2025&format=json) | 94,7 % | 89,7 % |
| [Consumo de hogares e instituciones sin fines de lucro que los sirven](https://api.worldbank.org/v2/country/ARG;USA/indicator/NE.CON.PRVT.CD?date=2024:2025&format=json), millones de USD corrientes | 19.896.009 | 425.693 |

Al multiplicar población por uso de internet, la audiencia conectada estimada es **7,9 veces mayor**. El consumo nominal incluye servicios y compras presenciales. Como referencia específica, el [Census Bureau](https://www.census.gov/retail/ecommerce.html) estimó USD 347.300 millones en ventas minoristas online estadounidenses en el tercer trimestre de 2026, con ajuste estacional. Queda por medir la velocidad de venta rentable de cada producto.

## Cobros desde Argentina

Vender a estadounidenses no habilita automáticamente [Shopify Payments](https://help.shopify.com/es/manual/payments/shopify-payments/supported-countries) ni [Stripe Payments](https://stripe.com/global). Argentina no figura entre los países admitidos para el alta local. [Shopify EE. UU.](https://help.shopify.com/es/manual/payments/shopify-payments/supported-countries/united-states/requirements) verifica al negocio y exige una cuenta apta para recibir liquidaciones. [Stripe](https://support.stripe.com/questions/requirements-to-open-a-stripe-account-in-another-country?locale=en-US) exige, entre otros datos, entidad local para cuentas empresariales, identificación fiscal, domicilio y banco. Para una tienda argentina evaluaría [PayPal Empresas](https://www.paypal.com/ar/business) y [Express Checkout](https://help.shopify.com/es/manual/payments/paypal/common-issues), verificando país coincidente, elegibilidad, comisiones y retiros.

## Cómo refutar la apuesta

Para la demo compararía los mismos diez productos en ambos países. Contaría cuántos tienen dos proveedores independientes con precio y plazo comprobables, entrega en siete días o menos y margen de contribución positivo después de envío, cobro, devoluciones y adquisición. Excluiría casos con datos faltantes. Mantendría EE. UU. si supera a Argentina por al menos dos productos. Es un umbral propuesto. En un piloto autorizado validaría después cuántos días lleva concretar diez ventas rentables por mercado con igual presupuesto.

## Resultado observado en el prototipo

El [primer relevamiento local](../planes/us-vichy/radar.json) obtuvo bases compatibles con disponibilidad y precio para **4 de las 10 ideas iniciales en EE. UU. y 3 en Argentina**. En EE. UU. se trata de una sola integración, Printful, y en Argentina de dos catálogos, Praga y Proverbio. La muestra está limitada a lo que conectamos. Ningún mercado supera todavía el criterio más exigente de dos proveedores por producto con plazo y costo final comprobados. La ventaja de EE. UU. que sí pudimos probar es tener una base estampable con variantes y precios por API.

La [oficina de turismo de Miami](https://www.miamiandbeaches.com/getmedia/76091a1b-d61a-4db5-9dce-c0015c628830/2026_June_3_State_of_the_Industry.pdf#page=29) estimó 28,3 millones de visitantes en 2025. Ensayaría dos públicos adultos, residentes de Miami y viajeros que compran antes de salir. En Buenos Aires probaría un uso urbano en [piletas de verano](https://buenosaires.gob.ar/gcaba_historico/noticias/inicio-de-la-temporada-de-verano-de-las-piletas-publicas-portenas) frente a vacaciones en la costa. Esta segmentación es una hipótesis. Un visitante tampoco equivale a un cliente.

Con los supuestos del [plan de Miami](../planes/us-vichy/plan.json), pagar USD 200 por producir contenido requiere 18 ventas a USD 11,27 de contribución cada una. Si además asignamos un mes completo de [SideShift Starter](https://sideshift.app/plans/brands) a este producto, tras la prueba gratuita y con facturación mensual, USD 499 de costo fijo requieren **45 ventas**. Es una simulación de sensibilidad. Una tienda que ya paga la licencia puede tener un costo incremental de software menor.
