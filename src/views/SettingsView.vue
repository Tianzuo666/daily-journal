<script setup lang="ts">
import { Cell as VanCell, CellGroup as VanCellGroup } from 'vant'
import { useRouter } from 'vue-router'
import { useJournal } from '../stores/journal'
import { presets } from '../theme'
import { version as appVersion } from '../../package.json'

const store = useJournal(), router = useRouter()
</script>

<template>
  <header class="page-header"><div><h1>设置</h1><p class="muted">所有内容保存在这台设备上</p></div></header>
  <VanCellGroup title="偏好设置">
    <VanCell title="隐私与密码锁" icon="shield-o" is-link to="/privacy" />
    <VanCell title="外观配色" icon="brush-o" :value="store.data.appearance.preset === 'custom' ? '自定义' : presets[store.data.appearance.preset].name" is-link to="/appearance" />
    <VanCell title="记账分类" icon="apps-o" is-link to="/categories" />
  </VanCellGroup>
  <VanCellGroup title="数据管理">
    <VanCell title="回收站" icon="delete-o" :value="[...store.data.entries, ...store.data.notes].filter(i => i.deletedAt).length + ' 项'" is-link to="/trash" />
    <VanCell title="备份" icon="description-o" is-link to="/backup" />
  </VanCellGroup>
  <p class="muted" style="margin-top:25px">日常记 · {{ appVersion }}</p>
</template>
