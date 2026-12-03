# Certificación C2C Getnet

## Leyenda

- **Operable:** se puede ejecutar hoy desde el sistema o desde la terminal.
- **No operable:** requiere una función, documento o dato que hoy no está implementado.
- **Requiere prueba real:** depende de obtener una transacción aprobada en UAT y usar sus datos reales.

## Preparación

1. Abrir el POS y comprobar acceso a la terminal UAT.
2. Verificar que el terminal esté conectado a Internet y en modo integrado C2C.
3. Abrir **Terminal Getnet** en Administración.
4. Usar `saleType: 1` como Compra afecta, salvo que se indique otro tipo.
5. Anotar para cada caso: hora, orden, `idPosTxs`, `operationId`, request, response, voucher y código mostrado por el POS.

## Casos transaccionales integrados

1. **Venta con crédito sin cuotas** - **Operable, requiere prueba real**
   Realizar una venta con tarjeta de crédito. La terminal debe pedir la tarjeta y entregar dos vouchers. La caja debe registrar el `operationId` y el estado aprobado.

2. **Venta con crédito con cuotas** - **Operable, requiere prueba real**
   Realizar una venta con tarjeta de crédito y seleccionar cuotas en el POS. Completar el pago y confirmar la aprobación y los vouchers.

3. **Venta con débito** - **Operable, requiere prueba real**
   Realizar una venta con tarjeta de débito. Completar el pago y confirmar los dos vouchers y el registro aprobado.

4. **Anulación con operación real y tarjeta de crédito** - **Operable, requiere prueba real**
   Tomar el `operationId` de una venta aprobada y ejecutar **Anular venta** desde Terminal Getnet con `printOnPos` según corresponda.

5. **Anulación con número de operación inválido** - **Operable**
   Ejecutar **Anular venta** con un `operationId` inexistente y confirmar `responseCode` distinto de `0` o `1007 - No existe transacción`.

6. **Anulación con tarjeta de débito** - **Operable, requiere prueba real**
   Anular una venta real aprobada con débito usando su `operationId` y confirmar los vouchers de anulación.

7. **Timeout esperando pago en pantalla Operar Tarjeta** - **Operable, requiere prueba real**
   Enviar una venta y no realizar ninguna acción en la terminal hasta que expire. Confirmar la cancelación y que la caja vuelve a estar disponible.

8. **Cancelar desde la caja mientras la venta se procesa** - **No operable**
   Hoy no existe un comando de cancelación C2C desde caja para detener una venta enviada. La caja solo puede cerrar el modal y consultar el estado.

9. **Cancelar desde el POS Getnet** - **Operable, requiere prueba real**
   Enviar una venta y cancelar desde la terminal. Confirmar que el estado final queda cancelado y que la caja puede iniciar otra venta.

10. **Cancelar sin finalizar el pago y reprocesar** - **Operable, requiere prueba real**
   Cancelar una operación antes de finalizarla, esperar el estado final y enviar una venta nueva. Confirmar que no queda bloqueada la caja.

11. **Devolución total con crédito** - **Operable, requiere prueba real**
   Obtener el código de autorización real y ejecutar **Devolver monto** con el monto total aprobado.

12. **Devolución total con débito** - **Operable, requiere prueba real**
   Usar una venta aprobada con débito, su código de autorización y el monto total. Ejecutar **Devolver monto**.

13. **Devolución parcial con crédito** - **Operable, requiere prueba real**
   Usar una venta aprobada con crédito y ejecutar una devolución por un monto menor al total.

14. **Devolución parcial con débito** - **Operable, requiere prueba real**
   Usar una venta aprobada con débito y ejecutar una devolución por un monto menor al total.

15. **Detalle de ventas con impresión** - **Operable, requiere prueba real**
   Activar `Imprimir en POS` y ejecutar **Detalle de ventas**. Confirmar voucher y respuesta con código `0` o `00`.

