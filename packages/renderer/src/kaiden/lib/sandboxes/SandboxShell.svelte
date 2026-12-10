<script lang="ts">
import AddProjectDialog from './AddProjectDialog.svelte';
import SandboxSidebar from './SandboxSidebar.svelte';

let adding = $state(false);
</script>

<SandboxSidebar onaddproject={(): boolean => (adding = true)} />
{#if adding}
  <AddProjectDialog onclose={(): boolean => (adding = false)} />
{/if}
