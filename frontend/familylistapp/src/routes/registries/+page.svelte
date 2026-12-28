<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { GetRegistries } from '$lib/api/registries';
	import { requireAuth } from '$lib/auth';

	let registries = $state([]);
	let isLoading = $state(true);
	let error = $state('');

	onMount(async () => {
		const session = await requireAuth();
		if (!session) {
			await goto('/login');
			return;
		}
		const result = await GetRegistries();
		if (result?.error) error = result.error;
		else registries = result ?? [];
		isLoading = false;
	});
</script>

<svelte:head>
	<title>My Registries - Family List App</title>
</svelte:head>

<div class="d-flex justify-content-between align-items-center mb-4">
	<h1 class="headerText">My Registries</h1>
	<a class="btn btn-primary" href="/registries/create">Create a Registry</a>
</div>

{#if isLoading}
	<span class="spinner-border" role="status" aria-label="Loading registries"></span>
{:else if error}
	<div class="alert alert-danger" role="alert">{error}</div>
{:else if registries.length === 0}
	<p>You haven’t created a registry yet.</p>
{:else}
	<div class="row g-3">
		{#each registries as registry (registry.registryId)}
			<div class="col-12 col-md-6">
				<div class="card h-100">
					<div class="card-body">
						<h2 class="h5 card-title">{registry.title}</h2>
						<p class="card-text text-muted">Created {new Date(registry.createdAt).toLocaleDateString()}</p>
						<a class="btn btn-primary me-2" href={`/registries/${registry.registryId}`}>Manage</a>
						<a class="btn btn-outline-primary" href={`/registry/${registry.registryId}`}>Open shared view</a>
					</div>
				</div>
			</div>
		{/each}
	</div>
{/if}
