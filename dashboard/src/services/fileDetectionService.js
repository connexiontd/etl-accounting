/**
 * File Detection Service
 *
 * Handles automatic detection of tienda and tipo from filename using:
 * 1. Learning system (fuzzy search for similar filenames)
 * 2. Haiku API (AI-based detection if no learning match)
 *
 * Detection is based ONLY on filename, not file content.
 */

import learningService from './learningService'

const BACKEND_URL = import.meta.env.VITE_API_URL || 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net'

// Valid values for tipo and tienda
const VALID_TIPOS = ['banco', 'pos', 'venta', 'transacciones']
const VALID_TIENDAS = ['F. Plastic', 'P. Norte', 'P. Centro', 'P. Sur']

/**
 * Call Haiku API to detect tienda and tipo from filename
 * Uses Claude Haiku 3.5 for fast, cost-effective inference
 */
async function detectWithHaiku(filename) {
  const HAIKU_ENDPOINT = `${BACKEND_URL}/processAccountingETL/detect-filename`

  try {
    console.log(`[FileDetection] Calling Haiku API for: ${filename}`)

    const response = await fetch(HAIKU_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ filename })
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    const result = await response.json()

    if (!result.success) {
      throw new Error(result.error || 'Failed to detect filename')
    }

    console.log(`[FileDetection] Haiku detected:`, result.detection)

    return {
      tienda: result.detection.tienda,
      tipo: result.detection.tipo,
      confidence: result.detection.confidence || 0.5,
      reasoning: result.detection.reasoning || null,
      source: 'haiku'
    }

  } catch (error) {
    console.error('[FileDetection] Haiku API error:', error)
    throw error
  }
}

/**
 * Validate detection result
 * Ensures tienda and tipo are valid values
 */
function validateDetection(detection) {
  if (!detection) return false

  const { tienda, tipo } = detection

  // Validate tipo
  if (!tipo || !VALID_TIPOS.includes(tipo.toLowerCase())) {
    console.warn(`[FileDetection] Invalid tipo: ${tipo}`)
    return false
  }

  // Validate tienda
  if (!tienda || !VALID_TIENDAS.includes(tienda)) {
    console.warn(`[FileDetection] Invalid tienda: ${tienda}`)
    return false
  }

  return true
}

/**
 * Detect tienda and tipo from filename
 *
 * Algorithm:
 * 1. Search learning system for similar filename (fuzzy match)
 * 2. If match found with confidence >= 0.7, use it
 * 3. If no match, call Haiku API
 * 4. Return detection result with confidence and source
 *
 * @param {string} filename - The filename to analyze
 * @param {number} threshold - Minimum confidence threshold (default 0.7)
 * @returns {Promise<Object|null>} Detection result or null if failed
 */
async function detectFileMetadata(filename, threshold = 0.7) {
  try {
    console.log(`[FileDetection] Starting detection for: ${filename}`)

    // Step 1: Check learning system first
    const learningMatch = await learningService.searchSimilarFilename(filename, threshold)

    if (learningMatch) {
      console.log(`[FileDetection] Found learning match (confidence: ${learningMatch.confidence.toFixed(2)})`)

      const detection = {
        tienda: learningMatch.tienda,
        tipo: learningMatch.tipo,
        confidence: learningMatch.confidence,
        matchedFilename: learningMatch.matchedFilename,
        source: 'learning'
      }

      if (validateDetection(detection)) {
        return detection
      } else {
        console.warn('[FileDetection] Learning match validation failed, falling back to Haiku')
      }
    }

    // Step 2: No learning match, call Haiku API
    console.log('[FileDetection] No learning match found, calling Haiku API')

    const haikuDetection = await detectWithHaiku(filename)

    if (validateDetection(haikuDetection)) {
      return haikuDetection
    } else {
      console.warn('[FileDetection] Haiku detection validation failed')
      return null
    }

  } catch (error) {
    console.error('[FileDetection] Error during detection:', error)
    return null
  }
}

/**
 * Save detection to learning system
 * Called when user confirms or edits the detection
 *
 * @param {string} filename - Original filename
 * @param {string} tienda - Confirmed tienda
 * @param {string} tipo - Confirmed tipo
 * @param {string} user - User identifier (optional)
 */
async function saveDetectionToLearning(filename, tienda, tipo, user = 'unknown') {
  try {
    console.log(`[FileDetection] Saving to learning system: ${filename} → ${tienda} / ${tipo}`)

    await learningService.saveLearning(filename, tienda, tipo, user)

    console.log('[FileDetection] Successfully saved to learning system')
    return true

  } catch (error) {
    console.error('[FileDetection] Error saving to learning system:', error)
    return false
  }
}

/**
 * Batch detect metadata for multiple files
 * Processes files in parallel for efficiency
 *
 * @param {Array<Object>} files - Array of file objects with {id, name}
 * @param {Function} onProgress - Callback for progress updates
 * @returns {Promise<Array>} Array of detection results
 */
async function batchDetectFiles(files, onProgress = null) {
  console.log(`[FileDetection] Starting batch detection for ${files.length} files`)

  const results = []

  // Process files in parallel (max 3 concurrent)
  const CONCURRENT_LIMIT = 3

  for (let i = 0; i < files.length; i += CONCURRENT_LIMIT) {
    const batch = files.slice(i, i + CONCURRENT_LIMIT)

    const batchResults = await Promise.all(
      batch.map(async (file) => {
        const detection = await detectFileMetadata(file.name)

        if (onProgress) {
          onProgress({
            fileId: file.id,
            filename: file.name,
            detection,
            progress: ((i + batch.indexOf(file) + 1) / files.length) * 100
          })
        }

        return {
          fileId: file.id,
          filename: file.name,
          detection
        }
      })
    )

    results.push(...batchResults)
  }

  console.log(`[FileDetection] Batch detection completed: ${results.length} files`)
  return results
}

/**
 * Get detection statistics
 * Useful for monitoring system performance
 */
async function getDetectionStats() {
  try {
    const cacheInfo = learningService.getCacheInfo()

    return {
      learningCacheExists: cacheInfo.exists,
      learningCacheCount: cacheInfo.count || 0,
      learningCacheAge: cacheInfo.ageSeconds || 0,
      learningCacheExpired: cacheInfo.isExpired || false
    }
  } catch (error) {
    console.error('[FileDetection] Error getting stats:', error)
    return null
  }
}

export default {
  detectFileMetadata,
  saveDetectionToLearning,
  batchDetectFiles,
  getDetectionStats,

  // Export constants for testing
  VALID_TIPOS,
  VALID_TIENDAS
}
