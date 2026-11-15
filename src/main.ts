import { createApp } from 'vue'

// 站名手写字体（自托管，OFL 许可，随构建部署）
import '@fontsource/pacifico/latin.css'

import App from './App.vue'
import { reveal } from './directives/reveal'
import { tilt } from './directives/tilt'
import { router } from './router'
import './style.css'
import { installTelemetry } from './lib/telemetry'

const app = createApp(App)
installTelemetry(app)
app.use(router).directive('reveal', reveal).directive('tilt', tilt).mount('#app')
