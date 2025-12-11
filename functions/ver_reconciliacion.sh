#!/bin/bash

# Script para ver información de reconciliación bancaria
# Uso: ./ver_reconciliacion.sh [comando] [fecha]

PROJECT_ID="gen-lang-client-0842380904"
DATASET="empresa_accounting"

# Colores
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Función para mostrar ayuda
show_help() {
    echo -e "${BLUE}=== Sistema de Reconciliación Bancaria ===${NC}"
    echo ""
    echo "Uso: ./ver_reconciliacion.sh [comando] [fecha]"
    echo ""
    echo "Comandos disponibles:"
    echo ""
    echo "  ${GREEN}resumen${NC}              - Ver resumen de reconciliación por día"
    echo "  ${GREEN}matches [fecha]${NC}      - Ver matches detallados (banco + venta)"
    echo "  ${GREEN}revision [fecha]${NC}     - Ver movimientos que requieren revisión manual"
    echo "  ${GREEN}sin-reconciliar${NC}      - Ver movimientos bancarios sin reconciliar"
    echo "  ${GREEN}stats [fecha]${NC}        - Ver estadísticas de una ejecución"
    echo "  ${GREEN}ventas [fecha]${NC}       - Ver ventas reconciliadas"
    echo ""
    echo "Ejemplos:"
    echo "  ./ver_reconciliacion.sh resumen"
    echo "  ./ver_reconciliacion.sh matches 2025-11-10"
    echo "  ./ver_reconciliacion.sh revision 2025-11-10"
    echo ""
}

