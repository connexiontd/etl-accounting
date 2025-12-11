#!/bin/bash

# Script para desplegar todos los workers del sistema asíncrono ETL
# Este script despliega 7 Cloud Functions con sus respectivas configuraciones
# Incluye classificationWorker para clasificación automática de movimientos bancarios

set -e  # Exit on error

PROJECT_ID="gen-lang-client-0842380904"
REGION="us-central1"
RUNTIME="nodejs20"

echo "=========================================="
echo "DEPLOY ASYNC ETL WORKERS"
echo "=========================================="
echo "Project: $PROJECT_ID"
echo "Region: $REGION"
echo "Runtime: $RUNTIME"
echo ""

# Cambiar al directorio de functions
cd "$(dirname "$0")/functions"

echo "📁 Directorio actual: $(pwd)"
echo ""

# Verificar que existen los workers
echo "🔍 Verificando archivos de workers..."
for worker in fileProcessor pageProcessor dataAggregator firestoreInserter classificationWorker finalizer driveUploader; do
  if [ ! -f "workers/${worker}.js" ]; then
    echo "❌ ERROR: No se encontró workers/${worker}.js"
    exit 1
  fi
  echo "   ✅ workers/${worker}.js"
done
echo ""

# Función auxiliar para desplegar un worker
deploy_worker() {
  local FUNCTION_NAME=$1
  local ENTRY_POINT=$2
  local TOPIC=$3
  local TIMEOUT=$4
  local MEMORY=$5
  local MAX_INSTANCES=$6

  echo "=================================================="
  echo "📦 Desplegando: $FUNCTION_NAME"
  echo "=================================================="
  echo "   Entry Point: $ENTRY_POINT"
  echo "   Topic: $TOPIC"
  echo "   Timeout: ${TIMEOUT}s"
  echo "   Memory: $MEMORY"
  echo "   Max Instances: $MAX_INSTANCES"
  echo ""

  gcloud functions deploy "$FUNCTION_NAME" \
    --gen2 \
    --runtime="$RUNTIME" \
    --region="$REGION" \
    --source=. \
    --entry-point="$ENTRY_POINT" \
    --trigger-topic="$TOPIC" \
    --timeout="${TIMEOUT}s" \
    --memory="$MEMORY" \
    --max-instances="$MAX_INSTANCES" \
    --set-env-vars="NODE_ENV=production" \
    --service-account="gen-lang-client-0842380904@appspot.gserviceaccount.com"

  echo ""
  echo "✅ $FUNCTION_NAME desplegado exitosamente"
  echo ""
}

# 1. fileProcessor
echo "🚀 [1/6] Desplegando fileProcessor..."
deploy_worker \
  "fileProcessor" \
  "fileProcessor" \
  "file-uploaded" \
  "60" \
  "512MB" \
  "10"

# 2. pageProcessor (CONCURRENCIA ALTA: 10 instancias)
echo "🚀 [2/6] Desplegando pageProcessor..."
deploy_worker \
  "pageProcessor" \
  "pageProcessor" \
  "page-ready" \
  "180" \
  "1GB" \
  "10"

# 3. dataAggregator
echo "🚀 [3/6] Desplegando dataAggregator..."
deploy_worker \
  "dataAggregator" \
  "dataAggregator" \
  "all-pages-done" \
  "60" \
  "512MB" \
  "5"

# 4. firestoreInserter
echo "🚀 [4/6] Desplegando firestoreInserter..."
deploy_worker \
  "firestoreInserter" \
  "firestoreInserter" \
  "data-ready-for-insert" \
  "120" \
  "512MB" \
  "5"

# 5. classificationWorker (NUEVO: clasificación automática)
echo "🚀 [5/7] Desplegando classificationWorker..."
deploy_worker \
  "classificationWorker" \
  "classificationWorker" \
  "data-inserted" \
  "300" \
  "512MB" \
  "5"

# 6. finalizer (AHORA escucha data-classified)
echo "🚀 [6/7] Desplegando finalizer..."
deploy_worker \
  "finalizer" \
  "finalizer" \
  "data-classified" \
  "30" \
  "256MB" \
  "10"

# 7. driveUploader (OPCIONAL)
echo "🚀 [7/7] Desplegando driveUploader..."
deploy_worker \
  "driveUploader" \
  "driveUploader" \
  "job-completed" \
  "120" \
  "512MB" \
  "3"

echo ""
echo "=========================================="
echo "✅ TODOS LOS WORKERS DESPLEGADOS"
echo "=========================================="
echo ""
echo "📋 Workers desplegados:"
echo "   1. fileProcessor        (file-uploaded)"
echo "   2. pageProcessor        (page-ready) [10 concurrent]"
echo "   3. dataAggregator       (all-pages-done)"
echo "   4. firestoreInserter    (data-ready-for-insert)"
echo "   5. classificationWorker (data-inserted) [NEW: auto-classify]"
echo "   6. finalizer            (data-classified)"
echo "   7. driveUploader        (job-completed) [OPTIONAL]"
echo ""
echo "🔄 Pipeline de procesamiento:"
echo "   file-uploaded → fileProcessor → page-ready → pageProcessor"
echo "   → all-pages-done → dataAggregator → data-ready-for-insert"
echo "   → firestoreInserter → data-inserted → classificationWorker"
echo "   → data-classified → finalizer → job-completed → driveUploader"
echo ""
echo "🔍 Verificar deployments:"
echo "   gcloud functions list --gen2 --region=$REGION | grep -E 'fileProcessor|pageProcessor|dataAggregator|firestoreInserter|classificationWorker|finalizer|driveUploader'"
echo ""
echo "📊 Ver logs de un worker:"
echo "   gcloud functions logs read WORKER_NAME --gen2 --region=$REGION --limit=50"
echo ""
