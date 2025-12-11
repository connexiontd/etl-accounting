import React, { useState, useCallback, memo } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import PropTypes from 'prop-types'
import { LayoutDashboard, Bot, Activity, Code, Sun, Moon, CloudSun, LogOut, User, ChevronLeft, ChevronRight } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'

const Sidebar = memo(function Sidebar({ theme, onThemeChange }) {
  const navigate = useNavigate()
  const { user, logout } = useAuth()
  const [collapsed, setCollapsed] = useState(false)

  // Handle keyboard navigation
  const handleKeyDown = useCallback((event, action) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      action()
    }
  }, [])

  const navItems = [
    { path: '/dashboards', icon: LayoutDashboard, label: 'Dashboards' },
    { path: '/copilot', icon: Bot, label: 'Copilot' },
    { path: '/monitor', icon: Activity, label: 'Monitoreo' },
    { path: '/developer', icon: Code, label: 'Desarrollador' }
  ]

  const themeIcons = {
    balanced: CloudSun,
    light: Sun,
    dark: Moon
  }

  const ThemeIcon = themeIcons[theme]

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const toggleSidebar = useCallback(() => setCollapsed(prev => !prev), [])

  return (
    <aside
      role="navigation"
      aria-label="Menu principal"
      style={{
        width: collapsed ? '60px' : '280px',
        background: 'var(--sidebar-bg)',
        borderRight: '1px solid var(--sidebar-border)',
        padding: collapsed ? '1.5rem 0.5rem' : '1.5rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: collapsed ? '0.75rem' : '1rem',
        transition: 'all 0.3s ease',
        position: 'fixed',
        left: 0,
        top: 0,
        height: '100vh',
        zIndex: 100
      }}
    >
      {/* Toggle Button */}
      <button
        onClick={toggleSidebar}
        onKeyDown={(e) => handleKeyDown(e, toggleSidebar)}
        aria-label={collapsed ? 'Expandir menu lateral' : 'Colapsar menu lateral'}
        aria-expanded={!collapsed}
        aria-controls="sidebar-navigation"
        style={{
          position: 'absolute',
          top: '1rem',
          right: '-12px',
          width: '24px',
          height: '24px',
          borderRadius: '50%',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          zIndex: 10,
          transition: 'all 0.2s',
          color: 'var(--sidebar-text)'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = '#d4af37'
          e.currentTarget.style.borderColor = '#d4af37'
          e.currentTarget.style.color = '#1a1a1a'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'var(--bg-secondary)'
          e.currentTarget.style.borderColor = 'var(--border-color)'
          e.currentTarget.style.color = 'var(--sidebar-text)'
        }}
      >
        {collapsed ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronLeft size={14} aria-hidden="true" />}
      </button>

      {/* Logo */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: collapsed ? '0' : '0.75rem',
        justifyContent: collapsed ? 'center' : 'flex-start',
        paddingBottom: '1rem',
        borderBottom: '1px solid var(--border-color)',
        transition: 'all 0.3s ease'
      }}>
        {!collapsed && (
          <>
            <div style={{
              width: '2.5rem',
              height: '2.5rem',
              background: 'linear-gradient(135deg, #d4af37 0%, #c9a961 100%)',
              borderRadius: '0.5rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#1a1a1a',
              flexShrink: 0
            }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="4" y="2" width="16" height="20" rx="1"></rect>
                <path d="M9 22v-4h6v4"></path>
                <path d="M8 6h.01M16 6h.01M12 6h.01"></path>
              </svg>
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontSize: '1.125rem',
                fontWeight: '700',
                background: 'linear-gradient(135deg, #d4af37 0%, #f4d799 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                whiteSpace: 'nowrap'
              }}>
                Ferreplastic
              </div>
              <div style={{
                fontSize: '0.75rem',
                fontWeight: '500',
                color: 'var(--sidebar-text-secondary)',
                textTransform: 'uppercase',
                letterSpacing: '0.05em'
              }}>
                ETL v3.0
              </div>
            </div>
          </>
        )}
        {collapsed && (
          <div style={{
            width: '2rem',
            height: '2rem',
            background: 'linear-gradient(135deg, #d4af37 0%, #c9a961 100%)',
            borderRadius: '0.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#1a1a1a',
            fontSize: '0.875rem',
            fontWeight: '700'
          }}>
            ETL
          </div>
        )}
      </div>

      {/* User Info */}
      {user && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          padding: '0.75rem',
          background: 'var(--bg-hover)',
          borderRadius: '8px',
          border: '1px solid var(--border-color)',
          justifyContent: collapsed ? 'center' : 'flex-start'
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            background: 'linear-gradient(135deg, #d4af37 0%, #c9a961 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#1a1a1a',
            fontWeight: '600',
            fontSize: '14px',
            flexShrink: 0
          }}>
            {user.name ? user.name.charAt(0).toUpperCase() : <User size={18} />}
          </div>
          {!collapsed && (
            <div style={{ flex: 1, overflow: 'hidden' }}>
              <div style={{
                fontSize: '0.875rem',
                fontWeight: '600',
                color: 'var(--sidebar-text)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                {user.name || 'Usuario'}
              </div>
              <div style={{
                fontSize: '0.75rem',
                color: 'var(--sidebar-text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}>
                {user.role || 'ADMIN'}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigation */}
      <nav
        id="sidebar-navigation"
        aria-label="Navegacion del dashboard"
        style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.5rem' }}
      >
        {navItems.map(({ path, icon: Icon, label }) => (
          <NavLink
            key={path}
            to={path}
            title={collapsed ? label : ''}
            aria-label={label}
            style={({ isActive }) => ({
              display: 'flex',
              alignItems: 'center',
              justifyContent: collapsed ? 'center' : 'flex-start',
              gap: '0.75rem',
              padding: collapsed ? '0.75rem' : '0.75rem 1rem',
              borderRadius: '8px',
              textDecoration: 'none',
              color: isActive ? '#d4af37' : 'var(--sidebar-text)',
              background: isActive ? 'rgba(212, 175, 55, 0.1)' : 'transparent',
              fontWeight: isActive ? '600' : '400',
              transition: 'all 0.15s cubic-bezier(0.4, 0, 0.2, 1)',
              border: isActive ? '1px solid rgba(212, 175, 55, 0.3)' : '1px solid transparent'
            })}
            onMouseEnter={(e) => {
              if (!e.currentTarget.classList.contains('active')) {
                e.currentTarget.style.background = 'var(--bg-hover)'
                e.currentTarget.style.borderColor = 'var(--border-color)'
              }
            }}
            onMouseLeave={(e) => {
              if (!e.currentTarget.classList.contains('active')) {
                e.currentTarget.style.background = 'transparent'
                e.currentTarget.style.borderColor = 'transparent'
              }
            }}
          >
            <Icon size={20} style={{ flexShrink: 0 }} aria-hidden="true" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Theme Switcher */}
      <button
        onClick={onThemeChange}
        title={collapsed ? (theme === 'balanced' ? 'Balanceado' : theme === 'light' ? 'Claro' : 'Oscuro') : ''}
        aria-label={`Cambiar tema. Tema actual: ${theme === 'balanced' ? 'Balanceado' : theme === 'light' ? 'Claro' : 'Oscuro'}`}
        className="btn btn-secondary"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.5rem',
          width: '100%'
        }}
      >
        <ThemeIcon size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
        {!collapsed && <span style={{ textTransform: 'capitalize' }}>{theme === 'balanced' ? 'Balanceado' : theme === 'light' ? 'Claro' : 'Oscuro'}</span>}
      </button>

      {/* Logout Button */}
      <button
        onClick={handleLogout}
        title={collapsed ? 'Cerrar Sesion' : ''}
        aria-label="Cerrar sesion"
        className="btn"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '0.5rem',
          width: '100%',
          background: 'transparent',
          border: '1px solid var(--border-color)',
          color: 'var(--sidebar-text)',
          cursor: 'pointer',
          transition: 'all 0.15s cubic-bezier(0.4, 0, 0.2, 1)'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = '#b91c1c'
          e.currentTarget.style.color = '#b91c1c'
          e.currentTarget.style.background = 'rgba(185, 28, 28, 0.1)'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'var(--border-color)'
          e.currentTarget.style.color = 'var(--sidebar-text)'
          e.currentTarget.style.background = 'transparent'
        }}
      >
        <LogOut size={18} style={{ flexShrink: 0 }} aria-hidden="true" />
        {!collapsed && <span>Cerrar Sesion</span>}
      </button>

      {!collapsed && (
        <div style={{
          fontSize: '0.75rem',
          color: 'var(--sidebar-text-secondary)',
          textAlign: 'center',
          paddingTop: '1rem',
          borderTop: '1px solid var(--border-color)'
        }}>
          Ferreplastic © 2025
        </div>
      )}
    </aside>
  )
})

// PropTypes for type checking
Sidebar.propTypes = {
  theme: PropTypes.oneOf(['balanced', 'light', 'dark']).isRequired,
  onThemeChange: PropTypes.func.isRequired
}

export default Sidebar
