import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { getQrs } from '../Qoorbell/shared/methods';
import { verifySignature } from '../Qoorbell/shared/signature';
import {
	qoorbellApiRequest,
	qoorbellApiStatus,
	segment,
	withAnswersText,
	withLinesText,
} from '../Qoorbell/shared/transport';
import { EVENTS, QR_EVENTS, deliveryItem } from './events';

interface HookData {
	webhookId?: string;
	webhookSecret?: string;
	webhookUrl?: string;
	webhookEvent?: string;
}

export class QoorbellTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Qoorbell Trigger',
		name: 'qoorbellTrigger',
		icon: { light: 'file:../../icons/qoorbell.svg', dark: 'file:../../icons/qoorbell.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description:
			'Starts the workflow when somebody rings a Qoorbell QR, writes in a chat, orders, sends a form or a camera goes offline',
		defaults: { name: 'Qoorbell Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'qoorbellApi', required: true }],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				required: true,
				default: 'ring.created',
				options: EVENTS.map(({ name, value, description }) => ({ name, value, description })),
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				options: [
					{
						displayName: 'From',
						name: 'from',
						type: 'options',
						default: 'visitor',
						options: [
							{ name: 'Visitors Only', value: 'visitor' },
							{ name: 'Your Household Only', value: 'household' },
						],
						description: 'New Chat Message only: whose messages start the workflow',
					},
					{
						displayName: 'Only for QR Name or ID',
						name: 'qrId',
						type: 'options',
						description:
							'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
						default: '',
						typeOptions: { loadOptionsMethod: 'getQrs' },
					},
				],
			},
			{
				displayName:
					"Qoorbell sends events only to a public HTTPS address (port 443). Each active workflow with this trigger takes one of your plan's webhooks: Free 1, Pro 3, Premium 5, Enterprise 20.",
				name: 'notice',
				type: 'notice',
				default: '',
			},
		],
	};

	methods = { loadOptions: { getQrs } };

	webhookMethods = {
		default: {
			/** Whether Qoorbell still has this workflow's endpoint, for the same URL and event. */
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node') as HookData;
				if (!data.webhookId) return false;
				const { status, body } = await qoorbellApiStatus.call(this, {
					method: 'GET',
					path: `/webhooks/${segment(data.webhookId)}`,
				});
				const event = this.getNodeParameter('event') as string;
				const same =
					status < 400 &&
					body.url === this.getNodeWebhookUrl('default') &&
					body.status === 'active' &&
					Array.isArray(body.events) &&
					body.events.length === 1 &&
					body.events[0] === event &&
					!!data.webhookSecret;
				if (same) return true;
				if (status < 400) {
					// Ours but stale (other URL or event, or disabled): delete it so create starts clean.
					await qoorbellApiStatus.call(this, {
						method: 'DELETE',
						path: `/webhooks/${segment(data.webhookId)}`,
					});
				}
				delete data.webhookId;
				delete data.webhookSecret;
				delete data.webhookUrl;
				delete data.webhookEvent;
				return false;
			},

			/** POST /v1/webhooks with one event; keeps the id and the signing secret (shown only now). */
			async create(this: IHookFunctions): Promise<boolean> {
				const event = this.getNodeParameter('event') as string;
				const label = EVENTS.find((e) => e.value === event)?.name ?? event;
				const url = this.getNodeWebhookUrl('default') as string;
				const endpoint = await qoorbellApiRequest.call(this, {
					method: 'POST',
					path: '/webhooks',
					body: { url, events: [event], description: `n8n: ${label}` },
				});
				if (!endpoint.id || !endpoint.secret) return false;
				const data = this.getWorkflowStaticData('node') as HookData;
				data.webhookId = String(endpoint.id);
				data.webhookSecret = String(endpoint.secret);
				data.webhookUrl = url;
				data.webhookEvent = event;
				return true;
			},

			/** DELETE /v1/webhooks/{id}; already gone (404) counts as done. */
			async delete(this: IHookFunctions): Promise<boolean> {
				const data = this.getWorkflowStaticData('node') as HookData;
				if (data.webhookId) {
					const { status } = await qoorbellApiStatus.call(this, {
						method: 'DELETE',
						path: `/webhooks/${segment(data.webhookId)}`,
					});
					if (status >= 400 && status !== 404 && status !== 410) return false;
				}
				delete data.webhookId;
				delete data.webhookSecret;
				delete data.webhookUrl;
				delete data.webhookEvent;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const req = this.getRequestObject();
		const data = this.getWorkflowStaticData('node') as HookData;
		const raw = (req as unknown as { rawBody?: Buffer | string }).rawBody;
		const body =
			typeof raw === 'string' ? raw : raw ? raw.toString('utf8') : JSON.stringify(req.body ?? {});

		// The signature covers the exact bytes sent; without a valid one nothing runs.
		if (!verifySignature({ secret: data.webhookSecret, headers: req.headers, body })) {
			const res = this.getResponseObject();
			res.status(401).json({ error: 'invalid signature' });
			return { noWebhookResponse: true };
		}

		const event = this.getNodeParameter('event') as string;
		const options = this.getNodeParameter('options', {}) as IDataObject;
		const item = deliveryItem(req.body as IDataObject, event, {
			// Ring, order and form events carry qrId; messages and cameras do not, so the QR filter skips them.
			qrId: QR_EVENTS.includes(event) ? (options.qrId as string) : undefined,
			from: event === 'message.created' ? (options.from as string) : undefined,
		});
		// Another event (e.g. webhook.test from the console) or filtered out: acknowledge, run nothing.
		if (!item) return { webhookResponse: { received: true } };

		const output =
			event === 'order.created'
				? withLinesText(item)
				: event === 'form.submitted'
					? withAnswersText(item)
					: item;
		return { workflowData: [this.helpers.returnJsonArray(output)] };
	}
}
