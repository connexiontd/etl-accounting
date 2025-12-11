-- ============================================
-- MIGRACIÓN SCHEMAS BIGQUERY - Sistema de Conciliación Inteligente
-- Fecha: 2025-11-27
-- Dataset: empresa_accounting
-- Location: us-central1
-- ============================================

-- ============================================
-- PASO 1: AGREGAR COLUMNAS SIN DEFAULT
-- ============================================

-- 1.1 venta_backup - Nuevos campos para conciliación inteligente
ALTER TABLE empresa_accounting.venta_backup
ADD COLUMN IF NOT EXISTS locked_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS locked_by_execution STRING,
ADD COLUMN IF NOT EXISTS metodo_confirmado STRING,
ADD COLUMN IF NOT EXISTS confianza_declaracion FLOAT64,
ADD COLUMN IF NOT EXISTS requiere_revision_manual BOOLEAN,
ADD COLUMN IF NOT EXISTS es_parte_de_grupo BOOLEAN,
ADD COLUMN IF NOT EXISTS grupo_id STRING,
ADD COLUMN IF NOT EXISTS cliente_normalizado STRING,
ADD COLUMN IF NOT EXISTS tasa_calculada BOOLEAN,
ADD COLUMN IF NOT EXISTS numero_factura STRING,
ADD COLUMN IF NOT EXISTS cliente STRING,
ADD COLUMN IF NOT EXISTS metodo_declarado STRING;

-- 1.2 banco_backup - Nuevos campos para conciliación inteligente
ALTER TABLE empresa_accounting.banco_backup
ADD COLUMN IF NOT EXISTS locked_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS locked_by_execution STRING,
ADD COLUMN IF NOT EXISTS metodo_detectado STRING,
ADD COLUMN IF NOT EXISTS origin STRING,
ADD COLUMN IF NOT EXISTS assigned_by STRING,
ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS posible_tiendas ARRAY<STRING>;

-- 1.3 conciliaciones - Campos para tracking de mejoras
ALTER TABLE empresa_accounting.conciliaciones
ADD COLUMN IF NOT EXISTS previous_association_id STRING,
ADD COLUMN IF NOT EXISTS improvement_score FLOAT64,
ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS superseded_by_execution STRING,
ADD COLUMN IF NOT EXISTS superseded_reason STRING;

-- ============================================
-- PASO 2: ESTABLECER DEFAULTS CON UPDATE
-- ============================================

-- 2.1 Actualizar valores default en venta_backup
UPDATE empresa_accounting.venta_backup
SET
  confianza_declaracion = COALESCE(confianza_declaracion, 0.7),
  requiere_revision_manual = COALESCE(requiere_revision_manual, FALSE),
  es_parte_de_grupo = COALESCE(es_parte_de_grupo, FALSE),
  tasa_calculada = COALESCE(tasa_calculada, FALSE)
WHERE TRUE;

-- 2.2 Normalizar clientes existentes
UPDATE empresa_accounting.venta_backup
SET cliente_normalizado = UPPER(
  NORMALIZE(
    REGEXP_REPLACE(TRIM(COALESCE(cliente, persona, '')), r'\s+', ' '),
    NFD
  )
)
WHERE cliente_normalizado IS NULL
  AND (cliente IS NOT NULL OR persona IS NOT NULL);

-- 2.3 Extraer método declarado del campo type
UPDATE empresa_accounting.venta_backup
SET metodo_declarado = LOWER(
  CASE
    WHEN UPPER(type) LIKE '%ZELLE%' THEN 'zelle'
    WHEN UPPER(type) LIKE '%POS%' OR UPPER(type) LIKE '%PUNTO%VENTA%' THEN 'pos'
    WHEN UPPER(type) LIKE '%TRANSF%' OR UPPER(type) LIKE '%PAGO%MOV%' THEN 'transferencia'
    WHEN UPPER(type) LIKE '%EFECTIVO%' OR UPPER(type) LIKE '%CASH%' THEN 'efectivo'
    ELSE 'desconocido'
  END
)
WHERE metodo_declarado IS NULL AND type IS NOT NULL;

-- 2.4 Extraer número de factura
UPDATE empresa_accounting.venta_backup
SET numero_factura = factura
WHERE numero_factura IS NULL AND factura IS NOT NULL;

