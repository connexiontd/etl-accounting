import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, RefreshCw, CreditCard, Building2, Store, CheckCircle2, XCircle, ArrowLeft, PlayCircle } from 'lucide-react'
import { ENDPOINTS } from '../../config'

// Dashboard Version: 2025-12-03-v2-DATE-RANGE
// Dashboard POS - Conciliacion de Puntos de Venta
// ADDED: Rango de fechas (fechaInicio + fechaFin) y boton de conciliacion

/**
 * Servicio para consumir el API de Dashboard POS
 */
const posService = {
  async getData(fechaInicio, fechaFin) {
    const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
    const url = new URL(ENDPOINTS.DASHBOARD_POS)
    url.searchParams.append('action', 'getData')
    url.searchParams.append('fechaInicio', fechaInicio)
    url.searchParams.append('fechaFin', fechaFin)
    if (apiKey) {
      url.searchParams.append('key', apiKey)
    }

    const response = await fetch(url.toString())
    if (!response.ok) {
      throw new Error(`Error: ${response.statusText}`)
    }
    return response.json()
  },

  async iniciarConciliacion(fechaInicio, fechaFin) {
    const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
    const url = new URL(ENDPOINTS.DASHBOARD_POS)
    url.searchParams.append('action', 'conciliar')
    if (apiKey) {
      url.searchParams.append('key', apiKey)
    }

    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fechaInicio, fechaFin })
    })
    if (!response.ok) {
      const error = await response.json().catch(() => ({}))
      throw new Error(error.error || response.statusText)
    }
    return response.json()
  }
}

/**
 * Dashboard POS - Conciliacion de Puntos de Venta
 *
 * Suma TODOS los bancos + TODAS las tiendas para POS
 * La diferencia debe ser ~10% (comisiones bancarias)
 */
