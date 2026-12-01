<script setup lang="ts">
import { computed } from 'vue'
import { SHELF_BOOKS } from '@/nest/bookshelf-catalog'

const props = withDefaults(defineProps<{
  kind: 'story' | 'poetry' | 'essay' | 'diary' | 'daily' | 'album'
  title: string
  subtitle?: string
  compact?: boolean
}>(), { subtitle: '', compact: false })

const collection = computed(() => ({
  story: { label: '睡前故事', edition: 'STORIES' },
  poetry: { label: '四季诗笺', edition: 'POEMS' },
  essay: { label: '四季随笔', edition: 'TWELVE MONTHS' },
  diary: { label: '我们的记录', edition: 'JOURNAL' },
  daily: { label: '日常收藏', edition: 'EVERYDAY' },
  album: { label: '光阴留影', edition: 'PHOTOGRAPHS' },
})[props.kind])

const artwork = computed(() => SHELF_BOOKS.find((book) => book.title === props.title)?.id ?? props.kind)
</script>

<template>
  <component :is="compact ? 'span' : 'div'" class="cover-title cover-identity" :class="[`identity-${kind}`, { 'identity-compact': compact }]">
    <component :is="compact ? 'span' : 'div'" class="identity-heading">
      <span class="identity-label">{{ collection.label }}<span aria-hidden="true">{{ collection.edition }}</span></span>
      <component :is="compact ? 'span' : 'h3'" class="identity-title">{{ title }}</component>
    </component>
    <span class="identity-art" :data-cover-art="artwork" aria-hidden="true">
      <svg viewBox="0 0 240 132" focusable="false">
        <template v-if="artwork === 'rain-house'">
          <path class="art-wash" d="M30 22h180v110H30Z" />
          <path class="art-solid" d="M72 16h96v100H72Z" />
          <path class="art-paper" d="M81 25h78v81H81Z" />
          <path class="art-line" d="M120 25v81M81 66h78M93 33l-7 14m24-10-7 14m39-16-7 14m17 29-7 14M51 116h138" />
          <path class="art-solid" d="M91 88h16v18H91Zm43-11h14v29h-14Z" />
        </template>
        <template v-else-if="artwork === 'night-train'">
          <circle class="art-wash" cx="175" cy="37" r="22" />
          <path class="art-solid" d="M24 48h148c23 0 39 23 44 48H24Z" />
          <path class="art-paper" d="M36 59h29v21H36Zm40 0h29v21H76Zm40 0h29v21h-29Zm40 0h14c11 0 20 10 25 21h-39Z" />
          <path class="art-line" d="M20 108h201M27 117h188M54 100v17m36-17v17m36-17v17m36-17v17m36-17v17" />
        </template>
        <template v-else-if="artwork === 'sea-letter'">
          <circle class="art-wash" cx="176" cy="32" r="20" />
          <path class="art-solid" d="M0 83c36-16 62 15 98 0s61-14 91-1 41 1 51-2v52H0Z" />
          <path class="art-paper" d="M61 31h98v61H61Z" />
          <path class="art-line" d="m61 31 49 35 49-35M61 92l34-34m64 34-34-34M12 107c27-10 45 8 73 0m49 6c30-13 54 9 88-3" />
        </template>
        <template v-else-if="artwork === 'garden-lamp'">
          <circle class="art-wash" cx="131" cy="40" r="33" />
          <path class="art-solid" d="M111 18h40v42h-40Zm17 42h6v52h-6ZM22 119c8-22 25-35 44-36-3 21-17 36-44 36Zm159 0c-7-25 3-41 20-52 6 23-2 41-20 52Z" />
          <path class="art-paper" d="M117 25h28v27h-28Z" />
          <path class="art-line" d="M14 120h212M99 113h63M47 120l7-51m0 22C37 88 29 78 29 66c15 0 24 9 25 25m1-12c3-15 13-22 26-22-2 14-10 22-26 22" />
        </template>
        <template v-else-if="artwork === 'cloud-tailor'">
          <path class="art-wash" d="M17 100c54-37 123-25 206-4v36H17Z" />
          <path class="art-solid" d="M53 64a23 23 0 1 1 1-46 31 31 0 0 1 57 6 22 22 0 1 1 4 43H53Z" />
          <path class="art-line" d="M91 66c-27 39 34 51 44 20s-4-43 7-44M180 26l-21 76m18-73 4-12 3 1-4 12M155 114h31" />
          <path class="art-solid" d="M171 85h25v27h-25Z" />
          <path class="art-paper" d="M178 85h11v27h-11Z" />
        </template>
        <template v-else-if="kind === 'story'">
          <path class="art-wash" d="M0 95C49 70 91 109 143 80s70-36 97-20v72H0Z" />
          <path class="art-solid" d="M67 111V52a38 38 0 0 1 76 0v59Z" />
          <path class="art-paper" d="M81 111V52a24 24 0 0 1 48 0v59Z" />
          <circle class="art-solid" cx="172" cy="35" r="15" />
          <path class="art-line" d="M37 112h154M98 111l15-31M113 80l4-25" />
        </template>
        <template v-else-if="artwork === 'spring-notes'">
          <circle class="art-wash" cx="158" cy="53" r="34" />
          <path class="art-solid" d="M93 91c-29 0-43-18-41-40 26 1 40 15 41 40Zm7-25c1-24 17-40 41-40-1 24-16 40-41 40Zm-1 42c2-24 19-37 42-34-4 23-20 35-42 34Z" />
          <path class="art-line" d="M92 118c-2-30 1-56 14-87M40 120h157m-39-14h20" />
        </template>
        <template v-else-if="artwork === 'summer-tide'">
          <circle class="art-solid" cx="167" cy="35" r="21" />
          <path class="art-wash" d="M0 83c39-29 66-13 104 1s84-22 136-6v54H0Z" />
          <path class="art-line" d="M0 66c38-21 61-4 96 1s66-17 96-12 39 12 48 9M0 90c40-19 61-4 96 1s66-17 96-12 39 12 48 9M0 114c40-19 61-4 96 1s66-17 96-12 39 12 48 9" />
        </template>
        <template v-else-if="artwork === 'autumn-pages'">
          <path class="art-wash" d="M42 31h137v86H42Z" />
          <path class="art-solid" d="M65 15h98l34 34v61H65Z" />
          <path class="art-paper" d="M163 15v34h34Z" />
          <path class="art-line" d="M80 110c9-35 31-57 58-69M103 79c-14-2-21-11-23-23m32 13c1-14 7-23 20-30" />
          <path class="art-paper" d="M91 94c-9-20-3-36 13-43 7 19 3 34-13 43Z" />
        </template>
        <template v-else-if="artwork === 'winter-window'">
          <path class="art-solid" d="M63 16h114v99H63Z" />
          <path class="art-paper" d="M72 25h96v81H72Z" />
          <path class="art-wash" d="M72 85c32-20 59-18 96-8v29H72Z" />
          <path class="art-line" d="M120 25v81M72 64h96M49 115h142M90 38v8m-4-4h8m51 2v8m-4-4h8m-47 32v8m-4-4h8" />
        </template>
        <template v-else-if="artwork === 'ordinary-days'">
          <path class="art-wash" d="M51 8h111l47 117H51Z" />
          <circle class="art-solid" cx="104" cy="44" r="23" />
          <path class="art-solid" d="M56 94h137v6H56Zm18 6h5v25h-5Zm97 0h5v25h-5Z" />
          <path class="art-paper" d="M135 73h31v21h-31Z" />
          <path class="art-line" d="M166 77h7c10 0 10 12 0 12h-7M33 125h184" />
        </template>
        <template v-else-if="artwork === 'words-for-you'">
          <path class="art-wash" d="M36 34h138v82H36Z" />
          <path class="art-solid" d="M67 17h132v89H67Z" />
          <path class="art-paper" d="M76 26h114v54H76Z" />
          <path class="art-line" d="M91 42h79M91 54h62M91 66h38M47 102h100" />
          <path class="art-paper" d="m164 80-17 20V80Z" />
        </template>
        <template v-else-if="kind === 'essay'">
          <path class="art-wash" d="M25 16h190v107H25Z" />
          <path class="art-solid" d="M42 10h156v110H42Z" />
          <path class="art-paper" d="M50 18h140v94H50Z" />
          <path class="art-wash" d="M50 81c22-20 39 4 60-8s43-18 80 2v37H50Z" />
          <circle class="art-solid" cx="67" cy="32" r="6" />
          <path class="art-line" d="M85 18v94m35-94v94m35-94v94M50 49h140M50 80h140M31 120h178M100 66c-8-1-12-6-11-11 8 0 12 4 11 11Zm0 0v10m68-17v11m-5-5h10m-5-5 8 8m-8-8 8-8" />
        </template>
        <template v-else-if="kind === 'poetry'">
          <circle class="art-wash" cx="142" cy="56" r="42" />
          <path class="art-solid" d="M0 107c41-6 69-44 101-39s64 45 139 29v35H0Z" />
          <path class="art-line" d="M17 61c47-32 62-28 103-9s58 12 103-11M4 77c39-17 54-17 83-7m62 15c28 8 49 6 83-7M27 111c39-6 57-34 86-24s50 33 100 20" />
        </template>
        <template v-else-if="kind === 'diary'">
          <path class="art-wash" d="M46 26h110v86H46Z" />
          <path class="art-solid" d="M86 15h107v88H86Z" />
          <path class="art-paper" d="M103 15h90v88h-90Z" />
          <path class="art-line" d="M117 38h57m-57 13h57m-57 13h38M59 92h12M59 79h12" />
          <path class="art-solid" d="M159 15v31l7-5 7 5V15Z" />
        </template>
        <template v-else-if="kind === 'daily'">
          <path class="art-wash" d="M38 40h164v72H38Z" />
          <circle class="art-solid" cx="91" cy="49" r="27" />
          <path class="art-paper" d="M113 59h60v53h-60Z" />
          <path class="art-line" d="M28 113h184M132 74h24m-24 11h17M54 22h20M64 12v20" />
          <path class="art-solid" d="M167 30h15v15h-15Z" />
        </template>
        <template v-else>
          <path class="art-wash" d="M31 34h168v79H31Z" />
          <path class="art-solid" d="M58 14h139v96H58Z" />
          <path class="art-paper" d="M66 22h123v75H66Z" />
          <path class="art-wash" d="M66 74c35-38 55-28 77-9 16-14 30-19 46-13v45H66Z" />
          <circle class="art-solid" cx="158" cy="44" r="12" />
          <path class="art-line" d="M74 97h106M39 42v62h10" />
        </template>
      </svg>
      <span class="identity-art-caption">T &amp; L <span>小窝藏书</span></span>
    </span>
    <span v-if="subtitle && !compact" class="identity-subtitle">{{ subtitle }}</span>
  </component>
