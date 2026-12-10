<script lang="ts">
import { faTableColumns } from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';

import AgentWorkspaceDetails from '/@/kaiden/lib/agent-workspaces/AgentWorkspaceDetails.svelte';

import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';
import SandboxInfoPanel from './SandboxInfoPanel.svelte';

interface Props {
  workspaceId: string;
}

let { workspaceId }: Props = $props();

const row = $derived(workspace.rows.find(r => r.sandbox.id === workspaceId));
</script>

<div class="relative flex w-full h-full min-h-0">
  <div class="flex-1 min-w-0 h-full">
    <AgentWorkspaceDetails workspaceId={workspaceId} />
  </div>
  {#if row && workspace.ui.panel}
    <SandboxInfoPanel row={row} />
  {/if}
  <button
    class="absolute bottom-2 right-2 grid place-items-center w-8 h-8 rounded-md border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] hover:bg-[var(--pd-content-card-hover-bg)]"
    title={workspace.ui.panel ? 'Hide the information panel' : 'Show the information panel'}
    aria-pressed={workspace.ui.panel}
    onclick={(): void => workspace.togglePanel()}><Icon icon={faTableColumns} size="sm" /></button>
</div>
