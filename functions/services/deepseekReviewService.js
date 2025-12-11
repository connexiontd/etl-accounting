/**
 * Stub: DeepSeek Review Service
 * TODO: Implementar revisión de calidad con DeepSeek
 */

class DeepseekReviewService {
  constructor() {
    this.enabled = false;
  }

  async reviewReconciliation(results, options = {}) {
    // Stub - retorna revisión básica por ahora
    return {
      scoreGeneral: 1,
      problemas: 0,
      asociacionesDudosas: 0,
      recomendaciones: []
    };
  }
}

module.exports = new DeepseekReviewService();
