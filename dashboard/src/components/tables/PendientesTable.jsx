/**
 * COMPONENTE: Tabla de Ventas Pendientes
 *
 * Muestra las ventas que no han sido conciliadas.
 * Permite buscar matches manuales.
 */

import React from 'react';
import PropTypes from 'prop-types';
import DataTable from '../shared/DataTable';
import '../../styles/ReconciliationTables.css';
import { t } from '../../i18n/i18n-es';
import { createStoreColumn } from '../../utils/storeBadge';

function PendientesTable({ data, onBuscarMatch, onConciliar, showStoreColumn = false }) {
  /**
   * Helper para categorizar método de pago
   */
  const getMetodoCategoria = (metodo) => {
    if (!metodo) return { label: 'Otro', color: '#6b7280', icon: '❓' };
    const m = metodo.toLowerCase();

    if (m.includes('zelle')) {
      return { label: 'Zelle', color: '#6366f1', icon: '💵' };
    }
    if (m.includes('pos') || m.includes('punto')) {
      return { label: 'POS', color: '#f59e0b', icon: '💳' };
    }
    if (m.includes('movil') || m.includes('móvil') || m.includes('transfer') || m.includes('pago') || m.includes('bancario')) {
      return { label: 'Pago Bancario', color: '#047857', icon: '🏦' };
    }
    if (m.includes('efectivo') || m.includes('cash')) {
      return { label: 'Efectivo', color: '#8b5cf6', icon: '💰' };
    }
    return { label: 'Otro', color: '#6b7280', icon: '📄' };
  };

  /**
   * Definición de columnas
   */
  const baseColumns = [
    {
      key: 'fecha',
      header: t('tables.pendientes.columns.fecha'),
      width: '110px',
      accessor: (row) => {
        // Fecha puede venir como objeto {value: 'date'} o string directo
        if (!row.fecha) return '-';
        if (typeof row.fecha === 'object' && row.fecha.value) {
          return row.fecha.value;
        }
        return row.fecha;
      },
      render: (row) => {
        if (!row.fecha) return '-';
        try {
          // Extraer valor si es objeto
          let fechaStr = row.fecha;
          if (typeof row.fecha === 'object' && row.fecha.value) {
            fechaStr = row.fecha.value;
          }

          // FIXED (2025-12-01): Parse fecha sin conversión UTC
          // Format: YYYY-MM-DD -> DD/MM/YYYY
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
      header: t('tables.pendientes.columns.cliente'),
      width: '200px',
      accessor: (row) => row.cliente || row.nombre_cliente || '-',
      render: (row) => {
        const categoria = getMetodoCategoria(row.metodo_pago);
        return (
          <div style={{ maxWidth: '200px' }}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: '500' }}>
              {row.cliente || row.nombre_cliente || '-'}
            </div>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              marginTop: '2px',
              padding: '1px 6px',
              background: `${categoria.color}15`,
              color: categoria.color,
              borderRadius: '4px',
              fontSize: '0.7rem',
              fontWeight: '600'
            }}>
              <span>{categoria.icon}</span>
              <span>{categoria.label}</span>
            </div>
          </div>
        );
      }
    },
    {
      key: 'num_factura',
      header: 'N° Factura',
      width: '120px',
      accessor: (row) => row.num_factura || '-',
      className: 'text-center'
    },
    {
      key: 'monto_bs',
      header: t('tables.pendientes.columns.montoBs'),
      width: '130px',
      accessor: (row) => row.monto_bs,
      render: (row) => (
        <span className="monto-bs" style={{ fontWeight: '600', color: 'var(--text-primary)' }}>
          {Number(row.monto_bs || 0).toLocaleString('es-VE', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          })} Bs
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'monto_usd',
      header: t('tables.pendientes.columns.montoUsd'),
      width: '130px',
      accessor: (row) => row.monto_usd,
      render: (row) => (
        <span className="monto-usd" style={{ fontWeight: '600', color: 'var(--text-primary)' }}>
          ${Number(row.monto_usd || 0).toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          })}
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'metodo_pago',
      header: t('tables.pendientes.columns.metodo'),
      width: '120px',
      accessor: (row) => row.metodo_pago || '-',
      render: (row) => (
        <span className={`badge-metodo ${(row.metodo_pago || '').toLowerCase()}`}>
          {row.metodo_pago || '-'}
        </span>
      ),
      className: 'text-center'
    },
    {
      key: 'acciones',
      header: 'Acción',
      width: '90px',
      sortable: false,
      render: (row) => (
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (onConciliar) onConciliar(row);
            else if (onBuscarMatch) onBuscarMatch(row);
          }}
          style={{
            padding: '4px 10px',
            fontSize: '0.75rem',
            background: '#3b82f6',
            color: 'white',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
            fontWeight: '500'
          }}
          title="Buscar match en banco"
        >
          Conciliar
        </button>
      ),
      className: 'text-center'
    }
  ];

  // Construir columnas finales: agregar tienda al final si showStoreColumn
  const columns = showStoreColumn
    ? [...baseColumns, createStoreColumn(t)]
    : baseColumns;

  /**
   * Handler para click en fila
   */
  const handleRowClick = (row) => {
    console.log('[PENDIENTES] Fila clickeada:', row);
    // Aquí se podría abrir un modal con detalles
  };

  return (
    <div className="pendientes-table">
      <div className="table-header">
        <h3>📋 {t('tables.pendientes.title')}</h3>
        <p className="table-description">
          {t('tables.pendientes.description')}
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
        emptyMessage={t('tables.pendientes.empty')}
        className="pendientes"
      />

      {data.length > 0 && (
        <div className="table-summary">
          <div className="summary-item">
            <span className="summary-label">{t('tables.pendientes.summary.totalPendientes')}:</span>
            <span className="summary-value">{data.length}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">{t('tables.pendientes.summary.montoTotalBs')}:</span>
            <span className="summary-value monto">
              {data.reduce((sum, row) => sum + Number(row.monto_bs || 0), 0).toLocaleString('es-VE', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })} Bs
            </span>
          </div>
          <div className="summary-item">
            <span className="summary-label">{t('tables.pendientes.summary.montoTotalUsd')}:</span>
            <span className="summary-value monto">
              ${data.reduce((sum, row) => sum + Number(row.monto_usd || 0), 0).toLocaleString('en-US', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

PendientesTable.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  onBuscarMatch: PropTypes.func,
  onConciliar: PropTypes.func,
  showStoreColumn: PropTypes.bool
};

PendientesTable.defaultProps = {
  onBuscarMatch: null,
  onConciliar: null,
  showStoreColumn: false
};

export default PendientesTable;
