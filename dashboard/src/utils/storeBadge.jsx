/**
 * UTILIDAD: Helper para renderizar badges de tienda
 */

import React from 'react';

/**
 * Renderiza un badge de tienda con colores apropiados
 * @param {string} org - Nombre de la tienda
 * @returns {JSX.Element} Badge de tienda
 */
export const renderStoreBadge = (org) => {
  if (!org || org === '-') {
    return <span className="badge-tienda">-</span>;
  }

  let badgeClass = 'badge-tienda ';
  const orgLower = org.toLowerCase();

  if (orgLower.includes('plastic') || orgLower.includes('f.') || orgLower.includes('ferre')) {
    badgeClass += 'empresa';
  } else if (orgLower.includes('norte')) {
    badgeClass += 'pinco-norte';
  } else if (orgLower.includes('centro')) {
    badgeClass += 'pinco-centro';
  } else if (orgLower.includes('sur')) {
    badgeClass += 'pinco-sur';
  }

  return <span className={badgeClass}>{org}</span>;
};

/**
 * Crea la definición de columna de tienda para DataTable
 * @param {function} t - Función de traducción
 * @returns {object} Definición de columna
 */
export const createStoreColumn = (t) => ({
  key: 'org',
  header: t('tables.pendientes.columns.tienda'),
  width: '120px',
  accessor: (row) => row.org || row.venta?.org || row.banco?.org || '-',
  render: (row) => renderStoreBadge(row.org || row.venta?.org || row.banco?.org),
  className: 'text-center'
});
