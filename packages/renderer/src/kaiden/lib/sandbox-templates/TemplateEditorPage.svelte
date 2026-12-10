<script lang="ts">
import { faFloppyDisk, faFolderOpen, faPlay, faPlus, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { untrack } from 'svelte';
import { fromStore } from 'svelte/store';
import { router } from 'tinro';

import { emptyTweaks, resolve as resolveBoundary } from '/@/kaiden/lib/boundary-demo/boundary-model';
import BoundaryMapGrouped from '/@/kaiden/lib/boundary-demo/BoundaryMapGrouped.svelte';
import { NO_PROJECT } from '/@/kaiden/lib/sandboxes/sandbox-view-model';
import { sandboxWorkspace as workspace } from '/@/kaiden/lib/sandboxes/sandbox-workspace.svelte';
import { agentInfos } from '/@/kaiden/stores/agents';
import { mcpRemoteServerInfos } from '/@/kaiden/stores/mcp-remote-servers';
import { catalogModels } from '/@/kaiden/stores/models';
import { secretVaultInfos } from '/@/kaiden/stores/secret-vault';
import { skillInfos } from '/@/kaiden/stores/skills';
import { AGENT_LABEL } from '/@api/openshell-gateway-info';
import type {
  SandboxTemplateContent,
  SandboxTemplateInfo,
  SandboxTemplateSaveOptions,
  SandboxTemplateSection,
} from '/@api/sandbox-template-info';
import { SandboxTemplateResolver } from '/@api/sandbox-template-resolver';

import StringListEditor from './StringListEditor.svelte';
import type { InheritedLine } from './template-editor-model';
import {
  checkYaml,
  contentOf,
  emptyTemplate,
  filePath,
  inheritedLines,
  toggleExclude,
  toYaml,
  validate,
} from './template-editor-model';

interface Props {
  /** Id of the template to edit; a new template when not set. */
  id?: string;
  /** `project`, and for a new template `extends`, `copy` or `sandbox` to start from. */
  query?: Record<string, string>;
}

let { id, query = {} }: Props = $props();

const resolver = new SandboxTemplateResolver();
const agents = fromStore(agentInfos);
const models = fromStore(catalogModels);
const skills = fromStore(skillInfos);
const mcpServers = fromStore(mcpRemoteServerInfos);
const secrets = fromStore(secretVaultInfos);

let draft = $state<SandboxTemplateContent>(emptyTemplate());
let scope = $state<SandboxTemplateSaveOptions['scope']>('user');
let projectId = $state<string>(NO_PROJECT);
let templates = $state.raw<SandboxTemplateInfo[]>([]);
// id of the file being edited: saving under another name replaces it
let originalId = $state<string>();
let view = $state<'form' | 'yaml' | 'map'>('form');
let yamlText = $state('');
let saved = $state(false);
let error = $state('');

const project = $derived(workspace.projects.find(p => p.id === projectId));
const inherited = $derived(inheritedLines(draft, templates, resolver));
const problems = $derived(validate(draft, { templates, selfId: originalId, resolver }));
const errors = $derived(problems.filter(p => p.severity === 'error'));
const yamlProblem = $derived(view === 'yaml' ? checkYaml(yamlText) : undefined);
const resolved = $derived(
  resolver.resolve({ ...draft, id: originalId ?? '', scope: scope === 'repo' ? 'repo' : 'user' }, templates),
);
const parents = $derived(templates.filter(t => t.id !== originalId));
// what a sandbox started from this draft gets, for the map
const boundary = $derived(
  resolveBoundary({
    folder: project?.folder ?? 'project',
    template: resolved,
    useMe: false,
    me: { mounts: [], secrets: [], skills: [], mcpServers: [] },
    tweaks: emptyTweaks(),
    agent: draft.agent
      ? { label: agents.current.find(a => a.id === draft.agent)?.name ?? draft.agent, layer: 'template' }
      : undefined,
    model: draft.model ? { label: draft.model.label, layer: 'template' } : undefined,
    image: resolved.image ? { label: resolved.image, layer: 'template' } : undefined,
    known: {
      secrets: Object.fromEntries(resolved.secrets.map(name => [name, []])),
      skills: resolved.skills,
      mcpServers: Object.fromEntries(
        resolved.mcpServers.map(mcp => [mcp, mcpServers.current.find(m => m.id === mcp)?.name ?? mcp]),
      ),
    },
  }),
);
const modelKey = $derived(draft.model ? `${draft.model.providerId}::${draft.model.label}` : '');
const canSave = $derived(errors.length === 0 && !yamlProblem && (scope === 'user' || project !== undefined));

function linesOf(section: SandboxTemplateSection): InheritedLine[] {
  return inherited.filter(l => l.section === section);
}

function exclude(key: string): void {
  draft = toggleExclude(draft, key);
}

function touch(): void {
  saved = false;
}

function report(action: string, err: unknown): void {
  console.error(`${action} failed`, err);
  error = `${action} failed: ${err instanceof Error ? err.message : String(err)}`;
}

function setModel(key: string): void {
  const model = models.current.find(m => `${m.providerId}::${m.label}` === key);
  draft.model = model ? { providerId: model.providerId, label: model.label } : undefined;
  touch();
}

function setResource(field: 'cpu' | 'memoryGiB', value: string): void {
  const next = { ...draft.resources, [field]: value ? Number(value) : undefined };
  draft.resources = next.cpu || next.memoryGiB ? next : undefined;
  touch();
}

function setPorts(values: string[]): void {
  const ports = values.map(Number).filter(p => Number.isInteger(p) && p > 0);
  draft.ports = ports.length > 0 ? ports : undefined;
  touch();
}

async function browseMount(): Promise<void> {
  const selected = (await window.openDialog({ title: 'Select a folder to share', selectors: ['openDirectory'] }))?.[0];
  if (selected) {
    draft.mounts.push({ host: selected, target: '', ro: true });
    touch();
  }
}

/** Switching view keeps both in sync; a broken YAML keeps you on the YAML view. */
async function show(next: 'form' | 'yaml' | 'map'): Promise<void> {
  if (next === view) return;
  if (view === 'yaml') {
    if (checkYaml(yamlText)) return;
    draft = await window.parseSandboxTemplate(yamlText);
  }
  if (next === 'yaml') yamlText = toYaml($state.snapshot(draft));
  view = next;
}

async function save(): Promise<SandboxTemplateInfo | undefined> {
  if (!canSave) return undefined;
  error = '';
  if (view === 'yaml') draft = await window.parseSandboxTemplate(yamlText);
  const result = await window.saveSandboxTemplate({ template: $state.snapshot(draft), scope, folder: project?.folder });
  // saved under another name: the file it came from goes away
  if (originalId && originalId !== result.id) await window.removeSandboxTemplate(originalId, project?.folder);
  originalId = result.id;
  saved = true;
  return result;
}

async function saveAndStart(): Promise<void> {
  const result = await save();
  if (result) {
    router.goto(
      `/agent-workspaces/new?project=${encodeURIComponent(projectId)}&template=${encodeURIComponent(result.id)}`,
    );
  }
}

/** Fills a new template with the setup of a running sandbox, including what was allowed there. */
async function fromSandbox(key: string): Promise<SandboxTemplateContent> {
  const row = workspace.rows.find(r => r.key === key);
  if (!row) return emptyTemplate();
  const [configuration, hosts] = await Promise.all([
    window.getAgentWorkspaceConfiguration(row.sandbox.id),
    window.getSandboxHosts(row.sandbox.name, row.sandbox.gatewayName),
  ]);
  const allowed = hosts.filter(h => h.source === 'user' || h.source === 'other').map(h => h.host);
  return {
    ...emptyTemplate(row.displayName),
    description: `Saved from the sandbox ${row.sandbox.name}.`,
    agent: row.sandbox.labels?.[AGENT_LABEL],
    image: configuration.image,
    network: { mode: 'deny', hosts: allowed.length > 0 ? [...new Set(allowed)] : undefined },
    mounts: configuration.mounts ?? [],
    secrets: configuration.secrets ?? [],
  };
}

async function load(entry: Record<string, string>, editId?: string): Promise<void> {
  const owner = workspace.projects.find(p => p.id === entry.project);
  projectId = owner?.id ?? NO_PROJECT;
  templates = await window.listSandboxTemplates(owner?.folder);
  const existing = templates.find(t => t.id === editId);
  const source = templates.find(t => t.id === entry.copy);
  originalId = existing && existing.scope !== 'builtin' ? existing.id : undefined;
  scope = (existing ?? source)?.scope === 'repo' || (!existing && !source && owner) ? 'repo' : 'user';
  if (existing && existing.scope !== 'builtin') draft = contentOf(existing);
  else if (source) draft = { ...contentOf(source), name: `${source.name}-copy` };
  else if (entry.sandbox) draft = await fromSandbox(entry.sandbox);
  else
    draft = { ...emptyTemplate(), extends: entry.extends ?? (existing?.scope === 'builtin' ? existing.id : undefined) };
  view = 'form';
  saved = false;
  error = '';
}

// the editor is filled again whenever it is opened for another template
$effect(() => {
  const entry = query;
  const editId = id;
  untrack(() => {
    load(entry, editId).catch((err: unknown) => report('Loading the template', err));
  });
});

const SECTION = 'mb-4 p-4 rounded-xl border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]';
const TITLE = 'text-sm font-bold text-[var(--pd-content-header)]';
const HINT = 'mb-3 text-xs opacity-70';
const FIELD =
  'h-8 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-bg)] text-sm min-w-0';
const ROW = 'flex items-center gap-2 mb-2 text-sm';
const KEY = 'w-36 shrink-0 text-xs opacity-70';
const ICON_BTN = 'grid place-items-center w-6 h-6 rounded-md hover:bg-[var(--pd-content-card-hover-bg)]';
const SEG = 'h-7 px-3 rounded-md text-xs font-semibold';
const SEVERITY = {
  error: 'text-[var(--pd-state-error)]',
  warning: 'text-[var(--pd-state-warning)]',
  info: 'opacity-70',
};
</script>

<div class="flex flex-col w-full h-full min-h-0 bg-[var(--pd-content-bg)] text-[var(--pd-content-text)]">
  <div class="flex items-center gap-3 px-6 py-3 border-b border-[var(--pd-content-card-border)]">
    <div class="flex-1 min-w-0">
      <input
        class="w-full max-w-md bg-transparent text-lg font-bold outline-none text-[var(--pd-content-header)] {draft.name.trim()
          ? ''
          : 'border-b border-[var(--pd-state-error)]'}"
        aria-label="Template name"
        placeholder="Template name"
        bind:value={draft.name}
        oninput={touch} />
      <p class="text-xs opacity-70 truncate">
        {scope === 'repo' ? `Project template · ${project?.name ?? 'choose a project'}` : 'Personal template'} ·
        <span class="font-mono">{filePath(draft.name, scope, project?.folder)}</span>
        {#if draft.extends}· extends <b>{templates.find(t => t.id === draft.extends)?.name ?? draft.extends}</b>{/if}
      </p>
    </div>
    <div class="flex p-0.5 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
      <button
        class="{SEG} {view === 'map' ? 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]' : ''}"
        aria-pressed={view === 'map'}
        onclick={(): void => {
          show('map').catch((err: unknown) => report('Reading the YAML', err));
        }}>Visual</button>
      <button
        class="{SEG} {view === 'form' ? 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]' : ''}"
        aria-pressed={view === 'form'}
        onclick={(): void => {
          show('form').catch((err: unknown) => report('Reading the YAML', err));
        }}>Form</button>
      <button
        class="{SEG} {view === 'yaml' ? 'bg-[var(--pd-button-primary-bg)] text-[var(--pd-button-text)]' : ''}"
        aria-pressed={view === 'yaml'}
        onclick={(): void => {
          show('yaml').catch((err: unknown) => report('Writing the YAML', err));
        }}>YAML</button>
    </div>
    <Button
      type="secondary"
      icon={faPlay}
      disabled={!canSave}
      title="Saves the template, then opens New sandbox with it"
      onclick={(): void => {
        saveAndStart().catch((err: unknown) => report('Saving the template', err));
      }}>Save and try in a sandbox</Button>
    <Button
      icon={faFloppyDisk}
      disabled={!canSave}
      title={canSave ? 'Save template' : `Fix ${errors.length + (yamlProblem ? 1 : 0)} error(s) first`}
      onclick={(): void => {
        save().catch((err: unknown) => report('Saving the template', err));
      }}>{saved ? 'Saved' : 'Save template'}</Button>
  </div>

  <div class="grid grid-cols-[minmax(0,1fr)_340px] flex-1 min-h-0">
    <div class="overflow-auto px-6 py-5">
      {#if view === 'map'}
        <p class={HINT}>What a sandbox started from this template gets. Edit the lines in the Form or YAML view.</p>
        <BoundaryMapGrouped boundary={boundary} name={draft.name || 'new template'} />
      {:else if view === 'yaml'}
        <p class={HINT}>
          This is the file Kaiden writes. Edit it here and the Form view follows when you switch. Inherited lines are
          not repeated: they come from <span class="font-mono">extends</span>.
        </p>
        <textarea
          class="w-full h-[60vh] p-3 rounded-xl border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)] font-mono text-xs"
          aria-label="Template YAML"
          spellcheck="false"
          bind:value={yamlText}
          oninput={touch}></textarea>
        <p class="mt-2 text-xs {yamlProblem ? SEVERITY.error : 'opacity-70'}" role="status">
          {#if yamlProblem}
            {yamlProblem.line ? `Line ${yamlProblem.line}: ` : ''}{yamlProblem.message}
          {:else}
            Valid · applied when you switch view or save
          {/if}
        </p>
      {:else}
        <section class={SECTION} aria-label="Basics">
          <h2 class={TITLE}>Basics</h2>
          <p class={HINT}>Name, where it is saved, what it builds on.</p>
          <label class={ROW}>
            <span class={KEY}>Description</span>
            <input class="{FIELD} flex-1" placeholder="Shown in lists" bind:value={draft.description} oninput={touch} />
          </label>
          <label class={ROW}>
            <span class={KEY}>Saved in</span>
            <select class="{FIELD} flex-1" aria-label="Saved in" bind:value={scope} onchange={touch}>
              <option value="user">Personal · only on this computer</option>
              <option value="repo">A project · committed with the code</option>
            </select>
            {#if scope === 'repo'}
              <select class="{FIELD} flex-1" aria-label="Project" bind:value={projectId} onchange={touch}>
                <option value={NO_PROJECT} disabled>Choose a project</option>
                {#each workspace.projects as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
              </select>
            {/if}
          </label>
          <label class={ROW}>
            <span class={KEY}>Builds on</span>
            <select
              class="{FIELD} flex-1"
              aria-label="Builds on"
              value={draft.extends ?? ''}
              onchange={(e): void => {
                draft.extends = e.currentTarget.value || undefined;
                draft.exclude = undefined;
                touch();
              }}>
              <option value="">Nothing: it starts from its own lines</option>
              {#each parents as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
            </select>
          </label>
          {#if draft.extends}
            <p class="text-xs opacity-70">
              Everything from the extended template is included and stays up to date. Inherited lines can be excluded,
              or overridden by adding a line with the same name.
            </p>
          {/if}
        </section>

        <section class={SECTION} aria-label="Files">
          <h2 class={TITLE}>Files</h2>
          <p class={HINT}>What the agent can read and change on your machine, besides the project folder.</p>
          {#each linesOf('files') as line (line.key)}
            <div class="{ROW} opacity-80">
              <span class="flex-1 truncate font-mono text-xs {line.excluded || line.overridden ? 'line-through opacity-50' : ''}"
                >{line.label}</span>
              <span class="text-[11px] opacity-60">{line.overridden ? 'overridden here' : `from ${line.from}`}</span>
              {#if !line.overridden}
                <Button type="link" onclick={(): void => exclude(line.key)}>{line.excluded ? 'Restore' : 'Exclude'}</Button>
              {/if}
            </div>
          {/each}
          {#each draft.mounts as mount, index (index)}
            <div class={ROW}>
              <input class="{FIELD} flex-1 font-mono" aria-label="Folder path" placeholder="~/Dev/shared-libs" bind:value={mount.host} oninput={touch} />
              <input class="{FIELD} w-32 font-mono" aria-label="Path in the sandbox" placeholder="in sandbox" bind:value={mount.target} oninput={touch} />
              <select
                class={FIELD}
                aria-label="Access"
                value={mount.ro ? 'ro' : 'rw'}
                onchange={(e): void => {
                  mount.ro = e.currentTarget.value === 'ro';
                  touch();
                }}>
                <option value="ro">read-only</option>
                <option value="rw">read-write</option>
              </select>
              <button
                class={ICON_BTN}
                title="Remove"
                aria-label="Remove folder {mount.host}"
                onclick={(): void => {
                  draft.mounts.splice(index, 1);
                  touch();
                }}><Icon icon={faXmark} size="xs" /></button>
            </div>
          {/each}
          <Button
            type="secondary"
            icon={faFolderOpen}
            onclick={(): void => {
              browseMount().catch((err: unknown) => report('Choosing the folder', err));
            }}>Share a folder</Button>
        </section>

        <section class={SECTION} aria-label="Network">
          <h2 class={TITLE}>Network</h2>
          <p class={HINT}>Hosts the sandbox may reach.</p>
          <label class={ROW}>
            <span class={KEY}>Access</span>
            <select class="{FIELD} flex-1" aria-label="Network access" bind:value={draft.network.mode} onchange={touch}>
              <option value="deny">Only the hosts listed · everything else is blocked and reported</option>
              <option value="allow">Open · any host: not recommended</option>
            </select>
          </label>
          <StringListEditor
            item="host"
            items={draft.network.hosts ?? []}
            placeholder="api.example.com"
            inherited={linesOf('net')}
            onexclude={exclude}
            onchange={(hosts): void => {
              draft.network.hosts = hosts.length > 0 ? hosts : undefined;
              touch();
            }} />
        </section>

        <section class={SECTION} aria-label="Credentials">
          <h2 class={TITLE}>Credentials</h2>
          <p class={HINT}>Secrets of your Secret Vault the agent can use without seeing them.</p>
          <StringListEditor
            item="credential"
            items={draft.secrets}
            options={[...new Set(secrets.current.map(s => s.name))]}
            inherited={linesOf('creds')}
            onexclude={exclude}
            onchange={(names): void => {
              draft.secrets = names;
              touch();
            }} />
        </section>

        <section class={SECTION} aria-label="Tools">
          <h2 class={TITLE}>Tools</h2>
          <p class={HINT}>Skills and MCP servers.</p>
          <div class="mb-1 text-xs font-semibold">Skills</div>
          <StringListEditor
            item="skill"
            items={draft.skills}
            options={skills.current.map(s => s.name)}
            inherited={linesOf('skills')}
            onexclude={exclude}
            onchange={(names): void => {
              draft.skills = names;
              touch();
            }} />
          <div class="mt-3 mb-1 text-xs font-semibold">MCP servers</div>
          <StringListEditor
            item="MCP server"
            items={draft.mcpServers}
            options={mcpServers.current.map(m => m.id)}
            inherited={linesOf('mcp')}
            onexclude={exclude}
            onchange={(ids): void => {
              draft.mcpServers = ids;
              touch();
            }} />
        </section>

        <section class={SECTION} aria-label="Environment">
          <h2 class={TITLE}>Environment</h2>
          <p class={HINT}>Image, resources, variables, ports, add-ons.</p>
          <label class={ROW}>
            <span class={KEY}>Image</span>
            <input
              class="{FIELD} flex-1 font-mono"
              aria-label="Image"
              placeholder={resolved.image ?? 'The agent\'s image'}
              bind:value={draft.image}
              oninput={touch} />
          </label>
          <div class={ROW}>
            <span class={KEY}>Resources</span>
            <select class={FIELD} aria-label="CPU" value={String(draft.resources?.cpu ?? '')} onchange={(e): void => setResource('cpu', e.currentTarget.value)}>
              <option value="">Default CPU</option>
              {#each [1, 2, 4, 8, 16] as n (n)}<option value={String(n)}>{n} CPU</option>{/each}
            </select>
            <select
              class={FIELD}
              aria-label="Memory"
              value={String(draft.resources?.memoryGiB ?? '')}
              onchange={(e): void => setResource('memoryGiB', e.currentTarget.value)}>
              <option value="">Default memory</option>
              {#each [2, 4, 8, 16, 32, 64] as n (n)}<option value={String(n)}>{n} GiB</option>{/each}
            </select>
          </div>
          <div class="mt-3 mb-1 text-xs font-semibold">Environment variables</div>
          {#each draft.environment ?? [] as variable, index (index)}
            <div class={ROW}>
              <input class="{FIELD} w-48 font-mono" aria-label="Variable name" placeholder="NAME" bind:value={variable.name} oninput={touch} />
              <input
                class="{FIELD} flex-1 font-mono"
                aria-label="Variable value"
                placeholder={'a value, or ${parameter}'}
                bind:value={variable.value}
                oninput={touch} />
              <button
                class={ICON_BTN}
                title="Remove"
                aria-label="Remove variable {variable.name}"
                onclick={(): void => {
                  draft.environment = draft.environment?.filter((_, i) => i !== index);
                  touch();
                }}><Icon icon={faXmark} size="xs" /></button>
            </div>
          {/each}
          <Button
            type="secondary"
            icon={faPlus}
            onclick={(): void => {
              draft.environment = [...(draft.environment ?? []), { name: '', value: '' }];
              touch();
            }}>Add a variable</Button>
          <div class="mt-3 mb-1 text-xs font-semibold">Ports opened to your machine</div>
          <StringListEditor
            item="port"
            items={(draft.ports ?? []).map(String)}
            placeholder="8080"
            inherited={linesOf('ports')}
            onexclude={exclude}
            onchange={setPorts} />
          <div class="mt-3 mb-1 text-xs font-semibold">Add-on images</div>
          <StringListEditor
            item="add-on"
            items={draft.addonImages ?? []}
            placeholder="quay.io/org/addon:tag"
            inherited={linesOf('addons')}
            onexclude={exclude}
            onchange={(images): void => {
              draft.addonImages = images.length > 0 ? images : undefined;
              touch();
            }} />
        </section>

        <section class={SECTION} aria-label="Agent">
          <h2 class={TITLE}>Agent</h2>
          <p class={HINT}>A proposal: whoever starts the sandbox can still pick another agent.</p>
          <div class={ROW}>
            <select
              class="{FIELD} flex-1"
              aria-label="Preferred agent"
              value={draft.agent ?? ''}
              onchange={(e): void => {
                draft.agent = e.currentTarget.value || undefined;
                touch();
              }}>
              <option value="">Chosen at start</option>
              {#each agents.current as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
            </select>
            <select class="{FIELD} flex-1" aria-label="Preferred model" value={modelKey} onchange={(e): void => setModel(e.currentTarget.value)}>
              <option value="">Model chosen at start</option>
              {#each models.current as m (`${m.providerId}::${m.connectionId}::${m.label}`)}
                <option value="{m.providerId}::{m.label}">{m.label}</option>
              {/each}
            </select>
          </div>
        </section>

        <section class={SECTION} aria-label="Parameters">
          <h2 class={TITLE}>Parameters</h2>
          <p class={HINT}>
            Questions asked when a sandbox starts. Use one in a host or a variable as <span class="font-mono">{'${name}'}</span>.
          </p>
          {#each linesOf('params') as line (line.key)}
            <div class="{ROW} opacity-80">
              <span class="flex-1 font-mono text-xs {line.excluded || line.overridden ? 'line-through opacity-50' : ''}">{line.label}</span>
              <span class="text-[11px] opacity-60">{line.overridden ? 'overridden here' : `from ${line.from}`}</span>
            </div>
          {/each}
          {#each draft.parameters ?? [] as parameter, index (index)}
            <div class={ROW}>
              <input class="{FIELD} w-28 font-mono" aria-label="Parameter name" placeholder="name" bind:value={parameter.name} oninput={touch} />
              <input class="{FIELD} flex-1" aria-label="Question" placeholder="Question" bind:value={parameter.label} oninput={touch} />
              <select class={FIELD} aria-label="Kind" bind:value={parameter.kind} onchange={touch}>
                <option value="choice">choice</option>
                <option value="text">free text</option>
              </select>
              {#if parameter.kind === 'choice'}
                <input
                  class="{FIELD} w-40"
                  aria-label="Choices"
                  placeholder="staging, sandbox"
                  value={(parameter.choices ?? []).join(', ')}
                  onchange={(e): void => {
                    const choices = e.currentTarget.value
                      .split(',')
                      .map(c => c.trim())
                      .filter(c => c !== '');
                    parameter.choices = choices.length > 0 ? choices : undefined;
                    touch();
                  }} />
              {/if}
              <input class="{FIELD} w-28" aria-label="Default" placeholder="default" bind:value={parameter.default} oninput={touch} />
              <button
                class={ICON_BTN}
                title="Remove"
                aria-label="Remove parameter {parameter.name}"
                onclick={(): void => {
                  draft.parameters = draft.parameters?.filter((_, i) => i !== index);
                  touch();
                }}><Icon icon={faXmark} size="xs" /></button>
            </div>
          {/each}
          <Button
            type="secondary"
            icon={faPlus}
            onclick={(): void => {
              draft.parameters = [...(draft.parameters ?? []), { name: '', label: '', kind: 'choice' }];
              touch();
            }}>Add a parameter</Button>
        </section>
      {/if}
    </div>

    <aside
      class="overflow-auto px-5 py-5 border-l border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)] text-sm"
      aria-label="Template checks">
      <h2 class={TITLE}>This template</h2>
      <p class="mt-1 text-xs opacity-80">
        {resolved.mounts.length + 1} folder{resolved.mounts.length === 0 ? '' : 's'} ·
        {resolved.network.mode === 'allow' ? 'any host' : `${resolved.network.hosts?.length ?? 0} hosts`} ·
        {resolved.secrets.length} credential{resolved.secrets.length === 1 ? '' : 's'} ·
        {resolved.skills.length + resolved.mcpServers.length} tool{resolved.skills.length + resolved.mcpServers.length === 1 ? '' : 's'}
      </p>

      <h2 class="{TITLE} mt-5">Checks</h2>
      {#each problems as problem (problem.text)}
        <p class="mt-1.5 text-xs {SEVERITY[problem.severity]}">{problem.text}</p>
      {:else}
        <p class="mt-1.5 text-xs opacity-70">No problem found.</p>
      {/each}
      {#if scope === 'repo' && !project}
        <p class="mt-1.5 text-xs {SEVERITY.error}">Choose the project it is saved in.</p>
      {/if}
      {#if error}<p class="mt-1.5 text-xs {SEVERITY.error}" role="alert">{error}</p>{/if}

      <h2 class="{TITLE} mt-5">Asked when a sandbox starts</h2>
      {#each resolved.parameters ?? [] as p (p.name)}
        <p class="mt-1 text-xs">{p.label || p.name} <span class="opacity-60">{p.default ? `· default ${p.default}` : ''}</span></p>
      {:else}
        <p class="mt-1 text-xs opacity-70">Nothing besides the project and the agent.</p>
      {/each}

      <p class="mt-5 text-xs opacity-70">
        {scope === 'repo'
          ? 'Commit the file to share it with the team.'
          : 'Only on this computer.'} Sandboxes already running keep their setup; new ones use this version.
      </p>
    </aside>
  </div>
</div>
