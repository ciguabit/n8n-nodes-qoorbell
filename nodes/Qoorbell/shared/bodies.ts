import type { IDataObject } from 'n8n-workflow';

const SETTING_KEYS = [
	'chat',
	'videoCall',
	'ringOnly',
	'requireVisitorCamera',
	'requireSignIn',
	'alexaSync',
	'privateAccess',
];
const TOP_KEYS = ['name', 'type', 'icon', 'enabled'];

/**
 * The QrCreate / QrUpdate body from the node's fields: top-level fields as
 * they are, the switches under `settings`, and the Details rows as an object.
 */
export function qrBody(fields: IDataObject): IDataObject {
	const body: IDataObject = {};
	const settings: IDataObject = {};
	for (const key of TOP_KEYS) {
		const value = fields[key];
		if (value === undefined || value === '') continue;
		body[key] = typeof value === 'string' ? value.trim() : value;
	}
	for (const key of SETTING_KEYS) {
		if (typeof fields[key] === 'boolean') settings[key] = fields[key];
	}
	if (Object.keys(settings).length) body.settings = settings;
	const rows = ((fields.details as IDataObject | undefined)?.detail ?? []) as IDataObject[];
	if (Array.isArray(rows) && rows.length) {
		const details: IDataObject = {};
		for (const row of rows) {
			const key = String(row.key ?? '').trim();
			if (key) details[key] = String(row.value ?? '');
		}
		if (Object.keys(details).length) body.details = details;
	}
	return body;
}

/** RFC 3339 UTC for the API, from what an n8n date field holds (ISO text with or without an offset). */
export function toIso(value: unknown): string | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	const date = new Date(String(value));
	if (Number.isNaN(date.getTime())) return String(value);
	return date.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** The AccessEntryCreate / AccessEntryUpdate body: empty fields dropped, the expiry in UTC. */
export function accessBody(fields: IDataObject): IDataObject {
	const body: IDataObject = {};
	for (const [key, value] of Object.entries(fields)) {
		if (value === undefined || value === null || value === '') continue;
		body[key] = key === 'expiresAt' ? toIso(value) : typeof value === 'string' ? value.trim() : value;
	}
	return body;
}

/** The list query from a Filters collection: dates in UTC, empty values dropped. */
export function listQuery(filters: IDataObject): IDataObject {
	const qs: IDataObject = {};
	for (const [key, value] of Object.entries(filters)) {
		if (value === undefined || value === '') continue;
		qs[key] = key === 'since' || key === 'until' ? toIso(value) : value;
	}
	return qs;
}
