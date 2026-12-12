<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

type Hotspot = { kind: string; label: string; x: number; y: number }
type PlacedHotspot = Hotspot & { labelSide: 'left' | 'right' | null }
const props = withDefaults(defineProps<{
  sample: () => Hotspot[]
  enabled?: boolean
}>(), { enabled: true })
const emit = defineEmits<{ activate: [kind: string] }>()
const root = ref<HTMLElement>()
const hotspots = ref<PlacedHotspot[]>([])
const activeKind = ref<string | null>(null)
let activeUntil = 0
let timer: ReturnType<typeof setTimeout> | undefined
let mounted = false
let pointer: { id: number; kind: string; x: number; y: number; target: HTMLElement } | undefined
let completedPointer: { id: number; kind: string } | undefined
const pointers = new Set<number>()

function cancelGesture(): void {
  const previous = pointer
  pointer = undefined
  completedPointer = undefined
  if (previous?.target.hasPointerCapture?.(previous.id)) previous.target.releasePointerCapture(previous.id)
}

function stop(): void {
  clearTimeout(timer)
  timer = undefined
  hotspots.value = []
  activeKind.value = null
  cancelGesture()
  pointers.clear()
}

function update(): void {
  timer = undefined
  if (!mounted || !props.enabled || document.hidden) return
  const width = root.value?.clientWidth ?? 0
  const height = root.value?.clientHeight ?? 0
  const seen = new Set<string>()
  const visible = props.sample().filter(item => {
    if (!item.kind || !item.label || !Number.isFinite(item.x) || !Number.isFinite(item.y)
      || item.x < 0 || item.x > width || item.y < 0 || item.y > height || seen.has(item.kind)) return false
    seen.add(item.kind)
    return true
  })
  hotspots.value = width < 44 || height < 44 ? [] : visible.map(item => {
    const x = Math.max(22, Math.min(width - 22, item.x))
    const y = Math.max(22, Math.min(height - 22, item.y))
    // Labels remain visible without hover, but never cover a neighbouring target.
    const room = Math.min(112, item.label.length * 13 + 16)
    const fits = (side: 'left' | 'right') => {
      const end = x + (side === 'right' ? 1 : -1) * (26 + room)
      return end >= 4 && end <= width - 4 && !visible.some(other => other.kind !== item.kind
        && Math.abs(other.y - y) < 44 && (side === 'right'
          ? other.x > x && other.x < end + 22 : other.x < x && other.x > end - 22))
    }
    return { ...item, x, y, labelSide: fits('right') ? 'right' : fits('left') ? 'left' : null }
  })
  if (Date.now() >= activeUntil) activeKind.value = null
  timer = setTimeout(update, 140)
}

function refresh(): void {
  stop()
  update()
}

// Capture on the document also sees a second finger on the canvas or joystick.
function trackPointer(event: PointerEvent): void {
  completedPointer = undefined
  pointers.add(event.pointerId)
  if (pointers.size > 1 || !event.isPrimary) cancelGesture()
}

function pointerDown(kind: string, event: PointerEvent): void {
  if (!props.enabled || document.hidden || pointer || pointers.size !== 1
    || !pointers.has(event.pointerId) || !event.isPrimary || event.button !== 0) return
  const target = event.currentTarget as HTMLElement
  pointer = { id: event.pointerId, kind, x: event.clientX, y: event.clientY, target }
  try { target.setPointerCapture?.(event.pointerId) } catch {
    // Document capture listeners still finish/cancel a pointer that lost capture.
  }
}

function pointerMove(event: PointerEvent): void {
  if (pointer?.id === event.pointerId && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 8) cancelGesture()
}

function pointerUp(event: PointerEvent): void {
  pointerMove(event)
  if (pointer?.id === event.pointerId) {
    const { id, kind, target } = pointer
    const rect = target.getBoundingClientRect()
    const inside = event.clientX >= rect.left && event.clientX <= rect.right
      && event.clientY >= rect.top && event.clientY <= rect.bottom
    // Clear before releasing capture; normal release must not cancel the click.
    pointer = undefined
    if (inside && pointers.size === 1) completedPointer = { id, kind }
    if (target.hasPointerCapture?.(id)) target.releasePointerCapture(id)
  }
  pointers.delete(event.pointerId)
}

