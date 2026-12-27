import { browser } from '$app/environment';
import { Amplify } from 'aws-amplify';
import { env } from '$env/dynamic/public';

let configured = false;

export function configureAmplify() {
	if (!browser || configured) return;
	const userPoolId = env.PUBLIC_USERPOOL_ID;
	const userPoolClientId = env.PUBLIC_POOL_CLIENT_ID;
	if (!userPoolId || !userPoolClientId) {
		console.warn('Missing PUBLIC_USERPOOL_ID or PUBLIC_POOL_CLIENT_ID');
	}
	Amplify.configure({
		Auth: {
			Cognito: {
				userPoolClientId: userPoolClientId ?? '',
				userPoolId: userPoolId ?? ''
			}
		}
	});
	configured = true;
}

// Configure as soon as the module is loaded in the browser so route
// components' onMount auth checks never run before Amplify is ready.
configureAmplify();
