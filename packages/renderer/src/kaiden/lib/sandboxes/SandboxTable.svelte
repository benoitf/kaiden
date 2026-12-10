<script lang="ts">
import { faBox, faFolder, faPlay, faPlus, faStop, faTerminal } from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';

import type { SandboxFilter, SandboxRow } from './sandbox-view-model';
import { countByFilter, filterRows, groupRows, isLiveStatus, NO_PROJECT, STATUS_INFO } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';
import SandboxMenu from './SandboxMenu.svelte';

interface Props {
  rows: SandboxRow[];
  /** Fixed filter (the Waiting view); the tabs are hidden. */
  filter?: SandboxFilter;
  /** True on a project page: rows are not grouped by project. */
  singleProject?: boolean;
  selectedKey?: string;
  onselect: (row: SandboxRow) => void;
}

let { rows, filter, singleProject = false, selectedKey, onselect }: Props = $props();

let tab = $state<SandboxFilter>('all');
let search = $state('');

const counts = $derived(countByFilter(rows));
const active = $derived(filter ?? tab);
const grouping = $derived(singleProject ? 'status' : workspace.ui.grouping);
const groups = $derived(groupRows(filterRows(rows, { filter: active, search }), grouping));
const TABS: { id: SandboxFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'running', label: 'Running' },
  { id: 'stopped', label: 'Stopped' },
];

function run(row: SandboxRow, action: Promise<void>): void {
  action.catch((err: unknown) => console.error(`Action on sandbox ${row.sandbox.name} failed`, err));
}

const SEG = 'h-7 px-3 rounded-md text-xs font-semibold';
const SEG_ON = 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]';
const ICON_BTN =
  'grid place-items-center w-7 h-7 rounded-md hover:bg-[var(--pd-content-card-hover-bg)] disabled:opacity-40';
</script>

