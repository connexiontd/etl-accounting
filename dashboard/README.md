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
