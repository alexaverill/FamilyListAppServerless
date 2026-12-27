<script>
	import { user } from '$lib/stores/user';
	import { ClaimItem, UnClaimItem } from '$lib/api/listItems';
	import LoadingButton from './LoadingButton.svelte';

	let {
		id,
		name = '',
		url = '',
		cost = '',
		comments = '',
		itemClaimed = undefined,
		editable = false,
		eventId,
		/** Show who claimed an item on the owner's editable list (only on/after the event date). */
		revealGiver = false,
		/** Allow claiming / unclaiming items (false when the viewer owns the list). */
		canClaim = true,
		/** Suppress claim details entirely (e.g. owner viewing their list before the event date). */
		showClaimInfo = true,
		onEdit,
		onDelete
	} = $props();

	let isLoading = $state(false);
	let claimed = $state();

	$effect(() => {
		claimed = itemClaimed;
	});

	async function handleClaim() {
		isLoading = true;
		const eventObject = {
			eventId,
			username: $user?.username,
			userId: $user?.userId,
			itemId: id
		};
		const data = await ClaimItem(eventObject);
		if (data) {
			claimed = data.claimed;
		}
		isLoading = false;
	}

	async function handleUnclaim() {
		isLoading = true;
		const eventObject = {
			eventId,
			username: $user?.username,
			userId: $user?.userId,
			itemId: id
		};
		const data = await UnClaimItem(eventObject);
		if (data) {
			claimed = undefined;
		}
		isLoading = false;
	}

	let isMine = $derived(claimed?.userId && $user?.userId && claimed.userId == $user.userId);
	let displayClaim = $derived(
		showClaimInfo && Boolean(claimed) && (!editable || revealGiver)
	);
	let claimedText = $derived(
		displayClaim ? (isMine ? 'Claimed by: You' : `Claimed by: ${claimed.username}`) : ''
	);
	let bgClass = $derived(
		!editable && displayClaim ? (isMine ? 'listRowclaimed' : 'listRowClaimedOthers') : ''
	);
</script>

<div class={`row listrow ${bgClass}`}>
	<div class="col-8 col-md-4 col-lg-3">
		<a href={url} target="_blank" rel="noreferrer">{name}</a>
	</div>
	<div class="col-4 col-md-2 col-lg-1">
		<strong>${cost}</strong>
	</div>
	<div class="col-12 col-md-6 col-lg-5">
		{comments ?? ''}
	</div>
	<div class="col">
		{claimedText}
		{#if !revealGiver}
		{#if editable}
			<button class="btn btn-outline-primary claimBtn" type="button" onclick={onEdit}>Edit</button>
		{:else if canClaim && (claimed === null || claimed === undefined)}
			<LoadingButton isloading={isLoading} className="claimBtn" onclick={handleClaim}>
				{isLoading ? 'Claiming' : 'Claim'}
			</LoadingButton>
		{:else if canClaim && displayClaim && isMine}
			<LoadingButton isloading={isLoading} variant="outline-primary" className="unclaimBtn" onclick={handleUnclaim}>
				Unclaim
			</LoadingButton>
		{/if}
		{/if}
	</div>
	{#if editable && !revealGiver}
		<div class="col">
			<button class="btn btn-outline-danger" type="button" onclick={() => onDelete?.(id)}>Delete</button>
		</div>
	{/if}
</div>
