import assert from 'node:assert/strict'
import test from 'node:test'
import { buildTravelStorySlides } from '../src/lib/travel-story.ts'

test('buildTravelStorySlides returns empty array for empty input or places without photos', () => {
  assert.deepEqual(buildTravelStorySlides([]), [])
  assert.deepEqual(
    buildTravelStorySlides([
      { id: 1, name: 'Empty', city: 'Shanghai', visited_on: '2026-05-01', photos: [] },
      { id: 2, name: 'Blank', city: 'Suzhou', visited_on: '2026-05-02', photos: [{ id: 'p0', dataUrl: '', caption: 'no url' }] },
    ]),
    [],
  )
})

test('buildTravelStorySlides sorts places chronologically and flattens photos with metadata', () => {
  const slides = buildTravelStorySlides([
    {
      id: 10,
      name: '外滩夜景',
      city: '上海',
      visited_on: '2026-10-03',
      photos: [{ id: 'p3', dataUrl: 'data:image/jpeg;base64,ccc', caption: '晚风' }],
    },
    {
      id: 5,
      name: '西湖边',
      city: '杭州',
      visited_on: '2026-10-01',
      photos: [
        { id: 'p1', dataUrl: 'data:image/jpeg;base64,aaa', caption: '断桥' },
        { id: 'p2', dataUrl: 'data:image/jpeg;base64,bbb', caption: '' },
      ],
    },
  ])

  assert.equal(slides.length, 3)
  assert.deepEqual(slides.map((s) => s.id), ['p1', 'p2', 'p3'])
  assert.deepEqual(slides[0], {
    id: 'p1',
    dataUrl: 'data:image/jpeg;base64,aaa',
    caption: '断桥',
    placeName: '西湖边',
    city: '杭州',
    visitedOn: '2026-10-01',
    stationIndex: 1,
  })
  assert.equal(slides[2].stationIndex, 2)
  assert.equal(slides[2].placeName, '外滩夜景')
})
