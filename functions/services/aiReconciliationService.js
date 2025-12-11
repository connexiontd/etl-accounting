/**
 * Stub: AI Reconciliation Service
 * TODO: Implementar integración con Claude para casos complejos
 */

class AIReconciliationService {
  constructor() {
    this.enabled = false;
  }

  async reconcileWithAI(pendingVentas, pendingMovimientos, options = {}) {
    // Stub - retorna vacío por ahora
    return {
      matches: [],
      transferenciasInternas: [],
      tokensUsed: 0
    };
  }
}

module.exports = new AIReconciliationService();
