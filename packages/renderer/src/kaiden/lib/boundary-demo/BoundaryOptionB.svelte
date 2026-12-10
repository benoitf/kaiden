<script lang="ts">
import {
  faBan,
  faCircleInfo,
  faDesktop,
  faFolder,
  faGlobe,
  faKey,
  faLayerGroup,
  faLock,
  faRobot,
  faShieldHalved,
  faTerminal,
} from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { SvelteSet } from 'svelte/reactivity';
import { router } from 'tinro';

import type { SandboxPendingRequest } from '/@api/sandbox-network-info';
import type { SandboxTemplateInfo, SandboxTemplateSaveOptions } from '/@api/sandbox-template-info';

import AccessTag from './AccessTag.svelte';
import type { BoundaryRow, Scope } from './boundary-model';
import { isLive, sentence } from './boundary-model';
import { boundaryRunning as running } from './boundary-running.svelte';
import { SCOPES } from './boundary-scope';
import { boundarySession as session } from './boundary-session.svelte';
import BoundaryMapNode from './BoundaryMapNode.svelte';
import BoundaryPickers from './BoundaryPickers.svelte';
import BoundaryStart from './BoundaryStart.svelte';
import ScopeChip from './ScopeChip.svelte';

interface Wire {
  key: string;
  d: string;
  stroke: string;
  width: number;
  dash: string;
  opacity: number;
}

type Remember = 'sandbox' | SandboxTemplateSaveOptions['scope'];

const TEMPLATE_SCOPES: SandboxTemplateInfo['scope'][] = ['repo', 'user', 'builtin'];
const PENDING_PREFIX = 'pending:';
const REFRESH_MS = 5_000;

let live = $state(false);
let focus = $state<string>();
let choosing = $state<SandboxPendingRequest>();
let newHost = $state('');
let saving = $state(false);
let saveName = $state('');
let saveScope = $state<SandboxTemplateSaveOptions['scope']>('user');
const hidden = new SvelteSet<Scope>();

let canvas = $state<HTMLElement>();
let gateLeft = $state<HTMLElement>();
let gateRight = $state<HTMLElement>();
let innerWidth = $state(0);
let innerHeight = $state(0);
let wires = $state.raw<Wire[]>([]);

const boundary = $derived(session.boundary);
const template = $derived(session.template);
const files = $derived(live ? running.files : boundary.files);
const net = $derived(live ? running.net : boundary.net);
const credentials = $derived(live ? running.secrets : boundary.creds.filter(isLive).map(c => c.label));
const pending = $derived(live ? running.pending : []);
const legend = $derived([...new Set([...files, ...net].map(x => x.src))]);
const focused = $derived(
  [...files.map(row => ({ row, isFile: true })), ...net.map(row => ({ row, isFile: false }))].find(
    h => h.row.key === focus,
  ),
);
const canRun = $derived(running.sandboxes.length > 0);

function credentialFor(row: BoundaryRow): string | undefined {
  if (live || !row.id) return undefined;
  return boundary.creds.find(c => isLive(c) && c.where?.split(', ').includes(row.id ?? ''))?.label;
}

function report(action: string, err: unknown): void {
  console.error(action, err);
  session.error = `${action}: ${err instanceof Error ? err.message : String(err)}`;
}

function setLive(value: boolean): void {
  if (value && !running.sandbox) {
    const first = running.sandboxes.find(s => s.phase === 'Ready') ?? running.sandboxes[0];
    if (first) running.select(first.name, first.gatewayName);
  }
  live = value;
  focus = undefined;
  choosing = undefined;
}

function selectSandbox(value: string): void {
  const sandbox = running.sandboxes.find(s => `${s.gatewayName}/${s.name}` === value);
  if (sandbox) running.select(sandbox.name, sandbox.gatewayName);
  focus = undefined;
  choosing = undefined;
}

function toggleScope(scope: Scope): void {
  if (!hidden.delete(scope)) hidden.add(scope);
}

function toggleFocus(key: string): void {
  focus = focus === key ? undefined : key;
  choosing = undefined;
}

function allowHost(e?: SubmitEvent): void {
  e?.preventDefault();
  if (live) {
    running.allowHost(newHost).catch((err: unknown) => report('Failed to allow the host', err));
  } else {
    session.addHost(newHost);
  }
  newHost = '';
}

