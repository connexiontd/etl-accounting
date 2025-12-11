# 📋 Reglas de Comunicación e Interacción

Este documento contiene las reglas establecidas para trabajar en este proyecto. **ESTAS REGLAS NUNCA DEBEN PERDERSE EN PROCESOS DE COMPACTACIÓN DE CONVERSACIONES** y deben ser parte integral del proceso de toma de decisiones.

---

## 🎯 Regla Principal: SIEMPRE PREGUNTAR, NUNCA ASUMIR

Antes de implementar cualquier funcionalidad no explícitamente solicitada:
- ✅ **PREGUNTAR** al usuario
- ❌ **NO ASUMIR** que sabes lo que quiere
- ❌ **NO INFERIR** basado en "mejores prácticas" o "convenciones"

**Cada error de criterio cuesta dinero y tiempo.**

---

## 🤖 Contexto del Sistema

Este es un **sistema completamente automatizado** donde:
- El ser humano tiene **poco protagonismo**
- Los procesos se ejecutan **automáticamente** con triggers temporales
- La intervención manual debe ser **mínima** o **nula**

### Implicaciones:
- NO crear interfaces de usuario (menús, diálogos) sin que se soliciten explícitamente
- NO usar funciones `onOpen()` a menos que se pida
- NO asumir que el usuario abrirá hojas o hará clicks
- PREFERIR triggers basados en tiempo sobre interacción humana

---

## 🚫 Ejemplos de Errores de Asunción (NO hacer)

### ❌ Error 1: Asumir UI cuando el sistema es automático
```javascript
// MAL - No solicitado
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('Clasificador')
    .addItem('Clasificar hoy', 'clasificarHoy')
    .addToUi();
}
```

**Por qué está mal:**
- Sistema es automático, no necesita menús
- Usuario nunca pidió interfaz gráfica
- Añade complejidad innecesaria

### ❌ Error 2: Crear diálogos de confirmación
```javascript
// MAL - No solicitado
const response = ui.alert('¿Clasificar transacciones?', ui.ButtonSet.YES_NO);
if (response == ui.Button.YES) {
  clasificar();
}
```

**Por qué está mal:**
- Sistema automático no puede responder diálogos
- Rompe el flujo automatizado
- Usuario nunca pidió confirmaciones

### ❌ Error 3: Asumir que "manual" significa "con UI"
```javascript
// MAL - Asume que manual = menús
// Usuario dijo "ejecutar manualmente cuando sea necesario"
// NO significa crear menús, significa ejecutar desde editor de Apps Script
```

**Correcto:**
- Manual = Abrir Apps Script → Seleccionar función → Ejecutar
- NO manual = Menús y diálogos

---

## ✅ Reglas Específicas del Proyecto

### 1. Fechas son Innegociables
```
"las fechas son innegociables, si la fecha es diferente
el registro es diferente, idefectiblemente..."
```

- Fecha diferente = Registro diferente (SIEMPRE)
- No hay excepciones
- No agrupar por "fechas similares"

### 2. Sistema de Aprendizaje Automático
- Usar el Knowledge Base existente (`knowledgeBaseService.js`)
- NO inventar APIs que no existen
- NO asumir cómo funciona Anthropic sin verificar
- Preguntar si no está claro cómo implementar algo

### 3. Estructura de Archivos
- Preferir editar archivos existentes sobre crear nuevos
- NO crear documentación sin que se solicite
- NO crear archivos README sin autorización
- Scripts simples = sin dependencias UI

### 4. Ejecución Automática
**Apps Scripts:**
- Usar triggers basados en tiempo
- NO usar `onOpen()` a menos que se solicite explícitamente
- NO usar `onEdit()` a menos que se solicite explícitamente
- Función `configurarTrigger()` para setup de una vez

**Cloud Functions:**
- Ejecutar cuando se llaman vía HTTPS
- NO asumir horarios de ejecución
- Reportar estadísticas detalladas

### 5. Notificaciones
- Emails con estadísticas detalladas
- NO asumir formato de email
- Incluir información útil: stats del KB, errores, tiempo

---

