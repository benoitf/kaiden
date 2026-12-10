<script lang="ts">
import { faFolder, faGlobe, faKey } from '@fortawesome/free-solid-svg-icons';
import { Icon } from '@podman-desktop/ui-svelte/icons';

import AccessTag from './AccessTag.svelte';
import type { BoundaryRow } from './boundary-model';
import { SCOPES } from './boundary-scope';

interface Props {
  row: BoundaryRow;
  isFile: boolean;
  dimmed: boolean;
  focused: boolean;
  /** Name of the credential injected for this host, if any. */
  credential?: string;
  onclick: () => void;
}

let { row, isFile, dimmed, focused, credential, onclick }: Props = $props();
const off = $derived(row.removed === true || row.missing !== undefined);
</script>

<button
  class="flex items-center gap-2 w-full px-2.5 py-2 rounded-lg text-left border border-l-[3px] bg-[var(--pd-content-card-bg)] transition-opacity {SCOPES[
    row.src
  ].borderLeft} {off ? 'border-dashed' : ''} {dimmed ? 'opacity-20' : ''} {focused
    ? 'border-[var(--pd-content-card-border-selected)]'
    : 'border-[var(--pd-content-card-border)]'}"
  data-key={row.key}
  data-side={isFile ? 'l' : 'r'}
  aria-pressed={focused}
  {onclick}>
  <Icon icon={isFile ? faFolder : faGlobe} class={SCOPES[row.src].text} />
  <span class="flex-1 min-w-0">
    <span class="block truncate font-mono text-xs {off ? 'line-through opacity-60' : ''}">{row.label}</span>
    <small class="text-[11px] opacity-60">{row.removed ? 'Removed for this sandbox' : (row.note ?? '')}</small>
  </span>
  {#if row.mode}
    <AccessTag kind={row.mode} text={row.mode === 'rw' ? 'write' : 'read'} />
  {:else if credential}
    <span title="Uses credential {credential}"><Icon icon={faKey} size="xs" /></span>
  {/if}
</button>
