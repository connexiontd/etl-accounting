/**
 * COMPONENTE: Tabla de Transacciones (Gastos sin efectivo)
 *
 * Muestra transacciones/gastos que NO están relacionados con efectivo/caja.
 * Según usuario: "mostrar transacciones SIN relación con efectivo/caja"
 */

import React from 'react';
import PropTypes from 'prop-types';
import DataTable from '../shared/DataTable';
import '../../styles/ReconciliationTables.css';
import { t } from '../../i18n/i18n-es';
import { createStoreColumn } from '../../utils/storeBadge';

function TransaccionesTable({ data, showStoreColumn = false }) {
  /**
   * Definición de columnas basadas en el schema de Firestore
   * Campos: fecha, tipo, referencia, persona, descripcion, categoria, monto_bs, monto_usd
   */
  const baseColumns = [
    {
      key: 'fecha',
      header: 'Fecha',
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
          if (typeof row.fecha === 'object' && row.fecha.value) {
            fechaStr = row.fecha.value;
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
      key: 'categoria',
      header: 'Categoría',
      width: '150px',
      accessor: (row) => row.categoria || '-',
      render: (row) => {
        const categoria = row.categoria || '-';
        return (
          <span className={`badge-categoria ${categoria.toLowerCase().replace(/\s/g, '-')}`}>
            {categoria}
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'tipo',
      header: 'Tipo',
      width: '100px',
      accessor: (row) => row.tipo || '-',
      render: (row) => {
        const tipo = row.tipo || '-';
        const tipoClass = tipo.toLowerCase();
        return (
          <span className={`badge-tipo-transaccion ${tipoClass}`}>
            {tipo === 'INGRESO' ? '📈 ' : tipo === 'EGRESO' ? '📉 ' : ''}{tipo}
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'referencia',
      header: 'Referencia',
      width: '130px',
      accessor: (row) => row.referencia || '-',
      className: 'text-center'
    },
    {
      key: 'persona',
      header: 'Persona',
      width: '150px',
      accessor: (row) => row.persona || '-'
    },
    {
      key: 'descripcion',
      header: 'Descripción',
      width: '250px',
      accessor: (row) => row.descripcion || '-',
      render: (row) => (
        <span className="descripcion-truncate" title={row.descripcion}>
          {row.descripcion || '-'}
        </span>
      )
    },
    {
      key: 'monto_bs',
      header: 'Monto Bs',
      width: '130px',
      accessor: (row) => row.monto_bs || 0,
      render: (row) => {
        const monto = Number(row.monto_bs || 0);
        return (
          <span className="monto-bs" style={{ fontWeight: '600', color: 'var(--text-primary)' }}>
            {monto.toLocaleString('es-VE', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            })} Bs
          </span>
        );
      },
      className: 'text-right'
    },
    {
      key: 'monto_usd',
      header: 'Monto $',
      width: '120px',
      accessor: (row) => row.monto_usd || 0,
      render: (row) => {
        const monto = Number(row.monto_usd || 0);
        return (
          <span className="monto-usd" style={{ fontWeight: '600', color: 'var(--text-primary)' }}>
            ${monto.toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            })}
          </span>
        );
      },
      className: 'text-right'
    }
  ];

  // Construir columnas finales: insertar tienda al final si showStoreColumn
  const columns = showStoreColumn
    ? [...baseColumns, createStoreColumn(t)]
    : baseColumns;

  /**
   * Handler para click en fila
   */
  const handleRowClick = (row) => {
    console.log('[TRANSACCIONES] Fila clickeada:', row);
  };

  return (
    <div className="transacciones-table">
      <div className="table-header">
        <h3>💳 Transacciones / Gastos</h3>
        <p className="table-description">
          Transacciones y gastos que NO están relacionados con movimientos de efectivo/caja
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
        emptyMessage="No hay transacciones registradas para esta fecha"
        className="transacciones"
      />

      {data.length > 0 && (
        <div className="table-summary">
          <div className="summary-item">
            <span className="summary-label">Total Transacciones:</span>
            <span className="summary-value">{data.length}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Monto Total Bs:</span>
            <span className="summary-value monto">
              {data.reduce((sum, row) => sum + Number(row.monto_bs || 0), 0).toLocaleString('es-VE', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })} Bs
            </span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Monto Total USD:</span>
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

TransaccionesTable.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  showStoreColumn: PropTypes.bool
};

TransaccionesTable.defaultProps = {
  showStoreColumn: false
};

export default TransaccionesTable;
