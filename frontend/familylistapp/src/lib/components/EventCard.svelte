<script>
	let { image = '', date = '', title = '', url = '' } = $props();

	let dateString = $derived(date ? new Date(date.replace(/-/g, '/')).toDateString() : '');
</script>

<div class="card eventCard">
	<img class="card-img-top" src={image.toString()} alt={title} />
	<div class="card-body">
		<h5 class="card-title">{title}</h5>
		<h6 class="card-subtitle">{dateString}</h6>
		<a href={url} class="btn btn-primary">View Event</a>
	</div>
</div>
