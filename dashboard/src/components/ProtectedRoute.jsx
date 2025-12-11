import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

/**
 * PROTECTED ROUTE - Rediseñado para respetar el sistema de temas
 *
 * Usa CSS variables del tema global para:
 * - Fondo adaptativo (gris medio, claro u oscuro)
 * - Spinner con colores corporativos (dorado)
 * - Transiciones suaves
 */

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()

  // Show loading spinner while checking authentication
  if (loading) {
    return (
      <>
        <div className="protected-route-loading">
          <div className="spinner-container">
            <div className="spinner-ring"></div>
            <div className="spinner-logo">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="4" y="2" width="16" height="20" rx="1"></rect>
                <path d="M9 22v-4h6v4"></path>
                <path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"></path>
              </svg>
            </div>
          </div>
          <p className="loading-text">Verificando acceso...</p>
        </div>

        <style>{`
          .protected-route-loading {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            gap: 2rem;
            min-height: 100vh;
            background: var(--bg-primary);
            transition: background var(--transition-normal);
          }

          .spinner-container {
            position: relative;
            width: 80px;
            height: 80px;
          }

          .spinner-ring {
            position: absolute;
            width: 100%;
            height: 100%;
            border: 3px solid transparent;
            border-top-color: var(--accent-primary);
            border-right-color: var(--accent-secondary);
            border-radius: 50%;
            animation: spin 1s cubic-bezier(0.68, -0.55, 0.27, 1.55) infinite;
          }

          .spinner-logo {
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            color: var(--accent-primary);
            animation: pulse 2s ease-in-out infinite;
          }

          .loading-text {
            font-size: 0.95rem;
            font-weight: 500;
            color: var(--text-secondary);
            letter-spacing: 0.02em;
            animation: fadeInOut 2s ease-in-out infinite;
          }

          @keyframes spin {
            0% {
              transform: rotate(0deg);
              border-width: 3px;
            }
            50% {
              border-width: 5px;
            }
            100% {
              transform: rotate(360deg);
              border-width: 3px;
            }
          }

          @keyframes pulse {
            0%, 100% {
              opacity: 1;
              transform: translate(-50%, -50%) scale(1);
            }
            50% {
              opacity: 0.7;
              transform: translate(-50%, -50%) scale(0.95);
            }
          }

          @keyframes fadeInOut {
            0%, 100% {
              opacity: 0.5;
            }
            50% {
              opacity: 1;
            }
          }

          /* Reduced motion para accesibilidad */
          @media (prefers-reduced-motion: reduce) {
            .spinner-ring {
              animation: spin 2s linear infinite;
            }
            .spinner-logo,
            .loading-text {
              animation: none;
              opacity: 1;
            }
          }
        `}</style>
      </>
    )
  }

  // If not authenticated, redirect to login page
  // Save the current location so we can redirect back after login
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // If authenticated, render the protected content
  return children
}

export default ProtectedRoute
