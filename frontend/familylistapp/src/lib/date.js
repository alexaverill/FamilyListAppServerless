/** Parse an event date ('YYYY-MM-DD' or Date/ISO string) as a local calendar date. */
export function parseEventDate(eventDate) {
	if (!eventDate) return null;
	if (typeof eventDate === 'string') {
		const match = eventDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
		if (match) {
			return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
		}
	}
	const date = new Date(eventDate);
	if (Number.isNaN(date.getTime())) return null;
	date.setHours(0, 0, 0, 0);
	return date;
}

/** True when today is on or after the event day. */
export function isEventDayOrPast(eventDate) {
	const eventDay = parseEventDate(eventDate);
	if (!eventDay) return false;
	const today = new Date();
	today.setHours(0, 0, 0, 0);
	return eventDay <= today;
}
