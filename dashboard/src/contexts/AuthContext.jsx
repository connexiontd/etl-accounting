import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import { ENDPOINTS } from '../config'

const AuthContext = createContext(null)

const TOKEN_KEY = 'token'
const USER_KEY = 'user'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Initialize from localStorage on mount
  useEffect(() => {
    const storedToken = localStorage.getItem(TOKEN_KEY)
    const storedUser = localStorage.getItem(USER_KEY)

    if (storedToken && storedUser) {
      try {
        setToken(storedToken)
        setUser(JSON.parse(storedUser))
      } catch (err) {
        console.error('[Auth] Error parsing stored user:', err)
        localStorage.removeItem(TOKEN_KEY)
        localStorage.removeItem(USER_KEY)
      }
    }

    setLoading(false)
  }, [])

  // Sync logout across tabs
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === TOKEN_KEY && !e.newValue) {
        setUser(null)
        setToken(null)
        setError(null)
      }
    }

    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [])

  const login = useCallback(async (email, password) => {
    setError(null)
    setLoading(true)

    try {
      const response = await fetch(ENDPOINTS.AUTH_LOGIN, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email, password })
      })

      if (!response.ok) {
        let errorMessage = 'Error de autenticación'
        if (response.status === 401) {
          errorMessage = 'Correo electrónico o contraseña incorrectos'
        } else if (response.status === 429) {
          errorMessage = 'Demasiados intentos. Por favor espera un momento'
        } else if (response.status >= 500) {
          errorMessage = 'Error del servidor. Intenta más tarde'
        }
        setError(errorMessage)
        setLoading(false)
        return { success: false, error: errorMessage }
      }

      const data = await response.json()

      if (data.success && data.token && data.user) {
        setToken(data.token)
        setUser(data.user)
        localStorage.setItem(TOKEN_KEY, data.token)
        localStorage.setItem(USER_KEY, JSON.stringify(data.user))
        setLoading(false)
        return { success: true }
      } else {
        const errorMessage = data.error || 'Error de autenticación'
        setError(errorMessage)
        setLoading(false)
        return { success: false, error: errorMessage }
      }
    } catch (err) {
      const errorMessage = 'Error de conexión con el servidor'
      setError(errorMessage)
      setLoading(false)
      return { success: false, error: errorMessage }
    }
  }, [])

  const logout = useCallback(() => {
    setUser(null)
    setToken(null)
    setError(null)
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  }, [])

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  const value = {
    user,
    token,
    loading,
    error,
    isAuthenticated: !!user && !!token,
    login,
    logout,
    clearError
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export default AuthContext