-- ============================================
-- PASO 3: CREAR TABLAS DE AUDITORÍA
-- ============================================

-- 3.1 Tabla de mejoras en asociaciones
CREATE TABLE IF NOT EXISTS empresa_accounting.association_improvements (
  id STRING NOT NULL,
  execution_id STRING NOT NULL,

  movimiento_id STRING,
  venta_anterior_id STRING,
  venta_nueva_id STRING,

  score_anterior FLOAT64,
  score_nuevo FLOAT64,
  mejora FLOAT64,
  mejora_porcentaje FLOAT64,

  razon STRING,

  movimiento_descripcion STRING,
  venta_anterior_cliente STRING,
  venta_nueva_cliente STRING,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP()
)
PARTITION BY DATE(created_at)
CLUSTER BY execution_id;

-- 3.2 Tabla de correcciones automáticas
CREATE TABLE IF NOT EXISTS empresa_accounting.correcciones_automaticas (
  id STRING NOT NULL,
  execution_id STRING,

  venta_id STRING,
  numero_factura STRING,
  cliente STRING,

  metodo_declarado STRING,
  metodo_detectado STRING,
  confidence FLOAT64,

  razon STRING,
  movimiento_descripcion STRING,

  requiere_revision_manual BOOLEAN,
  revisado_por STRING,
  revisado_at TIMESTAMP,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP()
)
PARTITION BY DATE(created_at)
CLUSTER BY execution_id, requiere_revision_manual;

-- 3.3 Tabla de logs de ejecución
CREATE TABLE IF NOT EXISTS empresa_accounting.execution_logs (
  execution_id STRING NOT NULL,
  fecha_conciliacion DATE NOT NULL,
  store STRING,

  status STRING, -- 'in_progress', 'completed', 'failed'

  -- Input stats
  ventas_pendientes_inicial INT64,
  movimientos_pendientes_inicial INT64,

  -- Output stats
  nuevas_asociaciones INT64,
  asociaciones_mejoradas INT64,
  desvinculaciones INT64,
  total_conciliados INT64,
  total_pendientes INT64,
  requieren_revision INT64,
  correcciones_automaticas INT64,

  -- Metadata
  duracion_segundos INT64,
  error_message STRING,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP(),
  completed_at TIMESTAMP,
  webhook_sent BOOLEAN DEFAULT FALSE
)
PARTITION BY fecha_conciliacion
CLUSTER BY store, status;

-- ============================================
-- PASO 4: CREAR VISTAS
-- ============================================

-- 4.1 Vista de pendientes por fecha
CREATE OR REPLACE VIEW empresa_accounting.v_pendientes_por_fecha AS
SELECT
  backup_date,
  org as organization,
  COUNT(CASE WHEN estado_reconciliacion = 'pendiente' THEN 1 END) as ventas_pendientes,
  SUM(CASE WHEN estado_reconciliacion = 'pendiente' THEN CAST(monto_bs AS FLOAT64) ELSE 0 END) as monto_pendiente_bs
FROM empresa_accounting.venta_backup
WHERE backup_date IS NOT NULL
GROUP BY backup_date, org
ORDER BY backup_date DESC;

-- 4.2 Vista de mejoras por ejecución
CREATE OR REPLACE VIEW empresa_accounting.v_mejoras_resumen AS
SELECT
  execution_id,
  DATE(created_at) as fecha,
  COUNT(*) as total_mejoras,
  AVG(mejora_porcentaje) as mejora_promedio_pct,
  MAX(mejora_porcentaje) as mejora_maxima_pct,
  MIN(mejora_porcentaje) as mejora_minima_pct
FROM empresa_accounting.association_improvements
GROUP BY execution_id, fecha
ORDER BY fecha DESC;

-- 4.3 Vista de conciliaciones activas (no superseded)
CREATE OR REPLACE VIEW empresa_accounting.v_conciliaciones_activas AS
SELECT *
FROM empresa_accounting.conciliaciones
WHERE estado IN ('conciliado', 'revision_manual')
  AND (superseded_at IS NULL OR superseded_at < TIMESTAMP('2000-01-01'))
ORDER BY created_at DESC;

-- ============================================
-- MIGRACIÓN COMPLETADA
-- ============================================

SELECT 'Migración de schemas completada exitosamente' as status;
