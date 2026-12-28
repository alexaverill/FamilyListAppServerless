<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { GetEventsByUser } from '$lib/api/events';
	import { GetList } from '$lib/api/listItems';
	import { requireAuth } from '$lib/auth';
	import { user } from '$lib/stores/user';
	import { parseEventDate } from '$lib/date';

	let pastLists = $state([]);
	let isLoading = $state(true);
	let loadError = $state(false);

	onMount(async () => {
		const session = await requireAuth();
		if (!session) {
			await goto('/login');
			return;
		}
		await loadPastLists();
	});

	async function loadPastLists() {
		isLoading = true;
		loadError = false;
		try {
			const events = await GetEventsByUser();
			if (!Array.isArray(events)) {
				loadError = true;
				return;
			}

			const today = new Date();
			today.setHours(0, 0, 0, 0);
			const eligibleEvents = events.filter((event) => {
				const eventDate = parseEventDate(event.date);
				return (
					eventDate &&
					eventDate <= today &&
					(event.recieving ?? []).some((recipient) => recipient.userId === $user?.userId)
				);
			});

			const results = await Promise.all(
				eligibleEvents.map(async (event) => {
					const items = await GetList(event.eventId, $user?.userId);
					return Array.isArray(items) && items.length ? { event, items } : null;
				})
			);

			pastLists = results
				.filter(Boolean)
				.sort((first, second) => parseEventDate(second.event.date) - parseEventDate(first.event.date));
		} catch {
			loadError = true;
		} finally {
			isLoading = false;
		}
	}

	function formatDate(dateValue) {
		return parseEventDate(dateValue)?.toLocaleDateString() ?? '';
	}
</script>

<svelte:head>
	<title>Past Lists - Family List App</title>
</svelte:head>

<div class="homeHeader">
	<div class="headerText">
		<h2>Past Lists</h2>
	</div>
</div>

{#if isLoading}
	<span class="spinner-border" role="status" aria-label="Loading past lists"></span>
{:else if loadError}
	<div class="alert alert-danger" role="alert">Could not load your past lists. Please try again later.</div>
{:else if pastLists.length === 0}
	<p>You don't have any saved lists for past events yet.</p>
{:else}
	{#each pastLists as pastList (pastList.event.eventId)}
		<section class="card mb-4">
			<div class="card-header d-flex justify-content-between align-items-center gap-3 flex-wrap">
				<h3 class="h5 mb-0">{pastList.event.name}</h3>
				<time datetime={parseEventDate(pastList.event.date)?.toISOString()}>
					{formatDate(pastList.event.date)}
				</time>
			</div>
			<ul class="list-group list-group-flush">
				{#each pastList.items as item (item.itemId)}
					<li class="list-group-item">
						<div class="d-flex justify-content-between gap-3">
							{#if item.url}
								<a href={item.url} target="_blank" rel="noreferrer">{item.name}</a>
							{:else}
							<strong>{item.name}</strong>
							{/if}
							<span class="text-muted text-end">
								{#if item.claimed?.username}
									Claimed by: {item.claimed.username}
								{:else}
									Not claimed
								{/if}
							</span>
						</div>
						{#if item.comments}<p class="mb-0 mt-2">{item.comments}</p>{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/each}
{/if}
