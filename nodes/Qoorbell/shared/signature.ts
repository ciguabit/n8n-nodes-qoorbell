import { createHmac, timingSafeEqual } from 'crypto';

/** How old a delivery may be (Standard Webhooks recommends five minutes). */
export const TOLERANCE_SECONDS = 5 * 60;

const keyOf = (secret: string): Buffer =>
	Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64');

/** Standard Webhooks v1: base64(HMAC-SHA256(key, `${id}.${timestamp}.${body}`)). */
export function sign(secret: string, id: string, timestamp: string, body: string): string {
	return createHmac('sha256', keyOf(secret)).update(`${id}.${timestamp}.${body}`).digest('base64');
}

export interface VerifyInput {
	secret: string | undefined;
	headers: Record<string, string | string[] | undefined>;
	body: string | undefined;
	now?: number;
}

/**
 * Whether a delivery came from Qoorbell: one of the `v1,<sig>` signatures in
 * `webhook-signature` matches (two during a secret rotation) and
 * `webhook-timestamp` is within five minutes. `body` must be the raw bytes
 * received, as text.
 */
export function verifySignature({ secret, headers, body, now = Date.now() }: VerifyInput): boolean {
	if (!secret || typeof body !== 'string') return false;
	const header = (name: string): string => {
		const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
		const value = key === undefined ? undefined : headers[key];
		return Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '');
	};
	const id = header('webhook-id');
	const timestamp = header('webhook-timestamp');
	const signatures = header('webhook-signature');
	if (!id || !/^\d+$/.test(timestamp) || !signatures) return false;
	if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false;
	const expected = Buffer.from(sign(secret, id, timestamp, body));
	return signatures.split(' ').some((part) => {
		const [version, value] = part.split(',');
		if (version !== 'v1' || !value) return false;
		const given = Buffer.from(value);
		return given.length === expected.length && timingSafeEqual(given, expected);
	});
}
