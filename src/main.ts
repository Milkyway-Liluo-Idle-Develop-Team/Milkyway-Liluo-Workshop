import { createApp } from 'vue'
import Workshop from './PluginWorkshop.vue'
import './theme.css'

document.documentElement.dataset.theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
createApp(Workshop).mount('#app')
