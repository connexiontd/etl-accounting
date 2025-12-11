# Guía de Uso: Sistema de Append Incremental con Detección de Duplicados

## 🎯 Resumen del Sistema

El sistema ahora funciona con **append incremental** en lugar de snapshots diarios:
- ✅ BigQuery es la fuente de verdad (datos históricos acumulativos)
- ✅ Google Sheets es buffer temporal
- ✅ Detección inteligente de duplicados (determinística)
- ✅ TEST_MODE para probar sin escribir a BigQuery
- ✅ Función para limpiar datos de prueba

---

## 📋 Campos Únicos por Hoja

El sistema usa estos campos para detectar duplicados:

| Hoja          | Campos Únicos                      |
|---------------|-----------------------------------|
| VENTA         | fecha + num_factura + monto       |
| POS           | fecha + lote + monto              |
| BANCO         | fecha + referencia + monto        |
| TRANSACCIONES | fecha + descripcion + monto       |
| CONTROL_CAJA  | fecha + tienda + concepto + monto |
| LOG           | fecha + execution_id              |

---

## 🧪 Fase 1: Testing con Datos de Prueba

### Paso 1: Llenar Google Sheets

Llena tus hojas (VENTA, POS, BANCO) con datos de prueba.

### Paso 2: Ejecutar en TEST MODE

```bash
# TEST MODE - NO escribe a BigQuery, solo muestra qué haría
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/?testMode=true

# O con JSON body
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/ \
  -H "Content-Type: application/json" \
  -d '{"testMode": true}'
```

**Respuesta esperada:**
```json
{
  "success": true,
  "executionId": "backup_1234567890_abc123",
  "duration": "12.45s",
  "stats": {
    "totalSheets": 7,
    "successful": 6,
    "totalRows": 150,
    "totalInserted": 150,
    "totalDuplicates": 0
  },
  "results": [
    {
      "sheetName": "VENTA",
      "tableName": "venta_backup",
      "rowCount": 50,
      "testMode": true,
      "stats": {
        "total": 50,
        "inserted": 50,
        "skipped": 0,
        "duplicates": 0
      }
    }
  ]
}
```

### Paso 3: Revisar Logs

Revisa los logs para ver qué haría:

```bash
gcloud functions logs read backupSheetsToBigQuery \
  --region=us-central1 --gen2 --limit=100
```

Busca líneas como:
```
[TEST MODE] Se habrían insertado 50 registros
Análisis completado: 50 registros para insertar, 0 duplicados detectados
```

---

## ✅ Fase 2: Ejecución Real

Una vez que estés satisfecho con el test:

### Paso 1: Ejecutar Backup Real

```bash
# SIN testMode - Escribe a BigQuery
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/
```

### Paso 2: Verificar en BigQuery

```bash
# Ver datos en BigQuery
bq query --use_legacy_sql=false "
SELECT backup_execution_id, COUNT(*) as rows
FROM \`gen-lang-client-0842380904.empresa_accounting.venta_backup\`
GROUP BY backup_execution_id
ORDER BY backup_execution_id DESC
"
```

### Paso 3: Ejecutar de Nuevo (Test de Duplicados)

Ejecuta el backup de nuevo **sin modificar Google Sheets**:

```bash
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/
```

**Resultado esperado:**
```json
{
  "stats": {
    "totalInserted": 0,
    "totalDuplicates": 150
  }
}
```

✅ **Perfecto!** Todos los registros fueron detectados como duplicados.

---

## 🧹 Fase 3: Limpiar Datos de Prueba

Si necesitas eliminar datos de prueba de BigQuery:

### Opción 1: Eliminar por Execution ID

```bash
# Eliminar solo datos de una ejecución específica
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/cleanupTestData \
  -H "Content-Type: application/json" \
  -d '{
    "confirm": "DELETE_TEST_DATA",
    "executionId": "backup_1234567890_abc123",
    "tables": "all"
  }'
```

### Opción 2: Eliminar Tabla Específica

```bash
# Limpiar solo tabla VENTA
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/cleanupTestData \
  -H "Content-Type: application/json" \
  -d '{
    "confirm": "DELETE_TEST_DATA",
    "tables": ["VENTA"]
  }'
```

### Opción 3: Eliminar TODAS las Tablas

⚠️ **¡CUIDADO!** Esto elimina TODOS los datos:

```bash
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/cleanupTestData \
  -H "Content-Type: application/json" \
  -d '{
    "confirm": "DELETE_TEST_DATA",
    "tables": "all"
  }'
```

---

## 🚀 Uso en Producción

Una vez probado y limpiado:

### Backup Automático Diario

El Cloud Scheduler ejecuta automáticamente a las 2:00 AM:

```bash
# Ver estado del scheduler
gcloud scheduler jobs describe daily-sheets-backup --location=us-central1

# Ejecutar manualmente (sin esperar horario)
gcloud scheduler jobs run daily-sheets-backup --location=us-central1
```

### Agregar Datos Nuevos

Simplemente agrega nuevas filas a Google Sheets. En el próximo backup:
- ✅ Registros nuevos se insertarán
- ⏭️ Duplicados se omitirán automáticamente
- 📊 Verás stats en la respuesta

