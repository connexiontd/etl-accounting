import React, { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'

/**
 * LOGIN PAGE - Modern Two-Column Design
 *
 * Diseño: Gris corporativo + Amarillo pastel
 * Inspirado en diseños modernos de ERP
 */

const LoginPage = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, isAuthenticated, loading: authLoading, error: authError, clearError } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [localError, setLocalError] = useState(null)
  const [loginAttempts, setLoginAttempts] = useState(0)
  const [cooldownUntil, setCooldownUntil] = useState(null)

  // Load remembered email on mount
  useEffect(() => {
    const rememberedEmail = localStorage.getItem('remembered_email')
    if (rememberedEmail) {
      setEmail(rememberedEmail)
      setRememberMe(true)
    }

    // Load login attempts from sessionStorage
    const attempts = sessionStorage.getItem('login_attempts')
    const cooldown = sessionStorage.getItem('login_cooldown')
    if (attempts) setLoginAttempts(parseInt(attempts))
    if (cooldown) {
      const cooldownTime = parseInt(cooldown)
      if (cooldownTime > Date.now()) {
        setCooldownUntil(cooldownTime)
      } else {
        sessionStorage.removeItem('login_cooldown')
        sessionStorage.removeItem('login_attempts')
      }
    }
  }, [])

  // Cooldown timer
  useEffect(() => {
    if (cooldownUntil) {
      const interval = setInterval(() => {
        if (Date.now() >= cooldownUntil) {
          setCooldownUntil(null)
          setLoginAttempts(0)
          sessionStorage.removeItem('login_cooldown')
          sessionStorage.removeItem('login_attempts')
          setLocalError(null)
        }
      }, 1000)
      return () => clearInterval(interval)
    }
  }, [cooldownUntil])

  useEffect(() => {
    if (isAuthenticated && !authLoading) {
      const from = location.state?.from?.pathname || '/dashboards'
      navigate(from, { replace: true })
    }
  }, [isAuthenticated, authLoading, navigate, location])

  useEffect(() => {
    if (localError || authError) {
      setLocalError(null)
      clearError()
    }
  }, [email, password, clearError])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLocalError(null)

    // Check cooldown
    if (cooldownUntil && Date.now() < cooldownUntil) {
      const secondsLeft = Math.ceil((cooldownUntil - Date.now()) / 1000)
      setLocalError(`Demasiados intentos fallidos. Espera ${secondsLeft} segundos`)
      return
    }

    // Email validation with regex
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!email.trim()) {
      setLocalError('Por favor ingrese su correo electrónico')
      return
    }

    if (!emailRegex.test(email.trim())) {
      setLocalError('Por favor ingrese un correo electrónico válido')
      return
    }

    if (!password.trim()) {
      setLocalError('Por favor ingrese su contraseña')
      return
    }

    setIsLoading(true)

    const result = await login(email.trim(), password, rememberMe)

    setIsLoading(false)

    if (result.success) {
      // Reset login attempts on success
      setLoginAttempts(0)
      sessionStorage.removeItem('login_attempts')
      sessionStorage.removeItem('login_cooldown')

      // Save email to localStorage if "remember me" is checked
      if (rememberMe) {
        localStorage.setItem('remembered_email', email.trim())
      } else {
        localStorage.removeItem('remembered_email')
      }

      const from = location.state?.from?.pathname || '/dashboards'
      navigate(from, { replace: true })
    } else {
      // Increment login attempts
      const newAttempts = loginAttempts + 1
      setLoginAttempts(newAttempts)
      sessionStorage.setItem('login_attempts', newAttempts.toString())

      // Apply cooldown after 5 failed attempts
      if (newAttempts >= 5) {
        const cooldownTime = Date.now() + 60000 // 60 seconds
        setCooldownUntil(cooldownTime)
        sessionStorage.setItem('login_cooldown', cooldownTime.toString())
        setLocalError('Demasiados intentos fallidos. Espera 60 segundos antes de intentar nuevamente')
      } else {
        setLocalError(`${result.error} (Intento ${newAttempts}/5)`)
      }
    }
  }

  const error = localError || authError

  if (authLoading) {
    return (
      <div className="login-container">
        <div className="login-loading">
          <div className="spinner"></div>
        </div>
        <style>{globalStyles}</style>
      </div>
    )
  }

  return (
    <>
      <div className="login-container">
        {/* Left Panel - Branding */}
        <div className="login-branding">
          <div className="branding-content">
            {/* Logo */}
            <div className="brand-logo">
              <div className="logo-icon">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="4" y="2" width="16" height="20" rx="1"></rect>
                  <path d="M9 22v-4h6v4"></path>
                  <path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"></path>
                </svg>
              </div>
              <span className="logo-text">Ferreplastic ETL</span>
            </div>

            {/* Hero Text */}
            <div className="hero-section">
              <h1 className="hero-title">
                El futuro de la<br />
                gestión contable
              </h1>
              <p className="hero-description">
                Concilia automáticamente tus transacciones bancarias con inteligencia artificial de última generación
              </p>
            </div>

            {/* Features */}
            <div className="features-list">
              <div className="feature-item">
                <svg className="feature-icon" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"></path>
                </svg>
                <span>Conciliación automática</span>
              </div>
              <div className="feature-item">
                <svg className="feature-icon" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"></path>
                </svg>
                <span>Procesamiento en tiempo real</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Panel - Form */}
        <div className="login-form-panel">
          <div className="form-container">
            {/* Mobile Logo */}
            <div className="mobile-logo">
              <div className="logo-icon-mobile">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="4" y="2" width="16" height="20" rx="1"></rect>
                  <path d="M9 22v-4h6v4"></path>
                  <path d="M8 6h.01M16 6h.01M12 6h.01"></path>
                </svg>
              </div>
              <span className="logo-text-mobile">Ferreplastic ETL</span>
            </div>

            {/* Header */}
            <div className="form-header">
              <h2 className="form-title">Iniciar sesión</h2>
              <p className="form-subtitle">Accede a tu panel de control</p>
            </div>

            {/* Error */}
            {error && (
              <div className="error-box">
                <svg className="error-icon" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"></path>
                </svg>
                {error}
              </div>
            )}

            {/* Form */}
            <form className="login-form" onSubmit={handleSubmit}>
              {/* Email */}
              <div className="form-field">
                <label htmlFor="email" className="field-label">
                  Correo electrónico
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="field-input"
                  placeholder="tu@correo.com"
                  autoComplete="email"
                  disabled={isLoading}
                  required
                />
              </div>

              {/* Password */}
              <div className="form-field">
                <div className="field-label-row">
                  <label htmlFor="password" className="field-label">
                    Contraseña
                  </label>
                  {/* TODO: Implement password recovery flow
                  <button
                    type="button"
                    className="forgot-password-btn"
                    onClick={() => {}}
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                  */}
                </div>
                <div className="password-wrapper">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="field-input"
                    placeholder="••••••••"
                    autoComplete="current-password"
                    disabled={isLoading}
                    required
                  />
                  <button
                    type="button"
                    className="toggle-password-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? (
                      <svg className="eye-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"></path>
                      </svg>
                    ) : (
                      <svg className="eye-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"></path>
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* Remember Me */}
              <div className="remember-me">
                <input
                  id="remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="remember-checkbox"
                />
                <label htmlFor="remember" className="remember-label">
                  Recordar mis credenciales
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                className="submit-btn"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <div className="spinner-small"></div>
                    <span>Iniciando...</span>
                  </>
                ) : (
                  <span>Continuar</span>
                )}
              </button>
            </form>

            {/* Dev Hint */}
            {process.env.NODE_ENV === 'development' && (
              <div className="dev-hint">
                <div className="dev-hint-title">Credenciales de desarrollo</div>
                <div className="dev-hint-text">general@empresa.top</div>
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{globalStyles}</style>
    </>
  )
}

