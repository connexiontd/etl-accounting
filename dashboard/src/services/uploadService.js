/**
 * Upload Service
 *
 * Handles file upload to backend with:
 * - Base64 encoding for file transmission
 * - Dual progress tracking (Phase 1: Upload, Phase 2: Processing)
 * - Batch sequential upload
 * - Job status polling
 */

const BACKEND_URL = import.meta.env.VITE_API_URL || 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net'
const UPLOAD_ENDPOINT = `${BACKEND_URL}/processAccountingETL/async`
const STATUS_ENDPOINT = `${BACKEND_URL}/processAccountingETL/status`

// Polling configuration
const POLL_INTERVAL = 2000 // 2 seconds
const MAX_POLL_TIME = 300000 // 5 minutes

/**
 * Convert File to base64 string
 * @param {File} file - File object
 * @returns {Promise<string>} Base64 encoded file
 */
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      // Extract base64 data (remove data:mime;base64, prefix)
      const base64 = reader.result.split(',')[1]
      resolve(base64)
    }

    reader.onerror = (error) => {
      reject(new Error(`Error reading file: ${error.message}`))
    }

    reader.readAsDataURL(file)
  })
}

/**
 * Map tipo from UI to backend format
 * UI: banco, pos, venta, transacciones
 * Backend: BANCO, POS, VENTA, GASTO
 */
function mapTipoToBackend(tipo) {
  const mapping = {
    'banco': 'BANCO',
    'pos': 'POS',
    'venta': 'VENTA',
    'transacciones': 'GASTO' // transacciones maps to GASTO in backend
  }
  return mapping[tipo.toLowerCase()] || 'GASTO'
}

/**
 * Map tienda from UI to backend format
 * UI: F. Plastic, P. Norte, P. Centro, P. Sur
 * Backend: Ferreplastic, Pinco Norte, Pinco Centro, Pinco Sur
 */
function mapTiendaToBackend(tienda) {
  const mapping = {
    'F. Plastic': 'Ferreplastic',
    'P. Norte': 'Pinco Norte',
    'P. Centro': 'Pinco Centro',
    'P. Sur': 'Pinco Sur'
  }
  return mapping[tienda] || tienda
}

/**
 * Upload a single file to backend
 * @param {File} file - File object
 * @param {string} tipo - File type (banco, pos, venta, transacciones)
 * @param {string} tienda - Store name
 * @param {string} banco - Bank name (optional, only for tipo=banco)
 * @param {Function} onProgress - Progress callback (0-100)
 * @returns {Promise<Object>} Upload result with jobId
 */
async function uploadFile(file, tipo, tienda, banco = null, onProgress = null) {
  try {
    console.log(`[Upload] Starting upload: ${file.name}`)

    // Phase 1: Encoding to base64 (0-50%)
    if (onProgress) onProgress({ phase: 1, progress: 0, message: 'Codificando archivo...' })

    const base64Data = await fileToBase64(file)

    if (onProgress) onProgress({ phase: 1, progress: 50, message: 'Enviando al servidor...' })

    // Phase 1: Upload to backend (50-100%)
    const payload = {
      fileName: file.name,
      fileData: base64Data,
      tipo: mapTipoToBackend(tipo),
      org: mapTiendaToBackend(tienda), // Backend expects 'org' not 'store'
      fecha: new Date().toISOString().split('T')[0] // YYYY-MM-DD
    }

    // Agregar banco si está presente y tipo es BANCO
    if (banco && banco !== 'seleccionar' && tipo.toLowerCase() === 'banco') {
      payload.banco = banco
      console.log(`[Upload] Including banco: ${banco}`)
    }

    const response = await fetch(UPLOAD_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      throw new Error(errorData.error || `HTTP ${response.status}: ${response.statusText}`)
    }

    const result = await response.json()

    if (!result.success) {
      throw new Error(result.error || 'Upload failed')
    }

    if (onProgress) onProgress({ phase: 1, progress: 100, message: 'Archivo enviado' })

    console.log(`[Upload] File uploaded successfully, jobId: ${result.jobId}`)

    return {
      success: true,
      jobId: result.jobId,
      fileName: file.name
    }

  } catch (error) {
    console.error(`[Upload] Error uploading ${file.name}:`, error)
    throw error
  }
}

