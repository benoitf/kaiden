<script lang="ts">
import AccessTag from './AccessTag.svelte';
import type { BoundaryRow } from './boundary-model';

interface Props {
  row: BoundaryRow;
  /** Short access labels (write / read) instead of the long ones. */
  compact?: boolean;
}

let { row, compact = false }: Props = $props();
const struck = $derived(row.removed === true || row.missing !== undefined);
</script>

{#if row.kind}
  <span class="flex-none text-[11px] opacity-60">{row.kind}</span>
{/if}
<span class="font-mono text-xs truncate {struck ? 'line-through opacity-50' : ''}" title={row.label}>{row.label}</span>
{#if row.mode === 'rw'}
  <AccessTag kind="rw" text={compact ? 'write' : 'read + write'} />
{:else if row.mode === 'ro'}
  <AccessTag kind="ro" text={compact ? 'read' : 'read only'} />
{/if}
{#if !compact}
  {#if row.where}
    <span class="text-[11px] opacity-60">only at {row.where}</span>
  {:else if row.note}
    <span class="text-[11px] opacity-60">· {row.note}</span>
  {/if}
{/if}
