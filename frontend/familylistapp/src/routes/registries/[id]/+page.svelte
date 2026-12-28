<script>
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import {
		DeleteRegistryItem,
		GetRegistry,
		InviteRegistryEmails,
		RemoveRegistryInvite,
		SaveRegistryItem,
		UpdateRegistry
	} from '$lib/api/registries';
	import { requireAuth } from '$lib/auth';

	let registry = $state(null);
	let title = $state('');
	let items = $state([]);
	let invitedEmails = $state([]);
	let legacyInvitationCount = $state(0);
	let inviteEmails = $state('');
	let newItem = $state({ name: '', cost: '', url: '', comments: '' });
	let isLoading = $state(true);
	let isSavingTitle = $state(false);
	let isSendingInvitations = $state(false);
	let workingEmail = $state('');
	let workingItemId = $state('');
	let error = $state('');
	let message = $state('');

	let registryId = $derived(page.params.id);

	onMount(async () => {
		if (!(await requireAuth())) {
			await goto('/login');
			return;
		}
		await loadRegistry();
	});

	async function loadRegistry() {
		isLoading = true;
		error = '';
		const result = await GetRegistry(registryId);
		if (result?.error) {
			error = result.error;
		} else if (result?.registry) {
			registry = result.registry;
			title = result.registry.title;
			items = result.items ?? [];
			invitedEmails = result.invitedEmails ?? [];
			legacyInvitationCount = result.legacyInvitationCount ?? 0;
		} else {
			error = 'Registry not found or you do not have permission to manage it.';
		}
		isLoading = false;
	}

	async function saveTitle() {
		isSavingTitle = true;
		error = '';
		message = '';
		const result = await UpdateRegistry(registryId, { title });
		if (result?.error) error = result.error;
		else {
			registry = result.registry;
			message = 'Registry name saved.';
		}
		isSavingTitle = false;
	}

	async function invitePeople(event) {
		event.preventDefault();
		const emails = inviteEmails.split(/[\n,;]/).map((email) => email.trim()).filter(Boolean);
		isSendingInvitations = true;
		error = '';
		message = '';
		const result = await InviteRegistryEmails(registryId, emails);
		if (result?.error) {
			error = result.error;
		} else {
			const addedEmails = result.invitedEmails ?? emails;
			invitedEmails = [
				...new Map([...invitedEmails, ...addedEmails.map((email) => ({ email }))]
					.map((invitation) => [invitation.email.toLowerCase(), invitation])).values()
			];
			inviteEmails = '';
			message = `${result.invitedCount ?? 0} invitation email(s) sent.`;
			if (result.failedInviteCount) message += ` ${result.failedInviteCount} could not be sent.`;
		}
		isSendingInvitations = false;
	}

	async function removeInvite(invitation) {
		workingEmail = invitation.email;
		error = '';
		message = '';
		const result = await RemoveRegistryInvite(registryId, invitation.email);
		if (result?.error) error = result.error;
		else {
			invitedEmails = invitedEmails.filter((current) => current.email.toLowerCase() !== invitation.email.toLowerCase());
			message = `Access removed for ${invitation.email}.`;
		}
		workingEmail = '';
	}

	async function saveItem(item) {
		workingItemId = item.itemId ?? 'new';
		error = '';
		message = '';
		const result = await SaveRegistryItem(registryId, item);
		if (result?.error) {
			error = result.error;
		} else if (result?.item) {
			items = item.itemId
				? items.map((current) => current.itemId === item.itemId ? result.item : current)
				: [...items, result.item];
			if (!item.itemId) newItem = { name: '', cost: '', url: '', comments: '' };
			message = 'Item saved.';
		} else {
			error = 'Unable to save this item.';
		}
		workingItemId = '';
	}

	async function deleteItem(item) {
		workingItemId = item.itemId;
		error = '';
		message = '';
		const result = await DeleteRegistryItem(registryId, item.itemId);
		if (result?.error) error = result.error;
		else {
			items = items.filter((current) => current.itemId !== item.itemId);
			message = 'Item removed.';
		}
		workingItemId = '';
	}
</script>

<svelte:head>
	<title>{registry?.title ?? 'Manage Registry'} - Family List App</title>
</svelte:head>

<div class="row">
	<a href="/registries" class="backlink">&lsaquo;&lsaquo; Return to My Registries</a>
</div>

