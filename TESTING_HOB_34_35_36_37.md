# Testing local HOB-34, HOB-35, HOB-36 y HOB-37

> Ambiente: local solamente. No ejecutar en producción.
>
> Antes de comenzar, guarda una copia de `server/prisma/dev.db`.

## Preparación

- [ ] Backend y frontend levantados con `npm run dev`.
- [ ] Ingresé con un usuario ADMIN o STAFF.
- [ ] Existe al menos una variante TCG con costo, precio, stock, barcode/SKU y vínculo PriceCharting.
- [ ] Revisé/configuré `POS_USD_CLP_RATE`.
- [ ] Revisé/configuré `POS_TRADE_IN_PERCENT`.
- [ ] Revisé/configuré `POS_TRADE_IN_HIGH_STOCK_PERCENT`.
- [ ] Revisé/configuré `POS_TRADE_IN_HIGH_STOCK_THRESHOLD`.
- [ ] Revisé/configuré los porcentajes de productos: sellado, abierto completo e incompleto.
- [ ] Revisé/configuré `POS_STORE_TRADE_IN_PERCENT`.
- [ ] Revisé/configuré `PRICECHARTING_API_TOKEN` si quiero probar sincronización real.
- [ ] No voy a probar C2C ni pagos con tarjeta en una venta de convención todavía.

## HOB-34: Negociación de precio en POS

- [ ] Agregué una variante TCG al carrito.
- [ ] Presioné `Negociar`.
- [ ] Se muestra el precio de lista.
- [ ] Se muestra el precio de mercado.
- [ ] Se muestra el piso/costo.
- [ ] Se muestra la edad del dato de mercado.
- [ ] Probé el botón `-5%`.
- [ ] Probé el botón `-10%`.
- [ ] Probé `Igualar mercado`.
- [ ] Probé `Redondear a mil`.
- [ ] Probé un precio válido sobre mercado.
- [ ] Probé un precio entre mercado y piso.
- [ ] Probé un precio bajo el piso.
- [ ] Probé el motivo `Cliente frecuente`.
- [ ] Probé el motivo `Volumen`.
- [ ] Probé el motivo `Condición`.
- [ ] Probé el motivo `Competencia`.
- [ ] Probé el motivo `Otro`.
- [ ] Aplicé el precio y el carrito muestra el precio negociado.
- [ ] Navegué a otra línea y regresé sin perder el precio.
- [ ] Recargué la página y el precio negociado se conserva.
- [ ] Completé una venta normal en efectivo con el precio negociado.
- [ ] Completé una venta normal por transferencia con el precio negociado.
- [ ] La venta persistió precio final y motivo.
- [ ] El inventario se descontó según corresponda.

## HOB-36: Tasación de intercambios

- [ ] Entré a una venta de convención.
- [ ] Presioné `Agregar intercambio`.

### Carta TCG vinculada

- [ ] Busqué una carta por nombre.
- [ ] Busqué una carta por número.
- [ ] Seleccioné una carta con vínculo PriceCharting.
- [ ] Se muestra el stock exacto vinculado.
- [ ] Probé condición NM.
- [ ] Probé condición LP.
- [ ] Probé condición MP.
- [ ] Probé condición HP.
- [ ] Probé condición DMG.
- [ ] Se recalculó la oferta al cambiar condición.
- [ ] Probé el porcentaje normal de intercambio.
- [ ] Probé el porcentaje de stock alto.
- [ ] Marcé `Gradeada`.
- [ ] Probé PSA 10.
- [ ] Probé PSA 9.
- [ ] Probé PSA 8.
- [ ] Probé PSA 7.
- [ ] Probé PSA 6.
- [ ] Modifiqué manualmente la oferta.
- [ ] Agregué la carta tasada al lote.

### Carta TCG manual

- [ ] Busqué una carta sin coincidencia.
- [ ] Usé `Tasar a mano`.
- [ ] Completé el nombre de la carta.
- [ ] Probé condición con tasación manual.
- [ ] Probé grado con tasación manual.
- [ ] Tasé una carta sin precio de mercado mediante oferta manual.

### Producto de tienda

- [ ] Busqué un producto existente.
- [ ] Probé estado `Sellado`.
- [ ] Probé estado `Abierto completo`.
- [ ] Probé estado `Incompleto`.
- [ ] Verifiqué que el cálculo usa precio de venta.
- [ ] Verifiqué que el cálculo usa costo.
- [ ] Verifiqué que el cálculo usa stock.
- [ ] Agregué el producto tasado al lote.

### Otra cosa

- [ ] Seleccioné `Otra cosa`.
- [ ] Completé una descripción.
- [ ] Probé cada categoría disponible.
- [ ] Probé destino `Lo vendo después`.
- [ ] Se requiere precio de venta estimado para inventario.
- [ ] Probé destino `Me lo quedo`.
- [ ] Subí una foto JPEG, PNG, WebP o GIF.
- [ ] Intenté mover artículos personales al inventario.
- [ ] Se pidió precio de venta a artículos personales sin reserva antes de moverlos.

## HOB-35: Venta de convención y pagos mixtos locales

- [ ] Agregué artículos al carrito.
- [ ] Negocié al menos un precio.
- [ ] Agregué uno o varios intercambios.
- [ ] Agregué efectivo.
- [ ] Agregué transferencia.
- [ ] Ajusté montos hasta que el saldo quedara exactamente en $0.
- [ ] Confirmé la venta.
- [ ] La venta quedó registrada.
- [ ] Los pagos quedaron registrados por método.
- [ ] Los artículos conservan precio final y motivo.
- [ ] Los intercambios quedaron asociados al lote.
- [ ] El stock de venta se descontó.
- [ ] Los artículos personales no quedaron inventariados automáticamente.
- [ ] El precio normal del inventario no cambió.
- [ ] El carrito quedó vacío después de completar la venta.
- [ ] Recargué y confirmé que no se conserva un carrito completado.

