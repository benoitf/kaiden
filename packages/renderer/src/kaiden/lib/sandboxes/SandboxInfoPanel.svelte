<script lang="ts">
import { faArrowsRotate, faBan, faPlay, faStop, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';

import { BoundaryRunning } from '/@/kaiden/lib/boundary-demo/boundary-running.svelte';
import BoundaryRowLabel from '/@/kaiden/lib/boundary-demo/BoundaryRowLabel.svelte';
import type { SandboxChanges } from '/@api/sandbox-changes-info';
import type { SandboxPendingRequest } from '/@api/sandbox-network-info';

import type { SandboxRow } from './sandbox-view-model';
import { isLiveStatus, STATUS_INFO } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';
import SandboxMenu from './SandboxMenu.svelte';

interface Props {
  row: SandboxRow;
}

type PanelTab = 'overview' | 'configuration' | 'network';

let { row }: Props = $props();

const REFRESH_MS = 5_000;
const TABS: { id: PanelTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'configuration', label: 'Configuration' },
  { id: 'network', label: 'Network' },
];

let tab = $state<PanelTab>('overview');
let changes = $state.raw<SandboxChanges>();
let changesError = $state('');
let loadingChanges = $state(false);
let newHost = $state('');

// the live boundary of this sandbox, read from its gateway
const live = new BoundaryRunning();
const info = $derived(STATUS_INFO[row.status]);
const ready = $derived(row.status === 'running' || row.status === 'waiting');
const busy = $derived(workspace.busy.includes(row.key));

function report(action: string, promise: Promise<unknown>): void {
  promise.catch((err: unknown) => console.error(`${action} failed`, err));
}

async function loadChanges(): Promise<void> {
  loadingChanges = true;
  try {
    changes = await window.getSandboxChanges(row.sandbox.name, row.sandbox.gatewayName, row.sandbox.sourcePath);
    changesError = '';
  } catch (err: unknown) {
    console.error(`Failed to read the changes of sandbox ${row.sandbox.name}`, err);
    changesError = err instanceof Error ? err.message : String(err);
  } finally {
    loadingChanges = false;
  }
}

function allow(e?: SubmitEvent): void {
  e?.preventDefault();
  report('Allow host', live.allowHost(newHost));
  newHost = '';
}

function approve(request: SandboxPendingRequest): void {
  report('Allow request', live.approve(request));
}

// the boundary and the changes are read while the sandbox runs, and kept fresh
$effect(() => {
  live.select(row.sandbox.name, row.sandbox.gatewayName);
  if (!ready) return;
  const refresh = (): void => report('Refresh sandbox boundary', live.refresh());
  refresh();
  report('Read sandbox changes', loadChanges());
  const timer = setInterval(refresh, REFRESH_MS);
  return (): void => clearInterval(timer);
});

const LABEL = 'mt-4 mb-1.5 text-[11px] font-bold uppercase tracking-wider opacity-60';
const TAB = 'flex-1 h-9 border-b-2 text-xs';
const TAB_ON = 'border-[var(--pd-button-primary-bg)] font-semibold text-[var(--pd-content-header)]';
const ICON_BTN =
  'grid place-items-center w-6 h-6 rounded-md hover:bg-[var(--pd-content-card-hover-bg)] disabled:opacity-40';
</script>