<div class="flex items-center gap-2 mb-3">
  {#if !filter}
    <div class="flex p-0.5 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
      {#each TABS.filter(t => t.id === 'all' || counts[t.id] > 0 || tab === t.id) as t (t.id)}
        <button class="{SEG} {tab === t.id ? SEG_ON : ''}" aria-pressed={tab === t.id} onclick={(): string => (tab = t.id)}
          >{t.label} {counts[t.id]}</button>
      {/each}
    </div>
  {/if}
  {#if !singleProject}
    <div
      class="flex p-0.5 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]"
      title="Group the list">
      <button
        class="{SEG} {grouping === 'status' ? SEG_ON : ''}"
        aria-pressed={grouping === 'status'}
        onclick={(): void => workspace.setGrouping('status')}>Status</button>
      <button
        class="{SEG} {grouping === 'project' ? SEG_ON : ''}"
        aria-pressed={grouping === 'project'}
        onclick={(): void => workspace.setGrouping('project')}>Project</button>
    </div>
  {/if}
  <input
    class="ml-auto h-8 w-56 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] text-sm"
    aria-label="Search sandboxes"
    placeholder="Search"
    bind:value={search} />
</div>

<div
  class="grid grid-cols-[minmax(150px,1.25fr)_128px_minmax(140px,1.3fr)_108px] rounded-xl overflow-hidden border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] text-sm"
  role="table"
  aria-label="Sandboxes">
  <div class="contents text-[11px] font-bold uppercase tracking-wider opacity-60" role="row">
    <div class="px-3 py-2" role="columnheader">Sandbox</div>
    <div class="px-3 py-2" role="columnheader">Agent</div>
    <div class="px-3 py-2" role="columnheader">Activity</div>
    <div class="px-3 py-2" role="columnheader">Actions</div>
  </div>
  {#each groups as group (group.key)}
    <div
      class="col-span-4 flex items-center gap-2 px-3 py-1.5 text-xs font-semibold border-t border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)]">
      {#if grouping === 'project'}
        <Icon icon={group.key === NO_PROJECT ? faBox : faFolder} size="xs" />
        <span class="flex-1">{group.label}</span>
        {#if group.project}
          <a
            class="flex items-center gap-1 font-normal opacity-70 hover:opacity-100"
            href="/agent-workspaces/new?project={encodeURIComponent(group.project.id)}">
            <Icon icon={faPlus} size="xs" />New sandbox here
          </a>
        {/if}
      {:else}
        <span>{group.label} · {group.rows.length}</span>
      {/if}
    </div>
    {#each group.rows as row (row.key)}
      {@const live = isLiveStatus(row.status)}
      {@const busy = workspace.busy.includes(row.key)}
      <div
        class="contents cursor-pointer"
        role="row"
        tabindex="0"
        aria-selected={selectedKey === row.key}
        title="Double-click to open"
        onclick={(): void => onselect(row)}
        ondblclick={(): void => workspace.open(row)}
        onkeydown={(e): void => {
          if (e.key === 'Enter') workspace.open(row);
        }}>
        <div
          class="flex items-center gap-2 min-w-0 px-3 h-14 border-t border-l-[3px] border-t-[var(--pd-content-card-border)] {selectedKey ===
          row.key
            ? 'border-l-[var(--pd-button-primary-bg)] bg-[var(--pd-content-card-hover-bg)]'
            : 'border-l-transparent'}"
          role="cell">
          <span
            class="w-2 h-2 rounded-full flex-none {STATUS_INFO[row.status].dot} {row.status === 'waiting'
              ? 'animate-pulse'
              : ''}"
            title={STATUS_INFO[row.status].label}></span>
          <span class="min-w-0">
            <span class="block truncate font-semibold text-[var(--pd-content-header)]">{row.sandbox.name}</span>
            <span class="block truncate text-[11px] opacity-60">
              {#if singleProject || grouping === 'project'}
                {row.sandbox.gatewayName}
              {:else}
                {row.project?.name ?? 'No project'} · {row.sandbox.gatewayName}
              {/if}
            </span>
          </span>
        </div>
        <div
          class="flex items-center px-3 h-14 truncate border-t border-[var(--pd-content-card-border)] {selectedKey === row.key
            ? 'bg-[var(--pd-content-card-hover-bg)]'
            : ''}"
          role="cell">
          {row.agentName ?? '—'}
        </div>
        <div
          class="flex flex-col justify-center min-w-0 px-3 h-14 border-t border-[var(--pd-content-card-border)] {selectedKey ===
          row.key
            ? 'bg-[var(--pd-content-card-hover-bg)]'
            : ''}"
          role="cell">
          <span
            class="truncate {row.status === 'waiting' ? `font-semibold ${STATUS_INFO.waiting.text}` : ''} {row.sandbox
              .actionError
              ? STATUS_INFO.error.text
              : ''}"
            title={row.activity}>{row.activity}</span>
        </div>
        <div
          class="flex items-center gap-0.5 px-2 h-14 border-t border-[var(--pd-content-card-border)] {selectedKey === row.key
            ? 'bg-[var(--pd-content-card-hover-bg)]'
            : ''}"
          role="cell">
          {#if live}
            <button
              class={ICON_BTN}
              title="Open terminal"
              aria-label="Open terminal of {row.sandbox.name}"
              onclick={(e): void => {
                e.stopPropagation();
                workspace.open(row);
              }}><Icon icon={faTerminal} size="xs" /></button>
            <button
              class={ICON_BTN}
              title="Stop"
              aria-label="Stop {row.sandbox.name}"
              disabled={busy}
              onclick={(e): void => {
                e.stopPropagation();
                run(row, workspace.stop(row));
              }}><Icon icon={faStop} size="xs" /></button>
          {:else}
            <button
              class={ICON_BTN}
              title="Start"
              aria-label="Start {row.sandbox.name}"
              disabled={busy}
              onclick={(e): void => {
                e.stopPropagation();
                run(row, workspace.start(row));
              }}><Icon icon={faPlay} size="xs" /></button>
          {/if}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <span onclick={(e): void => e.stopPropagation()}><SandboxMenu row={row} /></span>
        </div>
      </div>
    {/each}
  {:else}
    <div class="col-span-4 px-3 py-6 text-center opacity-60 border-t border-[var(--pd-content-card-border)]">
      {rows.length > 0 ? 'No sandbox matches.' : 'No sandbox yet.'}
    </div>
  {/each}
</div>
