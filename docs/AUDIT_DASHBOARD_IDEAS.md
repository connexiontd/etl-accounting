# Ideas para Dashboard de Auditoría

Fecha: 2025-12-04

## Contexto

El sistema tiene 3 fuentes de datos:
- **Banco**: La verdad (lo que realmente entró/salió)
- **Ventas**: Facturas emitidas (entrada humana)
- **Declaraciones/Transacciones**: Lo que reportan los trabajadores (entrada humana)

---

## Opción A: Panel de Discrepancias (IMPLEMENTADA)

Una sola vista con indicadores de alerta que responden preguntas clave:

| Indicador | Qué detecta | Utilidad |
|-----------|-------------|----------|
| **POS Declarado vs Banco** | Diferencia entre lo que dicen que vendieron en POS y lo que realmente entró | Detecta si declaran más de lo que entró |
| **Efectivo Declarado vs Depositado** | Cash que se reportó vs cash que llegó al banco | Detecta faltantes de caja |
| **Ventas Sin Soporte** | Facturas emitidas sin ningún movimiento bancario asociado | Ventas ficticias o cobros no reportados |
| **Depósitos Sin Origen** | Dinero que entró al banco sin factura ni declaración | Ingresos no justificados |

---

## Opción B: Comparativo por Trabajador (FUTURA)

Una tabla que muestra por cada persona que declara:
- Total declarado (POS + Efectivo + Otros)
- Total encontrado en banco
- Diferencia neta
- % de coincidencia

**Útil para:** identificar quién tiene más errores o discrepancias consistentes

### Implementación sugerida:
- Agregar campo `trabajador` o `usuario` en las declaraciones
- Agrupar por trabajador en el backend
- Mostrar ranking de discrepancias

---

## Opción C: Timeline de Flujo de Caja (FUTURA)

Vista cronológica que muestra:
```
DÍA → Ventas Facturadas → Declarado por Trabajador → Entrada Banco
      $1,500            → $1,450                    → $1,400
                          [!] -$50                    [!] -$50
```

**Útil para:** ver dónde se "pierde" dinero en el proceso

### Implementación sugerida:
- Gráfico de Sankey o flujo
- Mostrar "fugas" en cada etapa
- Drill-down por categoría (POS, efectivo, transferencias)

---

## Opción D: Alertas Automáticas (FUTURA)

Sistema de notificaciones cuando se detectan anomalías:

1. **Umbral de discrepancia**: Alertar si diferencia > X%
2. **Patrones sospechosos**: Mismo monto repetido, horarios inusuales
3. **Tendencias**: Discrepancias crecientes en el tiempo

### Implementación sugerida:
- Cloud Scheduler que ejecuta análisis diario
- Envío de notificaciones (email, webhook, Telegram)
- Dashboard de alertas históricas

---

## Opción E: Análisis Histórico (FUTURA)

Comparativos entre períodos:
- Semana actual vs semana anterior
- Mes actual vs mes anterior
- Tendencias de discrepancias

### Métricas sugeridas:
- % de conciliación automática (mejora del sistema)
- Tiempo promedio de resolución de pendientes
- Categorías con más problemas

---

## Notas de Implementación

### Prioridad sugerida:
1. Opción A - Panel de Discrepancias (base)
2. Opción B - Por trabajador (si hay datos de usuario)
3. Opción E - Histórico (cuando haya suficientes datos)
4. Opción D - Alertas (automatización)
5. Opción C - Timeline (visualización avanzada)

### Dependencias técnicas:
- BigQuery o agregaciones Firestore para históricos
- Campo de usuario/trabajador para Opción B
- Cloud Scheduler para Opción D
