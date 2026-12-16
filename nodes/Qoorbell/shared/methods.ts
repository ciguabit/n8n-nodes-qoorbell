import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchResult,
	INodePropertyOptions,
} from 'n8n-workflow';
import { MAX_PAGE, qoorbellApiRequest, qoorbellApiRequestAllItems } from './transport';

/** The QR picker: the account's QRs, 50 a page, filtered by name. */
export async function searchQrs(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const page = await qoorbellApiRequest.call(this, {
		method: 'GET',
		path: '/qrs',
		qs: { limit: MAX_PAGE, cursor: paginationToken },
	});
	const wanted = (filter || '').trim().toLowerCase();
	const qrs = (Array.isArray(page.data) ? page.data : []) as IDataObject[];
	return {
		results: qrs
			.filter(
				(qr) =>
					!wanted ||
					String(qr.name || '')
						.toLowerCase()
						.includes(wanted),
			)
			.map((qr) => ({
				name: String(qr.name || qr.id),
				value: String(qr.id),
				url: typeof qr.ringUrl === 'string' ? qr.ringUrl : undefined,
			})),
		paginationToken: page.hasMore && page.nextCursor ? String(page.nextCursor) : undefined,
	};
}

/** The QRs for an options dropdown (first 500). */
export async function getQrs(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
	const qrs = await qoorbellApiRequestAllItems.call(this, '/qrs', {}, 500);
	return qrs
		.map((qr) => ({ name: String(qr.name || qr.id), value: String(qr.id) }))
		.sort((a, b) => a.name.localeCompare(b.name));
}
