// The nodes on the compiled output, against a fake n8n context: what is sent to the API and what comes out.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { Qoorbell } = require('../dist/nodes/Qoorbell/Qoorbell.node');
const { QoorbellTrigger } = require('../dist/nodes/QoorbellTrigger/QoorbellTrigger.node');
const { sign } = require('../dist/nodes/Qoorbell/shared/signature');

const NODE = { id: 'n1', name: 'Qoorbell', type: 'n8n-nodes-qoorbell.qoorbell', typeVersion: 1, position: [0, 0], parameters: {} };

/** A fake n8n context: `params` are the node's fields, `replies` answer the HTTP calls in order. */
function context(params, replies = []) {
	const calls = [];
	const staticData = {};
	const ctx = {
		calls,
		staticData,
		getNode: () => NODE,
		getInputData: () => [{ json: {} }],
		continueOnFail: () => false,
		getNodeParameter: (name, _i, fallback) => {
			const value = typeof _i === 'number' || _i === undefined ? params[name] : params[name];
			if (value === undefined) return typeof _i === 'number' ? fallback : _i;
			if (value && typeof value === 'object' && value.__rl) return value.value;
			return value;
		},
		getWorkflowStaticData: () => staticData,
		getNodeWebhookUrl: () => 'https://n8n.example.com/webhook/abc/webhook',
		helpers: {
			httpRequestWithAuthentication: async (credential, options) => {
				assert.equal(credential, 'qoorbellApi');
				calls.push(options);
				const reply = replies.shift() || { statusCode: 200, body: {} };
				return reply;
			},
			returnJsonArray: (data) => (Array.isArray(data) ? data : [data]).map((json) => ({ json })),
			constructExecutionMetaData: (items, { itemData }) => items.map((item) => ({ ...item, pairedItem: itemData })),
		},
	};
	return ctx;
}

