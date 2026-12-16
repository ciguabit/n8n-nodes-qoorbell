import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

export const QR_TYPES: INodePropertyOptions[] = [
	{ name: 'Apartment', value: 'apartment' },
	{ name: 'Clinic', value: 'clinic' },
	{ name: 'Deliveries', value: 'deliveries' },
	{ name: 'Drive-Thru', value: 'drive_thru' },
	{ name: 'Front Desk', value: 'front_desk' },
	{ name: 'House', value: 'house' },
	{ name: 'Item', value: 'item' },
	{ name: 'Mailbox', value: 'mailbox' },
	{ name: 'Nurse Call', value: 'nurse_call' },
	{ name: 'Office', value: 'office' },
	{ name: 'Other', value: 'other' },
	{ name: 'Pet', value: 'pet' },
	{ name: 'Restaurant', value: 'restaurant' },
	{ name: 'Shop', value: 'shop' },
	{ name: 'Vacation Rental', value: 'rental' },
	{ name: 'Vehicle', value: 'vehicle' },
];

/** The QR to act on: picked from the account's QRs, or given by ID (qr_…). */
export const qrLocator = (show: { resource: string[]; operation: string[] }): INodeProperties => ({
	displayName: 'QR',
	name: 'qrId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'The QR (doorbell) to use',
	displayOptions: { show },
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: { searchListMethod: 'searchQrs', searchable: true },
		},
		{
			displayName: 'ID',
			name: 'id',
			type: 'string',
			placeholder: 'qr_Xk2mP9qL0aB3cD4eF5gH',
			validation: [
				{
					type: 'regex',
					properties: {
						regex: '^qr_[A-Za-z0-9_-]{1,128}$',
						errorMessage: 'A QR ID starts with qr_',
					},
				},
			],
		},
	],
});

const returnAllAndLimit = (show: {
	resource: string[];
	operation: string[];
}): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: { show },
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		default: 50,
		typeOptions: { minValue: 1 },
		description: 'Max number of results to return',
		displayOptions: { show: { ...show, returnAll: [false] } },
	},
];

const sinceUntil: INodeProperties[] = [
	{
		displayName: 'Since',
		name: 'since',
		type: 'dateTime',
		default: '',
		description: 'Only items at or after this moment',
	},
	{
		displayName: 'Until',
		name: 'until',
		type: 'dateTime',
		default: '',
		description: 'Only items at or before this moment',
	},
];

const qrSettingFields: INodeProperties[] = [
	{
		displayName: 'Alexa Sync',
		name: 'alexaSync',
		type: 'boolean',
		default: false,
		description: 'Whether rings of this QR are announced on Alexa (when the account linked Alexa)',
	},
	{
		displayName: 'Allow Chat',
		name: 'chat',
		type: 'boolean',
		default: true,
		description: 'Whether visitors can write in a chat',
	},
	{
		displayName: 'Allow Video Calls',
		name: 'videoCall',
		type: 'boolean',
		default: true,
		description: 'Whether visitors can start a video call',
	},
	{
		displayName: 'Details',
		name: 'details',
		type: 'fixedCollection',
		placeholder: 'Add Detail',
		default: {},
		typeOptions: { multipleValues: true },
		description: "The type's own public fields, such as a car's plate or delivery notes (up to 30)",
		options: [
			{
				displayName: 'Detail',
				name: 'detail',
				values: [
					{ displayName: 'Key', name: 'key', type: 'string', default: '' },
					{ displayName: 'Value', name: 'value', type: 'string', default: '' },
				],
			},
		],
	},
	{
		displayName: 'Enabled',
		name: 'enabled',
		type: 'boolean',
		default: true,
		description: 'Whether visitors can ring this QR',
	},
	{
		displayName: 'Icon',
		name: 'icon',
		type: 'string',
		default: '',
		placeholder: 'door',
		description:
			'A Qoorbell icon name, such as home, door, storefront, bed, coffee or car (see the API reference for the full list)',
	},
	{
		displayName: 'Private Access',
		name: 'privateAccess',
		type: 'boolean',
		default: false,
		description:
			'Whether only the phones, emails and codes on the access list may ring (every plan, Free included)',
	},
	{
		displayName: 'Require Sign-In',
		name: 'requireSignIn',
		type: 'boolean',
		default: false,
		description: 'Whether visitors must sign in before they ring',
	},
	{
		displayName: 'Require Visitor Camera',
		name: 'requireVisitorCamera',
		type: 'boolean',
		default: false,
		description: "Whether the visitor's camera must be on to ring",
	},
	{
		displayName: 'Ring Only',
		name: 'ringOnly',
		type: 'boolean',
		default: true,
		description: 'Whether visitors can just ring the bell, without a call or chat',
	},
];

// ---------------------------------------------------------------- Account

export const accountOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['account'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get the account',
				description: 'Get the linked account, its plan and what the API key may do',
			},
		],
		default: 'get',
	},
];

// ---------------------------------------------------------------- Camera

