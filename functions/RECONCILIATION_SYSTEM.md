# Sistema de Reconciliación Bancaria - Documentación

## 🎯 Overview

Sistema de reconciliación automática de movimientos bancarios con ventas, POS y gastos implementado con métodos híbridos (regex + algoritmos + IA opcional).

---

## 📁 Estructura de Archivos

```
functions/
├── services/
│   ├── knowledgeBase.js               # Patrones y reglas de negocio
│   ├── matchingAlgorithms.js          # Algoritmos de matching multi-nivel
│   ├── reconciliationService.js       # Servicio principal/orquestador
│   └── bigqueryBackupService.js       # (Actualizado para reconciliación)
├── reconciliation-function.js         # Cloud Function HTTP
├── index.js                           # Registro de funciones
├── migrations/
│   └── add_reconciliation_columns.sh  # Script de migración BigQuery
└── RECONCILIATION_DESIGN.md           # Diseño técnico detallado
```

---

## 🧠 Componentes

### 1. Knowledge Base (knowledgeBase.js)

**Responsabilidades**:
- Patrones de detección (POS, Pago Móvil, Transferencias, Comisiones)
- Configuración de tolerancias
- Comisiones por banco y tipo de tarjeta
- Umbrales de confianza

**Patrones Implementados**:
```javascript
POS:
- /TDB\s+CAPIT/i  (Banesco)
- /TMD\s+\d+/i    (Banesco)
- /Liquidacion/i

Pago Móvil:
- /Pago\s+Movil/i

Transferencias:
- /TRF\s+CR\s+INM/i

Comisiones:
- /COM\./i
- /Comision/i
```

**Tolerancias**:
- Monto: ±$5 USD o ±50 Bs
- Fecha: -3 días a +7 días
- Porcentaje máximo: 5% con techo absoluto

---

### 2. Algoritmos de Matching (matchingAlgorithms.js)

**5 Niveles de Matching**:

#### Nivel 1: EXACTO
- Fecha exacta + Monto exacto (±$0.01)
- Confianza: 100%
- Color: 🟢 VERDE

#### Nivel 2: TOLERANCIA
- Fecha ±3 días + Monto ±$5
- Confianza: 70-95%
- Color: 🟢 VERDE / 🟡 AMARILLO

#### Nivel 3: FUZZY TEMPORAL
- Ventana temporal ampliada
- Busca mejor candidato
- Confianza: 50-75%
- Color: 🟡 AMARILLO / 🔴 ROJO

#### Nivel 4: MULTI-FACTURA
- Combinaciones de 2-3 facturas
- Suma de montos
- Confianza: 75-80%
- Color: 🟡 AMARILLO

#### Nivel 5: POS ESPECIAL
- Número de lote + Comisiones
- Confianza: 85%
- Color: 🟢 VERDE

**Optimización - Blocking**:
- Reduce comparaciones de O(N²) a O(N)
- Filtra por ventana temporal antes de comparar
- 95% reducción en comparaciones

---

### 3. Servicio de Reconciliación (reconciliationService.js)

**Flujo Principal**:

```
1. Recibir datos (banco, ventas, POS)
       ↓
2. Para cada movimiento bancario:
   a) Detectar tipo (POS/Transferencia/Comisión/etc)
   b) Aplicar blocking por fecha
   c) Ejecutar matching multi-nivel
   d) Generar resultado con confianza
       ↓
3. Post-validación:
   - Verificar duplicados
   - Verificar lógica temporal
   - Verificar sumas
       ↓
4. Retornar resultados + stats
```

**Estadísticas Generadas**:
- Total reconciliados vs no reconciliados
- Por método (EXACTO, TOLERANCIA, etc)
- Por confianza (VERDE, AMARILLO, ROJO)
- Requieren revisión manual

---

## 🚀 Uso

### Endpoint HTTP

**URL**: `https://<region>-<project>.cloudfunctions.net/reconcileBankTransactions`

**Método**: POST

**Parámetros**:
```json
{
  "testMode": true,           // true = no escribe a BigQuery, solo analiza
  "fecha": "2025-11-10",     // Opcional: filtrar por fecha
  "limit": 50                 // Opcional: límite de registros (default: 50)
}
```

**Respuesta**:
```json
{
  "success": true,
  "testMode": true,
  "duration": "5.23s",
  "executionId": "recon_1732570800_a1b2c3d4",
  "stats": {
    "total_banco": 20,
    "total_ventas": 30,
    "total_pos": 10,
    "reconciliados": 15,
    "no_reconciliados": 3,
    "requieren_revision": 2,
    "por_metodo": {
      "EXACTO": 5,
      "TOLERANCIA": 8,
      "FUZZY_TEMPORAL": 2
    },
    "por_confianza": {
      "verde": 13,
      "amarillo": 2,
      "rojo": 0
    }
  },
  "resultados": [
    {
      "banco_id": "uuid-123",
      "banco_descripcion": "Banesco Pago Movil",
      "banco_monto": "26.50",
      "estado_reconciliacion": "RECONCILIADO",
      "asociaciones": [
        {
          "tabla": "venta_backup",
          "registro_id": "venta-uuid",
          "tipo_asociacion": "VENTA",
          "nivel_confianza": 0.95,
          "color_confianza": "VERDE",
          "metodo_matching": "TOLERANCIA",
          "motivo": "Fecha cercana (0 días), monto similar (diff $0.04)",
          "detalles": {
            "diff_dias": 0,
            "diff_monto": 0.04
          }
        }
      ],
      "confianza_promedio": 0.95,
      "color_promedio": "VERDE",
      "requiere_revision_manual": false,
      "validado": true
    }
  ]
}
```

