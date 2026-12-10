<script lang="ts">
import { boundarySession as session } from './boundary-session.svelte';
import BoundaryOptionA from './BoundaryOptionA.svelte';
import BoundaryOptionB from './BoundaryOptionB.svelte';
import BoundaryOptionC from './BoundaryOptionC.svelte';

interface Props {
  option: string;
}

let { option }: Props = $props();

function report(action: string, err: unknown): void {
  console.error(action, err);
  session.error = `${action}: ${err instanceof Error ? err.message : String(err)}`;
}

// what the boundary is built from is read again whenever its input changes
$effect(() => {
  session.loadDefaults().catch((err: unknown) => report('Failed to load your defaults', err));
});
$effect(() => {
  session.loadTemplates(session.folder).catch((err: unknown) => report('Failed to load the templates', err));
});
$effect(() => {
  session.loadProfiles(session.gateway).catch((err: unknown) => report('Failed to load the credentials', err));
});
</script>

<div class="w-full h-full min-h-0 overflow-hidden bg-[var(--pd-content-bg)] text-[var(--pd-content-text)]">
  {#if option === 'b'}
    <BoundaryOptionB />
  {:else if option === 'c'}
    <BoundaryOptionC />
  {:else}
    <BoundaryOptionA />
  {/if}
</div>
