import { createApp } from 'vue'
import App from './App.vue'
import './style.css'

createApp(App).mount('#app')

// The Android app bundles its files; only the website needs a cache to work offline.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !('__TAURI_INTERNALS__' in window)) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
}
