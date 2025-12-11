/**
 * Algoritmos de Matching para Reconciliación Bancaria
 */

const { getKnowledgeBase } = require('./knowledgeBase');

/**
 * Calcula diferencia de días entre dos fechas
 */
function calcularDiferenciaDias(fecha1, fecha2) {
  const d1 = new Date(fecha1);
  const d2 = new Date(fecha2);
  const diffTime = Math.abs(d2 - d1);
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Normaliza monto a USD
 */
function normalizarMontoUSD(registro) {
  if (registro.monto_usd) {
    return parseFloat(registro.monto_usd);
  }
  if (registro.monto_normalizado_usd) {
    return parseFloat(registro.monto_normalizado_usd);
  }
  return 0;
}

/**
 * NIVEL 1: Match Exacto
 * Fecha exacta + Monto exacto
 */
function matchExacto(banco, venta, kb) {
  const fechaBanco = new Date(banco.fecha).toISOString().split('T')[0];
  const fechaVenta = new Date(venta.fecha).toISOString().split('T')[0];

  const montoBanco = Math.abs(normalizarMontoUSD(banco));
  const montoVenta = normalizarMontoUSD(venta);

  const diffMonto = Math.abs(montoBanco - montoVenta);

  if (fechaBanco === fechaVenta && diffMonto < 0.01) {
    return {
      match: true,
      confianza: 1.0,
      color: 'VERDE',
      metodo: 'EXACTO',
      motivo: `Fecha exacta (${fechaBanco}), monto exacto ($${montoVenta.toFixed(2)})`,
      detalles: {
        diff_monto: diffMonto,
        diff_dias: 0
      }
    };
  }

  return { match: false };
}

/**
 * NIVEL 2: Match con Tolerancia
 * ±3 días, ±$5 USD
 */
function matchTolerancia(banco, venta, kb) {
  const montoBanco = Math.abs(normalizarMontoUSD(banco));
  const montoVenta = normalizarMontoUSD(venta);

  const diffDias = calcularDiferenciaDias(banco.fecha, venta.fecha);
  const diffMonto = Math.abs(montoBanco - montoVenta);

  const dentroTolerancia = (
    diffDias <= kb.tolerancias.dias_despues &&
    diffMonto <= kb.tolerancias.monto_absoluto_usd
  );

  if (dentroTolerancia) {
    // Calcular confianza basada en cercanía
    const confianzaFecha = 1 - (diffDias / kb.tolerancias.dias_despues);
    const confianzaMonto = 1 - (diffMonto / kb.tolerancias.monto_absoluto_usd);
    const confianzaTotal = (confianzaFecha * 0.4 + confianzaMonto * 0.6);

    const confianzaFinal = Math.max(0.70, confianzaTotal);

    return {
      match: true,
      confianza: confianzaFinal,
      color: confianzaFinal >= 0.85 ? 'VERDE' : 'AMARILLO',
      metodo: 'TOLERANCIA',
      motivo: `Fecha cercana (${diffDias} días), monto similar (diff $${diffMonto.toFixed(2)})`,
      detalles: {
        diff_dias: diffDias,
        diff_monto: diffMonto,
        diff_monto_porcentaje: (diffMonto / montoVenta * 100).toFixed(2)
      }
    };
  }

  return { match: false };
}

/**
 * NIVEL 3: Match Fuzzy Temporal
 * Ventana temporal ampliada, busca mejor candidato
 */
function matchFuzzyTemporal(banco, candidatos, kb) {
  if (!candidatos || candidatos.length === 0) {
    return { match: false };
  }

  const montoBanco = Math.abs(normalizarMontoUSD(banco));
  const ventanaDias = kb.tolerancias.dias_antes + kb.tolerancias.dias_despues;

  // Filtrar candidatos en ventana temporal
  const enVentana = candidatos.filter(v => {
    const diffDias = calcularDiferenciaDias(banco.fecha, v.fecha);
    return diffDias <= ventanaDias;
  });

  if (enVentana.length === 0) {
    return { match: false };
  }

  // Ordenar por similitud de monto
  const conScores = enVentana.map(v => {
    const montoVenta = normalizarMontoUSD(v);
    const diffMonto = Math.abs(montoBanco - montoVenta);
    const diffDias = calcularDiferenciaDias(banco.fecha, v.fecha);

    return {
      venta: v,
      diffMonto,
      diffDias,
      score: diffMonto + (diffDias * 2) // Penalizar días más que monto
    };
  });

  conScores.sort((a, b) => a.score - b.score);

  const mejor = conScores[0];

  // Rechazar si la diferencia de monto es mayor a $10 USD (límite absoluto)
  if (mejor.diffMonto > 10) {
    return { match: false };
  }

  const confianza = Math.max(0.50, 0.75 - (mejor.diffMonto / montoBanco));

  return {
    match: true,
    confianza,
    color: confianza >= 0.70 ? 'AMARILLO' : 'ROJO',
    metodo: 'FUZZY_TEMPORAL',
    motivo: `Mejor candidato en ventana temporal (${enVentana.length} opciones)`,
    detalles: {
      diff_dias: mejor.diffDias,
      diff_monto: mejor.diffMonto,
      alternativas_count: Math.min(3, enVentana.length - 1)
    },
    venta: mejor.venta
  };
}

/**
 * NIVEL 4: Match Multi-Factura
 * Busca combinaciones de 2-3 facturas que sumen el monto bancario
 */
function matchMultiFactura(banco, candidatos, kb) {
  if (!candidatos || candidatos.length < 2) {
    return { match: false };
  }

  const montoBanco = Math.abs(normalizarMontoUSD(banco));

  // Filtrar candidatos en ventana temporal
  const ventanaDias = kb.tolerancias.dias_despues;
  const enVentana = candidatos.filter(v => {
    const diffDias = calcularDiferenciaDias(banco.fecha, v.fecha);
    const montoVenta = normalizarMontoUSD(v);
    return diffDias <= ventanaDias && montoVenta < montoBanco;
  });

  if (enVentana.length < 2) {
    return { match: false };
  }

  // Probar combinaciones de 2 facturas
  for (let i = 0; i < Math.min(10, enVentana.length); i++) {
    for (let j = i + 1; j < Math.min(15, enVentana.length); j++) {
      // VALIDACIÓN CRÍTICA: Solo combinar facturas del MISMO cliente
      const cliente1 = (enVentana[i].descripcion || '').trim().toLowerCase();
      const cliente2 = (enVentana[j].descripcion || '').trim().toLowerCase();

      if (cliente1 !== cliente2 || !cliente1 || !cliente2) {
        continue; // Skip si son clientes diferentes o vacíos
      }

      const monto1 = normalizarMontoUSD(enVentana[i]);
      const monto2 = normalizarMontoUSD(enVentana[j]);
      const suma = monto1 + monto2;
      const diff = Math.abs(montoBanco - suma);

      if (diff <= kb.tolerancias.monto_absoluto_usd) {
        return {
          match: true,
          confianza: 0.80,
          color: 'AMARILLO',
          metodo: 'MULTI_FACTURA',
          motivo: `Cliente ${enVentana[i].descripcion} pagó 2 facturas juntas (diff $${diff.toFixed(2)})`,
          detalles: {
            diff_monto: diff,
            num_facturas: 2,
            cliente: enVentana[i].descripcion,
            facturas: [enVentana[i].factura, enVentana[j].factura],
            montos: [monto1, monto2]
          },
          ventas: [enVentana[i], enVentana[j]]
        };
      }
    }
  }

  // Probar combinaciones de 3 facturas (limitado)
  if (enVentana.length >= 3) {
    for (let i = 0; i < Math.min(5, enVentana.length); i++) {
      for (let j = i + 1; j < Math.min(8, enVentana.length); j++) {
        for (let k = j + 1; k < Math.min(10, enVentana.length); k++) {
          // VALIDACIÓN CRÍTICA: Solo combinar facturas del MISMO cliente
          const cliente1 = (enVentana[i].descripcion || '').trim().toLowerCase();
          const cliente2 = (enVentana[j].descripcion || '').trim().toLowerCase();
          const cliente3 = (enVentana[k].descripcion || '').trim().toLowerCase();

          if (cliente1 !== cliente2 || cliente1 !== cliente3 || !cliente1 || !cliente2 || !cliente3) {
            continue; // Skip si son clientes diferentes o vacíos
          }

          const monto1 = normalizarMontoUSD(enVentana[i]);
          const monto2 = normalizarMontoUSD(enVentana[j]);
          const monto3 = normalizarMontoUSD(enVentana[k]);
          const suma = monto1 + monto2 + monto3;
          const diff = Math.abs(montoBanco - suma);

          if (diff <= kb.tolerancias.monto_absoluto_usd) {
            return {
              match: true,
              confianza: 0.75,
              color: 'AMARILLO',
              metodo: 'MULTI_FACTURA',
              motivo: `Cliente ${enVentana[i].descripcion} pagó 3 facturas juntas (diff $${diff.toFixed(2)})`,
              detalles: {
                diff_monto: diff,
                num_facturas: 3,
                cliente: enVentana[i].descripcion,
                facturas: [enVentana[i].factura, enVentana[j].factura, enVentana[k].factura],
                montos: [monto1, monto2, monto3]
              },
              ventas: [enVentana[i], enVentana[j], enVentana[k]]
            };
          }
        }
      }
    }
  }

  return { match: false };
}

/**
 * NIVEL 5: Match POS Especial
 * Usa número de lote + comisiones
 */
function matchPOS(banco, pos, kb) {
  // Verificar que banco sea POS
  const tipoBanco = kb.detectarTipoTransaccion(banco.descripcion || '');
  if (tipoBanco.tipo !== 'POS') {
    return { match: false };
  }

  // Extraer lote del banco
  const loteBanco = kb.extraerLote(banco.descripcion || '');
  if (!loteBanco) {
    return { match: false };
  }

  // Comparar con lote de POS
  const lotePOS = pos.lote || '';
  const loteMatch = lotePOS.includes(loteBanco) || loteBanco.includes(lotePOS);

  if (!loteMatch) {
    return { match: false };
  }

  // Verificar montos (considerar comisiones)
  const montoBanco = Math.abs(normalizarMontoUSD(banco));
  const montoPOS = normalizarMontoUSD(pos);

  // Calcular comisión esperada
  const bancoNombre = banco.banco_plat ? banco.banco_plat.toLowerCase().split(' ')[0] : 'banesco';
  const comisionEsperada = kb.calcularComisionEsperada(montoPOS, bancoNombre);
  const montoEsperadoConComision = montoPOS - comisionEsperada;

  const diffMonto = Math.abs(montoBanco - montoEsperadoConComision);

  // POS puede tener hasta 10% de diferencia (comisiones variables)
  const toleranciaPOS = Math.max(
    kb.tolerancias.monto_absoluto_usd * 2,  // Mínimo $10 USD
    montoPOS * 0.10                          // O 10% del monto
  );

  if (diffMonto <= toleranciaPOS) {
    return {
      match: true,
      confianza: 0.85,
      color: 'VERDE',
      metodo: 'POS_ESPECIAL',
      motivo: `Número de lote coincide (${loteBanco}), monto con comisión esperada`,
      detalles: {
        lote_banco: loteBanco,
        lote_pos: lotePOS,
        monto_pos: montoPOS,
        monto_banco: montoBanco,
        comision_estimada: comisionEsperada,
        diff_monto: diffMonto
      }
    };
  }

  return { match: false };
}

/**
 * Blocking por fecha
 * Reduce comparaciones O(N²) a O(N)
 */
function blockingPorFecha(registros, fechaReferencia, ventanaDias) {
  const refDate = new Date(fechaReferencia);

  return registros.filter(r => {
    const diffDias = calcularDiferenciaDias(fechaReferencia, r.fecha);
    return diffDias <= ventanaDias;
  });
}

/**
 * Calcula color de confianza
 */
function calcularColorConfianza(confianza, kb) {
  return kb.getColorConfianza(confianza);
}

/**
 * VALIDACIÓN DE CALIDAD DE MATCH
 * ACTUALIZADO 2025-11-27: Aplica tolerancias diferenciadas (POS 10%, otros 5%)
 *
 * @param {Object} matchResult - Resultado del matching
 * @param {Object} banco - Registro bancario
 * @param {Object} registro - Registro asociado (venta/pos/transaccion)
 * @param {Object} kb - Knowledge base con tolerancias
 * @param {string} tipoRegistro - Tipo de registro ('pos', 'venta', 'transaccion')
 * @returns {Object} { valido: boolean, motivo: string }
 */
function validarMatchCalidad(matchResult, banco, registro, kb, tipoRegistro = 'venta') {
  if (!matchResult || !matchResult.match) {
    return { valido: false, motivo: 'No hay match' };
  }

  const montoBanco = Math.abs(normalizarMontoUSD(banco));
  const montoRegistro = normalizarMontoUSD(registro);
  const diffMonto = Math.abs(montoBanco - montoRegistro);

  // Determinar tolerancias según tipo de registro
  const esPOS = tipoRegistro === 'pos' || registro.lote !== undefined;
  const MAX_DIFF_PORCENTAJE = esPOS
    ? (kb.tolerancias.porcentaje_max_pos || 0.10)  // 10% para POS
    : (kb.tolerancias.porcentaje_max || 0.05);     // 5% para otros

  // VALIDACIÓN 1: Diferencia absoluta en Bs (convertir desde USD)
  // Asumiendo tasa ~45 Bs/USD
  const diffMontoBs = diffMonto * 45;
  const MAX_DIFF_BS = kb.tolerancias.monto_absoluto_bs || 20;

  if (diffMontoBs > MAX_DIFF_BS) {
    return {
      valido: false,
      motivo: `Diferencia absoluta muy grande: ${diffMontoBs.toFixed(2)} Bs > ${MAX_DIFF_BS} Bs permitidos`
    };
  }

  // VALIDACIÓN 2: Diferencia porcentual (10% POS, 5% otros)
  const porcentajeDiff = montoRegistro > 0 ? diffMonto / montoRegistro : 1;
  if (porcentajeDiff > MAX_DIFF_PORCENTAJE) {
    return {
      valido: false,
      motivo: `Diferencia porcentual muy grande: ${(porcentajeDiff * 100).toFixed(1)}% > ${(MAX_DIFF_PORCENTAJE * 100)}% (${esPOS ? 'POS' : 'otros'})`
    };
  }

  // VALIDACIÓN 3: Si el monto bancario es muy pequeño (<$1), ser más estricto
  if (montoBanco < 1 && diffMonto > 0.50) {
    return {
      valido: false,
      motivo: `Montos pequeños ($${montoBanco.toFixed(2)}) con diferencia significativa ($${diffMonto.toFixed(2)})`
    };
  }

  // VALIDACIÓN 4: No permitir match si banco ~$0 con registro grande
  if (montoBanco < 0.10 && montoRegistro > 5) {
    return {
      valido: false,
      motivo: `Banco casi $0 ($${montoBanco.toFixed(2)}) no puede matchear con $${montoRegistro.toFixed(2)}`
    };
  }

  return {
    valido: true,
    motivo: 'Validación exitosa',
    detalles: {
      diff_absoluto_usd: diffMonto,
      diff_absoluto_bs: diffMontoBs,
      diff_porcentaje: porcentajeDiff * 100,
      tipo_registro: esPOS ? 'POS' : 'otros',
      tolerancia_aplicada: (MAX_DIFF_PORCENTAJE * 100) + '%'
    }
  };
}

module.exports = {
  matchExacto,
  matchTolerancia,
  matchFuzzyTemporal,
  matchMultiFactura,
  matchPOS,
  blockingPorFecha,
  calcularColorConfianza,
  calcularDiferenciaDias,
  normalizarMontoUSD,
  validarMatchCalidad  // NUEVO
};
