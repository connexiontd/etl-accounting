/**
 * Error Boundary Component
 * Catches JavaScript errors anywhere in the child component tree
 * Logs errors and displays a fallback UI
 */

import React from 'react';
import PropTypes from 'prop-types';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null
    };
  }

  static getDerivedStateFromError(error) {
    // Update state so the next render will show the fallback UI
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    // Log error details for debugging
    console.error('[ErrorBoundary] Caught error:', error);
    console.error('[ErrorBoundary] Error info:', errorInfo);

    this.setState({
      error,
      errorInfo
    });

    // Send error to logging service (if configured)
    if (this.props.onError) {
      this.props.onError(error, errorInfo);
    }
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null
    });
  };

  handleGoHome = () => {
    window.location.href = '/';
  };

  render() {
    if (this.state.hasError) {
      // Fallback UI
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-primary)',
          padding: '2rem'
        }}>
          <div style={{
            maxWidth: '600px',
            width: '100%',
            background: 'var(--bg-tertiary)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '2rem',
            boxShadow: 'var(--shadow-lg)'
          }}>
            {/* Icon and Title */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
              marginBottom: '1.5rem',
              color: 'var(--error)'
            }}>
              <AlertTriangle size={48} />
              <div>
                <h1 style={{
                  fontSize: '1.75rem',
                  fontWeight: '700',
                  margin: 0,
                  color: 'var(--text-primary)'
                }}>
                  Algo salió mal
                </h1>
                <p style={{
                  margin: '0.25rem 0 0 0',
                  color: 'var(--text-secondary)',
                  fontSize: '0.95rem'
                }}>
                  Ocurrió un error inesperado en la aplicación
                </p>
              </div>
            </div>

            {/* Error Details (only in development) */}
            {import.meta.env.DEV && this.state.error && (
              <div style={{
                marginBottom: '1.5rem',
                padding: '1rem',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px'
              }}>
                <h3 style={{
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  marginBottom: '0.5rem',
                  color: 'var(--text-secondary)'
                }}>
                  Detalles del Error:
                </h3>
                <pre style={{
                  margin: 0,
                  fontSize: '0.85rem',
                  color: 'var(--error)',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word'
                }}>
                  {this.state.error.toString()}
                </pre>
                {this.state.errorInfo && (
                  <details style={{ marginTop: '0.5rem' }}>
                    <summary style={{
                      cursor: 'pointer',
                      fontSize: '0.85rem',
                      color: 'var(--text-tertiary)',
                      marginBottom: '0.5rem'
                    }}>
                      Stack Trace
                    </summary>
                    <pre style={{
                      margin: 0,
                      fontSize: '0.75rem',
                      color: 'var(--text-tertiary)',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      maxHeight: '200px',
                      overflow: 'auto'
                    }}>
                      {this.state.errorInfo.componentStack}
                    </pre>
                  </details>
                )}
              </div>
            )}

            {/* User-friendly message */}
            <p style={{
              marginBottom: '1.5rem',
              color: 'var(--text-secondary)',
              lineHeight: '1.6'
            }}>
              No te preocupes, tus datos están seguros. Puedes intentar recargar la página o volver al inicio.
            </p>

            {/* Actions */}
            <div style={{
              display: 'flex',
              gap: '1rem',
              flexWrap: 'wrap'
            }}>
              <button
                onClick={this.handleReset}
                className="btn btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <RefreshCw size={18} />
                Intentar de Nuevo
              </button>
              <button
                onClick={this.handleGoHome}
                className="btn btn-secondary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <Home size={18} />
                Ir al Inicio
              </button>
            </div>

            {/* Support message */}
            <div style={{
              marginTop: '1.5rem',
              paddingTop: '1.5rem',
              borderTop: '1px solid var(--border-color)',
              fontSize: '0.85rem',
              color: 'var(--text-tertiary)'
            }}>
              <p style={{ margin: 0 }}>
                Si el problema persiste, contacta al equipo de soporte técnico.
              </p>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

ErrorBoundary.propTypes = {
  children: PropTypes.node.isRequired,
  onError: PropTypes.func
};

ErrorBoundary.defaultProps = {
  onError: null
};

export default ErrorBoundary;
