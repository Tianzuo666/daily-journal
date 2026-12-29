<script setup lang="ts">
import AutoLoad from '../components/AutoLoad.vue'
import BackButton from '../components/BackButton.vue'
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Cell as VanCell, CellGroup as VanCellGroup, Switch as VanSwitch, showConfirmDialog } from 'vant'
import { useJournal, errorMessage } from '../stores/journal'
import { native, files, type BackupFile } from '../native'
import { allImages } from '../domain'

const store = useJournal(), router = useRouter()
async function action(job: () => Promise<unknown>) { try { await job() } catch (error) { store.notify(errorMessage(error)) } }
// 先生成应用内备份，再让用户选择另存位置。
async function backup() {
  await action(async () => {
    const file = await store.backup(); store.notify('完整备份已生成，接下来选择保存到应用外的位置')
    await store.exportBackup(file)
  })
}
// 预览并确认覆盖范围，取消或恢复完成后清理临时文件。
async function restore() {
  await action(async () => {
    const selected = await store.chooseBackup()
    if (!selected) return
    const { manifest, stage } = selected
    try {
      const incoming = manifest.data, count = (data: typeof incoming) => `有效账单 ${data.entries.filter(e => !e.deletedAt).length} 笔、记录 ${data.notes.filter(n => !n.deletedAt).length} 篇、图片 ${allImages(data).length} 张；回收站 ${[...data.entries, ...data.notes].filter(i => i.deletedAt).length} 项；周期规则 ${data.rules.filter(r => !r.deleted).length} 条；模板 ${data.templates.length} 个；不计入支出 ${data.entries.filter(e => !e.deletedAt && e.excluded).length} 笔`
      try { await showConfirmDialog({ title: '整体恢复覆盖当前数据？', message: `备份时间：${new Date(manifest.createdAt).toLocaleString('zh-CN')}\n备份格式：v${manifest.version}\n备份：${count(incoming)}\n当前：${count(store.data)}\n\n先自动备份当前数据，成功后才整体覆盖。密码锁及本机文件夹授权不随备份恢复。`, confirmButtonText: '备份当前并恢复', cancelButtonText: '取消' }) }
      catch { return }
      await store.restore(stage)
    } finally { try { await files.discardStage({ token: stage.token }) } catch { /* 启动时清理遗留临时文件。 */ } }
  })
}
const backupLimit = ref(30)
const size = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
const exportBackup = (file: BackupFile) => action(() => store.exportBackup(file))
// 删除前确认，保留用户已另存到应用外的副本。
async function removeBackup(file: BackupFile) { try { await showConfirmDialog({ title: '删除这份本机备份？', message: file.name + '\n不会删除你已另存到应用外的文件。' }) } catch { return }; await action(() => store.deleteBackup(file)) }
const stamp = (value: unknown) => typeof value === 'number' && value > 0 ? new Date(value).toLocaleString('zh-CN') : '尚无记录'
onMounted(() => { if (native) void action(store.refreshFiles) })
</script>

<template>
  <header class="page-header subpage-header"><BackButton @click="router.push('/settings')" /><div><h1>备份</h1><p class="muted">{{ store.data.entries.filter(e => !e.deletedAt).length }} 笔账单 · {{ store.data.notes.filter(n => !n.deletedAt).length }} 篇记录</p></div></header>
  <section class="panel stack compact-stack"><p class="muted">最近生成本机完整备份：{{ stamp(store.device.backupAt) }}</p><p class="muted">最近成功另存到应用外：{{ stamp(store.device.exportedAt) }}</p><p class="muted">该文件包含的数据时间：{{ stamp(store.device.exportedDataAt) }}</p><div class="row"><span class="muted">7天未另存时提醒</span><VanSwitch :model-value="store.device.reminders !== false" :disabled="store.busy" size="22" aria-label="备份提醒" @update:model-value="action(() => store.updateDevice({ reminders: $event }))" /></div><p class="muted">另存文件未加密，可能包含个人内容；卸载会删除应用内数据。</p></section>
  <VanCellGroup title="备份与恢复">
    <VanCell title="完整备份" label="账单、记录、图片、置顶排序和配色" icon="description-o" is-link :clickable="!store.busy" @click="!store.busy && backup()" />
    <VanCell title="从备份恢复" label="选择 ZIP，覆盖前自动备份" icon="replay" is-link :clickable="!store.busy" @click="!store.busy && restore()" />
  </VanCellGroup>
  <VanCellGroup title="导出数据">
    <VanCell title="导出账单 CSV" icon="bill-o" is-link :clickable="!store.busy" @click="!store.busy && action(store.exportLedger)" />
    <VanCell title="导出记录与图片" icon="records-o" is-link :clickable="!store.busy" @click="!store.busy && action(store.exportNotes)" />
  </VanCellGroup>
  <div class="section-label">本机备份 · {{ store.backups.length }} 份</div>
  <p v-if="!store.backups.length" class="muted">还没有备份</p>
  <div v-for="file in store.backups.slice(0, backupLimit)" :key="file.path" class="backup-row"><div class="grow"><p>{{ file.name }}</p><p class="muted">{{ new Date(file.createdAt).toLocaleString('zh-CN') }} · {{ size(file.size) }}</p></div><button class="secondary" :disabled="store.busy" @click="exportBackup(file)">另存</button><button class="danger" :disabled="store.busy" @click="removeBackup(file)">删除</button></div>
  <AutoLoad :finished="!(store.backups.length > backupLimit)" @load="backupLimit += 30" />
</template>
