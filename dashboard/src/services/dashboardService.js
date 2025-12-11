/**
 * Servicio para consumir los dashboards backend (Cloud Functions)
 * Arquitectura: Microservicios en backend + Frontend unificado
 */

import { ENDPOINTS } from '../config'

// Request timeout in milliseconds
const REQUEST_TIMEOUT = 30000

// Retry configuration
const MAX_RETRIES = 3
const RETRY_DELAY = 1000

/**
 * Fetch with timeout and retry logic
 * @param {string} url - URL to fetch
 * @param {Object} options - Fetch options
 * @param {number} retries - Number of retries remaining
 * @returns {Promise<Response>}
 */
async function fetchWithRetry(url, options = {}, retries = MAX_RETRIES) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT)

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal
    })
    clearTimeout(timeoutId)
    return response
  } catch (error) {
    clearTimeout(timeoutId)

    if (error.name === 'AbortError') {
      throw new Error('La solicitud excedio el tiempo de espera. Por favor intente de nuevo.')
    }

    if (retries > 0 && (error.message.includes('network') || error.message.includes('fetch'))) {
      console.warn(`[Service] Retry attempt ${MAX_RETRIES - retries + 1}/${MAX_RETRIES}`)
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY))
      return fetchWithRetry(url, options, retries - 1)
    }

    throw error
  }
}

/**
 * Dashboard de Reconciliación Bancaria
 */
