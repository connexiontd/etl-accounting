/**
 * COMPONENTE: Tabla de Gastos Conciliados
 *
 * Muestra todos los EGRESOS (gastos) que fueron conciliados exitosamente
 * con sus respectivos movimientos bancarios (débitos).
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import DataTable from '../shared/DataTable';
import '../../styles/ReconciliationTables.css';
import { createStoreColumn } from '../../utils/storeBadge';

function GastosConciliadosTable({ data, onVerDetalles, onRevertir, showStoreColumn = false }) {
  /**
   * Renderiza el badge de score/confianza
   */
  const renderScoreBadge = (score) => {
    const percentage = Math.round(score * 100);
    let colorClass = 'score-low';

    if (percentage >= 90) colorClass = 'score-excellent';
    else if (percentage >= 80) colorClass = 'score-high';
    else if (percentage >= 70) colorClass = 'score-medium';

    return (
      <span className={`badge-score ${colorClass}`}>
        {percentage}%
      </span>
    );
  };

  /**
   * Helper para formatear fechas (soporta ISO y YYYY-MM-DD)
   */
  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      // Si es objeto con .value
      if (typeof dateStr === 'object' && dateStr.value) {
        dateStr = dateStr.value;
      }
      // Si es ISO timestamp (2025-12-04T16:20:44.275Z)
      if (typeof dateStr === 'string' && dateStr.includes('T')) {
        const d = new Date(dateStr);
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}/${month}/${year}`;
      }
      // Si es YYYY-MM-DD
      if (typeof dateStr === 'string' && dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
        const [year, month, day] = dateStr.split('-');
        return `${day}/${month}/${year}`;
      }
      return String(dateStr);
    } catch (e) {
      return '-';
    }
  };

  /**
   * Definición de columnas
   */
  const baseColumns = [
    {
      key: 'fecha',
      header: 'Fecha',
      width: '110px',
      accessor: (row) => formatDate(row.fecha || row.timestamp_conciliacion),  // Formateado para CSV
      render: (row) => formatDate(row.fecha || row.timestamp_conciliacion),
      className: 'text-center'
    },
    {
      key: 'descripcion_gasto',
      header: 'Gasto',
      width: '200px',
      accessor: (row) => row.gasto?.descripcion || '-',
      render: (row) => (
        <div>
          <div style={{ fontWeight: '500' }}>
            {row.gasto?.descripcion || '-'}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
            {row.gasto?.categoria || 'Sin categoría'}
          </div>
        </div>
      )
    },
    {
      key: 'monto_gasto',
      header: 'Monto Gasto',
      width: '120px',
      accessor: (row) => Math.abs(row.gasto?.monto_bs || 0),
      render: (row) => (
        <span className="monto-bs" style={{ color: '#b91c1c' }}>
          {Math.abs(Number(row.gasto?.monto_bs || 0)).toLocaleString('es-VE', {
            minimumFractionDigits: 2
          })} Bs
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'monto_banco',
      header: 'Monto Banco',
      width: '120px',
      accessor: (row) => Math.abs(row.movimiento?.monto || 0),
      render: (row) => (
        <span className="monto-bs" style={{ color: '#b91c1c' }}>
          {Math.abs(Number(row.movimiento?.monto || 0)).toLocaleString('es-VE', {
            minimumFractionDigits: 2
          })} Bs
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'diferencia',
      header: 'Diferencia',
      width: '90px',
      accessor: (row) => {
        // Usar valores absolutos para comparar (gasto positivo, banco puede ser negativo)
        const montoGasto = Math.abs(row.gasto?.monto_bs || 0);
        const montoBanco = Math.abs(row.movimiento?.monto || 0);
        return Math.abs(montoGasto - montoBanco);
      },
      render: (row) => {
        const montoGasto = Math.abs(row.gasto?.monto_bs || 0);
        const montoBanco = Math.abs(row.movimiento?.monto || 0);
        const diff = Math.abs(montoGasto - montoBanco);
        if (diff < 0.01) return <span className="diff-exact">Exacto</span>;
        return (
          <span className={diff < 1 ? 'diff-small' : 'diff-medium'}>
            ±{diff.toFixed(2)}
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'banco',
      header: 'Banco / Ref.',
      width: '130px',
      accessor: (row) => row.movimiento?.banco || '-',
      render: (row) => (
        <div>
          <div style={{ fontSize: '0.85rem', fontWeight: '500' }}>
            {(row.movimiento?.banco || '-').substring(0, 12)}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', fontFamily: 'monospace' }}>
            {(row.movimiento?.referencia || '-').substring(0, 15)}
          </div>
        </div>
      ),
      className: 'text-center'
    },
    {
      key: 'descripcion_banco',
      header: 'Desc. Bancaria',
      width: '160px',
      accessor: (row) => row.movimiento?.descripcion || '-',
      render: (row) => (
        <div style={{ fontSize: '0.85rem', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
             title={row.movimiento?.descripcion || '-'}>
          {row.movimiento?.descripcion || '-'}
        </div>
      )
    },
    {
      key: 'score',
      header: 'Score',
      width: '80px',
      accessor: (row) => row.score || 0,
      render: (row) => renderScoreBadge(row.score || 0),
      className: 'text-center'
    },
    {
      key: 'acciones',
      header: 'Acciones',
      width: '180px',
      sortable: false,
      render: (row) => (
        <div className="table-actions">
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (onVerDetalles) onVerDetalles(row);
            }}
            className="btn-action btn-details"
            title="Ver detalles"
          >
            Ver
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (onRevertir) onRevertir(row);
            }}
            className="btn-action btn-revert"
            title="Revertir"
          >
            Revertir
          </button>
        </div>
      ),
      className: 'text-center'
    }
  ];

  // Construir columnas finales: insertar tienda antes de acciones si showStoreColumn
  const columns = showStoreColumn
    ? [...baseColumns.slice(0, -1), createStoreColumn({ 'tables.tienda': 'Tienda' }), baseColumns[baseColumns.length - 1]]
    : baseColumns;

  /**
   * Handler para click en fila
   */
  const handleRowClick = (row) => {
    console.log('[GASTOS-CONCILIADOS] Fila clickeada:', row);
    if (onVerDetalles) onVerDetalles(row);
  };

  /**
   * Calcular estadísticas
   */
  const stats = useMemo(() => {
    if (!data.length) return null;

    const totalMonto = data.reduce((sum, r) => sum + (r.gasto?.monto_bs || 0), 0);
    const scorePromedio = data.reduce((sum, r) => sum + (r.score || 0), 0) / data.length;

    const porCategoria = data.reduce((acc, row) => {
      const categoria = row.gasto?.categoria || 'Sin categoría';
      acc[categoria] = (acc[categoria] || 0) + 1;
      return acc;
    }, {});

    return {
      totalMonto,
      scorePromedio,
      porCategoria
    };
  }, [data]);

  return (
    <div className="gastos-conciliados-table">
      <div className="table-header">
        <h3>💸 Gastos Conciliados</h3>
        <p className="table-description">
          Egresos conciliados exitosamente con movimientos bancarios (débitos)
        </p>
      </div>

      <DataTable
        columns={columns}
        data={data}
        pageSize={25}
        searchable={true}
        sortable={true}
        exportable={true}
        onRowClick={handleRowClick}
        emptyMessage="No hay gastos conciliados para mostrar"
        className="gastos-conciliados"
      />

      {stats && (
        <div className="table-summary gastos-summary" style={{ borderColor: '#ef4444' }}>
          <div className="summary-item">
            <span className="summary-label">Total Gastos Conciliados:</span>
            <span className="summary-value" style={{ color: '#ef4444' }}>{data.length}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Monto Total:</span>
            <span className="summary-value" style={{ color: '#ef4444' }}>
              -{stats.totalMonto.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
            </span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Score Promedio:</span>
            <span className="summary-value excellent">
              {Math.round(stats.scorePromedio * 100)}%
            </span>
          </div>
          {Object.keys(stats.porCategoria).length <= 5 && (
            <div className="summary-item">
              <span className="summary-label">Por Categoría:</span>
              <span className="summary-value">
                {Object.entries(stats.porCategoria).slice(0, 3).map(([cat, count]) => (
                  <small key={cat} className="metodo-stat">
                    {cat.substring(0, 15)}: {count}
                  </small>
                )).reduce((prev, curr, i) => i === 0 ? [curr] : [prev, ' • ', curr], [])}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

GastosConciliadosTable.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  onVerDetalles: PropTypes.func,
  onRevertir: PropTypes.func,
  showStoreColumn: PropTypes.bool
};

GastosConciliadosTable.defaultProps = {
  onVerDetalles: null,
  onRevertir: null,
  showStoreColumn: false
};

export default GastosConciliadosTable;
