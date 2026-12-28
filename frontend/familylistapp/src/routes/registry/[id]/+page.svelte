<script>
	import { page } from '$app/state';
	import { replaceState } from '$app/navigation';
	import { onMount } from 'svelte';
	import {
		AcceptRegistryInvite,
		ClaimRegistryItem,
		GetPublicRegistry,
		RequestRegistryCode,
		UnclaimRegistryItem,
		VerifyRegistryCode
	} from '$lib/api/registries';

	let email = $state('');
	let code = $state('');
	let accessToken = $state('');
	let registry = $state(null);
	let items = $state([]);
	let phase = $state('email');
	let isLoading = $state(false);
	let isAcceptingInvite = $state(false);
	let workingItemId = $state('');
	let message = $state('');
	let error = $state('');

	let registryId = $derived(page.params.id);

	onMount(async () => {
		const inviteToken = page.url.searchParams.get('invite');
		if (inviteToken) {
			isAcceptingInvite = true;
			const accepted = await AcceptRegistryInvite(registryId, inviteToken);
			replaceState(page.url.pathname, {});
			if (accepted?.accessToken) {
				accessToken = accepted.accessToken;
				sessionStorage.setItem(`registry-session-${registryId}`, accessToken);
				const invitedList = await GetPublicRegistry(registryId, accessToken);
				if (invitedList?.error) {
					error = invitedList.error;
					sessionStorage.removeItem(`registry-session-${registryId}`);
					accessToken = '';
				} else {
					registry = invitedList.registry;
					items = invitedList.items ?? [];
					phase = 'list';
				}
			} else {
				error = accepted?.error ?? 'This invitation link is no longer valid.';
			}
			isAcceptingInvite = false;
			if (phase === 'list') return;
		}

		const savedToken = sessionStorage.getItem(`registry-session-${registryId}`);
		if (!savedToken) return;
		accessToken = savedToken;
		const list = await GetPublicRegistry(registryId, savedToken);
		if (list?.error) {
			sessionStorage.removeItem(`registry-session-${registryId}`);
			accessToken = '';
		} else {
			error = '';
			registry = list.registry;
			items = list.items ?? [];
			phase = 'list';
		}
	});

	async function requestCode(event) {
		event.preventDefault();
		isLoading = true;
		message = '';
		error = '';
		const result = await RequestRegistryCode(registryId, email);
		if (result?.error) {
			error = result.error;
		} else {
			phase = 'code';
			message = result?.message ?? 'Check your email for the verification code.';
		}
		isLoading = false;
	}

	async function verifyCode(event) {
		event.preventDefault();
		if (!/^\d{6}$/.test(code)) {
			error = 'Enter the six-digit code from your email.';
			return;
		}
		isLoading = true;
		message = '';
		error = '';
		const result = await VerifyRegistryCode(registryId, email, code);
		if (result?.error) {
			error = result.error;
			isLoading = false;
			return;
		}
		accessToken = result?.accessToken ?? '';
		sessionStorage.setItem(`registry-session-${registryId}`, accessToken);
		const list = await GetPublicRegistry(registryId, accessToken);
		if (list?.error) {
			error = list.error;
			sessionStorage.removeItem(`registry-session-${registryId}`);
			accessToken = '';
			phase = 'email';
		} else {
			registry = list.registry;
			items = list.items ?? [];
			phase = 'list';
		}
		isLoading = false;
	}

	async function requestAnotherCode() {
		phase = 'email';
		code = '';
		message = '';
		error = '';
	}

	async function updateClaim(item) {
		workingItemId = item.itemId;
		error = '';
		const result = item.claimedByVisitor
			? await UnclaimRegistryItem(registryId, item.itemId, accessToken)
			: await ClaimRegistryItem(registryId, item.itemId, accessToken);
		if (result?.error) {
			error = result.error;
			if (result.error.includes('already been claimed')) {
				const refreshed = await GetPublicRegistry(registryId, accessToken);
				if (!refreshed?.error) items = refreshed.items ?? [];
			}
		} else {
			items = items.map((current) => current.itemId === item.itemId
				? { ...current, claimed: result.claimed, claimedByVisitor: result.claimed }
				: current);
		}
		workingItemId = '';
	}
</script>

<svelte:head>
	<title>{registry?.title ?? 'Shared Registry'} - Family List App</title>
	<meta name="referrer" content="no-referrer" />
</svelte:head>

{#if isAcceptingInvite}
	<span class="spinner-border" role="status" aria-label="Opening invitation"></span>
{:else if phase === 'email'}
	<section class="header-column">
		<h1 class="headerText">Open a Shared Registry</h1>
		<p>Enter your email and we’ll send you a verification code to view the registry.</p>
		<form onsubmit={requestCode} class="col-md-7">
			<div class="mb-3">
				<label class="form-label" for="visitor-email">Email address</label>
				<input id="visitor-email" class="form-control" type="email" autocomplete="email" bind:value={email} required maxlength="254" />
			</div>
			<button class="btn btn-primary" type="submit" disabled={isLoading}>
				{isLoading ? 'Sending…' : 'Email me a code'}
			</button>
		</form>
	</section>
{:else if phase === 'code'}
	<section class="header-column">
		<h1 class="headerText">Check your email</h1>
		<p>Enter the six-digit code sent to <strong>{email}</strong>.</p>
		{#if message}<div class="alert alert-info" role="status">{message}</div>{/if}
		<form onsubmit={verifyCode} class="col-md-7">
			<div class="mb-3">
				<label class="form-label" for="verification-code">Verification code</label>
				<input
					id="verification-code"
					class="form-control"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					bind:value={code}
					oninput={(event) => (code = event.currentTarget.value.replace(/\D/g, '').slice(0, 6))}
					required
				/>
			</div>
			<button class="btn btn-primary" type="submit" disabled={isLoading}>
				{isLoading ? 'Verifying…' : 'Verify and view registry'}
			</button>
			<button class="btn btn-link" type="button" onclick={requestAnotherCode}>Use a different email</button>
		</form>
	</section>
{:else}
	<section class="header-column">
		<h1 class="headerText">{registry?.title}</h1>
		<p>Shared by {registry?.ownerName}. You can claim multiple items.</p>
	</section>
	{#each items as item (item.itemId)}
		<div class="row listrow registryItem">
			<div class="col-8 col-md-4 col-lg-3">
				{#if item.url}
					<a href={item.url} target="_blank" rel="noreferrer">{item.name}</a>
				{:else}
					{item.name}
				{/if}
			</div>
			<div class="col-4 col-md-2 col-lg-1"><strong>{item.cost ? `$${item.cost}` : ''}</strong></div>
			<div class="col-12 col-md-5">{item.comments ?? ''}</div>
			<div class="col">
				{#if item.claimedByVisitor}
					<button class="btn btn-outline-primary" type="button" disabled={workingItemId === item.itemId} onclick={() => updateClaim(item)}>
						{workingItemId === item.itemId ? 'Updating…' : 'Unclaim'}
					</button>
				{:else if item.claimed}
					<span class="text-muted">Claimed</span>
				{:else}
					<button class="btn btn-primary" type="button" disabled={workingItemId === item.itemId} onclick={() => updateClaim(item)}>
						{workingItemId === item.itemId ? 'Claiming…' : 'Claim'}
					</button>
				{/if}
			</div>
		</div>
	{/each}
{/if}

{#if error}<div class="alert alert-danger mt-3" role="alert">{error}</div>{/if}
