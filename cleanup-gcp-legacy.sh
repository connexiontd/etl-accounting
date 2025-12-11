#!/bin/bash

# Script de Limpieza de Recursos GCP Legacy
# Sistema ETL - Migración a Arquitectura Async Workers
# Fecha: 2025-11-29
# IMPORTANTE: Revisar cuidadosamente antes de ejecutar

set -e

PROJECT_ID="gen-lang-client-0842380904"
REGION="us-central1"

# Colores para output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}═══════════════════════════════════════════════════════════${NC}"
echo -e "${BLUE}   SCRIPT DE LIMPIEZA GCP - ETL ASYNC WORKERS${NC}"
echo -e "${BLUE}═══════════════════════════════════════════════════════════${NC}"
echo ""
echo -e "${YELLOW}ADVERTENCIA: Este script eliminará recursos en GCP${NC}"
echo -e "${YELLOW}Asegúrate de haber verificado que NO están en uso${NC}"
echo ""
echo -e "Project ID: ${PROJECT_ID}"
echo -e "Region: ${REGION}"
echo ""

# Confirmar antes de continuar
read -p "¿Continuar con la limpieza? (escribe 'SI' para confirmar): " CONFIRM
if [ "$CONFIRM" != "SI" ]; then
  echo -e "${RED}Operación cancelada${NC}"
  exit 1
fi

echo ""
echo -e "${GREEN}✓ Confirmación recibida${NC}"
echo ""

# =============================================================================
# FASE 1: Identificar Cloud Functions Legacy
# =============================================================================
echo -e "${BLUE}FASE 1: Identificando Cloud Functions Legacy...${NC}"
echo ""

LEGACY_FUNCTIONS=(
  "backupSheetsToBigQuery"
  "dashboardConciliacion"
  "reconcileAccounting"
)

echo "Cloud Functions marcadas como legacy:"
for func in "${LEGACY_FUNCTIONS[@]}"; do
  echo "  - $func"
done
echo ""

read -p "¿Eliminar estas Cloud Functions? (s/n): " DELETE_FUNCTIONS
if [ "$DELETE_FUNCTIONS" = "s" ]; then
  for func in "${LEGACY_FUNCTIONS[@]}"; do
    echo -e "${YELLOW}Eliminando: $func${NC}"
    gcloud functions delete $func \
      --region=$REGION \
      --quiet \
      2>&1 && echo -e "${GREEN}✓ $func eliminada${NC}" || echo -e "${RED}✗ Error eliminando $func${NC}"
  done
else
  echo -e "${YELLOW}⊗ Eliminación de functions omitida${NC}"
fi

echo ""

# =============================================================================
# FASE 2: Limpiar Jobs State antiguos (mayores a 30 días)
# =============================================================================
echo -e "${BLUE}FASE 2: Limpiando Job States antiguos...${NC}"
echo ""

BUCKET_JOBS="gs://etl-jobs-state/"
CUTOFF_DATE=$(date -d "30 days ago" +%s)

echo "Analizando jobs en: $BUCKET_JOBS"
echo "Cutoff date: $(date -d @$CUTOFF_DATE)"
echo ""

# Contar jobs antes de limpiar
TOTAL_JOBS=$(gsutil ls $BUCKET_JOBS | wc -l)
echo "Total de jobs actuales: $TOTAL_JOBS"
echo ""