export const reconciliationService = {
  /**
   * Obtener datos de reconciliacion para un rango de fechas
   * @param {string} fechaInicio - Fecha inicio en formato YYYY-MM-DD
   * @param {string} fechaFin - Fecha fin en formato YYYY-MM-DD (opcional, si no se pasa usa fechaInicio)
   * @param {string|null} store - Tienda especifica o null para todas
   * @returns {Promise<Object>} Datos de reconciliacion
   */
  async getData(fechaInicio, fechaFin = null, store = null) {
    // Input validation
    if (!fechaInicio || !/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) {
      throw new Error('fechaInicio invalida. Use formato YYYY-MM-DD')
    }

    // Si no hay fechaFin, usar fechaInicio (backwards compatible)
    const fechaFinReal = fechaFin || fechaInicio

    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaFinReal)) {
      throw new Error('fechaFin invalida. Use formato YYYY-MM-DD')
    }

    if (fechaInicio > fechaFinReal) {
      throw new Error('fechaInicio debe ser menor o igual a fechaFin')
    }

    if (store && typeof store !== 'string') {
      throw new Error('Store debe ser una cadena de texto')
    }

    try {
      // Remove query params from endpoint if present
      const baseUrl = ENDPOINTS.DASHBOARD_RECONCILIATION.split('?')[0]
      const url = new URL(baseUrl)
      url.searchParams.append('action', 'getData')
      url.searchParams.append('fechaInicio', fechaInicio)
      url.searchParams.append('fechaFin', fechaFinReal)

      // Use API key from environment variable
      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }
      if (store) {
        // Sanitize store input
        url.searchParams.append('store', store.trim().substring(0, 100))
      }

      const response = await fetchWithRetry(url.toString())

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('No autorizado. Verifique sus credenciales.')
        }
        if (response.status === 400) {
          const errorData = await response.json().catch(() => ({}))
          throw new Error(errorData.error || 'Solicitud invalida')
        }
        if (response.status >= 500) {
          throw new Error('Error del servidor. Por favor intente mas tarde.')
        }
        throw new Error(`Error al obtener datos: ${response.statusText}`)
      }

      const data = await response.json()

      // Validate response structure
      if (!data || typeof data !== 'object') {
        throw new Error('Respuesta invalida del servidor')
      }

      return data
    } catch (error) {
      console.error('[reconciliationService.getData] Error:', error)
      throw error
    }
  },

  /**
   * Obtener lista de tiendas disponibles
   * @returns {Promise<Array>} Lista de tiendas
   */
  async getStores() {
    try {
      // Remove query params from endpoint if present
      const baseUrl = ENDPOINTS.DASHBOARD_RECONCILIATION.split('?')[0]
      const url = new URL(baseUrl)
      url.searchParams.append('action', 'getStores')

      // Use API key from environment variable
      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithRetry(url.toString())

      if (!response.ok) {
        if (response.status === 401) {
          throw new Error('No autorizado. Verifique sus credenciales.')
        }
        throw new Error(`Error al obtener tiendas: ${response.statusText}`)
      }

      const data = await response.json()

      // Validate response is an array
      if (!Array.isArray(data)) {
        console.warn('[reconciliationService.getStores] Response is not an array, returning empty array')
        return []
      }

      return data
    } catch (error) {
      console.error('[reconciliationService.getStores] Error:', error)
      throw error
    }
  },

  /**
   * Obtener datos completos del dashboard de conciliación
   * @param {string} fechaInicio - Fecha inicio en formato YYYY-MM-DD
   * @param {string} fechaFin - Fecha fin en formato YYYY-MM-DD
   * @param {string|null} store - Tienda específica
   * @returns {Promise<Object>} Datos completos del dashboard
   */
  async getDashboardData(fechaInicio, fechaFin, store = null) {
    return this.getData(fechaInicio, fechaFin, store)
  },

  /**
   * Iniciar proceso de reconciliación manual (nuevo sistema modular)
   * @param {string} fechaInicio - Fecha inicio en formato YYYY-MM-DD
   * @param {string} fechaFin - Fecha fin en formato YYYY-MM-DD
   * @param {string|null} tienda - Tienda específica
   * @param {boolean} testMode - Modo test (no guarda resultados)
   * @returns {Promise<Object>} Resultado de reconciliación con executionId y summary
   */
  async startReconciliation(fechaInicio, fechaFin, tienda = null, testMode = false) {
    // Input validation
    if (!fechaInicio || !/^\d{4}-\d{2}-\d{2}$/.test(fechaInicio)) {
      throw new Error('fechaInicio invalida. Use formato YYYY-MM-DD')
    }

    if (!fechaFin || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFin)) {
      throw new Error('fechaFin invalida. Use formato YYYY-MM-DD')
    }

    if (fechaInicio > fechaFin) {
      throw new Error('fechaInicio debe ser menor o igual a fechaFin')
    }

    try {
      const baseUrl = ENDPOINTS.RECONCILIATION
      const url = new URL(baseUrl)

      const response = await fetchWithRetry(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          fechaInicio,
          fechaFin,
          tienda,
          testMode
        })
      })

      if (!response.ok) {
        if (response.status === 400) {
          const errorData = await response.json().catch(() => ({}))
          throw new Error(errorData.error || 'Parámetros inválidos')
        }
        if (response.status >= 500) {
          throw new Error('Error del servidor al iniciar reconciliación')
        }
        throw new Error(`Error al iniciar reconciliación: ${response.statusText}`)
      }

      const data = await response.json()

      // Validate response structure
      if (!data || typeof data !== 'object' || !data.success) {
        throw new Error('Respuesta inválida del servidor')
      }

      return data
    } catch (error) {
      console.error('[reconciliationService.startReconciliation] Error:', error)
      throw error
    }
  }
}

/**
 * Dashboard de Analytics
 * NOTE: These endpoints are not yet migrated to Gen2
 */
export const analyticsService = {
  /**
   * Obtener métricas y KPIs del sistema
   * @returns {Promise<Object>} Métricas del sistema
   */
  async getMetrics() {
    throw new Error('Dashboard de Analytics no está disponible aún. Endpoint no migrado a Gen2.')
  },

  /**
   * Obtener estadísticas por tipo de documento
   * @returns {Promise<Object>} Estadísticas por tipo
   */
  async getStatsByType() {
    throw new Error('Dashboard de Analytics no está disponible aún. Endpoint no migrado a Gen2.')
  }
}

/**
 * Dashboard de Reportes Personalizados
 * NOTE: These endpoints are not yet migrated to Gen2
 */
