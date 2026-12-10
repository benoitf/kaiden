<script lang="ts">
import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import {
  faArrowRight,
  faCheck,
  faFolder,
  faGlobe,
  faKey,
  faLock,
  faMicrochip,
  faRobot,
  faShieldHalved,
  faWrench,
  faXmark,
} from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';
import { router } from 'tinro';

import type { SandboxTemplateInfo } from '/@api/sandbox-template-info';

import AccessTag from './AccessTag.svelte';
import type { Layer, Scope, Section } from './boundary-model';
import { folderName, sentence } from './boundary-model';
import { SCOPES } from './boundary-scope';
import { boundarySession as session } from './boundary-session.svelte';
import BoundaryLayerItem from './BoundaryLayerItem.svelte';
import BoundaryRowLabel from './BoundaryRowLabel.svelte';
import BoundaryStart from './BoundaryStart.svelte';
import ScopeChip from './ScopeChip.svelte';

const TEMPLATE_SCOPES: SandboxTemplateInfo['scope'][] = ['repo', 'user', 'builtin'];

const ROWS: { sec: Section; icon: IconDefinition; name: string; tag?: { kind: 'fixed' | 'live'; text: string } }[] = [
  { sec: 'files', icon: faFolder, name: 'Files', tag: { kind: 'fixed', text: 'Fixed until restart' } },
  { sec: 'net', icon: faGlobe, name: 'Network', tag: { kind: 'live', text: 'Live' } },
  { sec: 'creds', icon: faKey, name: 'Credentials', tag: { kind: 'fixed', text: 'Never shown to agent' } },
  { sec: 'equip', icon: faWrench, name: 'Equipment' },
];

const ADD_LABEL: Record<Section, string> = {
  files: 'folder',
  net: 'host',
  creds: 'credential',
  equip: 'skill',
};
const EMPTY_EFFECTIVE: Record<Section, string> = {
  files: 'Nothing from your machine',
  net: 'Nowhere — network closed',
  creds: 'None',
  equip: 'None',
};

let hoverKey = $state<string>();
// section whose "+ add" input is open
let adding = $state<Section>();
let newHost = $state('');

const boundary = $derived(session.boundary);
const template = $derived(session.template);
const columns = $derived<{ layer: Layer; scope: Scope; name: string; desc: string }[]>([
  { layer: 'template', scope: template.scope, name: 'Template', desc: template.name },
  {
    layer: 'me',
    scope: 'user',
    name: 'My defaults',
    desc: session.useMe ? 'Applied to everything you start' : 'Switched off',
  },
  { layer: 'sandbox', scope: 'sandbox', name: 'This sandbox', desc: 'Only here' },
]);
// what can still be added for this sandbox
const addable = $derived<Record<'creds' | 'equip', string[]>>({
  creds: Object.keys(session.secrets).filter(name => !boundary.creds.some(c => c.id === name)),
  equip: session.skills.filter(name => !boundary.equip.some(e => e.kind === 'Skill' && e.id === name)),
});

function setHover(key?: string): void {
  hoverKey = key;
}

function report(action: string, err: unknown): void {
  console.error(action, err);
  session.error = `${action}: ${err instanceof Error ? err.message : String(err)}`;
}

function add(sec: Section): void {
  if (sec === 'files') {
    session.browseMount().catch((err: unknown) => report('Failed to add a folder', err));
  } else {
    adding = adding === sec ? undefined : sec;
  }
}

function addHost(e: SubmitEvent): void {
  e.preventDefault();
  session.addHost(newHost);
  newHost = '';
  adding = undefined;
}

function pick(sec: 'creds' | 'equip', value: string): void {
  if (sec === 'creds') session.addSecret(value);
  else session.addSkill(value);
  adding = undefined;
}

function started(): void {
  router.goto('/agent-workspaces');
}

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && session.start()) started();
}

const TOKEN = 'inline-flex items-center gap-2 h-9 px-3 align-middle rounded-lg border bg-[var(--pd-content-card-bg)]';
const SELECT = 'bg-transparent font-semibold cursor-pointer outline-none text-[var(--pd-content-header)]';
const CELL = 'min-w-0 px-3 py-2 border-b border-r border-[var(--pd-content-card-border)]';
const FIELD =
  'w-full mt-1 px-2 py-0.5 rounded border border-[var(--pd-content-card-border)] bg-[var(--pd-content-bg)] text-xs';
</script>

<svelte:window onkeydown={onKeydown} />

