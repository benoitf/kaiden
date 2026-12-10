<script lang="ts">
import { Icon } from '@podman-desktop/ui-svelte/icons';

import type { Scope } from './boundary-model';
import { SCOPES } from './boundary-scope';

interface Props {
  scope: Scope;
  text?: string;
}

let { scope, text }: Props = $props();
const info = $derived(SCOPES[scope]);
</script>

<span
  class="inline-flex items-center gap-1 px-1.5 py-px rounded border text-[11px] font-semibold whitespace-nowrap {info.text} {info.border}">
  <Icon icon={info.icon} size="xs" />{text ?? info.label}
</span>
