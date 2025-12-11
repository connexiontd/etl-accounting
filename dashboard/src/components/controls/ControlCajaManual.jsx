/**
 * COMPONENTE: Control de Caja Manual
 *
 * Permite registrar movimientos de caja que no aparecen automáticamente
 * en el sistema (gastos menores, ajustes, etc.)
 */

import React, { useState } from 'react';
import DataTable from './DataTable';
import '../../styles/ControlCajaManual.css';

function ControlCajaManual({ fecha, store, onSave }) {
  const [movimientos, setMovimientos] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editingMovimiento, setEditingMovimiento] = useState(null);

  // Form state
  const [formData, setFormData] = useState({
    fecha: fecha || new Date().toISOString().split('T')[0],
    descripcion: '',
    tipo: 'egreso',
    monto: '',
    tienda: store || 'P. Norte',
    responsable: '',
    observaciones: ''
  });

  /**
   * Columnas de la tabla
   */
  const columns = [
    {
      key: 'fecha',
      header: 'Fecha',
      width: '110px',
      accessor: (row) => new Date(row.fecha).toLocaleDateString('es-VE'),
      className: 'text-center'
    },
    {
      key: 'descripcion',
      header: 'Descripción',
      width: '250px',
      accessor: (row) => row.descripcion
    },
    {
      key: 'tipo',
      header: 'Tipo',
      width: '100px',
      render: (row) => (
        <span className={`badge-tipo ${row.tipo}`}>
          {row.tipo === 'ingreso' && '💰 Ingreso'}
          {row.tipo === 'egreso' && '💸 Egreso'}
          {row.tipo === 'ajuste' && '🔧 Ajuste'}
        </span>
      ),
      className: 'text-center'
    },
    {
      key: 'monto',
      header: 'Monto',
      width: '130px',
      render: (row) => {
        const isNegative = row.tipo === 'egreso';
        return (
          <span className={`monto ${isNegative ? 'negativo' : 'positivo'}`}>
            {isNegative ? '-' : '+'}
            {Math.abs(Number(row.monto)).toLocaleString('es-VE', {
              minimumFractionDigits: 2
            })} Bs
          </span>
        );
      },
      className: 'text-right'
    },
    {
      key: 'tienda',
      header: 'Tienda',
      width: '120px',
      accessor: (row) => row.tienda,
      className: 'text-center'
    },
    {
      key: 'responsable',
      header: 'Responsable',
      width: '150px',
      accessor: (row) => row.responsable || '-'
    },
    {
      key: 'acciones',
      header: 'Acciones',
      width: '150px',
      sortable: false,
      render: (row) => (
        <div className="table-actions">
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleEdit(row);
            }}
            className="btn-action btn-edit"
          >
            ✏️ Editar
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleDelete(row);
            }}
            className="btn-action btn-delete"
          >
            🗑️ Eliminar
          </button>
        </div>
      ),
      className: 'text-center'
    }
  ];

  /**
   * Abrir modal para nuevo movimiento
   */
  const handleAdd = () => {
    setEditingMovimiento(null);
    setFormData({
      fecha: fecha || new Date().toISOString().split('T')[0],
      descripcion: '',
      tipo: 'egreso',
      monto: '',
      tienda: store || 'P. Norte',
      responsable: '',
      observaciones: ''
    });
    setShowModal(true);
  };

  /**
   * Editar movimiento existente
   */
  const handleEdit = (movimiento) => {
    setEditingMovimiento(movimiento);
    setFormData({ ...movimiento });
    setShowModal(true);
  };

  /**
   * Eliminar movimiento
   */
  const handleDelete = (movimiento) => {
    if (window.confirm('¿Estás seguro de eliminar este movimiento?')) {
      setMovimientos(prev => prev.filter(m => m.id !== movimiento.id));
      console.log('[CONTROL-CAJA] Movimiento eliminado:', movimiento);
      // TODO: Llamar API para eliminar
    }
  };

  /**
   * Guardar movimiento (nuevo o editado)
   */
  const handleSave = () => {
    // Validar
    if (!formData.descripcion || !formData.monto) {
      alert('Por favor completa todos los campos requeridos');
      return;
    }

    if (editingMovimiento) {
      // Editar existente
      setMovimientos(prev =>
        prev.map(m => m.id === editingMovimiento.id ? { ...formData, id: m.id } : m)
      );
      console.log('[CONTROL-CAJA] Movimiento editado:', formData);
    } else {
      // Crear nuevo
      const nuevoMovimiento = {
        ...formData,
        id: Date.now(),
        creado_en: new Date().toISOString()
      };
      setMovimientos(prev => [...prev, nuevoMovimiento]);
      console.log('[CONTROL-CAJA] Movimiento creado:', nuevoMovimiento);
    }

    // TODO: Llamar API para guardar
    if (onSave) {
      onSave(formData);
    }

    setShowModal(false);
  };

  /**
   * Calcular totales
   */
  const totales = movimientos.reduce((acc, mov) => {
    const monto = Number(mov.monto);
    if (mov.tipo === 'ingreso') acc.ingresos += monto;
    if (mov.tipo === 'egreso') acc.egresos += monto;
    if (mov.tipo === 'ajuste') acc.ajustes += monto;
    return acc;
  }, { ingresos: 0, egresos: 0, ajustes: 0 });

  const saldo = totales.ingresos - totales.egresos + totales.ajustes;

  return (
    <div className="control-caja-manual">
      {/* Header */}
      <div className="control-header">
        <div>
          <h2>💰 Control de Caja Manual</h2>
          <p className="control-description">
            Registra movimientos de caja que no aparecen automáticamente en el sistema
          </p>
        </div>
        <button onClick={handleAdd} className="btn-add">
          ➕ Agregar Movimiento
        </button>
      </div>

      {/* Info Banner */}
      <div className="info-banner">
        <span className="info-icon">ℹ️</span>
        <div className="info-text">
          <strong>¿Para qué sirve esto?</strong>
          <p>
            Usa el control de caja manual para registrar gastos menores, ajustes, o movimientos
            que no se reflejan automáticamente (cambio de billetes, préstamos temporales, etc.)
          </p>
        </div>
      </div>

      {/* Tabla */}
      <DataTable
        columns={columns}
        data={movimientos}
        pageSize={10}
        searchable={true}
        sortable={true}
        exportable={true}
        emptyMessage="No hay movimientos registrados. ¡Agrega el primero!"
        className="control-caja-table"
      />

      {/* Totales */}
      {movimientos.length > 0 && (
        <div className="control-totales">
          <div className="total-item ingreso">
            <span className="total-label">💰 Total Ingresos:</span>
            <span className="total-value">
              +{totales.ingresos.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
            </span>
          </div>
          <div className="total-item egreso">
            <span className="total-label">💸 Total Egresos:</span>
            <span className="total-value">
              -{totales.egresos.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
            </span>
          </div>
          <div className="total-item ajuste">
            <span className="total-label">🔧 Total Ajustes:</span>
            <span className="total-value">
              {totales.ajustes >= 0 ? '+' : ''}
              {totales.ajustes.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
            </span>
          </div>
          <div className={`total-item saldo ${saldo >= 0 ? 'positivo' : 'negativo'}`}>
            <span className="total-label">📊 Saldo:</span>
            <span className="total-value">
              {saldo >= 0 ? '+' : ''}
              {saldo.toLocaleString('es-VE', { minimumFractionDigits: 2 })} Bs
            </span>
          </div>
        </div>
      )}

      {/* Modal de formulario */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3>{editingMovimiento ? '✏️ Editar Movimiento' : '➕ Nuevo Movimiento'}</h3>
              <button onClick={() => setShowModal(false)} className="btn-close">✕</button>
            </div>

            <div className="modal-body">
              <div className="form-grid">
                {/* Fecha */}
                <div className="form-group">
                  <label>Fecha *</label>
                  <input
                    type="date"
                    value={formData.fecha}
                    onChange={(e) => setFormData({ ...formData, fecha: e.target.value })}
                    required
                  />
                </div>

                {/* Tipo */}
                <div className="form-group">
                  <label>Tipo *</label>
                  <select
                    value={formData.tipo}
                    onChange={(e) => setFormData({ ...formData, tipo: e.target.value })}
                    required
                  >
                    <option value="ingreso">💰 Ingreso</option>
                    <option value="egreso">💸 Egreso</option>
                    <option value="ajuste">🔧 Ajuste</option>
                  </select>
                </div>

                {/* Monto */}
                <div className="form-group">
                  <label>Monto (Bs) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.monto}
                    onChange={(e) => setFormData({ ...formData, monto: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                </div>

                {/* Tienda */}
                <div className="form-group">
                  <label>Tienda *</label>
                  <select
                    value={formData.tienda}
                    onChange={(e) => setFormData({ ...formData, tienda: e.target.value })}
                    required
                  >
                    <option value="F. Plastic">F. Plastic</option>
                    <option value="P. Norte">P. Norte</option>
                    <option value="P. Centro">P. Centro</option>
                    <option value="P. Sur">P. Sur</option>
                  </select>
                </div>

                {/* Descripción */}
                <div className="form-group full-width">
                  <label>Descripción *</label>
                  <input
                    type="text"
                    value={formData.descripcion}
                    onChange={(e) => setFormData({ ...formData, descripcion: e.target.value })}
                    placeholder="Ej: Compra de materiales de oficina"
                    required
                  />
                </div>

                {/* Responsable */}
                <div className="form-group">
                  <label>Responsable</label>
                  <input
                    type="text"
                    value={formData.responsable}
                    onChange={(e) => setFormData({ ...formData, responsable: e.target.value })}
                    placeholder="Nombre del responsable"
                  />
                </div>

                {/* Observaciones */}
                <div className="form-group full-width">
                  <label>Observaciones</label>
                  <textarea
                    value={formData.observaciones}
                    onChange={(e) => setFormData({ ...formData, observaciones: e.target.value })}
                    placeholder="Información adicional (opcional)"
                    rows="3"
                  />
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button onClick={() => setShowModal(false)} className="btn-cancel">
                Cancelar
              </button>
              <button onClick={handleSave} className="btn-save">
                💾 Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ControlCajaManual;
