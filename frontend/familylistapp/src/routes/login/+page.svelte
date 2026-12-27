<script>
	import { signIn } from 'aws-amplify/auth';
	import { goto } from '$app/navigation';
	import { refreshSession } from '$lib/auth';

	let username = $state('');
	let password = $state('');
	let loginError = $state(false);

	async function handleSubmit(e) {
		e.preventDefault();
		loginError = false;
		try {
			await signIn({
				username,
				password,
				options: { authFlowType: 'USER_PASSWORD_AUTH' }
			});
			await refreshSession();
			await goto('/');
		} catch (err) {
			console.log(err);
			loginError = true;
		}
	}
</script>

<svelte:head>
	<title>Login - Family List App</title>
</svelte:head>

<div id="login-form" class="container innerContainer">
	<form onsubmit={handleSubmit}>
		<div class="mb-3">
			<label class="form-label" for="username">Name</label>
			<input
				id="username"
				class="form-control"
				type="text"
				name="name"
				oninput={(e) => {
					loginError = false;
					username = e.currentTarget.value;
				}}
			/>
		</div>

		<div class="mb-3">
			<label class="form-label" for="password">Password</label>
			<input
				id="password"
				class="form-control"
				name="password"
				type="password"
				oninput={(e) => {
					loginError = false;
					password = e.currentTarget.value;
				}}
			/>
		</div>

		<button class="btn btn-primary" type="submit">Login</button>
	</form>
	{#if loginError}
		<h2>Invalid Login</h2>
	{/if}
</div>