export const cameraOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['camera'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get a camera',
				description: 'Get a camera and whether it is online',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many cameras',
				description: 'List the cameras of the account',
			},
		],
		default: 'getAll',
	},
];

export const cameraFields: INodeProperties[] = [
	{
		displayName: 'Camera ID',
		name: 'cameraId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'cam_…',
		displayOptions: { show: { resource: ['camera'], operation: ['get'] } },
	},
	...returnAllAndLimit({ resource: ['camera'], operation: ['getAll'] }),
];

// ---------------------------------------------------------------- Form answer

export const formAnswerOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['formAnswer'] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get a form answer',
				description: 'Get one answer sent with a form tool',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many form answers',
				description: 'List answers sent with your form tools, newest first',
			},
		],
		default: 'getAll',
	},
];

export const formAnswerFields: INodeProperties[] = [
	{
		displayName: 'Form Answer ID',
		name: 'runId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'run_…',
		displayOptions: { show: { resource: ['formAnswer'], operation: ['get'] } },
	},
	...returnAllAndLimit({ resource: ['formAnswer'], operation: ['getAll'] }),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['formAnswer'], operation: ['getAll'] } },
		options: [
			...sinceUntil,
			{
				displayName: 'Tool ID',
				name: 'toolId',
				type: 'string',
				default: '',
				placeholder: 'tool_…',
				description: 'Only the answers of this form tool',
			},
		],
	},
];

// ---------------------------------------------------------------- Message

export const messageOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['message'] } },
		options: [
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many messages',
				description: "Get a ring's chat, oldest first",
			},
			{
				name: 'Send',
				value: 'send',
				action: 'Send a message',
				description:
					"Reply in a ring's chat as your household (needs a plan with special permissions and a key with rings:reply)",
			},
		],
		default: 'getAll',
	},
];

export const messageFields: INodeProperties[] = [
	{
		displayName: 'Ring ID',
		name: 'ringId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'ring_…',
		description: 'The ring whose chat to use',
		displayOptions: { show: { resource: ['message'] } },
	},
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 3 },
		required: true,
		default: '',
		description: 'What the visitor reads (up to 2000 characters)',
		displayOptions: { show: { resource: ['message'], operation: ['send'] } },
	},
	...returnAllAndLimit({ resource: ['message'], operation: ['getAll'] }),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['message'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'From',
				name: 'from',
				type: 'options',
				default: 'visitor',
				options: [
					{ name: 'Visitor', value: 'visitor' },
					{ name: 'Household', value: 'household' },
				],
				description: 'Only messages written by them',
			},
		],
	},
];

// ---------------------------------------------------------------- Order

export const orderOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['order'] } },
		options: [
			{ name: 'Get', value: 'get', action: 'Get an order', description: 'Get one order' },
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many orders',
				description: 'List orders placed with your order tools, newest first',
			},
		],
		default: 'getAll',
	},
];

export const orderFields: INodeProperties[] = [
	{
		displayName: 'Order ID',
		name: 'orderId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'run_…',
		displayOptions: { show: { resource: ['order'], operation: ['get'] } },
	},
	...returnAllAndLimit({ resource: ['order'], operation: ['getAll'] }),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['order'], operation: ['getAll'] } },
		options: [
			...sinceUntil,
			{
				displayName: 'Tool ID',
				name: 'toolId',
				type: 'string',
				default: '',
				placeholder: 'tool_…',
				description: 'Only the orders of this order tool',
			},
		],
	},
];

// ---------------------------------------------------------------- QR

export const qrOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['qr'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				action: 'Create a QR',
				description: 'Create a QR that visitors scan to ring you (every plan, Free included)',
			},
			{ name: 'Delete', value: 'delete', action: 'Delete a QR', description: 'Delete a QR' },
			{ name: 'Get', value: 'get', action: 'Get a QR', description: 'Get a QR' },
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many QR codes',
				description: 'List the QRs of the account',
			},
			{
				name: 'Get Poster Link',
				value: 'getPoster',
				action: 'Get a QR poster link',
				description: "Get a link to print the QR's poster (valid 14 days) and its ring link",
			},
			{ name: 'Update', value: 'update', action: 'Update a QR', description: 'Change a QR' },
		],
		default: 'create',
	},
];