<div class="h-full overflow-auto px-8 py-6">
  <div class="flex items-end gap-6 mb-2">
    <div class="flex-1 text-xl leading-[3rem] font-semibold">
      Start
      <span class="{TOKEN} {SCOPES.user.border}">
        <Icon icon={faRobot} class={SCOPES.user.text} />
        <select
          class={SELECT}
          aria-label="Agent"
          value={session.agent?.id}
          onchange={(e): void => session.chooseAgent(e.currentTarget.value)}>
          {#each session.agents as a (a.id)}<option value={a.id}>{a.name}</option>{/each}
        </select>
      </span>
      on
      <button
        class="{TOKEN} {SCOPES.repo.border}"
        title={session.folder || 'Choose a working directory'}
        onclick={(): void => {
          session.browse().catch((err: unknown) => report('Failed to select the working directory', err));
        }}>
        <Icon icon={faFolder} class={SCOPES.repo.text} />{folderName(session.folder) || 'choose a folder…'}
      </button>
      as
      <span class="{TOKEN} {SCOPES[template.scope].border}">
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
      with
      <span class="{TOKEN} border-[var(--pd-content-card-border)]">
        <select
          class={SELECT}
          aria-label="Model"
          value={session.model ? session.modelKey(session.model) : ''}
          onchange={(e): void => session.chooseModel(e.currentTarget.value)}>
          {#each session.models as m (session.modelKey(m))}
            <option value={session.modelKey(m)}>{m.label}</option>
          {:else}
            <option value="">no compatible model</option>
          {/each}
        </select>
      </span>
      on
      <span class="{TOKEN} border-[var(--pd-content-card-border)]">
        <Icon icon={faMicrochip} />
        <select
          class={SELECT}
          aria-label="Gateway"
          value={session.gateway}
          onchange={(e): void => session.chooseGateway(e.currentTarget.value)}>
          {#if !session.gateway}<option value="">no gateway</option>{/if}
          {#each session.gateways as g (g.name)}<option value={g.name}>{g.name}</option>{/each}
        </select>
      </span>
    </div>
    <div class="flex flex-col items-end gap-1 pb-2">
      <BoundaryStart label="Start" onstarted={started} />
      <span class="text-[11px] opacity-60">or press ⌘ ↵</span>
    </div>
  </div>

  <div class="flex items-center gap-3 pt-2 pb-4 mb-4 text-sm border-b border-[var(--pd-content-card-border)]">
    <span>{sentence(boundary)}</span>
    {#if session.tweaks.removed.length}
      <ScopeChip scope="sandbox" text="{session.tweaks.removed.length} removed by you" />
    {/if}
    {#if session.blocker}
      <span class="text-[var(--pd-state-warning)]" role="status">{session.blocker}</span>
    {/if}
    {#if session.error}
      <span class="text-[var(--pd-state-error)]" role="alert">{session.error}</span>
    {/if}
    <span class="flex-1"></span>
    {#if !session.blocker}
      <span class="text-xs opacity-60"
        >Creates <span class="font-mono">{session.sandboxName}</span> on
        <span class="font-mono">{session.gateway}</span></span>
    {/if}
  </div>

  <div class="flex items-baseline gap-3 mb-3">
    <h2 class="text-base font-bold text-[var(--pd-content-header)]">How this boundary is put together</h2>
    <span class="text-sm opacity-60">Read left to right.</span>
    <label class="ml-auto flex items-center gap-2 text-xs cursor-pointer">
      <input type="checkbox" bind:checked={session.useMe} />Include my defaults
    </label>
  </div>

  <div
    class="grid grid-cols-[118px_repeat(3,minmax(150px,1fr))_26px_minmax(220px,1.25fr)] rounded-xl overflow-hidden border border-[var(--pd-content-card-border)] bg-[var(--pd-content-card-bg)]">
    <div class="{CELL} bg-[var(--pd-content-card-inset-bg)]"></div>
    {#each columns as col (col.layer)}
      <div
        class="{CELL} border-t-[3px] {SCOPES[col.scope].borderTop} {col.layer === 'me' && !session.useMe
          ? 'opacity-40'
          : ''}">
        <div class="flex items-center gap-1.5 text-xs font-bold {SCOPES[col.scope].text}">
          <Icon icon={SCOPES[col.scope].icon} size="xs" />{col.name}
        </div>
        <div class="text-[11px] opacity-70 truncate" title={col.desc}>{col.desc}</div>
      </div>
    {/each}
    <div class="border-b border-[var(--pd-content-card-border)]"></div>
    <div
      class="min-w-0 px-3 py-2 border-b border-[var(--pd-content-card-border)] border-t-[3px] border-t-[var(--pd-button-primary-bg)]">
      <div class="flex items-center gap-1.5 text-xs font-bold text-[var(--pd-button-primary-bg)]">
        <Icon icon={faShieldHalved} size="xs" />What the agent gets
      </div>
      <div class="text-[11px] opacity-70">Enforced by OpenShell</div>
    </div>

    {#each ROWS as row (row.sec)}
      <div class="{CELL} flex flex-col gap-1 items-start font-semibold text-sm bg-[var(--pd-content-card-inset-bg)]">
        <span class="flex items-center gap-1.5"
          ><Icon icon={row.icon} size="xs" class="text-[var(--pd-button-primary-bg)]" />{row.name}</span>
        {#if row.tag}<AccessTag kind={row.tag.kind} text={row.tag.text} />{/if}
      </div>
      {#each columns as col (col.layer)}
        {@const items = boundary[row.sec].filter(x => x.layer === col.layer)}
        <div class="{CELL} {col.layer === 'me' && !session.useMe ? 'opacity-40' : ''}" role="list">
          {#if col.layer === 'sandbox'}
            {#each boundary[row.sec].filter(x => x.removed) as x (x.key)}
              <BoundaryLayerItem
                row={{ ...x, src: 'sandbox' }}
                minus={true}
                highlighted={hoverKey === x.key}
                onhover={setHover} />
            {/each}
            {#each items as x (x.key)}
              <BoundaryLayerItem row={x} minus={false} highlighted={hoverKey === x.key} onhover={setHover} />
            {/each}
            <button
              class="mt-1 px-2 rounded border border-dashed border-[var(--pd-content-card-border)] text-[11px] opacity-70 hover:opacity-100"
              aria-expanded={adding === row.sec}
              onclick={(): void => add(row.sec)}>+ {ADD_LABEL[row.sec]}</button>
            {#if adding === row.sec && row.sec === 'net'}
              <form onsubmit={addHost}>
                <!-- svelte-ignore a11y_autofocus -->
                <input
                  class={FIELD}
                  aria-label="Host to allow"
                  placeholder="example.com or example.com:8443"
                  autofocus
                  bind:value={newHost} />
              </form>
            {:else if adding === row.sec && (row.sec === 'creds' || row.sec === 'equip')}
              {@const sec = row.sec}
              {#if addable[sec].length > 0}
                <select
                  class={FIELD}
                  aria-label="Add {ADD_LABEL[sec]}"
                  value=""
                  onchange={(e): void => pick(sec, e.currentTarget.value)}>
                  <option value="" disabled>Choose…</option>
                  {#each addable[sec] as name (name)}<option value={name}>{name}</option>{/each}
                </select>
              {:else}
                <div class="mt-1 text-[11px] opacity-60">Nothing else to add.</div>
              {/if}
            {/if}
          {:else}
            {#each items as x (x.key)}
              <BoundaryLayerItem row={x} minus={false} highlighted={hoverKey === x.key} onhover={setHover} />
            {:else}
              <div class="text-[11px] opacity-50">—</div>
            {/each}
          {/if}
        </div>
      {/each}
      <div class="grid place-items-center border-b border-[var(--pd-content-card-border)] opacity-60">
        <Icon icon={faArrowRight} size="xs" />
      </div>
      <div class="min-w-0 px-3 py-2 border-b border-[var(--pd-content-card-border)]" role="list">
        {#each boundary[row.sec].filter(x => !x.missing) as x (x.key)}
          {@const action = x.removed ? 'Put back' : 'Remove'}
          <button
            class="group flex w-full items-center gap-1.5 px-1 -mx-1 min-h-6 rounded text-xs text-left {x.locked
              ? 'cursor-default'
              : 'cursor-pointer'} {hoverKey === x.key ? 'bg-[var(--pd-content-card-hover-bg)]' : ''}"
            title="From: {x.layer === 'me' ? 'My defaults' : SCOPES[x.src].long}"
            aria-label="{x.locked ? 'Always included' : action} {x.label}"
            onmouseenter={(): void => setHover(x.key)}
            onmouseleave={(): void => setHover()}
            onclick={(): void => session.toggle(x)}>
            <span class="w-2 h-2 rounded-full flex-none {SCOPES[x.src].bg}"></span>
            <BoundaryRowLabel row={x} compact />
            {#if x.where}<span class="opacity-60">→ {x.where}</span>{/if}
            <span class="ml-auto opacity-0 group-hover:opacity-70">
              {#if x.locked}
                <Icon icon={faLock} size="xs" />
              {:else}
                <Icon icon={x.removed ? faCheck : faXmark} size="xs" />
              {/if}
            </span>
          </button>
        {:else}
          <div class="text-[11px] opacity-50">{EMPTY_EFFECTIVE[row.sec]}</div>
        {/each}
      </div>
    {/each}
  </div>

  <div class="mt-3 text-[11px] opacity-70">
    Hover anything on the right to see which layer it comes from. Click to remove it for this sandbox.
  </div>
</div>
