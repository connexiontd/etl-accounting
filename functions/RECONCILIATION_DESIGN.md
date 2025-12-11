# Sistema de Reconciliación Bancaria - Diseño Técnico

## 📋 Objetivo

Relacionar automáticamente movimientos bancarios con ventas, gastos y POS usando algoritmos multi-nivel, IA y sistema de aprendizaje.

---

## 🗄️ PASO 1: Estructura de Datos en BigQuery

### Columnas Nuevas (Para TODAS las tablas de backup)

Se agregarán estas columnas a: `banco_backup`, `venta_backup`, `pos_backup`, `transacciones_backup`, `control_caja_backup`

```sql
-- Identificación de reconciliación
reconciliacion_id STRING,                    -- ID único de esta reconciliación (UUID)
reconciliacion_execution_id STRING,          -- ID de la ejecución que hizo la reconciliación

-- Asociaciones (puede tener múltiples asociaciones)
asociaciones ARRAY<STRUCT<
  tabla STRING,                              -- 'banco', 'venta', 'pos', 'transacciones'
  registro_id STRING,                        -- UUID del registro asociado
  tipo_asociacion STRING,                    -- 'VENTA', 'POS', 'GASTO', 'TRANSFERENCIA_INTERNA', 'COMISION', 'MULTI_FACTURA'
  nivel_confianza FLOAT64,                   -- 0.0 a 1.0
  color_confianza STRING,                    -- 'ROJO' (0-0.4), 'AMARILLO' (0.4-0.7), 'VERDE' (0.7-1.0)
  metodo_matching STRING,                    -- 'EXACTO', 'TOLERANCIA', 'FUZZY_TEMPORAL', 'MULTI_FACTURA', 'POS_ESPECIAL', 'IA', 'MANUAL'
  motivo STRING,                             -- Explicación detallada de por qué se asoció
  detalles JSON                              -- Detalles adicionales (ej: diferencia de monto, días de diferencia, etc.)
>>,

-- Estado de reconciliación
estado_reconciliacion STRING,               -- 'NO_RECONCILIADO', 'RECONCILIADO', 'PARCIALMENTE_RECONCILIADO', 'REQUIERE_REVISION'
fecha_reconciliacion TIMESTAMP,             -- Cuándo se hizo la reconciliación
validado BOOLEAN,                           -- Si pasó la post-validación
validacion_motivo STRING,                   -- Resultado de la post-validación
requiere_revision_manual BOOLEAN,           -- Si necesita revisión del administrador
notas_reconciliacion STRING,                -- Notas adicionales

-- Análisis automático
es_pos BOOLEAN,                             -- Detectado como transacción POS
es_transferencia_interna BOOLEAN,           -- Detectado como transferencia entre cuentas propias
es_comision BOOLEAN,                        -- Detectado como comisión bancaria
es_gasto_no_operacional BOOLEAN,            -- Detectado como gasto no operacional (seguro, etc.)
patron_descripcion STRING,                  -- Patrón detectado en descripción (para aprendizaje)
palabras_clave_detectadas ARRAY<STRING>,    -- Palabras clave encontradas

-- Montos normalizados (para facilitar matching)
monto_normalizado_usd FLOAT64,              -- Monto convertido a USD con tasa del día
monto_normalizado_bs FLOAT64,               -- Monto convertido a BS con tasa del día
fecha_normalizada DATE,                     -- Fecha sin hora para facilitar matching

-- Aprendizaje
kb_version STRING,                          -- Versión de Knowledge Base usada
kb_confidence FLOAT64                       -- Confianza de la KB en este match
```

### Ejemplo de Registro Reconciliado