# Función: Resumen por día
cmd_resumen() {
    echo -e "${BLUE}📊 Resumen de Reconciliación por Día${NC}"
    echo ""

    bq query --use_legacy_sql=false --format=prettyjson "
    SELECT
      DATE(fecha) as fecha,
      COUNT(*) as total,
      COUNTIF(estado_reconciliacion = 'RECONCILIADO') as reconciliados,
      COUNTIF(estado_reconciliacion = 'NO_RECONCILIADO') as no_reconciliados,
      COUNTIF(estado_reconciliacion = 'NO_RECONCILIABLE') as no_reconciliables,
      COUNTIF(requiere_revision_manual = true) as requieren_revision,
      ROUND(COUNTIF(estado_reconciliacion = 'RECONCILIADO') * 100.0 / COUNT(*), 1) as porcentaje
    FROM \`$PROJECT_ID.$DATASET.banco_backup\`
    WHERE fecha_reconciliacion IS NOT NULL
    GROUP BY DATE(fecha)
    ORDER BY fecha DESC
    LIMIT 10
    " 2>/dev/null | python3 -c "
import sys, json
data = json.load(sys.stdin)

print(f\"{'Fecha':<12} {'Total':<7} {'✅ OK':<7} {'❌ No':<7} {'⚠️ N/A':<7} {'🔍 Rev':<7} {'% Éxito'}\")
print('-' * 70)

for row in data:
    fecha = row['fecha']
    total = row['total']
    ok = row['reconciliados']
    no = row['no_reconciliados']
    na = row['no_reconciliables']
    rev = row['requieren_revision']
    pct = row['porcentaje']

    print(f\"{fecha:<12} {total:<7} {ok:<7} {no:<7} {na:<7} {rev:<7} {pct}%\")
"
}

# Función: Ver matches detallados
cmd_matches() {
    local fecha=${1:-$(date +%Y-%m-%d)}

    echo -e "${BLUE}💰 Matches Detallados - $fecha${NC}"
    echo ""

    bq query --use_legacy_sql=false "
    SELECT
      b.descripcion as banco,
      CAST(b.monto_usd AS FLOAT64) as b_monto,
      v.descripcion as venta,
      CAST(v.monto_usd AS FLOAT64) as v_monto,
      ROUND(ABS(CAST(b.monto_usd AS FLOAT64) - CAST(v.monto_usd AS FLOAT64)), 2) as diff,
      CASE
        WHEN b.requiere_revision_manual THEN '🔴'
        ELSE '🟢'
      END as status
    FROM \`$PROJECT_ID.$DATASET.banco_backup\` b
    LEFT JOIN \`$PROJECT_ID.$DATASET.venta_backup\` v
      ON b.reconciliacion_id = v.reconciliacion_id
      AND v.estado_reconciliacion = 'RECONCILIADO'
    WHERE b.estado_reconciliacion = 'RECONCILIADO'
      AND DATE(b.fecha) = '$fecha'
    ORDER BY b.fecha_reconciliacion DESC
    LIMIT 20
    "
}

# Función: Ver movimientos que requieren revisión
cmd_revision() {
    local fecha=${1:-$(date +%Y-%m-%d)}

    echo -e "${YELLOW}🔍 Movimientos que Requieren Revisión Manual - $fecha${NC}"
    echo ""

    bq query --use_legacy_sql=false "
    SELECT
      descripcion,
      CAST(monto_usd AS FLOAT64) as monto,
      estado_reconciliacion as estado,
      notas_reconciliacion as notas
    FROM \`$PROJECT_ID.$DATASET.banco_backup\`
    WHERE (requiere_revision_manual = true OR estado_reconciliacion = 'NO_RECONCILIADO')
      AND DATE(fecha) = '$fecha'
    ORDER BY ABS(CAST(monto_usd AS FLOAT64)) DESC
    LIMIT 30
    "
}

# Función: Ver sin reconciliar
cmd_sin_reconciliar() {
    echo -e "${RED}❌ Movimientos Bancarios Sin Reconciliar (últimos 30 días)${NC}"
    echo ""

    bq query --use_legacy_sql=false "
    SELECT
      DATE(fecha) as fecha,
      descripcion,
      CAST(monto_usd AS FLOAT64) as monto,
      estado_reconciliacion
    FROM \`$PROJECT_ID.$DATASET.banco_backup\`
    WHERE (estado_reconciliacion IS NULL OR estado_reconciliacion = 'NO_RECONCILIADO')
      AND CAST(monto_usd AS FLOAT64) > 0
      AND DATE(fecha) >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAYS)
    ORDER BY fecha DESC
    LIMIT 50
    "
}

# Función: Estadísticas de última ejecución
cmd_stats() {
    echo -e "${BLUE}📈 Estadísticas de la Última Ejecución${NC}"
    echo ""

    bq query --use_legacy_sql=false --format=prettyjson "
    WITH ultima_ejecucion AS (
      SELECT MAX(reconciliacion_execution_id) as exec_id
      FROM \`$PROJECT_ID.$DATASET.banco_backup\`
      WHERE reconciliacion_execution_id IS NOT NULL
    )
    SELECT
      COUNT(*) as total,
      COUNTIF(estado_reconciliacion = 'RECONCILIADO') as reconciliados,
      COUNTIF(estado_reconciliacion = 'NO_RECONCILIADO') as no_reconciliados,
      COUNTIF(estado_reconciliacion = 'NO_RECONCILIABLE') as no_reconciliables,
      COUNTIF(requiere_revision_manual = true) as requieren_revision,
      ANY_VALUE(reconciliacion_execution_id) as execution_id,
      MIN(fecha_reconciliacion) as inicio,
      MAX(fecha_reconciliacion) as fin
    FROM \`$PROJECT_ID.$DATASET.banco_backup\` b
    CROSS JOIN ultima_ejecucion u
    WHERE b.reconciliacion_execution_id = u.exec_id
    " 2>/dev/null | python3 -c "
import sys, json
data = json.load(sys.stdin)

if data:
    row = data[0]
    print(f\"Execution ID: {row['execution_id']}\")
    print(f\"Período: {row['inicio']} - {row['fin']}\")
    print()
    print(f\"Total procesados:     {row['total']}\")
    print(f\"✅ Reconciliados:     {row['reconciliados']}\")
    print(f\"❌ No reconciliados:  {row['no_reconciliados']}\")
    print(f\"⚠️  No reconciliables: {row['no_reconciliables']}\")
    print(f\"🔍 Requieren revisión: {row['requieren_revision']}\")
    print()
    pct = round(row['reconciliados'] * 100.0 / row['total'], 1) if row['total'] > 0 else 0
    print(f\"Tasa de éxito: {pct}%\")
"
}

# Función: Ver ventas reconciliadas
cmd_ventas() {
    local fecha=${1:-$(date +%Y-%m-%d)}

    echo -e "${GREEN}🛍️  Ventas Reconciliadas - $fecha${NC}"
    echo ""

    bq query --use_legacy_sql=false "
    SELECT
      descripcion as cliente,
      CAST(monto_usd AS FLOAT64) as monto,
      type as tipo,
      estado_reconciliacion as estado,
      DATE(fecha_reconciliacion) as fecha_recon
    FROM \`$PROJECT_ID.$DATASET.venta_backup\`
    WHERE estado_reconciliacion = 'RECONCILIADO'
      AND DATE(fecha) = '$fecha'
    ORDER BY fecha_reconciliacion DESC
    LIMIT 20
    "
}

# Main
COMMAND=${1:-help}

case $COMMAND in
    resumen)
        cmd_resumen
        ;;
    matches)
        cmd_matches $2
        ;;
    revision)
        cmd_revision $2
        ;;
    sin-reconciliar)
        cmd_sin_reconciliar
        ;;
    stats)
        cmd_stats
        ;;
    ventas)
        cmd_ventas $2
        ;;
    help|--help|-h)
        show_help
        ;;
    *)
        echo -e "${RED}Error: Comando desconocido '$COMMAND'${NC}"
        echo ""
        show_help
        exit 1
        ;;
esac
