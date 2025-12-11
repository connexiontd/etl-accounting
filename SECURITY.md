# Security Best Practices - ETL Accounting

## ⚠️ IMPORTANTE: Protección de Datos Sensibles

Este proyecto maneja información confidencial y API keys. Sigue estas prácticas estrictamente.

## 🔒 Qué NO Commitear

**NUNCA commitees:**
- ❌ Archivos `.env` o `.env.yaml` con valores reales
- ❌ API keys (Claude, Google Cloud, etc.)
- ❌ Credenciales de servicio (`service-account*.json`)
- ❌ Datos de clientes
- ❌ Logs con información sensible
- ❌ Archivos de backup con datos reales

## ✅ Medidas de Seguridad Implementadas

### 1. `.gitignore`
Configurado para bloquear:
- Archivos `.env`
- Credenciales de servicio
- Logs de deployment
- Datos de backup

### 2. `.env.example`
Plantilla sin valores reales para configuración.

### 3. Separación de Configuración
- Configuración en variables de entorno
- Código sin credenciales hardcodeadas

## 📝 Uso Correcto de Variables de Entorno

### ✅ CORRECTO
```javascript
const apiKey = process.env.CLAUDE_API_KEY;
if (!apiKey) {
  throw new Error('CLAUDE_API_KEY is required');
}
```

### ❌ INCORRECTO
```javascript
const apiKey = "sk-ant-1234567890abcdef"; // NUNCA HAGAS ESTO
```

## 🔍 Verificación Antes de Commit

Antes de cada commit, verifica:

```bash
# 1. Revisar archivos staged
git status

# 2. Verificar que no hay API keys
git diff --staged | grep -i "api.*key"

# 3. Verificar que .env está ignorado
git check-ignore -v functions/.env
```

## 🚨 Si Expones un Secreto Accidentalmente

1. **Revoca inmediatamente** la API key expuesta
2. **Genera una nueva** API key
3. **Limpia el historial** de Git:
   ```bash
   # Usar git-filter-repo o BFG Repo-Cleaner
   ```
4. **Force push** (solo si el repo es privado y coordinas con el equipo)

## 🔐 Mejores Prácticas

### Para Desarrollo Local
1. Copia `.env.example` a `.env`
2. Llena con tus valores reales
3. **NUNCA** hagas commit de `.env`

### Para Producción
1. Usa Google Cloud Secret Manager
2. Configura variables de entorno en Cloud Functions
3. No incluyas secretos en el código

### Para Colaboración
1. Comparte solo `.env.example`
2. Cada desarrollador tiene su propio `.env`
3. Documenta qué variables se necesitan

## 📚 Recursos

- [Google Cloud Secret Manager](https://cloud.google.com/secret-manager)
- [OWASP Secrets Management](https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html)
- [GitHub: Removing sensitive data](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository)

## ✅ Checklist de Seguridad

Antes de hacer push:
- [ ] No hay archivos `.env` en staging
- [ ] No hay API keys en el código
- [ ] `.gitignore` está actualizado
- [ ] Solo `.env.example` está commiteado
- [ ] Logs no contienen datos sensibles

---

**Recuerda:** La seguridad es responsabilidad de todos. Si ves algo sospechoso, repórtalo inmediatamente.
