import { createApp } from 'vue'

import App from './App.vue'
import { reveal } from './directives/reveal'
import { tilt } from './directives/tilt'
import { router } from './router'
import './style.css'
import { installTelemetry } from './lib/telemetry'

const app = createApp(App)
installTelemetry(app)
app.use(router).directive('reveal', reveal).directive('tilt', tilt).mount('#app')
