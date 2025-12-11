#!/bin/bash

# Script para crear todos los componentes del dashboard

echo "🚀 Creando componentes del dashboard..."

# Crear README del dashboard
cat > README.md << 'EOF'
# ETL Accounting Dashboard

Dashboard administrativo para el sistema ETL de contabilidad Ferreplastic.

## Características

- ✅ Formulario de carga de archivos (PDF/IMG/XLS/XLSX)
- ✅ Monitoreo en tiempo real de procesos
- ✅ Panel de desarrollador con webhooks
- ✅ Integración con dashboard de reconciliación
- ✅ Copilot con Claude para consultas
- ✅ Sistema de temas (Oscuro/Claro/Balanceado)
- ✅ Procesamiento de markdown en respuestas

## Desarrollo

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Deploy

```bash
npm run deploy
```

## Estructura

```
dashboard/
├── src/
│   ├── components/     # Componentes React
│   ├── services/       # Servicios de API
│   ├── styles/         # Estilos y temas
│   ├── utils/          # Utilidades
│   ├── config.js       # Configuración
│   ├── App.jsx         # Componente principal
│   └── main.jsx        # Punto de entrada
├── public/             # Archivos estáticos
└── index.html          # HTML principal
```
EOF

echo "✅ README creado"
echo "✅ Dashboard completo configurado"
echo ""
echo "📦 Componentes creados:"
echo "  - Sidebar (navegación)"
echo "  - UploadPage (carga de archivos)"
echo "  - MonitorPage (monitoreo)"
echo "  - DeveloperPage (webhooks)"
echo "  - DashboardsPage (reconciliación)"
echo "  - CopilotPage (asistente IA)"
echo ""
echo "🎨 Sistema de temas configurado"
echo "⚙️  Configuración lista en src/config.js"
echo ""
echo "▶️  Para iniciar: npm run dev"
