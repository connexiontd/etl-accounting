import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, RefreshCw, Filter, Search, Tag, CheckCircle2,
  XCircle, AlertTriangle, Play, Eye, BookOpen, Zap
} from 'lucide-react'
import { ENDPOINTS } from '../../config'

// Dashboard de Clasificacion de Movimientos Bancarios
// Version: 2025-12-03-v1

// Colores por tipo de clasificacion
const TIPO_COLORS = {
  POS: { bg: '#3b82f620', color: '#3b82f6', label: 'POS' },
  TRANSFERENCIA: { bg: 'var(--success)20', color: 'var(--success)', label: 'Transferencia' },
  COMISION: { bg: 'var(--error)20', color: 'var(--error)', label: 'Comision' },
  GASTO: { bg: '#f59e0b20', color: '#f59e0b', label: 'Gasto' },
  MOV_INTERNO: { bg: '#8b5cf620', color: '#8b5cf6', label: 'Mov. Interno' },
  DESCONOCIDO: { bg: '#6b728020', color: '#6b7280', label: 'Sin clasificar' }
}

// Colores por metodo de clasificacion
const METODO_COLORS = {
  REGEX: { bg: 'var(--success)20', color: 'var(--success)', label: 'Regex' },
  KB: { bg: '#3b82f620', color: '#3b82f6', label: 'KB' },
  IA: { bg: '#8b5cf620', color: '#8b5cf6', label: 'IA' },
  MANUAL: { bg: '#f59e0b20', color: '#f59e0b', label: 'Manual' }
}

/**
 * Servicio API para clasificacion bancaria
 */
const classificationService = {
  baseUrl: ENDPOINTS.DASHBOARD_BANK_CLASSIFICATION || 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/dashboardBankClassification',

  async getData(params = {}) {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getData')
    Object.entries(params).forEach(([key, value]) => {
      if (value) url.searchParams.append(key, value)
    })
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getFilters() {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getFilters')
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getStats() {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getStats')
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getDiagnostic(id) {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getDiagnostic')
    url.searchParams.append('id', id)
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async classifyBatch(ids = null, limit = 100) {
    const url = new URL(this.baseUrl + '/classify')
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids, soloSinClasificar: !ids, limit })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async reclassify(id, tipo, subtipo) {
    const url = new URL(this.baseUrl + '/reclassify')
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, tipo, subtipo })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async learnPattern(patron, tipo, subtipo, banco) {
    const url = new URL(this.baseUrl + '/learn')
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ patron, tipo, subtipo, banco })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  }
}

/**
 * Dashboard de Clasificacion de Movimientos Bancarios
 */