```json
{
  "uuid": "abc123",
  "fecha": "2025-01-15",
  "monto_bs": "1350.00",
  "descripcion": "N/c Liquidacion Maestro 362/001/86323770",

  "reconciliacion_id": "recon_2025_001",
  "reconciliacion_execution_id": "exec_20250115_123456",

  "asociaciones": [
    {
      "tabla": "venta",
      "registro_id": "venta_xyz789",
      "tipo_asociacion": "VENTA",
      "nivel_confianza": 0.95,
      "color_confianza": "VERDE",
      "metodo_matching": "TOLERANCIA",
      "motivo": "Fecha exacta (2025-01-15), monto similar (diferencia 50 Bs = $1.50 USD), mismo banco (Banesco)",
      "detalles": {
        "diferencia_monto_bs": 50,
        "diferencia_monto_usd": 1.50,
        "diferencia_dias": 0,
        "tasa_usada": 33.33
      }
    }
  ],

  "estado_reconciliacion": "RECONCILIADO",
  "fecha_reconciliacion": "2025-01-15T10:30:00Z",
  "validado": true,
  "validacion_motivo": "Validación pasada: montos coherentes, fechas lógicas",
  "requiere_revision_manual": false,

  "es_pos": false,
  "es_transferencia_interna": false,
  "es_comision": false,
  "patron_descripcion": "TRANSFERENCIA_BANCARIA",
  "palabras_clave_detectadas": ["transferencia"],

  "monto_normalizado_usd": 40.50,
  "monto_normalizado_bs": 1350.00,
  "fecha_normalizada": "2025-01-15",

  "kb_version": "v1.0.2",
  "kb_confidence": 0.88
}
```

---

## 📊 PASO 2: Knowledge Base (KB)

### Estructura de la KB

```javascript
KNOWLEDGE_BASE = {
  version: "1.0.0",
  ultima_actualizacion: "2025-01-15",

  // Patrones de descripción bancaria
  patrones: {
    pos: [
      {
        banco: "banesco",
        patterns: [
          /N\/c\s+Liquidacion\s+(Maestro|Visa|Mastercard)/i,
          /POS\s+\d+/i,
          /Punto\s+de\s+venta/i
        ],
        ejemplos: [
          "N/c Liquidacion Maestro 362/001/86323770",
          "POS 12345 COMERCIO XYZ"
        ],
        confianza: 0.95
      },
      {
        banco: "bnc",
        patterns: [
          /TDD/i,
          /TDC/i,
          /Tarjeta\s+de\s+(debito|credito)/i
        ],
        confianza: 0.90
      },
      {
        banco: "bancrecer",
        patterns: [
          /Liquidacion\s+POS/i,
          /Punto\s+venta/i
        ],
        confianza: 0.90
      }
    ],

    transferencia: [
      {
        patterns: [
          /Transferencia/i,
          /N\/c\s+Transferencia/i,
          /TRANS\./i
        ],
        confianza: 0.95
      }
    ],

    comision: [
      {
        patterns: [
          /Comision/i,
          /Cargo\s+por/i,
          /Retencion/i,
          /IVA/i,
          /IGTF/i
        ],
        confianza: 0.90
      }
    ],

    transferencia_interna: [
      {
        patterns: [
          /Traspaso/i,
          /Entre\s+cuentas/i
        ],
        confianza: 0.85
      }
    ]
  },

  // Comisiones conocidas por banco y tipo de tarjeta
  comisiones: {
    banesco: {
      debito_nacional: { porcentaje: 0.015, fijo: 0 },       // 1.5%
      credito_nacional: { porcentaje: 0.03, fijo: 0 },       // 3%
      debito_internacional: { porcentaje: 0.025, fijo: 2 }   // 2.5% + $2
    },
    bnc: {
      debito_nacional: { porcentaje: 0.018, fijo: 0 },
      credito_nacional: { porcentaje: 0.032, fijo: 0 }
    },
    bancrecer: {
      debito_nacional: { porcentaje: 0.016, fijo: 0 },
      credito_nacional: { porcentaje: 0.031, fijo: 0 }
    }
  },

  // Redes de tarjetas
  redes_tarjetas: {
    maestro: { tipo: "debito", alcance: "nacional", prioridad: "venezuela" },
    visa: { tipo: "debito_o_credito", alcance: "internacional" },
    mastercard: { tipo: "debito_o_credito", alcance: "internacional" }
  },

  // Tolerancias por tipo de matching
  tolerancias: {
    monto_absoluto_bs: 50,          // Máximo 50 Bs de diferencia
    monto_absoluto_usd: 5,           // O máximo $5 USD
    dias_antes: 3,                   // Buscar hasta 3 días antes
    dias_despues: 7,                 // Buscar hasta 7 días después
    porcentaje_max: 0.05             // Máximo 5% (con techo absoluto)
  },

  // Umbrales de confianza
  umbrales_confianza: {
    verde: 0.70,      // >= 0.70 = VERDE
    amarillo: 0.40,   // 0.40 - 0.69 = AMARILLO
    rojo: 0.0         // < 0.40 = ROJO
  },

  // Patrones aprendidos (se actualiza automáticamente)
  patrones_aprendidos: [
    {
      patron: "N/c Liquidacion Maestro",
      tipo: "POS",
      banco: "banesco",
      confianza: 0.98,
      veces_visto: 1523,
      ultima_vez: "2025-01-15"
    }
  ]
};
```

