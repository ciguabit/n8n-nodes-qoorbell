// Unit tests on the compiled output (npm test builds first): signatures, request building, errors, bodies.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { verifySignature, sign, TOLERANCE_SECONDS } = require('../dist/nodes/Qoorbell/shared/signature');
const { buildRequest, problemMessage, cleanQuery, segment, withAnswersText, withLinesText } = require('../dist/nodes/Qoorbell/shared/transport');
const { qrBody, toIso, listQuery } = require('../dist/nodes/Qoorbell/shared/bodies');
const { deliveryItem, EVENTS } = require('../dist/nodes/QoorbellTrigger/events');

const SECRET = `whsec_${crypto.randomBytes(24).toString('base64')}`;
const NOW = 1_765_900_000_000;
const ts = String(Math.floor(NOW / 1000));
const body = JSON.stringify({ id: 'evt_1', type: 'ring.created', data: { id: 'ring_1' } });

const signed = (secret = SECRET, extra = {}) => ({
	'webhook-id': 'evt_1',
	'webhook-timestamp': ts,
	'webhook-signature': `v1,${sign(secret, 'evt_1', ts, body)}`,
	...extra,
});

test('signature: a valid Standard Webhooks signature passes', () => {
	assert.equal(verifySignature({ secret: SECRET, headers: signed(), body, now: NOW }), true);
});

test('signature: matches the documented recipe (HMAC of id.timestamp.body with the base64 key)', () => {
	const key = Buffer.from(SECRET.slice('whsec_'.length), 'base64');
	const expected = crypto.createHmac('sha256', key).update(`evt_1.${ts}.${body}`).digest('base64');
	assert.equal(sign(SECRET, 'evt_1', ts, body), expected);
	// The secret works with or without its prefix.
	assert.equal(sign(SECRET.slice(6), 'evt_1', ts, body), expected);
});

test('signature: header names are case-insensitive', () => {
	const headers = Object.fromEntries(Object.entries(signed()).map(([k, v]) => [k.toUpperCase(), v]));
	assert.equal(verifySignature({ secret: SECRET, headers, body, now: NOW }), true);
});

test('signature: during a rotation either of two signatures is enough', () => {
	const old = `whsec_${crypto.randomBytes(24).toString('base64')}`;
	const headers = signed(SECRET, {
		'webhook-signature': `v1,${sign(old, 'evt_1', ts, body)} v1,${sign(SECRET, 'evt_1', ts, body)}`,
	});
	assert.equal(verifySignature({ secret: SECRET, headers, body, now: NOW }), true);
});

test('signature: a changed body, another secret or another id fails', () => {
	assert.equal(verifySignature({ secret: SECRET, headers: signed(), body: body.replace('ring_1', 'ring_2'), now: NOW }), false);
	const other = `whsec_${crypto.randomBytes(24).toString('base64')}`;
	assert.equal(verifySignature({ secret: other, headers: signed(), body, now: NOW }), false);
	assert.equal(verifySignature({ secret: SECRET, headers: signed(SECRET, { 'webhook-id': 'evt_2' }), body, now: NOW }), false);
});

test('signature: an old or future timestamp fails (5 minutes)', () => {
	const late = NOW + (TOLERANCE_SECONDS + 5) * 1000;
	assert.equal(verifySignature({ secret: SECRET, headers: signed(), body, now: late }), false);
	const early = NOW - (TOLERANCE_SECONDS + 5) * 1000;
	assert.equal(verifySignature({ secret: SECRET, headers: signed(), body, now: early }), false);
	assert.equal(verifySignature({ secret: SECRET, headers: signed(), body, now: NOW + 60_000 }), true);
});

test('signature: missing headers, no secret, another version or garbage fail', () => {
	assert.equal(verifySignature({ secret: SECRET, headers: {}, body, now: NOW }), false);
	assert.equal(verifySignature({ secret: undefined, headers: signed(), body, now: NOW }), false);
	assert.equal(verifySignature({ secret: SECRET, headers: signed(), body: undefined, now: NOW }), false);
	const v2 = signed(SECRET, { 'webhook-signature': `v2,${sign(SECRET, 'evt_1', ts, body)}` });
	assert.equal(verifySignature({ secret: SECRET, headers: v2, body, now: NOW }), false);
	assert.equal(verifySignature({ secret: SECRET, headers: signed(SECRET, { 'webhook-signature': 'v1,abc' }), body, now: NOW }), false);
	assert.equal(verifySignature({ secret: SECRET, headers: signed(SECRET, { 'webhook-timestamp': 'soon' }), body, now: NOW }), false);
});

test('request: GET to /v1 with the version header, empty query values dropped, no idempotency key', () => {
	const r = buildRequest({ method: 'GET', path: '/rings', qs: { limit: 50, cursor: undefined, qrId: '', state: 'missed' } });
	assert.equal(r.method, 'GET');
	assert.equal(r.url, 'https://api.qoorbell.com/v1/rings');
	assert.deepEqual(r.qs, { limit: 50, state: 'missed' });
	assert.equal(r.headers['Qoorbell-Version'], '2026-12-11');
	assert.equal(r.headers['Idempotency-Key'], undefined);
	assert.equal(r.json, true);
	assert.equal(r.returnFullResponse, true);
	assert.equal(r.ignoreHttpStatusErrors, true);
	assert.equal(r.body, undefined);
	// The credential, not the request, carries the key.
	assert.equal(r.headers.Authorization, undefined);
});

