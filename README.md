# Pipedrive Deal Webhook Logger

Мінімальний тестовий Node.js-проєкт для Pipedrive.

Він приймає **Webhooks v2** для Deal/Negocio та логуватиме:

- створення угоди (`create.deal`)
- зміну угоди (`change.deal`)
- `dealId`, title, pipeline/stage, status, value
- список змінених полів
- попередні значення (`previous`)
- повний `data` + `meta` payload

Логи зберігаються у:

```text
logs/pipedrive-webhooks.jsonl
```

Кожен рядок — окрема JSON-подія.

## 1. Налаштування

Node.js 20+.

```bash
cp .env.example .env
```

Заповни `.env`:

```env
PORT=3000
PUBLIC_BASE_URL=https://YOUR-PUBLIC-URL
PIPEDRIVE_API_TOKEN=YOUR_TOKEN
PIPEDRIVE_API_BASE_URL=https://api.pipedrive.com/api/v1
WEBHOOK_USER=pipedrive
WEBHOOK_PASSWORD=some-strong-password
```

## 2. Запуск локально

```bash
npm run dev
```

Перевірка:

```bash
curl http://localhost:3000/health
```

## 3. Дати Pipedrive публічний HTTPS endpoint

Для локального тесту можна використати, наприклад, ngrok:

```bash
ngrok http 3000
```

Скопіюй HTTPS URL у `PUBLIC_BASE_URL`.

Приклад:

```env
PUBLIC_BASE_URL=https://abc123.ngrok-free.app
```

Endpoint буде:

```text
https://abc123.ngrok-free.app/webhooks/pipedrive
```

## 4. Створити два webhook у Pipedrive

Після заповнення токена і public URL:

```bash
npm run register:webhooks
```

Скрипт створить:

```text
create.deal
change.deal
```

з webhook version `2.0`.

## 5. Тест

У Pipedrive:

1. Створи тестовий Deal у pipeline `Test`.
2. Подивись terminal — має з'явитися `DEAL CREATED`.
3. Зміни title, stage або інше поле.
4. Має з'явитися `DEAL CHANGED` та `changedFields`.
5. Відкрий `logs/pipedrive-webhooks.jsonl`.

## Приклад логу при зміні

```json
{
  "action": "change",
  "dealId": 123,
  "changedFields": ["title", "stage_id"],
  "previous": {
    "title": "Old title",
    "stage_id": 2
  },
  "data": {
    "id": 123,
    "title": "New title",
    "stage_id": 3
  }
}
```

## Важливо

Pipedrive повинен мати доступ до endpoint через **public HTTPS URL**. `localhost` напряму не підійде.

Наступний логічний крок для вашої задачі: у `handlePipedriveWebhook()` замість/після `writeWebhookLog()` додати функцію, яка записує або оновлює відповідний рядок у Google Sheets.