<aside
  class="flex flex-col w-[400px] shrink-0 h-full min-h-0 border-l border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)] text-sm text-[var(--pd-content-text)]"
  aria-label="Sandbox information">
  <div class="flex items-center gap-2 px-4 h-12 border-b border-[var(--pd-content-card-border)]">
    <span class="flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-current text-xs font-semibold {info.text}">
      <span class="w-1.5 h-1.5 rounded-full {info.dot}"></span>{info.label}
    </span>
    <span class="flex-1 truncate text-xs opacity-70">{row.project?.name ?? 'No project'} · {row.agentName ?? 'agent'}</span>
    {#if isLiveStatus(row.status)}
      <Button
        type="secondary"
        icon={faStop}
        disabled={busy}
        title="Stop the sandbox. Files and settings are kept."
        onclick={(): void => report('Stop sandbox', workspace.stop(row))}>Stop</Button>
    {:else}
      <Button type="secondary" icon={faPlay} disabled={busy} onclick={(): void => report('Start sandbox', workspace.start(row))}
        >Start</Button>
    {/if}
    <SandboxMenu row={row} />
  </div>

  <div class="flex px-2 border-b border-[var(--pd-content-card-border)]" role="tablist">
    {#each TABS as t (t.id)}
      <button
        class="{TAB} {tab === t.id ? TAB_ON : 'border-transparent opacity-70'}"
        role="tab"
        aria-selected={tab === t.id}
        onclick={(): PanelTab => (tab = t.id)}>
        {t.label}{#if t.id === 'network' && live.pending.length > 0}
          <span class="ml-1 px-1.5 rounded-full text-[10px] font-bold bg-[var(--pd-state-warning)] text-[var(--pd-content-bg)]"
            >{live.pending.length}</span>
        {/if}
      </button>
    {/each}
  </div>

  <div class="flex-1 min-h-0 overflow-auto px-4 pb-4">
    {#if row.sandbox.actionError}
      <p class="mt-3 text-xs {STATUS_INFO.error.text}" role="alert">{row.sandbox.actionError}</p>
    {/if}

    {#if tab === 'overview'}
      {#if row.waitingSession}
        <div class="mt-4 p-3 rounded-lg border border-[var(--pd-state-warning)]">
          <b class="block {STATUS_INFO.waiting.text}">Waiting for you</b>
          <span class="text-xs opacity-80">Reported by {row.agentName ?? 'the agent'} through ACP.</span>
          <a class="block mt-2 underline text-xs" href="/acp-sessions/{encodeURIComponent(row.waitingSession.id)}"
            >Answer in the session</a>
        </div>
      {/if}

      <div class="{LABEL} flex items-center">
        <span class="flex-1">Changes</span>
        <button
          class={ICON_BTN}
          title="Refresh"
          aria-label="Refresh changes"
          disabled={!ready || loadingChanges}
          onclick={(): void => report('Read sandbox changes', loadChanges())}><Icon icon={faArrowsRotate} size="xs" /></button>
      </div>
      {#if !ready}
        <p class="text-xs opacity-60">Changes are read while the sandbox is running.</p>
      {:else if changesError}
        <p class="text-xs {STATUS_INFO.error.text}" role="alert">{changesError}</p>
      {:else if !changes}
        <p class="text-xs opacity-60">Reading…</p>
      {:else if !changes.git}
        <p class="text-xs opacity-60">The project folder is not a git repository, so there is nothing to compare with.</p>
      {:else}
        <p class="text-xs opacity-80">
          {changes.files.length} file{changes.files.length === 1 ? '' : 's'} changed{changes.branch
            ? ` on ${changes.branch}`
            : ''}
        </p>
        {#each changes.files as f (f.path)}
          <div class="flex items-center gap-2 py-0.5 text-xs">
            <span class="flex-1 truncate font-mono" title={f.path}>{f.path}</span>
            {#if f.untracked}
              <span class="opacity-60">new</span>
            {:else}
              {#if f.added !== undefined}<span class="text-[var(--pd-state-success)]">+{f.added}</span>{/if}
              {#if f.removed !== undefined}<span class="text-[var(--pd-state-error)]">−{f.removed}</span>{/if}
            {/if}
          </div>
        {/each}
      {/if}
    {:else if tab === 'configuration'}
      <div class={LABEL}>Agent</div>
      <div>{row.agentName ?? 'Unknown agent'}</div>
      <div class={LABEL}>Sandbox template</div>
      <div>{row.sandbox.template ?? 'Not started from a template'}</div>
      <div class={LABEL}>Gateway</div>
      <div class="font-mono text-xs">{row.sandbox.gatewayName}</div>
      <div class={LABEL}>Files · fixed until the sandbox restarts</div>
      {#each live.files as f (f.key)}
        <div class="flex items-center gap-2 py-0.5"><BoundaryRowLabel row={f} /></div>
      {:else}
        <p class="text-xs opacity-60">{ready ? 'No files from your machine.' : 'Shown while the sandbox is running.'}</p>
      {/each}
      <div class={LABEL}>Credentials · the agent never sees the secret</div>
      {#each live.secrets as name (name)}
        <div class="font-mono text-xs py-0.5">{name}</div>
      {:else}
        <p class="text-xs opacity-60">No credentials attached.</p>
      {/each}
    {:else}
      {#if live.pending.length > 0}
        <div class={LABEL}>Denied · waiting for your decision</div>
        {#each live.pending as request (request.id)}
          <div class="p-2.5 mb-2 rounded-lg border border-[var(--pd-state-warning)]">
            <span class="block truncate font-mono text-xs">{request.hosts.join(', ') || 'unknown destination'}</span>
            <span class="block text-[11px] opacity-70">
              {#if request.binary}by {request.binary} ·{/if}
              {request.hitCount} attempt{request.hitCount === 1 ? '' : 's'}
            </span>
            {#if request.error}<span class="block text-[11px] {STATUS_INFO.error.text}">{request.error}</span>{/if}
            <div class="flex gap-1.5 mt-2">
              <Button disabled={live.busy} onclick={(): void => approve(request)}>Allow</Button>
              <Button
                type="secondary"
                icon={faBan}
                disabled={live.busy}
                onclick={(): void => report('Keep request blocked', live.reject(request))}>Keep blocked</Button>
            </div>
          </div>
        {/each}
      {/if}

      <div class={LABEL}>Allowed · changes apply immediately</div>
      {#each live.net as n (n.key)}
        <div class="group flex items-center gap-2 py-0.5">
          <div class="flex flex-1 min-w-0 items-center gap-2"><BoundaryRowLabel row={n} /></div>
          {#if !n.locked && n.id}
            {@const host = n.id}
            <button
              class={ICON_BTN}
              title="Remove now"
              aria-label="Remove {host}"
              disabled={live.busy}
              onclick={(): void => report('Remove host', live.removeHost(host))}><Icon icon={faXmark} size="xs" /></button>
          {/if}
        </div>
      {:else}
        <p class="text-xs opacity-60">{ready ? 'Nothing can leave the sandbox.' : 'Shown while the sandbox is running.'}</p>
      {/each}
      <p class="mt-1 text-xs opacity-60">Everything else is blocked.</p>

      <form class="flex gap-1.5 mt-3" onsubmit={allow}>
        <input
          class="flex-1 min-w-0 h-8 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-bg)] text-xs"
          aria-label="Host to allow"
          placeholder="example.com"
          disabled={!ready || live.busy}
          bind:value={newHost} />
        <Button disabled={!ready || live.busy || !newHost.trim()} onclick={(): void => allow()}>Allow a host</Button>
      </form>
      {#if live.error}
        <p class="mt-3 text-xs {STATUS_INFO.error.text}" role="alert">{live.error}</p>
      {/if}
    {/if}
  </div>
</aside>
