/**
 * COMPONENTE: Tabla de Transferencias Internas
 *
 * Muestra movimientos entre cuentas propias que deben ser marcados
 * como transferencias internas y excluidos de conciliación.
 */

import React from 'react';
import PropTypes from 'prop-types';
import DataTable from '../shared/DataTable';
import '../../styles/ReconciliationTables.css';
import { t } from '../../i18n/i18n-es';
import { createStoreColumn } from '../../utils/storeBadge';

function TransferenciasInternasTable({ data, onMarcarInterna, onDesmarcar, showStoreColumn = false }) {
  /**
   * Determina el tipo de transferencia
   */
  const getTipoTransferencia = (descripcion) => {
    const desc = (descripcion || '').toLowerCase();
    if (desc.includes('transferencia') || desc.includes('trf')) return t('tables.transferencias.tipos.transferencia');
    if (desc.includes('traspaso')) return t('tables.transferencias.tipos.traspaso');
    if (desc.includes('cheque')) return t('tables.transferencias.tipos.cheque');
    if (desc.includes('comision') || desc.includes('com.')) return t('tables.transferencias.tipos.comision');
    return t('tables.transferencias.tipos.otro');
  };

  /**
   * Definición de columnas
   */
  const baseColumns = [
    {
      key: 'fecha',
      header: t('tables.transferencias.columns.fecha'),
      width: '110px',
      accessor: (row) => {
        if (!row.fecha) return '-';
        if (typeof row.fecha === 'object' && row.fecha.value) {
          return row.fecha.value;
        }
        return row.fecha;
      },
      render: (row) => {
        if (!row.fecha) return '-';
        try {
          let fechaStr = row.fecha;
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
      key: 'banco',
      header: t('tables.transferencias.columns.banco'),
      width: '120px',
      accessor: (row) => row.banco || '-'
    },
    {
      key: 'descripcion',
      header: t('tables.transferencias.columns.descripcion'),
      width: '300px',
      accessor: (row) => row.descripcion || '-',
      render: (row) => (
        <span className="descripcion-truncate" title={row.descripcion}>
          {row.descripcion || '-'}
        </span>
      )
    },
    {
      key: 'monto',
      header: t('tables.transferencias.columns.monto'),
      width: '130px',
      accessor: (row) => Math.abs(row.monto || 0),
      render: (row) => {
        const monto = Number(row.monto || 0);
        const isNegative = monto < 0;
        return (
          <span className={`monto-bs ${isNegative ? 'monto-negativo' : 'monto-positivo'}`}>
            {isNegative ? '-' : '+'}{Math.abs(monto).toLocaleString('es-VE', {
              minimumFractionDigits: 2
            })} Bs
          </span>
        );
      },
      className: 'text-right'
    },
    {
      key: 'tipo',
      header: t('tables.transferencias.columns.tipo'),
      width: '130px',
      accessor: (row) => getTipoTransferencia(row.descripcion),
      render: (row) => {
        const tipo = getTipoTransferencia(row.descripcion);
        return (
          <span className={`badge-tipo-transferencia ${tipo.toLowerCase()}`}>
            {tipo}
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'estado',
      header: t('tables.transferencias.columns.estado'),
      width: '120px',
      accessor: (row) => row.es_transferencia_interna ? t('tables.transferencias.estados.marcada') : t('tables.transferencias.estados.detectada'),
      render: (row) => (
        <span className={`badge-estado ${row.es_transferencia_interna ? 'marcada' : 'detectada'}`}>
          {row.es_transferencia_interna ? `✓ ${t('tables.transferencias.estados.marcada')}` : `⚠ ${t('tables.transferencias.estados.detectada')}`}
        </span>
      ),
      className: 'text-center'
    },
    {
      key: 'acciones',
      header: t('tables.transferencias.columns.acciones'),
      width: '180px',
      sortable: false,
      render: (row) => (
        <div className="table-actions">
          {!row.es_transferencia_interna ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (onMarcarInterna) onMarcarInterna(row);
              }}
              className="btn-action btn-mark"
              title={t('tables.transferencias.marcar')}
            >
              ✓ {t('tables.transferencias.marcar')}
            </button>
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (onDesmarcar) onDesmarcar(row);
              }}
              className="btn-action btn-unmark"
              title={t('tables.transferencias.desmarcar')}
            >
              ✗ {t('tables.transferencias.desmarcar')}
            </button>
          )}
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
    console.log('[TRANSFERENCIAS] Fila clickeada:', row);
  };

  return (
    <div className="transferencias-internas-table">
      <div className="table-header">
        <h3>🔄 {t('tables.transferencias.title')}</h3>
        <p className="table-description">
          {t('tables.transferencias.description')}
        </p>
      </div>

      <div className="table-info-banner">
        <span className="info-icon">ℹ️</span>
        <div className="info-text">
          <strong>{t('tables.transferencias.infoBanner.title')}</strong>
          <p>{t('tables.transferencias.infoBanner.description')}</p>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={data}
        pageSize={25}
        searchable={true}
        sortable={true}
        exportable={true}
        onRowClick={handleRowClick}
        emptyMessage={t('tables.transferencias.empty')}
        className="transferencias-internas"
      />

      {data.length > 0 && (
        <div className="table-summary">
          <div className="summary-item">
            <span className="summary-label">{t('tables.transferencias.summary.totalDetectadas')}:</span>
            <span className="summary-value">{data.length}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">{t('tables.transferencias.summary.marcadas')}:</span>
            <span className="summary-value success">
              {data.filter(row => row.es_transferencia_interna).length}
            </span>
          </div>
          <div className="summary-item">
            <span className="summary-label">{t('tables.transferencias.summary.pendientes')}:</span>
            <span className="summary-value warning">
              {data.filter(row => !row.es_transferencia_interna).length}
            </span>
          </div>
          <div className="summary-item">
            <span className="summary-label">{t('tables.transferencias.summary.montoTotal')}:</span>
            <span className="summary-value monto">
              {data.reduce((sum, row) => sum + Math.abs(Number(row.monto || 0)), 0).toLocaleString('es-VE', {
                minimumFractionDigits: 2
              })} Bs
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

TransferenciasInternasTable.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  onMarcarInterna: PropTypes.func,
  onDesmarcar: PropTypes.func,
  showStoreColumn: PropTypes.bool
};

TransferenciasInternasTable.defaultProps = {
  onMarcarInterna: null,
  onDesmarcar: null,
  showStoreColumn: false
};

export default TransferenciasInternasTable;
