<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { broadcast, catActions, catMood, channels, houseChannel, type CatNote, type Channel } from '@/content/nest-station'
import { usePausableInterval } from '@/composables/usePausableInterval'

const props = defineProps<{ curtainsOpen: boolean; notes: CatNote[]; stored: boolean; seed: number }>()
const emit = defineEmits<{ close: [] }>()
const panel = ref<HTMLDialogElement>()
const tab = ref<'radio' | 'cat'>('radio')
const now = ref(new Date())
usePausableInterval(() => { now.value = new Date() }, 60_000)
const choice = ref<Channel | null>(null)
const channel = computed(() => choice.value ?? houseChannel(now.value, props.curtainsOpen))
const sequence = ref(props.seed)
const story = computed(() => broadcast(channel.value, sequence.value))
const mood = computed(() => catMood(now.value, props.curtainsOpen, props.notes[0]))
const dateFormat = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
onMounted(() => panel.value?.showModal())
onBeforeUnmount(() => panel.value?.close())
</script>

<template>
  <dialog ref="panel" class="station" aria-labelledby="station-title" @cancel.prevent="emit('close')">
    <header>
      <div class="dial" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
      <h2 id="station-title">窗边电台</h2>
      <button class="close" type="button" autofocus aria-label="关闭窗边电台" title="关闭" @click="emit('close')">×</button>
    </header>
    <nav aria-label="窗边栏目">
      <button type="button" :aria-pressed="tab === 'radio'" @click="tab = 'radio'">晚安电台</button>
      <button type="button" :aria-pressed="tab === 'cat'" @click="tab = 'cat'">麦麦手记</button>
    </nav>
    <section v-if="tab === 'radio'">
      <div class="copy" aria-live="polite">
        <small>{{ channels[channel] }}频道</small>
        <h3>{{ story[0] }}</h3><p>{{ story[1] }}</p>
      </div>
      <div class="channels" role="group" aria-label="切换频道">
        <button v-for="(label, id) in channels" :key="id" type="button" :aria-pressed="channel === id" @click="choice = id">{{ label }}</button>
      </div>
      <button class="next" type="button" @click="sequence++">下一段 <span aria-hidden="true">→</span></button>
    </section>
    <section v-else>
      <div class="copy" aria-live="polite">
        <small>麦麦此刻</small>
        <h3>{{ mood[0] }}</h3><p>{{ mood[1] }}</p>
      </div>
      <h4>最近的陪伴</h4>
      <ul v-if="notes.length">
        <li v-for="note in notes" :key="note.kind"><span>{{ catActions[note.kind] }}</span><time :datetime="new Date(note.at).toISOString()">{{ dateFormat.format(note.at) }}</time></li>
      </ul>
      <p v-else class="quiet">今天第一次碰面。去屋里摸摸麦麦吧。</p>
      <small v-if="!stored">这次的陪伴只记在当前页面。</small>
    </section>
  </dialog>
</template>

<style scoped>
.station { position: fixed; inset: 0; margin: auto; width: min(420px, calc(100% - 28px)); max-width: 100%; max-height: calc(100dvh - 28px); overflow: auto; overscroll-behavior: contain; border: 1px solid #60716b; border-radius: 8px; padding: 0; background: #f5f4eb; color: #25362e; box-shadow: 0 16px 70px #061b1855; letter-spacing: 0; }
.station::backdrop { background: #111d20ae; }
header { display: flex; align-items: center; gap: 12px; padding: 8px 12px 8px 22px; background: #253e38; color: #f4f2de; }
h2 { margin: 0; font: 500 21px/1.45 'Songti SC', SimSun, serif; }
button { color: inherit; font: inherit; border: 0; background: transparent; cursor: pointer; min-height: 44px; }
button:focus-visible { outline: 2px solid #9c633b; outline-offset: -3px; }
.dial { display: flex; height: 23px; align-items: center; gap: 3px; color: #e7bf82; }
.dial i { width: 2px; height: 9px; background: currentColor; }.dial i:nth-child(even) { height: 16px; }.dial i:nth-child(3) { height: 23px; }
.close { margin-left: auto; width: 44px; font: 28px/1 system-ui; }
nav { display: flex; padding: 0 22px; gap: 20px; border-bottom: 1px solid #c9cfc2; }
nav button { color: #586158; padding: 5px 1px; font-size: 14px; border-bottom: 2px solid transparent; }
nav button[aria-pressed=true] { border-color: #365e50; color: #223e33; font-weight: 650; }
section { padding: 22px; }
small, time, .quiet { color: #566258; font-size: 12px; }
.copy { min-height: 142px; }
h3 { margin: 6px 0 12px; font: 600 24px/1.4 'Songti SC', SimSun, serif; }
.copy p { font: 16px/1.9 'Songti SC', SimSun, serif; margin: 0 0 18px; }
.channels { display: flex; border-block: 1px solid #cad1c4; }
.channels button { flex: 1; padding: 4px; color: #4d5e51; font-size: 13px; }
.channels button[aria-pressed=true] { color: #263e33; background: #dce6da; font-weight: 650; }
.next { display: block; margin: 10px 0 -8px auto; padding: 0 6px; font-size: 14px; color: #2d5144; }
h4 { margin: 0; padding-top: 12px; border-top: 1px solid #cad1c4; font-size: 13px; font-weight: 600; }
ul { padding: 0; margin: 5px 0 0; list-style: none; }
li { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 4px 12px; padding: 5px 0; font-size: 14px; }
.quiet { margin: 8px 0 2px; }
@media (max-height: 430px) { section { padding: 12px 20px; }.copy { min-height: auto; }.copy p { margin-bottom: 9px; } }
</style>
