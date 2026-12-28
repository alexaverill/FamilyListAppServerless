import { fetchAuthSession } from 'aws-amplify/auth';
import { env } from '$env/dynamic/public';

const API_URL = (env.PUBLIC_API_URL ?? '').replace(/\/+$/, '');

if (!API_URL) {
	console.warn('PUBLIC_API_URL is not set; API calls will fail.');
} else {
	try {
		const parsed = new URL(API_URL);
		if (parsed.hostname.includes('.execute-api.') && parsed.pathname === '/') {
			console.warn(
				'PUBLIC_API_URL is missing the API Gateway stage (e.g. /familylistapp_gateway_stage).'
			);
		}
	} catch {
		// relative/other URL formats are fine
	}
}

async function getToken() {
	const session = await fetchAuthSession();
	return session.tokens?.accessToken?.toString();
}

export async function publicApiCall(url, method, data, headers = {}) {
	const options = {
		method,
		headers: { 'Content-Type': 'application/json', ...headers },
		mode: 'cors'
	};
	if (method !== 'GET' && data !== undefined && data !== null) {
		options.body = JSON.stringify(data);
	}
	try {
		const response = await fetch(API_URL + url, options);
		const result = await response.json();
		if (!response.ok && !result?.error) {
			return { error: 'The request could not be completed.' };
		}
		return result;
	} catch (err) {
		console.log(err?.message ?? err);
		return { error: 'Unable to reach the server.' };
	}
}

export async function genericApiCall(url, method, data) {
	const token = await getToken();
	const requestUrl = API_URL + url;
	const options = {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			'Content-Type': 'application/json'
		},
		mode: 'cors'
	};
	if (method !== 'GET' && data !== undefined && data !== null) {
		options.body = JSON.stringify(data);
	}
	try {
		const response = await fetch(requestUrl, options);
		if (!response.ok) {
			// keep behavior loose like original; try parse anyway
		}
		return await response.json();
	} catch (err) {
		console.log(err?.message ?? err);
		return undefined;
	}
}

export async function EventsByUser() {
	const session = await fetchAuthSession();
	const userId = session.userSub;
	const token = session.tokens?.accessToken?.toString();
	const url = `/get-events/${userId}`;
	const requestUrl = API_URL + url;
	try {
		const response = await fetch(requestUrl, {
			method: 'GET',
			headers: {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/json'
			},
			mode: 'cors'
		});
		const data = await response.json();
		console.log(data);
		return data;
	} catch (err) {
		console.log(err?.message ?? err);
		return undefined;
	}
}

export async function ShareWishlist(eventObj) {
	return await genericApiCall('/share-wishlist', 'POST', eventObj);
}

export async function PublishList(eventObj) {
	return await genericApiCall('/publish-list', 'POST', eventObj);
}
