import React, { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext'
import ProtectedRoute from './components/ProtectedRoute'
import ErrorBoundary from './components/ErrorBoundary'
import LoginPage from './components/LoginPage'
import Sidebar from './components/Sidebar'
import DashboardsPage from './components/DashboardsPage'
import ReconciliationDashboard from './components/dashboards/ReconciliationDashboard'
import POSDashboard from './components/dashboards/POSDashboard'
import BankClassificationDashboard from './components/dashboards/BankClassificationDashboard'
import DataManagerDashboard from './components/dashboards/DataManagerDashboard'
import BeneficiariosDashboard from './components/dashboards/BeneficiariosDashboard'
import CopilotPage from './components/CopilotPage'
import MonitorPage from './components/MonitorPage'
import DeveloperPage from './components/DeveloperPage'

function AppLayout({ children }) {
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('theme') || 'balanced'
  })

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('theme', theme)
  }, [theme])

  const cycleTheme = () => {
    const themes = ['balanced', 'light', 'dark']
    const currentIndex = themes.indexOf(theme)
    const nextTheme = themes[(currentIndex + 1) % themes.length]
    setTheme(nextTheme)
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--bg-primary)' }}>
      <Sidebar theme={theme} onThemeChange={cycleTheme} />
      <main style={{
        marginLeft: '280px',
        flex: 1,
        padding: '2rem',
        overflowY: 'auto',
        minHeight: '100vh',
        transition: 'margin-left 0.3s ease, background 0.3s ease',
        background: 'var(--bg-primary)'
      }}>
        {children}
      </main>
    </div>
  )
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <HashRouter>
          <Routes>
          {/* Public route - Login page */}
          <Route path="/login" element={<LoginPage />} />

          {/* Protected routes - require authentication */}
          <Route path="/" element={
            <ProtectedRoute>
              <Navigate to="/dashboards" replace />
            </ProtectedRoute>
          } />

          <Route path="/dashboards" element={
            <ProtectedRoute>
              <AppLayout>
                <DashboardsPage />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/dashboards/reconciliation" element={
            <ProtectedRoute>
              <AppLayout>
                <ReconciliationDashboard />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/dashboards/pos" element={
            <ProtectedRoute>
              <AppLayout>
                <POSDashboard />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/dashboards/bank-classification" element={
            <ProtectedRoute>
              <AppLayout>
                <BankClassificationDashboard />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/dashboards/data-manager" element={
            <ProtectedRoute>
              <AppLayout>
                <DataManagerDashboard />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/dashboards/beneficiarios" element={
            <ProtectedRoute>
              <AppLayout>
                <BeneficiariosDashboard />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/copilot" element={
            <ProtectedRoute>
              <AppLayout>
                <CopilotPage />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/monitor" element={
            <ProtectedRoute>
              <AppLayout>
                <MonitorPage />
              </AppLayout>
            </ProtectedRoute>
          } />

          <Route path="/developer" element={
            <ProtectedRoute>
              <AppLayout>
                <DeveloperPage />
              </AppLayout>
            </ProtectedRoute>
          } />

          {/* Catch all - redirect to login */}
          <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </HashRouter>
      </AuthProvider>
    </ErrorBoundary>
  )
}

export default App
