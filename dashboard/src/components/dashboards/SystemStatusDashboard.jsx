import React, { useState, useEffect } from 'react'
import { Activity, CheckCircle, Clock, AlertCircle, Server, Zap, Database, RefreshCw } from 'lucide-react'
import { ENDPOINTS } from '../../config'

const SystemStatusDashboard = () => {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [autoRefresh, setAutoRefresh] = useState(true)

  useEffect(() => {
    loadStatus()

    if (autoRefresh) {
      const interval = setInterval(loadStatus, 5000) // Refresh cada 5 segundos
      return () => clearInterval(interval)
    }
  }, [autoRefresh])

  const loadStatus = async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(ENDPOINTS.SYSTEM_STATUS)

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`)
      }

      const data = await response.json()
      setStatus(data)
    } catch (err) {
      console.error('Error loading status:', err)
      setError(err.message || 'Error al cargar el estado del sistema')
    } finally {
      setLoading(false)
    }
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'active': return 'var(--success)'
      case 'processing': return 'var(--warning)'
      case 'idle': return 'var(--text-tertiary)'
      case 'error': return 'var(--error)'
      case 'healthy': return 'var(--success)'
      default: return 'var(--text-tertiary)'
    }
  }

  const getStatusIcon = (status) => {
    switch (status) {
      case 'active': return Activity
      case 'processing': return Clock
      case 'idle': return CheckCircle
      case 'error': return AlertCircle
      case 'healthy': return CheckCircle
      default: return Server
    }
  }

  const getStatusText = (status) => {
    switch (status) {
      case 'active': return 'Activo'
      case 'processing': return 'Procesando'
      case 'idle': return 'Inactivo'
      case 'error': return 'Error'
      case 'healthy': return 'Saludable'
      default: return 'Desconocido'
    }
  }

  const formatTimeSince = (timestamp) => {
    const diff = new Date() - new Date(timestamp)
    const minutes = Math.floor(diff / 60000)
    const hours = Math.floor(minutes / 60)
    const days = Math.floor(hours / 24)

    if (days > 0) return `Hace ${days}d ${hours % 24}h`
    if (hours > 0) return `Hace ${hours}h ${minutes % 60}m`
    if (minutes > 0) return `Hace ${minutes}m`
    return 'Ahora mismo'
  }

  return (
    <div>
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
          <h1 style={{ fontSize: '2rem', fontWeight: '700' }}>
            Estado del Sistema
          </h1>
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem' }}>
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
              />
              Auto-actualizar
            </label>
            <button
              onClick={loadStatus}
              className="btn btn-primary"
              disabled={loading}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <RefreshCw size={18} className={loading ? 'spin' : ''} />
              Actualizar
            </button>
          </div>
        </div>
        <p style={{ color: 'var(--text-secondary)' }}>
          Monitoreo en tiempo real de servicios y procesos en Google Cloud Platform
        </p>
      </div>

      {/* Error State */}
      {error && !loading && (
        <div className="card" style={{
          padding: '2rem',
          textAlign: 'center',
          background: 'var(--error)10',
          border: '1px solid var(--error)40'
        }}>
          <AlertCircle size={48} color="var(--error)" style={{ margin: '0 auto 1rem' }} />
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem', color: 'var(--error)' }}>
            Error al Cargar Estado
          </h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem' }}>
            {error}
          </p>
          <button
            onClick={loadStatus}
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <RefreshCw size={18} />
            Reintentar
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && !status && (
        <div style={{ textAlign: 'center', padding: '4rem' }}>
          <RefreshCw size={48} color="#d4af37" className="spin" style={{ margin: '0 auto 1rem' }} />
          <p style={{ color: 'var(--text-secondary)' }}>
            Cargando estado del sistema...
          </p>
        </div>
      )}

      {status && !error && (
        <>
          {/* Estado General */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
            <div className="card" style={{ textAlign: 'center' }}>
              <Server size={32} color="#d4af37" style={{ margin: '0 auto 1rem' }} />
              <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginBottom: '0.5rem', textTransform: 'uppercase', fontWeight: '600' }}>
                Cloud Functions
              </div>
              <div style={{ fontSize: '2rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                {status.cloudFunctions?.length || 0}
              </div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                Funciones desplegadas
              </div>
            </div>

            <div className="card" style={{ textAlign: 'center' }}>
              <Zap size={32} color="var(--success)" style={{ margin: '0 auto 1rem' }} />
              <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginBottom: '0.5rem', textTransform: 'uppercase', fontWeight: '600' }}>
                Procesos Activos
              </div>
              <div style={{ fontSize: '2rem', fontWeight: '700', color: 'var(--success)' }}>
                {status.cloudFunctions?.filter(f => f.status === 'active' || f.status === 'processing').length || 0}
              </div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                En ejecución ahora
              </div>
            </div>

            <div className="card" style={{ textAlign: 'center' }}>
              <Database size={32} color={getStatusColor(status.database?.status)} style={{ margin: '0 auto 1rem' }} />
              <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)', marginBottom: '0.5rem', textTransform: 'uppercase', fontWeight: '600' }}>
                Base de Datos
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: '700' }}>
                {getStatusText(status.database?.status)}
              </div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                {status.database?.connections || 0} conexiones activas
              </div>
            </div>
          </div>

          {/* Cloud Functions */}
          <div className="card" style={{ marginBottom: '2rem' }}>
            <h2 style={{ fontSize: '1.3rem', fontWeight: '600', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Server size={24} />
              Cloud Functions
            </h2>
            <div style={{ display: 'grid', gap: '1rem' }}>
              {status.cloudFunctions?.map((func, idx) => {
                const StatusIcon = getStatusIcon(func.status)
                const statusColor = getStatusColor(func.status)

                return (
                  <div
                    key={idx}
                    style={{
                      padding: '1.25rem',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      background: 'var(--bg-secondary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1.5rem'
                    }}
                  >
                    <div style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '12px',
                      background: `${statusColor}20`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <StatusIcon size={24} color={statusColor} />
                    </div>

                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.5rem' }}>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: '600', margin: 0 }}>
                          {func.name}
                        </h3>
                        <span style={{
                          padding: '0.25rem 0.75rem',
                          borderRadius: '20px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          background: `${statusColor}20`,
                          color: statusColor
                        }}>
                          {getStatusText(func.status)}
                        </span>
                      </div>
                      <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', margin: '0 0 0.75rem 0' }}>
                        {func.description}
                      </p>
                      <div style={{ display: 'flex', gap: '2rem', fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
                        <div>
                          <Clock size={14} style={{ display: 'inline', marginRight: '0.25rem', verticalAlign: 'middle' }} />
                          Última ejecución: {formatTimeSince(func.lastExecution)}
                        </div>
                        <div>
                          Tiempo: {func.executionTime}s
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Trabajos Activos */}
          {status.activeJobs && status.activeJobs.length > 0 && (
            <div className="card">
              <h2 style={{ fontSize: '1.3rem', fontWeight: '600', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Activity size={24} color="#f59e0b" />
                Procesos en Ejecución
              </h2>
              <div style={{ display: 'grid', gap: '1rem' }}>
                {status.activeJobs.map((job, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '1.25rem',
                      border: '1px solid #f59e0b40',
                      borderRadius: '12px',
                      background: '#f59e0b10'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '1rem' }}>
                      <div>
                        <h3 style={{ fontSize: '1.1rem', fontWeight: '600', marginBottom: '0.5rem' }}>
                          {job.name}
                        </h3>
                        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                          {job.description}
                        </p>
                      </div>
                      <span style={{
                        padding: '0.25rem 0.75rem',
                        borderRadius: '20px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        background: '#f59e0b20',
                        color: '#f59e0b'
                      }}>
                        {job.progress}%
                      </span>
                    </div>

                    {/* Barra de progreso */}
                    <div style={{
                      width: '100%',
                      height: '8px',
                      background: 'var(--bg-secondary)',
                      borderRadius: '4px',
                      overflow: 'hidden',
                      marginBottom: '0.75rem'
                    }}>
                      <div style={{
                        width: `${job.progress}%`,
                        height: '100%',
                        background: '#f59e0b',
                        transition: 'width 0.3s ease'
                      }} />
                    </div>

                    <div style={{ fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
                      Tiempo transcurrido: {job.elapsedTime} | Estimado restante: {job.estimatedRemaining}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Mensaje cuando no hay trabajos activos */}
          {(!status.activeJobs || status.activeJobs.length === 0) && (
            <div className="card" style={{ textAlign: 'center', padding: '3rem', background: 'var(--success)10', border: '1px solid var(--success)40' }}>
              <CheckCircle size={48} color="var(--success)" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>Sistema en Reposo</h3>
              <p style={{ color: 'var(--text-secondary)' }}>
                No hay procesos en ejecución en este momento
              </p>
            </div>
          )}

          {/* Timestamp */}
          <div style={{ textAlign: 'center', marginTop: '2rem', fontSize: '0.85rem', color: 'var(--text-tertiary)' }}>
            Última actualización: {new Date(status.timestamp).toLocaleString('es-ES')}
          </div>
        </>
      )}

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .spin {
          animation: spin 1s linear infinite;
        }
      `}</style>
    </div>
  )
}

export default SystemStatusDashboard