/**
 * Calculate progress percentage based on job stages
 * @param {Object} stages - Job stages object
 * @returns {number} Progress percentage (0-100)
 */
function calculateProgress(stages) {
  if (!stages) return 0

  const stageWeights = {
    upload: 15,
    split: 10,
    process: 40,
    aggregate: 10,
    insert: 20,
    finalize: 5
  }

  let totalProgress = 0

  for (const [stageName, stageData] of Object.entries(stages)) {
    const weight = stageWeights[stageName] || 0

    if (stageData.status === 'completed') {
      totalProgress += weight
    } else if (stageData.status === 'in_progress') {
      // If stage has processed/total, calculate partial progress
      if (stageData.processed !== undefined && stageData.total !== undefined && stageData.total > 0) {
        const stageProgress = (stageData.processed / stageData.total)
        totalProgress += weight * stageProgress
      } else {
        // No detailed progress, assume 50% of stage
        totalProgress += weight * 0.5
      }
    }
  }

  return Math.min(Math.round(totalProgress), 100)
}

/**
 * Get current stage name and details
 * @param {Object} stages - Job stages object
 * @returns {Object} Current stage info
 */
function getCurrentStage(stages) {
  if (!stages) return { name: 'Iniciando...', detail: '' }

  const stageNames = {
    upload: 'Subiendo archivo',
    split: 'Dividiendo documento',
    process: 'Procesando con IA',
    aggregate: 'Agregando datos',
    insert: 'Insertando en base de datos',
    finalize: 'Finalizando'
  }

  // Find first in_progress stage
  for (const [stageName, stageData] of Object.entries(stages)) {
    if (stageData.status === 'in_progress') {
      let detail = ''
      if (stageName === 'process' && stageData.processed !== undefined && stageData.total !== undefined) {
        detail = `(${stageData.processed}/${stageData.total} páginas)`
      } else if (stageData.processed !== undefined && stageData.total !== undefined) {
        detail = `(${stageData.processed}/${stageData.total})`
      }
      return {
        name: stageNames[stageName] || stageName,
        detail,
        stageName
      }
    }
  }

  // If no in_progress, find last completed
  const stageOrder = ['upload', 'split', 'process', 'aggregate', 'insert', 'finalize']
  for (let i = stageOrder.length - 1; i >= 0; i--) {
    const stageName = stageOrder[i]
    if (stages[stageName]?.status === 'completed') {
      return {
        name: stageNames[stageName] || stageName,
        detail: '✓',
        stageName
      }
    }
  }

  return { name: 'Iniciando...', detail: '', stageName: 'pending' }
}

/**
 * Poll job status until completion
 * @param {string} jobId - Job ID to poll
 * @param {Function} onProgress - Progress callback
 * @returns {Promise<Object>} Final job status
 */
