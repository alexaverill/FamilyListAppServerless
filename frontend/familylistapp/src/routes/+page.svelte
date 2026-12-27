<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import EventCard from '$lib/components/EventCard.svelte';
	import { GetEventsByUser } from '$lib/api/events';
	import { requireAuth } from '$lib/auth';

	let events = $state([]);
	let isLoading = $state(true);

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
		if (data) {
			data.sort((first, second) => new Date(first.date) - new Date(second.date));
			events = data;
		}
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
{:else}
	<div class="row">
		{#each events as event (event.eventId)}
			<EventCard
				title={event.name}
				date={event.date}
				url={'/event/' + event.eventId}
				image={`event_images/${event.imageId ? event.imageId.toString() : '1'}.jpg`}
			/>
		{/each}
	</div>
{/if}
