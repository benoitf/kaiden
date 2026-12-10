<script lang="ts">
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import {
  faCheck,
  faCircleExclamation,
  faFolder,
  faGlobe,
  faKey,
  faLock,
  faShieldHalved,
  faSliders,
  faWrench,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { router } from 'tinro';

import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';

import AccessTag from './AccessTag.svelte';
import type { Section } from './boundary-model';
import { sentence } from './boundary-model';
import { SCOPES } from './boundary-scope';
import { boundarySession as session } from './boundary-session.svelte';
import BoundaryPickers from './BoundaryPickers.svelte';
import BoundaryRowLabel from './BoundaryRowLabel.svelte';
import BoundaryStart from './BoundaryStart.svelte';
import ScopeChip from './ScopeChip.svelte';

const GROUPS: { scope: SandboxTemplateInfo['scope']; title: string; sub: string }[] = [
  { scope: 'repo', title: 'Suggested for this folder', sub: 'from .kaiden/templates' },
  { scope: 'user', title: 'Yours', sub: 'saved on this machine' },
  { scope: 'builtin', title: 'Starters', sub: 'shipped with Kaiden' },
];

const QUESTIONS: {
  sec: Section;
  icon: IconDefinition;
  title: string;
  tag?: { kind: 'fixed' | 'live'; text: string };
  empty: string;
}[] = [
  {
    sec: 'files',
    icon: faFolder,
    title: 'What files can it see?',
    tag: { kind: 'fixed', text: 'Fixed until restart' },
    empty: 'No files from your machine.',
  },
  {
    sec: 'net',
    icon: faGlobe,
    title: 'Where can it connect?',
    tag: { kind: 'live', text: 'Can change while running' },
    empty: 'Nowhere. The network is closed.',
  },
  {
    sec: 'creds',
    icon: faKey,
    title: 'Which credentials can it use?',
    tag: { kind: 'fixed', text: 'Never shown to the agent' },
    empty: 'None.',
  },
  { sec: 'equip', icon: faWrench, title: 'What is it equipped with?', empty: 'Nothing yet.' },
];

const boundary = $derived(session.boundary);
const template = $derived(session.template);
const changes = $derived(
  session.tweaks.removed.length +
    session.tweaks.hosts.length +
    session.tweaks.mounts.length +
    session.tweaks.secrets.length +
    session.tweaks.skills.length,
);

function hostCount(t: SandboxTemplateInfo): string {
  return t.network.mode === 'allow' ? 'any' : String(t.network.hosts?.length ?? 0);
}

function browse(): void {
  session.browse().catch((err: unknown) => {
    console.error('Failed to select the working directory', err);
    session.error = `Failed to select the working directory: ${String(err)}`;
  });
}
</script>

<div class="grid grid-cols-[minmax(0,1fr)_460px] h-full min-h-0">
  <div class="overflow-auto px-7 py-5">
    <div class="text-xs uppercase tracking-wider opacity-60">New sandbox</div>
    <h1 class="text-xl font-bold text-[var(--pd-content-header)]">
      Where's the code, and how do you want to work on it?
    </h1>
    <div class="flex items-center gap-2 mt-2 mb-5">
      <div
        class="flex flex-1 items-center gap-2 h-10 px-3 rounded-lg bg-[var(--pd-content-card-bg)] border border-[var(--pd-content-card-border)]">
        <Icon icon={faFolder} />
        <span class="flex-1 font-mono text-sm truncate {session.folder ? '' : 'opacity-60'}"
          >{session.folder || 'No folder — the sandbox starts with an empty workspace'}</span>
        {#if session.repository}
          <ScopeChip scope="repo" text="{session.repository}{session.branch ? ` · ${session.branch}` : ''}" />
        {/if}
      </div>
      <Button type="secondary" onclick={browse}>Browse</Button>
    </div>

    {#each GROUPS as group (group.scope)}
      {@const list = session.templates.filter(t => t.scope === group.scope)}
      {#if list.length > 0}
        <div class="mb-5">
          <div class="flex items-center gap-2 mb-2 text-xs font-semibold">
            <ScopeChip scope={group.scope} />
            <span>{group.title}</span>
            <span class="font-normal opacity-60">· {group.sub}</span>
            <span class="flex-1 h-px bg-[var(--pd-content-card-border)]"></span>
          </div>
          <div class="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2">
            {#each list as t (t.id)}
              <button
                class="flex flex-col gap-1.5 text-left px-3 py-3 rounded-xl border border-l-[3px] bg-[var(--pd-content-card-bg)] hover:bg-[var(--pd-content-card-hover-bg)] {SCOPES[
                  t.scope
                ].borderLeft} {t.id === template.id
                  ? 'border-[var(--pd-content-card-border-selected)] ring-1 ring-[var(--pd-content-card-border-selected)]'
                  : 'border-[var(--pd-content-card-border)]'}"
                aria-pressed={t.id === template.id}
                onclick={(): void => session.selectTemplate(t.id)}>
                <span class="truncate font-semibold text-sm">{t.name}</span>
                <span class="text-xs opacity-70 min-h-8">{t.description ?? ''}</span>
                <span class="flex gap-3 text-[11px] opacity-80">
                  <span title="Extra folders from your machine"
                    ><Icon icon={faFolder} size="xs" /> {t.mounts.length} extra</span>
                  <span title="Hosts it can reach"><Icon icon={faGlobe} size="xs" /> {hostCount(t)}</span>
                  <span title="Credentials it can use"><Icon icon={faKey} size="xs" /> {t.secrets.length}</span>
                </span>
              </button>
            {/each}
          </div>
        </div>
      {/if}
    {/each}
  </div>

  <aside
    class="flex flex-col min-h-0 border-l border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-inset-bg)]"
    aria-label="Boundary passport">
    <div class="px-5 pt-4 pb-3 border-b border-[var(--pd-content-card-border)]">
      <div class="text-xs uppercase tracking-wider opacity-60">Boundary · before you start</div>
      <h2 class="text-lg font-bold mt-1 mb-2 text-[var(--pd-content-header)]">{template.name}</h2>
      <div class="flex flex-wrap items-center gap-1.5 text-[11px] opacity-90">
        Built from <ScopeChip scope={template.scope} text={template.name} /> +
        <ScopeChip scope="user" text="My defaults" />
      </div>
      <div
        class="mt-3 px-3 py-2 rounded-lg text-sm bg-[var(--pd-content-card-bg)] border border-[var(--pd-content-card-border)]">
        {sentence(boundary)}
        {#if changes > 0}
          <ScopeChip scope="sandbox" text="{changes} change{changes > 1 ? 's' : ''} for this sandbox" />
        {/if}
      </div>
    </div>

    <div class="flex-1 overflow-auto px-5 pb-3">
      {#each QUESTIONS as q (q.sec)}
        <div class="py-3 border-b border-dashed border-[var(--pd-content-card-border)]">
          <div class="flex items-center gap-2 mb-2 font-semibold text-sm">
            <Icon icon={q.icon} class="text-[var(--pd-button-primary-bg)]" />
            <span class="flex-1">{q.title}</span>
            {#if q.tag}<AccessTag kind={q.tag.kind} text={q.tag.text} />{/if}
          </div>
          {#each boundary[q.sec] as x (x.key)}
            <div
              class="group flex items-center gap-2 px-2 py-1 -mx-2 rounded-md text-sm hover:bg-[var(--pd-content-card-bg)]"
              title="From: {x.layer === 'me' ? 'My defaults' : SCOPES[x.src].long}">
              <span class="w-2 h-2 rounded-full flex-none {SCOPES[x.src].bg}"></span>
              <div class="flex flex-1 min-w-0 items-center gap-2 flex-wrap"><BoundaryRowLabel row={x} /></div>
              {#if x.locked}
                <span class="opacity-50" title="Always part of the sandbox"><Icon icon={faLock} size="xs" /></span>
              {:else}
                <button
                  class="opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded hover:text-[var(--pd-state-error)]"
                  title={x.removed ? 'Put back' : 'Remove for this sandbox'}
                  aria-label="{x.removed ? 'Put back' : 'Remove'} {x.label}"
                  onclick={(): void => session.toggle(x)}>
                  <Icon icon={x.removed ? faCheck : faXmark} size="xs" />
                </button>
              {/if}
            </div>
            {#if x.missing}
              <div class="flex gap-1.5 pl-6 pb-1.5 text-[11px] text-[var(--pd-state-warning)]">
                <Icon icon={faCircleExclamation} size="xs" /><span>Not applied — {x.missing}</span>
              </div>
            {/if}
          {:else}
            <div class="text-xs opacity-60">{q.empty}</div>
          {/each}
        </div>
      {/each}
      <div class="flex items-center gap-2 pt-3 text-[11px] opacity-60">
        <Icon icon={faShieldHalved} size="xs" />
        <span>Every request leaving the sandbox is checked by OpenShell.</span>
      </div>
    </div>

    <div class="px-5 py-3 border-t border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
      <div class="mb-3"><BoundaryPickers /></div>
      <div class="flex gap-2">
        <Button
          type="secondary"
          icon={faSliders}
          title="Opens the step-by-step wizard, pre-filled with this boundary"
          onclick={(): void => session.customize()}>Customize</Button>
        <BoundaryStart
          class="flex-1"
          label="Start sandbox"
          onstarted={(): void => router.goto('/agent-workspaces')} />
      </div>
      {#if session.blocker}
        <div class="mt-2 text-xs text-[var(--pd-state-warning)]" role="status">{session.blocker}</div>
      {:else}
        <div class="mt-2 text-[11px] opacity-70">
          Creates <span class="font-mono">{session.sandboxName}</span> on gateway
          <span class="font-mono">{session.gateway}</span>
        </div>
      {/if}
      {#if session.error}
        <div class="mt-2 text-xs text-[var(--pd-state-error)]" role="alert">{session.error}</div>
      {/if}
    </div>
  </aside>
</div>
