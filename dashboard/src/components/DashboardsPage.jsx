import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { LayoutDashboard, TrendingUp, FileText, CheckCircle2, BarChart3, FileSpreadsheet, CreditCard, Tag, Database, Users } from 'lucide-react'
import { dashboardStatsService } from '../services/dashboardService'

const DashboardsPage = () => {
  const [stats, setStats] = useState({})

  // Load stats on mount and set interval to refresh
  useEffect(() => {
    const loadStats = () => {
      const allStats = dashboardStatsService.getAllStats()
      setStats(allStats)
    }

    loadStats()
    // Refresh stats every 30 seconds
    const interval = setInterval(loadStats, 30000)
    return () => clearInterval(interval)
  }, [])

  // Helper to get formatted stats for a dashboard
  const getDashboardStats = (dashboardId) => {
    const dashStats = stats[dashboardId] || {}
    return {
      estado: dashStats.status || 'Nuevo',
      ultimaEjecucion: dashboardStatsService.formatLastExecution(dashStats.lastExecution),
      precision: dashStats.precision || 'N/A'
    }
  }

  // Mapa de traducciones para los stats
  const statsLabels = {
    estado: 'ESTADO',
    ultimaEjecucion: 'ÚLTIMA EJECUCIÓN',
    precision: 'PRECISIÓN'
  }

  const dashboards = [
    {
      id: 'reconciliation',
      name: 'Conciliación Automática',
      description: 'Dashboard completo de conciliaciones bancarias con algoritmos multi-nivel y análisis en tiempo real',
      icon: CheckCircle2,
      route: '/dashboards/reconciliation',
      enabled: true,
      color: 'var(--success)',
      features: ['Conciliación automática', 'Rango de fechas', 'Base de Conocimiento', 'Análisis Firestore']
    },
    {
      id: 'pos',
      name: 'Conciliación POS',
      description: 'Conciliación de Puntos de Venta - Suma todos los bancos y tiendas. Valida comisiones del 10%',
      icon: CreditCard,
      route: '/dashboards/pos',
      enabled: true,
      color: '#3b82f6',
      features: ['Todos los bancos', 'Todas las tiendas', 'Comisiones 10%', 'Rango de fechas']
    },
    {
      id: 'bank-classification',
      name: 'Clasificación Bancaria',
      description: 'Clasifica movimientos bancarios con IA: POS, transferencias, comisiones, gastos. Aprende de correcciones manuales.',
      icon: Tag,
      route: '/dashboards/bank-classification',
      enabled: true,
      color: '#8b5cf6',
      features: ['Clasificación IA', 'Knowledge Base', 'Regex patterns', 'Aprendizaje automático']
    },
    {
      id: 'data-manager',
      name: 'Gestor de Datos',
      description: 'Audita, edita y elimina registros cargados. Corrige empresa, tipo de documento y otros campos.',
      icon: Database,
      route: '/dashboards/data-manager',
      enabled: true,
      color: '#f59e0b',
      features: ['Ver todas las colecciones', 'Editar registros', 'Eliminar datos', 'Filtros avanzados']
    },
    {
      id: 'beneficiarios',
      name: 'Beneficiarios KB',
      description: 'Base de conocimiento de proveedores y beneficiarios. Enriquece con SENIAT y búsqueda web.',
      icon: Users,
      route: '/dashboards/beneficiarios',
      enabled: true,
      color: '#06b6d4',
      features: ['KB de proveedores', 'Búsqueda SENIAT', 'Brave Search', 'Importar desde gastos']
    }
  ]

  const DashboardCard = ({ dashboard }) => {
    const Icon = dashboard.icon

    return (
      <Link
        to={dashboard.route}
        style={{ textDecoration: 'none', color: 'inherit' }}
        className={!dashboard.enabled ? 'disabled-link' : ''}
      >
        <div className="card" style={{
          height: '100%',
          transition: 'all 0.3s',
          cursor: dashboard.enabled ? 'pointer' : 'not-allowed',
          opacity: dashboard.enabled ? 1 : 0.6,
          position: 'relative',
          overflow: 'hidden'
        }}
        onMouseEnter={(e) => {
          if (dashboard.enabled) {
            e.currentTarget.style.transform = 'translateY(-4px)'
            e.currentTarget.style.boxShadow = '0 8px 16px rgba(0,0,0,0.15)'
          }
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.transform = 'translateY(0)'
          e.currentTarget.style.boxShadow = 'var(--shadow)'
        }}>
          {/* Decoración de fondo */}
          <div style={{
            position: 'absolute',
            top: '-50px',
            right: '-50px',
            width: '150px',
            height: '150px',
            borderRadius: '50%',
            background: dashboard.color,
            opacity: 0.05,
            pointerEvents: 'none'
          }} />

          {/* Ícono */}
          <div style={{
            width: '60px',
            height: '60px',
            borderRadius: '16px',
            background: `${dashboard.color}15`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1.5rem'
          }}>
            <Icon size={32} color={dashboard.color} />
          </div>

          {/* Título y descripción */}
          <h3 style={{ fontSize: '1.4rem', fontWeight: '700', marginBottom: '0.75rem', color: 'var(--text-primary)' }}>
            {dashboard.name}
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginBottom: '1.5rem', lineHeight: '1.6' }}>
            {dashboard.description}
          </p>

          {/* Features */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.5rem' }}>
            {dashboard.features.map((feature, idx) => (
              <span key={idx} style={{
                padding: '0.35rem 0.85rem',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: '12px',
                fontSize: '0.8rem',
                color: 'var(--text-secondary)',
                fontWeight: '500'
              }}>
                {feature}
              </span>
            ))}
          </div>

          {/* Stats */}
          <div style={{
            display: 'flex',
            gap: '1.5rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-color)'
          }}>
            {Object.entries(getDashboardStats(dashboard.id)).map(([key, value], idx) => (
              <div key={idx}>
                <div style={{ fontSize: '1.2rem', fontWeight: '700', color: dashboard.color }}>
                  {value}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', textTransform: 'uppercase', fontWeight: '600' }}>
                  {statsLabels[key] || key}
                </div>
              </div>
            ))}
          </div>

          {/* Estado */}
          {!dashboard.enabled && (
            <div style={{
              position: 'absolute',
              top: '1rem',
              right: '1rem',
              padding: '0.5rem 1rem',
              background: 'var(--bg-secondary)',
              color: 'var(--text-tertiary)',
              borderRadius: '12px',
              fontSize: '0.85rem',
              fontWeight: '600'
            }}>
              Próximamente
            </div>
          )}
        </div>
      </Link>
    )
  }

  return (
    <div>
      <div style={{ marginBottom: '2rem' }}>
        <h1 style={{
          fontSize: '2rem',
          fontWeight: '700',
          marginBottom: '0.5rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem'
        }}>
          <LayoutDashboard size={32} color="#d4af37" />
          <span style={{
            background: 'linear-gradient(135deg, #d4af37 0%, #c9a961 100%)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            backgroundClip: 'text'
          }}>Dashboards</span>
        </h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Selecciona un dashboard para visualizar datos en tiempo real del sistema ETL
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '2rem' }}>
        {dashboards.map(dashboard => (
          <DashboardCard key={dashboard.id} dashboard={dashboard} />
        ))}
      </div>

      <div className="card" style={{ marginTop: '2rem', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: '600', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <TrendingUp size={20} />
          Arquitectura de Dashboards
        </h3>
        <div style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
          <p style={{ marginBottom: '0.75rem' }}>
            <strong>Microservicios independientes:</strong> Cada dashboard tiene su propia Cloud Function en el backend que devuelve datos JSON puros.
          </p>
          <p style={{ marginBottom: '0.75rem' }}>
            <strong>Frontend unificado:</strong> El dashboard principal consume estos servicios y visualiza los datos de manera consistente con el sistema de diseño.
          </p>
          <p>
            <strong>Beneficios:</strong> Debugging simplificado, optimización independiente por dashboard, escalabilidad y mantenimiento más sencillo.
          </p>
        </div>
      </div>
    </div>
  )
}

export default DashboardsPage
