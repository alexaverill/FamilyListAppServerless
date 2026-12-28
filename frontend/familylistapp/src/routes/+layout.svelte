<script>
	import 'bootstrap/dist/css/bootstrap.min.css';
	import '../app.css';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import Navigation from '$lib/components/Navigation.svelte';
	import { configureAmplify } from '$lib/amplify';
	import { refreshSession } from '$lib/auth';

	let { children } = $props();

	// Configure Amplify before any child route's onMount calls getCurrentUser().
	configureAmplify();

	onMount(async () => {
		await import('bootstrap/dist/js/bootstrap.bundle.min.js');
		const session = await refreshSession();
		const isSharedRegistry = /^\/registry\/[^/]+$/.test(window.location.pathname);
		if (!session && !window.location.pathname.startsWith('/login') && !isSharedRegistry) {
			await goto('/login');
		}
	});
</script>

<Navigation />
<div class="container innerContent">
	{@render children()}
</div>
