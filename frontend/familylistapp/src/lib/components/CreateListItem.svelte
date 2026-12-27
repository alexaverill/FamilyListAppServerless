<script>
	import { untrack } from 'svelte';
	import { fetchAuthSession } from 'aws-amplify/auth';
	import { CreateItem } from '$lib/api/listItems';
	import ListItem from './ListItem.svelte';

	let {
		key = undefined,
		itemId = undefined,
		eventId,
		name = '',
		cost = '',
		url = '',
		comments = '',
		itemClaimed = undefined,
		editing = false,
		revealGiver = false,
		onSaved,
		onDelete
	} = $props();

	let nextItemId = $state(untrack(() => itemId));
	let itemName = $state(untrack(() => name));
	let itemCost = $state(untrack(() => cost));
	let itemURL = $state(untrack(() => url));
	let itemComments = $state(untrack(() => comments));
	let isEditing = $state(untrack(() => editing));

	async function handleSubmit(event) {
		event.preventDefault();
		const userData = await fetchAuthSession();
		const itemData = {
			itemId: nextItemId,
			name: itemName,
			cost: itemCost,
			url: itemURL,
			comments: itemComments,
			userId: userData.userSub,
			eventId
		};
		const result = await CreateItem(itemData);
		if (result?.itemId) {
			nextItemId = result.itemId;
			onSaved?.({ itemId: result.itemId, key });
		}
		isEditing = false;
	}

	function handleDelete() {
		onDelete?.({ itemId: nextItemId, key });
	}
</script>

{#if isEditing}
	<div class="row">
		<form onsubmit={handleSubmit} class="list-edit">
			<div class="row">
				<div class="col-md-8">
					<div class="mb-3 form-group-right-spacing">
						<label class="form-label" for={`itemName-${nextItemId ?? key ?? 'new'}`}>Item Name</label>
						<input
							id={`itemName-${nextItemId ?? key ?? 'new'}`}
							class="form-control"
							type="text"
							name="name"
							bind:value={itemName}
							required
							maxlength="100"
						/>
						<div class="invalid-feedback">Please enter the name of the item.</div>
					</div>
				</div>
				<div class="col-md-4">
					<div class="mb-3">
						<label class="form-label" for={`cost-${nextItemId ?? key ?? 'new'}`}>Cost</label>
						<div class="input-group">
							<span class="input-group-text">$</span>
							<input
								id={`cost-${nextItemId ?? key ?? 'new'}`}
								class="form-control"
								name="cost"
								type="number"
								min="0"
								step="any"
								bind:value={itemCost}
							/>
							<div class="invalid-feedback">Please enter the item cost. If there is no cost, enter 0.</div>
						</div>
					</div>
				</div>
			</div>

			<div class="row">
				<div class="col-md-12">
					<div class="mb-3">
						<label class="form-label" for={`url-${nextItemId ?? key ?? 'new'}`}>Item URL</label>
						<input id={`url-${nextItemId ?? key ?? 'new'}`} class="form-control" name="url" type="text" bind:value={itemURL} maxlength="255" />
					</div>
				</div>
			</div>

			<div class="row">
				<div class="col-md-12">
					<div class="mb-3">
						<label class="form-label" for={`comments-${nextItemId ?? key ?? 'new'}`}>Comments</label>
						<input
							id={`comments-${nextItemId ?? key ?? 'new'}`}
							class="form-control"
							name="comments"
							type="text"
							bind:value={itemComments}
							maxlength="255"
						/>
					</div>
				</div>
			</div>

			<button class="btn btn-primary" type="submit">Save</button>
		</form>
	</div>
{:else}
	<div class="row">
		<ListItem
			id={nextItemId}
			name={itemName}
			cost={itemCost}
			url={itemURL}
			comments={itemComments}
			itemClaimed={itemClaimed}
			editable={true}
			{revealGiver}
			{eventId}
			onEdit={() => (isEditing = true)}
			onDelete={handleDelete}
		/>
	</div>
{/if}
