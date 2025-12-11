import React, { useState, useEffect } from 'react'
import FileUploadTab from './FileUploadTab'
import ReconciliationDashboard from '../dashboards/ReconciliationDashboard'

/**
 * ReconciliationTabs - Wrapper component for tab system
 *
 * Manages:
 * - Active tab state (persisted to localStorage)
 * - Communication between FileUploadTab and ReconciliationDashboard
 * - Auto-switching to Conciliación tab after successful file upload
 */
export default function ReconciliationTabs({ theme }) {
  const [activeTab, setActiveTab] = useState(() => {
    return localStorage.getItem('reconciliation_active_tab') || 'upload'
  })

  const [uploadedFiles, setUploadedFiles] = useState([])
  const [autoStartConciliation, setAutoStartConciliation] = useState(false)

  // Persist active tab to localStorage
  useEffect(() => {
    localStorage.setItem('reconciliation_active_tab', activeTab)
  }, [activeTab])

  // Handle successful file upload batch
  const handleFilesUploaded = (files) => {
    console.log('[ReconciliationTabs] Files uploaded:', files)
    setUploadedFiles(files)
    setAutoStartConciliation(true)

    // Auto-switch to conciliación tab
    setTimeout(() => {
      setActiveTab('conciliation')
    }, 500)
  }

  // Tab styles
  const tabStyle = (isActive) => ({
    flex: 1,
    padding: '1rem 2rem',
    background: isActive ? 'var(--bg-secondary)' : 'transparent',
    color: isActive ? '#d4af37' : 'var(--text-secondary)',
    border: 'none',
    borderBottom: isActive ? '3px solid #d4af37' : '3px solid transparent',
    cursor: 'pointer',
    fontSize: '1rem',
    fontWeight: isActive ? '600' : '400',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    outline: 'none'
  })

  return (
    <div style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--bg-primary)'
    }}>
      {/* Tab Navigation */}
      <div style={{
        display: 'flex',
        borderBottom: '1px solid var(--border-color)',
        background: 'var(--bg-primary)',
        position: 'sticky',
        top: 0,
        zIndex: 10
      }}>
        <button
          onClick={() => setActiveTab('upload')}
          style={tabStyle(activeTab === 'upload')}
          onMouseOver={(e) => {
            if (activeTab !== 'upload') {
              e.target.style.background = 'var(--bg-hover)'
            }
          }}
          onMouseOut={(e) => {
            if (activeTab !== 'upload') {
              e.target.style.background = 'transparent'
            }
          }}
        >
          Carga de Archivos
        </button>

        <button
          onClick={() => setActiveTab('conciliation')}
          style={tabStyle(activeTab === 'conciliation')}
          onMouseOver={(e) => {
            if (activeTab !== 'conciliation') {
              e.target.style.background = 'var(--bg-hover)'
            }
          }}
          onMouseOut={(e) => {
            if (activeTab !== 'conciliation') {
              e.target.style.background = 'transparent'
            }
          }}
        >
          Conciliación
        </button>
      </div>

      {/* Tab Content */}
      <div style={{
        flex: 1,
        overflow: 'auto',
        padding: '2rem',
        background: 'var(--bg-primary)'
      }}>
        {activeTab === 'upload' && (
          <FileUploadTab
            theme={theme}
            onFilesUploaded={handleFilesUploaded}
          />
        )}

        {activeTab === 'conciliation' && (
          <ReconciliationDashboard
            theme={theme}
            uploadedFiles={uploadedFiles}
            autoStart={autoStartConciliation}
            onConciliationStart={() => setAutoStartConciliation(false)}
          />
        )}
      </div>
    </div>
  )
}
