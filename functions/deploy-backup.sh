#!/bin/bash

##############################################################################
# Script de deployment para Cloud Function de Backup a BigQuery
#
# Este script despliega la función de backup y configura Cloud Scheduler
# para que se ejecute diariamente a las 2:00 AM (hora de México)
#
# Uso:
#   ./deploy-backup.sh [PROJECT_ID]
#
# Ejemplo:
#   ./deploy-backup.sh my-gcp-project
##############################################################################

set -e  # Salir si algún comando falla

# Colores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Función para imprimir con color
print_color() {
  local color=$1
  shift
  echo -e "${color}$@${NC}"
}

# Función para imprimir separador
print_separator() {
  echo ""
  print_color $BLUE "═══════════════════════════════════════════════════════════════"
  echo ""
}

# Banner
clear
print_separator
print_color $GREEN "   🚀 DEPLOYMENT - BACKUP FUNCTION TO BIGQUERY"
print_color $GREEN "   Sistema de Respaldo Diario - Ferreplastic Accounting"
print_separator

# Verificar que se proporcionó PROJECT_ID
if [ -z "$1" ]; then
  print_color $RED "❌ Error: Debes proporcionar el PROJECT_ID"
  echo ""
  echo "Uso: $0 [PROJECT_ID]"
  echo "Ejemplo: $0 my-gcp-project"
  echo ""
  exit 1
fi

PROJECT_ID=$1
FUNCTION_NAME="backupSheetsToBigQuery"
REGION="us-central1"
SCHEDULER_JOB_NAME="daily-sheets-backup"
SCHEDULER_HOUR="2"  # 2:00 AM
SCHEDULER_TIMEZONE="America/Mexico_City"

# Verificar que .env.yaml existe
if [ ! -f ".env.yaml" ]; then
  print_color $RED "❌ Error: Archivo .env.yaml no encontrado"
  echo ""
  print_color $YELLOW "Crea el archivo .env.yaml con las siguientes variables:"
  echo ""
  echo "GCP_PROJECT_ID: 'tu-project-id'"
  echo "ANTHROPIC_API_KEY: 'tu-api-key'"
  echo "TRELLO_API_KEY: 'tu-trello-api-key'"
  echo "TRELLO_API_TOKEN: 'tu-trello-token'"
  echo "TRELLO_DEFAULT_LIST_ID: 'tu-lista-id'"
  echo "TRELLO_BACKUP_LIST_ID: 'tu-lista-backup-id'"
  echo ""
  exit 1
fi

print_color $GREEN "✓ Archivo .env.yaml encontrado"

# Configurar proyecto
print_separator
print_color $BLUE "📋 Configurando proyecto GCP..."
gcloud config set project $PROJECT_ID
print_color $GREEN "✓ Proyecto configurado: $PROJECT_ID"

# Habilitar APIs necesarias
print_separator
print_color $BLUE "🔧 Habilitando APIs necesarias..."

APIS=(
  "cloudfunctions.googleapis.com"
  "cloudscheduler.googleapis.com"
  "bigquery.googleapis.com"
  "sheets.googleapis.com"
  "drive.googleapis.com"
)

for api in "${APIS[@]}"; do
  echo "   Habilitando $api..."
  gcloud services enable $api --project=$PROJECT_ID 2>/dev/null || true
done

print_color $GREEN "✓ APIs habilitadas"

# Crear dataset en BigQuery si no existe
print_separator
print_color $BLUE "🗄️  Verificando dataset en BigQuery..."

DATASET_EXISTS=$(bq ls -d --project_id=$PROJECT_ID 2>/dev/null | grep -c "empresa_accounting" || true)

if [ "$DATASET_EXISTS" -eq "0" ]; then
  print_color $YELLOW "   Dataset no existe, creándolo..."
  bq mk --dataset \
    --location=us-central1 \
    --description="Dataset para respaldos diarios de Google Sheets - Ferreplastic Accounting" \
    $PROJECT_ID:empresa_accounting
  print_color $GREEN "✓ Dataset creado"
else
  print_color $GREEN "✓ Dataset ya existe"
fi

# Desplegar Cloud Function
print_separator
print_color $BLUE "☁️  Desplegando Cloud Function..."
echo ""

