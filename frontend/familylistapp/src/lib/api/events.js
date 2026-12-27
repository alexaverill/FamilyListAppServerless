import { genericApiCall, EventsByUser } from './base.js';

export async function GetEvents() {
	return await genericApiCall('/get-events', 'GET', null);
}

export async function GetEventsByUser() {
	return await EventsByUser();
}

export async function CreateEvent(eventObject) {
	return await genericApiCall('/create-events', 'POST', eventObject);
}

export async function UpdateEvent(eventObject) {
	return await genericApiCall('/update-event', 'POST', eventObject);
}

export async function GetEvent(eventId) {
	return await genericApiCall(`/get-event/${eventId}`, 'GET', null);
}
