<script setup>
import { computed } from 'vue'
const props = defineProps({ text: { type: String, default: '' } })
// Plain text nodes preserve model content without executing generated HTML.
const plain = line => line.replace(/\*\*(.*?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')
const blocks = computed(() => props.text.replace(/<!--[\s\S]*?-->/g, '').split('\n').map(line => {
  if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) return { tag: 'hr', text: '' }
  const heading = line.match(/^(#{1,6})\s+(.*)/)
  if (heading) return { tag: 'h' + Math.min(heading[1].length + 1, 6), text: plain(heading[2]) }
  if (/^\s*[-*]\s/.test(line)) return { tag: 'p', text: '• ' + plain(line.replace(/^\s*[-*]\s/, '')), list: true }
  if (line.startsWith('>')) return { tag: 'blockquote', text: plain(line.replace(/^>\s?/, '')) }
  return { tag: 'p', text: plain(line) }
}))
</script>
<template><div class="prose"><component :is="b.tag" v-for="(b,i) in blocks" :key="i" :class="{ 'list-line': b.list }">{{ b.text }}</component></div></template>
