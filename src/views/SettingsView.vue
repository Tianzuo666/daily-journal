<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useJournal } from '../stores/journal'
import { presets } from '../theme'
import { version as appVersion } from '../../package.json'

const store = useJournal(), router = useRouter()
</script>

<template>
  <header class="page-header"><div><h1>设置</h1><p class="muted">所有内容保存在这台设备上</p></div></header>
  <div class="section-label">偏好设置</div>
  <button class="setting-row" @click="router.push('/privacy')"><span class="grow">隐私与密码锁<p class="muted">可选六位密码 · 默认关闭</p></span><span>›</span></button>
  <button class="setting-row" @click="router.push('/appearance')"><span class="setting-symbol" aria-hidden="true">◐</span><span class="grow"><span>外观配色</span><p class="muted">{{ store.data.appearance.preset === 'custom' ? '自定义配色' : presets[store.data.appearance.preset].name }}</p></span><span>›</span></button>
  <button class="setting-row" @click="router.push('/categories')"><span class="setting-symbol" aria-hidden="true">▦</span><span class="grow"><span>记账分类</span><p class="muted">新增、修改和管理分类</p></span><span>›</span></button>
  <div class="section-label">数据管理</div>
  <button class="setting-row" @click="router.push('/trash')"><span class="grow">回收站<p class="muted">{{ [...store.data.entries, ...store.data.notes].filter(i => i.deletedAt).length }} 项 · 保留30天</p></span><span>›</span></button>
  <button class="setting-row" @click="router.push('/backup')"><span class="grow">备份<p class="muted">完整备份、恢复、导出与提醒</p></span><span>›</span></button>
  <p class="muted" style="margin-top:25px">日常记 · {{ appVersion }}</p>
</template>
