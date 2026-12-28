<script>
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { GetEvent } from '$lib/api/events';
	import { GetList } from '$lib/api/listItems';
	import ListItem from '$lib/components/ListItem.svelte';
	import { requireAuth } from '$lib/auth';
	import { isEventDayOrPast } from '$lib/date';
	import { user } from '$lib/stores/user';

	let event = $state(null);
	let date = $state();
	let items = $state([]);
	let isLoading = $state(true);

	let id = $derived(page.params.id);
	let hasList = $derived((event?.recieving ?? []).some((r) => r.userId === $user?.userId));
	let singleRecipient = $derived(
		(event?.recieving ?? []).length === 1 ? event.recieving[0] : null
	);
	let isSingleRecipientOwner = $derived(singleRecipient?.userId === $user?.userId);
	let revealGiver = $derived(isEventDayOrPast(event?.date));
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
			if (data[0].recieving?.length === 1 && data[0].recieving[0].hasItems) {
				items = (await GetList(eventId, data[0].recieving[0].userId)) ?? [];
			}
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
					{:else if !singleRecipient}
						<a
							href={`/event/${id}/${recieveUser.userId}?name=${encodeURIComponent(event.name)}&date=${encodeURIComponent(event.date)}&username=${encodeURIComponent(recieveUser.username ?? '')}`}
							class="btn btn-primary fullWidthBtn fullWidth">View List</a
						>
					{/if}
				</div>
			</div>
			{#if singleRecipient && recieveUser.userId === singleRecipient.userId}
				{#each items as item (item.itemId)}
					<ListItem
						id={item.itemId}
						name={item.name}
						cost={item.cost}
						url={item.url}
						comments={item.comments}
						itemClaimed={item.claimed}
						eventId={id}
						revealGiver={revealGiver}
						showClaimInfo={!isSingleRecipientOwner || revealGiver}
						canClaim={!isSingleRecipientOwner}
					/>
				{/each}
			{/if}
		{/if}
	{/each}
{/if}
