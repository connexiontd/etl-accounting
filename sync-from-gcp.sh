#!/bin/bash

echo "=================================================="
echo "SINCRONIZACIÓN DESDE GCP"
echo "=================================================="
echo ""

# Obtener todas las Cloud Functions
echo "📦 Descargando código de Cloud Functions..."
FUNCTIONS=(
  "authLogin"
  "authVerify"
  "bigQueryInserter"
  "dashboardReconciliacion"
  "dataAggregator"
  "driveUploader"
  "fileDetectionLearning"
  "fileProcessor"
  "finalizer"
  "pageProcessor"
  "processAccountingETL"
  "reconcileBankTransactions"
)

mkdir -p /home/pc-ll/etl-accounting/functions

for func in "${FUNCTIONS[@]}"; do
  echo "  - Descargando $func..."
  gcloud functions describe $func --format="value(sourceArchiveUrl)" > /tmp/source_url.txt 2>/dev/null

  if [ $? -eq 0 ]; then
    SOURCE_URL=$(cat /tmp/source_url.txt)
    if [ -n "$SOURCE_URL" ]; then
      # Descargar el código fuente desde GCS
      gsutil cp "$SOURCE_URL" "/tmp/${func}.zip" 2>/dev/null

      if [ $? -eq 0 ]; then
        mkdir -p "/home/pc-ll/etl-accounting/functions/${func}"
        unzip -q "/tmp/${func}.zip" -d "/home/pc-ll/etl-accounting/functions/${func}"
        rm "/tmp/${func}.zip"
        echo "    ✅ ${func} descargado"
      else
        echo "    ⚠️  No se pudo descargar ${func}"
      fi
    fi
  else
    echo "    ⚠️  Función ${func} no encontrada en GCP"
  fi
done

echo ""
echo "📦 Descargando dashboard desde GCS bucket..."
mkdir -p /home/pc-ll/etl-accounting/dashboard
gsutil -m rsync -r gs://etl-dashboard-gen-lang-client-0842380904/ /home/pc-ll/etl-accounting/dashboard/
echo "  ✅ Dashboard descargado"

echo ""
echo "=================================================="
echo "SINCRONIZACIÓN COMPLETADA"
echo "=================================================="
echo ""

cd /home/pc-ll/etl-accounting
du -sh functions dashboard
