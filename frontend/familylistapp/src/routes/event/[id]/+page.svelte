<script>
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { GetEvent } from '$lib/api/events';
	import { requireAuth } from '$lib/auth';
	import { user } from '$lib/stores/user';

	let event = $state(null);
	let date = $state();
	let isLoading = $state(true);

	let id = $derived(page.params.id);
	let hasList = $derived((event?.recieving ?? []).some((r) => r.userId === $user?.userId));
	let btnText = $derived(hasList ? 'Edit Your List' : 'Create Your List');

	onMount(async () => {
		const session = await requireAuth();
		if (!session) {
			await goto('/login');
			return;
		}
		await loadEvent(id);
	});

	async function loadEvent(eventId) {
		isLoading = true;
		const data = await GetEvent(eventId);
		if (data && data[0]) {
			event = data[0];
			date = new Date(data[0].date.replace(/-/g, '/'));
		}
		isLoading = false;
	}
</script>

<svelte:head>
	<title>{event?.name ?? 'Event'} - Family List App</title>
</svelte:head>

{#if isLoading}
	<span class="spinner-border" role="status" aria-hidden="true"></span>
{:else if event}
	<div class="row">
		<a href="/" class="backlink"> &lsaquo;&lsaquo; Return to All Events</a>
	</div>
	<div class="header-column">
		<div class="headerText">
			<h2>{event.name}</h2>
		</div>
		<div class="header-date">{date?.toDateString()}</div>
		{#if hasList}
			<div class="row headerRow">
				<div class="col-sm-10 headerCol">
					<a
						href={`/event/${id}/create?name=${encodeURIComponent(event.name)}&date=${encodeURIComponent(event.date)}&username=${encodeURIComponent($user?.username ?? '')}`}
						class="header-btn btn btn-primary fullWidthBtn"
						>{btnText}</a
					>
				</div>
			</div>
		{/if}
	</div>

	{#each event.recieving ?? [] as recieveUser (recieveUser.userId)}
		{#if recieveUser.hasItems}
			<div class="row listRow">
				<div class="col-sm-4 col-md-10 col-lg-10"><div class="userName">{recieveUser.username}</div></div>
				<div class="col">
					{#if recieveUser.userId === $user?.userId}
						<a
							href={`/event/${id}/create?name=${encodeURIComponent(event.name)}&username=${encodeURIComponent(recieveUser.username ?? '')}`}
							class="btn btn-outline-primary fullWidthBtn claimBtn">Edit Your List</a
						>
					{:else}
						<a
							href={`/event/${id}/${recieveUser.userId}?name=${encodeURIComponent(event.name)}&date=${encodeURIComponent(event.date)}&username=${encodeURIComponent(recieveUser.username ?? '')}`}
							class="btn btn-primary fullWidthBtn fullWidth">View List</a
						>
					{/if}
				</div>
			</div>
		{/if}
	{/each}
{/if}
