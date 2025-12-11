import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, RefreshCw, Filter, Search, Database, Edit2,
  Trash2, Save, X, CheckCircle2, AlertTriangle, ChevronLeft,
  ChevronRight, FileText, CreditCard, Receipt, Banknote, Folder, Building2
} from 'lucide-react'
import { ENDPOINTS } from '../../config'
import { dashboardStatsService } from '../../services/dashboardService'

// Dashboard de Gestion de Datos Cargados
// Version: 2025-12-03-v2 - Fixed theme support

// Iconos por coleccion
const COLLECTION_ICONS = {
  banco: Banknote,
  venta: Receipt,
  pos: CreditCard,
  transacciones: FileText
}

// Colores por coleccion
const COLLECTION_COLORS = {
  banco: { bg: '#3b82f620', color: '#3b82f6', label: 'Banco' },
  venta: { bg: '#22c55e20', color: 'var(--success)', label: 'Ventas' },
  pos: { bg: '#f59e0b20', color: '#f59e0b', label: 'POS' },
  transacciones: { bg: '#8b5cf620', color: '#8b5cf6', label: 'Transacciones' }
}

/**
 * Servicio API para gestion de datos
 */
const dataManagerService = {
  baseUrl: ENDPOINTS.DASHBOARD_DATA_MANAGER || 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/dashboardDataManager',

  async getStats() {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getStats')
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getData(params = {}) {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getData')
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.append(key, value)
      }
    })
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getFilters(collection) {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getFilters')
    url.searchParams.append('collection', collection)
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async updateDocument(collection, id, updates) {
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update', collection, id, updates })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async deleteDocument(collection, id) {
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete', collection, id })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async bulkDelete(collection, ids) {
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulkDelete', collection, ids })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async bulkUpdate(collection, ids, updates) {
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'bulkUpdate', collection, ids, updates })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getLotes(collection) {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getLotes')
    url.searchParams.append('collection', collection)
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async updateLote(collection, source_file, newOrg) {
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'updateLote', collection, source_file, newOrg })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getRecordsByFile(collection, source_file, source_page = null) {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getRecordsByFile')
    url.searchParams.append('collection', collection)
    url.searchParams.append('source_file', source_file)
    if (source_page !== null) {
      url.searchParams.append('source_page', source_page)
    }
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  }
}

/**
 * Componente principal del Dashboard de Gestion de Datos
 */
