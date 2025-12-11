import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, RefreshCw, Search, Users, Building2, Briefcase,
  CreditCard, Truck, FileText, Plus, Trash2, Edit2, Check, X,
  AlertCircle, Database, Globe, Upload
} from 'lucide-react'
import { ENDPOINTS } from '../../config'

// Dashboard de Beneficiarios Conocidos
// Version: 2025-12-03

// Colores por tipo
const TIPO_COLORS = {
  PROVEEDOR: { bg: '#3b82f620', color: '#3b82f6', icon: Building2 },
  GASTO: { bg: '#f59e0b20', color: '#f59e0b', icon: CreditCard },
  NOMINA: { bg: 'var(--success)20', color: 'var(--success)', icon: Users },
  IMPUESTO: { bg: 'var(--error)20', color: 'var(--error)', icon: FileText },
  DEVOLUCION: { bg: '#8b5cf620', color: '#8b5cf6', icon: Truck },
  TRANSFERENCIA: { bg: '#06b6d420', color: '#06b6d4', icon: Briefcase }
}

// Colores por categoria
const CATEGORIA_LABELS = {
  PP: 'Pago Proveedores',
  GDS: 'Gastos Servicios',
  GP: 'Gastos Personales',
  GS: 'Gastos Suministros',
  GV: 'Gastos Vehículo',
  NP: 'Nómina Personal',
  OP: 'Organismo Público',
  DV: 'Devolución',
  CP: 'Cambio Pagado'
}

/**
 * Servicio API
 */
const beneficiariosService = {
  baseUrl: ENDPOINTS.DASHBOARD_BANK_CLASSIFICATION || 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/dashboardBankClassification',

  async getBeneficiarios(params = {}) {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getBeneficiarios')
    Object.entries(params).forEach(([key, value]) => {
      if (value) url.searchParams.append(key, value)
    })
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async getStats() {
    const url = new URL(this.baseUrl)
    url.searchParams.append('action', 'getBeneficiariosStats')
    const response = await fetch(url.toString())
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async saveBeneficiario(data) {
    const url = new URL(this.baseUrl + '/save-beneficiario')
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async importBeneficiarios(transacciones) {
    const url = new URL(this.baseUrl + '/import-beneficiarios')
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transacciones })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async enrichBeneficiario(descripcion, usarBrave = true) {
    const url = new URL(this.baseUrl + '/enrich-beneficiario')
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ descripcion, usarBrave })
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  },

  async clearBeneficiarios() {
    const url = new URL(this.baseUrl + '/clear-beneficiarios')
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    })
    if (!response.ok) throw new Error(`Error: ${response.statusText}`)
    return response.json()
  }
}

/**
 * Dashboard de Beneficiarios
 */