---

## 📊 Monitoreo

### Ver Historial de Backups

```sql
SELECT 
  backup_execution_id,
  backup_date,
  COUNT(*) as total_rows
FROM `gen-lang-client-0842380904.empresa_accounting.venta_backup`
GROUP BY backup_execution_id, backup_date
ORDER BY backup_date DESC
LIMIT 10;
```

### Ver Duplicados Detectados

Los logs muestran duplicados detectados:

```bash
gcloud functions logs read backupSheetsToBigQuery \
  --region=us-central1 --gen2 \
  --filter="duplicados detectados"
```

### Estadísticas por Hoja

```sql
SELECT 
  'venta' as hoja,
  COUNT(*) as total_registros,
  COUNT(DISTINCT backup_execution_id) as num_backups,
  MIN(backup_date) as primer_backup,
  MAX(backup_date) as ultimo_backup
FROM `gen-lang-client-0842380904.empresa_accounting.venta_backup`

UNION ALL

SELECT 
  'pos' as hoja,
  COUNT(*) as total_registros,
  COUNT(DISTINCT backup_execution_id) as num_backups,
  MIN(backup_date) as primer_backup,
  MAX(backup_date) as ultimo_backup
FROM `gen-lang-client-0842380904.empresa_accounting.pos_backup`;
```

---

## 🎓 Ejemplos de Flujo Completo

### Ejemplo 1: Primera Vez

```bash
# 1. Llenar Google Sheets con 100 registros de prueba
# 2. Probar en TEST MODE
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/?testMode=true

# 3. Ver logs
gcloud functions logs read backupSheetsToBigQuery --region=us-central1 --gen2 --limit=50

# 4. Ejecutar real
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/

# 5. Verificar en BigQuery
bq query --use_legacy_sql=false "SELECT COUNT(*) FROM \`gen-lang-client-0842380904.empresa_accounting.venta_backup\`"

# 6. Limpiar datos de prueba
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/cleanupTestData \
  -H "Content-Type: application/json" \
  -d '{"confirm": "DELETE_TEST_DATA", "tables": "all"}'
```

### Ejemplo 2: Agregar Datos Nuevos

```bash
# 1. Ya tienes 100 registros en BigQuery
# 2. Agregas 50 registros nuevos a Google Sheets
# 3. Ejecutar backup
curl -X POST https://backupsheetstobigquery-l42a6rdlyq-uc.a.run.app/

# Resultado:
# - totalInserted: 50 (los nuevos)
# - totalDuplicates: 100 (los que ya existían)
# - Total en BigQuery: 150 registros
```

---

## 🔧 Configuración Avanzada

### Ajustar Umbrales de Duplicados

Editar `/home/pc-ll/etl-accounting/functions/config.js`:

```javascript
DUPLICATE_DETECTION: {
  EXACT_MATCH_THRESHOLD: 0.98,  // 98% similarity = duplicado
  AI_ANALYSIS_THRESHOLD: 0.85,   // 85% similarity = analizar con IA (Fase 2)
  AMOUNT_TOLERANCE: 0.05,         // ±5% tolerancia en montos
  DATE_TOLERANCE_DAYS: 1          // ±1 día tolerancia en fechas
}
```

### Ver Detalles de Duplicados

La respuesta incluye los primeros 10 duplicados detectados:

```json
{
  "duplicateDetails": [
    {
      "record": {
        "fecha": "2025-01-15",
        "num_****": "123",
        "monto": 1500.00
      },
      "reason": "Duplicado exacto",
      "confidence": 0.99
    }
  ]
}
```

---

## ❓ Troubleshooting

### Problema: Muchos duplicados detectados incorrectamente

**Solución:** Ajustar umbrales en `config.js`:
- Aumentar `AMOUNT_TOLERANCE` si montos varían ligeramente
- Aumentar `DATE_TOLERANCE_DAYS` si fechas son aproximadas

### Problema: Duplicados no detectados

**Solución:** 
- Verificar que los campos únicos estén correctamente definidos en `config.js`
- Revisar logs para ver similarity scores

### Problema: Función muy lenta

**Solución:**
- Es normal la primera vez (analiza todos los registros)
- Subsecuentes ejecuciones son más rápidas (solo nuevos registros)

---

## 📞 Endpoints Disponibles

| Endpoint                     | Método | Descripción                  |
|------------------------------|--------|------------------------------|
| `/`                          | POST   | Backup principal             |
| `/?testMode=true`            | POST   | Backup en modo test          |
| `/healthCheck`               | GET    | Verificar salud del sistema  |
| `/cleanupTestData`           | POST   | Limpiar datos de prueba      |

---

## 🎯 Próximos Pasos (Fase 2)

En la próxima fase agregaremos:
- ✨ Análisis con Claude IA para casos ambiguos
- 🧹 Limpieza anual automática de Google Sheets
- 🔄 Sistema de reconciliación bancos ↔ POS
- 📊 Tablas de tracking (decisions, conflicts)

---

**¿Necesitas ayuda?** Revisa los logs:
```bash
gcloud functions logs read backupSheetsToBigQuery --region=us-central1 --gen2 --limit=100 --follow
```