async function pollJobStatus(jobId, onProgress = null) {
  const startTime = Date.now()

  return new Promise((resolve, reject) => {
    const poll = async () => {
      try {
        // Check if max poll time exceeded
        if (Date.now() - startTime > MAX_POLL_TIME) {
          reject(new Error('Timeout: Job processing exceeded maximum time'))
          return
        }

        // Fetch job status
        const response = await fetch(`${STATUS_ENDPOINT}/${jobId}`)

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}: ${response.statusText}`)
        }

        const result = await response.json()

        if (!result.success) {
          throw new Error(result.error || 'Failed to get job status')
        }

        // Backend returns job data directly (not wrapped in 'job' key)
        const job = result

        // Check if job is complete FIRST
        if (job.status === 'completed') {
          // Send final 100% completion message
          if (onProgress) {
            onProgress({
              phase: 2,
              progress: 100,
              message: 'Completado',
              status: job.status,
              stages: job.stages,
              currentStage: { name: 'Completado', detail: '✓', stageName: 'completed' }
            })
          }
          console.log(`[Upload] Job ${jobId} completed successfully`)
          resolve(job)
          return
        }

        // Calculate real progress from stages
        const progressPercent = calculateProgress(job.stages)
        const currentStage = getCurrentStage(job.stages)

        // Update progress (Phase 2: Processing with real data)
        if (onProgress) {
          onProgress({
            phase: 2,
            progress: progressPercent,
            message: `${currentStage.name} ${currentStage.detail}`.trim(),
            status: job.status,
            stages: job.stages,
            currentStage
          })
        }

        if (job.status === 'failed') {
          console.error(`[Upload] Job ${jobId} failed:`, job.errors)
          reject(new Error(job.errors?.[0]?.message || 'Job processing failed'))
          return
        }

        // Continue polling
        setTimeout(poll, POLL_INTERVAL)

      } catch (error) {
        console.error(`[Upload] Error polling job ${jobId}:`, error)
        reject(error)
      }
    }

    // Start polling
    poll()
  })
}

/**
 * Upload and process a single file with full tracking
 * @param {File} file - File object
 * @param {string} tipo - File type
 * @param {string} tienda - Store name
 * @param {string} banco - Bank name (optional)
 * @param {Function} onProgress - Progress callback
 * @returns {Promise<Object>} Final result
 */
async function uploadAndTrackFile(file, tipo, tienda, banco = null, onProgress = null) {
  try {
    // Phase 1: Upload file
    const uploadResult = await uploadFile(file, tipo, tienda, banco, onProgress)

    // Phase 2: Poll for processing status
    const jobResult = await pollJobStatus(uploadResult.jobId, onProgress)

    return {
      success: true,
      fileName: file.name,
      jobId: uploadResult.jobId,
      result: jobResult
    }

  } catch (error) {
    console.error(`[Upload] Error in uploadAndTrackFile for ${file.name}:`, error)
    throw error
  }
}

/**
 * Upload multiple files sequentially (batch)
 * Files are uploaded one by one to ensure proper cross-comparison
 *
 * @param {Array} files - Array of file objects {file, tipo, tienda, banco, id}
 * @param {Function} onFileProgress - Progress callback per file
 * @param {Function} onBatchProgress - Overall batch progress callback
 * @returns {Promise<Array>} Results for all files
 */
async function uploadBatch(files, onFileProgress = null, onBatchProgress = null) {
  console.log(`[Upload] Starting batch upload of ${files.length} files`)

  const results = []

  for (let i = 0; i < files.length; i++) {
    const fileObj = files[i]

    try {
      // Update batch progress
      if (onBatchProgress) {
        onBatchProgress({
          current: i + 1,
          total: files.length,
          currentFile: fileObj.name,
          percentage: Math.round(((i) / files.length) * 100)
        })
      }

      // Upload and track file (incluye banco si existe)
      const result = await uploadAndTrackFile(
        fileObj.file,
        fileObj.tipo,
        fileObj.tienda,
        fileObj.banco || null, // Pasar banco si existe
        (progress) => {
          if (onFileProgress) {
            onFileProgress({
              fileId: fileObj.id,
              fileName: fileObj.name,
              ...progress
            })
          }
        }
      )

      results.push({
        fileId: fileObj.id,
        fileName: fileObj.name,
        success: true,
        result
      })

      console.log(`[Upload] File ${i + 1}/${files.length} completed: ${fileObj.name}`)

    } catch (error) {
      console.error(`[Upload] Error uploading file ${fileObj.name}:`, error)

      results.push({
        fileId: fileObj.id,
        fileName: fileObj.name,
        success: false,
        error: error.message
      })
    }
  }

  // Final batch progress
  if (onBatchProgress) {
    onBatchProgress({
      current: files.length,
      total: files.length,
      currentFile: null,
      percentage: 100,
      completed: true
    })
  }

  console.log(`[Upload] Batch upload completed: ${results.filter(r => r.success).length}/${files.length} successful`)

  return results
}

export default {
  uploadFile,
  pollJobStatus,
  uploadAndTrackFile,
  uploadBatch
}