const globalStyles = `
  /* Reset & Base */
  * {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  /* Container */
  .login-container {
    min-height: 100vh;
    display: flex;
    background: #f5f5f5;
  }

  /* Branding Panel (Left) */
  .login-branding {
    display: none;
    width: 50%;
    position: relative;
    overflow: hidden;
    background: linear-gradient(135deg, #2a2a2a 0%, #1a1a1a 100%);
    border-right: 1px solid rgba(212, 175, 55, 0.1);
  }

  @media (min-width: 1024px) {
    .login-branding {
      display: flex;
    }
  }

  .branding-content {
    position: relative;
    z-index: 10;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 3rem;
    width: 100%;
    color: #ffffff;
  }

  /* Logo */
  .brand-logo {
    display: inline-flex;
    align-items: center;
    gap: 0.75rem;
    font-size: 1.5rem;
    font-weight: 700;
  }

  .logo-icon {
    width: 2.5rem;
    height: 2.5rem;
    background: linear-gradient(135deg, #d4af37 0%, #c9a961 100%);
    border-radius: 0.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #1a1a1a;
  }

  .logo-text {
    background: linear-gradient(135deg, #d4af37 0%, #f4d799 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
  }

  /* Hero Section */
  .hero-section {
    margin-top: 4rem;
    margin-bottom: 4rem;
  }

  .hero-title {
    font-size: 3rem;
    font-weight: 700;
    line-height: 1.2;
    margin-bottom: 1.5rem;
    color: #ffffff;
  }

  .hero-description {
    font-size: 1.25rem;
    line-height: 1.6;
    color: rgba(255, 255, 255, 0.7);
    max-width: 28rem;
  }

  /* Features */
  .features-list {
    display: flex;
    align-items: center;
    gap: 2rem;
    font-size: 0.875rem;
    color: rgba(255, 255, 255, 0.6);
  }

  .feature-item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .feature-icon {
    width: 1.25rem;
    height: 1.25rem;
    color: #d4af37;
  }

  /* Form Panel (Right) */
  .login-form-panel {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem;
    background: #f5f5f5;
  }

  @media (min-width: 1024px) {
    .login-form-panel {
      width: 50%;
    }
  }

  .form-container {
    width: 100%;
    max-width: 28rem;
  }

  /* Mobile Logo */
  .mobile-logo {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 1.25rem;
    font-weight: 700;
    margin-bottom: 3rem;
    color: #1a1a1a;
  }

  @media (min-width: 1024px) {
    .mobile-logo {
      display: none;
    }
  }

  .logo-icon-mobile {
    width: 2rem;
    height: 2rem;
    background: linear-gradient(135deg, #d4af37 0%, #c9a961 100%);
    border-radius: 0.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
    color: #1a1a1a;
  }

  .logo-text-mobile {
    background: linear-gradient(135deg, #d4af37 0%, #c9a961 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
  }

  /* Form Header */
  .form-header {
    margin-bottom: 2rem;
  }

  .form-title {
    font-size: 1.875rem;
    font-weight: 700;
    color: #1a1a1a;
    margin-bottom: 0.5rem;
  }

  .form-subtitle {
    font-size: 1rem;
    color: #6a6a6a;
  }

  /* Error Box */
  .error-box {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.875rem 1rem;
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 0.75rem;
    color: #dc2626;
    font-size: 0.875rem;
    margin-bottom: 1.5rem;
    animation: shake 0.4s ease-in-out;
  }

  .error-icon {
    width: 1.25rem;
    height: 1.25rem;
    flex-shrink: 0;
  }

  @keyframes shake {
    0%, 100% { transform: translateX(0); }
    25% { transform: translateX(-10px); }
    75% { transform: translateX(10px); }
  }

  /* Form */
  .login-form {
    display: flex;
    flex-direction: column;
    gap: 1.5rem;
  }

  .form-field {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .field-label {
    display: block;
    font-size: 0.875rem;
    font-weight: 500;
    color: #3a3a3a;
  }

  .field-label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .forgot-password-btn {
    font-size: 0.875rem;
    color: #d4af37;
    background: none;
    border: none;
    cursor: pointer;
    transition: color 0.2s ease;
    padding: 0;
  }

  .forgot-password-btn:hover {
    color: #c9a961;
  }

  .field-input {
    width: 100%;
    padding: 0.875rem 1rem;
    background: rgba(255, 255, 255, 0.8);
    border: 1px solid rgba(0, 0, 0, 0.1);
    border-radius: 0.75rem;
    font-size: 0.9375rem;
    color: #1a1a1a;
    transition: all 0.2s ease;
    outline: none;
  }

  .field-input::placeholder {
    color: #9ca3af;
  }

  .field-input:focus {
    background: #ffffff;
    border-color: #d4af37;
    box-shadow: 0 0 0 3px rgba(212, 175, 55, 0.1);
  }

  .field-input:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  /* Password Wrapper */
  .password-wrapper {
    position: relative;
  }

  .toggle-password-btn {
    position: absolute;
    right: 0.875rem;
    top: 50%;
    transform: translateY(-50%);
    background: none;
    border: none;
    color: #6b7280;
    cursor: pointer;
    padding: 0.25rem;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: color 0.2s ease;
  }

  .toggle-password-btn:hover {
    color: #1a1a1a;
  }

  .eye-icon {
    width: 1.25rem;
    height: 1.25rem;
  }

  /* Remember Me */
  .remember-me {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .remember-checkbox {
    width: 1rem;
    height: 1rem;
    border-radius: 0.25rem;
    border: 1px solid rgba(0, 0, 0, 0.2);
    cursor: pointer;
  }

  .remember-label {
    font-size: 0.875rem;
    color: #6a6a6a;
    cursor: pointer;
  }

  /* Submit Button */
  .submit-btn {
    width: 100%;
    padding: 0.875rem 1.5rem;
    background: linear-gradient(135deg, #d4af37 0%, #c9a961 100%);
    color: #1a1a1a;
    font-weight: 600;
    font-size: 0.9375rem;
    border: none;
    border-radius: 0.75rem;
    cursor: pointer;
    transition: all 0.2s ease;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
  }

  .submit-btn:hover:not(:disabled) {
    background: linear-gradient(135deg, #c9a961 0%, #d4af37 100%);
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(212, 175, 55, 0.3);
  }

  .submit-btn:active:not(:disabled) {
    transform: translateY(0);
  }

  .submit-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  /* Spinners */
  .spinner, .spinner-small {
    border: 2px solid rgba(255, 255, 255, 0.3);
    border-top-color: #1a1a1a;
    border-radius: 50%;
    animation: spin 0.6s linear infinite;
  }

  .spinner {
    width: 2rem;
    height: 2rem;
  }

  .spinner-small {
    width: 1rem;
    height: 1rem;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .login-loading {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 100vh;
  }

  /* Dev Hint */
  .dev-hint {
    margin-top: 2rem;
    padding: 1rem;
    background: rgba(212, 175, 55, 0.1);
    border: 1px solid rgba(212, 175, 55, 0.3);
    border-radius: 0.75rem;
    text-align: center;
  }

  .dev-hint-title {
    font-size: 0.75rem;
    font-weight: 600;
    color: #c9a961;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    margin-bottom: 0.5rem;
  }

  .dev-hint-text {
    font-size: 0.875rem;
    color: #6a6a6a;
    font-family: 'Courier New', monospace;
  }

  /* Responsive */
  @media (max-width: 480px) {
    .form-container {
      padding: 0;
    }

    .hero-title {
      font-size: 2.5rem;
    }

    .hero-description {
      font-size: 1.125rem;
    }
  }
`

export default LoginPage
