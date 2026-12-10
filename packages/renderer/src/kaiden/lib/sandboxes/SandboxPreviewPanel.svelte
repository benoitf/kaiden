<script lang="ts">
import { faPlay, faStop, faTerminal } from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';

import { BoundaryRunning } from '/@/kaiden/lib/boundary-demo/boundary-running.svelte';
import BoundaryRowLabel from '/@/kaiden/lib/boundary-demo/BoundaryRowLabel.svelte';

import type { SandboxRow } from './sandbox-view-model';
import { isLiveStatus, STATUS_INFO } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';
import SandboxMenu from './SandboxMenu.svelte';

interface Props {
  row?: SandboxRow;
}

let { row }: Props = $props();

// the live boundary of the selected sandbox, read from its gateway
const live = new BoundaryRunning();

$effect(() => {
  if (!row) return;
  live.select(row.sandbox.name, row.sandbox.gatewayName);
  if (row.status === 'running' || row.status === 'waiting') {
    live.refresh().catch((err: unknown) => console.error('Failed to read the sandbox boundary', err));
  }
});

function run(action: Promise<void>): void {
  action.catch((err: unknown) => console.error('Sandbox action failed', err));
}

const LABEL = 'mt-4 mb-1.5 text-[11px] font-bold uppercase tracking-wider opacity-60';
</script>

<aside
  class="flex flex-col w-[400px] shrink-0 min-h-0 border-l border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)] text-sm"
  aria-label="Sandbox preview">
  {#if row}
    {@const info = STATUS_INFO[row.status]}
    {@const busy = workspace.busy.includes(row.key)}
    <div class="px-5 pt-4 pb-3 border-b border-[var(--pd-content-card-border)]">
      <div class="flex items-center gap-2">
        <span class="flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-current text-xs font-semibold {info.text}">
          <span class="w-1.5 h-1.5 rounded-full {info.dot}"></span>{info.label}
        </span>
        <span class="flex-1"></span>
        {#if isLiveStatus(row.status)}
          <Button
            type="secondary"
            icon={faStop}
            disabled={busy}
            title="Stop the sandbox. Files and settings are kept."
            onclick={(): void => run(workspace.stop(row))}>Stop</Button>
        {:else}
          <Button type="secondary" icon={faPlay} disabled={busy} onclick={(): void => run(workspace.start(row))}
            >Start</Button>
        {/if}
        <SandboxMenu row={row} />
      </div>
      <h2 class="mt-2 text-lg font-bold text-[var(--pd-content-header)]">{row.sandbox.name}</h2>
      <p class="text-xs opacity-70 truncate" title={row.sandbox.sourcePath}>
        {row.project?.name ?? 'No project'}{row.sandbox.sourcePath ? ` · ${row.sandbox.sourcePath}` : ''}
      </p>
      <div class="mt-3">
        <Button icon={faTerminal} onclick={(): void => workspace.open(row)}>Open</Button>
      </div>
    </div>

    <div class="flex-1 min-h-0 overflow-auto px-5 pb-4">
      {#if row.waitingSession}
        <div class="mt-4 p-3 rounded-lg border border-[var(--pd-state-warning)]">
          <b class="block {STATUS_INFO.waiting.text}">Waiting for you</b>
          <span class="text-xs opacity-80">Reported by {row.agentName ?? 'the agent'} through ACP.</span>
          <div class="mt-2">
            <a class="underline text-xs" href="/acp-sessions/{encodeURIComponent(row.waitingSession.id)}"
              >Answer in the session</a>
          </div>
        </div>
      {/if}
      {#if row.sandbox.actionError}
        <p class="mt-4 text-xs {STATUS_INFO.error.text}" role="alert">{row.sandbox.actionError}</p>
      {/if}

      <div class={LABEL}>Agent</div>
      <div>{row.agentName ?? 'Unknown agent'}</div>

      <div class={LABEL}>Template</div>
      <div>{row.sandbox.template ?? 'Not started from a template'}</div>

      <div class={LABEL}>Gateway</div>
      <div class="font-mono text-xs">{row.sandbox.gatewayName}</div>

      {#if live.ready}
        <div class={LABEL}>Files</div>
        {#each live.files as f (f.key)}
          <div class="flex items-center gap-2 py-0.5"><BoundaryRowLabel row={f} /></div>
        {:else}
          <div class="text-xs opacity-60">No files from your machine.</div>
        {/each}

        <div class={LABEL}>Network</div>
        {#each live.net as n (n.key)}
          <div class="flex items-center gap-2 py-0.5"><BoundaryRowLabel row={n} /></div>
        {:else}
          <div class="text-xs opacity-60">Nothing can leave the sandbox.</div>
        {/each}
        {#if live.pending.length > 0}
          <p class="mt-1 text-xs {STATUS_INFO.waiting.text}">
            {live.pending.length} denied request{live.pending.length === 1 ? '' : 's'} waiting for a decision
          </p>
        {/if}

        <div class={LABEL}>Credentials</div>
        {#each live.secrets as name (name)}
          <div class="font-mono text-xs py-0.5">{name}</div>
        {:else}
          <div class="text-xs opacity-60">No credentials attached.</div>
        {/each}
        {#if live.error}
          <p class="mt-3 text-xs {STATUS_INFO.error.text}" role="alert">{live.error}</p>
        {/if}
      {:else}
        <p class="mt-4 text-xs opacity-60">Its boundary is shown while the sandbox is running.</p>
      {/if}
    </div>
  {:else}
    <div class="m-auto px-8 text-center opacity-70">
      <b class="block mb-1">No sandbox selected</b>
      <span class="text-xs">Select a sandbox to see its agent, what it can reach and how it is configured.</span>
    </div>
  {/if}
</aside>