{#if isLoading}
	<span class="spinner-border" role="status" aria-label="Loading registry"></span>
{:else if registry}
	<div class="header-column">
		<h1 class="headerText">Manage Registry</h1>
		<p>Only you can manage this registry while signed in.</p>
		<a class="btn btn-outline-primary mb-3" href={`/registry/${registryId}`}>Open shared view</a>
	</div>

	<form onsubmit={(event) => { event.preventDefault(); saveTitle(); }} class="mb-4 col-lg-8">
		<label class="form-label" for="registry-title">Registry name</label>
		<div class="input-group">
			<input id="registry-title" class="form-control" bind:value={title} required maxlength="120" />
			<button class="btn btn-primary" type="submit" disabled={isSavingTitle}>
				{isSavingTitle ? 'Saving…' : 'Save name'}
			</button>
		</div>
	</form>

	<section class="mb-5">
		<h2 class="h4">Shared with</h2>
		<p>Only these email addresses can access the registry. Adding an address sends a fresh invitation link; removing one revokes its access.</p>
		<form onsubmit={invitePeople} class="col-lg-8 mb-3">
			<label class="form-label" for="invite-emails">Invite by email</label>
			<textarea
				id="invite-emails"
				class="form-control"
				rows="3"
				bind:value={inviteEmails}
				required
				placeholder="one@example.com, two@example.com"
			></textarea>
			<div class="form-text">Separate addresses with commas, semicolons, or new lines. Add an existing address again to send a new invitation link.</div>
			<button class="btn btn-primary mt-2" type="submit" disabled={isSendingInvitations}>
				{isSendingInvitations ? 'Sending invitations…' : 'Send invitations'}
			</button>
		</form>
		{#if legacyInvitationCount}
			<div class="alert alert-warning col-lg-8" role="alert">
				{legacyInvitationCount} older invitation(s) do not have a displayable email address. Add those addresses again to refresh their invitations and manage them here.
			</div>
		{/if}
		{#if invitedEmails.length}
			<ul class="list-group col-lg-8">
				{#each invitedEmails as invitation (invitation.email.toLowerCase())}
					<li class="list-group-item d-flex justify-content-between align-items-center gap-3">
						<div>
						<div>{invitation.email}</div>
						{#if invitation.invitedAt}
							<small class="text-muted">Invited {new Date(invitation.invitedAt).toLocaleDateString()}</small>
						{/if}
					</div>
						<button
							class="btn btn-outline-danger btn-sm"
							type="button"
							disabled={workingEmail === invitation.email}
							onclick={() => removeInvite(invitation)}
						>
							{workingEmail === invitation.email ? 'Removing…' : 'Remove access'}
						</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p>No email addresses have been invited.</p>
		{/if}
	</section>

	<h2 class="h4">Items</h2>
	{#each items as item (item.itemId)}
		<div class="card mb-3">
			<div class="card-body">
				<div class="d-flex justify-content-between align-items-center mb-3">
					<h3 class="h6 mb-0">{item.name || 'Registry item'}</h3>
					{#if item.claimed}
						<span class="badge text-bg-secondary">Claimed{item.claimedByEmail ? ` by ${item.claimedByEmail}` : ''}</span>
					{/if}
				</div>
				<div class="row g-3">
					<div class="col-md-7">
						<label class="form-label" for={`name-${item.itemId}`}>Item name</label>
						<input id={`name-${item.itemId}`} class="form-control" bind:value={item.name} required maxlength="100" />
					</div>
					<div class="col-md-5">
						<label class="form-label" for={`cost-${item.itemId}`}>Price</label>
						<input id={`cost-${item.itemId}`} class="form-control" type="number" min="0" step="any" bind:value={item.cost} />
					</div>
					<div class="col-12">
						<label class="form-label" for={`url-${item.itemId}`}>Item link</label>
						<input id={`url-${item.itemId}`} class="form-control" type="url" bind:value={item.url} maxlength="500" />
					</div>
					<div class="col-12">
						<label class="form-label" for={`comments-${item.itemId}`}>Notes</label>
						<input id={`comments-${item.itemId}`} class="form-control" bind:value={item.comments} maxlength="255" />
					</div>
				</div>
				<div class="mt-3 d-flex gap-2">
					<button class="btn btn-primary" type="button" disabled={workingItemId === item.itemId} onclick={() => saveItem(item)}>
						{workingItemId === item.itemId ? 'Saving…' : 'Save item'}
					</button>
					<button class="btn btn-outline-danger" type="button" disabled={workingItemId === item.itemId || item.claimed} onclick={() => deleteItem(item)}>
						Remove item
					</button>
				</div>
			</div>
		</div>
	{/each}

	<div class="card mb-4">
		<div class="card-body">
			<h3 class="h5">Add an item</h3>
			<div class="row g-3">
				<div class="col-md-7">
					<label class="form-label" for="new-name">Item name</label>
					<input id="new-name" class="form-control" bind:value={newItem.name} required maxlength="100" />
				</div>
				<div class="col-md-5">
					<label class="form-label" for="new-cost">Price</label>
					<input id="new-cost" class="form-control" type="number" min="0" step="any" bind:value={newItem.cost} />
				</div>
				<div class="col-12">
					<label class="form-label" for="new-url">Item link</label>
					<input id="new-url" class="form-control" type="url" bind:value={newItem.url} maxlength="500" />
				</div>
				<div class="col-12">
					<label class="form-label" for="new-comments">Notes</label>
					<input id="new-comments" class="form-control" bind:value={newItem.comments} maxlength="255" />
				</div>
			</div>
			<button class="btn btn-primary mt-3" type="button" disabled={workingItemId === 'new'} onclick={() => saveItem(newItem)}>
				{workingItemId === 'new' ? 'Adding…' : 'Add item'}
			</button>
		</div>
	</div>
{/if}

{#if error}<div class="alert alert-danger mt-3" role="alert">{error}</div>{/if}
{#if message}<div class="alert alert-success mt-3" role="status">{message}</div>{/if}
