<script lang="ts">
import {
  faArrowRotateRight,
  faClone,
  faCopy,
  faEllipsisVertical,
  faLayerGroup,
  faPlay,
  faStop,
  faTerminal,
  faThumbtack,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import { DropdownMenu } from '@podman-desktop/ui-svelte';
import { router } from 'tinro';

import { withConfirmation } from '/@/lib/dialogs/messagebox-utils';
import ListItemButtonIcon from '/@/lib/ui/ListItemButtonIcon.svelte';

import type { SandboxRow } from './sandbox-view-model';
import { isLiveStatus } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';

interface Props {
  row: SandboxRow;
}

let { row }: Props = $props();
const live = $derived(isLiveStatus(row.status));
const pinned = $derived(workspace.ui.pinned.includes(row.key));

function run(action: Promise<void>): void {
  action.catch((err: unknown) => console.error(`Action on sandbox ${row.sandbox.name} failed`, err));
}

function copyName(): void {
  window
    .clipboardWriteText(row.sandbox.name)
    .catch((err: unknown) => console.error('Failed to copy the sandbox name', err));
}
</script>

<DropdownMenu icon={faEllipsisVertical} title="More actions for {row.sandbox.name}">
  <ListItemButtonIcon title="Open" icon={faTerminal} menu={true} onClick={(): void => workspace.open(row)} />
  {#if live}
    <ListItemButtonIcon title="Stop" icon={faStop} menu={true} onClick={(): void => run(workspace.stop(row))} />
  {:else}
    <ListItemButtonIcon title="Start" icon={faPlay} menu={true} onClick={(): void => run(workspace.start(row))} />
  {/if}
  <ListItemButtonIcon
    title="Restart"
    icon={faArrowRotateRight}
    menu={true}
    enabled={live}
    onClick={(): void => run(workspace.restart(row))} />
  <ListItemButtonIcon
    title={pinned ? 'Unpin' : 'Pin to top'}
    icon={faThumbtack}
    menu={true}
    onClick={(): void => workspace.togglePin(row)} />
  <ListItemButtonIcon
    title="Clone"
    icon={faClone}
    menu={true}
    onClick={(): void => router.goto(`/agent-workspaces/new?from=${encodeURIComponent(row.key)}`)} />
  <ListItemButtonIcon
    title="Save as template…"
    icon={faLayerGroup}
    menu={true}
    onClick={(): void => router.goto(`/sandbox-templates/new?sandbox=${encodeURIComponent(row.key)}`)} />
  <ListItemButtonIcon title="Copy name" icon={faCopy} menu={true} onClick={copyName} />
  <ListItemButtonIcon
    title="Delete sandbox…"
    icon={faTrash}
    menu={true}
    onClick={(): void => withConfirmation(() => run(workspace.remove(row)), `delete sandbox ${row.sandbox.name}`)} />
</DropdownMenu>
