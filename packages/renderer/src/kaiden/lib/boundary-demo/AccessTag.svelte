<script lang="ts">
interface Props {
  kind: 'rw' | 'ro' | 'fixed' | 'live';
  text: string;
}

let { kind, text }: Props = $props();
const color = $derived(
  kind === 'rw'
    ? 'text-[var(--pd-state-warning)]'
    : kind === 'live'
      ? 'text-[var(--pd-state-success)]'
      : 'text-[var(--pd-content-text)] opacity-70',
);
</script>

<span class="flex-none px-1.5 py-px rounded border border-current text-[10px] font-semibold whitespace-nowrap {color}"
  >{text}</span>
