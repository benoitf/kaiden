<script lang="ts">
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import {
  faBox,
  faCheck,
  faFolder,
  faFolderOpen,
  faGlobe,
  faKey,
  faLock,
  faPlay,
  faWrench,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { untrack } from 'svelte';
import { router } from 'tinro';

import type { Section } from '/@/kaiden/lib/boundary-demo/boundary-model';
import { sentence } from '/@/kaiden/lib/boundary-demo/boundary-model';
import { SCOPES } from '/@/kaiden/lib/boundary-demo/boundary-scope';
import { boundarySession as session } from '/@/kaiden/lib/boundary-demo/boundary-session.svelte';
import BoundaryRowLabel from '/@/kaiden/lib/boundary-demo/BoundaryRowLabel.svelte';
import ScopeChip from '/@/kaiden/lib/boundary-demo/ScopeChip.svelte';
import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';

import { NO_PROJECT, STATUS_INFO } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';

interface Props {
  /** Entry point: `project`, `template`, `shortcut` (starts at once) or `from` (clone a sandbox). */
  query?: Record<string, string>;
}

let { query = {} }: Props = $props();

type ScopeFilter = 'all' | SandboxTemplateInfo['scope'];

const SECTIONS: { sec: Section; icon: IconDefinition; title: string; empty: string }[] = [
  { sec: 'files', icon: faFolder, title: 'Files', empty: 'No files from your machine.' },
  { sec: 'net', icon: faGlobe, title: 'Network', empty: 'Nothing can leave the sandbox.' },
  { sec: 'creds', icon: faKey, title: 'Credentials', empty: 'No credentials attached.' },
  { sec: 'equip', icon: faWrench, title: 'Equipment', empty: 'Nothing yet.' },
];
const SIZES = [
  { cpu: 2, memoryGiB: 4 },
  { cpu: 4, memoryGiB: 8 },
  { cpu: 8, memoryGiB: 16 },
];
const FILTERS: { id: ScopeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'repo', label: 'This project' },
  { id: 'user', label: 'Yours' },
  { id: 'builtin', label: 'Starters' },
];

let scope = $state<ScopeFilter>('all');
let search = $state('');
// the sandbox being created, until it is ready
let starting = $state<{ name: string; gateway: string }>();
// a saved start chosen from the project page: started as soon as everything is loaded
let autoStart = $state<string>();

const boundary = $derived(session.boundary);
const template = $derived(session.template);
const templates = $derived(
  session.templates
    .filter(t => scope === 'all' || t.scope === scope)
    .filter(t =>
      [t.name, t.description, ...(t.network.hosts ?? [])].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
    )
    .toSorted((a, b) => Number(b.id === session.suggestedTemplateId) - Number(a.id === session.suggestedTemplateId)),
);
const startedRow = $derived(
  workspace.rows.find(r => r.sandbox.name === starting?.name && r.sandbox.gatewayName === starting?.gateway),
);
const sizeKey = $derived(session.resources ? `${session.resources.cpu}/${session.resources.memoryGiB}` : '');

function report(action: string, promise: Promise<unknown>): void {
  promise.catch((err: unknown) => {
    console.error(`${action} failed`, err);
    session.error = `${action} failed: ${err instanceof Error ? err.message : String(err)}`;
  });
}

function chooseProject(value: string): void {
  report('Choosing the project', session.chooseProject(value === NO_PROJECT ? undefined : value));
}

function chooseSize(value: string): void {
  session.chooseResources(SIZES.find(s => `${s.cpu}/${s.memoryGiB}` === value));
}

async function start(): Promise<void> {
  const sandbox = await session.launch();
  if (sandbox) starting = sandbox;
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !starting) report('Starting the sandbox', start());
}

// what the boundary is built from is read again whenever its input changes
$effect(() => report('Loading your defaults', session.loadDefaults()));
$effect(() => report('Loading the templates', session.loadTemplates(session.folder)));
$effect(() => report('Loading the credentials', session.loadProfiles(session.gateway)));

// the page can be opened for a project, a template, a saved start or a sandbox to clone
$effect(() => {
  const entry = query;
  untrack(() => {
    starting = undefined;
    session.saveShortcut = false;
    const source = workspace.rows.find(r => r.key === entry.from);
    if (source) {
      report('Cloning the sandbox', session.chooseProject(source.project?.id));
      if (source.sandbox.template) session.selectTemplate(source.sandbox.template);
      return;
    }
    if (entry.project)
      report('Choosing the project', session.chooseProject(entry.project === NO_PROJECT ? undefined : entry.project));
    session.selectTemplate(entry.template ?? '');
    autoStart = entry.shortcut;
  });
});

