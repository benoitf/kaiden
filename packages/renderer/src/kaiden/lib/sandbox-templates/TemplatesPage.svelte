<script lang="ts">
import { faClone, faPen, faPlay, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { router } from 'tinro';

import { SCOPES } from '/@/kaiden/lib/boundary-demo/boundary-scope';
import ScopeChip from '/@/kaiden/lib/boundary-demo/ScopeChip.svelte';
import { NO_PROJECT } from '/@/kaiden/lib/sandboxes/sandbox-view-model';
import { sandboxWorkspace as workspace } from '/@/kaiden/lib/sandboxes/sandbox-workspace.svelte';
import { withConfirmation } from '/@/lib/dialogs/messagebox-utils';
import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';
import { SandboxTemplateResolver } from '/@api/sandbox-template-resolver';

import type { CatalogEntry } from './template-catalog.svelte';
import { templateCatalog as catalog } from './template-catalog.svelte';

type ScopeFilter = 'all' | SandboxTemplateInfo['scope'];

const resolver = new SandboxTemplateResolver();
const FILTERS: { id: ScopeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'repo', label: 'Project templates' },
  { id: 'user', label: 'Yours' },
  { id: 'builtin', label: 'Starters' },
];

let scope = $state<ScopeFilter>('all');
let search = $state('');
let selectedKey = $state<string>();

const entries = $derived(
  catalog.entries
    .filter(e => scope === 'all' || e.template.scope === scope)
    .filter(e =>
      [e.template.name, e.template.description, e.project?.name, ...(e.template.network.hosts ?? [])]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
    ),
);
const selected = $derived(catalog.entries.find(e => e.key === selectedKey) ?? entries[0]);
const resolved = $derived(
  selected ? resolver.resolve(selected.template, catalog.visibleFrom(selected.project)) : undefined,
);

function count(filter: ScopeFilter): number {
  return catalog.entries.filter(e => filter === 'all' || e.template.scope === filter).length;
}

function inUse(entry: CatalogEntry): number {
  return workspace.rows.filter(
    r => r.sandbox.template === entry.template.id && (!entry.project || r.project?.id === entry.project.id),
  ).length;
}

function editUrl(entry: CatalogEntry, action?: 'copy'): string {
  const project = entry.project ? `project=${encodeURIComponent(entry.project.id)}` : '';
  if (action === 'copy') return `/sandbox-templates/new?copy=${encodeURIComponent(entry.template.id)}&${project}`;
  if (entry.template.scope === 'builtin') {
    return `/sandbox-templates/new?extends=${encodeURIComponent(entry.template.id)}`;
  }
  return `/sandbox-templates/edit/${encodeURIComponent(entry.template.id)}?${project}`;
}

function start(entry: CatalogEntry): void {
  router.goto(
    `/agent-workspaces/new?project=${encodeURIComponent(entry.project?.id ?? NO_PROJECT)}&template=${encodeURIComponent(entry.template.id)}`,
  );
}

function remove(entry: CatalogEntry): void {
  withConfirmation(() => {
    window
      .removeSandboxTemplate(entry.template.id, entry.project?.folder)
      .then(() => catalog.load(workspace.projects))
      .catch((err: unknown) => console.error('Failed to delete the sandbox template', err));
  }, `delete the sandbox template ${entry.template.name}`);
}

// the catalog covers every project, so it is read again when projects change
$effect(() => {
  catalog.load(workspace.projects).catch((err: unknown) => console.error('Failed to load the sandbox templates', err));
});

const SEG = 'flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-semibold';
const LABEL = 'mt-4 mb-1.5 text-[11px] font-bold uppercase tracking-wider opacity-60';
</script>

