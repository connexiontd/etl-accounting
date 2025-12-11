#!/bin/bash

# Test de la Cloud Function en Producción

FUNCTION_URL="https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL"

echo ""
echo "🧪 PROBANDO CLOUD FUNCTION EN PRODUCCIÓN"
echo "=========================================="
echo ""
echo "URL: $FUNCTION_URL"
echo ""

# Test 1: Verificar que el endpoint responde
echo "📝 TEST 1: Verificar endpoint (POST sin datos)"
echo ""

RESPONSE=$(curl -s -X POST "$FUNCTION_URL" \
  -H "Content-Type: application/json" \
  -d '{}' \
  -w "\nHTTP_CODE:%{http_code}")

HTTP_CODE=$(echo "$RESPONSE" | grep "HTTP_CODE" | cut -d':' -f2)
BODY=$(echo "$RESPONSE" | grep -v "HTTP_CODE")

echo "HTTP Code: $HTTP_CODE"
echo "Response:"
echo "$BODY" | python3 -m json.tool 2>/dev/null || echo "$BODY"

if [ "$HTTP_CODE" == "500" ] || [ "$HTTP_CODE" == "200" ]; then
  echo "✅ Endpoint responde (esperado error por falta de datos)"
else
  echo "❌ Endpoint no responde correctamente"
fi

echo ""
echo "=========================================="
echo ""
echo "✅ TEST COMPLETADO"
echo ""
echo "💡 Para probar con un archivo real, usa:"
echo ""
echo "curl -X POST $FUNCTION_URL \\"
echo "  -H \"Content-Type: application/json\" \\"
echo "  -d '{"
echo "    \"fileUrl\": \"https://tu-url.com/archivo.xls\","
echo "    \"fileName\": \"documento.xls\","
echo "    \"sheetName\": \"TRANSACCIONES\","
echo "    \"org\": \"P. Norte\","
echo "    \"persona\": \"Tu Nombre\""
echo "  }'"
echo ""
