# 🚀 DEPLOY INFORMATION - ETL ACCOUNTING

## Deployment Details

**Date**: 19 de Noviembre, 2025
**Status**: ✅ ACTIVE
**Revision**: processaccountingetl-00004-lov

---

## Endpoints

### Production URL (Cloud Functions)
```
https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL
```

### Cloud Run Service URL
```
https://processaccountingetl-l42a6rdlyq-uc.a.run.app
```

---

## Configuration

| Setting | Value |
|---------|-------|
| **Project** | gen-lang-client-0842380904 |
| **Region** | us-central1 |
| **Runtime** | nodejs20 |
| **Memory** | 512MB |
| **Timeout** | 540s (9 minutes) |
| **CPU** | 0.3333 |
| **Concurrency** | 1 request per instance |
| **Ingress** | ALLOW_ALL |

---

## Environment Variables

```bash
ANTHROPIC_API_KEY=YOUR_CLAUDE_API_KEY_HERE
TARGET_SHEET_ID=146XVR4r-5Iw4oqpvxfkj3wOBjqoK_FKrjDmy59_-9hY
EXCHANGE_RATE_SHEET_ID=1e-FMGLVBUXdC_8Ciwa2fDSeLlmnU0XHXpLC3vFCP5fs
```

---

## Usage Examples

### Example 1: Process Sistema Document (FREE)

```bash
curl -X POST https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL \
  -H "Content-Type: application/json" \
  -d '{
    "fileUrl": "https://example.com/06-GASTOS-VENTAS.XLS",
    "fileName": "06-GASTOS-VENTAS.XLS",
    "sheetName": "TRANSACCIONES",
    "org": "P. Norte",
    "persona": "Usuario Test"
  }'
```

### Example 2: Process Bank Statement (External)

```bash
curl -X POST https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL \
  -H "Content-Type: application/json" \
  -d '{
    "fileUrl": "https://example.com/extracto-banesco.pdf",
    "fileName": "extracto-banesco.pdf",
    "sheetName": "BANCO",
    "org": "P. Centro",
    "persona": "Admin"
  }'
```

### Example 3: Process with Base64

```bash
curl -X POST https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL \
  -H "Content-Type: application/json" \
  -d '{
    "fileData": "BASE64_STRING_HERE",
    "fileName": "documento.xls",
    "sheetName": "TRANSACCIONES",
    "org": "F. Plastic",
    "persona": "Test User",
    "lote": "BATCH-001"
  }'
```

---

## Expected Response

### Success Response

```json
{
  "success": true,
  "executionId": "exec_1763573477312_74eed178",
  "duration": "2.45s",
  "documentType": "SISTEMA",
  "stats": {
    "extracted": 15,
    "processed": 15,
    "written": 15,
    "errors": 0,
    "categoriesFound": 9
  },
  "usage": {
    "usedClaude": false,
    "usedKB": false,
    "tokensUsed": 0,
    "claudeDecisions": 0,
    "cost": 0
  },
  "performance": {
    "duration": 1486,
    "transactionsPerSecond": 10.09
  },
  "metadata": {
    "lote": "TEST-E2E-1763573477318",
    "org": "P. Norte",
    "tasaBCV": 275.81
  },
  "message": "15 transacciones escritas exitosamente"
}
```

### Error Response

```json
{
  "success": false,
  "executionId": "exec_xxx",
  "duration": "0.5s",
  "error": "Error message here"
}
```

---

## Monitoring

### View Logs

```bash
# Real-time logs
gcloud functions logs read processAccountingETL --region=us-central1 --limit=50

# Tail logs
gcloud functions logs tail processAccountingETL --region=us-central1
```

### View in Console

https://console.cloud.google.com/functions/details/us-central1/processAccountingETL?project=gen-lang-client-0842380904

### Metrics

- Invocations
- Execution time
- Memory usage
- Error rate
- Active instances

---

## Maintenance Commands

### Redeploy

```bash
gcloud functions deploy processAccountingETL \
  --gen2 --runtime=nodejs20 --region=us-central1 \
  --source=. --entry-point=processAccountingETL \
  --trigger-http --allow-unauthenticated \
  --timeout=540s --memory=512MB
```

### Update Environment Variables

```bash
gcloud functions deploy processAccountingETL \
  --gen2 --region=us-central1 \
  --update-env-vars KEY=VALUE
```

### Delete Function

```bash
gcloud functions delete processAccountingETL --region=us-central1
```

---

## Support

### Check Function Status

```bash
gcloud functions describe processAccountingETL --region=us-central1
```

### Test Function

```bash
curl -X POST https://us-central1-gen-lang-client-0842380904.cloudfunctions.net/processAccountingETL \
  -H "Content-Type: application/json" \
  -d '{"test": true}'
```

---

## Performance Expectations

| Document Type | Processing Time | Cost |
|--------------|-----------------|------|
| **SISTEMA** (Excel) | 1-2 seconds | $0.00 |
| **EXTERNO** (PDF, first time) | 5-10 seconds | ~$0.02-0.05 |
| **EXTERNO** (PDF, learned) | 3-5 seconds | ~$0.01-0.02 |

---

## Architecture

```
Internet → Cloud Functions (HTTP Trigger)
            ↓
         index.js
            ↓
    Document Orchestrator
            ↓
    ┌───────┴────────┐
    │                │
SISTEMA          EXTERNO
Parser           Claude + KB
(FREE)           (Learning)
    │                │
    └───────┬────────┘
            ↓
    Google Sheets API
            ↓
    TARGET_SHEET_ID
```

---

## Billing Estimate

### Cloud Functions Costs

- **Invocations**: First 2M/month free
- **Compute time**: $0.0000025/GB-second
- **Network**: $0.12/GB (egress)

### Claude API Costs

- **Input tokens**: ~$3/million
- **Output tokens**: ~$15/million
- **SISTEMA docs**: $0.00 (no Claude)
- **EXTERNO docs**: ~$0.02-0.05 per document

### Google Sheets API

- **Free**: Included in G Suite
- **Rate limits**: 100 requests/100 seconds per user

---

## Next Steps

1. ✅ Deploy completed
2. ⏳ Test in production with real files
3. ⏳ Monitor logs and metrics
4. ⏳ Adjust based on real-world usage
5. ⏳ Set up monitoring alerts
6. ⏳ Document API for team

---

## Contact & Support

**Project**: gen-lang-client-0842380904
**Region**: us-central1
**Function**: processAccountingETL

For issues or questions, check:
- Cloud Console: https://console.cloud.google.com/functions
- Logs: `gcloud functions logs read processAccountingETL --region=us-central1`
- Metrics: Cloud Console → Cloud Functions → processAccountingETL → Metrics
