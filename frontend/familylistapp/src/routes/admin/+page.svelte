<script>
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { CreateEvent, GetEvents, UpdateEvent } from '$lib/api/events';
	import { GetUsers } from '$lib/api/users';
	import { parseEventDate } from '$lib/date';
	import { requireAuth } from '$lib/auth';
	import LoadingButton from '$lib/components/LoadingButton.svelte';

	let users = $state([]);
	let events = $state([]);
	let name = $state('');
	let date = $state('');
	let giving = $state([]);
	let recieving = $state([]);
	let isLoading = $state(false);
	let usersLoading = $state(true);
	let eventsLoading = $state(true);

	let selectedEventId = $state('');
	let editGiving = $state([]);
	let editRecieving = $state([]);
	let editLoading = $state(false);
	let editMessage = $state(null);
	let targetYear = $state(new Date().getFullYear() + 1);
	let copyLoading = $state(false);
	let copyMessage = $state(null);

	let today = $derived(new Date().toISOString().split('T')[0]);
	let sourceYear = $derived(Number(targetYear) - 1);
	let sourceYearEvents = $derived(events.filter((event) => getEventDateParts(event.date)?.year === sourceYear));
	let selectedEvent = $derived(events.find((e) => e.eventId === selectedEventId) ?? null);

	onMount(async () => {
		const session = await requireAuth();
		if (!session) {
			await goto('/login');
			return;
		}
		await Promise.all([loadUsers(), loadEvents()]);
	});

	async function loadUsers() {
		usersLoading = true;
		const data = await GetUsers();
		if (data) users = data;
		usersLoading = false;
	}

	async function loadEvents() {
		eventsLoading = true;
		const data = await GetEvents();
		if (Array.isArray(data)) events = data;
		eventsLoading = false;
	}

	function formatDate(dateValue) {
		if (!dateValue) return '';
		if (typeof dateValue === 'number') return new Date(dateValue).toLocaleDateString();
		return `${dateValue}`;
	}

	function getEventDateParts(dateValue) {
		const date = parseEventDate(dateValue);
		if (!date) return null;
		return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
	}

	function toDateKey(year, month, day) {
		return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
	}

	function toggleUser(list, userObj, checked) {
		const exists = list.some((u) => u.userId === userObj.userId);
		if (checked && !exists) return [...list, userObj];
		if (!checked && exists) return list.filter((u) => u.userId !== userObj.userId);
		return list;
	}

	function checkAll(event, current, setter) {
		const checked = event.currentTarget.checked;
		if (checked) {
			const merged = [...current];
			for (const u of users) {
				if (!merged.some((x) => x.userId === u.userId)) merged.push(u);
			}
			setter(merged);
		} else {
			setter([]);
		}
	}

	function handleGivingChange(u, checked) {
		giving = toggleUser(giving, u, checked);
	}
	function handleReceivingChange(u, checked) {
		recieving = toggleUser(recieving, u, checked);
	}

	async function handleSubmit(e) {
		e.preventDefault();
		isLoading = true;
		const eventObject = { name, date, giving, recieving, active: 'true' };
		await CreateEvent(eventObject);
		isLoading = false;
		name = '';
		date = '';
		giving = [];
		recieving = [];
		await loadEvents();
	}

	async function handleDuplicateYear() {
		if (copyLoading || !Number.isInteger(Number(targetYear))) return;

		const destinationYear = Number(targetYear);
		if (destinationYear < 1000 || destinationYear > 9999) return;
		const existingCopies = new Set(
			events
				.filter((event) => getEventDateParts(event.date)?.year === destinationYear)
				.map((event) => {
					const parts = getEventDateParts(event.date);
					return `${toDateKey(parts.year, parts.month, parts.day)}|${event.name?.trim().toLowerCase()}`;
				})
		);
		const copies = [];
		let skippedLeapDays = 0;
		let skippedExisting = 0;

		for (const event of sourceYearEvents) {
			const parts = getEventDateParts(event.date);
			if (!parts) continue;
			const destinationDate = new Date(destinationYear, parts.month, 0).getDate() < parts.day
				? null
				: toDateKey(destinationYear, parts.month, parts.day);
			if (!destinationDate) {
				skippedLeapDays += 1;
				continue;
			}

			const key = `${destinationDate}|${event.name?.trim().toLowerCase()}`;
			if (existingCopies.has(key)) {
				skippedExisting += 1;
				continue;
			}

			copies.push({
				name: event.name,
				date: destinationDate,
				giving: event.giving ?? [],
				recieving: event.recieving ?? [],
				active: 'true'
			});
			existingCopies.add(key);
		}

		if (!copies.length) {
			copyMessage = {
				type: 'info',
				text: `No events to copy from ${sourceYear}.${skippedExisting ? ` ${skippedExisting} already exist in ${destinationYear}.` : ''}${skippedLeapDays ? ` ${skippedLeapDays} leap-day event(s) cannot be placed in ${destinationYear}.` : ''}`
			};
			return;
		}

		if (!window.confirm(`Create ${copies.length} event(s) from ${sourceYear} in ${destinationYear}?`)) return;

		copyLoading = true;
		copyMessage = null;
		let created = 0;
		let failed = 0;
		for (const event of copies) {
			try {
				const result = await CreateEvent(event);
				if (result?.message?.eventId || result?.eventId) created += 1;
				else failed += 1;
			} catch {
				failed += 1;
			}
		}
		copyLoading = false;
		copyMessage = {
			type: failed ? 'danger' : 'success',
			text: `Created ${created} of ${copies.length} event(s) in ${destinationYear}.${failed ? ` ${failed} could not be created.` : ''}${skippedExisting ? ` Skipped ${skippedExisting} existing event(s).` : ''}${skippedLeapDays ? ` Skipped ${skippedLeapDays} leap-day event(s).` : ''}`
		};
		await loadEvents();
	}

	function handleEventSelect(e) {
		selectedEventId = e.currentTarget.value;
		editMessage = null;
		const event = events.find((item) => item.eventId === selectedEventId);
		editGiving = event?.giving ?? [];
		editRecieving = event?.recieving ?? [];
	}

	function handleEditGivingChange(u, checked) {
		editGiving = toggleUser(editGiving, u, checked);
	}
	function handleEditReceivingChange(u, checked) {
		editRecieving = toggleUser(editRecieving, u, checked);
	}

	async function handleUpdate(e) {
		e.preventDefault();
		if (!selectedEvent) return;
		editLoading = true;
		editMessage = null;
		const result = await UpdateEvent({
			eventId: selectedEvent.eventId,
			giving: editGiving,
			recieving: editRecieving
		});
		editLoading = false;
		if (result?.eventId) {
			editMessage = { type: 'success', text: 'List assignments saved.' };
			await loadEvents();
		} else {
			editMessage = { type: 'danger', text: 'Could not save assignments. Please try again.' };
		}
	}
