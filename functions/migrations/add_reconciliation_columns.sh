#!/bin/bash

# Script para agregar columnas de reconciliación a las tablas de BigQuery

PROJECT_ID="gen-lang-client-0842380904"
DATASET="empresa_accounting"

TABLES=("banco_backup" "venta_backup" "pos_backup" "transacciones_backup" "control_caja_backup")

echo "Agregando columnas de reconciliación a tablas de BigQuery..."
echo

for TABLE in "${TABLES[@]}"; do
  echo "Procesando tabla: $TABLE"

  bq query --use_legacy_sql=false "
  ALTER TABLE \`$PROJECT_ID.$DATASET.$TABLE\`
  ADD COLUMN IF NOT EXISTS reconciliacion_id STRING,
  ADD COLUMN IF NOT EXISTS reconciliacion_execution_id STRING,
  ADD COLUMN IF NOT EXISTS asociaciones ARRAY<STRUCT<
    tabla STRING,
    registro_id STRING,
    tipo_asociacion STRING,
    nivel_confianza FLOAT64,
    color_confianza STRING,
    metodo_matching STRING,
    motivo STRING,
    detalles JSON
  >>,
  ADD COLUMN IF NOT EXISTS estado_reconciliacion STRING,
  ADD COLUMN IF NOT EXISTS fecha_reconciliacion TIMESTAMP,
  ADD COLUMN IF NOT EXISTS validado BOOLEAN,
  ADD COLUMN IF NOT EXISTS validacion_motivo STRING,
  ADD COLUMN IF NOT EXISTS requiere_revision_manual BOOLEAN,
  ADD COLUMN IF NOT EXISTS notas_reconciliacion STRING,
  ADD COLUMN IF NOT EXISTS es_pos BOOLEAN,
  ADD COLUMN IF NOT EXISTS es_transferencia_interna BOOLEAN,
  ADD COLUMN IF NOT EXISTS es_comision BOOLEAN,
  ADD COLUMN IF NOT EXISTS es_gasto_no_operacional BOOLEAN,
  ADD COLUMN IF NOT EXISTS patron_descripcion STRING,
  ADD COLUMN IF NOT EXISTS palabras_clave_detectadas ARRAY<STRING>,
  ADD COLUMN IF NOT EXISTS monto_normalizado_usd FLOAT64,
  ADD COLUMN IF NOT EXISTS monto_normalizado_bs FLOAT64,
  ADD COLUMN IF NOT EXISTS fecha_normalizada DATE,
  ADD COLUMN IF NOT EXISTS kb_version STRING,
  ADD COLUMN IF NOT EXISTS kb_confidence FLOAT64
  "

  if [ $? -eq 0 ]; then
    echo "✓ Tabla $TABLE actualizada"
  else
    echo "✗ Error actualizando tabla $TABLE"
  fi

  echo
done

echo "Migración completada!"
