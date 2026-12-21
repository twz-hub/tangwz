<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { extractRenderedProse } from '@/lib/blog-read-aloud'

const props = defineProps<{ slug: string; body?: HTMLElement | null; content?: string }>()
const id = useId()
const status = ref<'idle' | 'playing' | 'paused'>('idle')
const notice = ref('')
const supported = ref(false)
type VoiceChoice = { voice: SpeechSynthesisVoice; identity: string }
const voices = shallowRef<VoiceChoice[]>([])
const voiceIdentity = ref('')
const voiceLost = ref(false)
const voiceSelection = computed(() => voiceLost.value ? '-1' : voiceIdentity.value)
const voiceOptions = computed(() => voices.value.filter(choice => voices.value.filter(other => other.identity === choice.identity).length === 1))
let runVoiceIdentity = ''
let runVoice: SpeechSynthesisVoice | undefined
let runRate = 1
const rate = ref(1)
const position = ref(0)
const total = ref(0)
const playButton = ref<HTMLButtonElement>()
let synth: SpeechSynthesis | undefined
let current: SpeechSynthesisUtterance | undefined
let chunks: string[] = []
let generation = 0
let disposed = false
let owned = false
let truncated = false
const active = computed(() => status.value !== 'idle')

function voiceKey(voice: SpeechSynthesisVoice): string {
  return JSON.stringify([voice.voiceURI, voice.name, voice.lang, voice.localService])
}
function resolveVoice(identity: string): SpeechSynthesisVoice | undefined {
  if (!identity) return undefined
  const matches = voices.value.filter(choice => choice.identity === identity)
  return matches.length === 1 ? matches[0].voice : undefined
}
function resolveCurrentVoice(identity: string): SpeechSynthesisVoice | undefined {
  if (!identity || !synth) return undefined
  try {
    const matches = synth.getVoices().slice(0, 100).filter(voice => voiceKey(voice) === identity)
    return matches.length === 1 ? matches[0] : undefined
  } catch { return undefined }
}
function loseVoice(): void {
  voiceLost.value = true
  stop()
}
function refreshVoices(): void {
  if (disposed) return
  try {
    // Keep identities, not array positions; duplicate platform identities are ambiguous.
    voices.value = (synth?.getVoices() ?? []).slice(0, 100).map(voice => ({ voice, identity: voiceKey(voice) }))
    if (voiceIdentity.value) {
      const voice = resolveVoice(voiceIdentity.value)
      if (!voice) loseVoice()
      else if (active.value) runVoice = voice
    }
  } catch {
    voices.value = []
    if (voiceIdentity.value) loseVoice()
  }
}
function selectVoice(identity: string): void {
  if (disposed || active.value) return
  if (identity && !resolveVoice(identity)) { loseVoice(); return }
  // Only an explicit selection clears a lost voice, including system default.
  voiceIdentity.value = identity
  voiceLost.value = false
  notice.value = ''
}

function stop(message = ''): void {
  generation++
  current = undefined
  chunks = []
  runVoiceIdentity = ''
  runVoice = undefined
  status.value = 'idle'
  position.value = 0
  total.value = 0
  notice.value = message
  if (owned) {
    owned = false
    try { synth?.cancel() } catch { /* Platform speech service may disappear. */ }
  }
}

function fail(): void { stop('浏览器未能朗读，请检查系统语音后点击重试。') }

