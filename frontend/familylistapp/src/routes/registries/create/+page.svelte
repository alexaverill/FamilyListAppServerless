<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { CreateRegistry } from '$lib/api/registries';
	import { requireAuth } from '$lib/auth';

	let title = $state('');
	let inviteEmails = $state('');
	let items = $state([{ name: '', cost: '', url: '', comments: '' }]);
	let isLoading = $state(false);
	let error = $state('');
	let createdRegistry = $state(null);

	onMount(async () => {
		if (!(await requireAuth())) await goto('/login');
	});

	function addItem() {
		items = [...items, { name: '', cost: '', url: '', comments: '' }];
	}

	function removeItem(index) {
		if (items.length > 1) items = items.filter((_, itemIndex) => itemIndex !== index);
	}

	async function createRegistry(event) {
		event.preventDefault();
		isLoading = true;
		error = '';
		const parsedEmails = inviteEmails.split(/[\n,;]/).map((value) => value.trim()).filter(Boolean);
		const result = await CreateRegistry({
			title,
			items: items.filter((item) => item.name.trim()),
			inviteEmails: parsedEmails
		});
		if (result?.error) {
			error = result.error;
		} else if (result?.registryId) {
			createdRegistry = result;
		} else {
			error = 'Unable to create the registry. Please try again.';
		}
		isLoading = false;
	}
</script>

<svelte:head>
	<title>Create Registry - Family List App</title>
</svelte:head>

<div class="row">
	<a href="/registries" class="backlink">&lsaquo;&lsaquo; Return to My Registries</a>
</div>

{#if createdRegistry}
	<section class="header-column">
		<h1 class="headerText">Registry created</h1>
		<p>
			{createdRegistry.invitedCount} invitation email(s) sent.
			{#if createdRegistry.failedInviteCount}
				{createdRegistry.failedInviteCount} could not be sent; you can share the link below directly.
			{/if}
		</p>
		<div class="mb-3">
			<label class="form-label" for="share-link">Share link</label>
			<input id="share-link" class="form-control" value={createdRegistry.shareUrl} readonly />
		</div>
		<a class="btn btn-primary" href="/registries">Done</a>
	</section>
{:else}
	<section class="header-column">
		<h1 class="headerText">Create a Registry</h1>
		<p>Create a public wishlist and invite people by email. Visitors verify their email before they can view and claim items. They may claim multiple items.</p>
	</section>
	<form onsubmit={createRegistry}>
		<div class="mb-4 col-lg-8">
			<label class="form-label" for="registry-title">Registry name</label>
			<input id="registry-title" class="form-control" bind:value={title} required maxlength="120" />
		</div>

		<h2 class="h4">Items</h2>
		{#each items as item, index (index)}
			<div class="card mb-3">
				<div class="card-body">
					<div class="row g-3">
						<div class="col-md-7">
							<label class="form-label" for={`item-name-${index}`}>Item name</label>
							<input id={`item-name-${index}`} class="form-control" bind:value={item.name} required maxlength="100" />
						</div>
						<div class="col-md-5">
							<label class="form-label" for={`item-cost-${index}`}>Price</label>
							<input id={`item-cost-${index}`} class="form-control" type="number" min="0" step="any" bind:value={item.cost} />
						</div>
						<div class="col-12">
							<label class="form-label" for={`item-url-${index}`}>Item link</label>
							<input id={`item-url-${index}`} class="form-control" type="url" bind:value={item.url} maxlength="500" />
						</div>
						<div class="col-12">
							<label class="form-label" for={`item-comments-${index}`}>Notes</label>
							<input id={`item-comments-${index}`} class="form-control" bind:value={item.comments} maxlength="255" />
						</div>
					</div>
					{#if items.length > 1}
						<button class="btn btn-link text-danger px-0 mt-2" type="button" onclick={() => removeItem(index)}>Remove item</button>
					{/if}
				</div>
			</div>
		{/each}
		<button class="btn btn-outline-primary mb-4" type="button" onclick={addItem}>Add another item</button>

		<div class="mb-4 col-lg-8">
			<label class="form-label" for="invite-emails">Invite by email</label>
			<textarea id="invite-emails" class="form-control" rows="4" bind:value={inviteEmails} required placeholder="one@example.com, two@example.com"></textarea>
			<div class="form-text">Separate addresses with commas, semicolons, or new lines.</div>
		</div>
		{#if error}<div class="alert alert-danger" role="alert">{error}</div>{/if}
		<button class="btn btn-primary" type="submit" disabled={isLoading}>
			{isLoading ? 'Creating and sending invitations…' : 'Create Registry and Send Invitations'}
		</button>
	</form>
{/if}
