/**
 * INTERNACIONALIZACIÓN - ESPAÑOL
 *
 * Todas las traducciones del sistema en español.
 * Organizado por módulos para facilitar mantenimiento.
 */

const translations_es = {
  // General
  general: {
    loading: 'Cargando...',
    error: 'Error',
    success: 'Éxito',
    warning: 'Advertencia',
    info: 'Información',
    save: 'Guardar',
    cancel: 'Cancelar',
    close: 'Cerrar',
    confirm: 'Confirmar',
    delete: 'Eliminar',
    edit: 'Editar',
    search: 'Buscar',
    filter: 'Filtrar',
    export: 'Exportar',
    refresh: 'Refrescar',
    view: 'Ver',
    actions: 'Acciones',
    noData: 'No hay datos disponibles',
    yes: 'Sí',
    no: 'No',
    remove: 'Remover',
    clear: 'Limpiar'
  },

  // Dashboard
  dashboard: {
    title: 'Sistema de Conciliación Automática',
    subtitle: 'Concilia automáticamente ventas con movimientos bancarios usando IA',
    welcome: 'Bienvenido al Dashboard',
    controls: {
      title: 'Controles y Filtros',
      export: 'Exportar datos',
      settings: 'Configuración'
    },
    filters: {
      dateRange: 'Rango de Fechas',
      today: 'Hoy',
      thisWeek: 'Esta Semana',
      thisMonth: 'Este Mes',
      custom: 'Personalizado',
      startDate: 'Fecha inicio',
      endDate: 'Fecha fin',
      search: 'Búsqueda',
      searchPlaceholder: 'Buscar por monto, cliente, factura...',
      advanced: 'Filtros Avanzados',
      stores: 'Tiendas',
      states: 'Estados',
      active: 'Filtros Activos',
      clearAll: 'Limpiar Todo'
    }
  },

  // Conciliación (no reconciliación)
  conciliacion: {
    title: 'Conciliación',
    iniciar: 'Iniciar Conciliación',
    iniciando: 'Iniciando conciliación...',
    procesando: 'Procesando...',
    completada: 'Completada',
    manual: 'Conciliación Manual',
    automatica: 'Conciliación Automática',
    pendiente: 'Pendiente',
    conciliado: 'Conciliado',
    revision: 'Revisión Manual',

    // Trigger
    trigger: {
      title: 'Iniciar Conciliación Manual',
      subtitle: 'Selecciona fecha y tienda para iniciar el proceso automático',
      selectDate: 'Fecha de Conciliación',
      selectStore: 'Tienda / Organización',
      startButton: 'Iniciar Conciliación',
      starting: 'Iniciando conciliación...',
      noData: 'No hay datos disponibles para esta fecha/tienda',
      dateHelp: 'Selecciona la fecha de las ventas y movimientos a conciliar',
      storeHelp: 'Organización para la cual realizar la conciliación',
      infoTitle: '¿Qué hace este proceso?',
      infoItems: [
        'Analiza las ventas pendientes de conciliación',
        'Busca coincidencias en movimientos bancarios',
        'Aplica 7 etapas de matching automático',
        'Auto-aprueba matches con alta confianza (>70%)',
        'Marca casos dudosos para revisión manual'
      ],
      estimatedTime: 'Tiempo estimado: 30 segundos - 2 minutos'
    },

    // Progress
    progress: {
      connecting: 'Estableciendo conexión...',
      preparing: 'Preparando conciliación...',
      stage: 'Etapa',
      of: 'de',
      matchesFound: 'Matches encontrados',
      timeEstimated: 'Tiempo estimado',
      completed: '¡Conciliación completada exitosamente!',
      error: 'Error en el proceso de conciliación',

      stages: {
        1: 'Diferencia ±0.5 Bs',
        2: 'Diferencia ±1 Bs',
        3: 'Diferencia ±2 Bs',
        4: 'Diferencia ±10 Bs',
        5: 'Diferencia ±20 Bs',
        6: 'POS con 10% tolerancia',
        7: 'Análisis con IA'
      },

      results: {
        title: 'Resumen de Resultados',
        conciliadas: 'Conciliadas',
        revision: 'Revisión Manual',
        pendientes: 'Pendientes',
        total: 'Total Ventas',
        successRate: 'Tasa de éxito'
      }
    }
  },

  // Tablas
  tables: {
    title: 'Tablas de Conciliación',
    showing: 'Mostrando',
    to: 'a',
    of: 'de',
    records: 'registros',
    filtered: 'filtrado de',
    total: 'totales',
    page: 'Página',
    itemsPerPage: 'Mostrar',
    search: 'Buscar...',
    export: 'Exportar',
    noResults: 'No hay resultados',

    // Pendientes
    pendientes: {
      title: 'Ventas Pendientes',
      description: 'Ventas que no han sido conciliadas automáticamente',
      empty: '¡Excelente! No hay ventas pendientes',
      buscar: 'Buscar',

      columns: {
        fecha: 'Fecha',
        cliente: 'Cliente',
        cedula: 'Cédula',
        montoBs: 'Monto (Bs)',
        montoUsd: 'Monto (USD)',
        metodo: 'Método',
        tienda: 'Tienda',
        acciones: 'Acciones',
        numFactura: 'N° Factura'
      },

      summary: {
        totalPendientes: 'Total pendientes',
        montoTotalBs: 'Monto total (Bs)',
        montoTotalUsd: 'Monto total (USD)'
      }
    },

    // Revisión Manual
    revision: {
      title: 'Revisión Manual',
      description: 'Matches con score 60-70% que requieren aprobación',
      empty: 'No hay matches pendientes de revisión',
      aprobar: 'Aprobar',
      rechazar: 'Rechazar',

      columns: {
        fechaVenta: 'Fecha Venta',
        cliente: 'Cliente',
        montoVenta: 'Monto Venta',
        descripcionBanco: 'Descripción Banco',
        montoBanco: 'Monto Banco',
        diferencia: 'Diferencia',
        score: 'Score',
        metodo: 'Método',
        acciones: 'Acciones'
      },

      summary: {
        requierenRevision: 'Requieren revisión',
        scorePromedio: 'Score promedio'
      }
    },

    // Transferencias Internas
    transferencias: {
      title: 'Transferencias Internas',
      description: 'Movimientos entre cuentas propias que no requieren conciliación',
      empty: 'No hay transferencias internas detectadas',
      marcar: 'Marcar',
      desmarcar: 'Desmarcar',

      infoBanner: {
        title: '¿Qué son transferencias internas?',
        description: 'Movimientos de dinero entre tus propias cuentas (traspasos, depósitos propios, comisiones). Estos movimientos se excluyen automáticamente de la conciliación.'
      },

      columns: {
        fecha: 'Fecha',
        banco: 'Banco',
        descripcion: 'Descripción',
        monto: 'Monto',
        tipo: 'Tipo',
        estado: 'Estado',
        acciones: 'Acciones'
      },

      tipos: {
        transferencia: 'Transferencia',
        traspaso: 'Traspaso',
        cheque: 'Cheque',
        comision: 'Comisión',
        otro: 'Otro'
      },

      estados: {
        marcada: 'Marcada',
        detectada: 'Detectada'
      },

      summary: {
        totalDetectadas: 'Total detectadas',
        marcadas: 'Marcadas',
        pendientes: 'Pendientes de marcar',
        montoTotal: 'Monto total'
      }
    },

    // Conciliados
    conciliados: {
      title: 'Conciliados',
      description: 'Ventas conciliadas exitosamente con movimientos bancarios',
      empty: 'No hay conciliaciones registradas',
      ver: 'Ver',
      revertir: 'Revertir',

      columns: {
        fecha: 'Fecha',
        cliente: 'Cliente',
        montoVenta: 'Monto Venta',
        montoBanco: 'Monto Banco',
        diferencia: 'Dif.',
        banco: 'Banco',
        score: 'Score',
        metodo: 'Método',
        etapa: 'Etapa',
        aprobacion: 'Aprobación',
        acciones: 'Acciones'
      },

      metodos: {
        factura: 'Factura',
        cedula: 'Cédula',
        scoring: 'Score',
        ia: 'IA'
      },

      aprobacion: {
        auto: 'Auto',
        manual: 'Manual'
      },

      summary: {
        totalConciliados: 'Total conciliados',
        autoAprobados: 'Auto-aprobados',
        manuales: 'Manuales',
        scorePromedio: 'Score promedio',
        porMetodo: 'Por método'
      }
    }
  },

  // Upload
  upload: {
    title: 'Subir Archivo',
    dropzone: 'Arrastra un archivo aquí o haz click para seleccionar',
    uploading: 'Subiendo...',
    validating: 'Validando nombre del archivo...',
    processing: 'Procesando...',
    completed: 'Completado',
    error: 'Error',

    validation: {
      title: 'Validación de Archivo',
      success: 'Archivo válido',
      failed: 'El archivo debe incluir el nombre del banco y titular',
      examples: 'Ejemplos de nombres correctos:',
      examplesList: [
        'BanescoAlfredo_2025-11-25.xlsx',
        'Bancreer-Silvia-Estado-Cuenta-Oct.pdf',
        'BNC-Ferreplastic-20251125.xls'
      ],
      retry: 'Renombrar y reintentar'
    }
  },

  // Tiendas
  stores: {
    pNorte: 'Puerto la Cruz - Norte',
    pCentro: 'Puerto la Cruz - Centro',
    barcelona: 'Barcelona',
    maturin: 'Maturín'
  },

  // Métodos de pago
  paymentMethods: {
    zelle: 'Zelle',
    transferencia: 'Transferencia',
    pagoMovil: 'Pago Móvil',
    pos: 'POS',
    efectivo: 'Efectivo',
    otro: 'Otro'
  },

  // Bancos
  banks: {
    banesco: 'Banesco',
    bnc: 'BNC',
    bancreer: 'Bancreer',
    mercantil: 'Mercantil',
    provincial: 'Provincial',
    venezuela: 'Venezuela',
    bancaribe: 'Bancaribe',
    otro: 'Otro'
  },

  // Mensajes de error
  errors: {
    generic: 'Ha ocurrido un error',
    networkError: 'Error de conexión con el servidor',
    unauthorized: 'No autorizado',
    notFound: 'No encontrado',
    serverError: 'Error del servidor',
    validationError: 'Error de validación',
    uploadFailed: 'Error al subir el archivo',
    processingFailed: 'Error al procesar',
    conciliacionFailed: 'Error en la conciliación'
  },

  // Mensajes de éxito
  success: {
    saved: 'Guardado exitosamente',
    uploaded: 'Archivo subido exitosamente',
    processed: 'Procesado exitosamente',
    conciliado: 'Conciliado exitosamente',
    approved: 'Aprobado exitosamente',
    rejected: 'Rechazado exitosamente',
    marked: 'Marcado exitosamente'
  },

  // Confirmaciones
  confirmations: {
    delete: '¿Estás seguro de eliminar este registro?',
    revert: '¿Estás seguro de revertir esta conciliación?',
    approve: '¿Aprobar este match?',
    reject: '¿Rechazar este match?',
    mark: '¿Marcar como transferencia interna?'
  },

  // Control de Caja
  controlCaja: {
    title: 'Control de Caja Manual',
    description: 'Registra movimientos de caja que no aparecen en el sistema',
    add: 'Agregar Movimiento',
    edit: 'Editar Movimiento',
    delete: 'Eliminar Movimiento',

    fields: {
      fecha: 'Fecha',
      descripcion: 'Descripción',
      tipo: 'Tipo',
      monto: 'Monto',
      tienda: 'Tienda',
      responsable: 'Responsable',
      observaciones: 'Observaciones'
    },

    tipos: {
      ingreso: 'Ingreso',
      egreso: 'Egreso',
      ajuste: 'Ajuste'
    }
  }
};

/**
 * Función helper para obtener traducciones anidadas
 */
function t(key, defaultValue = '') {
  const keys = key.split('.');
  let value = translations_es;

  for (const k of keys) {
    if (value && typeof value === 'object' && k in value) {
      value = value[k];
    } else {
      return defaultValue || key;
    }
  }

  return value;
}

/**
 * Función helper para pluralización
 */
function tn(key, count, singular, plural) {
  const text = t(key);
  return count === 1 ? singular : plural;
}

// Export ES6
export { translations_es, t, tn };

// Export default
export default { translations_es, t, tn };

// Export para uso en módulos CommonJS (si es necesario)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { translations_es, t, tn };
}

// Export para uso global en navegador
if (typeof window !== 'undefined') {
  window.i18n = { translations_es, t, tn };
}
