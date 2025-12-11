/**
 * Servicio para acciones de conciliación bancaria
 * Maneja todas las operaciones de las tablas de conciliación
 */

import { ENDPOINTS } from '../config'

// Request timeout in milliseconds
const REQUEST_TIMEOUT = 30000

/**
 * Fetch with timeout
 * @param {string} url - URL to fetch
 * @param {Object} options - Fetch options
 * @returns {Promise<Response>}
 */
async function fetchWithTimeout(url, options = {}) {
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
      throw new Error('La solicitud excedió el tiempo de espera')
    }
    throw error
  }
}

/**
 * Servicio de acciones de conciliación
 */
export const reconciliationActionsService = {
  /**
   * Obtener datos de tablas de conciliación
   * @param {string} fecha - Fecha en formato YYYY-MM-DD
   * @param {string} store - Tienda
   * @returns {Promise<Object>} Datos de las tablas
   */
  async getTablesData(fecha, store) {
    try {
      const baseUrl = ENDPOINTS.DASHBOARD_RECONCILIATION.split('?')[0]
      const url = new URL(baseUrl)
      url.searchParams.append('action', 'getTablesData')
      url.searchParams.append('fecha', fecha)
      url.searchParams.append('store', store)

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString())

      if (!response.ok) {
        throw new Error(`Error al obtener datos de tablas: ${response.statusText}`)
      }

      const data = await response.json()

      // Validate structure
      return {
        pendientes: Array.isArray(data.pendientes) ? data.pendientes : [],
        revision: Array.isArray(data.revision) ? data.revision : [],
        transferencias: Array.isArray(data.transferencias) ? data.transferencias : [],
        conciliados: Array.isArray(data.conciliados) ? data.conciliados : []
      }
    } catch (error) {
      console.error('[reconciliationActions.getTablesData] Error:', error)

      // Retornar estructura vacía en caso de error
      return {
        pendientes: [],
        revision: [],
        transferencias: [],
        conciliados: []
      }
    }
  },

  /**
   * Buscar coincidencia manual para una venta
   * @param {Object} venta - Datos de la venta
   * @returns {Promise<Array>} Posibles coincidencias
   */
  async buscarMatch(venta) {
    try {
      const url = new URL(ENDPOINTS.RECONCILIATION)
      url.searchParams.append('action', 'buscarMatch')

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ venta })
      })

      if (!response.ok) {
        throw new Error(`Error al buscar coincidencias: ${response.statusText}`)
      }

      const data = await response.json()
      return Array.isArray(data.matches) ? data.matches : []
    } catch (error) {
      console.error('[reconciliationActions.buscarMatch] Error:', error)
      throw new Error('No se pudieron buscar coincidencias. Intente nuevamente.')
    }
  },

  /**
   * Aprobar una coincidencia sugerida
   * @param {Object} match - Datos del match a aprobar
   * @returns {Promise<Object>} Resultado de la operación
   */
  async aprobarMatch(match) {
    try {
      const url = new URL(ENDPOINTS.RECONCILIATION)
      url.searchParams.append('action', 'aprobar')

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ match })
      })

      if (!response.ok) {
        throw new Error(`Error al aprobar coincidencia: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        success: true,
        message: data.message || 'Coincidencia aprobada correctamente',
        data: data
      }
    } catch (error) {
      console.error('[reconciliationActions.aprobarMatch] Error:', error)
      throw new Error('No se pudo aprobar la coincidencia. Intente nuevamente.')
    }
  },

  /**
   * Rechazar una coincidencia sugerida
   * @param {Object} match - Datos del match a rechazar
   * @param {string} razon - Razón del rechazo
   * @returns {Promise<Object>} Resultado de la operación
   */
  async rechazarMatch(match, razon = '') {
    try {
      const url = new URL(ENDPOINTS.RECONCILIATION)
      url.searchParams.append('action', 'rechazar')

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ match, razon })
      })

      if (!response.ok) {
        throw new Error(`Error al rechazar coincidencia: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        success: true,
        message: data.message || 'Coincidencia rechazada correctamente',
        data: data
      }
    } catch (error) {
      console.error('[reconciliationActions.rechazarMatch] Error:', error)
      throw new Error('No se pudo rechazar la coincidencia. Intente nuevamente.')
    }
  },

  /**
   * Marcar movimiento como transferencia interna
   * @param {Object} movimiento - Datos del movimiento
   * @returns {Promise<Object>} Resultado de la operación
   */
  async marcarInterna(movimiento) {
    try {
      const url = new URL(ENDPOINTS.RECONCILIATION)
      url.searchParams.append('action', 'marcarInterna')

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ movimiento })
      })

      if (!response.ok) {
        throw new Error(`Error al marcar transferencia: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        success: true,
        message: data.message || 'Marcado como transferencia interna',
        data: data
      }
    } catch (error) {
      console.error('[reconciliationActions.marcarInterna] Error:', error)
      throw new Error('No se pudo marcar como transferencia interna. Intente nuevamente.')
    }
  },

  /**
   * Desmarcar transferencia interna
   * @param {Object} movimiento - Datos del movimiento
   * @returns {Promise<Object>} Resultado de la operación
   */
  async desmarcarInterna(movimiento) {
    try {
      const url = new URL(ENDPOINTS.RECONCILIATION)
      url.searchParams.append('action', 'desmarcarInterna')

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ movimiento })
      })

      if (!response.ok) {
        throw new Error(`Error al desmarcar transferencia: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        success: true,
        message: data.message || 'Desmarcado como transferencia interna',
        data: data
      }
    } catch (error) {
      console.error('[reconciliationActions.desmarcarInterna] Error:', error)
      throw new Error('No se pudo desmarcar. Intente nuevamente.')
    }
  },

  /**
   * Obtener detalles de una conciliación
   * @param {string} conciliacionId - ID de la conciliación
   * @returns {Promise<Object>} Detalles completos
   */
  async getDetalles(conciliacionId) {
    try {
      const baseUrl = ENDPOINTS.DASHBOARD_RECONCILIATION.split('?')[0]
      const url = new URL(baseUrl)
      url.searchParams.append('action', 'getDetalles')
      url.searchParams.append('conciliacionId', conciliacionId)

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString())

      if (!response.ok) {
        throw new Error(`Error al obtener detalles: ${response.statusText}`)
      }

      const data = await response.json()
      return data
    } catch (error) {
      console.error('[reconciliationActions.getDetalles] Error:', error)
      throw new Error('No se pudieron obtener los detalles. Intente nuevamente.')
    }
  },

  /**
   * Revertir una conciliación
   * @param {string} conciliacionId - ID de la conciliación
   * @param {string} motivo - Motivo de la reversión
   * @returns {Promise<Object>} Resultado de la operación
   */
  async revertir(conciliacionId, motivo = '') {
    try {
      const url = new URL(ENDPOINTS.RECONCILIATION)
      url.searchParams.append('action', 'revertir')

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ conciliacionId, motivo })
      })

      if (!response.ok) {
        throw new Error(`Error al revertir conciliación: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        success: true,
        message: data.message || 'Conciliación revertida correctamente',
        data: data
      }
    } catch (error) {
      console.error('[reconciliationActions.revertir] Error:', error)
      throw new Error('No se pudo revertir la conciliación. Intente nuevamente.')
    }
  },

  /**
   * Crear coincidencia manual
   * @param {Object} venta - Datos de la venta
   * @param {Object} banco - Datos del movimiento bancario
   * @returns {Promise<Object>} Resultado de la operación
   */
  async crearMatchManual(venta, banco) {
    try {
      const url = new URL(ENDPOINTS.RECONCILIATION)
      url.searchParams.append('action', 'matchManual')

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ venta, banco })
      })

      if (!response.ok) {
        throw new Error(`Error al crear coincidencia manual: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        success: true,
        message: data.message || 'Coincidencia manual creada correctamente',
        data: data
      }
    } catch (error) {
      console.error('[reconciliationActions.crearMatchManual] Error:', error)
      throw new Error('No se pudo crear la coincidencia manual. Intente nuevamente.')
    }
  },

  /**
   * Eliminar asociación de un documento banco
   * @param {string} bancoId - ID del documento banco
   * @param {number} asociacionIndex - Índice de la asociación a eliminar (opcional)
   * @param {string} tipo - Tipo de asociación a eliminar (opcional)
   * @returns {Promise<Object>} Resultado de la operación
   */
  async removeAsociacion(bancoId, asociacionIndex = null, tipo = null) {
    try {
      const baseUrl = ENDPOINTS.DASHBOARD_RECONCILIATION.split('?')[0]
      const url = new URL(baseUrl)
      url.searchParams.append('action', 'removeAsociacion')
      url.searchParams.append('bancoId', bancoId)

      if (asociacionIndex !== null) {
        url.searchParams.append('asociacionIndex', asociacionIndex)
      }

      if (tipo) {
        url.searchParams.append('tipo', tipo)
      }

      const apiKey = import.meta.env.VITE_DASHBOARD_API_KEY
      if (apiKey) {
        url.searchParams.append('key', apiKey)
      }

      const response = await fetchWithTimeout(url.toString())

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData.error || `Error al desvincular: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        success: true,
        message: data.message || 'Asociación eliminada correctamente',
        data: data
      }
    } catch (error) {
      console.error('[reconciliationActions.removeAsociacion] Error:', error)
      throw new Error(error.message || 'No se pudo eliminar la asociación. Intente nuevamente.')
    }
  }
}

export default reconciliationActionsService
