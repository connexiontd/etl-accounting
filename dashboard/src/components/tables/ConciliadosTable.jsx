/**
 * COMPONENTE: Tabla de Ventas Conciliadas
 *
 * Muestra todas las ventas que fueron conciliadas exitosamente
 * con sus respectivos movimientos bancarios.
 *
 * Columnas: Fecha, Factura, Cliente, Monto Venta, Monto Banco, Dif, Banco, Ref, Desc. Banco, Score
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import DataTable from '../shared/DataTable';
import '../../styles/ReconciliationTables.css';
import { createStoreColumn } from '../../utils/storeBadge';

function ConciliadosTable({ data, onVerDetalles, onRevertir, showStoreColumn = false }) {
  /**
   * Helper para formatear fechas (soporta ISO y YYYY-MM-DD)
   */
  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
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
   * Renderiza el badge de score/confianza
   */
  const renderConfianza = (row) => {
    const conf = row.confianza || 'media';
    const colors = {
      alta: { bg: '#dcfce7', text: '#166534' },
      media: { bg: '#fef9c3', text: '#854d0e' },
      baja: { bg: '#fed7aa', text: '#9a3412' }
    };
    const style = colors[conf] || { bg: '#f3f4f6', text: '#6b7280' };
    return (
      <span style={{
        background: style.bg,
        color: style.text,
        padding: '2px 8px',
        borderRadius: '4px',
        fontSize: '0.75rem',
        fontWeight: '600',
        textTransform: 'capitalize'
      }}>
        {conf}
      </span>
    );
  };

  /**
   * Renderiza el badge de tipo de match
   */
  const renderTipoMatch = (row) => {
    const tipo = row.tipo_match || 'doble_venta';
    const configs = {
      triple: { bg: '#faf5ff', text: '#7c3aed', label: '🏆 Triple', title: 'Banco + Venta + Declarado' },
      doble_venta: { bg: '#eff6ff', text: '#2563eb', label: '⭐ Doble', title: 'Banco + Venta' },
      respaldado: { bg: '#f5f3ff', text: '#8b5cf6', label: '📋 Resp.', title: 'Banco + Declarado' }
    };
    const config = configs[tipo] || configs.doble_venta;
    return (
      <span
        style={{
          background: config.bg,
          color: config.text,
          padding: '2px 6px',
          borderRadius: '4px',
          fontSize: '0.7rem',
          fontWeight: '600'
        }}
        title={config.title}
      >
        {config.label}
      </span>
    );
  };

  /**
   * Definición de columnas
   */
  const baseColumns = [
    {
      key: 'fecha',
      header: 'Fecha',
      width: '90px',
      accessor: (row) => formatDate(row.fecha),  // Usar formatDate en accessor para CSV
      render: (row) => formatDate(row.fecha),
      className: 'text-center'
    },
    {
      key: 'cliente',
      header: 'Cliente / Factura',
      width: '180px',
      accessor: (row) => row.venta?.cliente || '-',
      render: (row) => (
        <div style={{ maxWidth: '180px' }}>
          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: '500' }}>
            {row.venta?.cliente || '-'}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#6b7280', fontFamily: 'monospace' }}>
            Fact: {row.venta?.factura || '-'}
          </div>
        </div>
      )
    },
    {
      key: 'monto_venta',
      header: 'Monto Venta',
      width: '110px',
      accessor: (row) => row.venta?.monto_bs || 0,
      render: (row) => (
        <span style={{ color: '#059669', fontWeight: '500' }}>
          {Number(row.venta?.monto_bs || 0).toLocaleString('es-VE', {
            minimumFractionDigits: 2
          })}
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'monto_banco',
      header: 'Monto Banco',
      width: '110px',
      accessor: (row) => row.movimiento?.monto || 0,
      render: (row) => (
        <span style={{ color: '#2563eb', fontWeight: '500' }}>
          {Number(row.movimiento?.monto || 0).toLocaleString('es-VE', {
            minimumFractionDigits: 2
          })}
        </span>
      ),
      className: 'text-right'
    },
    {
      key: 'diferencia',
      header: 'Dif.',
      width: '70px',
      accessor: (row) => {
        const montoVenta = Math.abs(row.venta?.monto_bs || 0);
        const montoBanco = Math.abs(row.movimiento?.monto || 0);
        return Math.abs(montoVenta - montoBanco);
      },
      render: (row) => {
        const montoVenta = Math.abs(row.venta?.monto_bs || 0);
        const montoBanco = Math.abs(row.movimiento?.monto || 0);
        const diff = Math.abs(montoVenta - montoBanco);
        // Redondear a 2 decimales para evitar errores de precisión flotante
        const diffRounded = Math.round(diff * 100) / 100;
        if (diffRounded < 0.01) {
          return <span style={{ color: '#059669', fontWeight: '600' }}>✓</span>;
        }
        return (
          <span style={{ color: diffRounded < 1 ? '#ca8a04' : '#dc2626', fontSize: '0.85rem' }}>
            {diffRounded.toFixed(2)}
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'banco',
      header: 'Banco / Ref.',
      width: '120px',
      accessor: (row) => row.movimiento?.banco || '-',
      render: (row) => (
        <div>
          <div style={{ fontSize: '0.85rem', fontWeight: '500' }}>
            {(row.movimiento?.banco || '-').substring(0, 12)}
          </div>
          <div style={{ fontSize: '0.7rem', color: '#6b7280', fontFamily: 'monospace' }}>
            {(row.movimiento?.referencia || row.banco_ref || '-').substring(0, 15)}
          </div>
        </div>
      ),
      className: 'text-center'
    },
    {
      key: 'desc_banco',
      header: 'Desc. Movimiento',
      width: '140px',
      accessor: (row) => row.movimiento?.descripcion || row.banco_desc || '-',
      render: (row) => (
        <div style={{
          fontSize: '0.8rem',
          color: '#6b7280',
          maxWidth: '140px',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap'
        }} title={row.movimiento?.descripcion || row.banco_desc || '-'}>
          {row.movimiento?.descripcion || row.banco_desc || '-'}
        </div>
      )
    },
    {
      key: 'tipo_match',
      header: 'Match',
      width: '80px',
      accessor: (row) => row.tipo_match || 'doble_venta',
      render: (row) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'center' }}>
          {renderTipoMatch(row)}
          {renderConfianza(row)}
        </div>
      ),
      className: 'text-center'
    },
    {
      key: 'acciones',
      header: 'Acciones',
      width: '100px',
      sortable: false,
      render: (row) => (
        <div style={{ display: 'flex', gap: '4px' }}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (onVerDetalles) onVerDetalles(row);
            }}
            style={{
              padding: '4px 8px',
              fontSize: '0.75rem',
              background: '#3b82f6',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
            title="Ver detalles"
          >
            Ver
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (onRevertir) onRevertir(row);
            }}
            style={{
              padding: '4px 8px',
              fontSize: '0.75rem',
              background: '#b91c1c',
              color: 'white',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
            title="Revertir"
          >
            ↩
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
    console.log('[CONCILIADOS] Fila clickeada:', row);
    if (onVerDetalles) onVerDetalles(row);
  };

  /**
   * Calcular estadísticas
   */
  const stats = useMemo(() => {
    if (!data.length) return null;

    const totalMonto = data.reduce((sum, r) => sum + (r.venta?.monto_bs || 0), 0);
    const confianzaAlta = data.filter(r => r.confianza === 'alta').length;
    const confianzaMedia = data.filter(r => r.confianza === 'media').length;
    const confianzaBaja = data.filter(r => r.confianza === 'baja').length;

    return {
      totalMonto,
      confianzaAlta,
      confianzaMedia,
      confianzaBaja
    };
  }, [data]);

  return (
    <div className="conciliados-table">
      <div className="table-header">
        <h3>✅ Ventas Conciliadas</h3>
        <p className="table-description">
          Ventas conciliadas exitosamente con movimientos bancarios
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
        emptyMessage="No hay ventas conciliadas para mostrar"
        className="conciliados"
      />

      {stats && (
        <div className="table-summary conciliados-summary">
          <div className="summary-item">
            <span className="summary-label">Total Ventas:</span>
            <span className="summary-value success">{data.length}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Monto Total:</span>
            <span className="summary-value" style={{ color: '#059669' }}>
              {stats.totalMonto.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
            </span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Confianza:</span>
            <span className="summary-value">
              <small style={{ color: '#166534' }}>Alta: {stats.confianzaAlta}</small>
              {' • '}
              <small style={{ color: '#854d0e' }}>Media: {stats.confianzaMedia}</small>
              {' • '}
              <small style={{ color: '#9a3412' }}>Baja: {stats.confianzaBaja}</small>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

ConciliadosTable.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  onVerDetalles: PropTypes.func,
  onRevertir: PropTypes.func,
  showStoreColumn: PropTypes.bool
};

ConciliadosTable.defaultProps = {
  onVerDetalles: null,
  onRevertir: null,
  showStoreColumn: false
};

export default ConciliadosTable;
