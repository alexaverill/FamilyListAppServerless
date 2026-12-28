import { genericApiCall, publicApiCall } from './base.js';

export async function GetRegistries() {
	return await genericApiCall('/registries', 'GET', null);
}

export async function CreateRegistry(registry) {
	return await genericApiCall('/registries', 'POST', registry);
}

export async function RequestRegistryCode(registryId, email) {
	return await publicApiCall(`/registry/${registryId}/request-code`, 'POST', { email });
}

export async function VerifyRegistryCode(registryId, email, code) {
	return await publicApiCall(`/registry/${registryId}/verify-code`, 'POST', { email, code });
}

export async function GetPublicRegistry(registryId, accessToken) {
	return await publicApiCall(`/registry/${registryId}/list`, 'GET', null, {
		'X-Registry-Session': accessToken
	});
}

export async function ClaimRegistryItem(registryId, itemId, accessToken) {
	return await publicApiCall(`/registry/${registryId}/claim`, 'POST', { itemId }, {
		'X-Registry-Session': accessToken
	});
}

export async function UnclaimRegistryItem(registryId, itemId, accessToken) {
	return await publicApiCall(`/registry/${registryId}/claim`, 'DELETE', { itemId }, {
		'X-Registry-Session': accessToken
	});
}
