<script lang="ts">
import { Button, ErrorMessage, Input } from '@podman-desktop/ui-svelte';
import { router } from 'tinro';

import Dialog from '/@/lib/dialogs/Dialog.svelte';
import type { ProjectStackInfo, WorkspaceProjectAnalysis } from '/@api/workspace-project-info';

import { sandboxWorkspace as workspace } from './sandbox-workspace.svelte';

interface Props {
  onclose: () => void;
}

let { onclose }: Props = $props();

let source = $state<'folder' | 'git'>('folder');
let gitUrl = $state('');
let cloneTarget = $state('');
let analysis = $state<WorkspaceProjectAnalysis>();
let stack = $state<ProjectStackInfo>();
let name = $state('');
let error = $state('');
let busy = $state(false);

const existing = $derived(workspace.projects.find(p => p.folder === analysis?.folder));
const nameTaken = $derived(workspace.projects.some(p => p.name.trim() === name.trim()));
const canAdd = $derived(analysis !== undefined && name.trim() !== '' && !existing && !nameTaken && !busy);

async function inspect(work: () => Promise<WorkspaceProjectAnalysis | undefined>): Promise<void> {
  busy = true;
  error = '';
  try {
    const result = await work();
    if (!result) return;
    analysis = result;
    name = result.name;
    stack = await window.detectProjectStack(result.folder);
  } catch (err: unknown) {
    console.error('Failed to read the project', err);
    error = err instanceof Error ? err.message : String(err);
  } finally {
    busy = false;
  }
}

async function browse(): Promise<void> {
  await inspect(async () => {
    const selected = (
      await window.openDialog({ title: 'Select the project folder', selectors: ['openDirectory'] })
    )?.[0];
    return selected ? window.analyzeWorkspaceProject(selected) : undefined;
  });
}

async function clone(): Promise<void> {
  await inspect(() => window.cloneAndAnalyzeWorkspaceProject(gitUrl.trim(), cloneTarget.trim()));
}

async function add(): Promise<void> {
  if (!analysis) return;
  busy = true;
  error = '';
  try {
    const project = await window.createWorkspaceProject({
      name: name.trim(),
      description: analysis.description,
      folder: analysis.folder,
      skills: [],
      mcpServers: [],
      knowledges: [],
      secrets: [],
      filesystem: { mode: 'project', mounts: [] },
      network: { mode: 'deny' },
      defaultTemplateId: stack?.starterId,
    });
    onclose();
    router.goto(`/projects/${encodeURIComponent(project.id)}`);
  } catch (err: unknown) {
    console.error('Failed to add the project', err);
    error = err instanceof Error ? err.message : String(err);
  } finally {
    busy = false;
  }
}

function report(action: Promise<void>): void {
  action.catch((err: unknown) => console.error('Add project failed', err));
}

const CHOICE = 'flex-1 px-3 py-2 rounded-lg border text-left text-sm';
const ON = 'border-[var(--pd-content-card-border-selected)]';
const OFF = 'border-[var(--pd-content-card-border)]';
</script>

<Dialog title="Add a project" onclose={onclose}>
  {#snippet content()}
    <div class="flex flex-col gap-4 w-[520px]">
      <p class="text-sm opacity-80">A project is the code your sandboxes work on.</p>
      <div class="flex gap-2">
        <button class="{CHOICE} {source === 'folder' ? ON : OFF}" aria-pressed={source === 'folder'} onclick={(): string => (source = 'folder')}>
          <b class="block">A folder on this computer</b><span class="text-xs opacity-70">Code you already have</span>
        </button>
        <button class="{CHOICE} {source === 'git' ? ON : OFF}" aria-pressed={source === 'git'} onclick={(): string => (source = 'git')}>
          <b class="block">A git repository</b><span class="text-xs opacity-70">Cloned to a folder on this computer</span>
        </button>
      </div>

      {#if source === 'folder'}
        <div class="flex items-center gap-2">
          <span class="flex-1 font-mono text-xs truncate {analysis ? '' : 'opacity-60'}"
            >{analysis?.folder ?? 'No folder chosen'}</span>
          <Button type="secondary" disabled={busy} onclick={(): void => report(browse())}>Browse…</Button>
        </div>
      {:else}
        <div class="flex flex-col gap-2">
          <Input aria-label="Repository URL" placeholder="https://github.com/org/repo" bind:value={gitUrl} />
          <div class="flex gap-2">
            <Input aria-label="Folder to clone into" placeholder="~/Dev/repo" bind:value={cloneTarget} />
            <Button
              type="secondary"
              disabled={busy || !gitUrl.trim() || !cloneTarget.trim()}
              inProgress={busy}
              onclick={(): void => report(clone())}>Clone</Button>
          </div>
        </div>
      {/if}

      {#if analysis}
        <div class="p-3 rounded-lg border border-[var(--pd-content-card-border)] text-xs">
          {#if existing}
            <b>{existing.name}</b> is already one of your projects.
            <a class="underline ml-1" href="/projects/{encodeURIComponent(existing.id)}" onclick={onclose}>Open it</a>
          {:else}
            <ul class="flex flex-col gap-1">
              {#if analysis.gitRepository}
                <li>git remote {analysis.gitRepository}{analysis.gitBranch ? ` · ${analysis.gitBranch}` : ''}</li>
              {/if}
              {#if stack?.stack}
                <li>{stack.stack} · {stack.language} · {stack.packageManager} ({stack.files.join(', ')})</li>
              {:else}
                <li>No known stack detected: you pick a sandbox template for the first sandbox.</li>
              {/if}
              {#if stack && stack.templates > 0}
                <li>.kaiden/templates: {stack.templates} sandbox template{stack.templates === 1 ? '' : 's'}</li>
              {/if}
              {#if stack?.image}<li>devcontainer image {stack.image}</li>{/if}
            </ul>
          {/if}
        </div>
        {#if !existing}
          <Input aria-label="Project name" placeholder="Project name" bind:value={name} />
          {#if nameTaken}<ErrorMessage error="A project with this name already exists." />{/if}
        {/if}
      {/if}
      {#if error}<ErrorMessage error={error} />{/if}
    </div>
  {/snippet}
  {#snippet buttons()}
    <Button type="link" onclick={onclose}>Cancel</Button>
    <Button disabled={!canAdd} inProgress={busy} onclick={(): void => report(add())}>Add project</Button>
  {/snippet}
</Dialog>
