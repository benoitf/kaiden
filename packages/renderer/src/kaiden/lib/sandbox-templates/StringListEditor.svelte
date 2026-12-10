<script lang="ts">
import { faPlus, faRotateLeft, faXmark } from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';

import type { InheritedLine } from './template-editor-model';

interface Props {
  /** What one item is, e.g. "host". */
  item: string;
  items: string[];
  placeholder?: string;
  /** When given, items are picked from this list instead of typed. */
  options?: string[];
  inherited?: InheritedLine[];
  onchange: (items: string[]) => void;
  onexclude?: (key: string) => void;
}

let { item, items, placeholder = '', options, inherited = [], onchange, onexclude }: Props = $props();

let value = $state('');
const choices = $derived(options?.filter(o => !items.includes(o)) ?? []);

function add(e?: SubmitEvent): void {
  e?.preventDefault();
  const next = value.trim();
  if (next && !items.includes(next)) onchange([...items, next]);
  value = '';
}

const ROW = 'flex items-center gap-2 h-7 text-sm';
const ICON_BTN = 'grid place-items-center w-6 h-6 rounded-md hover:bg-[var(--pd-content-card-hover-bg)]';
const FIELD =
  'flex-1 min-w-0 h-8 px-2 rounded-lg border border-[var(--pd-content-card-border)] bg-[var(--pd-content-bg)] text-sm';
</script>

{#each inherited as line (line.key)}
  <div class="{ROW} opacity-80">
    <span class="flex-1 min-w-0 truncate font-mono text-xs {line.excluded || line.overridden ? 'line-through opacity-50' : ''}"
      >{line.label}</span>
    <span class="text-[11px] opacity-60">{line.overridden ? 'overridden here' : `from ${line.from}`}</span>
    {#if onexclude && !line.overridden}
      <button
        class={ICON_BTN}
        title={line.excluded ? 'Restore' : 'Exclude'}
        aria-label="{line.excluded ? 'Restore' : 'Exclude'} {line.label}"
        onclick={(): void => onexclude(line.key)}><Icon icon={line.excluded ? faRotateLeft : faXmark} size="xs" /></button>
    {/if}
  </div>
{/each}
{#each items as entry (entry)}
  <div class={ROW}>
    <span class="flex-1 min-w-0 truncate font-mono text-xs">{entry}</span>
    <button
      class={ICON_BTN}
      title="Remove"
      aria-label="Remove {entry}"
      onclick={(): void => onchange(items.filter(i => i !== entry))}><Icon icon={faXmark} size="xs" /></button>
  </div>
{/each}
{#if items.length === 0 && inherited.length === 0}
  <p class="text-xs opacity-60">None yet.</p>
{/if}
<form class="flex gap-1.5 mt-1.5" onsubmit={add}>
  {#if options}
    <select class={FIELD} aria-label="Add {item}" bind:value={value} disabled={choices.length === 0}>
      <option value="">{choices.length === 0 ? `No other ${item} to add` : `Choose a ${item}…`}</option>
      {#each choices as choice (choice)}<option value={choice}>{choice}</option>{/each}
    </select>
  {:else}
    <input class={FIELD} aria-label="Add {item}" placeholder={placeholder} bind:value={value} />
  {/if}
  <button
    class="flex items-center gap-1 h-8 px-2 rounded-lg border border-[var(--pd-content-card-border)] text-xs disabled:opacity-40"
    type="button"
    disabled={!value.trim()}
    onclick={(): void => add()}><Icon icon={faPlus} size="xs" />Add {item}</button>
</form>