<div class="flex w-full h-full min-h-0 bg-[var(--pd-content-bg)] text-[var(--pd-content-text)]">
  <div class="flex-1 min-w-0 overflow-auto px-7 py-5">
    <div class="flex items-center gap-3 mb-4">
      <h1 class="text-xl font-bold text-[var(--pd-content-header)]">Sandbox templates</h1>
      <span class="flex-1 text-sm opacity-60">{catalog.entries.length} available</span>
      <Button icon={faPlus} onclick={(): void => router.goto('/sandbox-templates/new')}>New sandbox template</Button>
    </div>
    <div class="flex items-center gap-2 mb-3">
      <div class="flex p-0.5 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
        {#each FILTERS as f (f.id)}
          <button
            class="{SEG} {scope === f.id ? 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]' : ''}"
            aria-pressed={scope === f.id}
            onclick={(): ScopeFilter => (scope = f.id)}>{f.label} {count(f.id)}</button>
        {/each}
      </div>
      <input
        class="ml-auto h-8 w-64 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] text-sm"
        aria-label="Search sandbox templates"
        placeholder="Search name, purpose, host…"
        bind:value={search} />
    </div>
    {#if catalog.error}<p class="mb-2 text-xs text-[var(--pd-state-error)]" role="alert">{catalog.error}</p>{/if}

    <div
      class="grid grid-cols-[minmax(200px,1fr)_minmax(160px,1.6fr)_70px] rounded-xl overflow-hidden border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] text-sm"
      role="table"
      aria-label="Sandbox templates">
      <div class="contents text-[11px] font-bold uppercase tracking-wider opacity-60" role="row">
        <div class="px-3 py-2" role="columnheader">Template</div>
        <div class="px-3 py-2" role="columnheader">For</div>
        <div class="px-3 py-2 text-right" role="columnheader">In use</div>
      </div>
      {#each entries as entry (entry.key)}
        {@const on = selected?.key === entry.key}
        {@const used = inUse(entry)}
        <div
          class="contents cursor-pointer"
          role="row"
          tabindex="0"
          aria-selected={on}
          onclick={(): string => (selectedKey = entry.key)}
          onkeydown={(e): void => {
            if (e.key === 'Enter') selectedKey = entry.key;
          }}>
          <div
            class="flex items-center gap-2 min-w-0 px-3 h-11 border-t border-l-[3px] border-t-[var(--pd-content-card-border)] {on
              ? 'border-l-[var(--pd-button-primary-bg)] bg-[var(--pd-content-card-hover-bg)]'
              : 'border-l-transparent'}"
            role="cell">
            <Icon icon={SCOPES[entry.template.scope].icon} class={SCOPES[entry.template.scope].text} size="xs" />
            <span class="truncate font-semibold text-[var(--pd-content-header)]">{entry.template.name}</span>
            {#if entry.project?.defaultTemplateId === entry.template.id}
              <span class="px-1.5 rounded text-[10px] font-bold border border-current opacity-70">default</span>
            {/if}
          </div>
          <div
            class="flex items-center min-w-0 px-3 h-11 border-t border-[var(--pd-content-card-border)] {on
              ? 'bg-[var(--pd-content-card-hover-bg)]'
              : ''}"
            role="cell">
            <span class="truncate text-xs opacity-80"
              >{entry.project ? `${entry.project.name} · ` : ''}{entry.template.description ?? ''}</span>
          </div>
          <div
            class="flex items-center justify-end px-3 h-11 border-t border-[var(--pd-content-card-border)] {on
              ? 'bg-[var(--pd-content-card-hover-bg)]'
              : ''} {used === 0 ? 'opacity-50' : ''}"
            role="cell">
            {used === 0 ? '—' : used}
          </div>
        </div>
      {:else}
        <div class="col-span-3 px-3 py-6 text-center opacity-60 border-t border-[var(--pd-content-card-border)]">
          No template matches.
        </div>
      {/each}
    </div>
  </div>

  <aside
    class="flex flex-col w-[400px] shrink-0 min-h-0 border-l border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)] text-sm"
    aria-label="Template preview">
    {#if selected && resolved}
      {@const entry = selected}
      <div class="px-5 pt-4 pb-3 border-b border-[var(--pd-content-card-border)]">
        <ScopeChip
          scope={entry.template.scope}
          text={entry.project ? `Project template · ${entry.project.name}` : SCOPES[entry.template.scope].label} />
        <h2 class="mt-1 text-lg font-bold text-[var(--pd-content-header)]">{entry.template.name}</h2>
        <p class="text-xs opacity-70">{entry.template.description ?? ''}</p>
        <p class="mt-1 text-xs opacity-70">
          {#each resolved.parents as parent (parent.id)}extends <b>{parent.name}</b> · {/each}
          {inUse(entry)} sandbox{inUse(entry) === 1 ? '' : 'es'} use it
        </p>
        {#if resolved.missingParent}
          <p class="mt-1 text-xs text-[var(--pd-state-error)]" role="alert">
            Extends {resolved.missingParent}, which does not exist.
          </p>
        {/if}
      </div>
      <div class="flex-1 min-h-0 overflow-auto px-5 pb-4">
        {#if (resolved.parameters?.length ?? 0) > 0}
          <div class={LABEL}>Asks for</div>
          {#each resolved.parameters ?? [] as p (p.name)}
            <div class="text-xs">{p.label} <span class="opacity-60">{p.default ? `· default ${p.default}` : '· required'}</span></div>
          {/each}
        {/if}
        <div class={LABEL}>Files</div>
        <div class="text-xs">The project folder <span class="opacity-60">· read + write</span></div>
        {#each resolved.mounts as m (m.host)}
          <div class="font-mono text-xs">{m.host} <span class="opacity-60">· {m.ro ? 'read only' : 'read + write'}</span></div>
        {/each}
        <div class={LABEL}>Network</div>
        {#if resolved.network.mode === 'allow'}
          <div class="text-xs">Any host: the network is open.</div>
        {:else}
          {#each resolved.network.hosts ?? [] as host (host)}
            <div class="font-mono text-xs">{host}</div>
          {:else}
            <div class="text-xs opacity-60">Nothing can leave the sandbox.</div>
          {/each}
        {/if}
        <div class={LABEL}>Credentials</div>
        {#each resolved.secrets as name (name)}
          <div class="font-mono text-xs">{name}</div>
        {:else}
          <div class="text-xs opacity-60">No credentials attached.</div>
        {/each}
        <div class={LABEL}>Tools</div>
        {#each [...resolved.skills, ...resolved.mcpServers] as tool (tool)}
          <div class="font-mono text-xs">{tool}</div>
        {:else}
          <div class="text-xs opacity-60">No skills or MCP servers.</div>
        {/each}
        <div class={LABEL}>Environment</div>
        <div class="text-xs">
          {resolved.image ?? 'The agent\'s image'}{resolved.resources
            ? ` · ${resolved.resources.cpu ?? '—'} CPU · ${resolved.resources.memoryGiB ?? '—'} GiB`
            : ''}
        </div>
      </div>
      <div class="flex gap-2 px-5 py-3 border-t border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
        <Button icon={faPlay} onclick={(): void => start(entry)}>Start sandbox</Button>
        <Button type="secondary" icon={faPen} onclick={(): void => router.goto(editUrl(entry))}
          >{entry.template.scope === 'builtin' ? 'Extend' : 'Edit'}</Button>
        <Button type="secondary" icon={faClone} onclick={(): void => router.goto(editUrl(entry, 'copy'))}
          >Duplicate</Button>
        {#if entry.template.scope !== 'builtin'}
          <Button type="secondary" icon={faTrash} aria-label="Delete template" onclick={(): void => remove(entry)}></Button>
        {/if}
      </div>
    {:else}
      <p class="m-auto px-8 text-center text-xs opacity-70">Select a template to see what a sandbox started from it gets.</p>
    {/if}
  </aside>
</div>
