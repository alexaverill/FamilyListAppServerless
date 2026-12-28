<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import EventCard from '$lib/components/EventCard.svelte';
	import { GetEventsByUser } from '$lib/api/events';
	import { requireAuth } from '$lib/auth';
	import { parseEventDate } from '$lib/date';

	let events = $state([]);
	let isLoading = $state(true);
	let visibleEvents = $derived(
		events
			.filter((event) => isUpcomingOrRecent(event.date))
			.sort((first, second) => parseEventDate(first.date) - parseEventDate(second.date))
	);

	function isUpcomingOrRecent(eventDate) {
		const eventDay = parseEventDate(eventDate);
		if (!eventDay) return false;

		const cutoff = new Date();
		cutoff.setHours(0, 0, 0, 0);
		cutoff.setDate(cutoff.getDate() - 30);
		return eventDay >= cutoff;
	}

	onMount(async () => {
		const session = await requireAuth();
		if (!session) {
			await goto('/login');
			return;
		}
		await loadEvents();
	});

	async function loadEvents() {
		isLoading = true;
		const data = await GetEventsByUser();
		if (Array.isArray(data)) events = data;
		isLoading = false;
	}
</script>

<svelte:head>
	<title>Events - Family List App</title>
</svelte:head>

<div class="homeHeader">
	<div class="headerText">
		<h2>Events</h2>
	</div>
</div>

{#if isLoading}
	<span class="spinner-border" role="status" aria-hidden="true"></span>
{:else if visibleEvents.length}
	<div class="row">
		{#each visibleEvents as event (event.eventId)}
			<EventCard
				title={event.name}
				date={event.date}
				url={'/event/' + event.eventId}
				image={`event_images/${event.imageId ? event.imageId.toString() : '1'}.jpg`}
			/>
		{/each}
	</div>
{:else}
	<p>No upcoming events or events from the past 30 days.</p>
{/if}