---

## 🔍 PASO 3: Algoritmos de Matching

### Nivel 1: EXACTO (Confianza: 0.95-1.0)

```javascript
function matchExacto(banco, venta) {
  // Fecha exacta + Monto exacto + Mismo banco/org
  if (
    banco.fecha_normalizada === venta.fecha_normalizada &&
    Math.abs(banco.monto_normalizado_usd - venta.monto_normalizado_usd) < 0.01 &&
    banco.org === venta.org
  ) {
    return {
      match: true,
      confianza: 1.0,
      color: 'VERDE',
      metodo: 'EXACTO',
      motivo: 'Fecha exacta, monto exacto, misma organización'
    };
  }
  return { match: false };
}
```

### Nivel 2: TOLERANCIA (Confianza: 0.70-0.95)

```javascript
function matchTolerancia(banco, venta, kb) {
  const tolerancias = kb.tolerancias;

  // Calcular diferencias
  const diffDias = Math.abs(
    (new Date(banco.fecha) - new Date(venta.fecha)) / (1000 * 60 * 60 * 24)
  );
  const diffMontoUSD = Math.abs(banco.monto_normalizado_usd - venta.monto_normalizado_usd);
  const diffMontoBs = Math.abs(banco.monto_normalizado_bs - venta.monto_normalizado_bs);

  // Verificar si está dentro de tolerancias
  const dentroTolerancia = (
    diffDias <= tolerancias.dias_despues &&
    diffMontoUSD <= tolerancias.monto_absoluto_usd &&
    diffMontoBs <= tolerancias.monto_absoluto_bs
  );

  if (dentroTolerancia) {
    // Calcular confianza basada en cercanía
    const confianzaFecha = 1 - (diffDias / tolerancias.dias_despues);
    const confianzaMonto = 1 - (diffMontoUSD / tolerancias.monto_absoluto_usd);
    const confianzaTotal = (confianzaFecha * 0.4 + confianzaMonto * 0.6);

    return {
      match: true,
      confianza: Math.max(0.70, confianzaTotal),
      color: confianzaTotal >= 0.85 ? 'VERDE' : 'AMARILLO',
      metodo: 'TOLERANCIA',
      motivo: `Fecha cercana (${diffDias} días), monto similar (diff $${diffMontoUSD.toFixed(2)} USD)`,
      detalles: { diffDias, diffMontoUSD, diffMontoBs }
    };
  }

  return { match: false };
}
```

### Nivel 3: FUZZY TEMPORAL (Confianza: 0.50-0.75)

