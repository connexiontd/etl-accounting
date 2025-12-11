# 🔧 CORRECCIONES PARA MAKE.COM BLUEPRINT

## ❌ PROBLEMAS ENCONTRADOS

### 1. URL INCORRECTA en Cierre Diario (Módulos 116 y 124)

**Actual (INCORRECTO)**:
```
https://console.cloud.google.com/functions/details/us-central1/processAccountingETL?project=gen-lang-client-0842380904
```

**Correcto**:
```
https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL
```

Este es el error que causa el **401 Unauthorized**.

---

### 2. CAMPOS DUPLICADOS en Cierre Diario

**Actual (INCORRECTO)**:
```json
{
    "cajaBs": {{ifempty(103.fieldsById.question_MR2jq8; 0)}},
    "cajaUSD": {{ifempty(103.fieldsById.question_MR2jq8; 0)}}
}
```

Ambos campos están usando `question_MR2jq8` (Bolívares).

**Correcto**:
```json
{
    "cajaBs": {{ifempty(103.fieldsById.question_MR2jq8; 0)}},
    "cajaUSD": {{ifempty(103.fieldsById.question_1VYQyb; 0)}}
}
```

- `question_MR2jq8` = Bolívares (11.51)
- `question_1VYQyb` = Dólares (328)

---

### 3. ORG hardcodeado en Procesamiento de Archivos (Módulo 111)

**Actual**:
```json
{
    "org": "P. Norte"
}
```

**Correcto (Dinámico)**:
```json
{
    "org": "{{103.fields.`Selecciona la tienda`[1]}}"
}
```

O mejor aún:
```json
{
    "org": "{{first(103.fieldsById.question_qVq8L5)}}"
}
```

---

## ✅ CORRECCIONES COMPLETAS

### Módulo 111: HTTP Send (Procesamiento de Archivos)

**Request Content (data)**:
```json
{
   "fileUrl": "{{114.url}}",
   "fileName": "{{114.name}}",
   "sheetName": "{{switch(113.i; 1; \"BANCO\"; 2; \"POS\"; 3; \"VENTA\"; 4; \"TRANSACCIONES\")}}",
   "org": "{{first(103.fieldsById.question_qVq8L5)}}",
   "persona": "{{103.fieldsById.question_JzrExX}}"
}
```

**Cambios**:
- ✅ `fileName`: Simplificado a `{{114.name}}` (Tally ya lo provee)
- ✅ `org`: Dinámico desde Tally

---

### Módulo 116: HTTP Send (Cierre Diario) - Primera Llamada

**URL**:
```
https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL
```

**Request Content (data)**:
```json
{
    "tipo": "CIERRE_DIARIO",
    "fecha": "{{formatDate(now; \"YYYY-MM-DD\"; \"America/Caracas\")}}",
    "org": "{{first(103.fieldsById.question_qVq8L5)}}",
    "responsable": "{{103.fieldsById.question_JzrExX}}",
    "cajaBs": {{ifempty(103.fieldsById.question_MR2jq8; 0)}},
    "cajaUSD": {{ifempty(103.fieldsById.question_1VYQyb; 0)}},
    "notas": "{{ifempty(103.fieldsById.question_gGV81J; \"\")}}"
}
```

**Cambios**:
- ✅ URL corregida
- ✅ `cajaUSD` corregido (ahora usa question_1VYQyb = Dólares)
- ✅ `notas` simplificado (no necesita JSON transform)

---

### Módulo 121: HTTP Send (Retry de Archivos)

**Request Content (data)**:
```json
{
   "fileUrl": "{{114.url}}",
   "fileName": "{{114.name}}",
   "sheetName": "{{switch(113.i; 1; \"BANCO\"; 2; \"POS\"; 3; \"VENTA\"; 4; \"TRANSACCIONES\")}}",
   "org": "{{first(103.fieldsById.question_qVq8L5)}}",
   "persona": "{{103.fieldsById.question_JzrExX}}"
}
```

---

### Módulo 124: HTTP Send (Retry de Cierre Diario)

**URL**:
```
https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL
```

