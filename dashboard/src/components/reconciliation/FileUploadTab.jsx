import React, { useState, useRef } from 'react'
import { Upload, FileText, X, Check, Loader, AlertCircle, ChevronDown } from 'lucide-react'
import fileDetectionService from '../../services/fileDetectionService'
import learningService from '../../services/learningService'
import uploadService from '../../services/uploadService'

// Generate unique IDs without external dependencies
const generateId = () => `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

// Format file size for display
const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

// Constants
const VALID_FILE_TYPES = [
  'application/pdf',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv'
]

const FILE_TYPE_EXTENSIONS = {
  'application/pdf': 'PDF',
  'application/vnd.ms-excel': 'XLS',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'XLSX',
  'text/csv': 'CSV'
}

const TIPOS_ARCHIVO = ['seleccionar', 'banco', 'pos', 'venta', 'transacciones']
const TIENDAS = ['seleccionar', 'F. Plastic', 'P. Norte', 'P. Centro', 'P. Sur']
const BANCOS = [
  'seleccionar',
  'Banesco',
  'Mercantil',
  'Provincial',
  'Venezuela',
  'Exterior',
  'BOD',
  'BNC',
  'Bicentenario',
  'Banplus',
  'Bancamiga',
  'Activo',
  'Caroní',
  'Fondo Común',
  'Sofitasa',
  'Bancrecer'
]

// Detecta el banco del nombre del archivo
const detectBancoFromFilename = (filename) => {
  if (!filename) return null
  const filenameLower = filename.toLowerCase()

  // Patrones de bancos conocidos
  const patronesBancos = {
    'banesco': 'Banesco',
    'mercantil': 'Mercantil',
    'provincial': 'Provincial',
    'venezuela': 'Venezuela',
    'exterior': 'Exterior',
    'bod': 'BOD',
    'bnc': 'BNC',
    'bicentenario': 'Bicentenario',
    'banplus': 'Banplus',
    'bancamiga': 'Bancamiga',
    'activo': 'Activo',
    'caroni': 'Caroní',
    'caroní': 'Caroní',
    'fondo comun': 'Fondo Común',
    'fondocomun': 'Fondo Común',
    'sofitasa': 'Sofitasa',
    'bancrecer': 'Bancrecer'
  }

  for (const [patron, banco] of Object.entries(patronesBancos)) {
    if (filenameLower.includes(patron)) {
      return banco
    }
  }

  return null
}

/**
 * FileUploadTab - Complete file upload UI with drag & drop
 */
export default function FileUploadTab({ theme, onFilesUploaded }) {
  const [files, setFiles] = useState([])
  const [dragging, setDragging] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef(null)

  // Handle file selection from input or drag & drop
  const handleFiles = async (selectedFiles) => {
    const fileArray = Array.from(selectedFiles)

    // Validate and process each file
    const processedFiles = fileArray.map(file => {
      // Validate file type
      if (!VALID_FILE_TYPES.includes(file.type)) {
        console.warn(`Invalid file type: ${file.type}`)
        return null
      }

      // Validate file size (50MB max)
      if (file.size > 50 * 1024 * 1024) {
        console.warn(`File too large: ${file.name}`)
        return null
      }

      // Detectar banco del nombre del archivo
      const detectedBanco = detectBancoFromFilename(file.name)

      return {
        id: generateId(),
        file,
        name: file.name,
        size: file.size,
        type: file.type,
        tipo: 'seleccionar',
        tienda: 'seleccionar',
        banco: detectedBanco || 'seleccionar', // Nuevo campo para banco
        bancoDetected: !!detectedBanco, // Indica si fue auto-detectado
        status: 'pending', // pending, detecting, ready, uploading, processing, completed, error
        progress: 0,
        uploadProgress: 0, // Phase 1: Upload progress (0-100)
        processingProgress: 0, // Phase 2: Processing progress (0-100)
        progressMessage: '',
        error: null,
        detected: null, // Will store detection result from learning or Haiku
        jobId: null // Will store backend job ID
      }
    }).filter(Boolean) // Remove nulls

    setFiles(prev => [...prev, ...processedFiles])

    console.log(`Added ${processedFiles.length} files, starting detection...`)

    // Trigger automatic detection for each file
    processedFiles.forEach(async (fileObj) => {
      await detectFileMetadata(fileObj.id, fileObj.name)
    })
  }

  // Detect file metadata (tienda + tipo) from filename
  const detectFileMetadata = async (fileId, filename) => {
    // Update status to detecting
    setFiles(prev => prev.map(f =>
      f.id === fileId ? { ...f, status: 'detecting' } : f
    ))

    try {
      const detection = await fileDetectionService.detectFileMetadata(filename)

      if (detection) {
        // Update file with detection
        setFiles(prev => prev.map(f =>
          f.id === fileId ? {
            ...f,
            tipo: detection.tipo,
            tienda: detection.tienda,
            status: 'ready',
            detected: detection
          } : f
        ))

        console.log(`Detected ${filename}: ${detection.tienda} / ${detection.tipo} (${detection.source}, confidence: ${detection.confidence.toFixed(2)})`)
      } else {
        // Detection failed, keep as pending
        setFiles(prev => prev.map(f =>
          f.id === fileId ? { ...f, status: 'pending' } : f
        ))
        console.warn(`Detection failed for ${filename}`)
      }
    } catch (error) {
      console.error(`Error detecting ${filename}:`, error)
      setFiles(prev => prev.map(f =>
        f.id === fileId ? {
          ...f,
          status: 'error',
          error: 'Error al detectar'
        } : f
      ))
    }
  }

  // Drag & drop handlers
  const handleDragOver = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragging(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragging(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragging(false)

    const droppedFiles = e.dataTransfer.files
    if (droppedFiles && droppedFiles.length > 0) {
      handleFiles(droppedFiles)
    }
  }

  // File input click handler
  const handleFileInputChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFiles(e.target.files)
    }
  }

  // Remove file from list
  const handleRemoveFile = (fileId) => {
    setFiles(prev => prev.filter(f => f.id !== fileId))
  }

  // Update file metadata
  const handleUpdateFile = async (fileId, updates) => {
    setFiles(prev => prev.map(f =>
      f.id === fileId ? { ...f, ...updates } : f
    ))

    // If user changed tipo or tienda, save to learning system
    if (updates.tipo || updates.tienda) {
      const file = files.find(f => f.id === fileId)
      if (file && file.tipo !== 'seleccionar' && file.tienda !== 'seleccionar') {
        try {
          await learningService.saveLearning(
            file.name,
            updates.tienda || file.tienda,
            updates.tipo || file.tipo,
            'user' // TODO: Get actual user from auth
          )
          console.log(`Saved learning for ${file.name}`)
        } catch (error) {
          console.error('Error saving learning:', error)
        }
      }
    }
  }

  // Process all files (upload batch)
  const handleProcessFiles = async () => {
    // Validate that all files have tipo and tienda selected
    const incompleteFiles = files.filter(f =>
      f.tipo === 'seleccionar' || f.tienda === 'seleccionar'
    )

    if (incompleteFiles.length > 0) {
      alert(`Por favor, selecciona tipo y tienda para todos los archivos (${incompleteFiles.length} pendientes)`)
      return
    }

    // Validar que los archivos tipo "banco" tengan banco seleccionado
    const bancoIncompleto = files.filter(f =>
      f.tipo === 'banco' && f.banco === 'seleccionar'
    )

    if (bancoIncompleto.length > 0) {
      alert(`Por favor, selecciona el banco para ${bancoIncompleto.length} archivo(s) de tipo "banco"`)
      return
    }

    setUploading(true)
    console.log(`Starting batch upload of ${files.length} files`)

    // Save all learnings before processing
    for (const file of files) {
      if (file.tipo !== 'seleccionar' && file.tienda !== 'seleccionar') {
        try {
          await learningService.saveLearning(
            file.name,
            file.tienda,
            file.tipo,
            'user' // TODO: Get actual user from auth
          )
          console.log(`Saved learning for ${file.name}`)
        } catch (error) {
          console.error(`Error saving learning for ${file.name}:`, error)
        }
      }
    }

    try {
      // Upload batch with progress tracking
      const results = await uploadService.uploadBatch(
        files,
        // Per-file progress callback
        (progress) => {
          const { fileId, phase, progress: percent, message } = progress

          setFiles(prev => prev.map(f => {
            if (f.id !== fileId) return f

            // Update file state based on phase
            if (phase === 1) {
              // Phase 1: Upload
              return {
                ...f,
                status: 'uploading',
                uploadProgress: percent,
                progressMessage: message
              }
            } else if (phase === 2) {
              // Phase 2: Processing
              return {
                ...f,
                status: 'processing',
                processingProgress: percent,
                progressMessage: message
              }
            }

            return f
          }))
        },
        // Batch progress callback
        (batchProgress) => {
          console.log(`Batch progress: ${batchProgress.current}/${batchProgress.total} (${batchProgress.percentage}%)`)
        }
      )

      // Update files with final results
      setFiles(prev => prev.map(f => {
        const result = results.find(r => r.fileId === f.id)
        if (!result) return f

        if (result.success) {
          return {
            ...f,
            status: 'completed',
            uploadProgress: 100,
            processingProgress: 100,
            progressMessage: 'Completado',
            jobId: result.result.jobId
          }
        } else {
          return {
            ...f,
            status: 'error',
            error: result.error,
            progressMessage: 'Error'
          }
        }
      }))

      setUploading(false)

      // Count successes
      const successCount = results.filter(r => r.success).length
      const failCount = results.length - successCount

      if (failCount === 0) {
        alert(`${successCount} archivos procesados correctamente`)

        // Notify parent to switch to Conciliación tab
        if (onFilesUploaded) {
          onFilesUploaded(results.filter(r => r.success))
        }
      } else {
        alert(`Procesamiento completado: ${successCount} exitosos, ${failCount} con errores`)
      }

    } catch (error) {
      console.error('Error in batch upload:', error)
      setUploading(false)
      alert(`Error al procesar archivos: ${error.message}`)
    }
  }

  // Render file type badge
  const renderFileTypeBadge = (mimeType) => {
    const ext = FILE_TYPE_EXTENSIONS[mimeType] || 'FILE'
    return (
      <span style={{
        padding: '0.25rem 0.5rem',
        borderRadius: '4px',
        background: 'var(--bg-tertiary)',
        color: 'var(--text-secondary)',
        fontSize: '0.75rem',
        fontWeight: '600'
      }}>
        {ext}
      </span>
    )
  }

  // Render status icon
  const renderStatusIcon = (file) => {
    switch (file.status) {
      case 'detecting':
        return <Loader size={16} color="#3b82f6" className="animate-spin" />
      case 'uploading':
      case 'processing':
        return <Loader size={16} color="#d4af37" className="animate-spin" />
      case 'completed':
        return <Check size={16} color="#047857" strokeWidth={2.5} />
      case 'ready':
        return <Check size={16} color="#3b82f6" strokeWidth={2.5} />
      case 'error':
        return <AlertCircle size={16} color="#b91c1c" strokeWidth={2} />
      default:
        return <FileText size={16} color="var(--text-secondary)" />
    }
  }

  // Render progress bar
  const renderProgressBar = (file) => {
    if (file.status !== 'uploading' && file.status !== 'processing') {
      return null
    }

    const progress = file.status === 'uploading'
      ? file.uploadProgress
      : file.processingProgress

    return (
      <div style={{ marginTop: '0.5rem', width: '100%' }}>
        <div style={{
          height: '4px',
          background: 'var(--bg-tertiary)',
          borderRadius: '2px',
          overflow: 'hidden'
        }}>
          <div style={{
            height: '100%',
            width: `${progress}%`,
            background: '#d4af37',
            transition: 'width 0.3s ease'
          }} />
        </div>
        <div style={{
          fontSize: '0.75rem',
          color: 'var(--text-tertiary)',
          marginTop: '0.25rem'
        }}>
          {file.progressMessage} ({progress}%)
        </div>
      </div>
    )
  }

  return (
    <div style={{
      maxWidth: '1400px',
      margin: '0 auto',
      padding: '1rem'
    }}>
      {/* Header */}
      <div style={{ marginBottom: '2rem', textAlign: 'center' }}>
        <Upload size={48} color="#d4af37" strokeWidth={1.5} style={{ marginBottom: '1rem' }} />
        <h1 style={{
          fontSize: '1.75rem',
          fontWeight: '600',
          color: 'var(--text-primary)',
          marginBottom: '0.5rem'
        }}>
          Carga de Archivos para Conciliación
        </h1>
        <p style={{
          fontSize: '0.95rem',
          color: 'var(--text-secondary)',
          maxWidth: '700px',
          margin: '0 auto'
        }}>
          Arrastra múltiples archivos o haz clic para seleccionarlos.
          El sistema detectará automáticamente la tienda y tipo.
        </p>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        style={{
          border: dragging ? '2px solid #d4af37' : '2px dashed var(--border-color)',
          borderRadius: '12px',
          padding: '3rem 2rem',
          textAlign: 'center',
          background: dragging ? 'rgba(212, 175, 55, 0.05)' : 'var(--bg-secondary)',
          transition: 'all 0.3s ease',
          cursor: 'pointer',
          marginBottom: '2rem'
        }}
      >
        <FileText
          size={64}
          color={dragging ? '#d4af37' : 'var(--text-secondary)'}
          strokeWidth={1}
          style={{ marginBottom: '1rem', opacity: dragging ? 1 : 0.5 }}
        />
        <p style={{
          fontSize: '1.125rem',
          color: dragging ? '#d4af37' : 'var(--text-primary)',
          marginBottom: '0.5rem',
          fontWeight: '500'
        }}>
          {dragging ? 'Suelta los archivos aquí' : 'Arrastra archivos o haz clic para seleccionar'}
        </p>
        <p style={{
          fontSize: '0.875rem',
          color: 'var(--text-tertiary)'
        }}>
          Formatos soportados: PDF, Excel, CSV • Máximo 50MB por archivo
        </p>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".pdf,.xls,.xlsx,.csv"
          onChange={handleFileInputChange}
          style={{ display: 'none' }}
        />
      </div>

      {/* File List */}
      {files.length > 0 && (
        <div style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: '12px',
          padding: '1.5rem',
          marginBottom: '2rem'
        }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '1.5rem'
          }}>
            <h3 style={{
              fontSize: '1.125rem',
              fontWeight: '600',
              color: 'var(--text-primary)'
            }}>
              Archivos ({files.length})
            </h3>
            <button
              onClick={handleProcessFiles}
              disabled={uploading || files.length === 0}
              style={{
                padding: '0.75rem 1.5rem',
                background: uploading ? '#666' : '#d4af37',
                color: '#000',
                border: 'none',
                borderRadius: '8px',
                fontWeight: '600',
                cursor: uploading ? 'not-allowed' : 'pointer',
                opacity: uploading ? 0.6 : 1,
                transition: 'all 0.2s ease'
              }}
            >
              {uploading ? 'Procesando...' : 'Procesar Archivos'}
            </button>
          </div>

          {/* File Items */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {files.map(file => (
              <div
                key={file.id}
                style={{
                  background: 'var(--bg-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: '8px',
                  padding: '1rem',
                  display: 'grid',
                  gridTemplateColumns: 'auto 1fr auto auto auto auto',
                  gap: '1rem',
                  alignItems: 'center'
                }}
              >
                {/* Status Icon */}
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  {renderStatusIcon(file)}
                </div>

                {/* File Info */}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{
                    fontSize: '0.95rem',
                    fontWeight: '500',
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    marginBottom: '0.25rem'
                  }}>
                    {file.name}
                  </div>
                  <div style={{
                    display: 'flex',
                    gap: '0.75rem',
                    alignItems: 'center'
                  }}>
                    {renderFileTypeBadge(file.type)}
                    <span style={{
                      fontSize: '0.875rem',
                      color: 'var(--text-tertiary)'
                    }}>
                      {formatFileSize(file.size)}
                    </span>
                  </div>
                  {/* Progress Bar */}
                  {renderProgressBar(file)}
                </div>

                {/* Tipo Selector */}
                <select
                  value={file.tipo}
                  onChange={(e) => handleUpdateFile(file.id, { tipo: e.target.value })}
                  style={{
                    padding: '0.5rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-secondary)',
                    color: file.tipo === 'seleccionar' ? 'var(--text-tertiary)' : 'var(--text-primary)',
                    fontSize: '0.875rem',
                    cursor: 'pointer'
                  }}
                >
                  {TIPOS_ARCHIVO.map(tipo => (
                    <option key={tipo} value={tipo}>
                      {tipo === 'seleccionar' ? '-- Tipo --' : tipo.charAt(0).toUpperCase() + tipo.slice(1)}
                    </option>
                  ))}
                </select>

                {/* Tienda Selector */}
                <select
                  value={file.tienda}
                  onChange={(e) => handleUpdateFile(file.id, { tienda: e.target.value })}
                  style={{
                    padding: '0.5rem',
                    borderRadius: '6px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-secondary)',
                    color: file.tienda === 'seleccionar' ? 'var(--text-tertiary)' : 'var(--text-primary)',
                    fontSize: '0.875rem',
                    cursor: 'pointer'
                  }}
                >
                  {TIENDAS.map(tienda => (
                    <option key={tienda} value={tienda}>
                      {tienda === 'seleccionar' ? '-- Tienda --' : tienda}
                    </option>
                  ))}
                </select>

                {/* Banco Selector - Solo visible cuando tipo es "banco" */}
                {file.tipo === 'banco' && (
                  <select
                    value={file.banco}
                    onChange={(e) => handleUpdateFile(file.id, { banco: e.target.value })}
                    style={{
                      padding: '0.5rem',
                      borderRadius: '6px',
                      border: file.bancoDetected ? '1px solid #22c55e' : '1px solid var(--border-color)',
                      background: file.bancoDetected ? 'rgba(34, 197, 94, 0.1)' : 'var(--bg-secondary)',
                      color: file.banco === 'seleccionar' ? 'var(--text-tertiary)' : 'var(--text-primary)',
                      fontSize: '0.875rem',
                      cursor: 'pointer'
                    }}
                    title={file.bancoDetected ? '✓ Detectado automáticamente' : 'Selecciona el banco'}
                  >
                    {BANCOS.map(banco => (
                      <option key={banco} value={banco}>
                        {banco === 'seleccionar' ? '-- Banco --' : banco}
                      </option>
                    ))}
                  </select>
                )}

                {/* Remove Button */}
                <button
                  onClick={() => handleRemoveFile(file.id)}
                  style={{
                    padding: '0.5rem',
                    background: 'transparent',
                    border: '1px solid var(--border-color)',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseOver={(e) => {
                    e.currentTarget.style.background = 'rgba(185, 28, 28, 0.1)'
                    e.currentTarget.style.borderColor = '#b91c1c'
                  }}
                  onMouseOut={(e) => {
                    e.currentTarget.style.background = 'transparent'
                    e.currentTarget.style.borderColor = 'var(--border-color)'
                  }}
                >
                  <X size={16} color="#b91c1c" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty State Message */}
      {files.length === 0 && (
        <div style={{
          textAlign: 'center',
          padding: '2rem',
          color: 'var(--text-tertiary)',
          fontSize: '0.95rem'
        }}>
          No hay archivos cargados. Arrastra archivos o haz clic en la zona de carga para comenzar.
        </div>
      )}
    </div>
  )
}