```javascript
function matchFuzzyTemporal(banco, ventas, kb) {
  // Buscar en ventana temporal ampliada
  const ventanaDias = kb.tolerancias.dias_antes + kb.tolerancias.dias_despues;
  const fechaBanco = new Date(banco.fecha);

  const candidatos = ventas.filter(v => {
    const fechaVenta = new Date(v.fecha);
    const diffDias = Math.abs((fechaBanco - fechaVenta) / (1000 * 60 * 60 * 24));
    return diffDias <= ventanaDias;
  });

  // Ordenar por similitud de monto
  candidatos.sort((a, b) => {
    const diffA = Math.abs(banco.monto_normalizado_usd - a.monto_normalizado_usd);
    const diffB = Math.abs(banco.monto_normalizado_usd - b.monto_normalizado_usd);
    return diffA - diffB;
  });

  if (candidatos.length > 0) {
    const mejor = candidatos[0];
    const diffMonto = Math.abs(banco.monto_normalizado_usd - mejor.monto_normalizado_usd);

    // Calcular confianza
    const confianza = Math.max(0.50, 0.75 - (diffMonto / banco.monto_normalizado_usd));

    return {
      match: true,
      confianza,
      color: confianza >= 0.70 ? 'AMARILLO' : 'ROJO',
      metodo: 'FUZZY_TEMPORAL',
      motivo: `Mejor candidato en ventana temporal (${candidatos.length} opciones)`,
      alternativas: candidatos.slice(1, 3)  // Top 3
    };
  }

  return { match: false };
}
```

### Nivel 4: MULTI-FACTURA (Confianza: 0.60-0.90)

```javascript
function matchMultiFactura(banco, ventas, kb) {
  // Buscar combinaciones de facturas que sumen el monto bancario
  const ventanaFechas = ventas.filter(v => {
    const diffDias = Math.abs(
      (new Date(banco.fecha) - new Date(v.fecha)) / (1000 * 60 * 60 * 24)
    );
    return diffDias <= kb.tolerancias.dias_despues;
  });

  // Buscar combinaciones de 2-3 facturas
  const combinaciones = encontrarCombinaciones(ventanaFechas, 2, 3);

  for (const combo of combinaciones) {
    const sumaFacturas = combo.reduce((sum, v) => sum + v.monto_normalizado_usd, 0);
    const diff = Math.abs(banco.monto_normalizado_usd - sumaFacturas);

    if (diff <= kb.tolerancias.monto_absoluto_usd) {
      return {
        match: true,
        confianza: 0.80,
        color: 'AMARILLO',
        metodo: 'MULTI_FACTURA',
        motivo: `Cliente pagó ${combo.length} facturas juntas (diff $${diff.toFixed(2)})`,
        facturas: combo.map(v => v.factura)
      };
    }
  }

  return { match: false };
}
```

### Nivel 5: POS ESPECIAL (Confianza: 0.70-0.95)

```javascript
function matchPOS(banco, pos, kb) {
  // 1. Verificar que es POS
  if (!banco.es_pos) {
    return { match: false };
  }

  // 2. Buscar número de lote en descripción
  const loteMatch = banco.descripcion.match(/\d{3,10}/g);
  if (!loteMatch) {
    return { match: false };
  }

  // 3. Comparar con lote de POS
  const loteEncontrado = loteMatch.some(num => pos.lote.includes(num));

  if (loteEncontrado) {
    // 4. Calcular comisiones esperadas
    const comisionInfo = kb.comisiones[banco.banco_plat];
    const montoEsperadoConComision = calcularMontoConComision(pos.monto, comisionInfo);

    const diffMonto = Math.abs(banco.monto_normalizado_usd - montoEsperadoConComision);

    if (diffMonto <= kb.tolerancias.monto_absoluto_usd * 2) {  // Tolerancia mayor para POS
      return {
        match: true,
        confianza: 0.85,
        color: 'VERDE',
        metodo: 'POS_ESPECIAL',
        motivo: `Número de lote coincide, monto con comisión esperada`,
        detalles: {
          lote: pos.lote,
          monto_pos: pos.monto,
          monto_banco: banco.monto_normalizado_usd,
          comision_estimada: pos.monto - montoEsperadoConComision
        }
      };
    }
  }

  return { match: false };
}
```

---

## 🎯 PASO 4: Sistema de Scoring

