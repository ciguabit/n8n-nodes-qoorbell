import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

/**
 * A Qoorbell secret key (qb_live_… for a linked account, qb_test_… for the
 * sandbox), created at dev.qoorbell.com → Keys. n8n has no fixed OAuth
 * redirect (every instance has its own address), so the node uses keys.
 */
export class QoorbellApi implements ICredentialType {
	name = 'qoorbellApi';

	displayName = 'Qoorbell API';

	icon: Icon = { light: 'file:../icons/qoorbell.svg', dark: 'file:../icons/qoorbell.dark.svg' };

	documentationUrl = 'https://dev.qoorbell.com/docs/authentication/';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'A secret key from dev.qoorbell.com → Keys: qb_live_… acts on your linked Qoorbell account, qb_test_… on your sandbox',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
				'Qoorbell-Version': '2026-12-11',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.qoorbell.com/v1',
			url: '/account',
			method: 'GET',
		},
	};
}