read -p "¿Eliminar jobs mayores a 30 días? (s/n): " DELETE_OLD_JOBS
if [ "$DELETE_OLD_JOBS" = "s" ]; then
  echo -e "${YELLOW}Eliminando jobs antiguos...${NC}"

  # Crear lista temporal de archivos antiguos
  TEMP_FILE=$(mktemp)
  gsutil ls -l $BUCKET_JOBS | awk '{print $2,$3}' | while read timestamp file; do
    if [ ! -z "$timestamp" ] && [ ! -z "$file" ]; then
      file_date=$(date -d "$timestamp" +%s 2>/dev/null || echo "0")
      if [ "$file_date" -lt "$CUTOFF_DATE" ] && [ "$file_date" -ne "0" ]; then
        echo "$file" >> "$TEMP_FILE"
      fi
    fi
  done

  OLD_JOBS_COUNT=$(wc -l < "$TEMP_FILE")
  echo "Jobs a eliminar: $OLD_JOBS_COUNT"

  if [ "$OLD_JOBS_COUNT" -gt 0 ]; then
    cat "$TEMP_FILE" | xargs -I {} gsutil rm {} 2>&1 && echo -e "${GREEN}✓ Jobs antiguos eliminados${NC}" || echo -e "${RED}✗ Error eliminando jobs${NC}"
  else
    echo -e "${GREEN}✓ No hay jobs antiguos para eliminar${NC}"
  fi

  rm "$TEMP_FILE"
else
  echo -e "${YELLOW}⊗ Limpieza de jobs omitida${NC}"
fi

echo ""

# =============================================================================
# FASE 3: Listar buckets de sources para revisión manual
# =============================================================================
echo -e "${BLUE}FASE 3: Buckets de Cloud Functions Sources...${NC}"
echo ""

echo "Buckets de sources detectados:"
gsutil ls | grep -E "gcf-sources|gcf-v2-sources|run-sources" || echo "No se encontraron buckets de sources"
echo ""

echo -e "${YELLOW}IMPORTANTE: Los buckets de sources NO se eliminarán automáticamente${NC}"
echo -e "${YELLOW}Estos buckets contienen código fuente de Cloud Functions${NC}"
echo -e "${YELLOW}Solo elimínalos manualmente si estás seguro que no se usan${NC}"
echo ""

echo "Para eliminar manualmente un bucket de sources:"
echo "  gsutil -m rm -r gs://BUCKET_NAME"
echo ""

# =============================================================================
# FASE 4: Verificar Pub/Sub Subscriptions sin uso
# =============================================================================
echo -e "${BLUE}FASE 4: Verificando Pub/Sub Subscriptions...${NC}"
echo ""

echo "Topics activos:"
gcloud pubsub topics list --format="table(name)" | grep etl || echo "No se encontraron topics ETL"
echo ""

echo "Subscriptions:"
gcloud pubsub subscriptions list --format="table(name,topic)" | grep etl || echo "No se encontraron subscriptions ETL"
echo ""

echo -e "${YELLOW}Las subscriptions se crean automáticamente con Cloud Functions${NC}"
echo -e "${YELLOW}Si eliminaste functions, sus subscriptions también fueron eliminadas${NC}"
echo ""

# =============================================================================
# FASE 5: Resumen y Recomendaciones
# =============================================================================
echo ""
echo -e "${BLUE}═══════════════════════════════════════════════════════════${NC}"
echo -e "${BLUE}   LIMPIEZA COMPLETADA${NC}"
echo -e "${BLUE}═══════════════════════════════════════════════════════════${NC}"
echo ""

echo -e "${GREEN}✓ Script de limpieza ejecutado${NC}"
echo ""

echo "Recursos eliminados:"
if [ "$DELETE_FUNCTIONS" = "s" ]; then
  echo -e "  ${GREEN}✓${NC} Cloud Functions legacy"
else
  echo -e "  ${YELLOW}⊗${NC} Cloud Functions legacy (omitido)"
fi

if [ "$DELETE_OLD_JOBS" = "s" ]; then
  echo -e "  ${GREEN}✓${NC} Job states antiguos"
else
  echo -e "  ${YELLOW}⊗${NC} Job states antiguos (omitido)"
fi

echo ""

echo "Próximos pasos recomendados:"
echo "  1. Verificar que el sistema funciona correctamente"
echo "  2. Monitorear logs por 7 días"
echo "  3. Si todo está estable, considerar eliminar buckets de sources"
echo "  4. Crear backup de BigQuery antes de cambios mayores"
echo ""

echo -e "${BLUE}═══════════════════════════════════════════════════════════${NC}"
echo ""
