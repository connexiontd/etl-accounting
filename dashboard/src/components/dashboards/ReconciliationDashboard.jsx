import React, { useState, useEffect } from 'react'
import PropTypes from 'prop-types'
import { AlertTriangle, PlayCircle, RefreshCw, CreditCard, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { reconciliationService, dashboardStatsService } from '../../services/dashboardService'

// Dashboard Version: 2025-12-03-v4-DATE-RANGE
// ADDED: Soporte para rango de fechas (fechaInicio + fechaFin)
// FIXED: Date rendering without UTC conversion - Build timestamp: 2025-12-03
// Components
import ProgressBar from '../reconciliation/ProgressBar'
import ReconciliationTablesView from '../reconciliation/ReconciliationTablesView'
import FileUploadTab from '../reconciliation/FileUploadTab'

// Error Boundary Component
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Error captured:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          aria-live="assertive"
          className="card"
          style={{ background: 'var(--error)20', border: '2px solid var(--error)', textAlign: 'center', padding: '3rem' }}
        >
          <AlertTriangle size={48} color="var(--error)" style={{ margin: '0 auto 1rem' }} aria-hidden="true" />
          <h2 style={{ color: 'var(--error)', marginBottom: '1rem' }}>Algo salió mal</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            Ha ocurrido un error inesperado. Por favor recarga la página.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="btn btn-primary"
            style={{ margin: '0 auto' }}
          >
            Recargar página
          </button>
        </div>
      )
    }

    return this.props.children
  }
}

ErrorBoundary.propTypes = {
  children: PropTypes.node.isRequired
}

/**
 * RECONCILIATION DASHBOARD - MODO MANUAL
 *
 * Dashboard para conciliación manual de transacciones bancarias.
 * Integra el nuevo sistema modular con 6 etapas + IA + gastos.
 *
 * NUEVO (2025-11-27):
 * - Modo MANUAL: Usuario selecciona fecha/tienda y presiona botón
 * - 6 etapas progresivas: ±0.5, ±1, ±2, ±10, ±20 Bs, ±10% POS
 * - Claude Opus 4.5 para casos complejos
 * - Reconciliación de gastos con caja y banco
 * - Progreso en tiempo real (sin SSE, polling cada 2s)
 */