gcloud functions deploy $FUNCTION_NAME \
  --gen2 \
  --runtime=nodejs20 \
  --region=$REGION \
  --source=. \
  --entry-point=$FUNCTION_NAME \
  --trigger-http \
  --allow-unauthenticated \
  --memory=1GB \
  --timeout=540s \
  --max-instances=5 \
  --env-vars-file=.env.yaml

if [ $? -eq 0 ]; then
  print_color $GREEN "✓ Cloud Function desplegada exitosamente"
else
  print_color $RED "❌ Error desplegando Cloud Function"
  exit 1
fi

# Obtener URL de la función
FUNCTION_URL=$(gcloud functions describe $FUNCTION_NAME --region=$REGION --gen2 --format="value(serviceConfig.uri)")
print_color $BLUE "   URL: $FUNCTION_URL"

# Verificar si el scheduler job ya existe
print_separator
print_color $BLUE "⏰ Configurando Cloud Scheduler..."

JOB_EXISTS=$(gcloud scheduler jobs list --location=$REGION 2>/dev/null | grep -c "$SCHEDULER_JOB_NAME" || true)

if [ "$JOB_EXISTS" -gt "0" ]; then
  print_color $YELLOW "   Job de scheduler ya existe, actualizándolo..."

  gcloud scheduler jobs update http $SCHEDULER_JOB_NAME \
    --location=$REGION \
    --schedule="0 $SCHEDULER_HOUR * * *" \
    --uri="$FUNCTION_URL" \
    --http-method=POST \
    --time-zone=$SCHEDULER_TIMEZONE \
    --attempt-deadline=540s \
    --max-retry-attempts=3 \
    --description="Backup diario de Google Sheets a BigQuery - Ferreplastic"

  print_color $GREEN "✓ Scheduler job actualizado"
else
  print_color $YELLOW "   Creando nuevo scheduler job..."

  gcloud scheduler jobs create http $SCHEDULER_JOB_NAME \
    --location=$REGION \
    --schedule="0 $SCHEDULER_HOUR * * *" \
    --uri="$FUNCTION_URL" \
    --http-method=POST \
    --time-zone=$SCHEDULER_TIMEZONE \
    --attempt-deadline=540s \
    --max-retry-attempts=3 \
    --description="Backup diario de Google Sheets a BigQuery - Ferreplastic"

  print_color $GREEN "✓ Scheduler job creado"
fi

# Resumen final
print_separator
print_color $GREEN "✅ DEPLOYMENT COMPLETADO EXITOSAMENTE"
print_separator

echo ""
print_color $BLUE "📊 Información del deployment:"
echo ""
echo "   Project ID:        $PROJECT_ID"
echo "   Function Name:     $FUNCTION_NAME"
echo "   Region:            $REGION"
echo "   Function URL:      $FUNCTION_URL"
echo "   Scheduler Job:     $SCHEDULER_JOB_NAME"
echo "   Schedule:          Diario a las $SCHEDULER_HOUR:00 ($SCHEDULER_TIMEZONE)"
echo "   Dataset BigQuery:  empresa_accounting"
echo ""

print_color $BLUE "🔗 Enlaces útiles:"
echo ""
echo "   • Cloud Function:"
echo "     https://console.cloud.google.com/functions/details/$REGION/$FUNCTION_NAME?project=$PROJECT_ID"
echo ""
echo "   • Cloud Scheduler:"
echo "     https://console.cloud.google.com/cloudscheduler?project=$PROJECT_ID"
echo ""
echo "   • BigQuery Dataset:"
echo "     https://console.cloud.google.com/bigquery?project=$PROJECT_ID&d=empresa_accounting"
echo ""

print_color $BLUE "🧪 Comandos útiles:"
echo ""
echo "   # Ver logs de la función:"
echo "   gcloud functions logs read $FUNCTION_NAME --region=$REGION --limit=50 --gen2"
echo ""
echo "   # Ejecutar backup manualmente:"
echo "   curl -X POST $FUNCTION_URL"
echo ""
echo "   # Ejecutar scheduler job ahora (sin esperar al horario):"
echo "   gcloud scheduler jobs run $SCHEDULER_JOB_NAME --location=$REGION"
echo ""
echo "   # Ver estado del scheduler job:"
echo "   gcloud scheduler jobs describe $SCHEDULER_JOB_NAME --location=$REGION"
echo ""

print_separator
print_color $GREEN "🎉 Sistema de backup configurado y listo para usar"
print_separator

echo ""
