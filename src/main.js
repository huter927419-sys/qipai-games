import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router/index.js';
import './games/index.js'; // 触发游戏注册
import './styles/global.css';

createApp(App).use(createPinia()).use(router).mount('#app');