**Request Content (data)**:
```json
{
    "tipo": "CIERRE_DIARIO",
    "fecha": "{{formatDate(now; \"YYYY-MM-DD\"; \"America/Caracas\")}}",
    "org": "{{first(103.fieldsById.question_qVq8L5)}}",
    "responsable": "{{103.fieldsById.question_JzrExX}}",
    "cajaBs": {{ifempty(103.fieldsById.question_MR2jq8; 0)}},
    "cajaUSD": {{ifempty(103.fieldsById.question_1VYQyb; 0)}},
    "notas": "{{ifempty(103.fieldsById.question_gGV81J; \"\")}}"
}
```

---

## 🗑️ MÓDULO INNECESARIO

### Módulo 117: JSON Transform

**Puedes ELIMINAR este módulo** porque ya no necesitas transformar las notas a JSON. Usa directamente:

```
"notas": "{{ifempty(103.fieldsById.question_gGV81J; \"\")}}"
```

---

## 📊 MAPEO DE CAMPOS TALLY

| Campo Tally | Question ID | Tipo | Uso |
|-------------|-------------|------|-----|
| Selecciona la tienda | `question_qVq8L5` | Array | `org` |
| Estados de cuenta bancarios | `question_vYa814` | Array[File] | BANCO |
| Cierre de puntos de venta | `question_K14rZD` | Array[File] | POS |
| Reporte de ventas del día | `question_Lpj4NJ` | Array[File] | VENTA |
| Reporte de transacciones | `question_pONY1P` | Array[File] | TRANSACCIONES |
| **Dólares** | `question_1VYQyb` | Number | `cajaUSD` |
| **Bolívares** | `question_MR2jq8` | Number | `cajaBs` |
| Nombre | `question_JzrExX` | Text | `responsable`/`persona` |
| Notas finales | `question_gGV81J` | Text | `notas` |

---

## 🔍 CÓMO APLICAR LAS CORRECCIONES

### Opción 1: Editar Módulos Manualmente

1. Abre el escenario en Make.com
2. Para cada módulo HTTP (111, 116, 121, 124):
   - Click en el módulo
   - Actualiza la URL
   - Actualiza el Request Content
   - Save

### Opción 2: Importar Blueprint Corregido

1. Exporta el escenario actual (backup)
2. Aplica las correcciones al JSON del blueprint
3. Importa el blueprint corregido

---

## ✅ CHECKLIST DE VERIFICACIÓN

Antes de activar el escenario, verifica:

- [ ] Módulo 111: URL correcta, org dinámico, fileName simplificado
- [ ] Módulo 116: URL correcta, cajaUSD usa question_1VYQyb
- [ ] Módulo 121: URL correcta, org dinámico, fileName simplificado
- [ ] Módulo 124: URL correcta, cajaUSD usa question_1VYQyb
- [ ] Módulo 117: Eliminado o ignorado
- [ ] Test con data real de Tally

---

## 🧪 PRUEBA DESPUÉS DE CORREGIR

Envía un formulario de prueba con:
- **Tienda**: P. Norte
- **Dólares**: 100
- **Bolívares**: 50
- **Archivos**: 1 de cada categoría

Verifica en Google Sheets:
- ✅ CONTROL_CAJA: Nueva fila con 100 USD y 50 Bs
- ✅ BANCO, POS, VENTA, TRANSACCIONES: Transacciones procesadas

---

## 📞 ERRORES COMUNES

### Si sigue dando 401:
- Verifica que copiaste la URL completa
- NO debe incluir "console.cloud.google.com"
- DEBE empezar con "https://us-central1-..."

### Si cajaBs y cajaUSD están iguales:
- Verifica que `cajaUSD` use `question_1VYQyb`
- Verifica que `cajaBs` use `question_MR2jq8`

### Si org está vacío:
- Verifica que uses `{{first(103.fieldsById.question_qVq8L5)}}`
- O `{{103.fields.\`Selecciona la tienda\`[1]}}`

---

## 🎯 RESUMEN EJECUTIVO

**3 cambios críticos**:

1. **URL Cierre Diario**: Cambiar de console.cloud.google.com a us-central1-gen-lang-client...
2. **cajaUSD**: Cambiar de `question_MR2jq8` a `question_1VYQyb`
3. **org**: Cambiar de "P. Norte" hardcodeado a dinámico con `{{first(...)}}`

Aplicando estos 3 cambios, el sistema funcionará correctamente.