```javascript
function calcularColorConfianza(confianza) {
  if (confianza >= 0.70) return 'VERDE';
  if (confianza >= 0.40) return 'AMARILLO';
  return 'ROJO';
}

function calcularConfianzaFinal(matches) {
  // Ponderar por método
  const pesos = {
    'EXACTO': 1.0,
    'TOLERANCIA': 0.9,
    'POS_ESPECIAL': 0.85,
    'MULTI_FACTURA': 0.75,
    'FUZZY_TEMPORAL': 0.65,
    'IA': 0.70,
    'MANUAL': 1.0
  };

  const confianzaPonderada = matches.reduce((sum, m) =>
    sum + (m.confianza * pesos[m.metodo]), 0
  ) / matches.length;

  return Math.min(1.0, confianzaPonderada);
}
```

---

## ✅ PASO 5: Post-Validación

```javascript
async function postValidacion(reconciliaciones) {
  const errores = [];

  for (const recon of reconciliaciones) {
    // 1. Verificar lógica temporal
    if (recon.fecha_banco < recon.fecha_venta) {
      errores.push({
        tipo: 'ERROR_TEMPORAL',
        mensaje: 'Pago antes de venta (imposible)',
        confianza_reducida: -0.5
      });
    }

    // 2. Verificar duplicados
    const duplicados = reconciliaciones.filter(r =>
      r.banco_id === recon.banco_id && r.id !== recon.id
    );
    if (duplicados.length > 0) {
      errores.push({
        tipo: 'ERROR_DUPLICADO',
        mensaje: 'Mismo movimiento bancario asociado múltiples veces',
        confianza_reducida: -0.3
      });
    }

    // 3. Verificar suma total
    const sumaAsociaciones = recon.asociaciones.reduce((sum, a) => sum + a.monto, 0);
    const diffTotal = Math.abs(recon.monto_banco - sumaAsociaciones);
    if (diffTotal > KB.tolerancias.monto_absoluto_usd * 2) {
      errores.push({
        tipo: 'ERROR_MONTO_TOTAL',
        mensaje: `Diferencia total demasiado grande ($${diffTotal})`,
        confianza_reducida: -0.2
      });
    }

    // 4. Validar con Claude (casos con confianza < 0.7)
    if (recon.confianza < 0.7) {
      const validacionIA = await validarConClaude(recon);
      if (!validacionIA.aprobado) {
        errores.push({
          tipo: 'ERROR_VALIDACION_IA',
          mensaje: validacionIA.razon,
          confianza_reducida: -0.3
        });
      }
    }
  }

  return errores;
}
```

---

## 🧠 PASO 6: Sistema de Aprendizaje

```javascript
async function aprenderPatronNuevo(descripcion, tipo) {
  // 1. Buscar en web usando OpenAI o similar
  const resultadosBusqueda = await buscarEnWeb(`${descripcion} banco venezuela`);

  // 2. Analizar con Claude
  const analisis = await analizarConClaude({
    descripcion,
    resultados_web: resultadosBusqueda,
    pregunta: `¿Qué tipo de transacción es "${descripcion}"? ¿Es POS, transferencia, comisión, u otro?`
  });

  // 3. Validar con segunda IA
  const validacion = await validarConClaude({
    descripcion,
    analisis_previo: analisis,
    pregunta: `¿Estás de acuerdo con este análisis? Valida o corrige`
  });

  // 4. Guardar en KB si confianza alta
  if (validacion.confianza >= 0.80) {
    KB.patrones_aprendidos.push({
      patron: descripcion,
      tipo: validacion.tipo,
      confianza: validacion.confianza,
      veces_visto: 1,
      ultima_vez: new Date().toISOString()
    });

    // Guardar KB en BigQuery
    await guardarKB(KB);
  }
}
```

---

## 🚀 Próximos Pasos

1. ✅ Estructura diseñada
2. ⏳ Crear tablas con nuevas columnas
3. ⏳ Implementar Knowledge Base inicial
4. ⏳ Implementar algoritmos de matching
5. ⏳ Implementar sistema de scoring
6. ⏳ Implementar post-validación
7. ⏳ Implementar sistema de aprendizaje
8. ⏳ Testing con datos reales
9. ⏳ Deploy a Cloud Functions

---

**Fecha**: 2025-11-25
**Versión**: 1.0
**Autor**: Sistema ETL Accounting
