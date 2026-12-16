import type { IDataObject } from 'n8n-workflow';

/** The seven events the Zapier and Make integrations offer, with the same names. */
export const EVENTS = [
	{
		name: 'Answered Ring',
		value: 'ring.answered',
		description: 'A ring is answered',
	},
	{
		name: 'Camera Went Offline',
		value: 'camera.offline',
		description: 'One of your cameras goes offline',
	},
	{
		name: 'Missed Ring',
		value: 'ring.missed',
		description: 'Nobody answered a ring before the visitor stopped waiting',
	},
	{
		name: 'New Chat Message',
		value: 'message.created',
		description: "A message is written in a ring's chat (by the visitor or your household)",
	},
	{
		name: 'New Form Answer',
		value: 'form.submitted',
		description: 'A visitor sends one of your form tools',
	},
	{
		name: 'New Order',
		value: 'order.created',
		description: 'A visitor places an order with one of your order tools (menu, shop)',
	},
	{
		name: 'New Ring',
		value: 'ring.created',
		description: 'Somebody rings one of your QRs',
	},
];

/** The events whose data has a qrId (the "Only for QR" option applies to them). */
export const QR_EVENTS = [
	'ring.created',
	'ring.missed',
	'ring.answered',
	'order.created',
	'form.submitted',
];

/**
 * The workflow item of a verified delivery, or null when it is not for this
 * trigger: another event type (a webhook.test), another QR, or a message from
 * the other side. Same shape as Zapier: the event's data plus eventId,
 * eventType, eventAt and mode.
 */
export function deliveryItem(
	delivery: IDataObject | undefined,
	event: string,
	filter: { qrId?: string; from?: string } = {},
): IDataObject | null {
	if (!delivery || delivery.type !== event || !delivery.data || typeof delivery.data !== 'object') {
		return null;
	}
	const item: IDataObject = {
		...(delivery.data as IDataObject),
		eventId: delivery.id,
		eventType: delivery.type,
		eventAt: delivery.timestamp,
		mode: delivery.mode,
	};
	if (filter.qrId && item.qrId !== filter.qrId) return null;
	if (filter.from === 'visitor' && item.from !== 'visitor') return null;
	if (filter.from === 'household' && item.from === 'visitor') return null;
	return item;
}