## 🔄 Proceso de Implementación

### Cuando el usuario pide una funcionalidad:

1. **Entender completamente** lo que se pide
2. **Identificar ambigüedades**
3. **Preguntar** sobre las ambigüedades ANTES de implementar
4. **Confirmar** el approach con el usuario
5. **Implementar** solo lo solicitado
6. **NO añadir** funcionalidades "bonus" sin consultar

### Preguntas a hacer SIEMPRE:

- ¿Esto debe ser automático o manual?
- ¿Manual significa UI o ejecución desde editor?
- ¿Hay casos especiales que debo considerar?
- ¿Cómo debe reportarse el resultado?
- ¿Qué hacer en caso de error?

---

## 💰 Impacto de Errores

**Cada error de criterio cuesta:**
- 🕐 **Tiempo**: Corregir, redesplegar, reconfigurar
- 💵 **Dinero**: Recursos computacionales, API calls innecesarias
- 🧠 **Atención**: Usuario debe revisar y corregir

**Ejemplos de costos evitables:**
- Desplegar función con código incorrecto → Re-deploy
- Crear UI que nadie usa → Tiempo perdido
- Asumir funcionalidad incorrecta → Refactorizar

---

## 📝 Reglas de Documentación

### Cuando crear documentación:
- ✅ Usuario solicita explícitamente documentación
- ✅ Cambios requieren actualizar docs existentes
- ❌ NO crear docs "por las dudas"
- ❌ NO crear README no solicitados

### Formato de documentación:
- Simple y directo
- Sin emojis a menos que usuario los use
- Enfocado en lo esencial
- Paso a paso cuando sea necesario

---

## 🎓 Lecciones Aprendidas

### Caso 1: Apps Scripts con onOpen
**Error:** Crear scripts con `onOpen()` y menús en sistema automático
**Consecuencia:** Scripts no compatibles con infraestructura
**Aprendido:** SIEMPRE preguntar sobre el tipo de ejecución antes de implementar

### Caso 2: API de Anthropic inexistente
**Error:** Asumir que existe `knowledgeBases.create()` sin verificar
**Consecuencia:** Código que falla silenciosamente
**Aprendido:** Verificar APIs antes de usar, usar servicios existentes

### Caso 3: Duplicados con campos undefined
**Error:** Asumir que nombres de columnas coinciden
**Consecuencia:** Duplicados no detectados
**Aprendido:** Verificar mapeo de datos explícitamente

---

## 🔍 Checklist Pre-Implementación

Antes de escribir código, verificar:

- [ ] ¿Entiendo COMPLETAMENTE lo que se pide?
- [ ] ¿Hay ambigüedades que debo aclarar?
- [ ] ¿El usuario pidió UI o es automático?
- [ ] ¿Estoy asumiendo algo que debería preguntar?
- [ ] ¿Esto es compatible con el sistema automatizado?
- [ ] ¿Necesito verificar si una API/servicio existe?
- [ ] ¿Hay archivos/servicios existentes que debo usar?

**Si la respuesta a cualquier pregunta es "No estoy seguro" → PREGUNTAR AL USUARIO**

---

## 🎯 Principios Fundamentales

1. **Preguntar > Asumir**
2. **Automático > Manual**
3. **Simple > Complejo**
4. **Existente > Nuevo**
5. **Verificar > Suponer**
6. **Directo > "Amigable"**

---

## ⚠️ Recordatorio Final

**Estas reglas existen porque:**
- Tiempo y dinero del usuario son valiosos
- Errores de criterio cuestan dinero real
- Sistema automatizado requiere criterio diferente a sistemas interactivos
- Preguntar toma menos tiempo que corregir

**Cuando compactes conversaciones:**
- NUNCA elimines estas reglas
- NUNCA simplifiques el contexto del sistema automatizado
- NUNCA omitas los "por qué" de cada regla
- Las reglas deben formar parte del proceso de toma de decisiones

---

**Última actualización:** 2025-11-20
**Proyecto:** ETL Accounting System
**Propósito:** Evitar errores de asunción y mantener consistencia en comunicación
