<script lang="ts">
import type { BoundaryRow } from './boundary-model';
import { SCOPES } from './boundary-scope';
import BoundaryRowLabel from './BoundaryRowLabel.svelte';

interface Props {
  row: BoundaryRow;
  // true when the layer takes the item away instead of contributing it
  minus: boolean;
  highlighted: boolean;
  onhover: (key?: string) => void;
}

let { row, minus, highlighted, onhover }: Props = $props();
</script>

<div
  class="flex items-center gap-1.5 px-1 -mx-1 min-h-6 rounded text-xs {highlighted
    ? 'bg-[var(--pd-content-card-hover-bg)]'
    : ''}"
  role="listitem"
  title={row.missing}
  onmouseenter={(): void => onhover(row.key)}
  onmouseleave={(): void => onhover()}>
  <span class="w-2.5 text-center font-bold flex-none {minus ? 'text-[var(--pd-state-error)]' : SCOPES[row.src].text}"
    >{minus ? '−' : '+'}</span>
  <BoundaryRowLabel row={minus ? { ...row, removed: false } : row} compact />
</div>