export const qrFields: INodeProperties[] = [
	{
		displayName: 'Name',
		name: 'name',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'Front door',
		description: 'What visitors see, e.g. "Front door" or "Room 101" (2–50 characters)',
		displayOptions: { show: { resource: ['qr'], operation: ['create'] } },
	},
	{
		displayName: 'Type',
		name: 'type',
		type: 'options',
		default: 'house',
		options: QR_TYPES,
		description: 'What kind of place or thing the QR is for',
		displayOptions: { show: { resource: ['qr'], operation: ['create'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['qr'], operation: ['create'] } },
		options: qrSettingFields,
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show: { resource: ['qr'], operation: ['create'] } },
		options: [
			{
				displayName: 'Add Print Link',
				name: 'addPrintLink',
				type: 'boolean',
				default: true,
				description: "Whether to add the poster's print link (valid 14 days) to the output",
			},
			{
				displayName: 'Idempotency Key',
				name: 'idempotencyKey',
				type: 'string',
				default: '',
				description:
					'Makes the call safe to retry for 24 hours: the same key gets the first answer again. A new key is used when empty.',
			},
		],
	},
	qrLocator({ resource: ['qr'], operation: ['delete', 'get', 'getPoster', 'update'] }),
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['qr'], operation: ['update'] } },
		options: [
			...qrSettingFields,
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'What visitors see (2–50 characters)',
			},
			{
				displayName: 'Type',
				name: 'type',
				type: 'options',
				default: 'house',
				options: QR_TYPES,
			},
		],
	},
	...returnAllAndLimit({ resource: ['qr'], operation: ['getAll'] }),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['qr'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Place ID',
				name: 'groupId',
				type: 'string',
				default: '',
				placeholder: 'grp_…',
				description: 'Only the QRs of this place',
			},
			{
				displayName: 'Type',
				name: 'type',
				type: 'options',
				default: 'house',
				options: QR_TYPES,
				description: 'Only QRs of this type',
			},
		],
	},
];

// ---------------------------------------------------------------- Access (who may ring a private QR)

export const accessOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['access'] } },
		options: [
			{
				name: 'Add',
				value: 'add',
				action: 'Let a phone email or code ring a private QR',
				description: 'Add a phone, an email or a code to the QR\'s access list (a guest at check-in)',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many access entries',
				description: 'List who may ring the QR (values masked)',
			},
			{
				name: 'Remove',
				value: 'remove',
				action: 'Remove an access entry',
				description: 'The phone, email or code may no longer ring (a check-out)',
			},
			{
				name: 'Update',
				value: 'update',
				action: 'Update an access entry',
				description: "Change an entry's label or expiry",
			},
		],
		default: 'add',
	},
];

export const accessFields: INodeProperties[] = [
	qrLocator({ resource: ['access'], operation: ['add', 'getAll', 'remove', 'update'] }),
	{
		displayName: 'Type',
		name: 'accessType',
		type: 'options',
		default: 'email',
		options: [
			{ name: 'Code', value: 'code' },
			{ name: 'Email', value: 'email' },
			{ name: 'Phone', value: 'phone' },
		],
		description:
			'What lets the visitor in. A signed-in account with a listed phone or email rings at once; anybody else proves it with a one-time code.',
		displayOptions: { show: { resource: ['access'], operation: ['add'] } },
	},
	{
		displayName: 'Value',
		name: 'value',
		type: 'string',
		default: '',
		placeholder: 'guest@example.com',
		description:
			'The email, the phone in international form (+1…) or the code (4–16 letters or digits). Leave it empty for a code to have one generated; it is answered once.',
		displayOptions: { show: { resource: ['access'], operation: ['add'] } },
	},
	{
		displayName: 'Entry ID',
		name: 'entryId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'acc_…',
		displayOptions: { show: { resource: ['access'], operation: ['remove', 'update'] } },
	},
	{
		displayName: 'Additional Fields',
		name: 'accessFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: { show: { resource: ['access'], operation: ['add', 'update'] } },
		options: [
			{
				displayName: 'Expires At',
				name: 'expiresAt',
				type: 'dateTime',
				default: '',
				description: 'When the entry stops letting anybody in (a check-out)',
			},
			{
				displayName: 'Label',
				name: 'label',
				type: 'string',
				default: '',
				placeholder: 'Room 204',
				description: 'Who it is for (up to 60 characters)',
			},
		],
	},
];

// ---------------------------------------------------------------- Ring

export const RING_STATES: INodePropertyOptions[] = [
	{ name: 'Answered', value: 'answered' },
	{ name: 'Failed', value: 'failed' },
	{ name: 'Missed', value: 'missed' },
	{ name: 'Open', value: 'open' },
	{ name: 'Refused', value: 'refused' },
];

export const ringOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['ring'] } },
		options: [
			{ name: 'Get', value: 'get', action: 'Get a ring', description: 'Get one ring (visit)' },
			{
				name: 'Get Many',
				value: 'getAll',
				action: 'Get many rings',
				description: 'List rings, newest first',
			},
		],
		default: 'getAll',
	},
];

export const ringFields: INodeProperties[] = [
	{
		displayName: 'Ring ID',
		name: 'ringId',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'ring_…',
		displayOptions: { show: { resource: ['ring'], operation: ['get'] } },
	},
	...returnAllAndLimit({ resource: ['ring'], operation: ['getAll'] }),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: { show: { resource: ['ring'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'QR Name or ID',
				name: 'qrId',
				type: 'options',
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
				default: '',
				typeOptions: { loadOptionsMethod: 'getQrs' },
			},
			...sinceUntil,
			{
				displayName: 'State',
				name: 'state',
				type: 'options',
				default: 'missed',
				options: RING_STATES,
				description: 'Only rings in this state',
			},
		],
	},
];
