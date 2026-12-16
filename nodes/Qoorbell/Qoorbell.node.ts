import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { accessBody, listQuery, qrBody } from './shared/bodies';
import {
	accessFields,
	accessOperations,
	accountOperations,
	cameraFields,
	cameraOperations,
	formAnswerFields,
	formAnswerOperations,
	messageFields,
	messageOperations,
	orderFields,
	orderOperations,
	qrFields,
	qrOperations,
	ringFields,
	ringOperations,
} from './shared/descriptions';
import { getQrs, searchQrs } from './shared/methods';
import {
	qoorbellApiRequest,
	qoorbellApiRequestAllItems,
	qoorbellApiStatus,
	segment,
	withAnswersText,
	withLinesText,
} from './shared/transport';

export class Qoorbell implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Qoorbell',
		name: 'qoorbell',
		icon: { light: 'file:../../icons/qoorbell.svg', dark: 'file:../../icons/qoorbell.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Manage Qoorbell QR doorbells and read rings, chats, orders and form answers',
		defaults: { name: 'Qoorbell' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'qoorbellApi', required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Access', value: 'access' },
					{ name: 'Account', value: 'account' },
					{ name: 'Camera', value: 'camera' },
					{ name: 'Form Answer', value: 'formAnswer' },
					{ name: 'Message', value: 'message' },
					{ name: 'Order', value: 'order' },
					{ name: 'QR', value: 'qr' },
					{ name: 'Ring', value: 'ring' },
				],
				default: 'qr',
			},
			...accessOperations,
			...accessFields,
			...accountOperations,
			...cameraOperations,
			...cameraFields,
			...formAnswerOperations,
			...formAnswerFields,
			...messageOperations,
			...messageFields,
			...orderOperations,
			...orderFields,
			...qrOperations,
			...qrFields,
			...ringOperations,
			...ringFields,
		],
	};

	methods = {
		listSearch: { searchQrs },
		loadOptions: { getQrs },
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const result = await run.call(this, resource, operation, i);
				const executionData = this.helpers.constructExecutionMetaData(
					this.helpers.returnJsonArray(result),
					{ itemData: { item: i } },
				);
				returnData.push(...executionData);
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError) {
					// Already readable (a Qoorbell problem); handed back as it is.
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [returnData];
	}
}

/** Up to `limit` items of a list, or all of them. */
async function getMany(
	this: IExecuteFunctions,
	i: number,
	path: string,
	qs: IDataObject = {},
	keep?: (item: IDataObject) => boolean,
): Promise<IDataObject[]> {
	const returnAll = this.getNodeParameter('returnAll', i) as boolean;
	const limit = returnAll ? undefined : (this.getNodeParameter('limit', i) as number);
	return await qoorbellApiRequestAllItems.call(this, path, qs, limit, keep);
}

