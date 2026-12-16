import { randomUUID } from 'crypto';
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export const BASE_URL = 'https://api.qoorbell.com/v1';
export const API_VERSION = '2026-12-11';
/** The API's largest page. */
export const MAX_PAGE = 50;

type Context = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions | IWebhookFunctions;

export interface QoorbellRequest {
	method: IHttpRequestMethods;
	path: string;
	body?: IDataObject;
	qs?: IDataObject;
	/** POST only: makes the call safe to retry for 24 hours. A new one is made when empty. */
	idempotencyKey?: string;
}

/** Drops empty values from a query, so the API never sees `qrId=`. */
export function cleanQuery(qs: IDataObject = {}): IDataObject {
	const out: IDataObject = {};
	for (const [key, value] of Object.entries(qs)) {
		if (value === undefined || value === null || value === '') continue;
		out[key] = value;
	}
	return out;
}

/** Path segment for an id typed by a person or an AI agent. */
export function segment(id: unknown): string {
	return encodeURIComponent(String(id ?? '').trim());
}

/** The HTTP request n8n sends; the credential adds the Bearer key and Qoorbell-Version. */
export function buildRequest({
	method,
	path,
	body,
	qs,
	idempotencyKey,
}: QoorbellRequest): IHttpRequestOptions {
	const headers: IDataObject = { Accept: 'application/json', 'Qoorbell-Version': API_VERSION };
	if (method === 'POST') headers['Idempotency-Key'] = idempotencyKey || randomUUID();
	const options: IHttpRequestOptions = {
		method,
		url: `${BASE_URL}${path}`,
		headers,
		json: true,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};
	const query = cleanQuery(qs);
	if (Object.keys(query).length) options.qs = query;
	if (body !== undefined) options.body = body;
	return options;
}

export interface Problem {
	code?: string;
	title?: string;
	detail?: string;
	status?: number;
	limit?: number;
	requestId?: string;
	errors?: Array<{ path?: string; message?: string }>;
}

const MESSAGES: Record<string, string> = {
	unauthorized:
		'Qoorbell did not accept the API key. Check the key in the credential, or create a new one at dev.qoorbell.com → Keys.',
	key_revoked:
		'This Qoorbell API key was revoked. Create a new one at dev.qoorbell.com → Keys and update the credential.',
	plan_upgrade_required:
		'Your Qoorbell plan does not include this. Upgrade your plan in Qoorbell (Plans) and try again.',
	rate_limited:
		'Qoorbell is receiving too many requests from this account. Wait a minute and try again (or turn on Retry On Fail).',
	daily_quota_exceeded:
		'This Qoorbell account used all its API requests for today. It resets at midnight UTC, or upgrade your plan for more.',
	insufficient_scope:
		'This API key does not have permission for this. Give the key that permission at dev.qoorbell.com → Keys.',
	not_found: 'Qoorbell could not find it, or it belongs to another account.',
};

/** Turns a Qoorbell problem (RFC 9457) into a message a workflow owner can act on. */
export function problemMessage(status: number, problem: Problem = {}): string {
	const code = problem.code || '';
	if (code === 'conflict' && problem.limit !== undefined && /webhook/i.test(problem.detail || '')) {
		const n = problem.limit;
		return `Your Qoorbell plan allows ${n} instant trigger${n === 1 ? '' : 's'} (webhooks) at a time. Deactivate another workflow that uses a Qoorbell Trigger, or upgrade your plan.`;
	}
	if (code === 'validation_failed' && Array.isArray(problem.errors) && problem.errors.length) {
		const fields = problem.errors
			.map((e) => `${e.path || ''} ${e.message || ''}`.trim())
			.join('; ');
		return `${problem.detail || 'Some fields are not valid.'} ${fields}`;
	}
	if (MESSAGES[code]) return MESSAGES[code];
	if (status === 401) return MESSAGES.unauthorized;
	return problem.detail || problem.title || `Qoorbell answered ${status}.`;
}

interface FullResponse {
	statusCode: number;
	body: unknown;
	headers?: IDataObject;
}

/** One call to the Qoorbell API; any status ≥ 400 becomes a NodeApiError with a readable message. */
export async function qoorbellApiRequest(
	this: Context,
	request: QoorbellRequest,
): Promise<IDataObject> {
	const response = (await this.helpers.httpRequestWithAuthentication.call(
		this,
		'qoorbellApi',
		buildRequest(request),
	)) as FullResponse;
	const body = (response.body ?? {}) as IDataObject;
	if (response.statusCode >= 400) {
		const problem = (typeof body === 'object' ? body : {}) as Problem;
		throw new NodeApiError(this.getNode(), { ...problem } as JsonObject, {
			message: problemMessage(response.statusCode, problem),
			description: [problem.code, problem.requestId].filter(Boolean).join(' · ') || undefined,
			httpCode: String(response.statusCode),
		});
	}
	return typeof body === 'object' && body !== null ? body : {};
}

/** Same as qoorbellApiRequest, but answers the status of a 404 instead of throwing (webhook housekeeping). */
export async function qoorbellApiStatus(
	this: Context,
	request: QoorbellRequest,
): Promise<{ status: number; body: IDataObject }> {
	const response = (await this.helpers.httpRequestWithAuthentication.call(
		this,
		'qoorbellApi',
		buildRequest(request),
	)) as FullResponse;
	return { status: response.statusCode, body: (response.body ?? {}) as IDataObject };
}

/**
 * Walks a /v1 list (`data`, `hasMore`, `nextCursor`), newest first, until
 * `max` items (all when max is undefined). `keep` drops items client-side
 * (the API has no `kind` filter on tool runs).
 */
export async function qoorbellApiRequestAllItems(
	this: Context,
	path: string,
	qs: IDataObject = {},
	max?: number,
	keep?: (item: IDataObject) => boolean,
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	let cursor: string | undefined;
	for (;;) {
		const wanted = max === undefined || keep ? MAX_PAGE : Math.min(MAX_PAGE, max - items.length);
		const page = await qoorbellApiRequest.call(this, {
			method: 'GET',
			path,
			qs: { ...qs, limit: wanted, cursor },
		});
		const data = Array.isArray(page.data) ? (page.data as IDataObject[]) : [];
		for (const item of data) {
			if (keep && !keep(item)) continue;
			items.push(item);
			if (max !== undefined && items.length >= max) return items;
		}
		if (!page.hasMore || !page.nextCursor) return items;
		cursor = String(page.nextCursor);
	}
}

/** "Company: Acme" lines from a form answer, for a sheet row or an email body. */
export function withAnswersText(item: IDataObject): IDataObject {
	const form = (item.form || {}) as IDataObject;
	const answers = Array.isArray(form.answers) ? (form.answers as IDataObject[]) : [];
	const answersText = answers
		.map((a) => `${a.label}: ${a.value === null || a.value === undefined ? '' : a.value}`)
		.join('\n');
	return { ...item, answersText };
}

/** "2 × Lemonade" lines from an order. */
export function withLinesText(item: IDataObject): IDataObject {
	const lines = Array.isArray(item.lines) ? (item.lines as IDataObject[]) : [];
	return { ...item, linesText: lines.map((l) => `${l.quantity} × ${l.name}`).join('\n') };
}
