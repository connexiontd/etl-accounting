/**
 * COMPONENTE: Tabla de Revisión Manual
 *
 * Muestra matches con score 60-70% que requieren aprobación manual.
 * Permite aprobar o rechazar matches.
 */

import React from 'react';
import PropTypes from 'prop-types';
import DataTable from '../shared/DataTable';
import '../../styles/ReconciliationTables.css';
import { t } from '../../i18n/i18n-es';
import { createStoreColumn } from '../../utils/storeBadge';

function RevisionManualTable({ data, onAprobar, onRechazar, showStoreColumn = false }) {
  /**
   * Renderiza el badge de score con color
   */
  const renderScoreBadge = (score) => {
    const percentage = Math.round(score * 100);
    let colorClass = 'score-low';

    if (percentage >= 75) colorClass = 'score-high';
    else if (percentage >= 65) colorClass = 'score-medium';

    return (
      <span className={`badge-score ${colorClass}`}>
        {percentage}%
      </span>
    );
  };

  /**
   * Definición de columnas
   */
  const baseColumns = [
    {
      key: 'fecha_venta',
      header: t('tables.revision.columns.fechaVenta'),
      width: '110px',
      accessor: (row) => {
        if (!row.venta?.fecha) return '-';
        const fecha = row.venta.fecha;
        if (typeof fecha === 'object' && fecha.value) {
          return fecha.value;
        }
        return fecha;
      },
      render: (row) => {
        if (!row.venta?.fecha) return '-';
        try {
          let fechaStr = row.venta.fecha;
          if (typeof fechaStr === 'object' && fechaStr.value) {
            fechaStr = fechaStr.value;
          }
          // FIXED (2025-12-01): Parse fecha sin conversión UTC
          if (typeof fechaStr === 'string' && fechaStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
            const [year, month, day] = fechaStr.split('-');
            return `${day}/${month}/${year}`;
          }
          return String(fechaStr);
        } catch (e) {
          return '-';
        }
      },
      className: 'text-center'
    },
    {
      key: 'cliente',
      header: t('tables.revision.columns.cliente'),
      width: '180px',
      accessor: (row) => row.venta.cliente || '-'
    },
    {
      key: 'monto_venta',
      header: t('tables.revision.columns.montoVenta'),
      width: '120px',
      accessor: (row) => row.venta.monto_bs,
      render: (row) => (
        <span className="monto-bs">
          {Number(row.venta.monto_bs || 0).toLocaleString('es-VE', {
            minimumFractionDigits: 2
          })} Bs
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'descripcion_banco',
      header: t('tables.revision.columns.descripcionBanco'),
      width: '250px',
      accessor: (row) => row.movimiento.descripcion || '-',
      render: (row) => (
        <span className="descripcion-truncate" title={row.movimiento.descripcion}>
          {row.movimiento.descripcion || '-'}
        </span>
      )
    },
    {
      key: 'monto_banco',
      header: t('tables.revision.columns.montoBanco'),
      width: '120px',
      accessor: (row) => row.movimiento.monto,
      render: (row) => (
        <span className="monto-bs">
          {Number(row.movimiento.monto || 0).toLocaleString('es-VE', {
            minimumFractionDigits: 2
          })} Bs
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'diferencia',
      header: t('tables.revision.columns.diferencia'),
      width: '110px',
      accessor: (row) => Math.abs((row.venta.monto_bs || 0) - (row.movimiento.monto || 0)),
      render: (row) => {
        const diff = Math.abs((row.venta.monto_bs || 0) - (row.movimiento.monto || 0));
        return (
          <span className={diff < 1 ? 'diff-small' : diff < 10 ? 'diff-medium' : 'diff-large'}>
            ±{diff.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'score',
      header: t('tables.revision.columns.score'),
      width: '90px',
      accessor: (row) => row.score_total,
      render: (row) => renderScoreBadge(row.score_total || 0),
      className: 'text-center'
    },
    {
      key: 'metodo',
      header: t('tables.revision.columns.metodo'),
      width: '120px',
      accessor: (row) => row.metodo_matching || '-',
      render: (row) => {
        const metodo = row.metodo_matching || 'scoring';
        const labels = {
          'factura_exacta': t('tables.conciliados.metodos.factura'),
          'cedula': t('tables.conciliados.metodos.cedula'),
          'scoring': t('tables.conciliados.metodos.scoring'),
          'ia': t('tables.conciliados.metodos.ia')
        };
        return (
          <span className={`badge-metodo-match ${metodo}`}>
            {labels[metodo] || metodo}
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'acciones',
      header: t('tables.revision.columns.acciones'),
      width: '200px',
      sortable: false,
      render: (row) => (
        <div className="table-actions">
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (onAprobar) onAprobar(row);
            }}
            className="btn-action btn-approve"
            title={t('tables.revision.aprobar')}
          >
            ✅ {t('tables.revision.aprobar')}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (onRechazar) onRechazar(row);
            }}
            className="btn-action btn-reject"
            title={t('tables.revision.rechazar')}
          >
            ❌ {t('tables.revision.rechazar')}
          </button>
        </div>
      ),
      className: 'text-center'
    }
  ];

  // Construir columnas finales: insertar tienda antes de acciones si showStoreColumn
  const columns = showStoreColumn
    ? [...baseColumns.slice(0, -1), createStoreColumn(t), baseColumns[baseColumns.length - 1]]
    : baseColumns;

  /**
   * Handler para click en fila
   */
  const handleRowClick = (row) => {
    console.log('[REVISION] Fila clickeada:', row);
    // Aquí se podría abrir un modal con comparación detallada
  };

  return (
    <div className="revision-manual-table">
      <div className="table-header">
        <h3>⚠️ {t('tables.revision.title')}</h3>
        <p className="table-description">
          {t('tables.revision.description')}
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
        emptyMessage={t('tables.revision.empty')}
        className="revision-manual"
      />

      {data.length > 0 && (
        <div className="table-summary">
          <div className="summary-item">
            <span className="summary-label">{t('tables.revision.summary.requierenRevision')}:</span>
            <span className="summary-value warning">{data.length}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">{t('tables.revision.summary.scorePromedio')}:</span>
            <span className="summary-value">
              {Math.round(
                (data.reduce((sum, row) => sum + (row.score_total || 0), 0) / data.length) * 100
              )}%
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

RevisionManualTable.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  onAprobar: PropTypes.func,
  onRechazar: PropTypes.func
};

RevisionManualTable.defaultProps = {
  onAprobar: null,
  onRechazar: null
};

export default RevisionManualTable;
