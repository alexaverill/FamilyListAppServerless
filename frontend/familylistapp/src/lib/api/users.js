import { genericApiCall } from './base.js';

export async function CreateUser() {
	// original was empty
}

export async function GetUsers() {
	return await genericApiCall('/get-users', 'GET', null);
}
