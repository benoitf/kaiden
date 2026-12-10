<script lang="ts">
import { faPlus, faTableColumns } from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { router } from 'tinro';

import type { SandboxFilter, SandboxRow } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';
import SandboxPreviewPanel from './SandboxPreviewPanel.svelte';
import SandboxTable from './SandboxTable.svelte';

interface Props {
  filter?: SandboxFilter;
}

let { filter }: Props = $props();

let selectedKey = $state<string>();
const selected = $derived(workspace.rows.find(r => r.key === selectedKey));
</script>

<div class="flex w-full h-full min-h-0 bg-[var(--pd-content-bg)] text-[var(--pd-content-text)]">
  <div class="flex-1 min-w-0 overflow-auto px-7 py-5">
    <div class="flex items-center gap-3 mb-4">
      <div class="flex-1">
        <h1 class="text-xl font-bold text-[var(--pd-content-header)]">{filter === 'waiting' ? 'Waiting' : 'Sandboxes'}</h1>
        {#if filter === 'waiting'}
          <p class="text-xs opacity-70">
            Agents that asked you something. Only known for sessions connected through ACP.
          </p>
        {/if}
      </div>
      <Button icon={faPlus} onclick={(): void => router.goto('/agent-workspaces/new')}>New sandbox</Button>
      <button
        class="grid place-items-center w-8 h-8 rounded-md hover:bg-[var(--pd-content-card-hover-bg)]"
        title={workspace.ui.panel ? 'Hide the sandbox panel' : 'Show the sandbox panel'}
        aria-pressed={workspace.ui.panel}
        onclick={(): void => workspace.togglePanel()}><Icon icon={faTableColumns} size="sm" /></button>
    </div>
    <SandboxTable
      rows={workspace.rows}
      filter={filter}
      selectedKey={selectedKey}
      onselect={(row: SandboxRow): string => (selectedKey = row.key)} />
  </div>
  {#if workspace.ui.panel}
    <SandboxPreviewPanel row={selected} />
  {/if}
</div>