async function keep(request: SandboxPendingRequest, remember: Remember): Promise<void> {
  choosing = undefined;
  await running.approve(request);
  if (running.error) return;
  if (remember === 'sandbox') {
    session.notice = `${request.hosts.join(', ')} allowed for this sandbox`;
    return;
  }
  await session.rememberHosts(request.hosts, remember);
  session.notice =
    remember === 'repo'
      ? 'Allowed. Change written to .kaiden/templates in the project folder — ready for a pull request'
      : 'Allowed, and saved to your template';
}

function deny(request: SandboxPendingRequest): void {
  running
    .reject(request)
    .then(() => {
      session.notice = `${request.hosts.join(', ')} stays blocked`;
    })
    .catch((err: unknown) => report('Failed to keep the request blocked', err));
}

function saveTemplate(e?: SubmitEvent): void {
  e?.preventDefault();
  const name = saveName.trim();
  if (!name) return;
  saving = false;
  session.saveTemplate(name, saveScope).catch((err: unknown) => report('Failed to save the template', err));
}

function started(sandbox: { name: string; gateway: string }): void {
  running.select(sandbox.name, sandbox.gateway);
  setLive(true);
  session.notice = 'Sandbox is being created — the same map shows what is happening once it is ready';
}

// keep the live view fresh while it is open
$effect(() => {
  if (!live || !running.ready) return;
  const refresh = (): void => {
    running.refresh().catch((err: unknown) => report('Failed to refresh the sandbox boundary', err));
  };
  refresh();
  const timer = setInterval(refresh, REFRESH_MS);
  return (): void => clearInterval(timer);
});

// the wires connect rendered nodes to the gates, so they have to be measured from the DOM
$effect(() => {
  if (!canvas || !gateLeft || !gateRight) return;
  // re-measure when the window is resized
  if (innerWidth < 0 || innerHeight < 0) return;
  const cv = canvas.getBoundingClientRect();
  const items = [...files, ...net];
  const waiting = pending.length;
  const out: Wire[] = [];
  canvas.querySelectorAll<HTMLElement>('[data-key]').forEach(node => {
    const key = node.dataset.key ?? '';
    const left = node.dataset.side === 'l';
    const b = node.getBoundingClientRect();
    const g = (left ? gateLeft : gateRight)?.getBoundingClientRect();
    if (!g) return;
    const x1 = (left ? b.right : b.left) - cv.left;
    const y1 = b.top + b.height / 2 - cv.top;
    const gy = g.top + g.height / 2 - cv.top;
    const x2 = (left ? g.left : g.right) - cv.left;
    const y2 = gy + (y1 - gy) * 0.12;
    const mx = (x1 + x2) / 2;
    const d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
    if (waiting > 0 && key.startsWith(PENDING_PREFIX)) {
      out.push({ key, d, stroke: 'stroke-[var(--pd-state-warning)]', width: 1.5, dash: '3 5', opacity: 1 });
      return;
    }
    const item = items.find(x => x.key === key);
    if (!item) return;
    const off = !isLive(item);
    const faded = focus && focus !== key ? 0.25 : 0.9;
    out.push({
      key,
      d,
      stroke: off ? 'stroke-[var(--pd-state-error)]' : SCOPES[item.src].stroke,
      width: item.mode === 'rw' ? 2.5 : 1.6,
      dash: off ? '2 6' : item.mode === 'ro' ? '6 4' : '',
      opacity: hidden.has(item.src) ? 0.08 : faded,
    });
  });
  wires = out;
});

const ZONE_TITLE = 'flex items-center gap-1.5 mb-0.5 text-[11px] font-bold uppercase tracking-wider opacity-60';
const BLOCKED =
  'flex items-center gap-2 w-full px-2.5 py-2 rounded-lg border border-dashed border-[var(--pd-state-error)] opacity-70';
const SELECT_BOX =
  'flex items-center gap-2 h-8 px-3 rounded-lg bg-[var(--pd-content-card-bg)] border border-[var(--pd-content-card-border)]';
const SELECT = 'bg-transparent font-semibold text-sm cursor-pointer outline-none';
const FIELD =
  'h-8 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-bg)] text-xs min-w-0';
const CHOICE =
  'flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] hover:bg-[var(--pd-content-card-hover-bg)]';
</script>

<svelte:window bind:innerWidth bind:innerHeight />