// a saved start is applied once its template is loaded, then started
$effect(() => {
  const shortcut = session.project?.startShortcuts?.find(s => s.id === autoStart);
  if (!shortcut || !session.templates.some(t => t.id === shortcut.templateId)) return;
  untrack(() => {
    autoStart = undefined;
    session.applyShortcut(shortcut);
    report('Starting the sandbox', start());
  });
});

// once the sandbox is ready, open it
$effect(() => {
  if (startedRow && (startedRow.status === 'running' || startedRow.status === 'waiting')) {
    workspace.open(startedRow);
  }
});

const CARD = 'rounded-xl border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]';
const FIELD =
  'h-9 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] text-sm min-w-0';
const STEP = 'mb-1 text-base font-bold text-[var(--pd-content-header)]';
const HINT = 'mb-3 text-xs opacity-70';
const SEG = 'h-7 px-3 rounded-md text-xs font-semibold';
const LABEL = 'mt-4 mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider opacity-60';
</script>

<svelte:window onkeydown={onKeydown} />

<div class="grid grid-cols-[minmax(0,1fr)_440px] w-full h-full min-h-0 bg-[var(--pd-content-bg)] text-[var(--pd-content-text)]">
  <div class="overflow-auto px-10 py-7">
    <div class="max-w-3xl">
      <h1 class="text-xl font-bold text-[var(--pd-content-header)]">
        {session.firstRun ? 'Start your first sandbox' : 'New sandbox'}
      </h1>
      <p class="mb-6 text-sm opacity-70">
        An isolated machine where a coding agent works on your code. It can only change, read and reach what its
        configuration allows.
      </p>

      <h2 class={STEP}>1 · What will the agent work on?</h2>
      <p class={HINT}>
        {session.firstRun
          ? 'A folder on this computer, or an empty workspace.'
          : 'One of your projects, a folder, or an empty workspace.'}
      </p>
      <div class="flex items-center gap-2 mb-7">
        {#if session.projects.length > 0}
          <select
            class="{FIELD} flex-1"
            aria-label="Project"
            value={session.project?.id ?? NO_PROJECT}
            onchange={(e): void => chooseProject(e.currentTarget.value)}>
            <option value={NO_PROJECT}>{session.folder && !session.project ? session.folder : 'No project · empty workspace'}</option>
            {#each session.projects as p (p.id)}<option value={p.id}>{p.name} · {p.folder}</option>{/each}
          </select>
        {:else}
          <span class="{FIELD} flex flex-1 items-center gap-2 font-mono {session.folder ? '' : 'opacity-60'}">
            <Icon icon={session.folder ? faFolder : faBox} size="xs" />
            <span class="truncate">{session.folder || 'Empty workspace'}</span>
          </span>
        {/if}
        <Button type="secondary" icon={faFolderOpen} onclick={(): void => report('Choosing the folder', session.browse())}
          >Add folder…</Button>
        {#if session.folder}
          <Button type="link" onclick={(): void => chooseProject(NO_PROJECT)}>Empty workspace</Button>
        {/if}
      </div>

      <h2 class={STEP}>2 · Pick a sandbox template</h2>
      <p class={HINT}>
        {#if session.stack?.stack}Suggested for a {session.stack.stack} project.{/if}
        Sets what the agent may change, reach and use.
      </p>
      <div class="flex items-center gap-2 mb-2">
        <div class="flex p-0.5 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
          {#each FILTERS.filter(f => f.id === 'all' || session.templates.some(t => t.scope === f.id)) as f (f.id)}
            <button
              class="{SEG} {scope === f.id ? 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]' : ''}"
              aria-pressed={scope === f.id}
              onclick={(): ScopeFilter => (scope = f.id)}>{f.label}</button>
          {/each}
        </div>
        <input class="{FIELD} ml-auto w-56" aria-label="Search sandbox templates" placeholder="Search sandbox templates…" bind:value={search} />
      </div>
      <div class="{CARD} mb-7 max-h-72 overflow-auto" role="listbox" aria-label="Sandbox templates">
        {#each templates as t (t.id)}
          <button
            class="flex w-full items-center gap-3 px-3 py-2 text-left border-b border-[var(--pd-content-card-border)] hover:bg-[var(--pd-content-card-hover-bg)] {t.id ===
            template.id
              ? 'bg-[var(--pd-content-card-hover-bg)]'
              : ''}"
            role="option"
            aria-selected={t.id === template.id}
            onclick={(): void => session.selectTemplate(t.id)}>
            <Icon icon={SCOPES[t.scope].icon} class={SCOPES[t.scope].text} />
            <span class="flex-1 min-w-0">
              <span class="flex items-center gap-2 text-sm font-semibold text-[var(--pd-content-header)]">
                {t.name}
                {#if t.id === session.suggestedTemplateId}<ScopeChip scope={t.scope} text="Suggested" />{/if}
              </span>
              <span class="block truncate text-xs opacity-70">{t.description ?? ''}</span>
            </span>
            <span class="flex gap-3 text-[11px] opacity-70">
              <span title="Hosts it can reach"><Icon icon={faGlobe} size="xs" /> {t.network.mode === 'allow' ? 'any' : (t.network.hosts?.length ?? 0)}</span>
              <span title="Credentials it uses"><Icon icon={faKey} size="xs" /> {t.secrets.length}</span>
            </span>
            {#if t.id === template.id}<Icon icon={faCheck} size="xs" />{/if}
          </button>
        {:else}
          <p class="px-3 py-4 text-sm opacity-60">No sandbox template matches.</p>
        {/each}
      </div>

      {#if (template.parameters?.length ?? 0) > 0}
        <h2 class={STEP}>Asked by this template</h2>
        <div class="flex flex-col gap-2 mb-7">
          {#each template.parameters ?? [] as p (p.name)}
            <label class="flex items-center gap-3 text-sm">
              <span class="w-48">{p.label}</span>
              {#if p.kind === 'choice' && p.choices}
                <select
                  class="{FIELD} flex-1"
                  value={session.parameters[p.name] ?? p.default ?? ''}
                  onchange={(e): string => (session.parameters[p.name] = e.currentTarget.value)}>
                  {#each p.choices as c (c)}<option value={c}>{c}</option>{/each}
                </select>
              {:else}
                <input
                  class="{FIELD} flex-1"
                  placeholder={p.default ?? ''}
                  value={session.parameters[p.name] ?? ''}
                  oninput={(e): string => (session.parameters[p.name] = e.currentTarget.value)} />
              {/if}
            </label>
          {/each}
        </div>
      {/if}

      <h2 class={STEP}>3 · Choose an agent</h2>
      <p class={HINT}>Who does the work inside the sandbox, and with which model.</p>
      <div class="flex flex-wrap items-center gap-2">
        <select class="{FIELD} flex-1" aria-label="Agent" value={session.agent?.id} onchange={(e): void => session.chooseAgent(e.currentTarget.value)}>
          {#each session.agents as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
        </select>
        <select
          class="{FIELD} flex-1"
          aria-label="Model"
          value={session.model ? session.modelKey(session.model) : ''}
          onchange={(e): void => session.chooseModel(e.currentTarget.value)}>
          {#each session.models as m (session.modelKey(m))}
            <option value={session.modelKey(m)}>{m.label}</option>
          {:else}
            <option value="">No compatible model</option>
          {/each}
        </select>
        {#if session.gateways.length > 1}
          <select class="{FIELD} flex-1" aria-label="Run on" value={session.gateway} onchange={(e): void => session.chooseGateway(e.currentTarget.value)}>
            <option value="" disabled>Choose where it runs</option>
            {#each session.gateways as g (g.name)}<option value={g.name}>{g.name}</option>{/each}
          </select>
        {/if}
        <select class="{FIELD} w-44" aria-label="Size" value={sizeKey} onchange={(e): void => chooseSize(e.currentTarget.value)}>
          <option value="">Default size</option>
          {#each SIZES as s (s.cpu)}<option value="{s.cpu}/{s.memoryGiB}">{s.cpu} CPU · {s.memoryGiB} GiB</option>{/each}
          {#if sizeKey && !SIZES.some(s => `${s.cpu}/${s.memoryGiB}` === sizeKey)}
            <option value={sizeKey}>{session.resources?.cpu ?? '—'} CPU · {session.resources?.memoryGiB ?? '—'} GiB</option>
          {/if}
        </select>
      </div>
    </div>
  </div>

  <aside
    class="flex flex-col min-h-0 border-l border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)] text-sm"
    aria-label="Sandbox configuration preview">
    <div class="px-5 pt-4 pb-3 border-b border-[var(--pd-content-card-border)]">
      <div class="text-xs uppercase tracking-wider opacity-60">Preview sandbox configuration</div>
      <h2 class="text-lg font-bold text-[var(--pd-content-header)]">{session.sandboxName || 'New sandbox'}</h2>
      <p class="text-xs opacity-70 truncate">
        {session.folder || 'Empty workspace'}{session.gateway ? ` · runs on ${session.gateway}` : ''}
      </p>
    </div>

    <div class="flex-1 min-h-0 overflow-auto px-5 pb-4">
      <p class="mt-3">{sentence(boundary)}</p>
      <p class="mt-1 text-xs opacity-70">
        Sandbox template <ScopeChip scope={template.scope} text={template.name} />
        {#each template.parents as parent (parent.id)}
          <span class="ml-1">← {parent.name}</span>
        {/each}
      </p>
      {#if template.missingParent}
        <p class="mt-1 text-xs {STATUS_INFO.error.text}" role="alert">
          It extends {template.missingParent}, which does not exist: only its own lines apply.
        </p>
      {/if}

      {#each SECTIONS as section (section.sec)}
        <div class={LABEL}><Icon icon={section.icon} size="xs" />{section.title}</div>
        {#each boundary[section.sec] as row (row.key)}
          <div class="group flex items-center gap-2 py-0.5" title={row.missing}>
            <span class="w-2 h-2 rounded-full flex-none {SCOPES[row.src].bg}"></span>
            <div class="flex flex-1 min-w-0 items-center gap-2"><BoundaryRowLabel row={row} compact /></div>
            {#if row.locked}
              <span class="opacity-40" title="Always part of the sandbox"><Icon icon={faLock} size="xs" /></span>
            {:else}
              <button
                class="opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded hover:text-[var(--pd-state-error)]"
                title={row.removed ? 'Put back' : 'Remove for this sandbox'}
                aria-label="{row.removed ? 'Put back' : 'Remove'} {row.label}"
                onclick={(): void => session.toggle(row)}><Icon icon={row.removed ? faCheck : faXmark} size="xs" /></button>
            {/if}
          </div>
        {:else}
          <p class="text-xs opacity-60">{section.empty}</p>
        {/each}
      {/each}

      {#if session.stack?.stack}
        <div class={LABEL}>Found in your code</div>
        <p class="text-xs">
          {session.stack.stack} · {session.stack.language} · {session.stack.packageManager}
          <span class="opacity-60">({session.stack.files.join(', ')})</span>
        </p>
      {/if}
      {#if session.folder && !session.project}
        <p class="mt-3 text-xs opacity-70">
          Kaiden adds this folder to your projects when the sandbox starts. Nothing is written to the folder.
        </p>
      {/if}
    </div>

    <div class="px-5 py-3 border-t border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
      {#if starting}
        <div role="status">
          <b class="block text-[var(--pd-content-header)]">
            {session.error ? `Couldn't start ${starting.name}` : `Starting ${starting.name}…`}
          </b>
          {#if session.error}
            <p class="text-xs {STATUS_INFO.error.text}" role="alert">{session.error}</p>
          {:else}
            <p class="text-xs opacity-70">
              {startedRow ? startedRow.sandbox.phase : 'Preparing'} · it opens as soon as it is ready.
            </p>
          {/if}
          <div class="flex gap-2 mt-2">
            <Button type="secondary" onclick={(): void => router.goto('/agent-workspaces')}>Run in background</Button>
            {#if session.error}<Button onclick={(): undefined => (starting = undefined)}>Change and start again</Button>{/if}
          </div>
        </div>
      {:else}
        {#if session.folder}
          <label class="flex items-center gap-2 mb-2 text-xs cursor-pointer">
            <input type="checkbox" bind:checked={session.saveShortcut} />
            Add to the Start button of {session.project?.name ?? 'the project'}
          </label>
        {/if}
        <p class="mb-2 text-xs {session.blocker ? STATUS_INFO.waiting.text : 'opacity-70'}" role="status">
          {session.blocker ?? 'Ready to start'}
        </p>
        <Button
          class="w-full"
          icon={faPlay}
          disabled={session.blocker !== undefined}
          title="Start sandbox (⌘↵)"
          onclick={(): void => report('Starting the sandbox', start())}>Start sandbox</Button>
        {#if session.error}<p class="mt-2 text-xs {STATUS_INFO.error.text}" role="alert">{session.error}</p>{/if}
      {/if}
    </div>
  </aside>
</div>
