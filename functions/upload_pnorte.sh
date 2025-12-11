#!/bin/bash

# Script para cargar archivos de Pinco Norte al ETL
ETL_URL="https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL/async"
LOTE="BATCH_2025-12-04"
ORG="Pinco Norte"

upload_file() {
    local FILE_PATH="$1"
    local TIPO="$2"
    local BANCO="$3"

    local FILE_NAME=$(basename "$FILE_PATH")
    local FILE_BASE64=$(base64 -w 0 "$FILE_PATH")

    echo ""
    echo "📤 Subiendo: $FILE_NAME"
    echo "   Tipo: $TIPO, Banco: ${BANCO:-N/A}"

    # Construir JSON
    local JSON
    if [ -n "$BANCO" ]; then
        JSON=$(cat <<EOF
{
    "fileData": "$FILE_BASE64",
    "fileName": "$FILE_NAME",
    "tipo": "$TIPO",
    "org": "$ORG",
    "persona": "Sistema",
    "lote": "$LOTE",
    "banco": "$BANCO"
}
EOF
)
    else
        JSON=$(cat <<EOF
{
    "fileData": "$FILE_BASE64",
    "fileName": "$FILE_NAME",
    "tipo": "$TIPO",
    "org": "$ORG",
    "persona": "Sistema",
    "lote": "$LOTE"
}
EOF
)
    fi

    # Enviar request
    RESPONSE=$(curl -s -X POST "$ETL_URL" \
        -H "Content-Type: application/json" \
        -d "$JSON")

    # Extraer jobId
    JOB_ID=$(echo "$RESPONSE" | grep -o '"jobId":"[^"]*"' | cut -d'"' -f4)

    if [ -n "$JOB_ID" ]; then
        echo "   ✅ Job creado: $JOB_ID"
        echo "$JOB_ID" >> /tmp/pnorte_jobs.txt
    else
        echo "   ❌ Error: $RESPONSE"
    fi

    # Esperar un poco entre uploads
    sleep 3
}

echo "========================================"
echo "CARGA DE ARCHIVOS PINCO NORTE"
echo "========================================"
echo "URL: $ETL_URL"
echo "Org: $ORG"
echo "Lote: $LOTE"

# Limpiar archivo de jobs
> /tmp/pnorte_jobs.txt

# Cargar archivos
upload_file "/home/pc-ll/Descargas/CON2/06-BANCRECER ALFREDO.xls" "BANCO" "BANCRECER"
upload_file "/home/pc-ll/Descargas/CON2/06-BANESCO ALFREDO.xlsx" "BANCO" "BANESCO"
upload_file "/home/pc-ll/Descargas/CON2/06-BANESCO PINCONORTE.xls" "BANCO" "BANESCO"
upload_file "/home/pc-ll/Descargas/CON2/06-TRANSF BANCARIAS.XLS" "BANCO" ""
upload_file "/home/pc-ll/Descargas/CON2/06-GASTOS-VENTAS.XLS" "GASTO" ""
upload_file "/home/pc-ll/Descargas/CON2/06-ZELLE.XLS" "VENTA" ""

echo ""
echo "========================================"
echo "RESUMEN"
echo "========================================"
echo "Jobs creados:"
cat /tmp/pnorte_jobs.txt
