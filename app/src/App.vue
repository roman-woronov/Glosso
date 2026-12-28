<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import HomeScreen from './components/HomeScreen.vue'
import ReaderScreen from './components/ReaderScreen.vue'
import { loadDictionary } from './lib/dictionary.js'

const file = shallowRef(null)
const error = ref('')

// Start early, so the first tap is already instant.
loadDictionary().catch(() => {})

// An open book is a history entry, so Android's back button closes the book, not the app.
function open(f) {
  error.value = ''
  file.value = f
  history.pushState({ book: true }, '')
}
function close() {
  if (history.state?.book) history.back()
  else file.value = null
}
function failed(message) {
  error.value = message
  close()
}
const onPop = () => {
  if (!history.state?.book) file.value = null
}
onMounted(() => {
  if (history.state?.book) history.replaceState(null, '') // reloaded while reading
  addEventListener('popstate', onPop)
})
onBeforeUnmount(() => removeEventListener('popstate', onPop))
</script>

<template>
  <ReaderScreen v-if="file" :file="file" @close="close" @failed="failed" />
  <HomeScreen v-else :error="error" @open="open" @failed="failed" />
</template>