test('QR create: POST /v1/qrs with an Idempotency-Key and settings, then the poster link', async () => {
	const ctx = context(
		{
			resource: 'qr',
			operation: 'create',
			name: 'Room 101',
			type: 'rental',
			additionalFields: { chat: true, videoCall: false },
			options: {},
		},
		[
			{ statusCode: 201, body: { id: 'qr_new', name: 'Room 101' } },
			{ statusCode: 200, body: { printUrl: 'https://app.qoorbell.com/print/?k=x' } },
		],
	);
	const [out] = await new Qoorbell().execute.call(ctx);
	const [create, poster] = ctx.calls;
	assert.equal(create.method, 'POST');
	assert.equal(create.url, 'https://api.qoorbell.com/v1/qrs');
	assert.deepEqual(create.body, { name: 'Room 101', type: 'rental', settings: { chat: true, videoCall: false } });
	assert.match(create.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
	assert.equal(poster.url, 'https://api.qoorbell.com/v1/qrs/qr_new/poster');
	assert.deepEqual(out[0].json, { id: 'qr_new', name: 'Room 101', printUrl: 'https://app.qoorbell.com/print/?k=x' });
	assert.deepEqual(out[0].pairedItem, { item: 0 });
});

test('QR create on a plan without it: a readable NodeApiError', async () => {
	const ctx = context(
		{ resource: 'qr', operation: 'create', name: 'Gate', type: 'house', additionalFields: {}, options: {} },
		[{ statusCode: 403, body: { code: 'plan_upgrade_required', title: 'Plan upgrade required', status: 403, requestId: 'req_1' } }],
	);
	await assert.rejects(new Qoorbell().execute.call(ctx), (error) => {
		assert.equal(error.name, 'NodeApiError');
		assert.match(error.message, /plan does not include this/);
		assert.equal(error.httpCode, '403');
		return true;
	});
});

test('QR update: PATCH with only the given fields; empty update refused', async () => {
	const ctx = context(
		{ resource: 'qr', operation: 'update', qrId: { __rl: true, value: 'qr_1' }, updateFields: { name: 'Main entrance', ringOnly: false } },
		[{ statusCode: 200, body: { id: 'qr_1', name: 'Main entrance' } }],
	);
	await new Qoorbell().execute.call(ctx);
	assert.equal(ctx.calls[0].method, 'PATCH');
	assert.equal(ctx.calls[0].url, 'https://api.qoorbell.com/v1/qrs/qr_1');
	assert.deepEqual(ctx.calls[0].body, { name: 'Main entrance', settings: { ringOnly: false } });

	const empty = context({ resource: 'qr', operation: 'update', qrId: { __rl: true, value: 'qr_1' }, updateFields: {} });
	await assert.rejects(new Qoorbell().execute.call(empty), /at least one field/);
	assert.equal(empty.calls.length, 0);
});

test('QR delete: DELETE answers { id, deleted }', async () => {
	const ctx = context({ resource: 'qr', operation: 'delete', qrId: { __rl: true, value: 'qr_1' } }, [{ statusCode: 204, body: '' }]);
	const [out] = await new Qoorbell().execute.call(ctx);
	assert.equal(ctx.calls[0].method, 'DELETE');
	assert.deepEqual(out[0].json, { id: 'qr_1', deleted: true });
});

test('Ring get many: filters as query, pages followed with the cursor up to the limit', async () => {
	const ctx = context(
		{ resource: 'ring', operation: 'getAll', returnAll: false, limit: 3, filters: { state: 'missed', qrId: 'qr_a', since: '2026-12-01T00:00:00Z' } },
		[
			{ statusCode: 200, body: { data: [{ id: 'ring_1' }, { id: 'ring_2' }], hasMore: true, nextCursor: 'c2' } },
			{ statusCode: 200, body: { data: [{ id: 'ring_3' }, { id: 'ring_4' }], hasMore: true, nextCursor: 'c3' } },
		],
	);
	const [out] = await new Qoorbell().execute.call(ctx);
	assert.deepEqual(out.map((o) => o.json.id), ['ring_1', 'ring_2', 'ring_3']);
	assert.deepEqual(ctx.calls[0].qs, { state: 'missed', qrId: 'qr_a', since: '2026-12-01T00:00:00Z', limit: 3 });
	assert.deepEqual(ctx.calls[1].qs, { state: 'missed', qrId: 'qr_a', since: '2026-12-01T00:00:00Z', limit: 1, cursor: 'c2' });
});

test('Form answers: tool runs of kind form only, with answersText', async () => {
	const ctx = context(
		{ resource: 'formAnswer', operation: 'getAll', returnAll: true, filters: {} },
		[
			{
				statusCode: 200,
				body: {
					data: [
						{ id: 'run_1', kind: 'order' },
						{ id: 'run_2', kind: 'form', form: { answers: [{ label: 'Name', value: 'Ana' }] } },
					],
					hasMore: false,
					nextCursor: null,
				},
			},
		],
	);
	const [out] = await new Qoorbell().execute.call(ctx);
	assert.equal(ctx.calls[0].url, 'https://api.qoorbell.com/v1/tool-runs');
	assert.equal(ctx.calls[0].qs.limit, 50);
	assert.deepEqual(out.map((o) => o.json.id), ['run_2']);
	assert.equal(out[0].json.answersText, 'Name: Ana');
});

test('Message send: POST /v1/rings/{id}/replies', async () => {
	const ctx = context({ resource: 'message', operation: 'send', ringId: 'ring_1', text: ' Coming! ' }, [
		{ statusCode: 201, body: { id: 'msg_1', text: 'Coming!' } },
	]);
	await new Qoorbell().execute.call(ctx);
	assert.equal(ctx.calls[0].url, 'https://api.qoorbell.com/v1/rings/ring_1/replies');
	assert.deepEqual(ctx.calls[0].body, { text: 'Coming!' });
	assert.ok(ctx.calls[0].headers['Idempotency-Key']);
});

// ---------------------------------------------------------------- Trigger

const hooks = new QoorbellTrigger().webhookMethods.default;

test('Trigger create: one event, the n8n URL, id + secret kept in static data', async () => {
	const ctx = context({ event: 'ring.missed' }, [
		{ statusCode: 201, body: { id: 'wh_1', secret: 'whsec_AAAA', events: ['ring.missed'] } },
	]);
	assert.equal(await hooks.create.call(ctx), true);
	assert.equal(ctx.calls[0].url, 'https://api.qoorbell.com/v1/webhooks');
	assert.deepEqual(ctx.calls[0].body, {
		url: 'https://n8n.example.com/webhook/abc/webhook',
		events: ['ring.missed'],
		description: 'n8n: Missed Ring',
	});
	assert.equal(ctx.staticData.webhookId, 'wh_1');
	assert.equal(ctx.staticData.webhookSecret, 'whsec_AAAA');
});

test('Trigger create past the plan limit: says how many webhooks the plan allows', async () => {
	const ctx = context({ event: 'ring.created' }, [
		{ statusCode: 409, body: { code: 'conflict', limit: 1, detail: 'This account already has 1 webhook endpoint.' } },
	]);
	await assert.rejects(hooks.create.call(ctx), /allows 1 instant trigger \(webhooks\)/);
});

test('Trigger checkExists: same URL+event+active → true; gone → false and cleared', async () => {
	const ok = context({ event: 'ring.created' }, [
		{ statusCode: 200, body: { id: 'wh_1', url: 'https://n8n.example.com/webhook/abc/webhook', status: 'active', events: ['ring.created'] } },
	]);
	Object.assign(ok.staticData, { webhookId: 'wh_1', webhookSecret: 'whsec_A' });
	assert.equal(await hooks.checkExists.call(ok), true);

	const gone = context({ event: 'ring.created' }, [{ statusCode: 404, body: { code: 'not_found' } }]);
	Object.assign(gone.staticData, { webhookId: 'wh_1', webhookSecret: 'whsec_A' });
	assert.equal(await hooks.checkExists.call(gone), false);
	assert.equal(gone.staticData.webhookId, undefined);

	const disabled = context({ event: 'ring.created' }, [
		{ statusCode: 200, body: { id: 'wh_1', url: 'https://n8n.example.com/webhook/abc/webhook', status: 'disabled', events: ['ring.created'] } },
		{ statusCode: 204, body: '' },
	]);
	Object.assign(disabled.staticData, { webhookId: 'wh_1', webhookSecret: 'whsec_A' });
	assert.equal(await hooks.checkExists.call(disabled), false);
	assert.equal(disabled.calls[1].method, 'DELETE');
});

test('Trigger delete: DELETE /v1/webhooks/{id}; 404 counts as deleted', async () => {
	const ctx = context({ event: 'ring.created' }, [{ statusCode: 404, body: {} }]);
	Object.assign(ctx.staticData, { webhookId: 'wh_9', webhookSecret: 'whsec_A' });
	assert.equal(await hooks.delete.call(ctx), true);
	assert.equal(ctx.calls[0].method, 'DELETE');
	assert.equal(ctx.calls[0].url, 'https://api.qoorbell.com/v1/webhooks/wh_9');
	assert.deepEqual(ctx.staticData, {});

	const fails = context({ event: 'ring.created' }, [{ statusCode: 500, body: {} }]);
	Object.assign(fails.staticData, { webhookId: 'wh_9' });
	assert.equal(await hooks.delete.call(fails), false);
});

function delivery(ctx, payload, secret) {
	const raw = JSON.stringify(payload);
	const ts = String(Math.floor(Date.now() / 1000));
	const res = { code: 200, sent: undefined, status(c) { this.code = c; return this; }, json(b) { this.sent = b; return this; } };
	ctx.getRequestObject = () => ({
		headers: { 'webhook-id': payload.id, 'webhook-timestamp': ts, 'webhook-signature': `v1,${sign(secret, payload.id, ts, raw)}` },
		body: JSON.parse(raw),
		rawBody: Buffer.from(raw),
	});
	ctx.getResponseObject = () => res;
	return res;
}

test('Trigger webhook: a signed delivery starts the workflow; a bad signature gets 401 and runs nothing', async () => {
	const secret = `whsec_${crypto.randomBytes(24).toString('base64')}`;
	const payload = {
		id: 'evt_1', type: 'order.created', timestamp: '2026-12-15T14:00:00Z', mode: 'live',
		data: { id: 'run_1', qrId: 'qr_a', lines: [{ quantity: 2, name: 'Lemonade' }] },
	};
	const trigger = new QoorbellTrigger();

	const good = context({ event: 'order.created', options: {} });
	good.staticData.webhookSecret = secret;
	delivery(good, payload, secret);
	const result = await trigger.webhook.call(good);
	assert.equal(result.workflowData[0][0].json.linesText, '2 × Lemonade');
	assert.equal(result.workflowData[0][0].json.eventId, 'evt_1');

	const bad = context({ event: 'order.created', options: {} });
	bad.staticData.webhookSecret = secret;
	const res = delivery(bad, payload, `whsec_${crypto.randomBytes(24).toString('base64')}`);
	const rejected = await trigger.webhook.call(bad);
	assert.equal(res.code, 401);
	assert.deepEqual(rejected, { noWebhookResponse: true });

	const otherQr = context({ event: 'order.created', options: { qrId: 'qr_b' } });
	otherQr.staticData.webhookSecret = secret;
	delivery(otherQr, payload, secret);
	const skipped = await trigger.webhook.call(otherQr);
	assert.equal(skipped.workflowData, undefined);
});
