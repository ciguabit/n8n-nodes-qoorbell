# n8n-nodes-qoorbell

n8n community nodes for [Qoorbell](https://qoorbell.com), the app that turns a printed QR code into a doorbell. Visitors scan the QR to ring, chat or video-call you, place an order or fill in a form.

- **Qoorbell**: create and manage QRs, and read rings, chats, orders, form answers and cameras. AI Agent nodes can use it as a tool.
- **Qoorbell Trigger**: starts a workflow when somebody rings, a ring is missed or answered, a chat message arrives, an order or form answer comes in, or a camera goes offline.

Both use the public API at `https://api.qoorbell.com/v1` ([docs](https://dev.qoorbell.com/docs/)).

## Install

In n8n: **Settings → Community nodes → Install**, enter `n8n-nodes-qoorbell` and confirm.

On a self-hosted instance from the command line: `npm install n8n-nodes-qoorbell` in `~/.n8n/nodes`, then restart n8n.

## Credentials

The nodes use a Qoorbell secret key.

1. Sign in at [dev.qoorbell.com](https://dev.qoorbell.com) and link your Qoorbell account.
2. Under **Keys**, create a key. Choose the permissions the workflow needs (for example `qrs:read`, `qrs:write`, `rings:read`, `orders:read`, `cameras:read`, `webhooks:manage`). The key is shown once.
   - `qb_live_…` acts on your linked Qoorbell account.
   - `qb_test_…` acts on your sandbox, with realistic sample data.
3. In n8n, create a **Qoorbell API** credential and paste the key. n8n tests it with `GET /v1/account`.

Keep the key secret. It works server to server only.

## Qoorbell node

| Resource    | Operations                                                                                               |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| Access      | Add, Get Many, Remove, Update (who may ring a private QR: phones, emails and codes)                       |
| Account     | Get (the linked account, its plan and the key's permissions)                                             |
| Camera      | Get, Get Many                                                                                            |
| Form Answer | Get, Get Many (filters: since, until, tool)                                                              |
| Message     | Get Many (a ring's chat, oldest first; filter: from visitor or household), Send (reply in a ring's chat) |
| Order       | Get, Get Many (filters: since, until, tool)                                                              |
| QR          | Create, Delete, Get, Get Many (filters: place, type), Get Poster Link, Update                            |
| Ring        | Get, Get Many (filters: QR, state, since, until)                                                         |

- **Get Many** returns up to **Limit** items, or every item with **Return All**. It follows the API's cursors 50 at a time.
- **Create** sends an `Idempotency-Key`, so a retried call never makes a second QR. Set your own key in **Options** to make retries across executions safe too.
- **QR → Create** adds the poster's print link (`printUrl`, valid 14 days) to its output. Turn off **Add Print Link** in **Options** to skip it.
- Order outputs carry `linesText` ("2 × Lemonade" lines) and form answers carry `answersText` ("Company: Acme" lines), ready for an email or a sheet row.
- **Access → Add** lets a phone, an email or a code ring a QR whose **Private Access** is on (a hotel guest at check-in; set **Expires At** to the check-out). A generated code is in the output once. Values are never answered back, only masked hints.
- **Message → Send** needs the `rings:reply` permission, which only plans with special permissions include.

## Qoorbell Trigger

| Event               | When                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------ |
| New Ring            | Somebody rings one of your QRs                                                       |
| Missed Ring         | Nobody answered before the visitor stopped waiting                                   |
| Answered Ring       | A ring is answered                                                                   |
| New Chat Message    | A message is written in a ring's chat (option: only visitors or only your household) |
| New Order           | A visitor orders with one of your order tools                                        |
| New Form Answer     | A visitor sends one of your form tools                                               |
| Camera Went Offline | One of your cameras goes offline                                                     |

Ring, order and form events have an **Only for QR** option.

How it works:

- Activating the workflow (or listening for a test event) creates a webhook endpoint in your Qoorbell account for this workflow's URL, with that one event (`POST /v1/webhooks`). Deactivating it deletes the endpoint.
- Every delivery is checked against the endpoint's signing secret ([Standard Webhooks](https://www.standardwebhooks.com/) `webhook-signature`, at most 5 minutes old). A delivery without a valid signature gets `401` and does not start the workflow.
- Qoorbell sends events only to a **public HTTPS address on port 443**. An instance on `localhost` needs a tunnel or a public URL (`WEBHOOK_URL`).
- The output is the event's data (the ring, message, order, form answer or camera) plus `eventId`, `eventType`, `eventAt` and `mode`.

## Plan limits

- **Webhooks**: each active workflow with a Qoorbell Trigger takes one webhook. An account can have at most **Free 1, Pro 3, Premium 5, Enterprise 20** at once. Past the limit, the trigger says so: deactivate another Qoorbell workflow or upgrade your plan.
- **Creating QRs** works on every plan, Free included.
- Anything a plan does not include fails with "Your Qoorbell plan does not include this". Rate limits and the daily request quota depend on the plan too. **Account → Get** shows them.

## Development

Requires Node.js 22 or later.

```
npm install
npm run build
npm run lint
npm test     # builds, then runs the unit tests in test/ with node:test
npm run dev  # n8n with these nodes loaded, at http://localhost:5678
```

## License

[MIT](LICENSE.md)
