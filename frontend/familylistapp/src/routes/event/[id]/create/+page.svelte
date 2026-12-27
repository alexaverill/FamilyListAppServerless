<script>
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import CreateListItem from '$lib/components/CreateListItem.svelte';
	import LoadingButton from '$lib/components/LoadingButton.svelte';
	import { DeleteItem, GetList } from '$lib/api/listItems';
	import { GetEvent } from '$lib/api/events';
	import { PublishList, ShareWishlist } from '$lib/api/base';
	import { requireAuth } from '$lib/auth';
	import { isEventDayOrPast, parseEventDate } from '$lib/date';
	import { user } from '$lib/stores/user';

	let items = $state([]);
	let event = $state(null);
	let loading = $state(false);
	let listLoading = $state(false);
	let dialogEl = $state(null);

	let id = $derived(page.params.id);
	let eventName = $derived(event?.name ?? page.url.searchParams.get('name') ?? '');
	let eventDate = $derived(event?.date ?? page.url.searchParams.get('date') ?? '');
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
		listLoading = true;
		const data = await GetList(id, $user?.userId);
		items = (data ?? []).map((item) => ({ ...item, editing: false, key: item.itemId }));
		listLoading = false;
	}

	function confirmPublish() {
		dialogEl?.showModal();
	}
	function cancel() {
		dialogEl?.close();
	}
	async function publish() {
		dialogEl?.close();
		loading = true;
		await PublishList({ eventId: id, userId: $user.userId });
		await ShareWishlist({ eventId: id, username: $user.username, name: eventName });
		loading = false;
	}

	function handleAdd() {
		items = [
			...items,
			{
				key: `new-${Date.now()}-${Math.random()}`,
				itemId: undefined,
				name: '',
				cost: '',
				url: '',
				comments: '',
				editing: true
			}
		];
	}

	async function handleDeleted({ itemId, key }) {
		if (itemId) {
			await DeleteItem({ itemId, eventId: id });
			items = items.filter((item) => item.itemId !== itemId);
		} else {
			items = items.filter((item) => item.key !== key);
		}
	}

	function handleSaved({ itemId, key }) {
		items = items.map((it) => (it.key === key ? { ...it, itemId } : it));
	}
</script>

<svelte:head>
	<title>Create List - Family List App</title>
</svelte:head>

<dialog bind:this={dialogEl} class="warningDialog">
	<div class="dialogContent">
		<p>Are you sure you are ready to publish? This will send everyone an email.</p>
		<div class="dialogButtonRow">
			<button class="dangerBtn" type="button" onclick={publish}>Yes</button>
			<button class="btn btn-primary" type="button" onclick={cancel}>No</button>
		</div>
	</div>
</dialog>

<div class="row">
	<a href={`/event/${id}`} class="backlink"> &lsaquo;&lsaquo; Return to {eventName}</a>
</div>

<div class="header-column">
	<div class="row headerText">
		<h1>Create Your Wishlist for {eventName}</h1>
	</div>
	{#if eventDate}
		<div class="header-date">{parseEventDate(eventDate)?.toDateString()}</div>
	{/if}
	{#if revealGiver}
		<p class="giverNote">Here's who gave you each gift:</p>
	{/if}
	<div class="row headerRow">
		<div class="col-sm-10 headerCol">
			<LoadingButton isloading={loading} onclick={confirmPublish} className="fullWidthBtn">
				Publish and Share
			</LoadingButton>
		</div>
	</div>
</div>

{#if listLoading}
	<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
{:else}
	<div class="item-row">
		{#each items as item (item.key ?? item.itemId)}
			<CreateListItem
				key={item.key}
				itemId={item.itemId}
				eventId={id}
				name={item.name}
				cost={item.cost}
				url={item.url}
				comments={item.comments}
				itemClaimed={item.claimed}
				editing={item.editing}
				{revealGiver}
				onDelete={handleDeleted}
				onSaved={handleSaved}
			/>
		{/each}
	</div>
{/if}
<hr />
<button class="btn btn-primary" type="button" onclick={handleAdd}>Add A New Item</button>
