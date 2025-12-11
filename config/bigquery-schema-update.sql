-- ============================================
-- ACTUALIZACIÓN DE SCHEMAS BIGQUERY
-- Sistema de Conciliación Inteligente y Adaptable
-- Fecha: 2025-11-27
-- ============================================

-- 1. ACTUALIZAR venta_backup
ALTER TABLE empresa_accounting.venta_backup
ADD COLUMN IF NOT EXISTS estado_conciliacion STRING DEFAULT 'pendiente',
ADD COLUMN IF NOT EXISTS locked_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS locked_by_execution STRING,
ADD COLUMN IF NOT EXISTS metodo_confirmado STRING,
ADD COLUMN IF NOT EXISTS confianza_declaracion FLOAT64 DEFAULT 0.7,
ADD COLUMN IF NOT EXISTS requiere_revision_manual BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS es_parte_de_grupo BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS grupo_id STRING,
ADD COLUMN IF NOT EXISTS cliente_normalizado STRING,
ADD COLUMN IF NOT EXISTS tasa_calculada BOOLEAN DEFAULT FALSE;

-- Estados posibles de conciliacion:
-- 'pendiente': No conciliado, disponible
-- 'conciliado': Conciliado y locked
-- 'revision_manual': Requiere revisión humana (locked)
-- 'rechazado': Usuario rechazó la sugerencia

-- Actualizar cliente_normalizado para registros existentes
UPDATE empresa_accounting.venta_backup
SET cliente_normalizado = UPPER(
  NORMALIZE(
    REGEXP_REPLACE(TRIM(cliente), r'\s+', ' '),
    NFD
  )
)
WHERE cliente_normalizado IS NULL;

-- 2. ACTUALIZAR banco_backup
ALTER TABLE empresa_accounting.banco_backup
ADD COLUMN IF NOT EXISTS estado_conciliacion STRING DEFAULT 'pendiente',
ADD COLUMN IF NOT EXISTS locked_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS locked_by_execution STRING,
ADD COLUMN IF NOT EXISTS metodo_detectado STRING,
ADD COLUMN IF NOT EXISTS origin STRING,
ADD COLUMN IF NOT EXISTS assigned_by STRING,
ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS posible_tiendas ARRAY<STRING>;

-- 3. ACTUALIZAR conciliaciones
ALTER TABLE empresa_accounting.conciliaciones
ADD COLUMN IF NOT EXISTS previous_association_id STRING,
ADD COLUMN IF NOT EXISTS improvement_score FLOAT64,
ADD COLUMN IF NOT EXISTS superseded_at TIMESTAMP,
ADD COLUMN IF NOT EXISTS superseded_by_execution STRING,
ADD COLUMN IF NOT EXISTS superseded_reason STRING;

-- 4. CREAR TABLA association_improvements (auditoría de mejoras)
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

-- 5. CREAR TABLA correcciones_automaticas (errores humanos corregidos)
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

-- 6. CREAR TABLA execution_logs (log de cada ejecución)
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

-- 7. ÍNDICES PARA BÚSQUEDA RÁPIDA

-- Índice para búsqueda por cliente normalizado
CREATE SEARCH INDEX IF NOT EXISTS idx_cliente_normalizado
ON empresa_accounting.venta_backup(cliente_normalizado)
OPTIONS (analyzer = 'NO_OP_ANALYZER');

-- Índice para búsqueda por factura
CREATE INDEX IF NOT EXISTS idx_numero_factura
ON empresa_accounting.venta_backup(numero_factura);

-- Índice para estado de conciliación
CREATE INDEX IF NOT EXISTS idx_estado_conciliacion_ventas
ON empresa_accounting.venta_backup(estado_conciliacion, backup_date);

CREATE INDEX IF NOT EXISTS idx_estado_conciliacion_banco
ON empresa_accounting.banco_backup(estado_conciliacion, backup_date);

-- 8. VISTAS ÚTILES

-- Vista de registros pendientes por fecha
CREATE OR REPLACE VIEW empresa_accounting.v_pendientes_por_fecha AS
SELECT
  backup_date,
  organization,
  COUNT(CASE WHEN estado_conciliacion = 'pendiente' THEN 1 END) as ventas_pendientes,
  SUM(CASE WHEN estado_conciliacion = 'pendiente' THEN monto_bs ELSE 0 END) as monto_pendiente_bs
FROM empresa_accounting.venta_backup
GROUP BY backup_date, organization
ORDER BY backup_date DESC;

-- Vista de mejoras por ejecución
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

-- Vista de conciliaciones activas (no superseded)
CREATE OR REPLACE VIEW empresa_accounting.v_conciliaciones_activas AS
SELECT *
FROM empresa_accounting.conciliaciones
WHERE estado IN ('conciliado', 'revision_manual')
  AND (superseded_at IS NULL OR superseded_at < TIMESTAMP('2000-01-01'))
ORDER BY created_at DESC;

-- ============================================
-- SCRIPT COMPLETADO
-- ============================================

SELECT 'Schemas actualizados correctamente' as status;
