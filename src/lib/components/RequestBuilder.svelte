<script>
	import { dev } from '$app/environment';
	import {
		collectionsStore,
		activeCollectionId,
		activeRequestId,
		updateActiveRequest,
		responseStore,
		runRequest
	} from '../stores';
	import { derived } from 'svelte/store';
	import { normalizeUrl, prepareRequest, sendRequest } from '../request.js';

	const currentRequestStore = derived(
		[collectionsStore, activeCollectionId, activeRequestId],
		([$cols, $colId, $reqId]) => {
			const col = $cols.find((c) => c.id === $colId);
			if (!col) return null;
			return col.requests.find((r) => r.id === $reqId);
		}
	);

	let request = {
		method: 'GET',
		url: '',
		body: '',
		bodyType: 'raw',
		headers: {}
	};

	let formFields = [];
	let mode = 'browser';
	let cloudKey = '';

	$: if ($currentRequestStore) {
		// Update local state when the active request changes in the store
		// but only if it's a different request or we don't have one yet
		if (request.id !== $currentRequestStore.id) {
			request = { ...$currentRequestStore };
			// Initialize form fields if bodyType is form
			if (request.bodyType === 'form' && typeof request.body === 'string') {
				try {
					formFields = JSON.parse(request.body) || [{ key: '', value: '' }];
				} catch {
					formFields = [{ key: '', value: '' }];
				}
			} else {
				formFields = [{ key: '', value: '' }];
			}
		}
	}

	function sync() {
		if (request.bodyType === 'form') {
			request.body = JSON.stringify(formFields);
		}
		updateActiveRequest(request);
	}

	function addField() {
		formFields = [...formFields, { key: '', value: '' }];
		sync();
	}

	function removeField(i) {
		formFields = formFields.filter((_, idx) => idx !== i);
		sync();
	}

	function send() {
		return runRequest(() => {
			const url = normalizeUrl(request.url);

			request.url = url;
			sync();
			if (mode === 'cloud') {
				if (!cloudKey.trim()) throw new Error('Enter your Cloud access key.');
				return fetch('/api/proxy', {
					method: 'POST',
					credentials: 'omit',
					redirect: 'error',
					headers: {
						'Content-Type': 'application/json',
						Authorization: 'Bearer ' + cloudKey.trim()
					},
					body: JSON.stringify({ request, fields: formFields })
				}).then((response) => {
					if (!response.headers.get('content-type')?.includes('application/json'))
						throw new Error('Cloud proxy returned HTTP ' + response.status);
					return response.json();
				});
			}
			if (dev && mode === 'local') {
				return fetch('/__restflow/send', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					credentials: 'omit',
					body: JSON.stringify({ request, fields: formFields })
				}).then((response) => {
					if (!response.headers.get('content-type')?.includes('application/json'))
						throw new Error('Local mode requires RestFlow running on localhost via npm run dev.');
					return response.json();
				});
			}
			return sendRequest(url, prepareRequest(request, formFields));
		});
	}
</script>

<div class="builder">
	{#if $currentRequestStore}
		<div class="request-header">
			<input
				class="request-name-input"
				bind:value={request.name}
				on:input={sync}
				placeholder="Request Name"
			/>
			<select aria-label="Request mode" bind:value={mode}>
				<option value="browser">Browser</option>
				<option value="cloud">Cloud</option>
				{#if dev}<option value="local">Local mode (Node)</option>{/if}
			</select>
		</div>
		{#if mode === 'cloud'}
			<label
				>Send via RestFlow server <input
					type="password"
					autocomplete="off"
					placeholder="Cloud access key"
					aria-label="Cloud access key"
					bind:value={cloudKey}
				/></label
			>
		{/if}
		<div class="top">
			<select bind:value={request.method} on:change={sync}>
				<option>GET</option>
				<option>POST</option>
				<option>PUT</option>
				<option>PATCH</option>
				<option>DELETE</option>
				<option>HEAD</option>
				<option>OPTIONS</option>
			</select>

			<input
				class="url"
				bind:value={request.url}
				on:input={sync}
				placeholder="https://api.example.com/v1/resource"
			/>

			<button class="send primary" on:click={send} disabled={$responseStore?.loading}>
				{$responseStore?.loading ? 'Sending…' : 'Send'}
			</button>
		</div>

		<div class="tabs">
			<button
				class:active={request.bodyType === 'raw'}
				on:click={() => {
					request.bodyType = 'raw';
					sync();
				}}
			>
				Body (Raw)
			</button>
			<button
				class:active={request.bodyType === 'form'}
				on:click={() => {
					request.bodyType = 'form';
					sync();
				}}
			>
				Body (Form)
			</button>
		</div>

		<div class="body-content">
			{#if request.bodyType === 'raw'}
				<textarea
					rows="10"
					placeholder="Request Body (JSON, text, etc.)"
					bind:value={request.body}
					on:input={sync}
				>
				</textarea>
			{:else}
				<div class="form">
					{#each formFields as field, i (field)}
						<div class="form-row">
							<input placeholder="Key" bind:value={field.key} on:input={sync} />
							<input placeholder="Value" bind:value={field.value} on:input={sync} />
							<button class="danger" on:click={() => removeField(i)}>✕</button>
						</div>
					{/each}

					<button class="add" on:click={addField}> + Add Field </button>
				</div>
			{/if}
		</div>
	{:else}
		<div class="empty-state">
			<p>Select a request from the sidebar or create a new one.</p>
		</div>
	{/if}
</div>

<style>
	.builder {
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 16px;
		height: 100%;
		overflow-y: auto;
	}

	.request-header {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: -8px;
	}

	.request-name-input {
		min-width: 0;
		background: none;
		border: none;
		font-size: 18px;
		font-weight: 600;
		padding: 0;
		color: var(--text);
		width: 100%;
	}

	.request-name-input:focus {
		box-shadow: none;
	}

	.top {
		display: flex;
		gap: 8px;
	}

	.url {
		flex: 1;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	}

	.tabs {
		margin-top: 8px;
	}

	.body-content {
		flex: 1;
	}

	textarea {
		width: 100%;
		min-height: 200px;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		line-height: 1.5;
		padding: 12px;
	}

	.empty-state {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
		color: var(--muted);
	}

	.form {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.form-row {
		display: flex;
		gap: 8px;
	}

	.form-row input {
		flex: 1;
	}

	.add {
		align-self: flex-start;
		margin-top: 4px;
	}
</style>
