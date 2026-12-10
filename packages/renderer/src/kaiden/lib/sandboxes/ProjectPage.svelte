<script lang="ts">
import {
  faBox,
  faCodeBranch,
  faEllipsisVertical,
  faFolder,
  faLayerGroup,
  faPlay,
  faShieldHalved,
  faStop,
  faThumbtack,
  faTrash,
} from '@fortawesome/free-solid-svg-icons';
import { Button, DropdownMenu } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { router } from 'tinro';

import { SCOPES } from '/@/kaiden/lib/boundary-demo/boundary-scope';
import ScopeChip from '/@/kaiden/lib/boundary-demo/ScopeChip.svelte';
import { withConfirmation } from '/@/lib/dialogs/messagebox-utils';
import ListItemButtonIcon from '/@/lib/ui/ListItemButtonIcon.svelte';
import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';
import type { WorkspaceProjectAnalysis } from '/@api/workspace-project-info';

import type { SandboxRow } from './sandbox-view-model';
import { filterRows, isLiveStatus, NO_PROJECT } from './sandbox-view-model';
import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';
import SandboxPreviewPanel from './SandboxPreviewPanel.svelte';
import SandboxTable from './SandboxTable.svelte';

interface Props {
  projectId: string;
}

let { projectId }: Props = $props();

let tab = $state<'sandboxes' | 'templates'>('sandboxes');
let selectedKey = $state<string>();

const project = $derived(workspace.projects.find(p => p.id === projectId));
const rows = $derived(filterRows(workspace.rows, { projectId }));
const selected = $derived(rows.find(r => r.key === selectedKey));
const live = $derived(rows.filter(r => isLiveStatus(r.status)).length);
const shortcuts = $derived((project?.startShortcuts ?? []).toSorted((a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0)));
// templates and git state are read again whenever the project's folder changes
const templates = $derived<SandboxTemplateInfo[]>(await window.listSandboxTemplates(project?.folder));
const git = $derived<WorkspaceProjectAnalysis | undefined>(
  project ? await window.analyzeWorkspaceProject(project.folder) : undefined,
);
const newSandboxUrl = $derived(`/agent-workspaces/new?project=${encodeURIComponent(project?.id ?? NO_PROJECT)}`);

function templateName(id: string): string {
  return templates.find(t => t.id === id)?.name ?? id;
}

function report(action: string, promise: Promise<unknown>): void {
  promise.catch((err: unknown) => console.error(`${action} failed`, err));
}

function setDefault(template: SandboxTemplateInfo): void {
  if (project)
    report('Set default template', window.updateWorkspaceProject(project.id, { defaultTemplateId: template.id }));
}

function remove(): void {
  if (!project) return;
  const target = project;
  withConfirmation(() => {
    report('Remove project', window.removeWorkspaceProject(target.id));
    router.goto('/agent-workspaces');
  }, `remove ${target.name} from Kaiden (the folder on disk is not touched)`);
}

const TAB = 'flex items-center gap-2 h-9 px-3 border-b-2 text-sm';
const TAB_ON = 'border-[var(--pd-button-primary-bg)] font-semibold text-[var(--pd-content-header)]';
const TAB_OFF = 'border-transparent opacity-70';
</script>

