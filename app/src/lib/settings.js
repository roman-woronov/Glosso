import { reactive, watch } from 'vue'

export const THEMES = {
  light: { label: 'Light', page: '#fcfcfa', ink: '#1d1f21' },
  sepia: { label: 'Sepia', page: '#f1e7d3', ink: '#3b2f22' },
  dark: { label: 'Dark', page: '#15171a', ink: '#c9ccd0' },
}
const KEY = 'glosso.settings'

function stored() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {}
  } catch {
    return {}
  }
}

const saved = stored()
export const settings = reactive({
  theme: saved.theme in THEMES ? saved.theme
    : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  textSize: Number(saved.textSize) || 112, // percent
})

watch(settings, (s) => {
  document.documentElement.dataset.theme = s.theme
  document.querySelector('meta[name=theme-color]').content = THEMES[s.theme].page
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch { /* private browsing: settings last for this visit */ }
}, { immediate: true })
