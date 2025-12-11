# Métodos de Pago y Conciliación

## Resumen

Las ventas tienen un campo `metodo_pago` que determina cómo se deben conciliar:

| Método de Pago | Conciliar Con | Dashboard |
|----------------|---------------|-----------|
| TRANSFERENCIA | Banco (TRF, Pago Movil entrante) | Conciliación |
| PAGO_MOVIL | Banco (TRF, Pago Movil entrante) | Conciliación |
| POS | Lotes POS (TDC, TDB) | Dashboard POS |
| ZELLE | **Bank of America** | TODO: Pendiente |

## Detalles por Método

### TRANSFERENCIA / PAGO_MOVIL
- Se concilian con movimientos bancarios entrantes
- El dashboard de Conciliación filtra automáticamente estas ventas
- Busca coincidencias por monto, fecha y referencia

### POS (Punto de Venta)
- Se concilian en el **Dashboard POS** separado
- Relaciona lotes de cierre POS con depósitos bancarios (TDC/TDB)
- Considera el delay de 1-3 días entre cierre y depósito
- Considera la comisión bancaria (~3-10%)

### ZELLE ⚠️ TODO
**Estado: Pendiente de implementar**

Las ventas con método ZELLE:
- Se relacionan **únicamente** con el banco **Bank of America**
- Es una relación simple 1:1 (venta → depósito)
- No requiere lógica compleja de matching

**Implementación sugerida:**
1. Crear filtro en reconciliación para ventas ZELLE
2. Buscar depósitos en cuenta Bank of America por:
   - Monto exacto o aproximado
   - Fecha (mismo día o +1 día)
3. Mostrar en sección separada del dashboard

**Nota:** Actualmente las ventas ZELLE se excluyen de la conciliación con banco nacional.

## Archivos Relacionados

- `reconciliation-function.js` - Filtro de métodos de pago (línea ~463)
- `dashboardPOS.js` - Conciliación de ventas POS
- `dashboard-reconciliacion.js` - Dashboard de conciliación general

---
Última actualización: 2025-12-04