export const reportsService = {
  /**
   * Generar reporte personalizado
   * @param {Object} params - Parámetros del reporte
   * @returns {Promise<Object>} Datos del reporte
   */
  async generateReport(params) {
    throw new Error('Dashboard de Reportes no está disponible aún. Endpoint no migrado a Gen2.')
  },

  /**
   * Obtener reportes guardados
   * @returns {Promise<Array>} Lista de reportes guardados
   */
  async getSavedReports() {
    throw new Error('Dashboard de Reportes no está disponible aún. Endpoint no migrado a Gen2.')
  },

  /**
   * Obtener datos de un reporte específico
   * @param {string} reportId - ID del reporte
   * @returns {Promise<Object>} Datos del reporte
   */
  async getReportData(reportId) {
    throw new Error('Dashboard de Reportes no está disponible aún. Endpoint no migrado a Gen2.')
  }
}

/**
 * Utilidades comunes
 */
export const dashboardUtils = {
  /**
   * Formatear fecha para display
   * @param {string} dateString - Fecha en formato ISO
   * @returns {string} Fecha formateada
   */
  formatDate(dateString) {
    const date = new Date(dateString)
    return date.toLocaleDateString('es-VE', {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    })
  },

  /**
   * Formatear moneda
   * @param {number} amount - Monto
   * @param {string} currency - Código de moneda
   * @returns {string} Monto formateado
   */
  formatCurrency(amount, currency = 'USD') {
    return new Intl.NumberFormat('es-VE', {
      style: 'currency',
      currency: currency,
      minimumFractionDigits: 2
    }).format(amount)
  },

  /**
   * Calcular porcentaje
   * @param {number} value - Valor
   * @param {number} total - Total
   * @returns {number} Porcentaje
   */
  calculatePercentage(value, total) {
    if (total === 0) return 0
    return Math.round((value / total) * 100 * 100) / 100
  }
}

/**
 * Dashboard Stats Service
 * Tracks usage metrics for each dashboard using localStorage
 */
const STATS_KEY = 'etl_dashboard_stats'

export const dashboardStatsService = {
  /**
   * Get all dashboard stats
   * @returns {Object} Stats for all dashboards
   */
  getAllStats() {
    try {
      const stored = localStorage.getItem(STATS_KEY)
      return stored ? JSON.parse(stored) : {}
    } catch (e) {
      console.error('[dashboardStatsService] Error reading stats:', e)
      return {}
    }
  },

  /**
   * Get stats for a specific dashboard
   * @param {string} dashboardId - Dashboard identifier
   * @returns {Object} Stats object with lastExecution, precision, status
   */
  getStats(dashboardId) {
    const allStats = this.getAllStats()
    return allStats[dashboardId] || {
      lastExecution: null,
      precision: null,
      status: 'Nuevo'
    }
  },

  /**
   * Update stats for a specific dashboard
   * @param {string} dashboardId - Dashboard identifier
   * @param {Object} stats - Stats to update (lastExecution, precision, status)
   */
  updateStats(dashboardId, stats) {
    try {
      const allStats = this.getAllStats()
      allStats[dashboardId] = {
        ...allStats[dashboardId],
        ...stats,
        lastExecution: stats.lastExecution || new Date().toISOString()
      }
      localStorage.setItem(STATS_KEY, JSON.stringify(allStats))
    } catch (e) {
      console.error('[dashboardStatsService] Error saving stats:', e)
    }
  },

  /**
   * Record a dashboard execution
   * @param {string} dashboardId - Dashboard identifier
   * @param {number|null} precision - Precision percentage (0-100)
   */
  recordExecution(dashboardId, precision = null) {
    this.updateStats(dashboardId, {
      lastExecution: new Date().toISOString(),
      precision: precision !== null ? `${precision.toFixed(1)}%` : null,
      status: 'Listo'
    })
  },

  /**
   * Format last execution for display
   * @param {string|null} isoString - ISO date string
   * @returns {string} Formatted string like "Hace 2 horas" or "No ejecutado"
   */
  formatLastExecution(isoString) {
    if (!isoString) return 'No ejecutado'

    const now = new Date()
    const then = new Date(isoString)
    const diffMs = now - then
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'Ahora'
    if (diffMins < 60) return `Hace ${diffMins}m`
    if (diffHours < 24) return `Hace ${diffHours}h`
    if (diffDays < 7) return `Hace ${diffDays}d`

    return then.toLocaleDateString('es-VE', { day: '2-digit', month: 'short' })
  },

  /**
   * Clear all stats (useful for testing)
   */
  clearAll() {
    localStorage.removeItem(STATS_KEY)
  }
}