const ReconciliationDashboard = () => {
  // Estados principales
  // FIXED: Usar fecha local sin conversión UTC para evitar desfase
  const getLocalDateString = (daysOffset = 0) => {
    const now = new Date()
    now.setDate(now.getDate() + daysOffset)
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, '0')
    const day = String(now.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  }
  // Rango de fechas: por defecto últimos 3 días (para cubrir fines de semana)
  const [fechaInicio, setFechaInicio] = useState(getLocalDateString(-3))
  const [fechaFin, setFechaFin] = useState(getLocalDateString())
  const [tienda, setTienda] = useState('empresa')
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  // Estado de conciliación
  const [reconciling, setReconciling] = useState(false)
  const [reconciliationProgress, setReconciliationProgress] = useState(null)
  const [executionId, setExecutionId] = useState(null)

  // Lista de tiendas (dinámico desde API)
  const [storeOptions, setStoreOptions] = useState([])
  const [loadingStores, setLoadingStores] = useState(true)

  /**
   * Cargar lista de tiendas disponibles desde el API
   */
  useEffect(() => {
    const fetchStores = async () => {
      try {
        setLoadingStores(true)
        const stores = await reconciliationService.getStores()
        console.log('[ReconciliationDashboard] Tiendas disponibles:', stores)

        // Construir opciones: Agregar "Todas las Tiendas" + tiendas existentes
        const options = [
          { value: '*', label: 'Todas las Tiendas' },
          ...stores.map(s => ({
            value: s,
            label: s.charAt(0).toUpperCase() + s.slice(1) // Capitalizar primera letra
          }))
        ]

        setStoreOptions(options)

        // Setear primera tienda como default (si no es "Todas")
        if (stores.length > 0) {
          setTienda(stores[0])
        }
      } catch (err) {
        console.error('[fetchStores] Error:', err)
        // Fallback a lista hardcoded si falla el API
        setStoreOptions([
          { value: '*', label: 'Todas las Tiendas' },
          { value: 'empresa', label: 'Ferreplastic' }
        ])
        setTienda('empresa')
      } finally {
        setLoadingStores(false)
      }
    }

    fetchStores()
  }, [])

  /**
   * Carga datos del dashboard cuando cambie rango de fechas o tienda
   */
  const loadData = async () => {
    if (!fechaInicio || !fechaFin || !tienda) return

    // Validar que fechaInicio <= fechaFin
    if (fechaInicio > fechaFin) {
      setError('La fecha de inicio debe ser menor o igual a la fecha de fin')
      return
    }

    setLoading(true)
    setError(null)

    try {
      const result = await reconciliationService.getDashboardData(fechaInicio, fechaFin, tienda)
      setData(result)

      // Track dashboard execution
      const totalTx = (result?.pendientes?.length || 0) + (result?.conciliados?.length || 0)
      const conciliados = result?.conciliados?.length || 0
      const precision = totalTx > 0 ? (conciliados / totalTx) * 100 : 0
      dashboardStatsService.recordExecution('reconciliation', precision)
    } catch (err) {
      console.error('[loadData] Error:', err)
      setError('Error al cargar los datos de conciliación')
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  /**
   * Inicia el proceso de conciliación manual
   */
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
    setReconciliationProgress({
      estado: 'iniciando',
      etapa: 'Preparando datos...',
      progreso: 0
    })

    try {
      console.log('[ReconciliationDashboard] Iniciando conciliación:', { fechaInicio, fechaFin, tienda })

      // Llamar al nuevo endpoint con rango de fechas
      const result = await reconciliationService.startReconciliation(fechaInicio, fechaFin, tienda, false)

      console.log('[ReconciliationDashboard] Resultado:', result)

      // Actualizar progreso con resultado completo
      setExecutionId(result.executionId)

      setReconciliationProgress({
        estado: 'completado',
        etapa: 'Conciliación finalizada',
        progreso: 100,
        resultados: result.summary
      })

      // Recargar datos después de 2 segundos
      setTimeout(() => {
        loadData()
        setReconciling(false)
      }, 2000)

    } catch (err) {
      console.error('[handleStartConciliation] Error:', err)
      setError(err.message || 'Error al procesar la conciliación')
      setReconciliationProgress({
        estado: 'error',
        error: err.message
      })
      setReconciling(false)
    }
  }

  return (
    <ErrorBoundary>
      <div className="reconciliation-dashboard">
        {/* Header */}
        <div className="dashboard-header" style={{ marginBottom: '2rem' }}>
          <div>
            <h1 style={{
              marginBottom: '0.5rem',
              fontSize: '2rem',
              fontWeight: '700',
              background: 'linear-gradient(135deg, #d4af37 0%, #c9a961 100%)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text'
            }}>
              Dashboard de Conciliación
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
              Carga archivos bancarios, POS y ventas, luego ejecuta conciliación automática
            </p>
          </div>
        </div>

        {/* File Upload Section */}
        <div className="card" style={{ marginBottom: '2rem' }}>
          <FileUploadTab
            onFilesUploaded={() => {
              console.log('[ReconciliationDashboard] Files uploaded successfully')
              // Optionally reload data after files are uploaded
              if (fechaInicio && fechaFin && tienda) {
                loadData()
              }
            }}
          />
        </div>

        {/* Trigger de Conciliación Manual */}
        <div className="card" style={{ marginBottom: '2rem' }}>
          <h2 style={{
            marginBottom: '1.5rem',
            fontSize: '1.3rem',
            color: 'var(--text-primary)'
          }}>
            Iniciar Conciliación
          </h2>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem'
          }}>
            {/* Selector de Fecha Inicio */}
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
                disabled={reconciling || loading}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  border: '2px solid var(--border-color)',
                  borderRadius: '8px',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  transition: 'all 0.2s ease'
                }}
              />
              <small style={{
                display: 'block',
                marginTop: '0.25rem',
                color: 'var(--text-secondary)',
                fontSize: '0.85rem'
              }}>
                Inicio del rango a conciliar
              </small>
            </div>

            {/* Selector de Fecha Fin */}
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
                disabled={reconciling || loading}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  border: '2px solid var(--border-color)',
                  borderRadius: '8px',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  transition: 'all 0.2s ease'
                }}
              />
              <small style={{
                display: 'block',
                marginTop: '0.25rem',
                color: 'var(--text-secondary)',
                fontSize: '0.85rem'
              }}>
                Fin del rango (incluido)
              </small>
            </div>

            {/* Selector de Tienda */}
            <div>
              <label
                htmlFor="tienda"
                style={{
                  display: 'block',
                  marginBottom: '0.5rem',
                  fontWeight: '500',
                  color: 'var(--text-primary)'
                }}
              >
                Tienda
              </label>
              <select
                id="tienda"
                value={tienda}
                onChange={(e) => setTienda(e.target.value)}
                disabled={reconciling || loading || loadingStores}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  border: '2px solid var(--border-color)',
                  borderRadius: '8px',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.95rem',
                  transition: 'all 0.2s ease',
                  cursor: 'pointer'
                }}
              >
                {loadingStores ? (
                  <option value="">Cargando tiendas...</option>
                ) : (
                  storeOptions.map(t => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))
                )}
              </select>
              <small style={{
                display: 'block',
                marginTop: '0.25rem',
                color: 'var(--text-secondary)',
                fontSize: '0.85rem'
              }}>
                Tienda o sucursal específica
              </small>
            </div>
          </div>

          {/* Botones de Acción */}
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <button
              onClick={handleStartConciliation}
              disabled={reconciling || !fechaInicio || !fechaFin}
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
                  Iniciar Conciliación
                </>
              )}
            </button>

            <button
              onClick={loadData}
              disabled={reconciling || loading || !fechaInicio || !fechaFin}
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
              <RefreshCw size={18} />
              Recargar Datos
            </button>
          </div>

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
              🔍 Cómo funciona el proceso:
            </h4>
            <ul style={{
              margin: 0,
              paddingLeft: '1.5rem',
              color: 'var(--text-secondary)',
              fontSize: '0.85rem',
              lineHeight: '1.6'
            }}>
              <li>Etapa 1-5: Matching numérico progresivo (±0.5 a ±20 Bs)</li>
              <li>Etapa 6: Matching especial para POS (±10%)</li>
              <li>Fase IA: Claude Opus 4.5 analiza casos complejos</li>
              <li>Gastos: Reconcilia con caja y banco automáticamente</li>
              <li>Tiempo estimado: 30-90 segundos según volumen de datos</li>
            </ul>
          </div>

          {/* Link a Dashboard POS */}
          <Link
            to="/dashboards/pos"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '1.5rem',
              padding: '1rem 1.25rem',
              background: 'linear-gradient(135deg, #3b82f615 0%, #3b82f605 100%)',
              border: '1px solid #3b82f640',
              borderRadius: '12px',
              textDecoration: 'none',
              color: 'inherit',
              transition: 'all 0.2s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#3b82f6'
              e.currentTarget.style.transform = 'translateX(4px)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = '#3b82f640'
              e.currentTarget.style.transform = 'translateX(0)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <CreditCard size={24} color="#3b82f6" />
              <div>
                <div style={{ fontWeight: '600', color: 'var(--text-primary)' }}>
                  Dashboard POS
                </div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Conciliacion de Puntos de Venta - Todos los bancos y tiendas
                </div>
              </div>
            </div>
            <ArrowRight size={20} color="#3b82f6" />
          </Link>
        </div>

        {/* Barra de Progreso */}
        {reconciling && reconciliationProgress && (
          <div style={{ marginBottom: '2rem' }}>
            <ProgressBar
              estado={reconciliationProgress.estado}
              etapa={reconciliationProgress.etapa}
              progreso={reconciliationProgress.progreso}
              resultados={reconciliationProgress.resultados}
              error={reconciliationProgress.error}
              executionId={executionId}
            />
          </div>
        )}

        {/* Error Global */}
        {error && (
          <div
            className="card"
            style={{
              background: 'var(--error)20',
              border: '2px solid var(--error)',
              padding: '1.5rem',
              marginBottom: '2rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <AlertTriangle size={24} color="var(--error)" />
              <div>
                <h3 style={{ color: 'var(--error)', marginBottom: '0.25rem' }}>Error</h3>
                <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{error}</p>
              </div>
            </div>
          </div>
        )}

        {/* Loading State */}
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
            <p style={{ color: 'var(--text-secondary)' }}>Cargando datos de conciliación...</p>
          </div>
        )}

        {/* Tablas de Datos */}
        {!loading && data && (
          <ReconciliationTablesView
            data={data}
            onRefresh={loadData}
            loading={loading}
          />
        )}

        {/* Empty State */}
        {!loading && !data && !error && fechaInicio && fechaFin && tienda && (
          <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
            <AlertTriangle size={48} color="#9ca3af" style={{ margin: '0 auto 1rem' }} />
            <h3 style={{ color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>
              No hay datos disponibles
            </h3>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
              Presiona "Recargar Datos" para ver movimientos del rango seleccionado o "Iniciar Conciliación" para procesar
            </p>
          </div>
        )}
      </div>
    </ErrorBoundary>
  )
}

export default ReconciliationDashboard
