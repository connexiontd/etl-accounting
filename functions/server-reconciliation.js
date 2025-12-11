/**
 * SERVIDOR EXPRESS PARA ENDPOINTS DE CONCILIACIÓN
 *
 * Integra todos los endpoints necesarios para el proceso de conciliación:
 * - POST /api/reconciliation/check-availability
 * - POST /api/reconciliation/start
 * - GET /api/reconciliation/progress/:executionId (SSE)
 * - GET /api/reconciliation/status/:executionId
 */

const express = require('express');
const cors = require('cors');
const {
  startReconciliation,
  checkAvailability,
  progressStream,
  getExecutionStatus
} = require('./reconciliation-start-endpoint');

const app = express();
const PORT = process.env.PORT || 8080;

// Middleware
app.use(cors());
app.use(express.json());

// Logging middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// =====================================================
// ENDPOINTS DE CONCILIACIÓN
// =====================================================

/**
 * Verificar disponibilidad de datos
 */
app.post('/api/reconciliation/check-availability', checkAvailability);

/**
 * Iniciar proceso de conciliación
 */
app.post('/api/reconciliation/start', startReconciliation);

/**
 * Stream de progreso en tiempo real (SSE)
 */
app.get('/api/reconciliation/progress/:executionId', progressStream);

/**
 * Obtener estado de una ejecución
 */
app.get('/api/reconciliation/status/:executionId', getExecutionStatus);

// =====================================================
// HEALTH CHECK
// =====================================================

app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'reconciliation-api'
  });
});

// =====================================================
// ERROR HANDLERS
// =====================================================

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Endpoint no encontrado',
    path: req.path
  });
});

// Error Handler
app.use((err, req, res, next) => {
  console.error('[ERROR]', err);
  res.status(500).json({
    error: 'Error interno del servidor',
    message: err.message
  });
});

// =====================================================
// START SERVER
// =====================================================

if (require.main === module) {
  app.listen(PORT, () => {
    console.log('='.repeat(80));
    console.log('SERVIDOR DE CONCILIACIÓN INICIADO');
    console.log('='.repeat(80));
    console.log(`Puerto: ${PORT}`);
    console.log(`Endpoints disponibles:`);
    console.log(`  • POST   /api/reconciliation/check-availability`);
    console.log(`  • POST   /api/reconciliation/start`);
    console.log(`  • GET    /api/reconciliation/progress/:executionId`);
    console.log(`  • GET    /api/reconciliation/status/:executionId`);
    console.log(`  • GET    /health`);
    console.log('='.repeat(80));
    console.log('');
  });
}

module.exports = app;
