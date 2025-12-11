/**
 * COMPONENTE: Panel de Auditoría
 *
 * Muestra métricas de discrepancias para auditoría rápida:
 * - POS Declarado vs Banco
 * - Efectivo Declarado vs Depositado
 * - Ventas Sin Soporte Bancario
 * - Depósitos Sin Origen
 */

import React, { useState } from 'react';
import PropTypes from 'prop-types';
import './AuditPanel.css';

function AuditPanel({ audit, onCardClick }) {
  const [expandedCard, setExpandedCard] = useState(null);

  if (!audit) {
    return null;
  }

  const { pos, efectivo, ventas_sin_soporte, depositos_sin_origen } = audit;

  /**
   * Formatear monto en Bs
   */
  const formatMonto = (monto) => {
    return Number(monto || 0).toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  /**
   * Obtener clase CSS según status
   */
  const getStatusClass = (status) => {
    switch (status) {
      case 'ok': return 'status-ok';
      case 'exceso': return 'status-warning';
      case 'faltante': return 'status-danger';
      case 'alerta': return 'status-warning';
      default: return '';
    }
  };

  /**
   * Obtener icono según status
   */
  const getStatusIcon = (status) => {
    switch (status) {
      case 'ok': return '✓';
      case 'exceso': return '↑';
      case 'faltante': return '↓';
      case 'alerta': return '!';
      default: return '?';
    }
  };

  const handleCardClick = (cardType) => {
    if (expandedCard === cardType) {
      setExpandedCard(null);
    } else {
      setExpandedCard(cardType);
    }
    if (onCardClick) {
      onCardClick(cardType, audit[cardType]);
    }
  };

  return (
    <div className="audit-panel">
      <div className="audit-header">
        <h3>Panel de Auditoría</h3>
        <p className="audit-subtitle">Discrepancias detectadas entre fuentes de datos</p>
      </div>

      <div className="audit-cards">
        {/* POS Card */}
        <div
          className={`audit-card ${getStatusClass(pos?.status)} ${expandedCard === 'pos' ? 'expanded' : ''}`}
          onClick={() => handleCardClick('pos')}
        >
          <div className="card-icon">💳</div>
          <div className="card-body">
            <div className="card-title">POS</div>
            <div className="card-comparison">
              <div className="comparison-row">
                <span className="label">Declarado:</span>
                <span className="value">{formatMonto(pos?.declarado)} Bs</span>
              </div>
              <div className="comparison-row">
                <span className="label">Banco:</span>
                <span className="value">{formatMonto(pos?.banco)} Bs</span>
              </div>
            </div>
            <div className={`card-diff ${pos?.diferencia >= 0 ? 'positive' : 'negative'}`}>
              <span className="status-icon">{getStatusIcon(pos?.status)}</span>
              <span className="diff-value">
                {pos?.diferencia >= 0 ? '+' : ''}{formatMonto(pos?.diferencia)} Bs
              </span>
            </div>
          </div>
        </div>

        {/* Efectivo Card */}
        <div
          className={`audit-card ${getStatusClass(efectivo?.status)} ${expandedCard === 'efectivo' ? 'expanded' : ''}`}
          onClick={() => handleCardClick('efectivo')}
        >
          <div className="card-icon">💰</div>
          <div className="card-body">
            <div className="card-title">Efectivo</div>
            <div className="card-comparison">
              <div className="comparison-row">
                <span className="label">Declarado:</span>
                <span className="value">{formatMonto(efectivo?.declarado)} Bs</span>
              </div>
              <div className="comparison-row">
                <span className="label">Depositado:</span>
                <span className="value">{formatMonto(efectivo?.banco)} Bs</span>
              </div>
            </div>
            <div className={`card-diff ${efectivo?.diferencia >= 0 ? 'positive' : 'negative'}`}>
              <span className="status-icon">{getStatusIcon(efectivo?.status)}</span>
              <span className="diff-value">
                {efectivo?.diferencia >= 0 ? '+' : ''}{formatMonto(efectivo?.diferencia)} Bs
              </span>
            </div>
          </div>
        </div>

        {/* Ventas Sin Soporte Card */}
        <div
          className={`audit-card ${getStatusClass(ventas_sin_soporte?.status)} ${expandedCard === 'ventas_sin_soporte' ? 'expanded' : ''}`}
          onClick={() => handleCardClick('ventas_sin_soporte')}
        >
          <div className="card-icon">📋</div>
          <div className="card-body">
            <div className="card-title">Sin Soporte</div>
            <div className="card-main-value">
              <span className="big-number">{ventas_sin_soporte?.cantidad || 0}</span>
              <span className="unit">ventas</span>
            </div>
            <div className="card-secondary">
              {formatMonto(ventas_sin_soporte?.monto)} Bs
            </div>
          </div>
        </div>

        {/* Depósitos Sin Origen Card */}
        <div
          className={`audit-card ${getStatusClass(depositos_sin_origen?.status)} ${expandedCard === 'depositos_sin_origen' ? 'expanded' : ''}`}
          onClick={() => handleCardClick('depositos_sin_origen')}
        >
          <div className="card-icon">🏦</div>
          <div className="card-body">
            <div className="card-title">Sin Origen</div>
            <div className="card-main-value">
              <span className="big-number">{depositos_sin_origen?.cantidad || 0}</span>
              <span className="unit">depósitos</span>
            </div>
            <div className="card-secondary">
              {formatMonto(depositos_sin_origen?.monto)} Bs
            </div>
          </div>
        </div>
      </div>

      {/* Panel expandido para POS */}
      {expandedCard === 'pos' && (pos?.items_declarado?.length > 0 || pos?.items_banco?.length > 0) && (
        <div className="audit-detail-panel">
          <h4>Detalle POS - Declarado vs Banco</h4>
          <div className="detail-split">
            {/* Declarado */}
            <div className="detail-section">
              <h5>📋 Declarado ({pos?.items_declarado?.length || 0})</h5>
              <div className="detail-table">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Monto</th>
                      <th>Cliente</th>
                      <th>Factura</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(pos?.items_declarado || []).map((item, idx) => (
                      <tr key={idx}>
                        <td>{item.fecha}</td>
                        <td className="monto">{formatMonto(item.monto)} Bs</td>
                        <td title={item.cliente}>{(item.cliente || '-').substring(0, 20)}</td>
                        <td>{item.factura || '-'}</td>
                      </tr>
                    ))}
                    {(!pos?.items_declarado || pos.items_declarado.length === 0) && (
                      <tr><td colSpan="4" className="empty">Sin registros declarados</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Banco */}
            <div className="detail-section">
              <h5>🏦 Banco ({pos?.items_banco?.length || 0})</h5>
              <div className="detail-table">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Monto</th>
                      <th>Banco</th>
                      <th>Descripción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(pos?.items_banco || []).map((item, idx) => (
                      <tr key={idx}>
                        <td>{item.fecha}</td>
                        <td className="monto">{formatMonto(item.monto)} Bs</td>
                        <td>{item.banco}</td>
                        <td title={item.descripcion}>{(item.descripcion || '-').substring(0, 25)}</td>
                      </tr>
                    ))}
                    {(!pos?.items_banco || pos.items_banco.length === 0) && (
                      <tr><td colSpan="4" className="empty">Sin registros en banco</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Panel expandido para Efectivo */}
      {expandedCard === 'efectivo' && (efectivo?.items_declarado?.length > 0 || efectivo?.items_banco?.length > 0) && (
        <div className="audit-detail-panel">
          <h4>Detalle Efectivo - Declarado vs Depositado</h4>
          <div className="detail-split">
            {/* Declarado */}
            <div className="detail-section">
              <h5>📋 Declarado ({efectivo?.items_declarado?.length || 0})</h5>
              <div className="detail-table">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Monto</th>
                      <th>Cliente</th>
                      <th>Factura</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(efectivo?.items_declarado || []).map((item, idx) => (
                      <tr key={idx}>
                        <td>{item.fecha}</td>
                        <td className="monto">{formatMonto(item.monto)} Bs</td>
                        <td title={item.cliente}>{(item.cliente || '-').substring(0, 20)}</td>
                        <td>{item.factura || '-'}</td>
                      </tr>
                    ))}
                    {(!efectivo?.items_declarado || efectivo.items_declarado.length === 0) && (
                      <tr><td colSpan="4" className="empty">Sin registros declarados</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Banco */}
            <div className="detail-section">
              <h5>🏦 Depósitos ({efectivo?.items_banco?.length || 0})</h5>
              <div className="detail-table">
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Monto</th>
                      <th>Banco</th>
                      <th>Descripción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(efectivo?.items_banco || []).map((item, idx) => (
                      <tr key={idx}>
                        <td>{item.fecha}</td>
                        <td className="monto">{formatMonto(item.monto)} Bs</td>
                        <td>{item.banco}</td>
                        <td title={item.descripcion}>{(item.descripcion || '-').substring(0, 25)}</td>
                      </tr>
                    ))}
                    {(!efectivo?.items_banco || efectivo.items_banco.length === 0) && (
                      <tr><td colSpan="4" className="empty">Sin depósitos</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Panel expandido para Ventas Sin Soporte */}
      {expandedCard === 'ventas_sin_soporte' && ventas_sin_soporte?.items?.length > 0 && (
        <div className="audit-detail-panel">
          <h4>Ventas sin soporte bancario</h4>
          <div className="detail-table">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Monto</th>
                  <th>Cliente</th>
                  <th>Factura</th>
                  <th>Método</th>
                </tr>
              </thead>
              <tbody>
                {ventas_sin_soporte.items.map((item, idx) => (
                  <tr key={idx}>
                    <td>{item.fecha}</td>
                    <td className="monto">{formatMonto(item.monto)} Bs</td>
                    <td title={item.cliente}>{(item.cliente || '-').substring(0, 20)}</td>
                    <td>{item.factura || '-'}</td>
                    <td>{item.metodo || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Panel expandido para Depósitos Sin Origen */}
      {expandedCard === 'depositos_sin_origen' && depositos_sin_origen?.items?.length > 0 && (
        <div className="audit-detail-panel">
          <h4>Depósitos sin origen identificado</h4>
          <div className="detail-table">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Monto</th>
                  <th>Banco</th>
                  <th>Descripción</th>
                  <th>Ref.</th>
                </tr>
              </thead>
              <tbody>
                {depositos_sin_origen.items.map((item, idx) => (
                  <tr key={idx}>
                    <td>{item.fecha}</td>
                    <td className="monto">{formatMonto(item.monto)} Bs</td>
                    <td>{item.banco}</td>
                    <td className="descripcion" title={item.descripcion}>
                      {(item.descripcion || '').substring(0, 30)}...
                    </td>
                    <td>{item.referencia}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

AuditPanel.propTypes = {
  audit: PropTypes.shape({
    pos: PropTypes.shape({
      declarado: PropTypes.number,
      banco: PropTypes.number,
      diferencia: PropTypes.number,
      status: PropTypes.string
    }),
    efectivo: PropTypes.shape({
      declarado: PropTypes.number,
      banco: PropTypes.number,
      diferencia: PropTypes.number,
      status: PropTypes.string
    }),
    ventas_sin_soporte: PropTypes.shape({
      cantidad: PropTypes.number,
      monto: PropTypes.number,
      status: PropTypes.string
    }),
    depositos_sin_origen: PropTypes.shape({
      cantidad: PropTypes.number,
      monto: PropTypes.number,
      items: PropTypes.array,
      status: PropTypes.string
    })
  }),
  onCardClick: PropTypes.func
};

AuditPanel.defaultProps = {
  audit: null,
  onCardClick: null
};

export default AuditPanel;
