<script>
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import ListItem from '$lib/components/ListItem.svelte';
	import { GetList } from '$lib/api/listItems';
	import { GetEvent } from '$lib/api/events';
	import { requireAuth } from '$lib/auth';
	import { isEventDayOrPast } from '$lib/date';
	import { user } from '$lib/stores/user';

	let items = $state([]);
	let event = $state(null);
	let isLoading = $state(true);

	let id = $derived(page.params.id);
	let userid = $derived(page.params.userid);
	let username = $derived(page.url.searchParams.get('username') ?? '');
	let eventName = $derived(event?.name ?? page.url.searchParams.get('name') ?? '');
	let eventDate = $derived(event?.date ?? page.url.searchParams.get('date') ?? '');
	let isOwner = $derived($user?.userId === userid);
	let revealGiver = $derived(isEventDayOrPast(eventDate));

	onMount(async () => {
		const session = await requireAuth();
		if (!session) {
			await goto('/login');
			return;
		}
		const eventData = await GetEvent(id);
		if (eventData?.[0]) event = eventData[0];
		await loadList();
	});

	async function loadList() {
		isLoading = true;
		const data = await GetList(id, userid);
		if (data) {
			items = data;
		}
		isLoading = false;
	}
</script>

<svelte:head>
	<title>{username ? `${username}'s Wishlist` : 'Wishlist'} - Family List App</title>
</svelte:head>

<div class="container innerContent">
	<div class="row">
		<a href={`/event/${id}`} class="backlink"> &lsaquo;&lsaquo; Return to {eventName}</a>
	</div>
	<div class="col header-column">
		<div class="row headerText"><h1>{username}'s Wishlist</h1></div>
	</div>

	{#if isLoading}
		<span class="spinner-border" role="status" aria-hidden="true"></span>
	{:else}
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
				showClaimInfo={!isOwner || revealGiver}
				canClaim={!isOwner}
			/>
		{/each}
	{/if}
</div>
