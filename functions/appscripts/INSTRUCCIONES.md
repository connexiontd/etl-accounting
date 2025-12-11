# 📋 Instrucciones de Instalación - Apps Scripts

## Scripts creados:

1. **clasificadorBancario.gs** - Clasificación automática de operaciones bancarias
2. **correctorFormatos.gs** - Corrección de formatos de fechas y montos

---

## 🚀 Instalación en Google Sheets

### Paso 1: Abrir el Editor de Apps Script

1. Abre tu Google Sheet: https://docs.google.com/spreadsheets/d/146XVR4r-5Iw4oqpvxfkj3wOBjqoK_FKrjDmy59_-9hY/edit
2. Ve al menú: **Extensiones** → **Apps Script**
3. Se abrirá el editor de Google Apps Script

### Paso 2: Crear los archivos de script

#### Script 1: Clasificador Bancario

1. En el editor, haz clic en el **+** junto a "Archivos"
2. Selecciona **Secuencia de comandos**
3. Nombra el archivo: `clasificadorBancario`
4. Copia TODO el contenido del archivo `clasificadorBancario.gs` y pégalo
5. Haz clic en **💾 Guardar**

#### Script 2: Corrector de Formatos

1. Haz clic nuevamente en el **+** junto a "Archivos"
2. Selecciona **Secuencia de comandos**
3. Nombra el archivo: `correctorFormatos`
4. Copia TODO el contenido del archivo `correctorFormatos.gs` y pégalo
5. Haz clic en **💾 Guardar**

### Paso 3: Autorizar los scripts

1. En el editor, selecciona la función `onOpen` del dropdown superior
2. Haz clic en **▶️ Ejecutar**
3. Te pedirá permisos:
   - Haz clic en **Revisar permisos**
   - Selecciona tu cuenta de Google
   - Haz clic en **Avanzado** → **Ir a [nombre del proyecto] (no seguro)**
   - Haz clic en **Permitir**

### Paso 4: Recargar la hoja

1. Regresa a tu Google Sheet
2. Recarga la página (F5 o Ctrl+R)
3. Verás dos nuevos menús:
   - **🏦 Clasificador Bancario**
   - **🔧 Corrector de Formatos**

---

## 📱 Uso del Clasificador Bancario

### Opción 1: Manual (desde el menú)

1. Ve al menú **🏦 Clasificador Bancario**
2. Opciones disponibles:
   - **📊 Clasificar transacciones de hoy**: Clasifica automáticamente las transacciones de hoy
   - **📅 Clasificar fecha específica**: Te permite ingresar una fecha (YYYY-MM-DD)
   - **⚙️ Configurar trigger automático**: Configura ejecución automática diaria a las 23:59

### Opción 2: Automático (recomendado)

1. Ve al menú **🏦 Clasificador Bancario** → **⚙️ Configurar trigger automático**
2. Esto configurará la ejecución automática todos los días a las 23:59
3. El script clasificará las transacciones del día anterior
4. Recibirás un email de confirmación cada vez que se ejecute

### ¿Qué hace el clasificador?

- Lee todas las transacciones BANCO del día especificado
- Detecta automáticamente **MOV_INTERNOS** (mismo número de referencia, montos opuestos)
- Clasifica el resto usando Claude AI en estas categorías:
  - **POS**: Puntos de venta
  - **COMISIONES**: Comisiones bancarias
  - **TRANSFERENCIAS**: Transferencias y pagos móviles
  - **MOV_INTERNOS**: Movimientos entre cuentas de la empresa
  - **Otras categorías** que Claude considere necesarias
- Actualiza la columna **R (Tipo_OPB)** con la clasificación

---

## 🔧 Uso del Corrector de Formatos

### Problema que resuelve:

A veces las fechas vienen como números de Excel (ej: 45976) en lugar de formato YYYY-MM-DD.

### Opciones disponibles:

