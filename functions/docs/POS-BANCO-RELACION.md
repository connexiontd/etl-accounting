# Relación Cierre POS → Depósito Banco

## Flujo de Operación

```
DÍA 1 (Cierre POS):
┌─────────────────────────────────────────────────────────┐
│ CIERRE POS (ventas con tarjeta del día)                 │
├─────────────────────────────────────────────────────────┤
│ - Se genera al final del día en el terminal             │
│ - Contiene: Lote, Terminal, Total transacciones         │
│ - Tipos: TDC (crédito), TDB (débito), MAESTRO, MASTER   │
└─────────────────────────────────────────────────────────┘
                          ↓
                    1-3 días después
                          ↓
DÍA 2-4 (Depósito Banco):
┌─────────────────────────────────────────────────────────┐
│ DEPÓSITO EN CUENTA BANCARIA                             │
├─────────────────────────────────────────────────────────┤
│ - Monto = Total POS - Comisión bancaria (~3-10%)        │
│ - Descripción incluye: Terminal y Número de Lote        │
│ - Ejemplo: "TDC 0056267232 L.000128 20251106"           │
└─────────────────────────────────────────────────────────┘
```

## Campos Clave para Conciliar

| Campo Cierre POS | Campo Depósito Banco | Ejemplo |
|------------------|---------------------|---------|
| Número de Lote | L.XXXXXX en descripción | L.000250 |
| Terminal/Afiliación | Número en descripción | 0056267232 |
| Fecha cierre | Fecha depósito +1-3 días | 06/11 → 07-09/11 |
| Total ventas | Monto - comisión | 178,419 → ~160,000 |

## Ejemplo Real (06/11/2025)

### Cierre POS BANESCO PINCONORTE
- Lote: 000250
- Terminal: J-500977760
- Total: Bs 178,419.29 (7 compras)

### Cierre POS BANCRECER ALFREDO
- Terminal: 0086323770
- Crédito: 355 transacciones
- Débito: 403 transacciones

## Notas Importantes

1. **Delay de depósito**: Los fines de semana (Sab/Dom) se depositan Lun/Mar
2. **Comisiones**: Varían por banco y tipo de tarjeta (3-10%)
3. **Conciliación**: Buscar por número de lote en descripción del banco
4. **Dashboard POS**: Usa rangos amplios (7+ días) para capturar el delay

## Archivos Fuente

Los cierres POS vienen en formato:
- PDF: Ticket de cierre del terminal (ej: `06-PV-BANESCO PINCONORTE.pdf`)
- El sistema actualmente NO procesa estos PDFs automáticamente
- Los depósitos bancarios sí se procesan desde archivos XLS/Excel del banco
