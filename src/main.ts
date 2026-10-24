import { createApp } from 'vue'

// 站名手写字体（自托管，OFL 许可，随构建部署）
import '@fontsource/pacifico/index.css'

import App from './App.vue'
import { router } from './router'
import './style.css'

createApp(App).use(router).mount('#app')
