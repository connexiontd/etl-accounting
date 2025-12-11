import React from 'react'
import { Upload } from 'lucide-react'

/**
 * Página de Carga de Archivos
 * MÓDULO VACÍO - Se construirá desde cero cuando el usuario lo indique
 * Arquitectura tipo LEGO: Módulo independiente
 */
export default function UploadPage() {
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '80vh',
      gap: '2rem',
      padding: '2rem'
    }}>
      <div style={{
        width: '120px',
        height: '120px',
        borderRadius: '50%',
        background: 'linear-gradient(135deg, #d4af37 0%, #c9a961 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 10px 40px rgba(212, 175, 55, 0.3)'
      }}>
        <Upload size={60} color="#1a1a1a" strokeWidth={1.5} />
      </div>

      <div style={{ textAlign: 'center', maxWidth: '600px' }}>
        <h1 style={{
          fontSize: '2.5rem',
          fontWeight: '700',
          background: 'linear-gradient(135deg, #d4af37 0%, #f4d799 100%)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          backgroundClip: 'text',
          marginBottom: '1rem'
        }}>
          Carga de Archivos
        </h1>

        <p style={{
          fontSize: '1.125rem',
          color: 'var(--text-secondary)',
          lineHeight: '1.6'
        }}>
          Este módulo está listo para ser construido desde cero con arquitectura de workers asíncronos.
        </p>

        <div style={{
          marginTop: '2rem',
          padding: '1.5rem',
          background: 'var(--bg-secondary)',
          border: '2px dashed var(--border-color)',
          borderRadius: '12px'
        }}>
          <p style={{
            fontSize: '0.875rem',
            color: 'var(--text-secondary)',
            fontStyle: 'italic'
          }}>
            Módulo independiente tipo LEGO • Se construirá cuando se indique
          </p>
        </div>
      </div>
    </div>
  )
}
