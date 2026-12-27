<script>
	let {
		isloading = false,
		type = 'button',
		className = '',
		variant = 'primary',
		disabled = false,
		onclick,
		children,
		...rest
	} = $props();
</script>

<button
	{type}
	class={`btn btn-${variant} ${className}`}
	disabled={isloading || disabled}
	{onclick}
	{...rest}
>
	{#if isloading}
		<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
	{/if}
	{@render children?.()}
</button>