const POSDashboard = () => {
  // Helper para fecha local
  const getLocalDateString = (daysOffset = 0) => {
    const now = new Date()
    now.setDate(now.getDate() + daysOffset)
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }

  // Estados - Rango de fechas
  const [fechaInicio, setFechaInicio] = useState(getLocalDateString(-7))
  const [fechaFin, setFechaFin] = useState(getLocalDateString())
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  // Estados para conciliacion
  const [reconciling, setReconciling] = useState(false)
  const [reconciliationResult, setReconciliationResult] = useState(null)

  // Cargar datos
  const loadData = async () => {
    if (!fechaInicio || !fechaFin) return
    if (fechaInicio > fechaFin) {
      setError('La fecha de inicio debe ser menor o igual a la fecha de fin')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const result = await posService.getData(fechaInicio, fechaFin)
      if (result.success) {
        setData(result.data)
      } else {
        throw new Error(result.error || 'Error al cargar datos')
      }
    } catch (err) {
      console.error('[POSDashboard] Error:', err)
      setError(err.message)
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  // Iniciar conciliacion POS
  const handleStartConciliation = async () => {
    if (!fechaInicio || !fechaFin) {
      setError('Por favor selecciona un rango de fechas')
      return
    }

    if (fechaInicio > fechaFin) {
      setError('La fecha de inicio debe ser menor o igual a la fecha de fin')
      return
    }

    setReconciling(true)
    setError(null)
    setReconciliationResult(null)

    try {
      console.log('[POSDashboard] Iniciando conciliacion POS:', { fechaInicio, fechaFin })
      const result = await posService.iniciarConciliacion(fechaInicio, fechaFin)
      console.log('[POSDashboard] Resultado:', result)

      setReconciliationResult(result)

      // Recargar datos despues de 2 segundos
      setTimeout(() => {
        loadData()
      }, 2000)

    } catch (err) {
      console.error('[POSDashboard] Error conciliacion:', err)
      setError(err.message || 'Error al procesar la conciliacion POS')
    } finally {
      setReconciling(false)
    }
  }

  // Cargar datos inicialmente
  useEffect(() => {
    loadData()
  }, [])

  // Formatear moneda
  const formatCurrency = (amount, currency = 'Bs') => {
    if (amount === null || amount === undefined) return '-'
    return `${currency} ${amount.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  return (
    <div className="pos-dashboard">
      {/* Header con link de regreso */}
      <div style={{ marginBottom: '2rem' }}>
        <Link
          to="/dashboards/reconciliation"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            fontSize: '0.9rem',
            marginBottom: '1rem'
          }}
        >
          <ArrowLeft size={16} />
          Volver a Conciliacion General
        </Link>

        <h1 style={{
          fontSize: '2rem',
          fontWeight: '700',
          background: 'linear-gradient(135deg, #d4af37 0%, #c9a961 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem'
        }}>
          <CreditCard size={32} color="#d4af37" />
          Dashboard POS
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Conciliacion de Puntos de Venta - Todos los bancos y tiendas
        </p>
      </div>

      {/* Controles - Rango de Fechas */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ marginBottom: '1.5rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
          Seleccionar Periodo
        </h2>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem'
        }}>
          {/* Fecha Inicio */}
          <div>
            <label
              htmlFor="fechaInicio"
              style={{
                display: 'block',
                marginBottom: '0.5rem',
                fontWeight: '500',
                color: 'var(--text-primary)'
              }}
            >
              Fecha Inicio
            </label>
            <input
              id="fechaInicio"
              type="date"
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              max={fechaFin || new Date().toISOString().split('T')[0]}
              disabled={loading || reconciling}
              style={{
                width: '100%',
                padding: '0.75rem',
                border: '2px solid var(--border-color)',
                borderRadius: '8px',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '0.95rem'
              }}
            />
          </div>

          {/* Fecha Fin */}
          <div>
            <label
              htmlFor="fechaFin"
              style={{
                display: 'block',
                marginBottom: '0.5rem',
                fontWeight: '500',
                color: 'var(--text-primary)'
              }}
            >
              Fecha Fin
            </label>
            <input
              id="fechaFin"
              type="date"
              value={fechaFin}
              onChange={(e) => setFechaFin(e.target.value)}
              min={fechaInicio}
              max={new Date().toISOString().split('T')[0]}
              disabled={loading || reconciling}
              style={{
                width: '100%',
                padding: '0.75rem',
                border: '2px solid var(--border-color)',
                borderRadius: '8px',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)',
                fontSize: '0.95rem'
              }}
            />
          </div>
        </div>

        {/* Botones de Accion */}
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          {/* Boton Iniciar Conciliacion */}
          <button
            onClick={handleStartConciliation}
            disabled={reconciling || loading || !fechaInicio || !fechaFin}
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.875rem 1.5rem',
              fontSize: '1rem',
              fontWeight: '600'
            }}
          >
            {reconciling ? (
              <>
                <span className="spin" style={{
                  width: '16px',
                  height: '16px',
                  border: '2px solid rgba(255,255,255,0.3)',
                  borderTop: '2px solid white',
                  borderRadius: '50%'
                }}></span>
                Procesando...
              </>
            ) : (
              <>
                <PlayCircle size={20} />
                Iniciar Conciliacion POS
              </>
            )}
          </button>

          {/* Boton Cargar Datos */}
          <button
            onClick={loadData}
            disabled={loading || reconciling || !fechaInicio || !fechaFin}
            className="btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              border: '2px solid var(--border-color)'
            }}
          >
            <RefreshCw size={18} className={loading ? 'spin' : ''} />
            {loading ? 'Cargando...' : 'Recargar Datos'}
          </button>
        </div>

        {/* Info del periodo */}
        {fechaInicio && fechaFin && (
          <p style={{ marginTop: '1rem', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
            Periodo: {fechaInicio} a {fechaFin}
          </p>
        )}

        {/* Info Box */}
        <div style={{
          marginTop: '1.5rem',
          padding: '1rem',
          background: 'var(--bg-tertiary)',
          border: '1px solid var(--border-color)',
          borderRadius: '8px'
        }}>
          <h4 style={{
            marginBottom: '0.75rem',
            fontSize: '0.9rem',
            color: 'var(--text-primary)',
            fontWeight: '600'
          }}>
            Como funciona la conciliacion POS:
          </h4>
          <ul style={{
            margin: 0,
            paddingLeft: '1.5rem',
            color: 'var(--text-secondary)',
            fontSize: '0.85rem',
            lineHeight: '1.6'
          }}>
            <li>Suma depositos POS de TODOS los bancos en el periodo</li>
            <li>Suma ventas POS de TODAS las tiendas en el periodo</li>
            <li>La diferencia esperada es ~10% (comisiones bancarias)</li>
            <li>Los fines de semana (Sab/Dom) se depositan Lun/Mar</li>
            <li>Selecciona rangos amplios para mejor conciliacion</li>
          </ul>
        </div>
      </div>

      {/* Resultado de Conciliacion */}
      {reconciliationResult && (
        <div className="card" style={{
          marginBottom: '2rem',
          background: reconciliationResult.success ? 'var(--success)20' : 'var(--error)20',
          border: `2px solid ${reconciliationResult.success ? 'var(--success)' : 'var(--error)'}`
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            {reconciliationResult.success ? (
              <CheckCircle2 size={24} color="var(--success)" />
            ) : (
              <XCircle size={24} color="var(--error)" />
            )}
            <div>
              <h3 style={{
                color: reconciliationResult.success ? 'var(--success)' : 'var(--error)',
                marginBottom: '0.25rem'
              }}>
                {reconciliationResult.success ? 'Conciliacion Completada' : 'Error en Conciliacion'}
              </h3>
              <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                {reconciliationResult.message || reconciliationResult.error}
              </p>
              {reconciliationResult.summary && (
                <div style={{ marginTop: '0.5rem', fontSize: '0.9rem' }}>
                  <span>Depositos: {formatCurrency(reconciliationResult.summary.totalBancos)}</span>
                  <span style={{ margin: '0 1rem' }}>|</span>
                  <span>Ventas: {formatCurrency(reconciliationResult.summary.totalVentas)}</span>
                  <span style={{ margin: '0 1rem' }}>|</span>
                  <span>Diferencia: {reconciliationResult.summary.porcentajeDiferencia?.toFixed(2)}%</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="card" style={{
          background: 'var(--error)20',
          border: '2px solid var(--error)',
          padding: '1.5rem',
          marginBottom: '2rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <AlertTriangle size={24} color="var(--error)" />
            <div>
              <h3 style={{ color: 'var(--error)', marginBottom: '0.25rem' }}>Error</h3>
              <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
          <div className="spin" style={{
            margin: '0 auto 1rem',
            width: '48px',
            height: '48px',
            border: '4px solid var(--border-color)',
            borderTop: '4px solid var(--accent-primary)',
            borderRadius: '50%'
          }}></div>
          <p style={{ color: 'var(--text-secondary)' }}>Cargando datos POS...</p>
        </div>
      )}

      {/* Datos */}
      {!loading && data && (
        <>
          {/* Resumen Principal */}
          <div className="card" style={{ marginBottom: '2rem' }}>
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.3rem', color: 'var(--text-primary)' }}>
              Resumen del Periodo
            </h2>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1.5rem'
            }}>
              {/* Total Depositos Banco */}
              <div style={{
                padding: '1.5rem',
                background: 'var(--bg-secondary)',
                borderRadius: '12px',
                border: '1px solid var(--border-color)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <Building2 size={24} color="#3b82f6" />
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Depositos POS (Bancos)</span>
                </div>
                <div style={{ fontSize: '1.8rem', fontWeight: '700', color: '#3b82f6' }}>
                  {formatCurrency(data.resumen?.totalBancosPOS || data.resumen?.totalBancos || 0)}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginTop: '0.5rem' }}>
                  {data.porBanco?.length || 0} bancos
                </div>
              </div>

              {/* Total Ventas POS */}
              <div style={{
                padding: '1.5rem',
                background: 'var(--bg-secondary)',
                borderRadius: '12px',
                border: '1px solid var(--border-color)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <Store size={24} color="var(--success)" />
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Ventas POS (Tiendas)</span>
                </div>
                <div style={{ fontSize: '1.8rem', fontWeight: '700', color: 'var(--success)' }}>
                  {formatCurrency(data.resumen?.totalVentasPOS || data.resumen?.totalVentas || 0)}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginTop: '0.5rem' }}>
                  {data.porTienda?.length || 0} tiendas
                </div>
              </div>

              {/* Diferencia (Comisiones) */}
              <div style={{
                padding: '1.5rem',
                background: 'var(--bg-secondary)',
                borderRadius: '12px',
                border: `2px solid ${data.resumen?.dentroTolerancia ? 'var(--success)' : 'var(--error)'}`
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  {data.resumen?.dentroTolerancia ? (
                    <CheckCircle2 size={24} color="var(--success)" />
                  ) : (
                    <XCircle size={24} color="var(--error)" />
                  )}
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Diferencia (~10% comision)</span>
                </div>
                <div style={{
                  fontSize: '1.8rem',
                  fontWeight: '700',
                  color: data.resumen?.dentroTolerancia ? 'var(--success)' : 'var(--error)'
                }}>
                  {formatCurrency(data.resumen?.diferencia || 0)}
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginTop: '0.5rem' }}>
                  {(data.resumen?.diferenciaPorcentaje || data.resumen?.porcentajeDiferencia || 0).toFixed(2)}% del total ventas
                </div>
              </div>

              {/* Estado Conciliacion */}
              <div style={{
                padding: '1.5rem',
                background: 'var(--bg-secondary)',
                borderRadius: '12px',
                border: '1px solid var(--border-color)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <CreditCard size={24} color="#d4af37" />
                  <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Conciliado</span>
                </div>
                <div style={{ fontSize: '1.8rem', fontWeight: '700', color: '#d4af37' }}>
                  {data.resumen?.porcentajeConciliado?.toFixed(1) || 0}%
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginTop: '0.5rem' }}>
                  {formatCurrency(data.resumen?.totalConciliado || 0)} conciliados
                </div>
              </div>
            </div>

            {/* Alerta de tolerancia */}
            {!data.resumen?.dentroTolerancia && (
              <div style={{
                marginTop: '1.5rem',
                padding: '1rem',
                background: 'var(--error)20',
                border: '1px solid var(--error)',
                borderRadius: '8px',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem'
              }}>
                <AlertTriangle size={20} color="var(--error)" />
                <span style={{ color: 'var(--error)' }}>
                  La diferencia supera el 10% esperado. Revisar movimientos excluidos o faltantes.
                </span>
              </div>
            )}
          </div>

          {/* Detalle por Banco */}
          <div className="card" style={{ marginBottom: '2rem' }}>
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
              Depositos POS por Banco
            </h2>

            {data.porBanco && data.porBanco.length > 0 ? (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border-color)' }}>
                      <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Banco</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Total Depositos</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Registros</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Conciliado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.porBanco.map((banco, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.75rem', fontWeight: '500' }}>{banco.banco || 'Sin nombre'}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>{formatCurrency(banco.total)}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>{banco.registros || 0}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right', color: 'var(--success)' }}>
                          {formatCurrency(banco.totalConciliado || 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
                No hay depositos POS en este periodo
              </p>
            )}
          </div>

          {/* Detalle por Tienda */}
          <div className="card" style={{ marginBottom: '2rem' }}>
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
              Ventas POS por Tienda
            </h2>

            {data.porTienda && data.porTienda.length > 0 ? (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border-color)' }}>
                      <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Tienda</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Total Ventas POS</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Registros</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.porTienda.map((tienda, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.75rem', fontWeight: '500' }}>{tienda.tienda || 'Sin nombre'}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>{formatCurrency(tienda.totalVentasPOS)}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>{tienda.registros || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
                No hay ventas POS en este periodo
              </p>
            )}
          </div>

          {/* Lotes POS del Banco */}
          {data.lotesPOS && data.lotesPOS.length > 0 && (
            <div className="card" style={{ marginBottom: '2rem' }}>
              <h2 style={{ marginBottom: '1.5rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
                Lotes POS (TDC/TDB) del Banco ({data.lotesPOS.length})
              </h2>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border-color)' }}>
                      <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Fecha</th>
                      <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Banco</th>
                      <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Descripcion</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Monto Bs</th>
                      <th style={{ textAlign: 'center', padding: '0.75rem', color: 'var(--text-secondary)' }}>Tipo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.lotesPOS.slice(0, 50).map((lote, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.75rem' }}>{lote.fecha}</td>
                        <td style={{ padding: '0.75rem' }}>{lote.banco}</td>
                        <td style={{ padding: '0.75rem', fontSize: '0.85rem' }}>{lote.descripcion?.substring(0, 40)}...</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>{formatCurrency(lote.monto_bs)}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                          <span style={{
                            padding: '0.25rem 0.5rem',
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            background: lote.descripcion?.startsWith('TDC') ? '#3b82f620' : 'var(--success)20',
                            color: lote.descripcion?.startsWith('TDC') ? '#3b82f6' : 'var(--success)'
                          }}>
                            {lote.descripcion?.startsWith('TDC') ? 'TDC' : 'TDB'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {data.lotesPOS.length > 50 && (
                <p style={{ marginTop: '1rem', color: 'var(--text-tertiary)', fontSize: '0.85rem', textAlign: 'center' }}>
                  Mostrando primeros 50 de {data.lotesPOS.length} lotes
                </p>
              )}
            </div>
          )}

          {/* Conciliaciones del Periodo */}
          <div className="card">
            <h2 style={{ marginBottom: '1.5rem', fontSize: '1.2rem', color: 'var(--text-primary)' }}>
              Conciliaciones Realizadas ({data.conciliaciones?.total || 0})
            </h2>

            {data.conciliaciones?.registros && data.conciliaciones.registros.length > 0 ? (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--border-color)' }}>
                      <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Fecha Banco</th>
                      <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Rango Ventas</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Total Banco</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Total Ventas</th>
                      <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Diferencia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.conciliaciones.registros.map((conc, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '0.75rem' }}>{conc.bancoFecha}</td>
                        <td style={{ padding: '0.75rem' }}>
                          {conc.esRango ? `${conc.ventasDesde} a ${conc.ventasHasta}` : conc.bancoFecha}
                        </td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>{formatCurrency(conc.totalBanco)}</td>
                        <td style={{ padding: '0.75rem', textAlign: 'right' }}>{formatCurrency(conc.totalVentas)}</td>
                        <td style={{
                          padding: '0.75rem',
                          textAlign: 'right',
                          color: Math.abs(conc.diferencia) <= conc.totalVentas * 0.1 ? 'var(--success)' : 'var(--error)'
                        }}>
                          {formatCurrency(conc.diferencia)} ({conc.porcentajeDiferencia?.toFixed(2)}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '2rem' }}>
                No hay conciliaciones en este periodo. Presiona "Iniciar Conciliacion POS" para comenzar.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export default POSDashboard
