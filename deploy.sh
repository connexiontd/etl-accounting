#!/bin/bash

# Script de deployment del sistema ETL

set -e

echo "🚀 Iniciando deployment del sistema ETL de contabilidad..."

# Colores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Verificar que estamos en el directorio correcto
if [ ! -f "functions/index.js" ]; then
    echo -e "${RED}❌ Error: No se encuentra functions/index.js${NC}"
    echo "Por favor ejecuta este script desde el directorio raíz del proyecto"
    exit 1
fi

# Verificar que gcloud esté instalado
if ! command -v gcloud &> /dev/null; then
    echo -e "${RED}❌ Error: gcloud CLI no está instalado${NC}"
    echo "Instala desde: https://cloud.google.com/sdk/docs/install"
    exit 1
fi

# Obtener el proyecto actual
PROJECT_ID=$(gcloud config get-value project 2>/dev/null)

if [ -z "$PROJECT_ID" ]; then
    echo -e "${RED}❌ Error: No hay proyecto de GCP configurado${NC}"
    echo "Configura con: gcloud config set project TU_PROJECT_ID"
    exit 1
fi

echo -e "${GREEN}📦 Proyecto: $PROJECT_ID${NC}"

# Verificar variables de entorno críticas
echo ""
echo -e "${YELLOW}🔍 Verificando variables de entorno...${NC}"

REQUIRED_VARS=(
    "ANTHROPIC_API_KEY"
    "TRELLO_API_KEY"
    "TRELLO_API_TOKEN"
)

for var in "${REQUIRED_VARS[@]}"; do
    if [ -z "${!var}" ]; then
        echo -e "${YELLOW}⚠️  Advertencia: $var no está configurada en el ambiente local${NC}"
        echo "   Asegúrate de configurarla en Cloud Functions con --set-env-vars"
    else
        echo -e "${GREEN}✓ $var configurada${NC}"
    fi
done

# Preguntar tipo de deployment
echo ""
echo "Selecciona el tipo de deployment:"
echo "1) Desarrollo (512MB RAM, sin límite de instancias)"
echo "2) Producción (1GB RAM, max 10 instancias)"
read -p "Opción [1/2]: " DEPLOY_TYPE

if [ "$DEPLOY_TYPE" = "2" ]; then
    MEMORY="1024MB"
    MAX_INSTANCES="10"
    ENV_LABEL="production"
    echo -e "${YELLOW}🏭 Modo: PRODUCCIÓN${NC}"
else
    MEMORY="512MB"
    MAX_INSTANCES="5"
    ENV_LABEL="development"
    echo -e "${YELLOW}🔧 Modo: DESARROLLO${NC}"
fi

# Confirmar deployment
echo ""
echo "Configuración de deployment:"
echo "  - Proyecto: $PROJECT_ID"
echo "  - Función: processAccountingETL"
echo "  - Región: us-central1"
echo "  - Memoria: $MEMORY"
echo "  - Timeout: 540s (9 minutos)"
echo "  - Max instancias: $MAX_INSTANCES"
echo "  - Entorno: $ENV_LABEL"
echo ""
read -p "¿Continuar con el deployment? [y/N]: " CONFIRM

if [ "$CONFIRM" != "y" ] && [ "$CONFIRM" != "Y" ]; then
    echo "Deployment cancelado"
    exit 0
fi

# Cambiar al directorio de functions
cd functions

# Instalar dependencias
echo ""
echo -e "${YELLOW}📦 Instalando dependencias...${NC}"
npm install

# Ejecutar tests si existen
if [ -f "test.js" ]; then
    echo ""
    echo -e "${YELLOW}🧪 Ejecutando tests...${NC}"
    npm test || {
        echo -e "${RED}❌ Tests fallaron${NC}"
        read -p "¿Continuar de todos modos? [y/N]: " CONTINUE
        if [ "$CONTINUE" != "y" ] && [ "$CONTINUE" != "Y" ]; then
            exit 1
        fi
    }
fi

# Deployment
echo ""
echo -e "${YELLOW}🚀 Deployando Cloud Function...${NC}"

gcloud functions deploy processAccountingETL \
    --gen2 \
    --runtime=nodejs20 \
    --region=us-central1 \
    --source=. \
    --entry-point=processAccountingETL \
    --trigger-http \
    --allow-unauthenticated \
    --memory=$MEMORY \
    --timeout=540s \
    --max-instances=$MAX_INSTANCES \
    --set-env-vars="NODE_ENV=$ENV_LABEL" \
    --quiet

if [ $? -eq 0 ]; then
    echo ""
    echo -e "${GREEN}✅ Deployment completado exitosamente!${NC}"

    # Obtener URL
    FUNCTION_URL=$(gcloud functions describe processAccountingETL \
        --region=us-central1 \
        --format="value(serviceConfig.uri)" 2>/dev/null)

    if [ -n "$FUNCTION_URL" ]; then
        echo ""
        echo -e "${GREEN}🌐 URL de la función:${NC}"
        echo "$FUNCTION_URL"

        # Guardar URL en archivo
        echo "$FUNCTION_URL" > ../function-url.txt
        echo ""
        echo -e "${GREEN}URL guardada en function-url.txt${NC}"
    fi

    # Mostrar siguiente pasos
    echo ""
    echo -e "${YELLOW}📋 Próximos pasos:${NC}"
    echo ""
    echo "1. Configurar variables de entorno sensibles:"
    echo "   gcloud functions deploy processAccountingETL \\"
    echo "     --update-env-vars ANTHROPIC_API_KEY=tu_key,TRELLO_API_KEY=tu_key"
    echo ""
    echo "2. Configurar webhook en Make.com con la URL:"
    echo "   $FUNCTION_URL"
    echo ""
    echo "3. Ver logs:"
    echo "   gcloud functions logs read processAccountingETL --limit 50"
    echo ""
    echo "4. Test local:"
    echo "   curl -X POST $FUNCTION_URL \\"
    echo "     -H 'Content-Type: application/json' \\"
    echo "     -d '{\"fileUrl\":\"...\",\"sheetName\":\"BANCO\"}'"

else
    echo ""
    echo -e "${RED}❌ Error en el deployment${NC}"
    echo "Revisa los logs con: gcloud functions logs read processAccountingETL"
    exit 1
fi
