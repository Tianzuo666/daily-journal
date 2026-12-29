import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHashHistory } from 'vue-router'
import App from './App.vue'
import LedgerView from './views/LedgerView.vue'
import NotesView from './views/NotesView.vue'
import RecordView from './views/RecordView.vue'
import SettingsView from './views/SettingsView.vue'
import AppearanceView from './views/AppearanceView.vue'
import CategoriesView from './views/CategoriesView.vue'
import PrivacyView from './views/PrivacyView.vue'
import BackupView from './views/BackupView.vue'
import TrashView from './views/TrashView.vue'
import RecurringView from './views/RecurringView.vue'
import './style.css'
import 'vant/lib/button/style'
import 'vant/lib/popup/style'
import 'vant/lib/dialog/style'
import 'vant/lib/cell/style'
import 'vant/lib/cell-group/style'
import 'vant/lib/checkbox/style'
import 'vant/lib/switch/style'
import 'vant/lib/search/style'
import 'vant/lib/radio/style'
import 'vant/lib/radio-group/style'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: '/ledger' },
    { path: '/ledger', component: LedgerView },
    { path: '/notes', component: NotesView },
    { path: '/notes/:id', component: RecordView },
    { path: '/settings', component: SettingsView },
    { path: '/appearance', component: AppearanceView },
    { path: '/categories', component: CategoriesView },
    { path: '/privacy', component: PrivacyView },
    { path: '/backup', component: BackupView },
    { path: '/trash', component: TrashView },
    { path: '/recurring', component: RecurringView },
    { path: '/:pathMatch(.*)*', redirect: '/ledger' },
  ],
})
createApp(App).use(createPinia()).use(router).mount('#app')