function pointerCancel(event: PointerEvent): void {
  cancelGesture()
  pointers.delete(event.pointerId)
}

function lostCapture(event: PointerEvent): void {
  if (pointer?.id === event.pointerId) cancelGesture()
}

function blur(): void {
  cancelGesture()
  pointers.clear()
}

function activate(kind: string, event: MouseEvent): void {
  const completed = completedPointer
  completedPointer = undefined
  const click = event as PointerEvent
  const fromPointer = event.detail !== 0 || Boolean(click.pointerType)
  if (!props.enabled || document.hidden || (fromPointer && (!completed || completed.kind !== kind
    || (click.pointerId >= 0 && click.pointerId !== completed.id)))
    || !hotspots.value.some(item => item.kind === kind)) return
  activeKind.value = kind
  activeUntil = Date.now() + 450
  emit('activate', kind)
}

watch(() => props.enabled, refresh, { flush: 'sync' })
onMounted(() => {
  mounted = true
  document.addEventListener('visibilitychange', refresh)
  document.addEventListener('pointerdown', trackPointer, true)
  document.addEventListener('pointermove', pointerMove, true)
  document.addEventListener('pointerup', pointerUp, true)
  document.addEventListener('pointercancel', pointerCancel, true)
  window.addEventListener('blur', blur)
  refresh()
})
onBeforeUnmount(() => {
  mounted = false
  document.removeEventListener('visibilitychange', refresh)
  document.removeEventListener('pointerdown', trackPointer, true)
  document.removeEventListener('pointermove', pointerMove, true)
  document.removeEventListener('pointerup', pointerUp, true)
  document.removeEventListener('pointercancel', pointerCancel, true)
  window.removeEventListener('blur', blur)
  stop()
  pointers.clear()
})
</script>

<template>
  <div ref="root" class="nest-hotspots" role="group" aria-label="场景物件热点">
    <button
      v-for="hotspot in hotspots"
      :key="hotspot.kind"
      class="hotspot"
      :class="{ 'is-active': activeKind === hotspot.kind }"
      type="button"
      :aria-label="hotspot.label"
      :data-hotspot="hotspot.kind"
      :style="{ left: `${hotspot.x}px`, top: `${hotspot.y}px` }"
      @pointerdown.stop="pointerDown(hotspot.kind, $event)"
      @pointermove.stop
      @pointerup.stop
      @pointercancel.stop
      @lostpointercapture.stop="lostCapture"
      @keydown.stop
      @click.stop="activate(hotspot.kind, $event)"
    >
      <span class="hotspot-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 5v14M5 12h14" /></svg></span>
      <span v-if="hotspot.labelSide" class="hotspot-label" :class="hotspot.labelSide" aria-hidden="true">{{ hotspot.label }}</span>
    </button>
  </div>
</template>

<style scoped>
.nest-hotspots { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
.hotspot { position: absolute; display: grid; place-items: center; width: 44px; height: 44px; padding: 0; transform: translate(-50%, -50%); border: 0; border-radius: 50%; background: transparent; color: #fff; cursor: pointer; pointer-events: auto; touch-action: manipulation; user-select: none; }
.hotspot-mark { display: grid; place-items: center; width: 28px; height: 28px; border: 1px solid #ffffffa6; border-radius: 50%; background: #13201ee6; box-shadow: 0 2px 8px #0006; transition: background .15s, box-shadow .15s; }
.hotspot-label { position: absolute; top: 50%; transform: translateY(-50%); width: max-content; max-width: 112px; padding: 4px 7px; border-radius: 5px; background: #13201eeb; color: #fff; font-size: 12px; line-height: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
.hotspot-label.right { left: calc(100% + 4px); }
.hotspot-label.left { right: calc(100% + 4px); }
.hotspot:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.hotspot:active .hotspot-mark, .hotspot.is-active .hotspot-mark { background: #496158; box-shadow: 0 0 0 5px #ffffff26; }
@media (hover: hover) and (pointer: fine) { .hotspot:hover .hotspot-mark { background: #3a5048; } }
@media (prefers-reduced-motion: reduce) { .hotspot-mark { transition: none; } }
</style>
