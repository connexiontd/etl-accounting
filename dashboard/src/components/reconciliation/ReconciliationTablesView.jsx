/**
 * COMPONENTE: Vista Completa de Tablas de Conciliación
 *
 * Integra las 4 tablas principales con funcionalidad de:
 * - Colapsado/expansión
 * - Persistencia en localStorage
 * - Contador en headers
 * - Animaciones
 */

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import PendientesTable from '../tables/PendientesTable';
import RevisionManualTable from '../tables/RevisionManualTable';
import TransferenciasInternasTable from '../tables/TransferenciasInternasTable';
import TransaccionesTable from '../tables/TransaccionesTable';
import ConciliadosTable from '../tables/ConciliadosTable';
import GastosConciliadosTable from '../tables/GastosConciliadosTable';
import RespaldadosTable from '../tables/RespaldadosTable';
import AuditPanel from '../audit/AuditPanel';
import '../../styles/ReconciliationTablesView.css';
import { t } from '../../i18n/i18n-es';
import { reconciliationActionsService } from '../../services/reconciliationActionsService';

function ReconciliationTablesView({ data, loading, onRefresh }) {
  // Estados de las tablas colapsables
  const [collapsed, setCollapsed] = useState(() => {
    // Cargar desde localStorage
    const saved = localStorage.getItem('reconciliation_tables_collapsed');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        return {
          pendientes: false,
          revision: false,
          transferencias: false,
          transacciones: false,
          conciliados: false,
          gastosConciliados: false,
          respaldados: false
        };
      }
    }
    // Por defecto todas expandidas
    return {
      pendientes: false,
      revision: false,
      transferencias: false,
      transacciones: false,
      conciliados: false,
      gastosConciliados: false,
      respaldados: false
    };
  });

  // Extraer datos del prop data
  const pendientesData = data?.pendientes || [];
  const revisionData = data?.revision || [];
  const transferenciasData = data?.transferencias || [];
  const transaccionesData = data?.transacciones || [];
  const conciliadosData = data?.matches || [];
  const gastosConciliadosData = data?.gastos_conciliados || [];
  const respaldadosData = data?.respaldados || [];

  /**
   * Persistir estado de colapsado en localStorage
   */
  useEffect(() => {
    localStorage.setItem('reconciliation_tables_collapsed', JSON.stringify(collapsed));
  }, [collapsed]);

  /**
   * Toggle collapse de una tabla
   */
  const toggleCollapse = (tableKey) => {
    setCollapsed(prev => ({
      ...prev,
      [tableKey]: !prev[tableKey]
    }));
  };

  /**
   * Collapse all tables
   */
  const collapseAll = () => {
    setCollapsed({
      pendientes: true,
      revision: true,
      transferencias: true,
      transacciones: true,
      conciliados: true,
      gastosConciliados: true,
      respaldados: true
    });
  };

  /**
   * Expand all tables
   */
  const expandAll = () => {
    setCollapsed({
      pendientes: false,
      revision: false,
      transferencias: false,
      transacciones: false,
      conciliados: false,
      gastosConciliados: false,
      respaldados: false
    });
  };

  /**
   * Check if all tables are collapsed
   */
  const allCollapsed = Object.values(collapsed).every(v => v);
  const allExpanded = Object.values(collapsed).every(v => !v);

  /**
   * Handlers de acciones
   */
  const handleBuscarMatch = async (venta) => {
    console.log('[TABLES-VIEW] Buscar match para:', venta);

    try {
      const matches = await reconciliationActionsService.buscarMatch(venta);

      if (matches.length === 0) {
        alert('No se encontraron coincidencias posibles');
        return;
      }

      // TODO: Abrir modal de búsqueda manual con los matches encontrados
      console.log('[TABLES-VIEW] Matches encontrados:', matches);
      alert(`Se encontraron ${matches.length} coincidencias posibles`);

    } catch (error) {
      console.error('[TABLES-VIEW] Error buscando match:', error);
      alert('Error al buscar coincidencias: ' + error.message);
    }
  };

  const handleAprobar = async (match) => {
    console.log('[TABLES-VIEW] Aprobar match:', match);

    try {
      const result = await reconciliationActionsService.aprobarMatch(match);

      if (result.success) {
        alert(result.message);
        // Recargar datos
        if (onRefresh) onRefresh();
      }
    } catch (error) {
      console.error('[TABLES-VIEW] Error aprobando match:', error);
      alert('Error al aprobar: ' + error.message);
    }
  };

  const handleRechazar = async (match) => {
    console.log('[TABLES-VIEW] Rechazar match:', match);

    const razon = prompt('¿Por qué rechaza esta coincidencia? (Opcional)');

    try {
      const result = await reconciliationActionsService.rechazarMatch(match, razon || '');

      if (result.success) {
        alert(result.message);
        // Recargar datos
        if (onRefresh) onRefresh();
      }
    } catch (error) {
      console.error('[TABLES-VIEW] Error rechazando match:', error);
      alert('Error al rechazar: ' + error.message);
    }
  };

  const handleMarcarInterna = async (movimiento) => {
    console.log('[TABLES-VIEW] Marcar como interna:', movimiento);

    if (!confirm('¿Marcar este movimiento como transferencia interna?')) {
      return;
    }

    try {
      const result = await reconciliationActionsService.marcarInterna(movimiento);

      if (result.success) {
        alert(result.message);
        // Recargar datos
        if (onRefresh) onRefresh();
      }
    } catch (error) {
      console.error('[TABLES-VIEW] Error marcando como interna:', error);
      alert('Error al marcar: ' + error.message);
    }
  };

  const handleDesmarcar = async (movimiento) => {
    console.log('[TABLES-VIEW] Desmarcar:', movimiento);

    if (!confirm('¿Desmarcar este movimiento como transferencia interna?')) {
      return;
    }

    try {
      const result = await reconciliationActionsService.desmarcarInterna(movimiento);

      if (result.success) {
        alert(result.message);
        // Recargar datos
        if (onRefresh) onRefresh();
      }
    } catch (error) {
      console.error('[TABLES-VIEW] Error desmarcando:', error);
      alert('Error al desmarcar: ' + error.message);
    }
  };

  const handleVerDetalles = (conciliacion) => {
    console.log('[TABLES-VIEW] Ver detalles:', conciliacion);

    // Mostrar detalles del match directamente (los datos ya están en el objeto)
    const venta = conciliacion.venta || {};
    const movimiento = conciliacion.movimiento || {};
    const declarado = conciliacion.declarado || {};

    const detallesTexto = `
═══════════════════════════════════════
        DETALLES DE CONCILIACIÓN
═══════════════════════════════════════

📅 FECHA: ${conciliacion.fecha || '-'}
🏷️ TIPO MATCH: ${conciliacion.tipo_match || 'doble_venta'}
📊 CONFIANZA: ${conciliacion.confianza || 'media'}

─────────────────────────────────────
📋 VENTA
─────────────────────────────────────
• Cliente: ${venta.cliente || '-'}
• Factura: ${venta.factura || '-'}
• Monto: ${Number(venta.monto_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
• Método: ${venta.metodo_pago || '-'}

─────────────────────────────────────
🏦 MOVIMIENTO BANCARIO
─────────────────────────────────────
• Banco: ${movimiento.banco || '-'}
• Referencia: ${movimiento.referencia || '-'}
• Monto: ${Number(movimiento.monto || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
• Descripción: ${movimiento.descripcion || '-'}

${declarado.descripcion ? `─────────────────────────────────────
📝 DECLARADO POR TRABAJADOR
─────────────────────────────────────
• Descripción: ${declarado.descripcion || '-'}
• Categoría: ${declarado.categoria || '-'}
• Monto: ${Number(declarado.monto_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
` : ''}
═══════════════════════════════════════
    `.trim();

    alert(detallesTexto);
  };

  const handleRevertir = (conciliacion) => {
    console.log('[TABLES-VIEW] Revertir conciliación:', conciliacion);

    // Las conciliaciones se calculan al vuelo, no persisten.
    // Esta funcionalidad requiere implementación backend adicional.
    alert(`⚠️ Función no disponible

Los matches de conciliación se calculan automáticamente
basándose en los datos de banco y ventas.

Para "revertir" una conciliación, debe:
1. Corregir los datos en las fuentes originales
2. Recalcular usando el botón Actualizar

Venta: ${conciliacion.venta?.factura || '-'}
Banco: ${conciliacion.movimiento?.referencia || '-'}`);
  };

  const handleDesvincular = async (respaldado) => {
    console.log('[TABLES-VIEW] Desvincular respaldado:', respaldado);

    // Get the banco ID from the respaldado data
    const bancoId = respaldado.movimiento?.id || respaldado.banco_id;

    if (!bancoId) {
      alert('Error: No se pudo identificar el movimiento bancario');
      return;
    }

    if (!confirm(`¿Está seguro de desvincular este movimiento?\n\nBanco: ${respaldado.movimiento?.banco || '-'}\nRef: ${respaldado.movimiento?.referencia || '-'}\nMonto: ${Number(respaldado.movimiento?.monto || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs\n\nEsto eliminará la asociación con el declarado.`)) {
      return;
    }

    try {
      const result = await reconciliationActionsService.removeAsociacion(bancoId);

      if (result.success) {
        alert(result.message || 'Asociación eliminada correctamente');
        // Recargar datos
        if (onRefresh) onRefresh();
      }
    } catch (error) {
      console.error('[TABLES-VIEW] Error desvinculando:', error);
      alert('Error al desvincular: ' + error.message);
    }
  };

  /**
   * Renderiza header colapsable de tabla
   */
  const renderCollapsibleHeader = (title, icon, count, tableKey, colorClass = '') => {
    const isCollapsed = collapsed[tableKey];

    return (
      <div
        className={`collapsible-header ${colorClass} ${isCollapsed ? 'collapsed' : ''}`}
        onClick={() => toggleCollapse(tableKey)}
      >
        <div className="header-left">
          <span className="header-icon">{icon}</span>
          <h3 className="header-title">{title}</h3>
          <span className="header-count">{count}</span>
        </div>
        <div className="header-right">
          <span className="collapse-arrow">{isCollapsed ? '▼' : '▲'}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="reconciliation-tables-view">
      {/* Header general */}
      <div className="tables-view-header">
        <div>
          <h2>{t('tables.title')}</h2>
          <p className="tables-subtitle">
            {data ? `${data.fecha || ''} • ${data.store || ''}` : 'Selecciona fecha y tienda'}
          </p>
        </div>
        <div className="header-actions">
          {/* Collapse/Expand All buttons */}
          <div className="collapse-buttons">
            <button
              onClick={collapseAll}
              disabled={loading || allCollapsed}
              className="btn-collapse-all"
              title="Contraer todas las tablas"
            >
              ▲ Contraer todas
            </button>
            <button
              onClick={expandAll}
              disabled={loading || allExpanded}
              className="btn-expand-all"
              title="Expandir todas las tablas"
            >
              ▼ Expandir todas
            </button>
          </div>
          {onRefresh && (
            <button
              onClick={onRefresh}
              disabled={loading}
              className="btn-refresh"
              title={t('general.refresh')}
            >
              {loading ? '⏳' : '🔄'} {t('general.refresh')}
            </button>
          )}
        </div>
      </div>

      {/* Loading state */}
      {loading && (
        <div className="tables-loading">
          <div className="spinner-large">⏳</div>
          <p>{t('general.loading')}</p>
        </div>
      )}

      {/* Panel de Auditoría */}
      {!loading && data?.audit && (
        <AuditPanel audit={data.audit} />
      )}

      {/* Tablas colapsables */}
      {!loading && (
        <div className="tables-container">
          {/* 1. Pendientes */}
          <div className="table-section">
            {renderCollapsibleHeader(
              t('tables.pendientes.title'),
              '📋',
              pendientesData.length,
              'pendientes',
              'header-warning'
            )}
            {!collapsed.pendientes && (
              <div className="table-content">
                <PendientesTable
                  data={pendientesData}
                  onBuscarMatch={handleBuscarMatch}
                  showStoreColumn={data?.store === '*'}
                />
              </div>
            )}
          </div>

          {/* 2. Revisión Manual */}
          <div className="table-section">
            {renderCollapsibleHeader(
              t('tables.revision.title'),
              '⚠️',
              revisionData.length,
              'revision',
              'header-alert'
            )}
            {!collapsed.revision && (
              <div className="table-content">
                <RevisionManualTable
                  data={revisionData}
                  onAprobar={handleAprobar}
                  onRechazar={handleRechazar}
                  showStoreColumn={data?.store === '*'}
                />
              </div>
            )}
          </div>

          {/* 3. Transferencias Internas */}
          <div className="table-section">
            {renderCollapsibleHeader(
              t('tables.transferencias.title'),
              '🔄',
              transferenciasData.length,
              'transferencias',
              'header-info'
            )}
            {!collapsed.transferencias && (
              <div className="table-content">
                <TransferenciasInternasTable
                  data={transferenciasData}
                  onMarcarInterna={handleMarcarInterna}
                  onDesmarcar={handleDesmarcar}
                  showStoreColumn={data?.store === '*'}
                />
              </div>
            )}
          </div>

          {/* 4. Transacciones / Gastos (sin efectivo) */}
          <div className="table-section">
            {renderCollapsibleHeader(
              'Transacciones / Gastos',
              '💳',
              transaccionesData.length,
              'transacciones',
              'header-neutral'
            )}
            {!collapsed.transacciones && (
              <div className="table-content">
                <TransaccionesTable
                  data={transaccionesData}
                  showStoreColumn={data?.store === '*'}
                />
              </div>
            )}
          </div>

          {/* 5. Conciliados (Ventas) */}
          <div className="table-section">
            {renderCollapsibleHeader(
              t('tables.conciliados.title'),
              '✅',
              conciliadosData.length,
              'conciliados',
              'header-success'
            )}
            {!collapsed.conciliados && (
              <div className="table-content">
                <ConciliadosTable
                  data={conciliadosData}
                  onVerDetalles={handleVerDetalles}
                  onRevertir={handleRevertir}
                  showStoreColumn={data?.store === '*'}
                />
              </div>
            )}
          </div>

          {/* 6. Gastos Conciliados (EGRESOS) */}
          <div className="table-section">
            {renderCollapsibleHeader(
              'Gastos Conciliados',
              '💸',
              gastosConciliadosData.length,
              'gastosConciliados',
              'header-expense'
            )}
            {!collapsed.gastosConciliados && (
              <div className="table-content">
                <GastosConciliadosTable
                  data={gastosConciliadosData}
                  onVerDetalles={handleVerDetalles}
                  onRevertir={handleRevertir}
                  showStoreColumn={data?.store === '*'}
                />
              </div>
            )}
          </div>

          {/* 7. Respaldados (Banco + Declarado, sin factura) */}
          <div className="table-section">
            {renderCollapsibleHeader(
              'Movimientos Respaldados',
              '📋',
              respaldadosData.length,
              'respaldados',
              'header-respaldado'
            )}
            {!collapsed.respaldados && (
              <div className="table-content">
                <RespaldadosTable
                  data={respaldadosData}
                  onVerDetalles={handleVerDetalles}
                  onDesvincular={handleDesvincular}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Resumen general */}
      {!loading && data && (
        <div className="tables-summary-global">
          <h4>Resumen General</h4>
          <div className="summary-grid">
            <div className="summary-card warning">
              <div className="card-icon">📋</div>
              <div className="card-content">
                <div className="card-value">{pendientesData.length}</div>
                <div className="card-label">{t('conciliacion.pendiente')}</div>
              </div>
            </div>
            <div className="summary-card alert">
              <div className="card-icon">⚠️</div>
              <div className="card-content">
                <div className="card-value">{revisionData.length}</div>
                <div className="card-label">{t('conciliacion.revision')}</div>
              </div>
            </div>
            <div className="summary-card info">
              <div className="card-icon">🔄</div>
              <div className="card-content">
                <div className="card-value">{transferenciasData.length}</div>
                <div className="card-label">Transferencias</div>
              </div>
            </div>
            <div className="summary-card neutral">
              <div className="card-icon">💳</div>
              <div className="card-content">
                <div className="card-value">{transaccionesData.length}</div>
                <div className="card-label">Transacciones</div>
              </div>
            </div>
            <div className="summary-card success">
              <div className="card-icon">✅</div>
              <div className="card-content">
                <div className="card-value">{conciliadosData.length}</div>
                <div className="card-label">{t('conciliacion.conciliado')}</div>
              </div>
            </div>
            <div className="summary-card expense" style={{ borderColor: '#b91c1c' }}>
              <div className="card-icon">💸</div>
              <div className="card-content">
                <div className="card-value" style={{ color: '#b91c1c' }}>{gastosConciliadosData.length}</div>
                <div className="card-label">Gastos Conciliados</div>
              </div>
            </div>
            <div className="summary-card respaldado" style={{ borderColor: '#8b5cf6' }}>
              <div className="card-icon">📋</div>
              <div className="card-content">
                <div className="card-value" style={{ color: '#8b5cf6' }}>{respaldadosData.length}</div>
                <div className="card-label">Respaldados</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

ReconciliationTablesView.propTypes = {
  data: PropTypes.object,
  loading: PropTypes.bool,
  onRefresh: PropTypes.func
};

ReconciliationTablesView.defaultProps = {
  data: null,
  loading: false,
  onRefresh: null
};

export default ReconciliationTablesView;
