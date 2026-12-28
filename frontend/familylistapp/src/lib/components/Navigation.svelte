<script>
	import { signOut } from 'aws-amplify/auth';
	import { goto } from '$app/navigation';
	import { user } from '$lib/stores/user';

	async function handleSignOut() {
		try {
			await signOut();
			await goto('/login');
		} catch (e) {
			console.log(e);
		}
	}
</script>

<nav class="navbar navbar-expand-lg navbar-light">
	<div class="container">
		<a class="navbar-brand" href="/">List App</a>
		<button
			class="navbar-toggler"
			type="button"
			data-bs-toggle="collapse"
			data-bs-target="#basic-navbar-nav"
			aria-controls="basic-navbar-nav"
			aria-expanded="false"
			aria-label="Toggle navigation"
		>
			<span class="navbar-toggler-icon"></span>
		</button>
		<div class="collapse navbar-collapse justify-content-end" id="basic-navbar-nav">
			<ul class="navbar-nav">
				{#if $user}
					<li class="nav-item"><a class="nav-link" href="/registries">My Registries</a></li>
					<li class="nav-item dropdown">
						<button
							class="nav-link dropdown-toggle btn btn-link"
							id="basic-nav-dropdown"
							data-bs-toggle="dropdown"
							aria-expanded="false"
							type="button"
						>
							{$user.username ?? 'Account'}
						</button>
						<ul class="dropdown-menu dropdown-menu-end" aria-labelledby="basic-nav-dropdown">
							<li><a class="dropdown-item" href="/past-lists">Past Lists</a></li>
							<li><button class="dropdown-item" type="button" onclick={handleSignOut}>Logout</button></li>
						</ul>
					</li>
				{/if}
			</ul>
		</div>
	</div>
</nav>
