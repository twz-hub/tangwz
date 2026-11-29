import { ref, watch } from 'vue'
import { parseReadingPreferences, readingPreferencesKey } from '@/lib/nest-reading-preferences'
import { safeStorage } from '@/utils'

const preferences = ref(parseReadingPreferences(safeStorage.get(readingPreferencesKey)))
watch(preferences, (value) => { safeStorage.set(readingPreferencesKey, JSON.stringify(value)) }, { deep: true })

export function useNestReadingPreferences() { return preferences }
