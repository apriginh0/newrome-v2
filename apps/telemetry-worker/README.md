# NewRome Telemetry Worker (Cloudflare Workers + D1)

API leve e sem servidor para receber **apenas eventos técnicos sanitizados** (erros críticos em tempo real e pulso diário anônimo) dos pilotos do NewRome — **sem nenhuma PII, mensagem, processo ou credencial**.

## 1. Criar o banco D1

Dentro de `apps/telemetry-worker/`:

```bash
npx wrangler d1 create newrome-telemetry
```

Copie o `database_id` retornado e cole em `wrangler.toml`.

## 2. Criar a tabela no D1

```bash
npx wrangler d1 execute newrome-telemetry --remote --file=schema.sql
```

## 3. Definir os dois tokens secretos

```bash
npx wrangler secret put INGEST_TOKEN
npx wrangler secret put ADMIN_TOKEN
```

- `INGEST_TOKEN`: usado pelo NewRome para **enviar** eventos (`POST /v1/telemetry`).
- `ADMIN_TOKEN`: usado **apenas por você** para **ler/limpar** eventos (`GET /v1/telemetry`).

## 4. Publicar

```bash
npx wrangler deploy
```

## 5. Consultar os erros/pulsos

```bash
curl -H "Authorization: Bearer SEU_ADMIN_TOKEN" \
  "https://newrome-telemetry.SEU-SUBDOMINIO.workers.dev/v1/telemetry?eventType=error&limit=50"
```

Ou visualizar direto no painel da Cloudflare: **Storage & Databases → D1 → newrome-telemetry → Explore Data**.

## 6. Conectar no NewRome (piloto)

Defina as variáveis de ambiente (nunca commite valores reais):

```env
NEWROME_TELEMETRY_URL=https://newrome-telemetry.SEU-SUBDOMINIO.workers.dev/v1/telemetry
NEWROME_TELEMETRY_TOKEN=SEU_INGEST_TOKEN
```

Se `NEWROME_TELEMETRY_URL` estiver vazia, a telemetria fica **100% desligada** (zero tráfego de rede).