const BeneficiariosDashboard = () => {
  const [beneficiarios, setBeneficiarios] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterTipo, setFilterTipo] = useState('todos')
  const [filterCategoria, setFilterCategoria] = useState('todos')

  // Modal estados
  const [showAddModal, setShowAddModal] = useState(false)
  const [showEnrichModal, setShowEnrichModal] = useState(false)
  const [enrichDescription, setEnrichDescription] = useState('')
  const [enrichResult, setEnrichResult] = useState(null)
  const [enriching, setEnriching] = useState(false)

  // Form para nuevo beneficiario
  const [newBeneficiario, setNewBeneficiario] = useState({
    nombre: '',
    rif: '',
    categoria: '',
    tipo: '',
    subtipo: ''
  })

  useEffect(() => {
    loadData()
    loadStats()
  }, [])

  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await beneficiariosService.getBeneficiarios({
        tipo: filterTipo !== 'todos' ? filterTipo : undefined,
        categoria: filterCategoria !== 'todos' ? filterCategoria : undefined
      })
      if (result.success) {
        setBeneficiarios(result.beneficiarios || [])
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const loadStats = async () => {
    try {
      const result = await beneficiariosService.getStats()
      if (result.success) {
        setStats(result.stats)
      }
    } catch (err) {
      console.error('Error cargando stats:', err)
    }
  }

  const handleAddBeneficiario = async () => {
    if (!newBeneficiario.nombre) {
      alert('El nombre es requerido')
      return
    }

    try {
      const result = await beneficiariosService.saveBeneficiario(newBeneficiario)
      if (result.success) {
        setShowAddModal(false)
        setNewBeneficiario({ nombre: '', rif: '', categoria: '', tipo: '', subtipo: '' })
        loadData()
        loadStats()
      }
    } catch (err) {
      alert('Error: ' + err.message)
    }
  }

  const handleEnrich = async () => {
    if (!enrichDescription.trim()) {
      alert('Ingresa una descripción')
      return
    }

    setEnriching(true)
    setEnrichResult(null)
    try {
      const result = await beneficiariosService.enrichBeneficiario(enrichDescription.trim())
      setEnrichResult(result)
      if (result.guardadoEnKB) {
        loadData()
        loadStats()
      }
    } catch (err) {
      setEnrichResult({ success: false, error: err.message })
    } finally {
      setEnriching(false)
    }
  }

  const handleClearAll = async () => {
    if (!window.confirm('¿Eliminar TODOS los beneficiarios de la KB?')) return

    try {
      await beneficiariosService.clearBeneficiarios()
      loadData()
      loadStats()
    } catch (err) {
      alert('Error: ' + err.message)
    }
  }

  // Filtrar beneficiarios
  const filteredBeneficiarios = beneficiarios.filter(b => {
    const matchSearch = !searchTerm ||
      b.nombre?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      b.rif?.toLowerCase().includes(searchTerm.toLowerCase())
    const matchTipo = filterTipo === 'todos' || b.tipo === filterTipo
    const matchCategoria = filterCategoria === 'todos' || b.categoria === filterCategoria
    return matchSearch && matchTipo && matchCategoria
  })

  return (
    <div className="min-h-screen bg-gray-900 text-white p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <Link to="/dashboards" className="p-2 hover:bg-gray-800 rounded-lg">
            <ArrowLeft className="w-6 h-6" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Database className="w-7 h-7 text-blue-400" />
              Beneficiarios Conocidos
            </h1>
            <p className="text-gray-400 text-sm">
              Knowledge Base de proveedores, gastos y organismos
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowEnrichModal(true)}
            className="px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg flex items-center gap-2"
          >
            <Globe className="w-4 h-4" />
            Enriquecer
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Agregar
          </button>
          <button
            onClick={() => { loadData(); loadStats() }}
            disabled={loading}
            className="px-4 py-2 bg-gray-700 hover:bg-gray-600 rounded-lg flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      {stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 mb-6">
          <div className="bg-gray-800 rounded-lg p-4">
            <div className="text-2xl font-bold text-blue-400">{stats.total}</div>
            <div className="text-gray-400 text-sm">Total</div>
          </div>
          {Object.entries(stats.porTipo || {}).map(([tipo, count]) => {
            const config = TIPO_COLORS[tipo] || { bg: '#6b728020', color: '#6b7280' }
            return (
              <div key={tipo} className="bg-gray-800 rounded-lg p-4">
                <div className="text-2xl font-bold" style={{ color: config.color }}>{count}</div>
                <div className="text-gray-400 text-sm">{tipo}</div>
              </div>
            )
          })}
          <div className="bg-gray-800 rounded-lg p-4">
            <div className="text-2xl font-bold text-green-400">{stats.conRIF}</div>
            <div className="text-gray-400 text-sm">Con RIF</div>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="bg-gray-800 rounded-lg p-4 mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar por nombre o RIF..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 bg-gray-700 border border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <select
            value={filterTipo}
            onChange={(e) => setFilterTipo(e.target.value)}
            className="px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg"
          >
            <option value="todos">Todos los tipos</option>
            <option value="PROVEEDOR">Proveedor</option>
            <option value="GASTO">Gasto</option>
            <option value="NOMINA">Nómina</option>
            <option value="IMPUESTO">Impuesto</option>
          </select>

          <select
            value={filterCategoria}
            onChange={(e) => setFilterCategoria(e.target.value)}
            className="px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg"
          >
            <option value="todos">Todas las categorías</option>
            {Object.entries(CATEGORIA_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{key} - {label}</option>
            ))}
          </select>

          <button
            onClick={handleClearAll}
            className="px-4 py-2 bg-red-600/20 text-red-400 hover:bg-red-600/30 rounded-lg flex items-center gap-2"
          >
            <Trash2 className="w-4 h-4" />
            Limpiar KB
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-900/50 border border-red-500 rounded-lg p-4 mb-6 flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {/* Table */}
      <div className="bg-gray-800 rounded-lg overflow-hidden">
        <table className="w-full">
          <thead className="bg-gray-700">
            <tr>
              <th className="px-4 py-3 text-left text-sm font-medium">Nombre</th>
              <th className="px-4 py-3 text-left text-sm font-medium">RIF</th>
              <th className="px-4 py-3 text-left text-sm font-medium">Tipo</th>
              <th className="px-4 py-3 text-left text-sm font-medium">Categoría</th>
              <th className="px-4 py-3 text-left text-sm font-medium">Fuente</th>
              <th className="px-4 py-3 text-center text-sm font-medium">Usos</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2" />
                  Cargando...
                </td>
              </tr>
            ) : filteredBeneficiarios.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-gray-400">
                  No hay beneficiarios registrados
                </td>
              </tr>
            ) : (
              filteredBeneficiarios.map((b) => {
                const tipoConfig = TIPO_COLORS[b.tipo] || { bg: '#6b728020', color: '#6b7280', icon: FileText }
                const TipoIcon = tipoConfig.icon
                return (
                  <tr key={b.id} className="border-t border-gray-700 hover:bg-gray-700/50">
                    <td className="px-4 py-3">
                      <div className="font-medium">{b.nombre}</div>
                      {b.esOrganismoPublico && (
                        <span className="text-xs text-red-400">Organismo Público</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {b.rif ? (
                        <span className="font-mono text-sm text-green-400">{b.rif}</span>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium"
                        style={{ backgroundColor: tipoConfig.bg, color: tipoConfig.color }}
                      >
                        <TipoIcon className="w-3 h-3" />
                        {b.tipo}
                      </span>
                      {b.subtipo && (
                        <div className="text-xs text-gray-400 mt-1">{b.subtipo}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {b.categoria ? (
                        <span className="text-sm">
                          <span className="font-medium">{b.categoria}</span>
                          <span className="text-gray-400 text-xs ml-1">
                            {CATEGORIA_LABELS[b.categoria]}
                          </span>
                        </span>
                      ) : (
                        <span className="text-gray-500">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs ${
                        b.fuente === 'ARCHIVO_GASTOS' ? 'text-blue-400' :
                        b.fuente === 'SENIAT' ? 'text-green-400' :
                        b.fuente === 'BRAVE_SEARCH' ? 'text-purple-400' :
                        b.fuente === 'MANUAL' ? 'text-yellow-400' :
                        'text-gray-400'
                      }`}>
                        {b.fuente}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="text-gray-400">{b.vecesUsado || 0}</span>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>

        <div className="px-4 py-3 bg-gray-700/50 text-sm text-gray-400">
          Mostrando {filteredBeneficiarios.length} de {beneficiarios.length} beneficiarios
        </div>
      </div>

      {/* Modal: Agregar Beneficiario */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <Plus className="w-5 h-5 text-blue-400" />
              Agregar Beneficiario
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Nombre *</label>
                <input
                  type="text"
                  value={newBeneficiario.nombre}
                  onChange={(e) => setNewBeneficiario({ ...newBeneficiario, nombre: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg"
                  placeholder="CORIMON PINTURAS C.A."
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">RIF</label>
                <input
                  type="text"
                  value={newBeneficiario.rif}
                  onChange={(e) => setNewBeneficiario({ ...newBeneficiario, rif: e.target.value })}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg"
                  placeholder="J123456789"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Categoría</label>
                  <select
                    value={newBeneficiario.categoria}
                    onChange={(e) => setNewBeneficiario({ ...newBeneficiario, categoria: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg"
                  >
                    <option value="">Seleccionar...</option>
                    {Object.entries(CATEGORIA_LABELS).map(([key, label]) => (
                      <option key={key} value={key}>{key} - {label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-1">Tipo</label>
                  <select
                    value={newBeneficiario.tipo}
                    onChange={(e) => setNewBeneficiario({ ...newBeneficiario, tipo: e.target.value })}
                    className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg"
                  >
                    <option value="">Auto-detectar</option>
                    <option value="PROVEEDOR">Proveedor</option>
                    <option value="GASTO">Gasto</option>
                    <option value="NOMINA">Nómina</option>
                    <option value="IMPUESTO">Impuesto</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg"
              >
                Cancelar
              </button>
              <button
                onClick={handleAddBeneficiario}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 rounded-lg flex items-center gap-2"
              >
                <Check className="w-4 h-4" />
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Enriquecer */}
      {showEnrichModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-lg">
            <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
              <Globe className="w-5 h-5 text-purple-400" />
              Enriquecer Descripción
            </h3>

            <p className="text-gray-400 text-sm mb-4">
              Pega una descripción bancaria para extraer información del beneficiario.
              El sistema buscará primero en la KB local, luego SENIAT, y finalmente Brave Search.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Descripción Bancaria</label>
                <input
                  type="text"
                  value={enrichDescription}
                  onChange={(e) => setEnrichDescription(e.target.value)}
                  className="w-full px-4 py-2 bg-gray-700 border border-gray-600 rounded-lg"
                  placeholder="TRF.MB 0134 J000295727 CORIMON PINTURAS"
                />
              </div>

              <button
                onClick={handleEnrich}
                disabled={enriching}
                className="w-full px-4 py-2 bg-purple-600 hover:bg-purple-700 rounded-lg flex items-center justify-center gap-2"
              >
                {enriching ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Buscando...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    Buscar Información
                  </>
                )}
              </button>

              {enrichResult && (
                <div className={`p-4 rounded-lg ${
                  enrichResult.encontrado ? 'bg-green-900/30 border border-green-600' : 'bg-red-900/30 border border-red-600'
                }`}>
                  {enrichResult.encontrado ? (
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <Check className="w-5 h-5 text-green-400" />
                        <span className="font-medium text-green-400">Encontrado</span>
                        <span className="text-xs bg-gray-700 px-2 py-0.5 rounded">
                          {enrichResult.fuente}
                        </span>
                      </div>
                      <div className="space-y-1 text-sm">
                        <div><span className="text-gray-400">Nombre:</span> {enrichResult.datos?.nombre}</div>
                        {enrichResult.datos?.rif && (
                          <div><span className="text-gray-400">RIF:</span> <span className="font-mono text-green-400">{enrichResult.datos.rif}</span></div>
                        )}
                        <div><span className="text-gray-400">Tipo:</span> {enrichResult.datos?.tipo} / {enrichResult.datos?.subtipo}</div>
                        {enrichResult.guardadoEnKB && (
                          <div className="text-blue-400 text-xs mt-2">✓ Guardado en Knowledge Base</div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-red-400">
                      <X className="w-5 h-5" />
                      <span>No encontrado: {enrichResult.error}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => {
                  setShowEnrichModal(false)
                  setEnrichDescription('')
                  setEnrichResult(null)
                }}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 rounded-lg"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default BeneficiariosDashboard
