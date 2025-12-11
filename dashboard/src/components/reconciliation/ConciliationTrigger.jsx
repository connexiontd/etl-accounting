/**
 * COMPONENTE: BOTÓN "INICIAR CONCILIACIÓN MANUAL"
 *
 * Permite al usuario seleccionar fecha y tienda para iniciar
 * el proceso de conciliación automática.
 *
 * CARACTERÍSTICAS:
 * - Selector de fecha (datepicker)
 * - Selector de tienda/organización
 * - Validación de datos disponibles
 * - Conexión a backend vía POST
 * - Manejo de errores
 * - Estados de carga
 */

import React, { useState, useEffect } from 'react';
import '../../styles/ConciliationTrigger.css';
import { t } from '../../i18n/i18n-es';

function ConciliationTrigger({ onStart }) {
  // Estados
  const [fecha, setFecha] = useState('');
  const [store, setStore] = useState('P. Norte');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [datosDisponibles, setDatosDisponibles] = useState(null);
  const [validando, setValidando] = useState(false);

  // Lista de tiendas
  const TIENDAS = [
    { value: '*', label: '\u{1F3EA} Todas las Tiendas' },
    { value: 'F. Plastic', label: 'F. Plastic' },
    { value: 'P. Norte', label: 'P. Norte' },
    { value: 'P. Centro', label: 'P. Centro' },
    { value: 'P. Sur', label: 'P. Sur' }
  ];

  /**
   * Valida si hay datos disponibles para la fecha/tienda seleccionada
   */
  const validarDatosDisponibles = async (fechaSeleccionada, storeSeleccionada) => {
    if (!fechaSeleccionada) {
      setDatosDisponibles(null);
      return;
    }

    setValidando(true);
    setError(null);

    try {
      const response = await fetch('/api/reconciliation/check-availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha: fechaSeleccionada,
          store: storeSeleccionada
        })
      });

      if (!response.ok) {
        throw new Error(`Error ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      setDatosDisponibles(data);

    } catch (err) {
      console.error('Error validando datos disponibles:', err);
      setError(t('errors.validationError'));
      setDatosDisponibles(null);
    } finally {
      setValidando(false);
    }
  };

  /**
   * Efecto para validar cuando cambia fecha o tienda
   */
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      validarDatosDisponibles(fecha, store);
    }, 300); // Debounce de 300ms

    return () => clearTimeout(timeoutId);
  }, [fecha, store]);

  /**
   * Handler para iniciar la conciliación
   */
  const handleIniciarConciliacion = async () => {
    if (!fecha) {
      setError(t('conciliacion.trigger.selectDate'));
      return;
    }

    if (!datosDisponibles || !datosDisponibles.tiene_datos) {
      setError(t('conciliacion.trigger.noData'));
      return;
    }

    setLoading(true);
    setError(null);

    try {
      console.log('[CONCILIATION-TRIGGER] Iniciando conciliación:', { fecha, store });

      const response = await fetch('/api/reconciliation/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fecha,
          store,
          auto_aprobar: true // Usar auto-aprobación por defecto
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Error ${response.status}`);
      }

      const result = await response.json();
      console.log('[CONCILIATION-TRIGGER] Conciliación iniciada:', result);

      // Notificar al componente padre
      if (onStart) {
        onStart({
          fecha,
          store,
          executionId: result.execution_id,
          sseUrl: result.sse_url
        });
      }

    } catch (err) {
      console.error('[CONCILIATION-TRIGGER] Error:', err);
      setError(err.message || t('errors.conciliacionFailed'));
    } finally {
      setLoading(false);
    }
  };

  /**
   * Renderizado de información de datos disponibles
   */
  const renderDatosDisponibles = () => {
    if (validando) {
      return (
        <div className="datos-info validando">
          <span className="spinner">⏳</span>
          <span>{t('upload.validating')}</span>
        </div>
      );
    }

    if (!datosDisponibles) {
      return null;
    }

    if (!datosDisponibles.tiene_datos) {
      return (
        <div className="datos-info sin-datos">
          <span className="icon">⚠️</span>
          <div>
            <strong>{t('conciliacion.trigger.noData')}</strong>
            <p>No se encontraron ventas o movimientos bancarios para esta fecha/tienda</p>
          </div>
        </div>
      );
    }

    return (
      <div className="datos-info disponibles">
        <span className="icon">✅</span>
        <div>
          <strong>Datos disponibles</strong>
          <p>
            {datosDisponibles.ventas_pendientes} ventas pendientes •
            {datosDisponibles.movimientos_pendientes} movimientos bancarios
          </p>
          {datosDisponibles.ultima_conciliacion && (
            <small>
              Última conciliación: {new Date(datosDisponibles.ultima_conciliacion).toLocaleString('es-VE')}
            </small>
          )}
        </div>
      </div>
    );
  };

  /**
   * Determinar si el botón debe estar deshabilitado
   */
  const isDisabled = () => {
    return loading ||
           validando ||
           !fecha ||
           !datosDisponibles ||
           !datosDisponibles.tiene_datos;
  };

  return (
    <div className="conciliation-trigger">
      <div className="trigger-header">
        <h2>{t('conciliacion.trigger.title')}</h2>
        <p className="subtitle">
          {t('conciliacion.trigger.subtitle')}
        </p>
      </div>

      <div className="trigger-form">
        {/* Selector de Fecha */}
        <div className="form-group">
          <label htmlFor="fecha">{t('conciliacion.trigger.selectDate')}</label>
          <input
            id="fecha"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            max={new Date().toISOString().split('T')[0]} // No permitir fechas futuras
            disabled={loading}
            className="date-input"
          />
          <small className="help-text">
            {t('conciliacion.trigger.dateHelp')}
          </small>
        </div>

        {/* Selector de Tienda */}
        <div className="form-group">
          <label htmlFor="store">{t('conciliacion.trigger.selectStore')}</label>
          <select
            id="store"
            value={store}
            onChange={(e) => setStore(e.target.value)}
            disabled={loading}
            className="store-select"
          >
            {TIENDAS.map(tienda => (
              <option key={tienda.value} value={tienda.value}>
                {tienda.label}
              </option>
            ))}
          </select>
          <small className="help-text">
            {t('conciliacion.trigger.storeHelp')}
          </small>
        </div>

        {/* Información de datos disponibles */}
        {renderDatosDisponibles()}

        {/* Mensaje de error */}
        {error && (
          <div className="error-message">
            <span className="icon">❌</span>
            <span>{error}</span>
          </div>
        )}

        {/* Botón de inicio */}
        <div className="form-actions">
          <button
            onClick={handleIniciarConciliacion}
            disabled={isDisabled()}
            className={`btn-primary ${loading ? 'loading' : ''}`}
          >
            {loading ? (
              <>
                <span className="spinner">⏳</span>
                <span>{t('conciliacion.trigger.starting')}</span>
              </>
            ) : (
              <>
                <span className="icon">🚀</span>
                <span>{t('conciliacion.trigger.startButton')}</span>
              </>
            )}
          </button>
        </div>

        {/* Información adicional */}
        <div className="info-box">
          <h4>{t('conciliacion.trigger.infoTitle')}</h4>
          <ul>
            {t('conciliacion.trigger.infoItems').map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
          <p>
            <strong>{t('conciliacion.trigger.estimatedTime')}</strong>
          </p>
        </div>
      </div>
    </div>
  );
}

export default ConciliationTrigger;