export default function DataManagerDashboard() {
  // Estados principales
  const [stats, setStats] = useState(null)
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Filtros
  const [collection, setCollection] = useState('banco')
  const [filters, setFilters] = useState({
    fechaDesde: '',
    fechaHasta: '',
    empresa: 'todos',
    tipo: 'todos',
    busqueda: ''
  })
  const [availableFilters, setAvailableFilters] = useState({ empresas: [], tipos: [] })

  // Paginacion
  const [page, setPage] = useState(0)
  const [limit] = useState(25)
  const [total, setTotal] = useState(0)

  // Edicion
  const [editingId, setEditingId] = useState(null)
  const [editValues, setEditValues] = useState({})
  const [selectedIds, setSelectedIds] = useState([])
  const [bulkEditMode, setBulkEditMode] = useState(false)
  const [bulkEditValues, setBulkEditValues] = useState({})

  // Modal de confirmacion
  const [deleteConfirm, setDeleteConfirm] = useState(null)

  // Vista: 'datos' o 'archivos'
  const [activeView, setActiveView] = useState('datos')

  // Gestion de archivos (trazabilidad)
  const [archivos, setArchivos] = useState([])
  const [archivosLoading, setArchivosLoading] = useState(false)
  const [editArchivoModal, setEditArchivoModal] = useState(null)
  const [newOrgForArchivo, setNewOrgForArchivo] = useState('')
  const [empresasConfig, setEmpresasConfig] = useState([])
  const [expandedArchivo, setExpandedArchivo] = useState(null)
  const [archivoRecords, setArchivoRecords] = useState([])
  const [archivoRecordsLoading, setArchivoRecordsLoading] = useState(false)

  // Cargar stats iniciales
  useEffect(() => {
    loadStats()
  }, [])

  // Cargar datos cuando cambie collection, filtros o pagina
  useEffect(() => {
    loadData()
    loadFilters()
  }, [collection, page])

  const loadStats = async () => {
    try {
      const result = await dataManagerService.getStats()
      if (result.success) {
        setStats(result.stats)
        // Track dashboard execution
        dashboardStatsService.recordExecution('data-manager')
      }
    } catch (err) {
      console.error('Error cargando stats:', err)
    }
  }

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await dataManagerService.getData({
        collection,
        limit,
        offset: page * limit,
        ...filters
      })
      if (result.success) {
        setData(result.data)
        setTotal(result.total)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const loadFilters = async () => {
    try {
      const result = await dataManagerService.getFilters(collection)
      if (result.success) {
        setAvailableFilters(result.filters)
      }
    } catch (err) {
      console.error('Error cargando filtros:', err)
    }
  }

  const handleSearch = () => {
    setPage(0)
    loadData()
  }

  // Cargar archivos
  const loadArchivos = async () => {
    setArchivosLoading(true)
    try {
      const result = await dataManagerService.getLotes(collection)
      if (result.success) {
        setArchivos(result.archivos || [])
        setEmpresasConfig(result.empresas || [])
      }
    } catch (err) {
      console.error('Error cargando archivos:', err)
    } finally {
      setArchivosLoading(false)
    }
  }

  // Cambiar a vista de archivos
  const switchToArchivos = () => {
    setActiveView('archivos')
    loadArchivos()
  }

  // Abrir modal para editar archivo
  const openEditArchivoModal = (archivo) => {
    setEditArchivoModal(archivo)
    setNewOrgForArchivo(archivo.org)
  }

  // Ejecutar cambio de empresa del archivo
  const executeUpdateArchivo = async () => {
    if (!editArchivoModal || !newOrgForArchivo) return

    try {
      const result = await dataManagerService.updateLote(collection, editArchivoModal.source_file, newOrgForArchivo)
      if (result.success) {
        alert(`Archivo actualizado: ${result.count} registros cambiados a "${newOrgForArchivo}"`)
        setEditArchivoModal(null)
        loadArchivos()
        loadStats()
      }
    } catch (err) {
      alert('Error actualizando archivo: ' + err.message)
    }
  }

  // Expandir archivo para ver registros
  const toggleExpandArchivo = async (archivo) => {
    if (expandedArchivo === archivo.source_file) {
      setExpandedArchivo(null)
      setArchivoRecords([])
    } else {
      setExpandedArchivo(archivo.source_file)
      setArchivoRecordsLoading(true)
      try {
        const result = await dataManagerService.getRecordsByFile(collection, archivo.source_file)
        if (result.success) {
          setArchivoRecords(result.registros || [])
        }
      } catch (err) {
        console.error('Error cargando registros:', err)
      } finally {
        setArchivoRecordsLoading(false)
      }
    }
  }

  // Edicion individual
  const startEdit = (item) => {
    setEditingId(item.id)
    setEditValues({
      org: item.org || '',
      tipo_doc: item.tipo_doc || item.tipo || '',
      descripcion: item.descripcion || '',
      banco: item.banco || '',
      tienda: item.tienda || ''
    })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditValues({})
  }

  const saveEdit = async () => {
    try {
      const result = await dataManagerService.updateDocument(collection, editingId, editValues)
      if (result.success) {
        setEditingId(null)
        loadData()
      }
    } catch (err) {
      alert('Error guardando: ' + err.message)
    }
  }

  // Eliminacion
  const confirmDelete = (item) => {
    setDeleteConfirm({ type: 'single', id: item.id, item })
  }

  const executeDelete = async () => {
    if (!deleteConfirm) return

    try {
      if (deleteConfirm.type === 'single') {
        await dataManagerService.deleteDocument(collection, deleteConfirm.id)
      } else if (deleteConfirm.type === 'bulk') {
        await dataManagerService.bulkDelete(collection, selectedIds)
        setSelectedIds([])
      }
      setDeleteConfirm(null)
      loadData()
      loadStats()
    } catch (err) {
      alert('Error eliminando: ' + err.message)
    }
  }

  // Seleccion multiple
  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === data.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(data.map(d => d.id))
    }
  }

  // Edicion masiva
  const startBulkEdit = () => {
    setBulkEditMode(true)
    setBulkEditValues({ org: '', tipo_doc: '' })
  }

  const executeBulkEdit = async () => {
    const updates = {}
    if (bulkEditValues.org) updates.org = bulkEditValues.org
    if (bulkEditValues.tipo_doc) updates.tipo_doc = bulkEditValues.tipo_doc

    if (Object.keys(updates).length === 0) {
      alert('Selecciona al menos un campo para actualizar')
      return
    }

    try {
      await dataManagerService.bulkUpdate(collection, selectedIds, updates)
      setBulkEditMode(false)
      setSelectedIds([])
      loadData()
    } catch (err) {
      alert('Error actualizando: ' + err.message)
    }
  }

  // Formatear monto
  const formatMonto = (value) => {
    const num = parseFloat(value) || 0
    return num.toLocaleString('es-VE', { minimumFractionDigits: 2 })
  }

  // Formatear fecha
  const formatFecha = (fecha) => {
    if (!fecha) return '-'
    return fecha.split('T')[0]
  }

  return (
    <div style={{ padding: '24px', maxWidth: '1600px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '24px' }}>
        <Link to="/dashboards" style={{ color: 'var(--accent-primary)', textDecoration: 'none' }}>
          <ArrowLeft size={24} />
        </Link>
        <div>
          <h1 style={{ margin: 0, fontSize: '24px', color: 'var(--text-primary)' }}>
            Gestor de Datos
          </h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-tertiary)', fontSize: '14px' }}>
            Auditar, editar y eliminar registros cargados
          </p>
        </div>
        <button
          onClick={() => { loadStats(); activeView === 'datos' ? loadData() : loadArchivos(); }}
          style={{
            marginLeft: 'auto',
            padding: '8px 16px',
            background: 'transparent',
            border: '1px solid var(--accent-primary)',
            color: 'var(--accent-primary)',
            borderRadius: '6px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <RefreshCw size={16} />
          Actualizar
        </button>
      </div>

      {/* Tabs: Datos / Lotes */}
      <div style={{
        display: 'flex',
        gap: '8px',
        marginBottom: '16px',
        borderBottom: '1px solid var(--border-color)',
        paddingBottom: '8px'
      }}>
        <button
          onClick={() => setActiveView('datos')}
          style={{
            padding: '8px 16px',
            background: activeView === 'datos' ? 'var(--accent-primary)' : 'transparent',
            border: '1px solid var(--border-color)',
            color: activeView === 'datos' ? 'var(--text-inverted)' : 'var(--text-secondary)',
            borderRadius: '6px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: activeView === 'datos' ? '600' : '400'
          }}
        >
          <Database size={16} />
          Ver Registros
        </button>
        <button
          onClick={switchToArchivos}
          style={{
            padding: '8px 16px',
            background: activeView === 'archivos' ? 'var(--accent-primary)' : 'transparent',
            border: '1px solid var(--border-color)',
            color: activeView === 'archivos' ? 'var(--text-inverted)' : 'var(--text-secondary)',
            borderRadius: '6px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: activeView === 'archivos' ? '600' : '400'
          }}
        >
          <Folder size={16} />
          Gestionar Archivos
        </button>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '16px',
          marginBottom: '24px'
        }}>
          {Object.entries(COLLECTION_COLORS).map(([key, config]) => {
            const Icon = COLLECTION_ICONS[key]
            const count = stats.collections?.[key] || 0
            return (
              <div
                key={key}
                onClick={() => setCollection(key)}
                style={{
                  background: collection === key ? config.bg : 'var(--bg-secondary)',
                  border: `1px solid ${collection === key ? config.color : 'var(--border-color)'}`,
                  borderRadius: '8px',
                  padding: '16px',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <Icon size={24} style={{ color: config.color }} />
                  <div>
                    <div style={{ fontSize: '24px', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                      {count.toLocaleString()}
                    </div>
                    <div style={{ fontSize: '14px', color: 'var(--text-tertiary)' }}>
                      {config.label}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
          <div style={{
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: '8px',
            padding: '16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <Database size={24} style={{ color: 'var(--accent-primary)' }} />
              <div>
                <div style={{ fontSize: '24px', fontWeight: 'bold', color: 'var(--text-primary)' }}>
                  {stats.total?.toLocaleString() || 0}
                </div>
                <div style={{ fontSize: '14px', color: 'var(--text-tertiary)' }}>
                  Total Registros
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========== VISTA DE DATOS ========== */}
      {activeView === 'datos' && (
        <>
      {/* Filtros */}
      <div style={{
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        borderRadius: '8px',
        padding: '16px',
        marginBottom: '24px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
          <Filter size={18} style={{ color: 'var(--accent-primary)' }} />
          <span style={{ color: 'var(--text-primary)', fontWeight: '500' }}>Filtros</span>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '12px'
        }}>
          {/* Fecha desde */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
              Desde
            </label>
            <input
              type="date"
              value={filters.fechaDesde}
              onChange={e => setFilters(f => ({ ...f, fechaDesde: e.target.value }))}
              style={{
                width: '100%',
                padding: '8px',
                background: 'var(--table-header-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: '4px',
                color: 'var(--text-primary)',
                fontSize: '14px'
              }}
            />
          </div>

          {/* Fecha hasta */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
              Hasta
            </label>
            <input
              type="date"
              value={filters.fechaHasta}
              onChange={e => setFilters(f => ({ ...f, fechaHasta: e.target.value }))}
              style={{
                width: '100%',
                padding: '8px',
                background: 'var(--table-header-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: '4px',
                color: 'var(--text-primary)',
                fontSize: '14px'
              }}
            />
          </div>

          {/* Empresa */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
              Empresa
            </label>
            <select
              value={filters.empresa}
              onChange={e => setFilters(f => ({ ...f, empresa: e.target.value }))}
              style={{
                width: '100%',
                padding: '8px',
                background: 'var(--table-header-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: '4px',
                color: 'var(--text-primary)',
                fontSize: '14px'
              }}
            >
              <option value="todos">Todas</option>
              {availableFilters.empresas.map(e => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </div>

          {/* Tipo */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
              Tipo Documento
            </label>
            <select
              value={filters.tipo}
              onChange={e => setFilters(f => ({ ...f, tipo: e.target.value }))}
              style={{
                width: '100%',
                padding: '8px',
                background: 'var(--table-header-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: '4px',
                color: 'var(--text-primary)',
                fontSize: '14px'
              }}
            >
              <option value="todos">Todos</option>
              {availableFilters.tipos.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          {/* Busqueda */}
          <div style={{ gridColumn: 'span 2' }}>
            <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
              Buscar
            </label>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                type="text"
                value={filters.busqueda}
                onChange={e => setFilters(f => ({ ...f, busqueda: e.target.value }))}
                placeholder="Descripcion, referencia, beneficiario..."
                style={{
                  flex: 1,
                  padding: '8px',
                  background: 'var(--table-header-bg)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '4px',
                  color: 'var(--text-primary)',
                  fontSize: '14px'
                }}
              />
              <button
                onClick={handleSearch}
                style={{
                  padding: '8px 16px',
                  background: 'var(--accent-primary)',
                  border: 'none',
                  borderRadius: '4px',
                  color: 'var(--text-inverted)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Search size={16} />
                Buscar
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Acciones masivas */}
      {selectedIds.length > 0 && (
        <div style={{
          background: '#3b82f620',
          border: '1px solid #3b82f6',
          borderRadius: '8px',
          padding: '12px 16px',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '16px'
        }}>
          <CheckCircle2 size={20} style={{ color: '#3b82f6' }} />
          <span style={{ color: 'var(--text-primary)' }}>
            {selectedIds.length} registro(s) seleccionado(s)
          </span>
          <div style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            {bulkEditMode ? (
              <>
                <select
                  value={bulkEditValues.org}
                  onChange={e => setBulkEditValues(v => ({ ...v, org: e.target.value }))}
                  style={{
                    padding: '6px 12px',
                    background: 'var(--table-header-bg)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                    fontSize: '13px'
                  }}
                >
                  <option value="">-- Empresa --</option>
                  {availableFilters.empresas.map(e => (
                    <option key={e} value={e}>{e}</option>
                  ))}
                </select>
                <select
                  value={bulkEditValues.tipo_doc}
                  onChange={e => setBulkEditValues(v => ({ ...v, tipo_doc: e.target.value }))}
                  style={{
                    padding: '6px 12px',
                    background: 'var(--table-header-bg)',
                    border: '1px solid var(--border-color)',
                    borderRadius: '4px',
                    color: 'var(--text-primary)',
                    fontSize: '13px'
                  }}
                >
                  <option value="">-- Tipo Doc --</option>
                  {availableFilters.tipos.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <button
                  onClick={executeBulkEdit}
                  style={{
                    padding: '6px 12px',
                    background: 'var(--success)',
                    border: 'none',
                    borderRadius: '4px',
                    color: 'white',
                    cursor: 'pointer',
                    fontSize: '13px'
                  }}
                >
                  Aplicar
                </button>
                <button
                  onClick={() => setBulkEditMode(false)}
                  style={{
                    padding: '6px 12px',
                    background: 'transparent',
                    border: '1px solid #6b7280',
                    borderRadius: '4px',
                    color: 'var(--text-tertiary)',
                    cursor: 'pointer',
                    fontSize: '13px'
                  }}
                >
                  Cancelar
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={startBulkEdit}
                  style={{
                    padding: '6px 12px',
                    background: 'transparent',
                    border: '1px solid #3b82f6',
                    borderRadius: '4px',
                    color: '#3b82f6',
                    cursor: 'pointer',
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <Edit2 size={14} />
                  Editar
                </button>
                <button
                  onClick={() => setDeleteConfirm({ type: 'bulk' })}
                  style={{
                    padding: '6px 12px',
                    background: 'transparent',
                    border: '1px solid #b91c1c',
                    borderRadius: '4px',
                    color: 'var(--error)',
                    cursor: 'pointer',
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <Trash2 size={14} />
                  Eliminar
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tabla de datos */}
      <div style={{
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        borderRadius: '8px',
        overflow: 'hidden'
      }}>
        {loading ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
            Cargando datos...
          </div>
        ) : error ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--error)' }}>
            Error: {error}
          </div>
        ) : data.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
            No hay datos que mostrar
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--table-header-bg)' }}>
                  <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    <input
                      type="checkbox"
                      checked={selectedIds.length === data.length && data.length > 0}
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    Fecha
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    Descripcion
                  </th>
                  <th style={{ padding: '12px', textAlign: 'right', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    Monto
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    Empresa
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    Tipo Doc
                  </th>
                  <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    Referencia
                  </th>
                  <th style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                    Acciones
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.map(item => (
                  <tr
                    key={item.id}
                    style={{
                      borderBottom: '1px solid var(--border-color)',
                      background: selectedIds.includes(item.id) ? '#3b82f610' : 'transparent'
                    }}
                  >
                    <td style={{ padding: '12px' }}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelect(item.id)}
                      />
                    </td>
                    <td style={{ padding: '12px', color: 'var(--text-primary)', fontSize: '13px' }}>
                      {formatFecha(item.fecha)}
                    </td>
                    <td style={{ padding: '12px', color: 'var(--text-primary)', fontSize: '13px', maxWidth: '300px' }}>
                      {editingId === item.id ? (
                        <input
                          type="text"
                          value={editValues.descripcion}
                          onChange={e => setEditValues(v => ({ ...v, descripcion: e.target.value }))}
                          style={{
                            width: '100%',
                            padding: '4px 8px',
                            background: 'var(--table-header-bg)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '4px',
                            color: 'var(--text-primary)',
                            fontSize: '13px'
                          }}
                        />
                      ) : (
                        <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.descripcion || '-'}
                        </span>
                      )}
                    </td>
                    <td style={{
                      padding: '12px',
                      textAlign: 'right',
                      fontSize: '13px',
                      fontFamily: 'monospace',
                      color: parseFloat(item.monto_bs || item.monto_orig || item.monto) < 0 ? 'var(--error)' : 'var(--success)'
                    }}>
                      {formatMonto(item.monto_bs || item.monto_orig || item.monto)}
                    </td>
                    <td style={{ padding: '12px', fontSize: '13px' }}>
                      {editingId === item.id ? (
                        <select
                          value={editValues.org}
                          onChange={e => setEditValues(v => ({ ...v, org: e.target.value }))}
                          style={{
                            padding: '4px 8px',
                            background: 'var(--table-header-bg)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '4px',
                            color: 'var(--text-primary)',
                            fontSize: '13px'
                          }}
                        >
                          <option value="">Sin asignar</option>
                          {availableFilters.empresas.map(e => (
                            <option key={e} value={e}>{e}</option>
                          ))}
                        </select>
                      ) : (
                        <span style={{
                          padding: '2px 8px',
                          background: '#3b82f620',
                          color: '#3b82f6',
                          borderRadius: '4px',
                          fontSize: '12px'
                        }}>
                          {item.org || 'Sin asignar'}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px', fontSize: '13px' }}>
                      {editingId === item.id ? (
                        <select
                          value={editValues.tipo_doc}
                          onChange={e => setEditValues(v => ({ ...v, tipo_doc: e.target.value }))}
                          style={{
                            padding: '4px 8px',
                            background: 'var(--table-header-bg)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '4px',
                            color: 'var(--text-primary)',
                            fontSize: '13px'
                          }}
                        >
                          <option value="">Sin tipo</option>
                          {availableFilters.tipos.map(t => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                      ) : (
                        <span style={{
                          padding: '2px 8px',
                          background: '#22c55e20',
                          color: 'var(--success)',
                          borderRadius: '4px',
                          fontSize: '12px'
                        }}>
                          {item.tipo_doc || item.tipo || '-'}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '12px', color: 'var(--text-tertiary)', fontSize: '12px', fontFamily: 'monospace' }}>
                      {item.referencia || '-'}
                    </td>
                    <td style={{ padding: '12px', textAlign: 'center' }}>
                      {editingId === item.id ? (
                        <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                          <button
                            onClick={saveEdit}
                            style={{
                              padding: '4px 8px',
                              background: 'var(--success)',
                              border: 'none',
                              borderRadius: '4px',
                              color: 'white',
                              cursor: 'pointer'
                            }}
                          >
                            <Save size={14} />
                          </button>
                          <button
                            onClick={cancelEdit}
                            style={{
                              padding: '4px 8px',
                              background: '#6b7280',
                              border: 'none',
                              borderRadius: '4px',
                              color: 'white',
                              cursor: 'pointer'
                            }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                          <button
                            onClick={() => startEdit(item)}
                            style={{
                              padding: '4px 8px',
                              background: 'transparent',
                              border: '1px solid #3b82f6',
                              borderRadius: '4px',
                              color: '#3b82f6',
                              cursor: 'pointer'
                            }}
                            title="Editar"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => confirmDelete(item)}
                            style={{
                              padding: '4px 8px',
                              background: 'transparent',
                              border: '1px solid #b91c1c',
                              borderRadius: '4px',
                              color: 'var(--error)',
                              cursor: 'pointer'
                            }}
                            title="Eliminar"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Paginacion */}
        <div style={{
          padding: '12px 16px',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--table-header-bg)'
        }}>
          <span style={{ color: 'var(--text-tertiary)', fontSize: '13px' }}>
            Mostrando {page * limit + 1} - {Math.min((page + 1) * limit, total)} de {total}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setPage(p => Math.max(0, p - 1))}
              disabled={page === 0}
              style={{
                padding: '6px 12px',
                background: 'transparent',
                border: '1px solid var(--border-color)',
                borderRadius: '4px',
                color: page === 0 ? '#6b7280' : '#e5e5e5',
                cursor: page === 0 ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <ChevronLeft size={16} />
              Anterior
            </button>
            <button
              onClick={() => setPage(p => p + 1)}
              disabled={(page + 1) * limit >= total}
              style={{
                padding: '6px 12px',
                background: 'transparent',
                border: '1px solid var(--border-color)',
                borderRadius: '4px',
                color: (page + 1) * limit >= total ? '#6b7280' : '#e5e5e5',
                cursor: (page + 1) * limit >= total ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              Siguiente
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

        </>
      )}

      {/* ========== VISTA DE ARCHIVOS ========== */}
      {activeView === 'archivos' && (
        <div style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: '8px',
          overflow: 'hidden'
        }}>
          <div style={{
            padding: '16px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            gap: '12px'
          }}>
            <Folder size={20} style={{ color: 'var(--accent-primary)' }} />
            <h3 style={{ margin: 0, color: 'var(--text-primary)', fontSize: '16px' }}>
              Archivos Cargados - {COLLECTION_COLORS[collection]?.label || collection}
            </h3>
            <span style={{
              marginLeft: 'auto',
              padding: '4px 12px',
              background: '#3b82f620',
              color: '#3b82f6',
              borderRadius: '12px',
              fontSize: '13px'
            }}>
              {archivos.length} archivos
            </span>
          </div>

          {archivosLoading ? (
            <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
              Cargando archivos...
            </div>
          ) : archivos.length === 0 ? (
            <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
              No hay archivos en esta coleccion
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--table-header-bg)' }}>
                    <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                      Nombre del Archivo
                    </th>
                    <th style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                      Registros
                    </th>
                    <th style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                      Paginas
                    </th>
                    <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                      Empresa
                    </th>
                    <th style={{ padding: '12px', textAlign: 'left', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                      Rango de Fechas
                    </th>
                    <th style={{ padding: '12px', textAlign: 'center', color: 'var(--text-tertiary)', fontSize: '12px', borderBottom: '1px solid var(--border-color)' }}>
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {archivos.map((archivo, idx) => (
                    <React.Fragment key={idx}>
                      <tr style={{
                        borderBottom: expandedArchivo === archivo.source_file ? 'none' : '1px solid var(--border-color)',
                        background: expandedArchivo === archivo.source_file ? '#3b82f610' : 'transparent'
                      }}>
                        <td style={{ padding: '12px', color: 'var(--text-primary)', fontSize: '13px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <FileText size={16} style={{ color: archivo.source_file?.endsWith('.pdf') ? '#ef4444' : '#22c55e' }} />
                            <div>
                              <span style={{ fontWeight: '500', wordBreak: 'break-all' }}>
                                {archivo.source_file}
                              </span>
                              {archivo.job_id && (
                                <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', fontFamily: 'monospace' }}>
                                  Job: {archivo.job_id}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '12px', textAlign: 'center', fontSize: '13px' }}>
                          <span style={{
                            padding: '4px 12px',
                            background: 'var(--accent-primary)20',
                            color: 'var(--accent-primary)',
                            borderRadius: '12px',
                            fontWeight: '600'
                          }}>
                            {archivo.count}
                          </span>
                        </td>
                        <td style={{ padding: '12px', textAlign: 'center', fontSize: '13px' }}>
                          {archivo.totalPages > 0 ? (
                            <span style={{
                              padding: '4px 10px',
                              background: '#f59e0b20',
                              color: '#f59e0b',
                              borderRadius: '6px',
                              fontSize: '12px'
                            }}>
                              {archivo.totalPages} pags
                            </span>
                          ) : '-'}
                        </td>
                        <td style={{ padding: '12px', fontSize: '13px' }}>
                          <span style={{
                            padding: '4px 10px',
                            background: '#3b82f620',
                            color: '#3b82f6',
                            borderRadius: '6px',
                            fontSize: '12px',
                            fontWeight: '500'
                          }}>
                            {archivo.org || 'sin asignar'}
                          </span>
                        </td>
                        <td style={{ padding: '12px', color: 'var(--text-tertiary)', fontSize: '12px' }}>
                          {archivo.fechaMin && archivo.fechaMax ? (
                            <span>
                              {archivo.fechaMin.split('T')[0]} - {archivo.fechaMax.split('T')[0]}
                            </span>
                          ) : '-'}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'center' }}>
                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                            <button
                              onClick={() => toggleExpandArchivo(archivo)}
                              style={{
                                padding: '6px 10px',
                                background: 'transparent',
                                border: '1px solid var(--border-color)',
                                borderRadius: '6px',
                                color: 'var(--text-secondary)',
                                cursor: 'pointer',
                                fontSize: '12px'
                              }}
                              title="Ver registros"
                            >
                              {expandedArchivo === archivo.source_file ? 'Ocultar' : 'Ver'}
                            </button>
                            <button
                              onClick={() => openEditArchivoModal(archivo)}
                              style={{
                                padding: '6px 10px',
                                background: 'transparent',
                                border: '1px solid var(--accent-primary)',
                                borderRadius: '6px',
                                color: 'var(--accent-primary)',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontSize: '12px'
                              }}
                            >
                              <Building2 size={12} />
                              Empresa
                            </button>
                          </div>
                        </td>
                      </tr>
                      {/* Fila expandida con registros del archivo */}
                      {expandedArchivo === archivo.source_file && (
                        <tr>
                          <td colSpan="6" style={{ padding: '0', background: '#1a1a1a' }}>
                            <div style={{ padding: '16px', maxHeight: '300px', overflowY: 'auto' }}>
                              {archivoRecordsLoading ? (
                                <div style={{ textAlign: 'center', color: 'var(--text-tertiary)', padding: '20px' }}>
                                  Cargando registros...
                                </div>
                              ) : archivoRecords.length === 0 ? (
                                <div style={{ textAlign: 'center', color: 'var(--text-tertiary)', padding: '20px' }}>
                                  No hay registros
                                </div>
                              ) : (
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                                  <thead>
                                    <tr style={{ background: '#252525' }}>
                                      <th style={{ padding: '8px', textAlign: 'left', color: 'var(--text-tertiary)' }}>Fecha</th>
                                      <th style={{ padding: '8px', textAlign: 'left', color: 'var(--text-tertiary)' }}>Descripcion</th>
                                      <th style={{ padding: '8px', textAlign: 'right', color: 'var(--text-tertiary)' }}>Monto</th>
                                      <th style={{ padding: '8px', textAlign: 'center', color: 'var(--text-tertiary)' }}>Pagina</th>
                                      <th style={{ padding: '8px', textAlign: 'left', color: 'var(--text-tertiary)' }}>Referencia</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {archivoRecords.slice(0, 50).map((rec, ridx) => (
                                      <tr key={ridx} style={{ borderBottom: '1px solid #333' }}>
                                        <td style={{ padding: '8px', color: 'var(--text-primary)' }}>{rec.fecha}</td>
                                        <td style={{ padding: '8px', color: 'var(--text-primary)', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                          {rec.descripcion || '-'}
                                        </td>
                                        <td style={{ padding: '8px', textAlign: 'right', color: parseFloat(rec.monto_bs || rec.monto) < 0 ? 'var(--error)' : 'var(--success)', fontFamily: 'monospace' }}>
                                          {formatMonto(rec.monto_bs || rec.monto_orig || rec.monto)}
                                        </td>
                                        <td style={{ padding: '8px', textAlign: 'center', color: 'var(--text-tertiary)' }}>
                                          {rec.source_page || '-'}
                                        </td>
                                        <td style={{ padding: '8px', color: 'var(--text-tertiary)', fontFamily: 'monospace', fontSize: '11px' }}>
                                          {rec.referencia || rec.num_factura || '-'}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              )}
                              {archivoRecords.length > 50 && (
                                <div style={{ textAlign: 'center', padding: '12px', color: 'var(--text-tertiary)', fontSize: '12px' }}>
                                  Mostrando 50 de {archivoRecords.length} registros
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal para editar archivo */}
      {editArchivoModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.7)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '24px',
            maxWidth: '500px',
            width: '90%'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
              <Building2 size={24} style={{ color: 'var(--accent-primary)' }} />
              <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Cambiar Empresa del Archivo</h3>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
                Archivo
              </label>
              <div style={{
                padding: '10px 12px',
                background: 'var(--table-header-bg)',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                color: 'var(--text-primary)',
                fontSize: '13px',
                wordBreak: 'break-all'
              }}>
                <FileText size={14} style={{ marginRight: '8px', color: editArchivoModal.source_file?.endsWith('.pdf') ? '#ef4444' : '#22c55e' }} />
                {editArchivoModal.source_file}
              </div>
            </div>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
                Registros afectados
              </label>
              <div style={{
                padding: '10px 12px',
                background: '#f59e0b20',
                border: '1px solid #f59e0b',
                borderRadius: '6px',
                color: '#f59e0b',
                fontSize: '14px',
                fontWeight: '600'
              }}>
                {editArchivoModal.count} registros seran actualizados
                {editArchivoModal.totalPages > 0 && (
                  <span style={{ fontWeight: '400', marginLeft: '8px' }}>
                    ({editArchivoModal.totalPages} paginas)
                  </span>
                )}
              </div>
            </div>

            <div style={{ marginBottom: '24px' }}>
              <label style={{ display: 'block', fontSize: '12px', color: 'var(--text-tertiary)', marginBottom: '4px' }}>
                Nueva Empresa
              </label>
              <select
                value={newOrgForArchivo}
                onChange={e => setNewOrgForArchivo(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  background: 'var(--table-header-bg)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  color: 'var(--text-primary)',
                  fontSize: '14px'
                }}
              >
                <option value="">-- Seleccionar empresa --</option>
                {empresasConfig.map(emp => (
                  <option key={emp.id} value={emp.id}>{emp.nombre} ({emp.id})</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setEditArchivoModal(null)}
                style={{
                  padding: '10px 20px',
                  background: 'transparent',
                  border: '1px solid var(--border-color)',
                  borderRadius: '6px',
                  color: 'var(--text-tertiary)',
                  cursor: 'pointer'
                }}
              >
                Cancelar
              </button>
              <button
                onClick={executeUpdateArchivo}
                disabled={!newOrgForArchivo || newOrgForArchivo === editArchivoModal.org}
                style={{
                  padding: '10px 20px',
                  background: newOrgForArchivo && newOrgForArchivo !== editArchivoModal.org ? 'var(--accent-primary)' : '#6b7280',
                  border: 'none',
                  borderRadius: '6px',
                  color: 'white',
                  cursor: newOrgForArchivo && newOrgForArchivo !== editArchivoModal.org ? 'pointer' : 'not-allowed',
                  fontWeight: '500'
                }}
              >
                Guardar Cambios
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmacion de eliminacion */}
      {deleteConfirm && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.7)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '24px',
            maxWidth: '400px',
            width: '90%'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
              <AlertTriangle size={24} style={{ color: 'var(--error)' }} />
              <h3 style={{ margin: 0, color: 'var(--text-primary)' }}>Confirmar eliminacion</h3>
            </div>
            <p style={{ color: 'var(--text-tertiary)', margin: '0 0 24px' }}>
              {deleteConfirm.type === 'single'
                ? `¿Estas seguro de eliminar este registro?`
                : `¿Estas seguro de eliminar ${selectedIds.length} registros?`}
            </p>
            <p style={{ color: 'var(--error)', fontSize: '13px', margin: '0 0 24px' }}>
              Esta accion no se puede deshacer.
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setDeleteConfirm(null)}
                style={{
                  padding: '8px 16px',
                  background: 'transparent',
                  border: '1px solid #6b7280',
                  borderRadius: '6px',
                  color: 'var(--text-tertiary)',
                  cursor: 'pointer'
                }}
              >
                Cancelar
              </button>
              <button
                onClick={executeDelete}
                style={{
                  padding: '8px 16px',
                  background: 'var(--error)',
                  border: 'none',
                  borderRadius: '6px',
                  color: 'white',
                  cursor: 'pointer'
                }}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