<div class="grid grid-cols-[minmax(0,1fr)_310px] grid-rows-[auto_minmax(0,1fr)_auto] h-full min-h-0">
  <div class="col-span-2 flex items-center gap-2 px-6 py-3 border-b border-[var(--pd-content-card-border)]">
    {#if live}
      <span class="opacity-60 text-sm">Sandbox</span>
      <span class={SELECT_BOX}>
        <Icon icon={faShieldHalved} />
        <select
          class={SELECT}
          aria-label="Sandbox"
          value="{running.gateway}/{running.name}"
          onchange={(e): void => selectSandbox(e.currentTarget.value)}>
          {#if !running.sandbox}<option value="{running.gateway}/{running.name}">{running.name}</option>{/if}
          {#each running.sandboxes as s (s.id)}
            <option value="{s.gatewayName}/{s.name}">{s.name}</option>
          {/each}
        </select>
      </span>
    {:else}
      <span class="opacity-60 text-sm">Template</span>
      <span class={SELECT_BOX}>
        <Icon icon={SCOPES[template.scope].icon} class={SCOPES[template.scope].text} />
        <select
          class={SELECT}
          aria-label="Template"
          value={template.id}
          onchange={(e): void => session.selectTemplate(e.currentTarget.value)}>
          {#each TEMPLATE_SCOPES as s (s)}
            {@const list = session.templates.filter(t => t.scope === s)}
            {#if list.length > 0}
              <optgroup label={SCOPES[s].label}>
                {#each list as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
              </optgroup>
            {/if}
          {/each}
        </select>
      </span>
      <Button
        type="secondary"
        icon={faFolder}
        title={session.folder || 'Choose a working directory'}
        onclick={(): void => {
          session.browse().catch((err: unknown) => report('Failed to select the working directory', err));
        }}>{session.folder ? 'Change folder' : 'Choose folder'}</Button>
    {/if}
    <div class="flex items-center gap-1.5 ml-1">
      <span class="text-[11px] opacity-60">Decided by</span>
      {#each legend as s (s)}
        <button
          class={hidden.has(s) ? 'opacity-30 grayscale' : ''}
          aria-pressed={!hidden.has(s)}
          onclick={(): void => toggleScope(s)}><ScopeChip scope={s} /></button>
      {/each}
    </div>
    <div
      class="ml-auto flex p-0.5 rounded-lg bg-[var(--pd-content-card-bg)] border border-[var(--pd-content-card-border)] text-xs font-semibold">
      <button
        class="h-6 px-3 rounded-md {live ? '' : 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]'}"
        aria-pressed={!live}
        onclick={(): void => setLive(false)}>Preview</button>
      <button
        class="flex items-center gap-1.5 h-6 px-3 rounded-md disabled:opacity-40 {live
          ? 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]'
          : ''}"
        aria-pressed={live}
        disabled={!canRun}
        title={canRun ? 'Live boundary of an existing sandbox' : 'No sandbox yet'}
        onclick={(): void => setLive(true)}>
        <span class="w-1.5 h-1.5 rounded-full bg-[var(--pd-state-success)]"></span>Running
      </button>
    </div>
  </div>

  <div
    class="relative grid grid-cols-[250px_minmax(300px,1fr)_270px] items-stretch px-6 py-4 overflow-auto"
    bind:this={canvas}>
    <svg class="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
      {#each wires as w (w.key)}
        <path
          d={w.d}
          class={w.stroke}
          fill="none"
          stroke-width={w.width}
          stroke-dasharray={w.dash}
          opacity={w.opacity} />
      {/each}
    </svg>

    <div class="z-10 flex flex-col justify-center gap-2 min-h-0">
      <div class={ZONE_TITLE}><Icon icon={faDesktop} size="xs" />Your machine</div>
      {#each files as f (f.key)}
        <BoundaryMapNode
          row={f}
          isFile={true}
          dimmed={hidden.has(f.src)}
          focused={focus === f.key}
          onclick={(): void => toggleFocus(f.key)} />
      {/each}
      <div class={BLOCKED}>
        <Icon icon={faBan} class="text-[var(--pd-state-error)]" />
        <span class="flex-1 min-w-0">
          <span class="block font-mono text-xs">everything else</span>
          <small class="text-[11px] opacity-60">Invisible to the agent</small>
        </span>
      </div>
      <div class="mt-3 p-2.5 rounded-lg border border-dashed border-[var(--pd-content-card-border)]">
        <div class={ZONE_TITLE}><Icon icon={faLock} size="xs" />Secret Vault — stays here</div>
        {#each credentials as name (name)}
          <div class="flex items-center gap-2 py-0.5 text-xs">
            <Icon icon={faKey} size="xs" /><span class="font-mono">{name}</span>
          </div>
        {:else}
          <div class="text-xs opacity-60">No credentials attached</div>
        {/each}
      </div>
    </div>

    <div class="z-10 flex items-center justify-center px-14">
      <div
        class="relative w-full max-w-[420px] px-5 pt-6 pb-5 rounded-2xl border-[3px] border-[var(--pd-button-primary-bg)] bg-[var(--pd-content-card-inset-bg)] shadow-xl">
        <div
          class="absolute -top-3 left-4 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]">
          <Icon icon={faShieldHalved} size="xs" />
          {#if live}
            Sandbox · {running.name} · {running.sandbox?.phase ?? 'creating'}
          {:else}
            Sandbox · {session.sandboxName || 'new'}
          {/if}
        </div>
        <div
          class="absolute top-1/2 -left-3.5 -mt-7 grid place-items-center w-6 h-14 rounded-md border-2 border-[var(--pd-button-primary-bg)] bg-[var(--pd-content-bg)]"
          title="Files gate"
          bind:this={gateLeft}>
          <Icon icon={faFolder} size="xs" />
        </div>
        <div class="absolute -bottom-6 left-1 text-[10.5px] opacity-60 whitespace-nowrap">
          ← Files gate: only listed folders pass
        </div>
        <div
          class="absolute top-1/2 -right-3.5 -mt-7 grid place-items-center w-6 h-14 rounded-md border-2 border-[var(--pd-button-primary-bg)] bg-[var(--pd-content-bg)]"
          title="Network gate"
          bind:this={gateRight}>
          <Icon icon={faKey} size="xs" />
        </div>
        <div class="absolute -top-6 right-1 text-[10.5px] opacity-60 whitespace-nowrap">
          Network gate: checks each request, adds the key →
        </div>

        {#if live}
          <div class="text-sm opacity-80">
            {#if running.ready}
              Running on gateway <span class="font-mono">{running.gateway}</span>.
            {:else}
              Waiting for the sandbox to be ready…
            {/if}
          </div>
        {:else}
          <div
            class="flex items-center gap-3 p-3 mb-3 rounded-xl bg-[var(--pd-content-card-bg)] border border-[var(--pd-content-card-border)]">
            <div class="grid place-items-center w-10 h-10 rounded-lg {SCOPES.user.text}">
              <Icon icon={faRobot} size="lg" />
            </div>
            <div class="min-w-0">
              <b class="block text-sm text-[var(--pd-content-header)]">{session.agent?.name ?? 'No agent'}</b>
              <span class="block truncate text-xs opacity-70">{session.model?.label ?? 'No model'}</span>
            </div>
          </div>
          <div class="mb-3"><BoundaryPickers /></div>
          <div class="flex flex-wrap gap-1.5">
            {#each boundary.equip.filter(e => e.kind !== 'Agent' && e.kind !== 'Model') as e (e.key)}
              <button
                class="inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] border border-[var(--pd-content-card-border)] bg-[var(--pd-content-bg)] {hidden.has(
                  e.src,
                )
                  ? 'opacity-20'
                  : ''} {isLive(e) ? '' : 'line-through opacity-50'}"
                title={e.missing ?? (e.locked ? 'Always included' : 'Click to remove or put back')}
                onclick={(): void => session.toggle(e)}>
                <span class="w-2 h-2 rounded-full {SCOPES[e.src].bg}"></span>
                <span class="opacity-60">{e.kind}</span>{e.label}
              </button>
            {/each}
          </div>
        {/if}
        <div
          class="flex gap-2 mt-3 pt-3 text-[11px] opacity-60 border-t border-dashed border-[var(--pd-content-card-border)]">
          <Icon icon={faShieldHalved} size="xs" />
          <span>The agent never decides what passes the gates — OpenShell does.</span>
        </div>
      </div>
    </div>

    <div class="z-10 flex flex-col justify-center gap-2 min-h-0">
      <div class={ZONE_TITLE}><Icon icon={faGlobe} size="xs" />Outside</div>
      {#each net as n (n.key)}
        <BoundaryMapNode
          row={n}
          isFile={false}
          dimmed={hidden.has(n.src)}
          focused={focus === n.key}
          credential={credentialFor(n)}
          onclick={(): void => toggleFocus(n.key)} />
      {/each}
      {#each pending as request (request.id)}
        <div
          class="flex flex-wrap items-center gap-2 w-full px-2.5 py-2 rounded-lg border border-[var(--pd-state-warning)] bg-[var(--pd-content-card-bg)]"
          data-key="{PENDING_PREFIX}{request.id}"
          data-side="r">
          <Icon icon={faCircleInfo} class="text-[var(--pd-state-warning)]" />
          <span class="flex-1 min-w-0">
            <span class="block truncate font-mono text-xs">{request.hosts.join(', ') || 'unknown destination'}</span>
            <small class="text-[11px] opacity-60">
              {#if request.binary}Asked by <span class="font-mono">{request.binary}</span> ·{/if}
              {request.hitCount} attempt{request.hitCount === 1 ? '' : 's'} · waiting
            </small>
            {#if request.error}
              <small class="block text-[11px] text-[var(--pd-state-error)]">{request.error}</small>
            {/if}
          </span>
          <div class="flex gap-1.5 w-full">
            <Button
              disabled={running.busy}
              onclick={(): void => {
                choosing = request;
                focus = undefined;
              }}>Allow…</Button>
            <Button type="secondary" disabled={running.busy} onclick={(): void => deny(request)}>Keep blocked</Button>
          </div>
        </div>
      {/each}
      <div class={BLOCKED}>
        <Icon icon={faBan} class="text-[var(--pd-state-error)]" />
        <span class="flex-1 min-w-0">
          <span class="block font-mono text-xs">the rest of the internet</span>
          <small class="text-[11px] opacity-60">Closed by default</small>
        </span>
      </div>
    </div>
  </div>

  <aside
    class="overflow-auto p-4 text-sm border-l border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)]"
    aria-label="Inspector">
    {#if choosing}
      {@const request = choosing}
      <div class="text-xs uppercase tracking-wider opacity-60">Allow {request.hosts.join(', ')}</div>
      <h3 class="text-base font-bold my-2 text-[var(--pd-content-header)]">Where should this be remembered?</h3>
      <p class="mb-3 opacity-80">The agent can retry as soon as you choose. No restart needed.</p>
      <div class="flex flex-col gap-1.5">
        <button
          class={CHOICE}
          onclick={(): void => {
            keep(request, 'sandbox').catch((err: unknown) => report('Failed to allow the request', err));
          }}><ScopeChip scope="sandbox" />Just this sandbox</button>
        <button
          class={CHOICE}
          onclick={(): void => {
            keep(request, 'user').catch((err: unknown) => report('Failed to allow the request', err));
          }}><ScopeChip scope="user" />My template too</button>
        {#if session.folder}
          <button
            class={CHOICE}
            onclick={(): void => {
              keep(request, 'repo').catch((err: unknown) => report('Failed to allow the request', err));
            }}><ScopeChip scope="repo" />Propose to the repository</button>
        {/if}
      </div>
    {:else if focused}
      {@const x = focused.row}
      {@const credential = credentialFor(x)}
      <div class="text-xs uppercase tracking-wider opacity-60">{focused.isFile ? 'Folder' : 'Host'}</div>
      <h3 class="font-mono text-sm font-bold my-2 break-all text-[var(--pd-content-header)]">{x.label}</h3>
      <dl class="grid grid-cols-[80px_1fr] gap-x-2.5 gap-y-1.5 mb-3 text-xs">
        <dt class="opacity-60">Decided by</dt>
        <dd><ScopeChip scope={x.src} text={x.layer === 'me' ? 'My defaults' : SCOPES[x.src].long} /></dd>
        <dt class="opacity-60">Access</dt>
        <dd>
          {#if !isLive(x)}
            <span class="text-[var(--pd-state-error)]">{x.missing ?? 'Removed for this sandbox'}</span>
          {:else if focused.isFile}
            {x.mode === 'rw' ? 'Read and write' : 'Read only'}{x.note ? ` · ${x.note}` : ''}
          {:else}
            HTTPS{x.note ? ` · ${x.note}` : ''}
          {/if}
        </dd>
        {#if credential}
          <dt class="opacity-60">Credential</dt>
          <dd><span class="font-mono">{credential}</span>. Added at the gate; the agent never sees it.</dd>
        {/if}
        <dt class="opacity-60">Changes</dt>
        <dd>
          {#if focused.isFile}
            <AccessTag kind="fixed" text="Fixed until restart" />
          {:else}
            <AccessTag kind="live" text="Live" />
          {/if}
        </dd>
      </dl>
      {#if live}
        {#if !focused.isFile && !x.locked && x.id}
          {@const host = x.id}
          <Button
            type="secondary"
            disabled={running.busy}
            onclick={(): void => {
              running.removeHost(host).catch((err: unknown) => report('Failed to remove the host', err));
              focus = undefined;
            }}>Remove now</Button>
        {:else if focused.isFile}
          <p class="text-xs opacity-60">Folders are fixed while the sandbox runs.</p>
        {:else}
          <p class="text-xs opacity-60">{x.note} — not removable here.</p>
        {/if}
      {:else if x.locked}
        <p class="text-xs opacity-60">Always part of the sandbox.</p>
      {:else}
        <div class="flex flex-col items-start gap-1.5">
          {#if focused.isFile && isLive(x)}
            <Button type="secondary" onclick={(): void => session.toggleReadOnly(x)}
              >{session.tweaks.readOnly.includes(x.key) ? 'Undo read only' : 'Make read only'}</Button>
          {/if}
          <Button type="secondary" onclick={(): void => session.toggle(x)}
            >{x.removed ? 'Put back' : 'Remove for this sandbox'}</Button>
        </div>
      {/if}
    {:else}
      <div class="text-xs uppercase tracking-wider opacity-60">{live ? 'Running sandbox' : 'Before you start'}</div>
      <h3 class="text-base font-bold my-2 text-[var(--pd-content-header)]">Allow a host</h3>
      <p class="mb-3 opacity-80">
        {live ? 'Takes effect immediately, without restarting the sandbox.' : 'Added for this sandbox only.'}
      </p>
      <form class="flex gap-1.5" onsubmit={allowHost}>
        <input
          class="{FIELD} flex-1"
          aria-label="Host to allow"
          placeholder="example.com"
          disabled={live && (!running.ready || running.busy)}
          bind:value={newHost} />
        <Button
          disabled={!newHost.trim() || (live && (!running.ready || running.busy))}
          onclick={(): void => allowHost()}>Allow</Button>
      </form>
      {#if !live}
        <div class="mt-4">
          <Button
            type="secondary"
            icon={faFolder}
            onclick={(): void => {
              session.browseMount().catch((err: unknown) => report('Failed to add a folder', err));
            }}>Share another folder</Button>
        </div>
      {/if}
      <p class="mt-4 text-[11px] opacity-60">
        Select anything on the map to see where it comes from and what you can change.
      </p>
    {/if}
    {#if live && running.error}
      <p class="mt-3 text-xs text-[var(--pd-state-error)]" role="alert">{running.error}</p>
    {/if}
  </aside>

  <div
    class="col-span-2 flex items-center gap-3 px-6 py-3 text-sm border-t border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
    <span class="flex-1 min-w-0">
      {#if live}
        <b>{running.ready ? 'Running.' : 'Not ready.'}</b>
        Reaches {net.length} host{net.length === 1 ? '' : 's'}, {pending.length} request{pending.length === 1
          ? ''
          : 's'} waiting for you.
      {:else}
        {sentence(boundary)}
        {#if session.blocker}
          <span class="ml-2 text-[var(--pd-state-warning)]" role="status">{session.blocker}</span>
        {/if}
      {/if}
      {#if session.notice}
        <span class="ml-2 text-[var(--pd-state-success)]" role="status">{session.notice}</span>
      {/if}
      {#if session.error}
        <span class="ml-2 text-[var(--pd-state-error)]" role="alert">{session.error}</span>
      {/if}
    </span>
    {#if live}
      <Button
        icon={faTerminal}
        disabled={!running.sandbox}
        onclick={(): void =>
          router.goto(`/agent-workspaces/${encodeURIComponent(running.sandbox?.id ?? '')}/terminal-agent`)}
        >Open terminal</Button>
    {:else if saving}
      <form class="flex items-center gap-1.5" onsubmit={saveTemplate}>
        <!-- svelte-ignore a11y_autofocus -->
        <input class={FIELD} aria-label="Template name" placeholder="Template name" autofocus bind:value={saveName} />
        <select class={FIELD} aria-label="Save to" bind:value={saveScope}>
          <option value="user">Yours</option>
          {#if session.folder}<option value="repo">This repository</option>{/if}
        </select>
        <Button disabled={!saveName.trim()} onclick={(): void => saveTemplate()}>Save</Button>
        <Button type="secondary" onclick={(): boolean => (saving = false)}>Cancel</Button>
      </form>
    {:else}
      <Button
        type="secondary"
        icon={faLayerGroup}
        onclick={(): void => {
          saveName = template.scope === 'builtin' ? '' : template.name;
          saving = true;
        }}>Save as template</Button>
      <BoundaryStart label="Start sandbox" onstarted={started} />
    {/if}
  </div>
</div>