### Casos negativos de convención

- [ ] Dejé el saldo distinto de $0 y el sistema lo rechazó.
- [ ] Intenté pago con tarjeta y mostró el bloqueo C2C pendiente.
- [ ] Intenté agregar efectivo cero y fue rechazado.
- [ ] Intenté agregar efectivo negativo y fue rechazado.
- [ ] Intenté confirmar sin artículos y fue rechazado.
- [ ] Intenté confirmar sin pagos ni intercambios y fue rechazado.
- [ ] Intenté agregar una cosa al inventario sin precio de venta y fue rechazada.

## HOB-37: Precios en vivo

- [ ] Entré a `/admin/prices`.
- [ ] Se cargaron las variantes TCG de calidad.
- [ ] Se muestran costo, actual, sugerido y cambio.

### Sincronización

- [ ] Presioné `Sincronizar ahora`.
- [ ] La operación mostró estado de sincronización.
- [ ] Revisé si hubo datos parciales.
- [ ] Revisé el contador de variantes fallidas.
- [ ] Una variante sin vínculo conservó su mercado anterior.
- [ ] Una variante sin token conservó su mercado anterior.
- [ ] Abrí una variante y revisé el historial de 90 días.
- [ ] El gráfico muestra mercado cuando existe.
- [ ] El gráfico muestra costo.
- [ ] El gráfico muestra precio de venta.
- [ ] El historial se actualizó después de cambiar un precio.

### Filtros

- [ ] Probé `Revisión`.
- [ ] Probé `Suben`.
- [ ] Probé `Bajan`.
- [ ] Probé `Bajo costo`.
- [ ] Probé `Etiquetas`.
- [ ] Probé `Todas`.
- [ ] Cada filtro devuelve solo las variantes esperadas.

### Decisiones individuales

- [ ] Probé `Mantener`.
- [ ] El estado quedó como `KEPT/Mantenido`.
- [ ] Probé `Aceptar` sobre costo.
- [ ] El precio variante se actualizó al sugerido.
- [ ] Seleccioné una sugerencia bajo costo.
- [ ] `Aceptar` quedó bloqueado.
- [ ] El backend rechazó aceptar una sugerencia bajo costo.
- [ ] Guardé un precio manual válido.
- [ ] El precio variante quedó como `MANUAL/Manual`.
- [ ] Probé precio manual vacío y fue rechazado.
- [ ] Probé precio manual cero y fue rechazado.
- [ ] Probé deshacer una resolución.
- [ ] El precio volvió al anterior.
- [ ] La resolución desapareció y volvió a estado pendiente.

### Acción masiva

- [ ] Seleccioné varias variantes.
- [ ] Abrí `Acción masiva`.
- [ ] Probé `Mantener seleccionadas`.
- [ ] Probé `Aceptar sugeridos`.
- [ ] Se aplicaron solo las variantes elegibles.
- [ ] Las variantes bajo costo quedaron excluidas.
- [ ] El modal mostró aceptables y bajo costo antes de confirmar.

### Etiquetas

- [ ] Probé una variante con barcode o SKU.
- [ ] Al cambiar el precio se mostró la alerta de reimpresión.
- [ ] La alerta muestra el precio impreso anterior.
- [ ] La alerta muestra el nuevo precio actual.
- [ ] Presioné `Reimprimir`.
- [ ] La alerta de reimpresión quedó resuelta.

## Responsive y navegación

- [ ] Probé negociación en móvil.
- [ ] Probé negociación en tablet.
- [ ] Probé negociación en desktop.
- [ ] Probé tasación en móvil.
- [ ] Probé la venta de convención en móvil.
- [ ] Probé la venta de convención en desktop.
- [ ] Probé Precios en vivo en móvil.
- [ ] Probé Precios en vivo en desktop.
- [ ] Los botones y textos no se superponen.
- [ ] Los modales cierran y regresan correctamente.
- [ ] Los datos no se pierden al navegar entre carrito, negociación y convención.

## Pruebas automatizadas

- [ ] `npm run build` pasó.
- [ ] `npx prisma migrate status --schema=server/prisma/schema.prisma` pasó.
- [ ] Prueba POS pasó.
- [ ] Prueba de tasación pasó.
- [ ] Prueba de stock vinculado pasó.
- [ ] Prueba de configuración de tasación pasó.
- [ ] Prueba de precios pasó.

```bash
npm run build
npx prisma migrate status --schema=server/prisma/schema.prisma
npx vitest run src/app/pages/pos/POSPage.test.tsx src/app/components/pos/TradeInAppraisal.test.tsx server/src/routes/posTradeInStock.test.ts server/src/routes/tradeInSettings.test.ts server/src/routes/prices.test.ts
```

## Registro de incidencias

| Fecha | Flujo | Caso probado | Resultado | Evidencia / nota | Estado |
|---|---|---|---|---|---|
| | Negociación | | | | |
| | Tasación | | | | |
| | Convención | | | | |
| | Precios | | | | |

## Resultado final

- [ ] HOB-34 aprobado.
- [ ] HOB-35 aprobado para efectivo y transferencia.
- [ ] HOB-36 aprobado.
- [ ] HOB-37 aprobado.
- [ ] Sin errores críticos encontrados.
- [ ] C2C excluido explícitamente de esta ronda.
- [ ] No se probó ni escribió en producción.
