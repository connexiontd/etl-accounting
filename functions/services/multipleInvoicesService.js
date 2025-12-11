/**
 * Stub: Multiple Invoices Service
 * TODO: Implementar detección de pagos múltiples facturas
 */

class MultipleInvoicesService {
  constructor() {
    this.enabled = false;
  }

  findMultipleInvoiceMatches(ventas, movimientos, movimientosConciliados = []) {
    // Stub - retorna estructura esperada
    return {
      matches: [],
      movimientosCandidatos: [],
      resumen: {
        clientesAnalizados: 0,
        candidatosAlternativos: 0
      }
    };
  }

  applyMultipleInvoiceMatches(matches, ventas, movimientos) {
    // Stub - retorna estructura esperada
    return {
      ventasConciliadas: [],
      movimientosConciliados: [],
      ventasPendientes: ventas || [],
      movimientosPendientes: movimientos || [],
      totalMatches: 0
    };
  }
}

module.exports = new MultipleInvoicesService();
