/**
 * Learning Service
 *
 * Manages file detection learnings (filename → tienda + tipo patterns)
 * Features:
 * - Fetches learnings from backend
 * - Saves new learnings when user confirms/edits
 * - Fuzzy search using Levenshtein distance
 * - Local cache in localStorage (1 hour TTL)
 */

const BACKEND_URL = import.meta.env.VITE_API_URL || 'https://us-central1-gen-lang-client-0842380904.cloudfunctions.net'
const LEARNINGS_ENDPOINT = `${BACKEND_URL}/fileDetectionLearning/api/learnings`
const LEARNING_ENDPOINT = `${BACKEND_URL}/fileDetectionLearning/api/learning`

const CACHE_KEY = 'file_detection_learnings_cache'
const CACHE_DURATION = 60 * 60 * 1000 // 1 hour in milliseconds

/**
 * Calculate Levenshtein distance between two strings
 * Used for fuzzy matching of filenames
 */
function levenshteinDistance(str1, str2) {
  const m = str1.length
  const n = str2.length
  const dp = Array(m + 1).fill(null).map(() => Array(n + 1).fill(0))

  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (str1[i - 1] === str2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1]
      } else {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,    // deletion
          dp[i][j - 1] + 1,    // insertion
          dp[i - 1][j - 1] + 1 // substitution
        )
      }
    }
  }

  return dp[m][n]
}

/**
 * Extract tokens from filename for comparison
 * Splits by common delimiters: _ - . space
 */
function extractTokens(filename) {
  return filename
    .toLowerCase()
    .replace(/\.(pdf|xlsx?|csv|txt)$/i, '') // Remove extension
    .split(/[_\-.\s]+/)
    .filter(token => token.length > 2) // Ignore very short tokens
}

/**
 * Calculate similarity score between two filenames
 * Returns a score from 0 (no match) to 1 (perfect match)
 */
function calculateSimilarity(filename1, filename2) {
  const name1 = filename1.toLowerCase()
  const name2 = filename2.toLowerCase()

  // Exact match
  if (name1 === name2) return 1.0

  // Levenshtein distance (normalized)
  const maxLen = Math.max(name1.length, name2.length)
  const distance = levenshteinDistance(name1, name2)
  const levScore = 1 - (distance / maxLen)

  // Token overlap score
  const tokens1 = extractTokens(filename1)
  const tokens2 = extractTokens(filename2)

  if (tokens1.length === 0 || tokens2.length === 0) {
    return levScore
  }

  const commonTokens = tokens1.filter(t1 =>
    tokens2.some(t2 => t1 === t2 || levenshteinDistance(t1, t2) <= 1)
  )

  const tokenScore = commonTokens.length / Math.max(tokens1.length, tokens2.length)

  // Combined score (weighted average)
  return (levScore * 0.6) + (tokenScore * 0.4)
}

/**
 * Get learnings from cache or backend
 */
async function getLearnings(forceRefresh = false) {
  try {
    // Check cache first
    if (!forceRefresh) {
      const cached = localStorage.getItem(CACHE_KEY)
      if (cached) {
        const { data, timestamp } = JSON.parse(cached)
        const age = Date.now() - timestamp

        if (age < CACHE_DURATION) {
          console.log(`[LearningService] Using cached learnings (${Math.round(age / 1000)}s old)`)
          return data
        }
      }
    }

    // Fetch from backend
    console.log('[LearningService] Fetching learnings from backend...')
    const response = await fetch(LEARNINGS_ENDPOINT, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json'
      }
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    const result = await response.json()

    if (!result.success) {
      throw new Error(result.error || 'Failed to fetch learnings')
    }

    // Cache the result
    const cacheData = {
      data: result.learnings,
      timestamp: Date.now()
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(cacheData))

    console.log(`[LearningService] Fetched ${result.learnings.length} learnings from backend`)
    return result.learnings

  } catch (error) {
    console.error('[LearningService] Error fetching learnings:', error)

    // Try to return cached data even if expired
    const cached = localStorage.getItem(CACHE_KEY)
    if (cached) {
      const { data } = JSON.parse(cached)
      console.warn('[LearningService] Using expired cache due to fetch error')
      return data
    }

    return [] // Return empty array if no cache available
  }
}

/**
 * Save a new learning to backend
 */
async function saveLearning(filename, tienda, tipo, user = 'unknown') {
  try {
    console.log(`[LearningService] Saving learning: ${filename} → ${tienda} / ${tipo}`)

    const response = await fetch(LEARNING_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        filename,
        tienda,
        tipo,
        user
      })
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }

    const result = await response.json()

    if (!result.success) {
      throw new Error(result.error || 'Failed to save learning')
    }

    // Invalidate cache
    localStorage.removeItem(CACHE_KEY)

    console.log('[LearningService] Learning saved successfully:', result.learning)
    return result.learning

  } catch (error) {
    console.error('[LearningService] Error saving learning:', error)
    throw error
  }
}

/**
 * Search for similar filenames in learnings
 * Returns best match if confidence > threshold
 */
async function searchSimilarFilename(filename, threshold = 0.7) {
  try {
    const learnings = await getLearnings()

    if (learnings.length === 0) {
      console.log('[LearningService] No learnings available yet')
      return null
    }

    // Calculate similarity scores for all learnings
    const matches = learnings.map(learning => ({
      ...learning,
      similarity: calculateSimilarity(filename, learning.filename)
    }))

    // Sort by similarity (descending)
    matches.sort((a, b) => b.similarity - a.similarity)

    const bestMatch = matches[0]

    if (bestMatch.similarity >= threshold) {
      console.log(`[LearningService] Found similar filename: ${bestMatch.filename} (similarity: ${bestMatch.similarity.toFixed(2)})`)
      return {
        tienda: bestMatch.tienda,
        tipo: bestMatch.tipo,
        confidence: bestMatch.similarity,
        matchedFilename: bestMatch.filename
      }
    }

    console.log(`[LearningService] No similar filename found (best: ${bestMatch.similarity.toFixed(2)}, threshold: ${threshold})`)
    return null

  } catch (error) {
    console.error('[LearningService] Error searching similar filename:', error)
    return null
  }
}

/**
 * Clear cache (useful for debugging)
 */
function clearCache() {
  localStorage.removeItem(CACHE_KEY)
  console.log('[LearningService] Cache cleared')
}

/**
 * Get cache info (useful for debugging)
 */
function getCacheInfo() {
  const cached = localStorage.getItem(CACHE_KEY)
  if (!cached) {
    return { exists: false }
  }

  const { data, timestamp } = JSON.parse(cached)
  const age = Date.now() - timestamp

  return {
    exists: true,
    count: data.length,
    ageSeconds: Math.round(age / 1000),
    isExpired: age >= CACHE_DURATION
  }
}

export default {
  getLearnings,
  saveLearning,
  searchSimilarFilename,
  clearCache,
  getCacheInfo,

  // Export utilities for testing
  _utils: {
    levenshteinDistance,
    extractTokens,
    calculateSimilarity
  }
}