function speakNext(run: number): void {
  if (disposed || run !== generation || !synth || status.value !== 'playing') return
  if (position.value >= chunks.length) { stop(truncated ? '本次限量朗读已结束，剩余内容请阅读正文。' : '朗读完毕。'); return }
  const currentVoice = runVoiceIdentity ? resolveCurrentVoice(runVoiceIdentity) : undefined
  if (voiceLost.value || (runVoiceIdentity && !currentVoice)) { loseVoice(); return }
  if (currentVoice) runVoice = currentVoice
  try {
    const utterance = new window.SpeechSynthesisUtterance(chunks[position.value])
    if (runVoice) { utterance.voice = runVoice; utterance.lang = runVoice.lang }
    else utterance.lang = 'zh-CN'
    utterance.rate = runRate
    current = utterance
    let ended = false
    utterance.onend = () => {
      if (disposed || run !== generation || current !== utterance || ended) return
      ended = true
      current = undefined
      position.value++
      // Some engines finish an utterance after pause(); resume will start the
      // next chunk explicitly, never enqueue speech while the UI says paused.
      speakNext(run)
    }
    utterance.onerror = event => {
      if (disposed || run !== generation || current !== utterance || ended) return
      if (runVoiceIdentity && event?.error === 'voice-unavailable') loseVoice()
      else fail()
    }
    owned = true
    synth.speak(utterance)
  } catch { fail() }
}

function play(): void {
  if (!supported.value || !synth || disposed || active.value || voiceLost.value || !props.body?.isConnected) return
  stop()
  let prose: ReturnType<typeof extractRenderedProse>
  try { prose = extractRenderedProse(props.body) }
  catch { notice.value = '无法读取正文文字，请刷新页面后重试。'; return }
  chunks = prose.chunks
  truncated = prose.truncated
  total.value = chunks.length
  if (!chunks.length) { notice.value = '正文中没有可朗读的文字（代码、图片与图注不朗读）。'; return }
  notice.value = truncated ? '文章较长，本次最多朗读 24,000 字符／120 段，其余请阅读正文。' : ''
  runVoiceIdentity = voiceIdentity.value
  runVoice = runVoiceIdentity ? resolveCurrentVoice(runVoiceIdentity) : undefined
  if (runVoiceIdentity && !runVoice) { loseVoice(); return }
  runRate = rate.value
  try {
    // The API is page-global. Only explicit Play claims it; mounting never
    // cancels or starts another feature's speech. Queue one chunk at a time.
    synth.cancel()
    owned = true
    synth.resume()
    status.value = 'playing'
    speakNext(generation)
  } catch { fail() }
}

function pauseOrResume(): void {
  if (!synth || !active.value || disposed) return
  try {
    const voice = runVoiceIdentity ? resolveCurrentVoice(runVoiceIdentity) : undefined
    if (runVoiceIdentity && !voice) { loseVoice(); return }
    if (voice) runVoice = voice
    if (status.value === 'playing') { status.value = 'paused'; synth.pause() }
    else {
      status.value = 'playing'
      synth.resume()
      if (!current) speakNext(generation)
    }
  } catch { fail() }
}

function seek(event: Event): void {
  if (disposed || !synth || !active.value || total.value < 2) return
  const value = Number((event.target as HTMLInputElement).value)
  if (!Number.isInteger(value) || value < 0 || value >= total.value || value === position.value) return
  generation++
  current = undefined
  try {
    const voice = runVoiceIdentity ? resolveCurrentVoice(runVoiceIdentity) : undefined
    if (runVoiceIdentity && !voice) { loseVoice(); return }
    if (voice) runVoice = voice
    synth.cancel()
    owned = false
    position.value = value
    notice.value = `已跳至第 ${value + 1} 段。`
    if (status.value === 'playing') speakNext(generation)
  } catch { fail() }
}

function onKeydown(event: KeyboardEvent): void {
  // Native buttons/selects retain keyboard semantics; no article-wide hotkeys.
  if (event.isComposing || event.keyCode === 229) {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation() }
    return
  }
  if (event.key !== 'Escape' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || (event.target as HTMLElement)?.closest('select,input,textarea,[contenteditable]')) return
  if (active.value) { event.preventDefault(); stop('已停止朗读。'); playButton.value?.focus({ preventScroll: true }) }
}

watch([() => props.slug, () => props.body, () => props.content], () => stop(), { flush: 'sync' })
onMounted(() => {
  supported.value = typeof window.speechSynthesis?.speak === 'function' && typeof window.SpeechSynthesisUtterance === 'function'
  if (!supported.value) return
  synth = window.speechSynthesis
  refreshVoices()
  synth.addEventListener('voiceschanged', refreshVoices)
})
onBeforeUnmount(() => {
  disposed = true
  stop()
  synth?.removeEventListener('voiceschanged', refreshVoices)
})
</script>