const BankClassificationDashboard = () => {
  // Helper para fecha local
  const getLocalDateString = (daysOffset = 0) => {
    const now = new Date()
    now.setDate(now.getDate() + daysOffset)
    return now.toISOString().split('T')[0]
  }

  // Estados
  const [fechaInicio, setFechaInicio] = useState(getLocalDateString(-30))
  const [fechaFin, setFechaFin] = useState(getLocalDateString())
  const [filtros, setFiltros] = useState({
    banco: 'todos',
    titular: 'todos',
    tipo: 'todos',
    soloSinClasificar: false,
    soloRequiereRevision: false
  })
  const [filterOptions, setFilterOptions] = useState({ bancos: [], titulares: [], tipos: [] })

  const [data, setData] = useState(null)
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  // Estados de modales
  const [showDiagnostic, setShowDiagnostic] = useState(false)
  const [diagnosticData, setDiagnosticData] = useState(null)
  const [showReclassify, setShowReclassify] = useState(false)
  const [selectedMovimiento, setSelectedMovimiento] = useState(null)

  // Estados de clasificacion batch
  const [classifying, setClassifying] = useState(false)
  const [classifyResult, setClassifyResult] = useState(null)
  const [classifyProgress, setClassifyProgress] = useState({
    active: false,
    total: 0,
    processed: 0,
    currentBatch: 0,
    totalBatches: 0
  })

  // Cargar filtros al inicio
  useEffect(() => {
    loadFilters()
    loadStats()
  }, [])

  // Cargar datos cuando cambian las fechas
  useEffect(() => {
    if (fechaInicio && fechaFin) {
      loadData()
    }
  }, [fechaInicio, fechaFin])

  const loadFilters = async () => {
    try {
      const result = await classificationService.getFilters()
      if (result.success) {
        setFilterOptions({
          bancos: result.bancos || [],
          titulares: result.titulares || [],
          tipos: result.tipos || []
        })
      }
    } catch (err) {
      console.error('Error cargando filtros:', err)
    }
  }

  const loadStats = async () => {
    try {
      const result = await classificationService.getStats()
      if (result.success) {
        setStats(result)
      }
    } catch (err) {
      console.error('Error cargando stats:', err)
    }
  }

  const loadData = async () => {
    if (!fechaInicio || !fechaFin) return

    setLoading(true)
    setError(null)

    try {
      const result = await classificationService.getData({
        fechaInicio,
        fechaFin,
        banco: filtros.banco !== 'todos' ? filtros.banco : null,
        titular: filtros.titular !== 'todos' ? filtros.titular : null,
        tipo: filtros.tipo !== 'todos' ? filtros.tipo : null,
        soloSinClasificar: filtros.soloSinClasificar ? 'true' : null,
        soloRequiereRevision: filtros.soloRequiereRevision ? 'true' : null
      })

      if (result.success) {
        setData(result)
      } else {
        throw new Error(result.error || 'Error al cargar datos')
      }
    } catch (err) {
      console.error('Error cargando datos:', err)
      setError(err.message)
      setData(null)
    } finally {
      setLoading(false)
    }
  }

  // Clasificar pendientes con auto-ejecución batch por batch
  const handleClassifyBatch = async () => {
    setClassifying(true)
    setError(null)
    setClassifyResult(null)

    try {
      // 1. Obtener total de pendientes
      const statsResult = await classificationService.getStats()
      const totalPendientes = statsResult.clasificacion?.sinClasificar || 0

      if (totalPendientes === 0) {
        setClassifyResult({ mensaje: 'No hay movimientos pendientes de clasificar' })
        setClassifying(false)
        return
      }

      const BATCH_SIZE = 100
      const totalBatches = Math.ceil(totalPendientes / BATCH_SIZE)

      // 2. Inicializar progreso
      setClassifyProgress({
        active: true,
        total: totalPendientes,
        processed: 0,
        currentBatch: 0,
        totalBatches
      })

      let totalClasificados = 0

      // 3. Ejecutar batch por batch
      for (let batch = 1; batch <= totalBatches; batch++) {
        setClassifyProgress(prev => ({
          ...prev,
          currentBatch: batch
        }))

        const result = await classificationService.classifyBatch(null, BATCH_SIZE)
        const clasificadosEnBatch = result.clasificados || 0
        totalClasificados += clasificadosEnBatch

        setClassifyProgress(prev => ({
          ...prev,
          processed: totalClasificados
        }))

        // Si no quedan más pendientes, terminar
        if (!result.hayMasPendientes || clasificadosEnBatch === 0) {
          break
        }

        // Pequeña pausa entre batches para no saturar
        await new Promise(resolve => setTimeout(resolve, 500))
      }

      // 4. Finalizar
      setClassifyProgress(prev => ({ ...prev, active: false }))
      setClassifyResult({
        mensaje: `Clasificación completada: ${totalClasificados} movimientos procesados`
      })

      // Recargar datos
      loadData()
      loadStats()

    } catch (err) {
      setError(err.message)
      setClassifyProgress(prev => ({ ...prev, active: false }))
    } finally {
      setClassifying(false)
    }
  }

  // Ver diagnostico
  const handleViewDiagnostic = async (movimiento) => {
    setSelectedMovimiento(movimiento)
    setDiagnosticData(null)
    setShowDiagnostic(true)

    try {
      const result = await classificationService.getDiagnostic(movimiento.id)
      if (result.success) {
        setDiagnosticData(result)
      }
    } catch (err) {
      console.error('Error obteniendo diagnostico:', err)
    }
  }

  // Reclasificar
  const handleReclassify = async (id, tipo, subtipo) => {
    try {
      await classificationService.reclassify(id, tipo, subtipo)
      setShowReclassify(false)
      loadData()
      loadStats()
    } catch (err) {
      setError(err.message)
    }
  }

  // Formatear moneda (con signo)
  const formatCurrency = (amount) => {
    if (amount === null || amount === undefined) return '-'
    const abs = Math.abs(amount)
    const formatted = abs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return amount < 0 ? `-Bs ${formatted}` : `Bs ${formatted}`
  }

  // Badge de tipo
  const TipoBadge = ({ tipo }) => {
    const style = TIPO_COLORS[tipo] || TIPO_COLORS.DESCONOCIDO
    return (
      <span style={{
        padding: '0.25rem 0.5rem',
        borderRadius: '4px',
        fontSize: '0.75rem',
        fontWeight: '500',
        background: style.bg,
        color: style.color
      }}>
        {style.label}
      </span>
    )
  }

  // Badge de metodo
  const MetodoBadge = ({ metodo }) => {
    const style = METODO_COLORS[metodo] || { bg: '#6b728020', color: '#6b7280', label: metodo || '-' }
    return (
      <span style={{
        padding: '0.125rem 0.375rem',
        borderRadius: '3px',
        fontSize: '0.65rem',
        fontWeight: '500',
        background: style.bg,
        color: style.color
      }}>
        {style.label}
      </span>
    )
  }

  return (
    <div className="bank-classification-dashboard">
      {/* Header */}
      <div style={{ marginBottom: '2rem' }}>
        <Link
          to="/dashboards"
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
          Volver a Dashboards
        </Link>

        <h1 style={{
          fontSize: '2rem',
          fontWeight: '700',
          background: 'linear-gradient(135deg, #8b5cf6 0%, #a78bfa 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem'
        }}>
          <Tag size={32} color="#8b5cf6" />
          Clasificacion de Movimientos Bancarios
        </h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Visualiza y clasifica movimientos bancarios con IA
        </p>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '1rem',
          marginBottom: '2rem'
        }}>
          <StatCard
            label="Total"
            value={stats.clasificacion?.total || 0}
            color="#3b82f6"
          />
          <StatCard
            label="Clasificados"
            value={stats.clasificacion?.total - stats.clasificacion?.sinClasificar || 0}
            color="var(--success)"
          />
          <StatCard
            label="Sin Clasificar"
            value={stats.clasificacion?.sinClasificar || 0}
            color="var(--error)"
          />
          <StatCard
            label="Requiere Revision"
            value={stats.clasificacion?.requiereRevision || 0}
            color="#f59e0b"
          />
          <StatCard
            label="Patrones KB"
            value={stats.knowledgeBase?.patronesActivos || 0}
            color="#8b5cf6"
          />
        </div>
      )}

      {/* Controles */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem'
        }}>
          {/* Fecha Inicio */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '500', color: 'var(--text-primary)' }}>
              Fecha Inicio
            </label>
            <input
              type="date"
              value={fechaInicio}
              onChange={(e) => setFechaInicio(e.target.value)}
              max={fechaFin}
              disabled={loading}
              style={{
                width: '100%',
                padding: '0.75rem',
                border: '2px solid var(--border-color)',
                borderRadius: '8px',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)'
              }}
            />
          </div>

          {/* Fecha Fin */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '500', color: 'var(--text-primary)' }}>
              Fecha Fin
            </label>
            <input
              type="date"
              value={fechaFin}
              onChange={(e) => setFechaFin(e.target.value)}
              min={fechaInicio}
              disabled={loading}
              style={{
                width: '100%',
                padding: '0.75rem',
                border: '2px solid var(--border-color)',
                borderRadius: '8px',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)'
              }}
            />
          </div>

          {/* Banco */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '500', color: 'var(--text-primary)' }}>
              Banco
            </label>
            <select
              value={filtros.banco}
              onChange={(e) => setFiltros({ ...filtros, banco: e.target.value })}
              disabled={loading}
              style={{
                width: '100%',
                padding: '0.75rem',
                border: '2px solid var(--border-color)',
                borderRadius: '8px',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)'
              }}
            >
              <option value="todos">Todos los bancos</option>
              {filterOptions.bancos.map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </div>

          {/* Tipo */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '500', color: 'var(--text-primary)' }}>
              Tipo
            </label>
            <select
              value={filtros.tipo}
              onChange={(e) => setFiltros({ ...filtros, tipo: e.target.value })}
              disabled={loading}
              style={{
                width: '100%',
                padding: '0.75rem',
                border: '2px solid var(--border-color)',
                borderRadius: '8px',
                background: 'var(--bg-secondary)',
                color: 'var(--text-primary)'
              }}
            >
              <option value="todos">Todos los tipos</option>
              {filterOptions.tipos.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Checkboxes */}
        <div style={{ display: 'flex', gap: '2rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={filtros.soloSinClasificar}
              onChange={(e) => setFiltros({ ...filtros, soloSinClasificar: e.target.checked })}
            />
            Solo sin clasificar
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={filtros.soloRequiereRevision}
              onChange={(e) => setFiltros({ ...filtros, soloRequiereRevision: e.target.checked })}
            />
            Solo requiere revision
          </label>
        </div>

        {/* Botones y Barra de Progreso */}
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            onClick={handleClassifyBatch}
            disabled={classifying || loading}
            className="btn btn-primary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.875rem 1.5rem'
            }}
          >
            {classifying ? (
              <>
                <span className="spin" style={{ width: '16px', height: '16px', border: '2px solid rgba(255,255,255,0.3)', borderTop: '2px solid white', borderRadius: '50%' }}></span>
                Clasificando...
              </>
            ) : (
              <>
                <Zap size={18} />
                Clasificar Pendientes
              </>
            )}
          </button>

          {/* Barra de progreso de clasificación */}
          {classifyProgress.active && (
            <div style={{
              flex: 1,
              minWidth: '200px',
              maxWidth: '400px'
            }}>
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                marginBottom: '0.25rem'
              }}>
                <span>Batch {classifyProgress.currentBatch}/{classifyProgress.totalBatches}</span>
                <span>{classifyProgress.processed}/{classifyProgress.total}</span>
              </div>
              <div style={{
                height: '8px',
                background: 'var(--bg-tertiary)',
                borderRadius: '4px',
                overflow: 'hidden'
              }}>
                <div style={{
                  height: '100%',
                  width: `${(classifyProgress.processed / classifyProgress.total) * 100}%`,
                  background: 'linear-gradient(90deg, #d4af37, #f4d799)',
                  borderRadius: '4px',
                  transition: 'width 0.3s ease'
                }} />
              </div>
              <div style={{
                textAlign: 'center',
                fontSize: '0.7rem',
                color: 'var(--text-tertiary)',
                marginTop: '0.25rem'
              }}>
                {Math.round((classifyProgress.processed / classifyProgress.total) * 100)}% completado
              </div>
            </div>
          )}

          <button
            onClick={loadData}
            disabled={loading}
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
            Recargar
          </button>
        </div>
      </div>

      {/* Resultado clasificacion */}
      {classifyResult && (
        <div className="card" style={{
          marginBottom: '2rem',
          background: classifyResult.success ? 'var(--success)20' : 'var(--error)20',
          border: `2px solid ${classifyResult.success ? 'var(--success)' : 'var(--error)'}`
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            {classifyResult.success ? (
              <CheckCircle2 size={24} color="var(--success)" />
            ) : (
              <XCircle size={24} color="var(--error)" />
            )}
            <div>
              <h3 style={{ color: classifyResult.success ? 'var(--success)' : 'var(--error)', marginBottom: '0.25rem' }}>
                {classifyResult.success ? `${classifyResult.clasificados} movimientos clasificados` : 'Error'}
              </h3>
              <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.9rem' }}>
                {classifyResult.success
                  ? 'Los movimientos han sido clasificados automaticamente'
                  : classifyResult.error}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="card" style={{
          background: 'var(--error)20',
          border: '2px solid var(--error)',
          marginBottom: '2rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <AlertTriangle size={24} color="var(--error)" />
            <p style={{ color: 'var(--error)', margin: 0 }}>{error}</p>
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
          <p style={{ color: 'var(--text-secondary)' }}>Cargando movimientos...</p>
        </div>
      )}

      {/* Tabla de movimientos */}
      {!loading && data && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
            <h2 style={{ fontSize: '1.2rem', color: 'var(--text-primary)' }}>
              Movimientos ({data.total || 0})
            </h2>
            {data.stats && (
              <div style={{ display: 'flex', gap: '1rem', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--success)' }}>POS: {data.stats.porTipo?.POS || 0}</span>
                <span style={{ color: '#3b82f6' }}>Transferencia: {data.stats.porTipo?.TRANSFERENCIA || 0}</span>
                <span style={{ color: 'var(--error)' }}>Comision: {data.stats.porTipo?.COMISION || 0}</span>
              </div>
            )}
          </div>

          {data.data && data.data.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '900px' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid var(--border-color)' }}>
                    <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Fecha</th>
                    <th style={{ textAlign: 'left', padding: '0.75rem', color: 'var(--text-secondary)' }}>Descripcion</th>
                    <th style={{ textAlign: 'right', padding: '0.75rem', color: 'var(--text-secondary)' }}>Monto</th>
                    <th style={{ textAlign: 'center', padding: '0.75rem', color: 'var(--text-secondary)' }}>Tipo</th>
                    <th style={{ textAlign: 'center', padding: '0.75rem', color: 'var(--text-secondary)' }}>Metodo</th>
                    <th style={{ textAlign: 'center', padding: '0.75rem', color: 'var(--text-secondary)' }}>Confianza</th>
                    <th style={{ textAlign: 'center', padding: '0.75rem', color: 'var(--text-secondary)' }}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((mov, idx) => (
                    <tr
                      key={mov.id || idx}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        background: mov.requiere_revision ? '#f59e0b10' : 'transparent'
                      }}
                    >
                      <td style={{ padding: '0.75rem', whiteSpace: 'nowrap' }}>{mov.fecha}</td>
                      <td style={{ padding: '0.75rem', maxWidth: '300px' }}>
                        <div style={{ fontSize: '0.9rem' }}>{mov.descripcion?.substring(0, 50)}{mov.descripcion?.length > 50 ? '...' : ''}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>{mov.banco_display || mov.banco_detectado || mov.banco || 'Sin banco'}</div>
                      </td>
                      <td style={{
                        padding: '0.75rem',
                        textAlign: 'right',
                        fontWeight: '500',
                        color: mov.monto_bs < 0 ? 'var(--error)' : 'var(--success)'
                      }}>
                        {formatCurrency(mov.monto_bs)}
                        {mov.tipo_mov && (
                          <div style={{ fontSize: '0.65rem', color: 'var(--text-tertiary)' }}>
                            {mov.tipo_mov}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                        <TipoBadge tipo={mov.clasificacion?.tipo || 'DESCONOCIDO'} />
                      </td>
                      <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                        {mov.clasificacion?.metodo && <MetodoBadge metodo={mov.clasificacion.metodo} />}
                      </td>
                      <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                        {mov.clasificacion?.confianza && (
                          <span style={{
                            color: mov.clasificacion.confianza >= 0.9 ? 'var(--success)' :
                                   mov.clasificacion.confianza >= 0.7 ? '#f59e0b' : 'var(--error)'
                          }}>
                            {(mov.clasificacion.confianza * 100).toFixed(0)}%
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem', textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                          <button
                            onClick={() => handleViewDiagnostic(mov)}
                            title="Ver diagnostico"
                            style={{
                              padding: '0.25rem 0.5rem',
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-color)',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              color: 'var(--text-primary)'
                            }}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            onClick={() => {
                              setSelectedMovimiento(mov)
                              setShowReclassify(true)
                            }}
                            title="Reclasificar"
                            style={{
                              padding: '0.25rem 0.5rem',
                              background: 'var(--bg-secondary)',
                              border: '1px solid var(--border-color)',
                              borderRadius: '4px',
                              cursor: 'pointer',
                              color: 'var(--text-primary)'
                            }}
                          >
                            <Tag size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '2rem' }}>
              No hay movimientos para mostrar
            </p>
          )}
        </div>
      )}

      {/* Modal Diagnostico */}
      {showDiagnostic && (
        <Modal onClose={() => setShowDiagnostic(false)} title="Diagnostico de Clasificacion">
          {diagnosticData ? (
            <div>
              <h4 style={{ marginBottom: '1rem' }}>Descripcion:</h4>
              <p style={{ fontFamily: 'monospace', background: 'var(--bg-secondary)', padding: '1rem', borderRadius: '8px' }}>
                {diagnosticData.movimiento?.descripcion}
              </p>

              <h4 style={{ marginTop: '1.5rem', marginBottom: '1rem' }}>Patrones Regex:</h4>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                {diagnosticData.diagnostico?.regex?.patrones && Object.entries(diagnosticData.diagnostico.regex.patrones).map(([pattern, match]) => (
                  <span key={pattern} style={{
                    padding: '0.25rem 0.5rem',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    background: match ? 'var(--success)20' : 'var(--error)20',
                    color: match ? 'var(--success)' : 'var(--error)'
                  }}>
                    {pattern}: {match ? 'SI' : 'NO'}
                  </span>
                ))}
              </div>

              <h4 style={{ marginTop: '1.5rem', marginBottom: '1rem' }}>Knowledge Base:</h4>
              <p>
                {diagnosticData.diagnostico?.knowledgeBase?.encontrado
                  ? `Patron similar: ${diagnosticData.diagnostico.knowledgeBase.patron} (${(diagnosticData.diagnostico.knowledgeBase.similitud * 100).toFixed(0)}%)`
                  : 'No se encontro patron similar'}
              </p>

              <h4 style={{ marginTop: '1.5rem', marginBottom: '1rem' }}>Recomendacion:</h4>
              <p style={{ color: 'var(--text-secondary)' }}>
                {diagnosticData.diagnostico?.recomendacion}
              </p>
            </div>
          ) : (
            <p>Cargando diagnostico...</p>
          )}
        </Modal>
      )}

      {/* Modal Reclasificar */}
      {showReclassify && selectedMovimiento && (
        <Modal onClose={() => setShowReclassify(false)} title="Reclasificar Movimiento">
          <ReclassifyForm
            movimiento={selectedMovimiento}
            onSubmit={handleReclassify}
            onCancel={() => setShowReclassify(false)}
          />
        </Modal>
      )}
    </div>
  )
}

// Componente StatCard
const StatCard = ({ label, value, color }) => (
  <div style={{
    padding: '1rem',
    background: 'var(--bg-secondary)',
    borderRadius: '12px',
    border: '1px solid var(--border-color)'
  }}>
    <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>{label}</div>
    <div style={{ fontSize: '1.5rem', fontWeight: '700', color }}>{value.toLocaleString()}</div>
  </div>
)

// Componente Modal
const Modal = ({ children, onClose, title }) => (
  <div style={{
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0,0,0,0.5)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000
  }}>
    <div style={{
      background: 'var(--bg-primary)',
      borderRadius: '16px',
      padding: '2rem',
      maxWidth: '600px',
      width: '90%',
      maxHeight: '80vh',
      overflowY: 'auto',
      border: '2px solid var(--border-color)'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>{title}</h3>
        <button
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            fontSize: '1.5rem',
            cursor: 'pointer',
            color: 'var(--text-secondary)'
          }}
        >
          &times;
        </button>
      </div>
      {children}
    </div>
  </div>
)

// Formulario de reclasificacion
const ReclassifyForm = ({ movimiento, onSubmit, onCancel }) => {
  const [tipo, setTipo] = useState(movimiento.clasificacion?.tipo || 'POS')
  const [subtipo, setSubtipo] = useState(movimiento.clasificacion?.subtipo || '')

  const tipos = ['POS', 'TRANSFERENCIA', 'COMISION', 'GASTO', 'MOV_INTERNO', 'DESCONOCIDO']
  const subtipos = {
    POS: ['TDC', 'TDB', 'TMD'],
    TRANSFERENCIA: ['ENVIADA', 'RECIBIDA', 'PAGO_MOVIL'],
    COMISION: ['POS', 'BANCARIA', 'IGTF'],
    GASTO: ['SERVICIO', 'IMPUESTO', 'OTRO'],
    MOV_INTERNO: [],
    DESCONOCIDO: []
  }

  return (
    <div>
      <p style={{ marginBottom: '1.5rem', color: 'var(--text-secondary)' }}>
        <strong>Descripcion:</strong> {movimiento.descripcion?.substring(0, 60)}...
      </p>

      <div style={{ marginBottom: '1.5rem' }}>
        <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '500' }}>Tipo:</label>
        <select
          value={tipo}
          onChange={(e) => {
            setTipo(e.target.value)
            setSubtipo('')
          }}
          style={{
            width: '100%',
            padding: '0.75rem',
            border: '2px solid var(--border-color)',
            borderRadius: '8px',
            background: 'var(--bg-secondary)',
            color: 'var(--text-primary)'
          }}
        >
          {tipos.map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      {subtipos[tipo]?.length > 0 && (
        <div style={{ marginBottom: '1.5rem' }}>
          <label style={{ display: 'block', marginBottom: '0.5rem', fontWeight: '500' }}>Subtipo:</label>
          <select
            value={subtipo}
            onChange={(e) => setSubtipo(e.target.value)}
            style={{
              width: '100%',
              padding: '0.75rem',
              border: '2px solid var(--border-color)',
              borderRadius: '8px',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)'
            }}
          >
            <option value="">Seleccionar...</option>
            {subtipos[tipo].map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      )}

      <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
        <button
          onClick={onCancel}
          style={{
            padding: '0.75rem 1.5rem',
            background: 'var(--bg-secondary)',
            border: '2px solid var(--border-color)',
            borderRadius: '8px',
            cursor: 'pointer',
            color: 'var(--text-primary)'
          }}
        >
          Cancelar
        </button>
        <button
          onClick={() => onSubmit(movimiento.id, tipo, subtipo)}
          className="btn btn-primary"
          style={{ padding: '0.75rem 1.5rem' }}
        >
          Guardar y Aprender
        </button>
      </div>
    </div>
  )
}

export default BankClassificationDashboard
