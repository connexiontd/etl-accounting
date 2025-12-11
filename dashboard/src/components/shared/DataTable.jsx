/**
 * COMPONENTE BASE: DataTable
 *
 * Tabla reutilizable con características avanzadas:
 * - Paginación configurable (10, 25, 50, 100 registros)
 * - Ordenamiento por columnas (asc/desc)
 * - Búsqueda global
 * - Selección de filas
 * - Acciones por fila
 * - Exportar a CSV/Excel
 * - Responsive
 */

import React, { useState, useMemo } from 'react';
import '../../styles/DataTable.css';
import { t } from '../../i18n/i18n-es';

function DataTable({
  columns,           // Array de definiciones de columnas
  data,              // Array de datos
  pageSize = 25,     // Tamaño de página por defecto
  searchable = true, // Habilitar búsqueda
  sortable = true,   // Habilitar ordenamiento
  exportable = true, // Habilitar exportación
  selectable = false,// Habilitar selección de filas
  onRowClick,        // Callback al hacer click en fila
  onSelectionChange, // Callback cuando cambia selección
  emptyMessage,      // Mensaje personalizado de tabla vacía
  className = ''
}) {
  // Estados
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(pageSize);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [selectedRows, setSelectedRows] = useState(new Set());

  /**
   * Filtrar datos por búsqueda
   */
  const filteredData = useMemo(() => {
    if (!searchable || !searchTerm) return data;

    const lowercaseSearch = searchTerm.toLowerCase();

    return data.filter(row => {
      return columns.some(col => {
        const value = col.accessor ? col.accessor(row) : row[col.key];
        return String(value).toLowerCase().includes(lowercaseSearch);
      });
    });
  }, [data, searchTerm, columns, searchable]);

  /**
   * Ordenar datos
   */
  const sortedData = useMemo(() => {
    if (!sortable || !sortConfig.key) return filteredData;

    const sorted = [...filteredData].sort((a, b) => {
      const column = columns.find(col => col.key === sortConfig.key);

      let aValue = column.accessor ? column.accessor(a) : a[column.key];
      let bValue = column.accessor ? column.accessor(b) : b[column.key];

      // Manejar valores nulos
      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      // Comparación numérica
      if (typeof aValue === 'number' && typeof bValue === 'number') {
        return sortConfig.direction === 'asc' ? aValue - bValue : bValue - aValue;
      }

      // Comparación de strings
      aValue = String(aValue).toLowerCase();
      bValue = String(bValue).toLowerCase();

      if (aValue < bValue) return sortConfig.direction === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortConfig.direction === 'asc' ? 1 : -1;
      return 0;
    });

    return sorted;
  }, [filteredData, sortConfig, columns, sortable]);

  /**
   * Paginar datos
   */
  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return sortedData.slice(startIndex, endIndex);
  }, [sortedData, currentPage, itemsPerPage]);

  /**
   * Calcular información de paginación
   */
  const totalPages = Math.ceil(sortedData.length / itemsPerPage);
  const startRecord = sortedData.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1;
  const endRecord = Math.min(currentPage * itemsPerPage, sortedData.length);

  /**
   * Handler para ordenamiento
   */
  const handleSort = (columnKey) => {
    if (!sortable) return;

    setSortConfig(prevConfig => {
      if (prevConfig.key === columnKey) {
        return {
          key: columnKey,
          direction: prevConfig.direction === 'asc' ? 'desc' : 'asc'
        };
      }
      return { key: columnKey, direction: 'asc' };
    });
  };

  /**
   * Handler para cambio de página
   */
  const handlePageChange = (newPage) => {
    setCurrentPage(Math.max(1, Math.min(newPage, totalPages)));
  };

  /**
   * Handler para cambio de items por página
   */
  const handleItemsPerPageChange = (e) => {
    setItemsPerPage(Number(e.target.value));
    setCurrentPage(1);
  };

  /**
   * Handler para selección de fila
   */
  const handleRowSelect = (rowId) => {
    if (!selectable) return;

    setSelectedRows(prev => {
      const newSet = new Set(prev);
      if (newSet.has(rowId)) {
        newSet.delete(rowId);
      } else {
        newSet.add(rowId);
      }

      if (onSelectionChange) {
        onSelectionChange(Array.from(newSet));
      }

      return newSet;
    });
  };

  /**
   * Handler para seleccionar todas las filas
   */
  const handleSelectAll = () => {
    if (!selectable) return;

    if (selectedRows.size === paginatedData.length) {
      setSelectedRows(new Set());
      if (onSelectionChange) onSelectionChange([]);
    } else {
      const allIds = paginatedData.map((row, idx) => row.id || idx);
      setSelectedRows(new Set(allIds));
      if (onSelectionChange) onSelectionChange(allIds);
    }
  };

  /**
   * Exportar a CSV
   */
  const handleExport = () => {
    // Headers
    const headers = columns.map(col => col.header).join(',');

    // Rows
    const rows = sortedData.map(row => {
      return columns.map(col => {
        const value = col.accessor ? col.accessor(row) : row[col.key];
        // Escapar comillas y wrap en comillas si contiene coma
        const stringValue = String(value || '');
        return stringValue.includes(',') ? `"${stringValue.replace(/"/g, '""')}"` : stringValue;
      }).join(',');
    });

    const csv = [headers, ...rows].join('\n');

    // Crear blob y descargar
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `export_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  /**
   * Renderizar indicador de ordenamiento
   */
  const renderSortIndicator = (columnKey) => {
    if (!sortable) return null;
    if (sortConfig.key !== columnKey) return <span className="sort-indicator">⇅</span>;
    return sortConfig.direction === 'asc' ?
      <span className="sort-indicator active">↑</span> :
      <span className="sort-indicator active">↓</span>;
  };

  return (
    <div className={`data-table-container ${className}`}>
      {/* Toolbar */}
      <div className="data-table-toolbar">
        {/* Búsqueda */}
        {searchable && (
          <div className="search-box">
            <input
              type="text"
              placeholder={t('tables.search')}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="search-input"
            />
            <span className="search-icon">🔍</span>
          </div>
        )}

        {/* Acciones */}
        <div className="toolbar-actions">
          {exportable && (
            <button onClick={handleExport} className="btn-export" title={t('tables.export')}>
              📊 {t('tables.export')}
            </button>
          )}
        </div>
      </div>

      {/* Tabla */}
      <div className="table-wrapper">
        <table className="data-table">
          <thead>
            <tr>
              {selectable && (
                <th className="col-checkbox">
                  <input
                    type="checkbox"
                    checked={selectedRows.size === paginatedData.length && paginatedData.length > 0}
                    onChange={handleSelectAll}
                  />
                </th>
              )}
              {columns.map(col => (
                <th
                  key={col.key}
                  className={`${col.sortable !== false && sortable ? 'sortable' : ''} ${col.className || ''}`}
                  onClick={() => col.sortable !== false && handleSort(col.key)}
                  style={{ width: col.width }}
                >
                  <div className="th-content">
                    <span>{col.header}</span>
                    {col.sortable !== false && renderSortIndicator(col.key)}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0)} className="empty-message">
                  {emptyMessage || t('tables.noResults')}
                </td>
              </tr>
            ) : (
              paginatedData.map((row, rowIndex) => {
                const rowId = row.id || rowIndex;
                const isSelected = selectedRows.has(rowId);

                return (
                  <tr
                    key={rowId}
                    className={`${isSelected ? 'selected' : ''} ${onRowClick ? 'clickable' : ''}`}
                    onClick={() => onRowClick && onRowClick(row)}
                  >
                    {selectable && (
                      <td className="col-checkbox" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleRowSelect(rowId)}
                        />
                      </td>
                    )}
                    {columns.map(col => (
                      <td key={col.key} className={col.className || ''}>
                        {col.render
                          ? col.render(row, rowIndex)
                          : col.accessor
                            ? col.accessor(row)
                            : row[col.key]
                        }
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Paginación */}
      {sortedData.length > 0 && (
        <div className="data-table-footer">
          <div className="footer-info">
            <span>
              {t('tables.showing')} {startRecord} - {endRecord} {t('tables.of')} {sortedData.length} {t('tables.records')}
              {sortedData.length !== data.length && ` (${t('tables.filtered')} ${t('tables.of')} ${data.length} ${t('tables.total')})`}
            </span>
          </div>

          <div className="footer-controls">
            {/* Items por página */}
            <div className="items-per-page">
              <label>{t('tables.itemsPerPage')}:</label>
              <select value={itemsPerPage} onChange={handleItemsPerPageChange}>
                <option value="10">10</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
            </div>

            {/* Navegación de páginas */}
            <div className="pagination">
              <button
                onClick={() => handlePageChange(1)}
                disabled={currentPage === 1}
                className="btn-page"
                title="Primera página"
              >
                ⏮
              </button>
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                className="btn-page"
                title="Página anterior"
              >
                ◀
              </button>

              <span className="page-info">
                {t('tables.page')} {currentPage} {t('tables.of')} {totalPages}
              </span>

              <button
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                className="btn-page"
                title="Página siguiente"
              >
                ▶
              </button>
              <button
                onClick={() => handlePageChange(totalPages)}
                disabled={currentPage === totalPages}
                className="btn-page"
                title="Última página"
              >
                ⏭
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DataTable;
