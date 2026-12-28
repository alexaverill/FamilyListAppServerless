import { genericApiCall, publicApiCall } from './base.js';

export async function GetRegistries() {
	return await genericApiCall('/registries', 'GET', null);
}

export async function CreateRegistry(registry) {
	return await genericApiCall('/registries', 'POST', registry);
}

export async function GetRegistry(registryId) {
	return await genericApiCall(`/registries/${registryId}`, 'GET', null);
}

export async function UpdateRegistry(registryId, registry) {
	return await genericApiCall(`/registries/${registryId}`, 'PUT', registry);
}

export async function SaveRegistryItem(registryId, item) {
	return await genericApiCall(`/registries/${registryId}/items`, 'POST', item);
}

export async function DeleteRegistryItem(registryId, itemId) {
	return await genericApiCall(`/registries/${registryId}/items/${itemId}`, 'DELETE', null);
}

export async function InviteRegistryEmails(registryId, emails) {
	return await genericApiCall(`/registries/${registryId}/invitations`, 'POST', { emails });
}

export async function RemoveRegistryInvite(registryId, email) {
	return await genericApiCall(`/registries/${registryId}/invitations`, 'DELETE', { email });
}

export async function AddRegistryEditors(registryId, userIds) {
	return await genericApiCall(`/registries/${registryId}/editors`, 'POST', { userIds });
}

export async function RemoveRegistryEditor(registryId, userId) {
	return await genericApiCall(`/registries/${registryId}/editors`, 'DELETE', { userId });
}

export async function AcceptRegistryInvite(registryId, token) {
	return await publicApiCall(`/registry/${registryId}/accept-invite`, 'POST', { token });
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