</template>

<style scoped>
.cover-identity { --identity-pigment: var(--book-accent, #7b9594); --identity-ink: var(--cover-ink, #f1ebdb); --identity-muted: var(--cover-muted, #d2d5c7); display: flex; flex-direction: column; align-items: stretch; gap: 23px; width: 100%; min-width: 0; margin-block: auto; text-align: left; }
.identity-heading { display: flex; flex-direction: column; align-items: flex-start; gap: 14px; min-width: 0; }
.identity-label { display: flex; align-items: baseline; gap: 12px; width: 100%; color: var(--identity-muted); font: 10px/1.5 'Noto Serif SC', 'Songti SC', SimSun, serif; letter-spacing: .14em; }
.identity-label > span { margin-left: auto; font: 8px/1.5 Georgia, serif; letter-spacing: .12em; }
.identity-title { display: block; max-width: 100%; margin: 0; color: var(--identity-ink); font: 400 32px/1.5 'Noto Serif SC', 'Songti SC', SimSun, serif; letter-spacing: .07em; overflow-wrap: anywhere; text-wrap: balance; }
.identity-art { display: block; width: 100%; min-width: 0; color: color-mix(in srgb, var(--identity-pigment) 73%, #31423c); background: #eae6d8; }
.identity-art svg { display: block; width: 100%; height: auto; max-height: 146px; fill: none; stroke: none; }
.art-solid { fill: currentColor; }
.art-wash { fill: currentColor; opacity: .24; }
.art-paper { fill: #eae6d8; }
.art-line { fill: none; stroke: currentColor; stroke-width: 1.1; stroke-linecap: round; }
.identity-art-caption { display: flex; justify-content: space-between; align-items: baseline; padding: 8px 12px 9px; border-top: 1px solid #52615723; color: #53645b; font: 9px/1 Georgia, serif; letter-spacing: .12em; }
.identity-art-caption > span { font: 8px/1.3 'Songti SC', SimSun, serif; letter-spacing: .15em; }
.identity-subtitle { display: block; max-width: 25em; color: var(--identity-muted); font: 12px/1.9 'Noto Serif SC', 'Songti SC', SimSun, serif; overflow-wrap: anywhere; text-wrap: pretty; }
.identity-poetry { --identity-pigment: var(--book-accent, #a3b49a); }
.identity-daily { --identity-pigment: #bb8b7d; }
.identity-album { --identity-pigment: #8c9e9c; }

.identity-compact { --identity-pigment: var(--spine-color, #7b9594); gap: 12px; justify-content: space-between; height: 100%; margin: 0; }
.identity-compact .identity-heading { gap: 10px; }
.identity-compact .identity-label { font-size: 8px; letter-spacing: .05em; }
.identity-compact .identity-label > span { display: none; }
.identity-compact .identity-title { font-size: 14px; line-height: 1.6; letter-spacing: .03em; }
.identity-compact .identity-art svg { max-height: 54px; }
.identity-compact .identity-art-caption { display: none; }

@media (max-width: 759px) {
  .cover-identity:not(.identity-compact) { gap: 18px; }
  .identity-heading { gap: 11px; }
  .identity-title { font-size: 26px; }
  .identity-subtitle { font-size: 11px; }
  .identity-art svg { max-height: 125px; }
  .identity-compact .identity-title { font-size: 13px; }
}
@media (max-height: 539px) {
  .cover-identity:not(.identity-compact) { grid-column: 1; grid-row: 1 / 3; gap: 10px; padding-top: 15px; }
  .cover-identity:not(.identity-compact) .identity-heading { gap: 7px; }
  .cover-identity:not(.identity-compact) .identity-title { font-size: 23px; line-height: 1.45; }
  .cover-identity:not(.identity-compact) .identity-label { font-size: 9px; }
  .cover-identity:not(.identity-compact) .identity-label > span { display: none; }
  .cover-identity:not(.identity-compact) .identity-art svg { max-height: 67px; }
  .cover-identity:not(.identity-compact) .identity-art-caption { display: none; }
  .cover-identity:not(.identity-compact) .identity-subtitle { font-size: 10px; line-height: 1.6; }
}
@media (max-width: 599px) and (min-height: 540px) and (max-height: 650px) {
  .cover-identity:not(.identity-compact) { gap: 12px; }
  .cover-identity:not(.identity-compact) .identity-heading { gap: 8px; }
  .cover-identity:not(.identity-compact) .identity-title { font-size: 23px; line-height: 1.5; }
  .cover-identity:not(.identity-compact) .identity-art svg { max-height: 92px; }
  .cover-identity:not(.identity-compact) .identity-art-caption { padding-block: 6px; }
  .cover-identity:not(.identity-compact) .identity-subtitle { font-size: 10px; line-height: 1.7; }
}
</style>
