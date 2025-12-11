# ETL Accounting System

Sistema ETL (Extract, Transform, Load) para procesamiento y conciliación de datos contables con integración a BigQuery y Google Cloud Functions.

## 🔒 Seguridad

**IMPORTANTE:** Este proyecto maneja datos sensibles. Nunca commitees:
- Archivos `.env` o `.env.yaml` con valores reales
- API keys o credenciales
- Datos de clientes o información confidencial

## 🚀 Instalación

### Prerrequisitos
- Node.js (v16 o superior)
- Cuenta de Google Cloud Platform
- BigQuery habilitado
- Claude API key (Anthropic)

### Configuración

1. **Clonar el repositorio**
```bash
git clone https://github.com/connexiontd/etl-accounting.git
cd etl-accounting
```

2. **Configurar variables de entorno**
```bash
# En el directorio functions/
cp .env.example .env
# Edita .env con tus valores reales
```

3. **Instalar dependencias**
```bash
# Backend/Functions
cd functions
npm install

# Dashboard
cd ../dashboard
npm install
```

4. **Configurar BigQuery**
```bash
# Ejecutar scripts de migración
cd config
# Revisar y ejecutar bigquery-schema-migration.sql
```

## 📁 Estructura del Proyecto

```
etl-accounting/
├── functions/              # Google Cloud Functions
│   ├── handlers/          # Manejadores de eventos
│   ├── services/          # Servicios (Claude, BigQuery, etc.)
│   ├── workers/           # Workers de procesamiento
│   └── .env.example       # Plantilla de configuración
├── dashboard/             # Dashboard React
│   └── src/
│       ├── components/    # Componentes React
│       └── services/      # Servicios del dashboard
├── config/                # Configuraciones y SQL
│   ├── bigquery-schema-migration.sql
│   └── bigquery-schema-update.sql
└── README.md
```

## 🛠️ Tecnologías

- **Backend**: Node.js, Google Cloud Functions
- **Base de Datos**: BigQuery
- **IA**: Claude (Anthropic)
- **Frontend**: React
- **Almacenamiento**: Google Drive

## 🎯 Funcionalidades

- ✅ Procesamiento automático de archivos contables
- ✅ Clasificación inteligente con IA (Claude)
- ✅ Conciliación bancaria automatizada
- ✅ Dashboard interactivo
- ✅ Integración con BigQuery
- ✅ Almacenamiento en Google Drive

## 🔐 Variables de Entorno

Crea un archivo `functions/.env` basado en `.env.example`:

```bash
PROJECT_ID=tu-proyecto-gcp
DATASET_ID=empresa_accounting
CLAUDE_API_KEY=tu-api-key-de-claude
GOOGLE_API_KEY=tu-api-key-de-google
```

## 📝 Uso

### Desplegar Functions
```bash
cd functions
npm run deploy
```

### Ejecutar Dashboard Localmente
```bash
cd dashboard
npm start
```

## 🧪 Testing

```bash
cd functions
npm test
```

## 📄 Licencia

Propietario - Todos los derechos reservados

## 📧 Contacto

Para preguntas o soporte, contacta al equipo de desarrollo.

---

**⚠️ RECORDATORIO**: Nunca compartas tus API keys o archivos `.env`. Lee `SECURITY.md` para más información.
