<script>
	import { signUp, confirmSignUp } from 'aws-amplify/auth';

	let registerState = $state('');
	let username = $state('');
	let email = $state('');
	let password = $state('');
	let validationCode = $state('');
	let error = $state('');

	const REGISTER_STATE = { VALIDATE: 2, ERROR: 3 };

	async function handleSubmit(event) {
		event.preventDefault();
		try {
			const { nextStep } = await signUp({
				username,
				password,
				options: { userAttributes: { email } }
			});
			if (nextStep.signUpStep === 'CONFIRM_SIGN_UP') {
				registerState = REGISTER_STATE.VALIDATE;
			}
		} catch (ex) {
			error = String(ex);
			registerState = REGISTER_STATE.ERROR;
		}
	}

	async function handleValidate(event) {
		event.preventDefault();
		try {
			await confirmSignUp({ username, validationCode });
		} catch (ex) {
			error = String(ex);
		}
	}
</script>

{#if registerState === REGISTER_STATE.VALIDATE}
	<form onsubmit={handleValidate}>
		<div class="mb-3 row leftJustifyRow">
			<label class="col-sm-2 col-form-label" for="validationCode">Code:</label>
			<div class="col-sm-8">
				<input id="validationCode" class="form-control" type="text" name="validationCode" maxlength="100" bind:value={validationCode} />
			</div>
		</div>
		<button class="btn btn-primary" type="submit">Validate User</button>
	</form>
{:else}
	<form onsubmit={handleSubmit}>
		<div class="mb-3 row leftJustifyRow">
			<label class="col-sm-2 col-form-label" for="newUsername">Name</label>
			<div class="col-sm-8">
				<input id="newUsername" class="form-control" type="text" name="name" maxlength="100" bind:value={username} />
			</div>
		</div>
		<div class="mb-3 row leftJustifyRow">
			<label class="col-sm-2 col-form-label" for="newEmail">Email:</label>
			<div class="col-sm-8">
				<input id="newEmail" class="form-control" type="email" name="email" maxlength="100" bind:value={email} />
			</div>
		</div>
		<div class="mb-3 row leftJustifyRow">
			<label class="col-sm-2 col-form-label" for="newPassword">Password:</label>
			<div class="col-sm-8">
				<input id="newPassword" class="form-control" type="text" name="password" maxlength="100" bind:value={password} />
			</div>
		</div>
		<button class="btn btn-primary" type="submit">Create User</button>
	</form>
	{#if error}<p class="text-danger">{error}</p>{/if}
{/if}