1. Ve al menú **🔧 Corrector de Formatos**
2. Opciones:
   - **📅 Corregir fechas en BANCO**: Solo hoja BANCO
   - **📅 Corregir fechas en POS**: Solo hoja POS
   - **📅 Corregir fechas en VENTA**: Solo hoja VENTA
   - **📅 Corregir fechas en TRANSACCIONES**: Solo hoja TRANSACCIONES
   - **🔄 Corregir todas las hojas**: Todas las hojas a la vez
   - **💰 Corregir formatos de montos**: Normaliza formatos de montos

### ¿Qué hace?

- Convierte números de Excel (45976) a fechas (2025-11-20)
- Normaliza diferentes formatos de fecha a YYYY-MM-DD
- Limpia caracteres no numéricos de los montos
- Normaliza separadores decimales (comas a puntos)

### Cuándo usarlo:

- **Antes** de ejecutar el clasificador bancario (para que las fechas estén correctas)
- Después de importar datos de Excel
- Cuando veas fechas con formato incorrecto

---

## 🔍 Verificar que funciona

### Test del Clasificador:

1. Asegúrate de tener transacciones en BANCO con fechas válidas
2. Ve al menú: **🏦 Clasificador Bancario** → **📊 Clasificar transacciones de hoy**
3. Verás un mensaje de confirmación con:
   - Total de transacciones
   - Transacciones clasificadas
   - Errores (si los hay)
4. Revisa la columna **R (Tipo_OPB)** - debe tener las clasificaciones

### Test del Corrector:

1. Ve al menú: **🔧 Corrector de Formatos** → **📅 Corregir fechas en BANCO**
2. Verás un mensaje con el número de fechas corregidas
3. Revisa la columna FECHA - todas deben estar en formato YYYY-MM-DD

---

## ⚠️ Solución de Problemas

### "No se encontraron transacciones"
- Verifica que la fecha tenga transacciones en BANCO
- Asegúrate de que las fechas estén en formato correcto (ejecuta el corrector primero)

### "Error: Invalid time value"
- Las fechas no están en formato válido
- Ejecuta primero: **🔧 Corrector de Formatos** → **📅 Corregir fechas en BANCO**

### "No se pudo enviar email"
- Es normal, los emails son opcionales
- El script funciona correctamente aunque no se envíen

### Trigger automático no funciona
- Ve a **Extensiones** → **Apps Script**
- En el menú izquierdo, haz clic en el icono de **⏰ Activadores**
- Verifica que existe un trigger para `clasificacionAutomaticaDiaria` a las 23:59
- Si no existe, vuelve a configurarlo desde el menú

---

## 📊 Logs y Debugging

Para ver los logs de ejecución:

1. Ve a **Extensiones** → **Apps Script**
2. En el menú izquierdo, haz clic en **📊 Ejecuciones**
3. Aquí verás todas las ejecuciones con sus resultados
4. Haz clic en cualquier ejecución para ver los logs detallados

---

## 🎯 Flujo Recomendado

### Setup inicial (una sola vez):
1. Instalar ambos scripts siguiendo las instrucciones
2. Autorizar los permisos
3. Configurar trigger automático del clasificador

### Uso diario:
1. **Opcional**: Ejecutar corrector de formatos si hay problemas con fechas
2. El clasificador se ejecuta automáticamente a las 23:59
3. Revisar la columna Tipo_OPB al día siguiente

### Uso manual cuando sea necesario:
- Corrector de formatos: Cuando importes nuevos datos de Excel
- Clasificador manual: Cuando quieras reclasificar un día específico

---

## 💡 Tips

- El clasificador usa Claude Haiku (modelo económico) para minimizar costos
- Las clasificaciones se guardan en la columna **R (Tipo_OPB)**
- Los MOV_INTERNOS se detectan automáticamente sin usar Claude
- Puedes ejecutar el clasificador múltiples veces para la misma fecha (sobrescribe)
- El corrector de formatos no modifica datos ya correctos

---

## 📞 Soporte

Si tienes problemas:
1. Revisa los logs en **Extensiones** → **Apps Script** → **📊 Ejecuciones**
2. Verifica que los scripts tengan los permisos necesarios
3. Asegúrate de que la URL del Cloud Function en `clasificadorBancario.gs` sea correcta

---

¡Listo! Ahora tienes automatización completa para clasificación bancaria y corrección de formatos. 🎉