16. **Detalle de ventas sin impresión** - **Operable, requiere prueba real**
   Dejar `Imprimir en POS` desactivado y ejecutar **Detalle de ventas**. Confirmar que los datos aparecen en pantalla sin voucher.

17. **Consulta por `idPosTxs`** - **Operable**
   Copiar el `idPosTxs` de una operación y ejecutar **Consultar ID**. Confirmar estado, monto y `responseCode` final.

## Casos no integrados

18. **Salir manualmente del modo integrado** - **No operable desde la caja**
   Salir desde el menú del POS usando la clave del comercio. Anotar el comportamiento manual y no requiere un endpoint de caja.

19. **Salir del modo integrado desde caja** - **No operable**
   Hoy no existe un comando C2C implementado para desactivar el modo integrado desde software.

20. **Venta manual con crédito y débito** - **No operable desde la caja**
   Realizar en modo normal manual desde el POS. Requiere habilitar explícitamente ese caso no integrado con Getnet.

21. **Entrar al modo integrado desde terminal** - **No operable desde la caja**
   Conectar el terminal desde su menú manual. No requiere endpoint de caja, pero debe probarse el acceso del POS.

## Casos administrativos

22. **Cierre con impresión** - **Operable, requiere prueba real**
   Activar `Imprimir en POS` y ejecutar **Cierre**. Confirmar voucher resumen y código `0` o `00`.

23. **Cierre sin impresión** - **Operable, requiere prueba real**
   Desactivar `Imprimir en POS` y ejecutar **Cierre**. Confirmar el resumen en pantalla sin voucher.

24. **Polling USB COM** - **No operable**
   No aplica: la integración actual es Cloud to Cloud, no USB/COM.

25. **Polling C2C de terminal** - **Operable**
   Ejecutar **Reconocer terminal**. Confirmar respuesta del terminal asignado y sin datos secretos.

26. **Polling USB sin conexión** - **No operable**
   No aplica: no existe comunicación USB/COM.

27. **Polling C2C sin terminal disponible** - **Operable**
   Desconectar o detener la comunicación del POS y ejecutar **Reconocer terminal**. Debe terminar con timeout breve y permitir seguir usando la caja.

## Casos de comunicación

28. **Venta con POS desconectado de caja** - **Requiere validación real**
   Enviar una venta con el terminal desconectado del servicio C2C y registrar el timeout o respuesta de Getnet.

29. **Venta con POS sin Internet** - **Operable, requiere prueba real**
   Enviar una venta al POS desconectado de Internet y confirmar el mensaje de comunicación y la respuesta no aprobada.

## Reportería

30. **Reporte de vendedor** - **No operable**
   No hay comando C2C implementado para iniciar este reporte desde la caja.

31. **Reporte de propina** - **No operable**
   No hay comando C2C implementado para iniciar este reporte desde la caja.

32. **Reporte de parámetros** - **No operable**
   Revisarlo manualmente desde el menú del POS. No se implementa desde la caja actualmente.

33. **Reporte de datos SIM** - **No operable**
   Revisarlo manualmente desde el menú del POS. No se implementa desde la caja actualmente.

34. **Último comprobante** - **No operable**
   No hay interfaz C2C implementada para solicitar o duplicar el último comprobante. Existe el comando genérico de duplicados, pero debe probarse y enlazarse a una operación real.

35. **Duplicados** - **Operable, requiere prueba real**
   Usar el campo `Operation ID` y ejecutar **Duplicado** con una operación real aprobada. Confirmar el voucher duplicado.

## Evidencia mínima por caso

Guardar, cuando aplique:

- Fecha y hora.
- Número de orden o operación.
- Tipo de venta usado.
- `idPosTxs` y `operationId`.
- `printOnPos` activado o desactivado.
- Request sanitizado.
- Response inicial y final.
- Código HTTP y `responseCode`.
- Resultado visible en el POS.
- Voucher o impresión obtenida.
- Captura de la pantalla de la caja.
