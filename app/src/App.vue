<script setup>
import { ref, shallowRef } from 'vue'
import HomeScreen from './components/HomeScreen.vue'
import ReaderScreen from './components/ReaderScreen.vue'
import { loadDictionary } from './lib/dictionary.js'

const file = shallowRef(null)
const error = ref('')

// Start early, so the first tap is already instant.
loadDictionary().catch(() => {})

function open(f) {
  error.value = ''
  file.value = f
}
function failed(message) {
  file.value = null
  error.value = message
}
</script>

<template>
  <ReaderScreen v-if="file" :file="file" @close="file = null" @failed="failed" />
  <HomeScreen v-else :error="error" @open="open" @failed="failed" />
</template>