</script>

<svelte:head>
	<title>Admin - Family List App</title>
</svelte:head>

{#snippet assignmentRows(
	idPrefix,
	selectedGiving,
	selectedRecieving,
	onGivingChange,
	onReceivingChange
)}
	<div class="row titleRow">
		<div class="col-sm-4">Name</div>
		<div class="col titleCol">
			<input
				type="checkbox"
				id={`${idPrefix}AllGiving`}
				onchange={(e) => checkAll(e, selectedGiving, (v) => onGivingChange(v))}
			/>
			<label for={`${idPrefix}AllGiving`} class="checkTitle">Giving Gifts </label>
		</div>
		<div class="col titleCol">
			<input
				type="checkbox"
				id={`${idPrefix}AllReceiving`}
				onchange={(e) => checkAll(e, selectedRecieving, (v) => onReceivingChange(v))}
			/>
			<label for={`${idPrefix}AllReceiving`} class="checkTitle">Receiving Gifts</label>
		</div>
	</div>

	{#if usersLoading}
		<span class="spinner-border" role="status" aria-hidden="true"></span>
	{:else}
		{#each users as u (u.userId)}
			<div class="row mb-2">
				<div class="col">{u.username}</div>
				<div class="col">
					<input
						type="checkbox"
						name={`${idPrefix}Giving-${u.userId}`}
						onchange={(e) => onGivingChange(toggleUser(selectedGiving, u, e.currentTarget.checked))}
						checked={selectedGiving.some((x) => x.userId === u.userId)}
					/>
				</div>
				<div class="col">
					<input
						type="checkbox"
						name={`${idPrefix}Receiving-${u.userId}`}
						onchange={(e) =>
							onReceivingChange(toggleUser(selectedRecieving, u, e.currentTarget.checked))}
						checked={selectedRecieving.some((x) => x.userId === u.userId)}
					/>
				</div>
			</div>
		{/each}
	{/if}
{/snippet}

<h2>Create New Event</h2>
<form onsubmit={handleSubmit}>
	<div class="mb-3 row">
		<label class="col-sm-2 col-form-label" for="eventTitle">Name</label>
		<div class="col-sm-5">
			<input id="eventTitle" required type="text" name="name" class="form-control" bind:value={name} maxlength="100" />
			<div class="invalid-feedback">Please fill out the Event Name.</div>
		</div>
	</div>

	<div class="mb-3 row">
		<label class="col-sm-2 col-form-label" for="eventDate">Date</label>
		<div class="col-sm-4 col-md-4">
			<input id="eventDate" required min={today} name="date" type="date" class="form-control" bind:value={date} />
			<div class="invalid-feedback">Please enter the Event Date.</div>
		</div>
	</div>

	{@render assignmentRows('create', giving, recieving, (v) => (giving = v), (v) => (recieving = v))}

	<LoadingButton isloading={isLoading} variant="primary" type="submit">Create Event</LoadingButton>
</form>

<hr class="adminDivider" />

<h2>Duplicate Last Year's Events</h2>
<p class="text-muted">
	Copy events from the calendar year before the selected year, keeping the same month and day and list assignments.
</p>
<div class="mb-3 row">
	<label class="col-sm-2 col-form-label" for="duplicateYear">Destination year</label>
	<div class="col-sm-4 col-md-3">
		<input
			id="duplicateYear"
			class="form-control"
			type="number"
			min={new Date().getFullYear()}
			max="9999"
			step="1"
			bind:value={targetYear}
			disabled={copyLoading}
		/>
	</div>
	<div class="col-sm-6 col-form-label">
		{#if eventsLoading}
			Loading events…
		{:else}
			{sourceYearEvents.length} event(s) found in {sourceYear}
		{/if}
	</div>
</div>
<LoadingButton
	isloading={copyLoading}
	variant="primary"
	disabled={
		eventsLoading ||
		sourceYearEvents.length === 0 ||
		!Number.isInteger(Number(targetYear)) ||
		Number(targetYear) < new Date().getFullYear() ||
		Number(targetYear) > 9999
	}
	onclick={handleDuplicateYear}
>
	Duplicate Events
</LoadingButton>
{#if copyMessage}
	<div
		class={`alert mt-3 ${copyMessage.type === 'success' ? 'alert-success' : copyMessage.type === 'danger' ? 'alert-danger' : 'alert-info'}`}
		role="status"
		aria-live="polite"
	>
		{copyMessage.text}
	</div>
{/if}

<hr class="adminDivider" />

<h2>Edit Event List Assignments</h2>
<form onsubmit={handleUpdate}>
	<div class="mb-3 row">
		<label class="col-sm-2 col-form-label" for="editEventSelect">Event</label>
		<div class="col-sm-5">
			<select
				id="editEventSelect"
				class="form-select"
				value={selectedEventId}
				onchange={handleEventSelect}
				disabled={eventsLoading}
			>
				<option value="">Select an event...</option>
				{#each events as event (event.eventId)}
					<option value={event.eventId}>
						{event.name}{event.date ? ` (${formatDate(event.date)})` : ''}
					</option>
				{/each}
			</select>
			{#if eventsLoading}
				<span class="spinner-border spinner-border-sm mt-2" role="status" aria-hidden="true"></span>
			{/if}
		</div>
	</div>

	{#if selectedEvent}
		<div class="mb-3 row">
			<div class="col-sm-2 col-form-label">Date</div>
			<div class="col-sm-5 col-form-label">{formatDate(selectedEvent.date)}</div>
		</div>

		{@render assignmentRows(
			'edit',
			editGiving,
			editRecieving,
			(v) => (editGiving = v),
			(v) => (editRecieving = v)
		)}

		<div class="mt-3">
			<LoadingButton isloading={editLoading} variant="primary" type="submit">
				Save Assignments
			</LoadingButton>
		</div>
	{/if}

	{#if editMessage}
		<div class={`alert mt-3 ${editMessage.type === 'success' ? 'alert-success' : 'alert-danger'}`} role="alert">
			{editMessage.text}
		</div>
	{/if}
</form>

<style>
	.adminDivider { margin: 2.5rem 0; }
	.titleRow { font-weight: bold; margin-bottom: .5rem; }
	.checkTitle { font-weight: bold; }
</style>
