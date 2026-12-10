<script lang="ts">
import { faPlay } from '@fortawesome/free-solid-svg-icons';
import { Button } from '@podman-desktop/ui-svelte';

import { boundarySession as session } from './boundary-session.svelte';

interface Props {
  label: string;
  class?: string;
  onstarted: (sandbox: { name: string; gateway: string }) => void;
}

let { label, class: className, onstarted }: Props = $props();

function start(): void {
  const sandbox = session.start();
  if (sandbox) onstarted(sandbox);
}
</script>

<Button
  class={className}
  icon={faPlay}
  disabled={session.blocker !== undefined}
  title={session.blocker ?? `Creates sandbox ${session.sandboxName} on ${session.gateway}`}
  onclick={start}>{label}</Button>
