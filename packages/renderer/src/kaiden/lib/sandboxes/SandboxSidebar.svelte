<script lang="ts">
import {
  faAnglesLeft,
  faAnglesRight,
  faBox,
  faChevronDown,
  faChevronRight,
  faFolder,
  faInbox,
  faLayerGroup,
  faPlus,
  faShieldHalved,
  faThumbtack,
} from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { router } from 'tinro';

import { NO_PROJECT, STATUS_INFO } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';
import SandboxMenu from './SandboxMenu.svelte';

interface Props {
  onaddproject: () => void;
}

let { onaddproject }: Props = $props();

const path = $derived($router.path);
const mini = $derived(workspace.ui.mini);

const ITEM = 'flex items-center gap-2 h-8 px-2 rounded-md text-sm hover:bg-[var(--pd-content-card-hover-bg)]';
const ACTIVE = 'bg-[var(--pd-content-card-hover-bg)] text-[var(--pd-content-header)] font-semibold';

function projectUrl(key: string): string {
  return `/projects/${encodeURIComponent(key)}`;
}
</script>

<nav
  class="flex flex-col h-full min-h-0 shrink-0 border-r border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)] text-[var(--pd-content-text)] {mini
    ? 'w-12'
    : 'w-60'}"
  aria-label="Sandboxes navigation">
  <div class="flex items-center gap-2 h-10 px-2">
    {#if !mini}<span class="flex-1 px-1 text-sm font-bold text-[var(--pd-content-header)]">Sandboxes</span>{/if}
    <button
      class="grid place-items-center w-8 h-8 rounded-md hover:bg-[var(--pd-content-card-hover-bg)]"
      title={mini ? 'Expand sidebar' : 'Collapse sidebar'}
      aria-label={mini ? 'Expand sidebar' : 'Collapse sidebar'}
      onclick={(): void => workspace.toggleMini()}>
      <Icon icon={mini ? faAnglesRight : faAnglesLeft} size="xs" />
    </button>
  </div>

  <div class="flex flex-col gap-0.5 px-2">
    <a
      class="{ITEM} {path === '/agent-workspaces/waiting' ? ACTIVE : ''}"
      href="/agent-workspaces/waiting"
      title="Agents that asked you something. Only known for sessions connected through ACP.">
      <Icon icon={faInbox} size="sm" />
      {#if !mini}
        <span class="flex-1">Waiting</span>
        {#if workspace.counts.waiting > 0}
          <span class="px-1.5 rounded-full text-[11px] font-bold bg-[var(--pd-state-warning)] text-[var(--pd-content-bg)]"
            >{workspace.counts.waiting}</span>
        {/if}
      {/if}
    </a>
    <a class="{ITEM} {path === '/agent-workspaces' || path === '/agent-workspaces/' ? ACTIVE : ''}" href="/agent-workspaces">
      <Icon icon={faShieldHalved} size="sm" />
      {#if !mini}<span class="flex-1">All sandboxes</span>{/if}
    </a>
    <a class="{ITEM} {path.startsWith('/sandbox-templates') ? ACTIVE : ''}" href="/sandbox-templates">
      <Icon icon={faLayerGroup} size="sm" />
      {#if !mini}<span class="flex-1">Sandbox templates</span>{/if}
    </a>
  </div>

  <div class="flex items-center gap-2 h-8 mt-3 px-3">
    {#if !mini}<span class="flex-1 text-[11px] font-bold uppercase tracking-wider opacity-60">Projects</span>{/if}
    <button
      class="grid place-items-center w-6 h-6 rounded-md hover:bg-[var(--pd-content-card-hover-bg)]"
      title="Add a project"
      aria-label="Add a project"
      onclick={onaddproject}>
      <Icon icon={faPlus} size="xs" />
    </button>
  </div>

  <div class="flex-1 min-h-0 overflow-auto px-2 pb-2">
    {#each workspace.tree as node (node.key)}
      {@const open = !workspace.ui.collapsed.includes(node.key)}
      {@const waiting = node.rows.filter(r => r.status === 'waiting').length}
      <div class="group flex items-center gap-1 h-8 rounded-md {path === projectUrl(node.key) ? ACTIVE : ''}">
        {#if !mini}
          <button
            class="grid place-items-center w-5 h-8 opacity-60 hover:opacity-100"
            title={open ? 'Collapse' : 'Expand'}
            aria-label="{open ? 'Collapse' : 'Expand'} {node.label}"
            aria-expanded={open}
            onclick={(): void => workspace.toggleCollapsed(node.key)}>
            <Icon icon={open ? faChevronDown : faChevronRight} size="xs" />
          </button>
        {/if}
        <a
          class="flex flex-1 min-w-0 items-center gap-2 h-8 px-1 rounded-md text-sm hover:bg-[var(--pd-content-card-hover-bg)]"
          href={projectUrl(node.key)}
          title={node.project?.folder ?? 'Sandboxes started without a project'}>
          <Icon icon={node.key === NO_PROJECT ? faBox : faFolder} size="sm" />
          {#if !mini}
            <span class="flex-1 truncate">{node.label}</span>
            {#if node.project?.pinned}<Icon icon={faThumbtack} size="xs" class="opacity-50" />{/if}
          {/if}
          {#if waiting > 0 && (mini || !open)}
            <span class="w-2 h-2 rounded-full {STATUS_INFO.waiting.dot}" title="{waiting} waiting for you"></span>
          {/if}
        </a>
        {#if !mini && node.project}
          <a
            class="grid place-items-center w-6 h-6 rounded-md opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-[var(--pd-content-card-hover-bg)]"
            href="/agent-workspaces/new?project={encodeURIComponent(node.project.id)}"
            title="Start a sandbox in {node.label}"
            aria-label="Start a sandbox in {node.label}">
            <Icon icon={faPlus} size="xs" />
          </a>
        {/if}
      </div>
      {#if open && !mini}
        {#each node.rows as row (row.key)}
          <div
            class="group flex items-center h-7 pl-6 rounded-md hover:bg-[var(--pd-content-card-hover-bg)] {path.startsWith(
              `/agent-workspaces/${encodeURIComponent(row.sandbox.id)}/`,
            )
              ? ACTIVE
              : ''}">
            <a
              class="flex flex-1 min-w-0 items-center gap-2 text-[13px]"
              href="/agent-workspaces/{encodeURIComponent(row.sandbox.id)}/terminal-agent"
              title="{row.sandbox.name} · {STATUS_INFO[row.status].label}{row.agentName ? ` · ${row.agentName}` : ''}">
              <span class="w-2 h-2 rounded-full flex-none {STATUS_INFO[row.status].dot}"></span>
              <span class="truncate">{row.displayName}</span>
              {#if workspace.ui.pinned.includes(row.key)}<Icon icon={faThumbtack} size="xs" class="opacity-50" />{/if}
            </a>
            <span class="opacity-0 group-hover:opacity-100 focus-within:opacity-100"><SandboxMenu row={row} /></span>
          </div>
        {/each}
      {/if}
    {:else}
      {#if !mini}
        <p class="px-2 py-2 text-xs opacity-60">No project yet. Add one to start sandboxes on its code.</p>
      {/if}
    {/each}
  </div>
</nav>
