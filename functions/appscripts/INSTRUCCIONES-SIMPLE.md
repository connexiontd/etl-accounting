# 📋 Instrucciones Simples - Apps Scripts

## Scripts simplificados (sin menús):

1. **clasificadorBancario-simple.gs** - Clasificación automática (trigger: 23:59 diario)
2. **correctorFormatos-simple.gs** - Corrección de formatos (trigger: 6:00 AM diario)

---

## 🚀 Instalación

1. Abre tu Google Sheet
2. Ve a **Extensiones** → **Apps Script**
3. Crea dos archivos nuevos:
   - `clasificadorBancario` → copia el contenido de `clasificadorBancario-simple.gs`
   - `correctorFormatos` → copia el contenido de `correctorFormatos-simple.gs`
4. Guarda (💾)

---

## ⚙️ Configuración del Trigger Automático (una sola vez)

### Para el Clasificador Bancario:

#### Opción A: Automática (recomendado)

1. En el editor de Apps Script
2. Abre el archivo `clasificadorBancario`
3. Selecciona la función `configurarTrigger` del dropdown
4. Click en **▶️ Ejecutar**
5. Autoriza los permisos si te los pide
6. ✅ Listo - se ejecutará automáticamente todos los días a las 23:59

#### Opción B: Manual

1. En el editor, click en el icono de **⏰ Activadores** (izquierda)
2. Click en **+ Agregar activador**
3. Configurar:
   - Función: `clasificarTransaccionesDiario`
   - Origen del evento: **Controlado por tiempo**
   - Tipo: **Temporizador de día**
   - Hora del día: **23:00 a 24:00**
4. Guardar

### Para el Corrector de Formatos:

#### Opción A: Automática (recomendado)

1. En el editor de Apps Script
2. Abre el archivo `correctorFormatos`
3. Selecciona la función `configurarTrigger` del dropdown
4. Click en **▶️ Ejecutar**
5. Autoriza los permisos si te los pide
6. ✅ Listo - se ejecutará automáticamente todos los días a las 6:00 AM

#### Opción B: Manual

1. En el editor, click en el icono de **⏰ Activadores** (izquierda)
2. Click en **+ Agregar activador**
3. Configurar:
   - Función: `corregirFormatosDiario`
   - Origen del evento: **Controlado por tiempo**
   - Tipo: **Temporizador de día**
   - Hora del día: **6:00 a 7:00**
4. Guardar

---

## 📅 Ejecución Manual (opcional)

Si necesitas ejecutar fuera del horario automático:

### Clasificador Bancario:

1. Ve al editor de Apps Script
2. Abre el archivo `clasificadorBancario`
3. Selecciona `clasificarTransaccionesDiario`
4. Click en **▶️ Ejecutar**

### Corrector de Formatos:

1. Ve al editor de Apps Script
2. Abre el archivo `correctorFormatos`
3. Selecciona una de estas funciones:
   - `corregirFormatosDiario` - Ejecución completa (como el automático)
   - `corregirTodasLasFechas` - Versión manual sin email
   - `corregirFechasBanco` - Solo BANCO
4. Click en **▶️ Ejecutar**

---

## 📊 Ver resultados

### Logs de ejecución:

1. En el editor de Apps Script
2. Click en **📊 Ejecuciones** (menú izquierdo)
3. Verás todas las ejecuciones con:
   - Fecha/hora
   - Estado (exitosa/error)
   - Logs detallados

### Notificaciones por email:

**Clasificador Bancario (23:59):**
- Email con estadísticas de clasificación
- ✅ Éxito: total/clasificadas/errores
- ❌ Error: detalles del problema

**Corrector de Formatos (6:00 AM):**
- Email con resumen de correcciones
- ✅ Éxito: total corregidas por hoja
- ❌ Error: detalles del problema

---

## 🔍 Verificar que funciona

### Test del Corrector de Formatos:

1. Espera hasta las 6:00 AM del día siguiente
2. O ejecuta manualmente `corregirFormatosDiario` para probar
3. Revisa la columna **FECHA/MT** en todas las hojas
4. Todas las fechas deben estar en formato YYYY-MM-DD
5. Revisa tu email para el resumen

### Test del Clasificador Bancario:

1. Espera hasta las 23:59 del día siguiente
2. O ejecuta manualmente `clasificarTransaccionesDiario` para probar
3. Revisa la columna **R (Tipo_OPB)** en la hoja BANCO
4. Debe tener las clasificaciones (POS, COMISIONES, TRANSFERENCIAS, MOV_INTERNOS)
5. Revisa tu email para las estadísticas

---

## 💡 Resumen

**Setup (una vez):**
- Instalar los 2 scripts
- Ejecutar `configurarTrigger` en AMBOS scripts
- Listo

**Uso diario (todo automático):**
- 6:00 AM: Corrector de formatos limpia las fechas
- Durante el día: Los archivos se cargan normalmente
- 23:59: Clasificador bancario categoriza transacciones
- Recibes 2 emails diarios con los resultados

**Ejecución manual (opcional):**
- Solo si necesitas ejecutar fuera del horario automático
- Ver sección "Ejecución Manual" arriba

**Flujo automático completo:**
```
6:00 AM  → Corrige formatos de fechas
Durante el día → Carga normal de archivos (Make.com)
23:59    → Clasifica operaciones bancarias
```

---

Eso es todo. Completamente automático. 🎉