<template>
  <section class="read-aloud" aria-label="文章朗读" @keydown="onKeydown">
    <p>浏览器语音朗读，仅点击后开始；不保存、不上传到本站。系统语音可能使用在线服务，隐私敏感时请选择标有“本机”的声音。代码、图片与图注不朗读。</p>
    <p v-if="!supported" role="status">当前浏览器不支持语音朗读，请使用系统朗读功能或继续阅读正文。</p>
    <template v-else>
      <div class="aloud-controls" role="group" aria-label="朗读控制">
        <button ref="playButton" type="button" :disabled="active || voiceLost || !body" @click="play">开始朗读</button>
        <button type="button" :disabled="!active" @click="pauseOrResume">{{ status === 'paused' ? '继续朗读' : '暂停朗读' }}</button>
        <button type="button" :disabled="!active" @click="stop('已停止朗读。')">停止朗读</button>
      </div>
      <div class="aloud-controls">
        <label :for="`${id}-voice`">声音（停止后可更改）
          <select :id="`${id}-voice`" :value="voiceSelection" :disabled="active" @change="selectVoice(($event.target as HTMLSelectElement).value)">
            <option v-if="voiceLost" value="-1" disabled>所选声音不可用 · 请重新选择</option>
            <option value="">系统默认（中文）</option>
            <option v-for="choice in voiceOptions" :key="choice.identity" :value="choice.identity">{{ choice.voice.name }} · {{ choice.voice.lang }}{{ choice.voice.localService ? ' · 本机' : ' · 在线' }}</option>
          </select>
        </label>
        <label :for="`${id}-rate`">语速
          <select :id="`${id}-rate`" v-model.number="rate" :disabled="active">
            <option :value="0.75">0.75 倍</option><option :value="1">1 倍</option><option :value="1.25">1.25 倍</option><option :value="1.5">1.5 倍</option>
          </select>
        </label>
      </div>
      <label v-if="active && total > 1" class="aloud-seek" :for="`${id}-position`">
        朗读段落 {{ position + 1 }} / {{ total }}（可拖动或用方向键跳段）
        <input :id="`${id}-position`" type="range" min="0" :max="total - 1" :value="position" @input="seek" />
      </label>
    </template>
    <p role="status" aria-live="polite">{{ voiceLost ? '所选声音已不可用，请重新选择后再开始朗读；不会自动改用其他声音。' : active ? `${status === 'paused' ? '已暂停' : '正在朗读'} · ${Math.min(position + 1, total)} / ${total} 段。` : '' }}{{ notice }}</p>
  </section>
</template>

<style scoped>
.read-aloud { margin-block: 16px; min-width: 0; color: var(--blog-ink-muted); font-size: .85rem; line-height: 1.6; overflow-wrap: anywhere; }
.aloud-controls { display: flex; flex-wrap: wrap; gap: 10px; margin-block: 10px; }
.aloud-controls label, .aloud-seek { display: grid; min-width: 0; max-width: 100%; gap: 4px; }
.aloud-controls :is(button,select) { min-height: 44px; max-width: 100%; min-width: 0; padding: 8px 12px; border: 1px solid var(--blog-line); border-radius: 8px; color: var(--blog-ink-strong); background: var(--surface-0); font: inherit; }
.aloud-controls button { cursor: pointer; }
.aloud-controls :is(button,select):focus-visible, .aloud-seek input:focus-visible { outline: 2px solid var(--accent-soft); outline-offset: 3px; }
.aloud-seek { margin-block: 10px; color: var(--blog-ink-strong); }
.aloud-seek input { box-sizing: border-box; width: 100%; min-height: 44px; margin: 0; accent-color: var(--blog-accent); cursor: pointer; }
.aloud-controls :disabled { opacity: .65; cursor: default; }
@media print { .read-aloud { display: none; } }
</style>
