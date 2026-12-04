# Certificación C2C Getnet

**Integración:** Cloud to Cloud (C2C) mediante API REST; no usamos SDK ni conexión USB.

**Estado:** ✅ Operable | ❌ No operable | ⚠️ Requiere prueba real

## Preparación

1. Confirmar terminal UAT conectado a Internet y en modo integrado.
2. Abrir `Administración > Terminal Getnet`.
3. Registrar por prueba: hora, orden, `idPosTxs`, `operationId`, request, response, código y voucher.

## Casos

| # | Prueba | Estado | Obligatorio | Cómo probar |
|---|---|---|---|---|
| 1 | Venta crédito sin cuotas | ✅ ⚠️ | Sí | Realizar venta con crédito; validar aprobación y dos vouchers. |
| 2 | Venta crédito con cuotas | ✅ ⚠️ | Sí | Realizar venta con crédito; elegir cuotas; validar aprobación y vouchers. |
| 3 | Venta débito | ✅ ⚠️ | Sí | Realizar venta con débito; validar aprobación y dos vouchers. |
| 4 | Anulación crédito real | ✅ ⚠️ | Sí | Usar el `operationId` de una venta aprobada; ejecutar **Anular venta**. |
| 5 | Anulación con operación inválida | ✅ | Sí | Ingresar un `operationId` inexistente; validar código distinto de `0`, preferentemente `1007`. |
| 6 | Anulación débito real | ✅ ⚠️ | Sí | Usar el `operationId` de una venta con débito aprobada; ejecutar **Anular venta**. |
| 7 | Timeout durante Operar Tarjeta | ✅ ⚠️ | Sí | Enviar venta y esperar sin tocar el POS; validar timeout y retorno a caja. |
| 8 | Cancelar desde caja (solo SDK) | — | No aplica | Fuera de alcance: usamos C2C por API, no SDK. |
| 9 | Cancelar desde el POS | ✅ ⚠️ | Sí | Enviar venta; cancelar en el POS; validar estado final cancelado. |
| 10 | Cancelar y reprocesar | ✅ ⚠️ | Sí | Cancelar una operación; esperar su estado final; enviar una nueva venta. |
| 11 | Devolución total crédito | ✅ ⚠️ | Sí | Usar código de autorización y monto total de una venta aprobada; ejecutar **Devolver monto**. |
| 12 | Devolución total débito | ✅ ⚠️ | Sí | Usar código de autorización y monto total de una venta con débito aprobada. |
| 13 | Devolución parcial crédito | ✅ ⚠️ | Sí | Usar código de autorización real y un monto menor al total. |
| 14 | Devolución parcial débito | ✅ ⚠️ | Sí | Usar código de autorización real y un monto menor al total. |
| 15 | Detalle con impresión | ✅ ⚠️ | Sí | Activar **Imprimir en POS** y ejecutar **Detalle de ventas**; validar voucher y código `0`. |
| 16 | Detalle sin impresión | ✅ ⚠️ | Sí | Desactivar impresión y ejecutar **Detalle de ventas**; validar datos en pantalla sin voucher. |
| 17 | Consulta por `idPosTxs` | ✅ | Sí | Copiar el `idPosTxs` y ejecutar **Consultar ID**; validar estado final y monto. |
| 18 | Salir manualmente integrado | ❌ | No | Ejecutarlo manualmente desde el menú del POS con clave comercio. |
| 19 | Salir integrado desde caja | ✅ | Sí | Ejecutar **Salir modo C2C** en Terminal Getnet y validar respuesta `c2cMode: false`. |
| 20 | Venta manual crédito/débito | ❌ | No | Ejecutar manualmente desde el POS normal. |
| 21 | Entrar modo integrado desde terminal | ✅ | Sí | Ejecutar **Entrar modo C2C** en Terminal Getnet o conectar desde el menú del POS. |
| 22 | Cierre con impresión | ✅ ⚠️ | Sí | Activar impresión y ejecutar **Cierre**; validar voucher resumen y código `0`. |
| 23 | Cierre sin impresión | ✅ ⚠️ | Sí | Desactivar impresión y ejecutar **Cierre**; validar resumen en pantalla. |
| 24 | Polling USB COM | ❌ | No | No aplica: integración actual Cloud to Cloud. |
| 25 | Polling terminal C2C | ✅ | Sí | Ejecutar **Reconocer terminal** y validar respuesta del terminal asignado. |
| 26 | Polling USB desconectado | ❌ | No | No aplica: no existe comunicación USB/COM. |
| 27 | Polling C2C sin terminal | ✅ ⚠️ | Sí | Desconectar terminal o detener comunicación; ejecutar **Reconocer terminal**; validar timeout breve. |
| 28 | Venta con POS desconectado de caja (solo SDK) | — | No aplica | Fuera de alcance: usamos C2C por API, no SDK. |
| 29 | Venta sin Internet | ✅ ⚠️ | Sí | Cortar Internet del POS; enviar venta; validar mensaje de comunicación y estado no aprobado. |
| 30 | Reporte vendedor | ❌ | No | Sin implementación C2C; probar manualmente desde el POS. |
| 31 | Reporte propina | ❌ | No | Sin implementación C2C; probar manualmente desde el POS. |
| 32 | Reporte parámetros | ❌ | No | Revisar manualmente desde menú POS. |
| 33 | Reporte datos SIM | ❌ | No | Revisar manualmente desde menú POS. |
| 34 | Último comprobante | ❌ | No | Sin implementación C2C directa; usar duplicados con operación real si aplica. |
| 35 | Duplicados | ✅ ⚠️ | No | Ingresar `Operation ID` real y ejecutar **Duplicado**; validar voucher. |

## Evidencia por caso

Guardar: fecha/hora, orden u operación, `idPosTxs`, `operationId`, `printOnPos`, request, response inicial/final, HTTP, `responseCode`, mensaje, voucher y captura.
