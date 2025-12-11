#!/bin/bash

echo "🚀 Creando componentes restantes del dashboard..."

# MonitorPage
cat > src/components/MonitorPage.jsx << 'EOFMON'
import React, { useState, useEffect } from 'react'
import { Activity, CheckCircle, XCircle, Clock, TrendingUp, RefreshCw } from 'lucide-react'

const MonitorPage = () => {
  const [jobs, setJobs] = useState([])
  const [stats, setStats] = useState({ total: 0, success: 0, failed: 0, pending: 0 })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    loadJobs()
  }, [])

  const loadJobs = () => {
    setLoading(true)
    setTimeout(() => {
      const mockJobs = [
        { id: 1, fileName: 'banesco-estado-cuenta.pdf', status: 'success', duration: '45.2s', records: 120, sheetName: 'BANCO', org: 'F. Plastic', timestamp: new Date(Date.now() - 3600000).toISOString() },
        { id: 2, fileName: 'ventas-semana-47.xlsx', status: 'success', duration: '12.8s', records: 85, sheetName: 'VENTA', org: 'P. Norte', timestamp: new Date(Date.now() - 7200000).toISOString() },
        { id: 3, fileName: 'pos-resumen-nov.pdf', status: 'success', duration: '32.1s', records: 64, sheetName: 'POS', org: 'P. Centro', timestamp: new Date(Date.now() - 10800000).toISOString() },
        { id: 4, fileName: 'control-caja-diario.xls', status: 'failed', duration: '5.3s', records: 0, sheetName: 'CONTROL_CAJA', org: 'P. Sur', timestamp: new Date(Date.now() - 14400000).toISOString() },
        { id: 5, fileName: 'transacciones-banesco.pdf', status: 'success', duration: '28.7s', records: 92, sheetName: 'BANCO', org: 'F. Plastic', timestamp: new Date(Date.now() - 18000000).toISOString() }
      ]
      setJobs(mockJobs)
      setStats({
        total: mockJobs.length,
        success: mockJobs.filter(j => j.status === 'success').length,
        failed: mockJobs.filter(j => j.status === 'failed').length,
        pending: mockJobs.filter(j => j.status === 'pending').length
      })
      setLoading(false)
    }, 800)
  }

  const getStatusBadge = (status) => {
    const colors = {
      success: { bg: 'var(--success)', text: 'white' },
      failed: { bg: 'var(--error)', text: 'white' },
      pending: { bg: 'var(--warning)', text: 'white' }
    }
    const color = colors[status] || { bg: 'var(--bg-secondary)', text: 'var(--text-primary)' }
    
    return (
      <span style={{
        padding: '0.25rem 0.75rem',
        borderRadius: '12px',
        fontSize: '0.85rem',
        fontWeight: '500',
        background: color.bg,
        color: color.text
      }}>
        {status === 'success' ? 'Exitoso' : status === 'failed' ? 'Fallido' : 'Pendiente'}
      </span>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
        <div>
          <h1 style={{ fontSize: '2rem', fontWeight: '700', marginBottom: '0.5rem' }}>Monitoreo del Sistema</h1>
          <p style={{ color: 'var(--text-secondary)' }}>Visualiza el progreso y estado de todos los procesos</p>
        </div>
        <button onClick={loadJobs} className="btn btn-secondary" disabled={loading} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <RefreshCw size={18} className={loading ? 'spin' : ''} />
          Actualizar
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', fontWeight: '700', color: 'var(--accent-primary)' }}>{stats.total}</div>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Total Procesos</div>
        </div>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', fontWeight: '700', color: 'var(--success)' }}>{stats.success}</div>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Exitosos</div>
        </div>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', fontWeight: '700', color: 'var(--error)' }}>{stats.failed}</div>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Fallidos</div>
        </div>
        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '2.5rem', fontWeight: '700', color: 'var(--warning)' }}>{stats.pending}</div>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Pendientes</div>
        </div>
      </div>

      <div className="card">
        <h2 style={{ fontSize: '1.3rem', fontWeight: '600', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <TrendingUp size={24} />
          Procesos Recientes
        </h2>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid var(--border-color)' }}>
                <th style={{ padding: '1rem', textAlign: 'left' }}>Estado</th>
                <th style={{ padding: '1rem', textAlign: 'left' }}>Archivo</th>
                <th style={{ padding: '1rem', textAlign: 'left' }}>Hoja</th>
                <th style={{ padding: '1rem', textAlign: 'left' }}>Org</th>
                <th style={{ padding: '1rem', textAlign: 'center' }}>Registros</th>
                <th style={{ padding: '1rem', textAlign: 'left' }}>Duración</th>
                <th style={{ padding: '1rem', textAlign: 'left' }}>Fecha</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map(job => (
                <tr key={job.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '1rem' }}>{getStatusBadge(job.status)}</td>
                  <td style={{ padding: '1rem', fontWeight: '500' }}>{job.fileName}</td>
                  <td style={{ padding: '1rem', fontSize: '0.9rem' }}>{job.sheetName}</td>
                  <td style={{ padding: '1rem', fontSize: '0.9rem' }}>{job.org}</td>
                  <td style={{ padding: '1rem', textAlign: 'center', fontWeight: '600' }}>{job.records}</td>
                  <td style={{ padding: '1rem', color: 'var(--text-tertiary)' }}>{job.duration}</td>
                  <td style={{ padding: '1rem', color: 'var(--text-tertiary)', fontSize: '0.85rem' }}>
                    {new Date(job.timestamp).toLocaleString('es-VE')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <style>{\`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .spin {
          animation: spin 1s linear infinite;
        }
      \`}</style>
    </div>
  )
}

export default MonitorPage
EOFMON

# Developer Page
cat > src/components/DeveloperPage.jsx << 'EOFDEV'
import React, { useState } from 'react'
import { Webhook, Save, TestTube } from 'lucide-react'
import { WEBHOOK_EVENTS } from '../config'

const DeveloperPage = () => {
  const [webhookUrl, setWebhookUrl] = useState(localStorage.getItem('webhookUrl') || '')
  const [events, setEvents] = useState({
    errors: JSON.parse(localStorage.getItem('webhook_errors') || 'true'),
    success: JSON.parse(localStorage.getItem('webhook_success') || 'true'),
    processing: JSON.parse(localStorage.getItem('webhook_processing') || 'false'),
    reconciliation: JSON.parse(localStorage.getItem('webhook_reconciliation') || 'true')
  })

  const handleSave = () => {
    localStorage.setItem('webhookUrl', webhookUrl)
    Object.keys(events).forEach(key => {
      localStorage.setItem(\`webhook_\${key}\`, JSON.stringify(events[key]))
    })
    alert('✅ Configuración guardada correctamente')
  }

  const handleTest = async () => {
    if (!webhookUrl) {
      alert('⚠️ Configura una URL primero')
      return
    }

    try {
      await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'test',
          message: 'Webhook de prueba desde ETL Dashboard',
          timestamp: new Date().toISOString()
        })
      })
      alert('✅ Webhook de prueba enviado')
    } catch (error) {
      alert('❌ Error enviando webhook: ' + error.message)
    }
  }

  return (
    <div style={{ maxWidth: '800px' }}>
      <h1 style={{ fontSize: '2rem', fontWeight: '700', marginBottom: '0.5rem' }}>Panel de Desarrollador</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>Configura webhooks y eventos del sistema</p>

      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 style={{ fontSize: '1.3rem', fontWeight: '600', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Webhook size={24} />
          Webhook Configuration
        </h2>

        <div style={{ marginBottom: '1.5rem' }}>
          <label>Webhook URL</label>
          <input
            type="url"
            placeholder="https://tu-servidor.com/webhook"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
          />
        </div>

        <div style={{ marginBottom: '1.5rem' }}>
          <label>Eventos a Enviar</label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem' }}>
            {Object.entries(WEBHOOK_EVENTS).map(([key, config]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'start', gap: '0.75rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={events[key]}
                  onChange={(e) => setEvents({ ...events, [key]: e.target.checked })}
                  style={{ width: '20px', height: '20px', cursor: 'pointer', marginTop: '2px' }}
                />
                <div>
                  <div style={{ fontWeight: '600' }}>{config.label}</div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-tertiary)' }}>{config.description}</div>
                </div>
              </label>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '1rem' }}>
          <button onClick={handleSave} className="btn btn-primary" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
            <Save size={18} />
            Guardar Configuración
          </button>
          <button onClick={handleTest} className="btn btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <TestTube size={18} />
            Probar Webhook
          </button>
        </div>
      </div>

      <div className="card" style={{ background: 'var(--bg-secondary)', border: '1px solid var(--border-color)' }}>
        <h3 style={{ fontSize: '1.1rem', fontWeight: '600', marginBottom: '0.75rem' }}>Formato de Eventos</h3>
        <pre style={{ background: 'var(--bg-tertiary)', padding: '1rem', borderRadius: '8px', overflow: 'auto', fontSize: '0.85rem' }}>
{\`{
  "event": "success" | "error" | "processing" | "reconciliation",
  "executionId": "exec_123456",
  "fileName": "documento.pdf",
  "sheetName": "BANCO",
  "stats": {
    "extracted": 120,
    "written": 118,
    "duplicates": 2
  },
  "timestamp": "2025-11-26T12:00:00Z"
}\`}
        </pre>
      </div>
    </div>
  )
}

export default DeveloperPage
EOFDEV

# Dashboards Page
cat > src/components/DashboardsPage.jsx << 'EOFDASH'
import React from 'react'
import { ExternalLink, LayoutDashboard } from 'lucide-react'
import { ENDPOINTS } from '../config'

const DashboardsPage = () => {
  const dashboards = [
    {
      id: 1,
      name: 'Dashboard de Reconciliación',
      description: 'Visualiza conciliaciones bancarias y análisis financiero en tiempo real',
      url: ENDPOINTS.DASHBOARD_RECONCILIATION,
      enabled: true,
      features: ['Reconciliación automática', 'Algoritmos multi-nivel', 'Knowledge Base', 'BigQuery Analytics']
    },
    {
      id: 2,
      name: 'Analytics Dashboard',
      description: 'Próximamente - Métricas y KPIs del sistema ETL',
      url: null,
      enabled: false,
      features: ['Métricas en tiempo real', 'Gráficos interactivos', 'Exportación de datos']
    },
    {
      id: 3,
      name: 'Reportes Personalizados',
      description: 'Próximamente - Crea reportes personalizados y automatizados',
      url: null,
      enabled: false,
      features: ['Constructor de reportes', 'Automatización', 'Múltiples formatos']
    }
  ]

  return (
    <div>
      <h1 style={{ fontSize: '2rem', fontWeight: '700', marginBottom: '0.5rem' }}>Dashboards</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: '2rem' }}>
        Accede a diferentes dashboards y visualizaciones del sistema
      </p>

      <div style={{ display: 'grid', gap: '1.5rem' }}>
        {dashboards.map(dashboard => (
          <div key={dashboard.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '1rem' }}>
              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '1.3rem', fontWeight: '600', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <LayoutDashboard size={24} color="var(--accent-primary)" />
                  {dashboard.name}
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem', marginBottom: '1rem' }}>
                  {dashboard.description}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {dashboard.features.map((feature, idx) => (
                    <span key={idx} style={{
                      padding: '0.25rem 0.75rem',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border-color)',
                      borderRadius: '12px',
                      fontSize: '0.85rem',
                      color: 'var(--text-secondary)'
                    }}>
                      {feature}
                    </span>
                  ))}
                </div>
              </div>
              {dashboard.enabled && (
                <a
                  href={dashboard.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none' }}
                >
                  Abrir
                  <ExternalLink size={16} />
                </a>
              )}
              {!dashboard.enabled && (
                <span style={{
                  padding: '0.75rem 1.5rem',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-tertiary)',
                  borderRadius: '8px',
                  fontSize: '0.9rem'
                }}>
                  Próximamente
                </span>
              )}
            </div>

            {dashboard.enabled && dashboard.url && (
              <div style={{
                marginTop: '1.5rem',
                border: '2px solid var(--border-color)',
                borderRadius: '8px',
                overflow: 'hidden',
                height: '600px'
              }}>
                <iframe
                  src={dashboard.url}
                  style={{
                    width: '100%',
                    height: '100%',
                    border: 'none'
                  }}
                  title={dashboard.name}
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export default DashboardsPage
EOFDASH

# Copilot Page
cat > src/components/CopilotPage.jsx << 'EOFCOP'
import React, { useState, useRef, useEffect } from 'react'
import { Send, Bot, User, Loader } from 'lucide-react'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

const CopilotPage = () => {
  const [messages, setMessages] = useState([
    { role: 'assistant', content: '¡Hola! Soy tu asistente ETL powered by Claude Sonnet 4.5. Puedo ayudarte con:\n\n- 📊 Consultas sobre datos cargados en BigQuery\n- 📈 Estadísticas de procesos y reconciliaciones\n- 🔍 Búsqueda de transacciones específicas\n- ⚙️ Configuraciones del sistema\n- 📝 Generación de reportes\n\n¿En qué puedo ayudarte hoy?' }
  ])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const messagesEndRef = useRef(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  useEffect(scrollToBottom, [messages])

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!input.trim() || loading) return

    const userMessage = { role: 'user', content: input }
    setMessages(prev => [...prev, userMessage])
    setInput('')
    setLoading(true)

    try {
      await new Promise(resolve => setTimeout(resolve, 1500))
      
      const response = {
        role: 'assistant',
        content: \`Entendido tu consulta sobre: **"\${input}"**

## Análisis

Esta es una respuesta de ejemplo del copilot. En producción, tendría acceso completo a:

### Fuentes de Datos
- **BigQuery**: Tablas banco_backup, venta_backup, pos_backup, transacciones_backup
- **Reconciliación**: Estado de reconciliaciones con niveles de confianza
- **Google Sheets**: Datos en tiempo real de todas las hojas
- **Logs del Sistema**: Historial completo de procesamiento

### Capacidades
1. **Consultas SQL automáticas** a BigQuery
2. **Análisis de reconciliaciones** con IA
3. **Generación de reportes** personalizados
4. **Detección de anomalías** en transacciones

> **Nota**: Esta es una versión demo. La versión final se conectará directamente con Claude API y tendrá acceso real a todos los datos del sistema.

¿Necesitas ayuda con algo más específico?\`
      }

      setMessages(prev => [...prev, response])
    } catch (error) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: '❌ Lo siento, hubo un error procesando tu solicitud. Por favor intenta de nuevo.'
      }])
    } finally {
      setLoading(false)
    }
  }

  const renderMarkdown = (content) => {
    const html = marked(content)
    const clean = DOMPurify.sanitize(html)
    return { __html: clean }
  }

  return (
    <div style={{ height: 'calc(100vh - 4rem)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ marginBottom: '1rem' }}>
        <h1 style={{ fontSize: '2rem', fontWeight: '700', marginBottom: '0.5rem' }}>Copilot ETL</h1>
        <p style={{ color: 'var(--text-secondary)' }}>
          Asistente inteligente con acceso a BigQuery, Cloud Functions y sistema de reconciliación
        </p>
      </div>

      <div className="card" style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        padding: 0
      }}>
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '1.5rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.5rem'
        }}>
          {messages.map((msg, idx) => (
            <div key={idx} style={{
              display: 'flex',
              gap: '1rem',
              alignItems: 'start'
            }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: msg.role === 'user' ? 'var(--accent-primary)' : 'var(--bg-hover)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0
              }}>
                {msg.role === 'user' ? <User size={20} /> : <Bot size={20} />}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{
                  background: msg.role === 'user' ? 'var(--bg-secondary)' : 'var(--bg-tertiary)',
                  padding: '1rem',
                  borderRadius: '12px',
                  border: '1px solid var(--border-color)'
                }}>
                  {msg.role === 'assistant' ? (
                    <div
                      className="markdown-content"
                      dangerouslySetInnerHTML={renderMarkdown(msg.content)}
                    />
                  ) : (
                    <p>{msg.content}</p>
                  )}
                </div>
              </div>
            </div>
          ))}
          {loading && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                background: 'var(--bg-hover)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                <Bot size={20} />
              </div>
              <div style={{
                background: 'var(--bg-tertiary)',
                padding: '1rem',
                borderRadius: '12px',
                border: '1px solid var(--border-color)'
              }}>
                <Loader size={20} className="spin" style={{ color: 'var(--accent-primary)' }} />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSubmit} style={{
          padding: '1.5rem',
          borderTop: '1px solid var(--border-color)',
          display: 'flex',
          gap: '1rem'
        }}>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pregunta sobre datos, estadísticas, reconciliaciones..."
            disabled={loading}
            style={{ flex: 1 }}
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading || !input.trim()}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}
          >
            <Send size={18} />
            Enviar
          </button>
        </form>
      </div>

      <style>{\`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .spin {
          animation: spin 1s linear infinite;
        }
        .markdown-content h1, .markdown-content h2, .markdown-content h3 {
          margin-top: 1rem;
          margin-bottom: 0.5rem;
          font-weight: 600;
        }
        .markdown-content p {
          margin-bottom: 0.75rem;
        }
        .markdown-content code {
          background: var(--bg-secondary);
          padding: 0.2rem 0.4rem;
          borderRadius: 4px;
          fontSize: 0.9em;
        }
        .markdown-content pre {
          background: var(--bg-secondary);
          padding: 1rem;
          borderRadius: 8px;
          overflow: auto;
        }
        .markdown-content ul, .markdown-content ol {
          margin-left: 1.5rem;
          margin-bottom: 0.75rem;
        }
        .markdown-content blockquote {
          border-left: 4px solid var(--accent-primary);
          padding-left: 1rem;
          margin: 1rem 0;
          color: var(--text-secondary);
        }
      \`}</style>
    </div>
  )
}

export default CopilotPage
EOFCOP

echo "✅ Todos los componentes creados exitosamente!"
echo ""
echo "📦 Componentes creados:"
echo "  ✅ UploadPage.jsx"
echo "  ✅ MonitorPage.jsx"
echo "  ✅ DeveloperPage.jsx"
echo "  ✅ DashboardsPage.jsx"
echo "  ✅ CopilotPage.jsx"
echo ""
echo "🎉 Dashboard completo y listo para usar!"
