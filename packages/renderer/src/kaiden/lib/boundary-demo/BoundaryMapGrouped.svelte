<script lang="ts">
import {
  faBan,
  faChevronDown,
  faChevronRight,
  faDesktop,
  faFolder,
  faGlobe,
  faKey,
  faShieldHalved,
} from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { SvelteSet } from 'svelte/reactivity';

import AccessTag from './AccessTag.svelte';
import type { MapColumn, MapFilter, MapGroup } from './boundary-groups';
import { buildGroups, countFilter, filterGroups, FILTERS, isFlat, summary } from './boundary-groups';
import type { Boundary, Scope } from './boundary-model';
import { isLive } from './boundary-model';
import { SCOPES } from './boundary-scope';

interface Props {
  boundary: Pick<Boundary, 'files' | 'net' | 'creds' | 'equip'>;
  /** Name shown on the sandbox wall. */
  name?: string;
}

interface Wire {
  key: string;
  d: string;
  stroke: string;
  width: number;
}

let { boundary, name = 'Sandbox' }: Props = $props();

let view = $state<'map' | 'list'>('map');
let filter = $state<MapFilter>('all');
let search = $state('');
// groups opened by hand; while filtering or searching, groups with hits open by themselves
const opened = new SvelteSet<string>(['project']);

let canvas = $state<HTMLElement>();
let gateLeft = $state<HTMLElement>();
let gateRight = $state<HTMLElement>();
let innerWidth = $state(0);
let innerHeight = $state(0);
let wires = $state.raw<Wire[]>([]);

const all = $derived(buildGroups(boundary));
const narrowing = $derived(filter !== 'all' || search.trim() !== '');
const groups = $derived(filterGroups(all, filter, search));
const COLUMNS: { id: MapColumn; title: string; side: 'l' | 'r' | '' }[] = [
  { id: 'machine', title: 'Your machine', side: 'l' },
  { id: 'inside', title: 'Inside the sandbox', side: '' },
  { id: 'outside', title: 'Outside', side: 'r' },
];

function isOpen(group: MapGroup): boolean {
  if (narrowing) return group.items.length > 0;
  return isFlat(all, group.column) || opened.has(group.key);
}

function toggle(group: MapGroup): void {
  if (narrowing) return;
  if (!opened.delete(group.key)) opened.add(group.key);
}

function scopesOf(group: MapGroup): Scope[] {
  return [...new Set(group.items.map(i => i.row.src))];
}