async function run(
	this: IExecuteFunctions,
	resource: string,
	operation: string,
	i: number,
): Promise<IDataObject | IDataObject[]> {
	const id = (name: string) => segment(this.getNodeParameter(name, i));
	const filters = () => listQuery(this.getNodeParameter('filters', i, {}) as IDataObject);

	if (resource === 'access') {
		const qr = segment(this.getNodeParameter('qrId', i, undefined, { extractValue: true }));
		if (operation === 'getAll') {
			const list = await qoorbellApiRequest.call(this, { method: 'GET', path: `/qrs/${qr}/access` });
			return ((list.data as IDataObject[]) ?? []).map((entry) => ({ ...entry, privateAccess: list.privateAccess }));
		}
		if (operation === 'add') {
			const body = accessBody({
				...(this.getNodeParameter('accessFields', i, {}) as IDataObject),
				type: this.getNodeParameter('accessType', i) as string,
				value: this.getNodeParameter('value', i, '') as string,
			});
			return await qoorbellApiRequest.call(this, { method: 'POST', path: `/qrs/${qr}/access`, body });
		}
		const entry = id('entryId');
		if (operation === 'update') {
			const body = accessBody(this.getNodeParameter('accessFields', i, {}) as IDataObject);
			if (!Object.keys(body).length) {
				throw new NodeOperationError(this.getNode(), 'Add a label or an expiry to update', { itemIndex: i });
			}
			return await qoorbellApiRequest.call(this, { method: 'PATCH', path: `/qrs/${qr}/access/${entry}`, body });
		}
		if (operation === 'remove') {
			await qoorbellApiRequest.call(this, { method: 'DELETE', path: `/qrs/${qr}/access/${entry}` });
			return { id: decodeURIComponent(entry), removed: true };
		}
	}

	if (resource === 'account' && operation === 'get') {
		return await qoorbellApiRequest.call(this, { method: 'GET', path: '/account' });
	}

	if (resource === 'camera') {
		if (operation === 'get') {
			return await qoorbellApiRequest.call(this, {
				method: 'GET',
				path: `/cameras/${id('cameraId')}`,
			});
		}
		if (operation === 'getAll') return await getMany.call(this, i, '/cameras');
	}

	if (resource === 'formAnswer') {
		if (operation === 'get') {
			const run = await qoorbellApiRequest.call(this, {
				method: 'GET',
				path: `/tool-runs/${id('runId')}`,
			});
			return withAnswersText(run);
		}
		if (operation === 'getAll') {
			// The API lists every tool run; form answers are the runs of kind "form".
			const runs = await getMany.call(this, i, '/tool-runs', filters(), (r) => r.kind === 'form');
			return runs.map(withAnswersText);
		}
	}

	if (resource === 'message') {
		const ringId = id('ringId');
		if (operation === 'getAll') {
			const { from } = this.getNodeParameter('filters', i, {}) as IDataObject;
			return await getMany.call(
				this,
				i,
				`/rings/${ringId}/messages`,
				{},
				from ? (m) => m.from === from : undefined,
			);
		}
		if (operation === 'send') {
			const text = String(this.getNodeParameter('text', i) || '').trim();
			if (!text)
				throw new NodeOperationError(this.getNode(), 'Write the text to send', { itemIndex: i });
			return await qoorbellApiRequest.call(this, {
				method: 'POST',
				path: `/rings/${ringId}/replies`,
				body: { text },
			});
		}
	}

	if (resource === 'order') {
		if (operation === 'get') {
			const order = await qoorbellApiRequest.call(this, {
				method: 'GET',
				path: `/orders/${id('orderId')}`,
			});
			return withLinesText(order);
		}
		if (operation === 'getAll') {
			return (await getMany.call(this, i, '/orders', filters())).map(withLinesText);
		}
	}

	if (resource === 'qr') {
		if (operation === 'create') {
			const fields = this.getNodeParameter('additionalFields', i, {}) as IDataObject;
			const options = this.getNodeParameter('options', i, {}) as IDataObject;
			const body = qrBody({
				...fields,
				name: this.getNodeParameter('name', i) as string,
				type: this.getNodeParameter('type', i) as string,
			});
			const qr = await qoorbellApiRequest.call(this, {
				method: 'POST',
				path: '/qrs',
				body,
				idempotencyKey: (options.idempotencyKey as string) || undefined,
			});
			if (options.addPrintLink === false) return qr;
			// Like the Zapier action: the print link comes with the new QR; a failure here never fails the create.
			const poster = await qoorbellApiStatus.call(this, {
				method: 'GET',
				path: `/qrs/${segment(qr.id)}/poster`,
			});
			return { ...qr, printUrl: poster.status < 400 ? (poster.body.printUrl ?? null) : null };
		}
		const qrId = () => segment(this.getNodeParameter('qrId', i, undefined, { extractValue: true }));
		if (operation === 'get') {
			return await qoorbellApiRequest.call(this, { method: 'GET', path: `/qrs/${qrId()}` });
		}
		if (operation === 'getAll') return await getMany.call(this, i, '/qrs', filters());
		if (operation === 'getPoster') {
			return await qoorbellApiRequest.call(this, { method: 'GET', path: `/qrs/${qrId()}/poster` });
		}
		if (operation === 'update') {
			const body = qrBody(this.getNodeParameter('updateFields', i, {}) as IDataObject);
			if (!Object.keys(body).length) {
				throw new NodeOperationError(this.getNode(), 'Add at least one field to update', {
					itemIndex: i,
				});
			}
			return await qoorbellApiRequest.call(this, { method: 'PATCH', path: `/qrs/${qrId()}`, body });
		}
		if (operation === 'delete') {
			const qr = qrId();
			await qoorbellApiRequest.call(this, { method: 'DELETE', path: `/qrs/${qr}` });
			return { id: decodeURIComponent(qr), deleted: true };
		}
	}

	if (resource === 'ring') {
		if (operation === 'get') {
			return await qoorbellApiRequest.call(this, { method: 'GET', path: `/rings/${id('ringId')}` });
		}
		if (operation === 'getAll') return await getMany.call(this, i, '/rings', filters());
	}

	throw new NodeOperationError(
		this.getNode(),
		`The operation "${operation}" is not supported for "${resource}"`,
		{ itemIndex: i },
	);
}