test('request: every POST gets an Idempotency-Key (a new UUID, or the one given)', () => {
	const a = buildRequest({ method: 'POST', path: '/qrs', body: { name: 'Front door' } });
	const b = buildRequest({ method: 'POST', path: '/qrs', body: { name: 'Front door' } });
	assert.match(a.headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
	assert.notEqual(a.headers['Idempotency-Key'], b.headers['Idempotency-Key']);
	assert.deepEqual(a.body, { name: 'Front door' });
	const c = buildRequest({ method: 'POST', path: '/qrs', body: {}, idempotencyKey: 'order-42' });
	assert.equal(c.headers['Idempotency-Key'], 'order-42');
	assert.equal(buildRequest({ method: 'PATCH', path: '/qrs/qr_1', body: { name: 'x' } }).headers['Idempotency-Key'], undefined);
});

test('request: ids are one path segment', () => {
	assert.equal(segment(' qr_abc '), 'qr_abc');
	assert.equal(segment('../account'), '..%2Faccount');
	assert.deepEqual(cleanQuery({ a: null, b: 0, c: false }), { b: 0, c: false });
});

test('errors: the webhook limit says how many and what to do', () => {
	const one = problemMessage(409, { code: 'conflict', limit: 1, detail: 'This account already has 1 webhook endpoint (its plan allows 1).' });
	assert.match(one, /allows 1 instant trigger \(webhooks\)/);
	assert.match(one, /upgrade your plan/);
	assert.match(problemMessage(409, { code: 'conflict', limit: 3, detail: 'webhook limit' }), /allows 3 instant triggers/);
	// Another conflict keeps its own detail.
	assert.equal(problemMessage(409, { code: 'conflict', detail: 'Name taken' }), 'Name taken');
});

test('errors: plan, scope, quota, auth and validation problems read well', () => {
	assert.match(problemMessage(403, { code: 'plan_upgrade_required' }), /plan does not include this/);
	assert.match(problemMessage(403, { code: 'insufficient_scope' }), /dev\.qoorbell\.com/);
	assert.match(problemMessage(429, { code: 'daily_quota_exceeded' }), /midnight UTC/);
	assert.match(problemMessage(401, { code: 'token_expired' }), /did not accept the API key/);
	assert.match(problemMessage(401, {}), /did not accept the API key/);
	const v = problemMessage(400, { code: 'validation_failed', detail: '1 field is not valid.', errors: [{ path: '/body/name', message: 'too short' }] });
	assert.equal(v, '1 field is not valid. /body/name too short');
	assert.equal(problemMessage(500, {}), 'Qoorbell answered 500.');
});

test('bodies: QR fields → QrCreate (settings nested, details as an object)', () => {
	const body = qrBody({
		name: '  Front door ',
		type: 'house',
		icon: '',
		chat: false,
		videoCall: true,
		enabled: true,
		details: { detail: [{ key: 'deliveryNotes', value: 'Leave with the guard' }, { key: ' ', value: 'x' }] },
	});
	assert.deepEqual(body, {
		name: 'Front door',
		type: 'house',
		enabled: true,
		settings: { chat: false, videoCall: true },
		details: { deliveryNotes: 'Leave with the guard' },
	});
	assert.deepEqual(qrBody({}), {});
});

test('bodies: dates become RFC 3339 UTC; empty filters are dropped', () => {
	assert.equal(toIso('2026-12-11T10:00:00.000-04:00'), '2026-12-11T14:00:00Z');
	assert.equal(toIso(''), undefined);
	assert.deepEqual(listQuery({ since: '2026-12-01T00:00:00Z', qrId: '', state: 'missed' }), {
		since: '2026-12-01T00:00:00Z',
		state: 'missed',
	});
});

test('outputs: answers and order lines as text, like Zapier', () => {
	assert.equal(
		withAnswersText({ form: { answers: [{ label: 'Company', value: 'Acme' }, { label: 'Photo', value: null }] } }).answersText,
		'Company: Acme\nPhoto: ',
	);
	assert.equal(withLinesText({ lines: [{ quantity: 2, name: 'Lemonade' }] }).linesText, '2 × Lemonade');
});

test('trigger: the seven Zapier events', () => {
	assert.deepEqual(EVENTS.map((e) => e.value).sort(), [
		'camera.offline', 'form.submitted', 'message.created', 'order.created', 'ring.answered', 'ring.created', 'ring.missed',
	]);
});

test('trigger: delivery item, event and filters', () => {
	const d = { id: 'evt_1', type: 'ring.created', timestamp: '2026-12-15T14:02:31Z', mode: 'live', data: { id: 'ring_1', qrId: 'qr_a' } };
	assert.deepEqual(deliveryItem(d, 'ring.created'), {
		id: 'ring_1', qrId: 'qr_a', eventId: 'evt_1', eventType: 'ring.created', eventAt: '2026-12-15T14:02:31Z', mode: 'live',
	});
	assert.equal(deliveryItem(d, 'ring.missed'), null);
	assert.equal(deliveryItem({ ...d, type: 'webhook.test' }, 'ring.created'), null);
	assert.equal(deliveryItem(d, 'ring.created', { qrId: 'qr_b' }), null);
	assert.ok(deliveryItem(d, 'ring.created', { qrId: 'qr_a' }));
	const m = { id: 'evt_2', type: 'message.created', data: { from: 'household', text: 'Coming' } };
	assert.equal(deliveryItem(m, 'message.created', { from: 'visitor' }), null);
	assert.ok(deliveryItem(m, 'message.created', { from: 'household' }));
	assert.ok(deliveryItem(m, 'message.created', {}));
});