<div class="flex w-full h-full min-h-0 bg-[var(--pd-content-bg)] text-[var(--pd-content-text)]">
  <div class="flex-1 min-w-0 overflow-auto px-7 py-5">
    <div class="flex items-start gap-3 mb-3">
      <div class="flex-1 min-w-0">
        <h1 class="text-xl font-bold text-[var(--pd-content-header)]">{project?.name ?? 'No project'}</h1>
        <p class="flex items-center gap-2 font-mono text-xs opacity-70">
          {#if project}
            <Icon icon={faFolder} size="xs" /><span class="truncate">{project.folder}</span>
            {#if git?.gitRepository}
              <Icon icon={faCodeBranch} size="xs" /><span class="truncate"
                >{git.gitRepository}{git.gitBranch ? ` · ${git.gitBranch}` : ''}</span>
            {/if}
          {:else}
            <Icon icon={faBox} size="xs" />Sandboxes started without a folder or repository
          {/if}
        </p>
      </div>
      {#if shortcuts[0]}
        {@const first = shortcuts[0]}
        <Button
          icon={faPlay}
          title="{templateName(first.templateId)} · {first.agent}"
          onclick={(): void => router.goto(`${newSandboxUrl}&shortcut=${encodeURIComponent(first.id)}`)}
          >Start {templateName(first.templateId)}</Button>
        <DropdownMenu icon={faPlay} title="Start from another sandbox template">
          {#each shortcuts as s (s.id)}
            <ListItemButtonIcon
              title="{templateName(s.templateId)} · {s.agent}"
              icon={faPlay}
              menu={true}
              onClick={(): void => router.goto(`${newSandboxUrl}&shortcut=${encodeURIComponent(s.id)}`)} />
          {/each}
          <ListItemButtonIcon
            title="New sandbox…"
            icon={faShieldHalved}
            menu={true}
            onClick={(): void => router.goto(newSandboxUrl)} />
        </DropdownMenu>
      {:else}
        <Button icon={faPlay} onclick={(): void => router.goto(newSandboxUrl)}>Set up and start</Button>
      {/if}
      {#if project}
        {@const current = project}
        <DropdownMenu icon={faEllipsisVertical} title="More actions for {current.name}">
          <ListItemButtonIcon
            title={current.pinned ? 'Unpin' : 'Pin to top'}
            icon={faThumbtack}
            menu={true}
            onClick={(): void => report('Pin project', workspace.togglePinProject(current))} />
          <ListItemButtonIcon
            title="Stop all sandboxes ({live})"
            icon={faStop}
            menu={true}
            enabled={live > 0}
            onClick={(): void => report('Stop all sandboxes', workspace.stopAll(current))} />
          <ListItemButtonIcon title="Remove from Kaiden…" icon={faTrash} menu={true} onClick={remove} />
        </DropdownMenu>
      {/if}
    </div>

    {#if project}
      <div class="flex gap-1 mb-4 border-b border-[var(--pd-content-card-border)]" role="tablist">
        <button
          class="{TAB} {tab === 'sandboxes' ? TAB_ON : TAB_OFF}"
          role="tab"
          aria-selected={tab === 'sandboxes'}
          onclick={(): string => (tab = 'sandboxes')}><Icon icon={faShieldHalved} size="xs" />Sandboxes {rows.length}</button>
        <button
          class="{TAB} {tab === 'templates' ? TAB_ON : TAB_OFF}"
          role="tab"
          aria-selected={tab === 'templates'}
          onclick={(): string => (tab = 'templates')}
          ><Icon icon={faLayerGroup} size="xs" />Sandbox templates {templates.length}</button>
      </div>
    {/if}

    {#if tab === 'sandboxes' || !project}
      <SandboxTable
        rows={rows}
        singleProject={true}
        selectedKey={selectedKey}
        onselect={(row: SandboxRow): string => (selectedKey = row.key)} />
    {:else}
      <p class="mb-3 text-xs opacity-70">
        Templates in <span class="font-mono">.kaiden/templates</span> are shared with everyone who works on the repository.
        <a class="underline ml-1" href="/sandbox-templates/new?project={encodeURIComponent(project.id)}">New template</a>
      </p>
      <div class="flex flex-col rounded-xl overflow-hidden border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
        {#each templates as t (t.id)}
          {@const isDefault = project.defaultTemplateId === t.id}
          <div class="flex items-center gap-3 px-3 h-12 border-b border-[var(--pd-content-card-border)] text-sm">
            <span class="w-2 h-2 rounded-full {SCOPES[t.scope].bg}" title={SCOPES[t.scope].label}></span>
            <span class="font-semibold text-[var(--pd-content-header)]">{t.name}</span>
            {#if isDefault}<ScopeChip scope={t.scope} text="Default" />{/if}
            <span class="flex-1 truncate text-xs opacity-70">{t.description ?? ''}</span>
            <span class="text-xs opacity-60"
              >{workspace.rows.filter(r => r.sandbox.template === t.id).length} in use</span>
            <Button
              type="secondary"
              icon={faPlay}
              onclick={(): void => router.goto(`${newSandboxUrl}&template=${encodeURIComponent(t.id)}`)}>Start</Button>
            <DropdownMenu icon={faEllipsisVertical} title="More actions for {t.name}">
              <ListItemButtonIcon
                title="Open template"
                icon={faLayerGroup}
                menu={true}
                onClick={(): void => router.goto(`/sandbox-templates/edit/${encodeURIComponent(t.id)}`)} />
              <ListItemButtonIcon
                title={isDefault ? 'Default for this project' : 'Set as default for this project'}
                icon={faThumbtack}
                menu={true}
                enabled={!isDefault}
                onClick={(): void => setDefault(t)} />
            </DropdownMenu>
          </div>
        {/each}
      </div>
    {/if}
  </div>
  {#if workspace.ui.panel}
    <SandboxPreviewPanel row={selected} />
  {/if}
</div>
