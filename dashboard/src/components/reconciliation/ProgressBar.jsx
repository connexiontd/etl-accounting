/**
 * COMPONENTE: PROGRESS BAR SIMPLIFICADO
 *
 * Muestra el progreso de la conciliación en tiempo real.
 * Adaptado al nuevo sistema modular (6 etapas + IA + gastos).
 *
 * NUEVO (2025-11-27):
 * - Simplificado sin SSE (se actualiza desde el dashboard)
 * - Muestra etapas de matching progresivo
 * - Resumen de resultados detallado
 * - Estados: iniciando, procesando, completado, error
 */

import React from 'react'
import PropTypes from 'prop-types'
import '../../styles/ProgressBar.css'

function ProgressBar({ estado, etapa, progreso, resultados, error, executionId }) {
  /**
   * Determina el color de la barra según el estado
   */
  const getBarColor = () => {
    if (estado === 'error') return '#dc3545' // Rojo
    if (estado === 'completado') return '#28a745' // Verde

    // Gradiente según progreso
    if (progreso < 25) return '#007bff' // Azul claro
    if (progreso < 50) return '#0056b3' // Azul
    if (progreso < 75) return '#004085' // Azul oscuro
    return '#28a745' // Verde (casi completado)
  }

  /**
   * Renderiza el ícono según el estado
   */
  const renderIcono = () => {
    switch (estado) {
      case 'iniciando':
        return '⏳'
      case 'procesando':
        return '🔄'
      case 'completado':
        return '✅'
      case 'error':
        return '❌'
      default:
        return '⏳'
    }
  }

  /**
   * Renderiza los resultados finales (nuevo formato)
   */
  const renderResultados = () => {
    if (!resultados) return null

    const {
      totalVentas = 0,
      totalMovimientos = 0,
      conciliados = {},
      pendientes = {},
      gastos = {},
      duplicados = {},
      transferenciasInternas = 0,
      tasaConciliacion = '0%'
    } = resultados

    const totalConciliados = conciliados.total || 0
    const ventasPendientes = pendientes.ventas || 0
    const movimientosPendientes = pendientes.movimientos || 0

    return (
      <div className="resultados-box">
        <h4 style={{
          marginBottom: '1rem',
          fontSize: '1.1rem',
          color: 'var(--text-primary)',
          fontWeight: '600'
        }}>
          📊 Resultados de la Conciliación
        </h4>

        {/* Grid principal de resultados */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem'
        }}>
          <div className="resultado-item exitoso">
            <span className="resultado-valor">{totalConciliados}</span>
            <span className="resultado-label">Conciliadas</span>
          </div>
          <div className="resultado-item pendiente">
            <span className="resultado-valor">{ventasPendientes}</span>
            <span className="resultado-label">Ventas Pendientes</span>
          </div>
          <div className="resultado-item pendiente">
            <span className="resultado-valor">{movimientosPendientes}</span>
            <span className="resultado-label">Mov. Pendientes</span>
          </div>
          <div className="resultado-item total">
            <span className="resultado-valor">{totalVentas}</span>
            <span className="resultado-label">Total Ventas</span>
          </div>
        </div>

        {/* Desglose por método */}
        <div style={{
          padding: '1rem',
          background: 'var(--bg-tertiary)',
          borderRadius: '8px',
          marginBottom: '1rem'
        }}>
          <h5 style={{
            marginBottom: '0.75rem',
            fontSize: '0.9rem',
            color: 'var(--text-primary)',
            fontWeight: '600'
          }}>
            🎯 Desglose por Etapa:
          </h5>
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '0.75rem',
            fontSize: '0.85rem',
            color: 'var(--text-secondary)'
          }}>
            <div>
              <strong style={{ color: 'var(--text-primary)' }}>Etapas Numéricas:</strong>{' '}
              {conciliados.etapas || 0} matches
            </div>
            <div>
              <strong style={{ color: 'var(--text-primary)' }}>IA:</strong>{' '}
              {conciliados.ia || 0} matches
            </div>
            <div>
              <strong style={{ color: 'var(--text-primary)' }}>Transferencias Internas:</strong>{' '}
              {transferenciasInternas} detectadas
            </div>
          </div>
        </div>

        {/* Gastos */}
        {gastos && gastos.total > 0 && (
          <div style={{
            padding: '1rem',
            background: 'var(--bg-tertiary)',
            borderRadius: '8px',
            marginBottom: '1rem'
          }}>
            <h5 style={{
              marginBottom: '0.75rem',
              fontSize: '0.9rem',
              color: 'var(--text-primary)',
              fontWeight: '600'
            }}>
              💰 Gastos Reconciliados:
            </h5>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.75rem',
              fontSize: '0.85rem',
              color: 'var(--text-secondary)'
            }}>
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>Total Gastos:</strong>{' '}
                {gastos.total}
              </div>
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>Efectivo:</strong>{' '}
                {gastos.efectivo || 0} reconciliados
              </div>
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>Banco:</strong>{' '}
                {gastos.banco || 0} reconciliados
              </div>
            </div>
          </div>
        )}

        {/* Duplicados Detectados */}
        {duplicados && (duplicados.ventas > 0 || duplicados.banco > 0 || duplicados.pos > 0 || duplicados.transacciones > 0) && (
          <div style={{
            padding: '1rem',
            background: '#fef3c720',
            border: '2px solid #f59e0b',
            borderRadius: '8px',
            marginBottom: '1rem'
          }}>
            <h5 style={{
              marginBottom: '0.75rem',
              fontSize: '0.9rem',
              color: '#f59e0b',
              fontWeight: '600',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}>
              ⚠️ Duplicados Detectados y Removidos:
            </h5>
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.75rem',
              fontSize: '0.85rem',
              color: 'var(--text-secondary)'
            }}>
              {duplicados.ventas > 0 && (
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Ventas:</strong>{' '}
                  {duplicados.ventas} duplicadas
                </div>
              )}
              {duplicados.banco > 0 && (
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Banco:</strong>{' '}
                  {duplicados.banco} duplicados
                </div>
              )}
              {duplicados.pos > 0 && (
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>POS:</strong>{' '}
                  {duplicados.pos} duplicados
                </div>
              )}
              {duplicados.transacciones > 0 && (
                <div>
                  <strong style={{ color: 'var(--text-primary)' }}>Transacciones:</strong>{' '}
                  {duplicados.transacciones} duplicadas
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tasa de éxito */}
        <div className="tasa-exito" style={{
          padding: '1rem',
          background: 'linear-gradient(135deg, #28a74520 0%, #28a74510 100%)',
          border: '2px solid #28a745',
          borderRadius: '8px',
          textAlign: 'center'
        }}>
          <strong style={{
            fontSize: '1.2rem',
            color: '#28a745'
          }}>
            🎉 Tasa de Conciliación: {tasaConciliacion}
          </strong>
        </div>
      </div>
    )
  }

  /**
   * Renderiza el mensaje de error
   */
  const renderError = () => {
    if (!error) return null

    return (
      <div className="error-box" style={{
        padding: '1.5rem',
        background: '#b91c1c20',
        border: '2px solid #b91c1c',
        borderRadius: '8px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '1rem'
      }}>
        <span style={{ fontSize: '2rem' }}>❌</span>
        <div>
          <strong style={{
            display: 'block',
            marginBottom: '0.5rem',
            color: '#b91c1c',
            fontSize: '1.1rem'
          }}>
            Error en el Proceso
          </strong>
          <p style={{
            margin: 0,
            color: 'var(--text-secondary)',
            fontSize: '0.9rem'
          }}>
            {error}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`progress-bar-container ${estado}`}
      style={{
        padding: '1.5rem',
        background: 'var(--bg-card)',
        border: '2px solid var(--border-color)',
        borderRadius: '12px',
        boxShadow: '0 4px 6px rgba(0,0,0,0.1)'
      }}
    >
      {/* Header con estado */}
      <div className="progress-header" style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '1rem'
      }}>
        <div className="progress-title" style={{
          fontSize: '1.2rem',
          fontWeight: '600',
          color: 'var(--text-primary)'
        }}>
          {renderIcono()}{' '}
          {estado === 'iniciando' && 'Iniciando Conciliación'}
          {estado === 'procesando' && 'Procesando Transacciones'}
          {estado === 'completado' && 'Conciliación Completada'}
          {estado === 'error' && 'Error en Conciliación'}
        </div>
        {executionId && (
          <div style={{
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
            background: 'var(--bg-tertiary)',
            padding: '0.25rem 0.75rem',
            borderRadius: '12px',
            fontFamily: 'monospace'
          }}>
            ID: {executionId.substring(0, 8)}
          </div>
        )}
      </div>

      {/* Barra de progreso */}
      <div className="progress-bar-wrapper" style={{
        width: '100%',
        height: '24px',
        background: 'var(--bg-tertiary)',
        borderRadius: '12px',
        overflow: 'hidden',
        marginBottom: '1rem',
        border: '1px solid var(--border-color)'
      }}>
        <div
          className="progress-bar-fill"
          style={{
            width: `${progreso}%`,
            height: '100%',
            backgroundColor: getBarColor(),
            transition: 'width 0.5s ease-in-out, background-color 0.3s ease',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative'
          }}
        >
          {progreso > 10 && (
            <span style={{
              color: 'white',
              fontWeight: '600',
              fontSize: '0.85rem',
              textShadow: '0 1px 2px rgba(0,0,0,0.2)'
            }}>
              {progreso}%
            </span>
          )}
        </div>
      </div>

      {/* Mensaje descriptivo */}
      <div className="progress-message" style={{
        fontSize: '0.95rem',
        color: 'var(--text-secondary)',
        textAlign: 'center',
        marginBottom: '1rem'
      }}>
        {etapa || 'Procesando...'}
      </div>

      {/* Resultados finales */}
      {estado === 'completado' && renderResultados()}

      {/* Error */}
      {estado === 'error' && renderError()}
    </div>
  )
}

ProgressBar.propTypes = {
  estado: PropTypes.oneOf(['iniciando', 'procesando', 'completado', 'error']).isRequired,
  etapa: PropTypes.string,
  progreso: PropTypes.number,
  resultados: PropTypes.shape({
    totalVentas: PropTypes.number,
    totalMovimientos: PropTypes.number,
    conciliados: PropTypes.shape({
      total: PropTypes.number,
      etapas: PropTypes.number,
      ia: PropTypes.number
    }),
    pendientes: PropTypes.shape({
      ventas: PropTypes.number,
      movimientos: PropTypes.number
    }),
    gastos: PropTypes.shape({
      total: PropTypes.number,
      efectivo: PropTypes.number,
      banco: PropTypes.number
    }),
    duplicados: PropTypes.shape({
      ventas: PropTypes.number,
      banco: PropTypes.number,
      pos: PropTypes.number,
      transacciones: PropTypes.number
    }),
    transferenciasInternas: PropTypes.number,
    tasaConciliacion: PropTypes.string
  }),
  error: PropTypes.string,
  executionId: PropTypes.string
}

ProgressBar.defaultProps = {
  etapa: '',
  progreso: 0,
  resultados: null,
  error: null,
  executionId: null
}

export default ProgressBar
