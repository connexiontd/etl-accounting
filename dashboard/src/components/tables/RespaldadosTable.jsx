/**
 * COMPONENTE: Tabla de Movimientos Respaldados
 *
 * Muestra movimientos bancarios que matchean con declaraciones de trabajadores
 * pero NO tienen factura de venta asociada.
 *
 * Estos son: POS declarados, efectivo declarado, etc.
 */

import React, { useMemo } from 'react';
import PropTypes from 'prop-types';
import DataTable from '../shared/DataTable';
import '../../styles/ReconciliationTables.css';

function RespaldadosTable({ data, onVerDetalles, onDesvincular }) {
  /**
   * Helper para formatear fechas
   */
  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      if (typeof dateStr === 'object' && dateStr.value) {
        dateStr = dateStr.value;
      }
      if (typeof dateStr === 'string' && dateStr.includes('T')) {
        const d = new Date(dateStr);
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}/${month}/${year}`;
      }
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
   * Renderiza badge de tipo de flujo
   */
  const renderTipoFlujo = (tipo) => {
    const styles = {
      ingreso: { bg: '#dcfce7', text: '#166534', label: 'Ingreso' },
      egreso: { bg: '#fee2e2', text: '#991b1b', label: 'Egreso' }
    };
    const style = styles[tipo] || styles.ingreso;
    return (
      <span style={{
        background: style.bg,
        color: style.text,
        padding: '2px 8px',
        borderRadius: '4px',
        fontSize: '0.75rem',
        fontWeight: '600'
      }}>
        {style.label}
      </span>
    );
  };

  const columns = [
    {
      key: 'fecha',
      header: 'Fecha',
      width: '90px',
      accessor: (row) => formatDate(row.fecha),
      render: (row) => formatDate(row.fecha),
      className: 'text-center'
    },
    {
      key: 'tipo_flujo',
      header: 'Tipo',
      width: '80px',
      accessor: (row) => row.tipo_flujo || 'ingreso',
      render: (row) => renderTipoFlujo(row.tipo_flujo),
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
          <div style={{ fontSize: '0.7rem', color: '#6b7280', fontFamily: 'monospace' }}>
            {(row.movimiento?.referencia || '-').substring(0, 15)}
          </div>
        </div>
      )
    },
    {
      key: 'monto_banco',
      header: 'Monto Banco',
      width: '110px',
      accessor: (row) => row.movimiento?.monto || 0,
      render: (row) => {
        const monto = row.movimiento?.monto || 0;
        const color = monto >= 0 ? '#059669' : '#dc2626';
        return (
          <span style={{ color, fontWeight: '500' }}>
            {monto >= 0 ? '+' : ''}{Number(monto).toLocaleString('es-VE', { minimumFractionDigits: 2 })}
          </span>
        );
      },
      className: 'text-right'
    },
    {
      key: 'declarado',
      header: 'Declarado por Trabajador',
      width: '200px',
      accessor: (row) => row.declarado?.descripcion || '-',
      render: (row) => (
        <div>
          <div style={{ fontWeight: '500', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '200px' }}>
            {row.declarado?.descripcion || '-'}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#6b7280' }}>
            {row.declarado?.categoria || 'Sin categoría'} • {Number(row.declarado?.monto_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
          </div>
        </div>
      )
    },
    {
      key: 'diferencia',
      header: 'Dif.',
      width: '70px',
      accessor: (row) => {
        const montoBanco = Math.abs(row.movimiento?.monto || 0);
        const montoDecl = Math.abs(row.declarado?.monto_bs || 0);
        return Math.abs(montoBanco - montoDecl);
      },
      render: (row) => {
        const montoBanco = Math.abs(row.movimiento?.monto || 0);
        const montoDecl = Math.abs(row.declarado?.monto_bs || 0);
        const diff = Math.abs(montoBanco - montoDecl);
        const diffRounded = Math.round(diff * 100) / 100;
        if (diffRounded < 0.01) {
          return <span style={{ color: '#059669', fontWeight: '600' }}>✓</span>;
        }
        return (
          <span style={{ color: diffRounded < 5 ? '#ca8a04' : '#dc2626', fontSize: '0.85rem' }}>
            {diffRounded.toFixed(2)}
          </span>
        );
      },
      className: 'text-center'
    },
    {
      key: 'desc_banco',
      header: 'Desc. Banco',
      width: '150px',
      accessor: (row) => row.movimiento?.descripcion || '-',
      render: (row) => (
        <div style={{ fontSize: '0.8rem', color: '#6b7280', maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
             title={row.movimiento?.descripcion || '-'}>
          {row.movimiento?.descripcion || '-'}
        </div>
      )
    },
    {
      key: 'acciones',
      header: 'Acciones',
      width: '90px',
      accessor: () => '',
      render: (row) => (
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (onDesvincular) onDesvincular(row);
          }}
          className="btn-desvincular"
          title="Desvincular asociación"
          style={{
            padding: '4px 8px',
            fontSize: '0.75rem',
            backgroundColor: '#fee2e2',
            color: '#991b1b',
            border: '1px solid #fca5a5',
            borderRadius: '4px',
            cursor: 'pointer',
            fontWeight: '500'
          }}
        >
          Desvincular
        </button>
      ),
      className: 'text-center'
    }
  ];

  const handleRowClick = (row) => {
    console.log('[RESPALDADOS] Fila clickeada:', row);
    if (onVerDetalles) onVerDetalles(row);
  };

  const stats = useMemo(() => {
    if (!data.length) return null;

    const ingresos = data.filter(r => r.tipo_flujo === 'ingreso');
    const egresos = data.filter(r => r.tipo_flujo === 'egreso');
    const totalIngresos = ingresos.reduce((s, r) => s + Math.abs(r.movimiento?.monto || 0), 0);
    const totalEgresos = egresos.reduce((s, r) => s + Math.abs(r.movimiento?.monto || 0), 0);

    return {
      ingresos: ingresos.length,
      egresos: egresos.length,
      totalIngresos,
      totalEgresos
    };
  }, [data]);

  return (
    <div className="respaldados-table">
      <div className="table-header">
        <h3>📋 Movimientos Respaldados</h3>
        <p className="table-description">
          Movimientos bancarios con declaración de trabajador pero sin factura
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
        emptyMessage="No hay movimientos respaldados para mostrar"
        className="respaldados"
      />

      {stats && (
        <div className="table-summary" style={{ borderColor: '#8b5cf6' }}>
          <div className="summary-item">
            <span className="summary-label">Total:</span>
            <span className="summary-value">{data.length}</span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Ingresos:</span>
            <span className="summary-value" style={{ color: '#059669' }}>
              {stats.ingresos} (+{stats.totalIngresos.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs)
            </span>
          </div>
          <div className="summary-item">
            <span className="summary-label">Egresos:</span>
            <span className="summary-value" style={{ color: '#dc2626' }}>
              {stats.egresos} (-{stats.totalEgresos.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs)
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

RespaldadosTable.propTypes = {
  data: PropTypes.arrayOf(PropTypes.object).isRequired,
  onVerDetalles: PropTypes.func,
  onDesvincular: PropTypes.func
};

RespaldadosTable.defaultProps = {
  onVerDetalles: null,
  onDesvincular: null
};

export default RespaldadosTable;