// one wire per group, from its card to the gate: measured from the DOM once laid out
$effect(() => {
  if (view !== 'map' || !canvas || !gateLeft || !gateRight) return;
  if (innerWidth < 0 || innerHeight < 0) return;
  const cv = canvas.getBoundingClientRect();
  const out: Wire[] = [];
  for (const group of groups) {
    const node = canvas.querySelector<HTMLElement>(`[data-group="${group.key}"]`);
    const column = COLUMNS.find(c => c.id === group.column);
    if (!node || !column?.side || isOpen(group) === undefined) continue;
    const left = column.side === 'l';
    const b = node.getBoundingClientRect();
    const g = (left ? gateLeft : gateRight).getBoundingClientRect();
    const x1 = (left ? b.right : b.left) - cv.left;
    const y1 = b.top + Math.min(b.height / 2, 18) - cv.top;
    const x2 = (left ? g.left : g.right) - cv.left;
    const y2 = g.top + g.height / 2 - cv.top;
    const mx = (x1 + x2) / 2;
    const scopes = scopesOf(group);
    out.push({
      key: group.key,
      d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`,
      // mixed origins are drawn neutral
      stroke: scopes.length === 1 && scopes[0] ? SCOPES[scopes[0]].stroke : 'stroke-[var(--pd-content-card-border)]',
      width: 1.2 + Math.log2(group.items.length + 1) * 0.9,
    });
  }
  wires = out;
});

const SEG = 'h-7 px-3 rounded-md text-xs font-semibold';
const SEG_ON = 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]';
const CHIP = 'h-7 px-2.5 rounded-full border text-xs';
const ZONE_TITLE = 'flex items-center gap-1.5 mb-1 text-[11px] font-bold uppercase tracking-wider opacity-60';
const GATE =
  'absolute top-1/2 -mt-7 grid place-items-center w-6 h-14 rounded-md border-2 border-[var(--pd-button-primary-bg)] bg-[var(--pd-content-bg)]';
</script>

<svelte:window bind:innerWidth bind:innerHeight />

<div class="flex flex-col min-h-0 text-sm">
  <div class="flex flex-wrap items-center gap-2 mb-3">
    <div class="flex p-0.5 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
      <button class="{SEG} {view === 'map' ? SEG_ON : ''}" aria-pressed={view === 'map'} onclick={(): string => (view = 'map')}
        >Map</button>
      <button class="{SEG} {view === 'list' ? SEG_ON : ''}" aria-pressed={view === 'list'} onclick={(): string => (view = 'list')}
        >List</button>
    </div>
    <input
      class="h-8 w-56 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] text-sm"
      aria-label="Find in the boundary"
      placeholder="Find a host, folder, tool…"
      bind:value={search} />
    <span class="text-xs opacity-60">Show only</span>
    {#each FILTERS.filter(f => f.id !== 'all' && countFilter(all, f.id) > 0) as f (f.id)}
      <button
        class="{CHIP} {filter === f.id
          ? 'border-[var(--pd-button-primary-bg)] text-[var(--pd-content-header)]'
          : 'border-[var(--pd-content-card-border)] opacity-80'}"
        aria-pressed={filter === f.id}
        onclick={(): MapFilter => (filter = filter === f.id ? 'all' : f.id)}>{f.label} {countFilter(all, f.id)}</button>
    {/each}
  </div>

  {#if view === 'list'}
    <div
      class="grid grid-cols-[minmax(160px,1.4fr)_110px_130px_130px_minmax(120px,1fr)] rounded-xl overflow-hidden border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]"
      role="table"
      aria-label="Boundary items">
      <div class="contents text-[11px] font-bold uppercase tracking-wider opacity-60" role="row">
        <div class="px-3 py-2" role="columnheader">Item</div>
        <div class="px-3 py-2" role="columnheader">Access</div>
        <div class="px-3 py-2" role="columnheader">Decided by</div>
        <div class="px-3 py-2" role="columnheader">Changes apply</div>
        <div class="px-3 py-2" role="columnheader">Note</div>
      </div>
      {#each groups.filter(g => g.items.length > 0) as group (group.key)}
        {@const column = COLUMNS.find(c => c.id === group.column)}
        <div class="col-span-5 px-3 py-1.5 text-xs font-semibold border-t border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)]">
          {column?.title} · {group.title}
        </div>
        {#each group.items as item (item.row.key)}
          {@const live = isLive(item.row)}
          <div class="contents text-xs" role="row">
            <div class="px-3 py-1.5 truncate font-mono border-t border-[var(--pd-content-card-border)] {live ? '' : 'line-through opacity-50'}" role="cell">{item.row.label}</div>
            <div class="px-3 py-1.5 border-t border-[var(--pd-content-card-border)]" role="cell">
              {#if !live}
                not applied
              {:else if item.row.mode}
                {item.row.mode === 'rw' ? 'write' : 'read'}
              {:else if group.column === 'outside'}
                HTTPS
              {:else if group.key === 'vault'}
                injected at the gate
              {:else}
                available
              {/if}
            </div>
            <div class="px-3 py-1.5 border-t border-[var(--pd-content-card-border)] {SCOPES[item.row.src].text}" role="cell">
              {item.row.layer === 'me' ? 'My defaults' : SCOPES[item.row.src].label}
            </div>
            <div class="px-3 py-1.5 border-t border-[var(--pd-content-card-border)]" role="cell">
              {group.column === 'outside' ? 'live' : 'on restart'}
            </div>
            <div class="px-3 py-1.5 truncate border-t border-[var(--pd-content-card-border)] opacity-70" role="cell">
              {item.row.missing ?? item.row.note ?? (item.credential ? `uses ${item.credential}` : '')}
            </div>
          </div>
        {/each}
      {:else}
        <div class="col-span-5 px-3 py-6 text-center opacity-60 border-t border-[var(--pd-content-card-border)]">
          Nothing matches.
        </div>
      {/each}
    </div>
  {:else}
    <div class="relative grid grid-cols-[290px_minmax(280px,1fr)_320px] gap-x-14 items-start" bind:this={canvas}>
      <svg class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
        {#each wires as w (w.key)}
          <path d={w.d} class={w.stroke} fill="none" stroke-width={w.width} opacity="0.8" />
        {/each}
      </svg>
      {#each COLUMNS as column (column.id)}
        {@const flat = isFlat(all, column.id)}
        <div class="z-10 {column.id === 'inside' ? 'self-center' : ''}">
          {#if column.id === 'inside'}
            <div
              class="relative px-4 pt-5 pb-4 rounded-2xl border-[3px] border-[var(--pd-button-primary-bg)] bg-[var(--pd-content-card-inset-bg)]">
              <div
                class="absolute -top-3 left-4 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]">
                <Icon icon={faShieldHalved} size="xs" />Sandbox · {name}
              </div>
              <div class="{GATE} -left-3.5" title="Files gate" bind:this={gateLeft}><Icon icon={faFolder} size="xs" /></div>
              <div class="{GATE} -right-3.5" title="Network gate" bind:this={gateRight}><Icon icon={faKey} size="xs" /></div>
              {#each groups.filter(g => g.column === 'inside') as group (group.key)}
                <div class="mb-2">
                  <div class={ZONE_TITLE}>{group.title}</div>
                  <div class="flex flex-wrap gap-1.5">
                    {#each group.items as item (item.row.key)}
                      <span
                        class="inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] border border-[var(--pd-content-card-border)] bg-[var(--pd-content-bg)] {isLive(
                          item.row,
                        )
                          ? ''
                          : 'line-through opacity-50'}"
                        title={item.row.missing}>
                        <span class="w-2 h-2 rounded-full {SCOPES[item.row.src].bg}"></span>
                        {#if item.row.kind && group.key === 'environment'}<span class="opacity-60">{item.row.kind}</span>{/if}
                        {item.row.label}
                      </span>
                    {/each}
                  </div>
                </div>
              {/each}
              <p class="mt-2 text-[11px] opacity-60">OpenShell checks every request at the gates.</p>
            </div>
          {:else}
            <div class={ZONE_TITLE}><Icon icon={column.id === 'machine' ? faDesktop : faGlobe} size="xs" />{column.title}</div>
            {#each groups.filter(g => g.column === column.id) as group (group.key)}
              {@const open = isOpen(group)}
              {@const scopes = scopesOf(group)}
              <div
                class="mb-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] {narrowing &&
                group.items.length === 0
                  ? 'opacity-30'
                  : ''}"
                data-group={group.key}>
                {#if !flat}
                  <button
                    class="flex w-full items-center gap-2 px-2.5 h-9 text-left text-xs font-semibold"
                    aria-expanded={open}
                    onclick={(): void => toggle(group)}>
                    <span class="flex-1 truncate">{group.title}</span>
                    <span class="opacity-60"
                      >{narrowing ? `${group.items.length} of ${group.total}` : group.total}</span>
                    <span class="flex w-11 h-1.5 rounded-full overflow-hidden" title={scopes.map(s => SCOPES[s].label).join(' · ')}>
                      {#each scopes as s (s)}<span class="flex-1 {SCOPES[s].bg}"></span>{/each}
                    </span>
                    <Icon icon={open ? faChevronDown : faChevronRight} size="xs" />
                  </button>
                {/if}
                {#if open}
                  <div class="max-h-56 overflow-auto px-2.5 {flat ? 'py-1.5' : 'pb-1.5'}">
                    {#each group.items as item (item.row.key)}
                      <div
                        class="flex items-center gap-2 h-6 text-xs"
                        title={item.row.missing ?? `From: ${item.row.layer === 'me' ? 'My defaults' : SCOPES[item.row.src].long}`}>
                        <span class="w-2 h-2 rounded-full flex-none {SCOPES[item.row.src].bg}"></span>
                        <span class="flex-1 truncate font-mono {isLive(item.row) ? '' : 'line-through opacity-50'}">{item.row.label}</span>
                        {#if item.row.mode}<AccessTag kind={item.row.mode} text={item.row.mode === 'rw' ? 'write' : 'read'} />{/if}
                        {#if item.credential}
                          <span title="Credential {item.credential} is added here"><Icon icon={faKey} size="xs" /></span>
                        {/if}
                      </div>
                    {/each}
                  </div>
                {/if}
              </div>
            {/each}
            <div
              class="flex items-center gap-2 px-2.5 h-9 rounded-lg border border-dashed border-[var(--pd-state-error)] text-xs opacity-70">
              <Icon icon={faBan} size="xs" />{column.id === 'machine' ? 'everything else · invisible to the agent' : 'the rest of the internet · closed by default'}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  <p class="mt-3 text-xs opacity-70" role="status">{summary(all)}</p>
</div>