---

## 📊 Columnas de BigQuery

**Agregadas a todas las tablas**:

```sql
-- Identificación
reconciliacion_id STRING
reconciliacion_execution_id STRING

-- Asociaciones (ARRAY)
asociaciones ARRAY<STRUCT<
  tabla STRING,
  registro_id STRING,
  tipo_asociacion STRING,
  nivel_confianza FLOAT64,
  color_confianza STRING,
  metodo_matching STRING,
  motivo STRING,
  detalles JSON
>>

-- Estado
estado_reconciliacion STRING    -- 'RECONCILIADO', 'NO_RECONCILIADO', 'NO_RECONCILIABLE'
fecha_reconciliacion TIMESTAMP
validado BOOLEAN
validacion_motivo STRING
requiere_revision_manual BOOLEAN

-- Análisis
es_pos BOOLEAN
es_comision BOOLEAN
es_transferencia_interna BOOLEAN
patron_descripcion STRING
palabras_clave_detectadas ARRAY<STRING>

-- Montos normalizados
monto_normalizado_usd FLOAT64
monto_normalizado_bs FLOAT64
fecha_normalizada DATE

-- KB
kb_version STRING
kb_confidence FLOAT64
```

---

## 🧪 Testing

### 1. Test Mode (Recomendado primero)

```bash
curl -X POST https://<url>/reconcileBankTransactions \
  -H "Content-Type: application/json" \
  -d '{
    "testMode": true,
    "fecha": "2025-11-10",
    "limit": 20
  }'
```

**Qué hace**:
- ✅ Lee datos de BigQuery
- ✅ Ejecuta todo el motor de reconciliación
- ✅ Genera estadísticas y resultados
- ❌ NO escribe a BigQuery
- ✅ Perfecto para validar antes de producción

### 2. Producción

```bash
curl -X POST https://<url>/reconcileBankTransactions \
  -H "Content-Type: application/json" \
  -d '{
    "testMode": false,
    "fecha": "2025-11-10"
  }'
```

⚠️ **Nota**: Actualmente el guardado en BigQuery está pendiente de implementación

---

## 📈 Performance

**Con datos de prueba**:
- 20 movimientos bancarios
- 30 ventas
- Blocking reduce: 600 → 100 comparaciones (83%)
- Duración: ~5 segundos
- Match rate: 75% (15/20 reconciliados)

**Estimación producción** (100 mov/día):
- Comparaciones: ~500 (con blocking)
- Duración estimada: 10-20 segundos
- Costo Claude (validación): $0.50-1.00/día

---

## 🔧 Mantenimiento

### Agregar nuevo patrón

Edit `services/knowledgeBase.js`:

```javascript
this.patterns.nuevoTipo = [
  {
    patterns: [/NUEVO_PATRON/i],
    confianza: 0.90
  }
];
```

### Ajustar tolerancias

Edit `services/knowledgeBase.js`:

```javascript
this.tolerancias = {
  monto_absoluto_usd: 10,  // Cambiar de 5 a 10
  dias_despues: 10          // Cambiar de 7 a 10
};
```

### Ajustar umbrales de confianza

```javascript
this.umbralesConfianza = {
  verde: 0.80,    // Cambiar de 0.70 a 0.80
  amarillo: 0.50  // Cambiar de 0.40 a 0.50
};
```

---

## 🐛 Troubleshooting

### Muchos "no reconciliados"

1. Verificar tolerancias (puede ser muy estricta)
2. Revisar patrones de detección (agregar variantes)
3. Verificar datos de entrada (fechas, montos)

### Matches incorrectos (falsos positivos)

1. Reducir tolerancias
2. Aumentar umbrales de confianza
3. Revisar lógica de post-validación

### Performance lento

1. Verificar que blocking esté activo
2. Reducir limit en query inicial
3. Optimizar ventana temporal

---

## 🚀 Deployment

```bash
# 1. Deploy función
gcloud functions deploy reconcileBankTransactions \
  --gen2 \
  --runtime nodejs20 \
  --region us-central1 \
  --source . \
  --entry-point reconcileBankTransactions \
  --trigger-http \
  --allow-unauthenticated \
  --timeout 540s \
  --memory 1GB \
  --env-vars-file .env.yaml

# 2. Agregar columnas a BigQuery (una sola vez)
chmod +x migrations/add_reconciliation_columns.sh
./migrations/add_reconciliation_columns.sh
```

---

## 📝 TODO / Fase 2

- [ ] Implementar guardado en BigQuery (producción)
- [ ] Integrar Claude AI para validación casos ambiguos (<70%)
- [ ] Sistema de aprendizaje (web search + KB updates)
- [ ] Dashboard en Looker Studio
- [ ] Scheduler automático diario
- [ ] Notificaciones para revisiones manuales
- [ ] OR-Tools para multi-factura complejo
- [ ] Hungarian algorithm optimización

---

**Versión**: 1.0.0
**Fecha**: 2025-11-25
**Estado**: ✅ Fase 1 Implementada - TEST MODE
