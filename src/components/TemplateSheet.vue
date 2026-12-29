<script setup lang="ts">
import AutoLoad from './AutoLoad.vue'
import BackButton from './BackButton.vue'
import CategoryGrid from './CategoryGrid.vue'
import SelectField from './SelectField.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { Popup as VanPopup, showConfirmDialog } from 'vant'
import Sortable from 'sortablejs'
import { amountText, cents, id, type Entry, type BillTemplate } from '../domain'
import { useJournal, clone, errorMessage } from '../stores/journal'
import CategoryIcon from './CategoryIcon.vue'

const props = defineProps<{ source: Entry; amount: string; createOnly: boolean }>()
const emit = defineEmits<{ close: []; use: [item: BillTemplate] }>()
const store = useJournal(), form = ref<BillTemplate>(), price = ref(''), error = ref(''), busy = ref(false)
const list = ref<HTMLElement>(), templateLimit = ref(40)
const categories = computed(() => store.data.categories.filter(c => c.type === form.value?.type).sort((a,b) => a.position - b.position))
// 复制所需字段，避免将图片、日期或周期关联带入模板。
function edit(item?: BillTemplate) {
  const e = props.source
  form.value = item ? clone(item) : { id: id(), name: e.remark.trim().slice(0,20), type: e.type, categoryId: e.categoryId, remark: e.remark }
  price.value = item ? item.amountCents ? amountText(item.amountCents) : '' : props.amount
  error.value = ''
}
if (props.createOnly) edit()
function close() {
  if (busy.value) return
  if (form.value && !props.createOnly) { form.value = undefined; error.value = '' }
  else emit('close')
}
function back(event: Event) {
  event.preventDefault()
  event.stopImmediatePropagation()
  close()
}
onMounted(() => window.addEventListener('journal-back', back, true))
onUnmounted(() => window.removeEventListener('journal-back', back, true))
// 每个列表节点独享一个实例，切换表单或卸载弹窗时由 watch 统一清理。
watch(list, (element, _, onCleanup) => {
  if (!element) return
  const sortable = Sortable.create(element, {
    handle: '.template-drag', animation: 150, delay: 150, delayOnTouchOnly: true,
    // 拖动后先恢复 DOM，等持久化成功再由 Vue 更新顺序。
    async onEnd(event) {
      if (event.oldIndex === event.newIndex) return
      const ids = [...element.children].map(el => (el as HTMLElement).dataset.id!)
      event.item.remove()
      element.insertBefore(event.item, element.children[event.oldIndex ?? 0] ?? null)
      const all = store.data.templates.map(t => t.id)
      await perform(() => store.reorderTemplates([...ids, ...all.filter(id => !ids.includes(id))]))
    },
  })
  onCleanup(() => sortable.destroy())
}, { flush: 'post' })
async function perform(job: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await job() } catch (reason) { error.value = errorMessage(reason) } finally { busy.value = false }
}
async function save() {
  const item = form.value
  if (!item) return
  await perform(async () => {
    await store.saveTemplate({ ...item, amountCents: price.value.trim() ? cents(price.value) : undefined })
    if (props.createOnly) emit('close')
    else form.value = undefined
    store.notify('模板已保存')
  })
}
// 有输入时先确认替换，用户取消则保留原始表单。
async function choose(item: BillTemplate) {
  if (props.amount.trim() || props.source.remark.trim()) {
    try { await showConfirmDialog({ title: '使用“' + item.name + '”？', message: '将替换金额、备注、类型和分类，保留日期及图片。' }) }
    catch { return }
  }
  emit('use', item)
}
async function remove(item: BillTemplate) {
  try { await showConfirmDialog({ title: '删除“' + item.name + '”？', message: '历史账单会保留。' }) }
  catch { return }
  await perform(() => store.deleteTemplate(item.id))
}
</script>
<template>
  <VanPopup :show="true" teleport="body" round position="bottom" :close-on-click-overlay="!busy" @click-overlay="close">
    <section class="sheet stack">
      <div class="row subpage-header"><BackButton :disabled="busy" @click="close" /><h2>{{ form ? '编辑模板' : '常用模板' }}</h2></div>
      <form v-if="form" class="stack" @submit.prevent="save">
        <label>模板名称<input v-model="form.name" required maxlength="20"></label>
        <fieldset class="plain-fieldset stack" :disabled="busy">
          <SelectField v-model="form.type" label="类型" :disabled="busy" :options="[{'value':'expense','text':'支出'},{'value':'income','text':'收入'}]"  @update:model-value="form.categoryId = store.data.categories.filter(c => c.type === $event).sort((a,b) => a.position-b.position)[0]?.id || ''" />
          <CategoryGrid :key="form.type" v-model="form.categoryId" :type="form.type" />
        </fieldset>
        <label>金额（元）<input v-model="price" inputmode="decimal" placeholder="留空则每次填写"></label>
        <label>备注<textarea v-model="form.remark" maxlength="500" rows="2"></textarea></label>
        <button type="submit" class="primary" :disabled="busy">保存模板</button>
      </form>
      <template v-else>
        <p class="muted">点击填入账单，保存后才入账。拖动手柄调整顺序。</p>
        <div ref="list">
          <div v-for="t in store.data.templates.slice(0, templateLimit)" :key="t.id" :data-id="t.id" class="template-row">
            <button class="template-drag" aria-label="拖动排序">⠿</button>
            <button class="grow" :disabled="busy" @click="choose(t)">
              <CategoryIcon :category="store.data.categories.find(c => c.id === t.categoryId)" />
              <span>{{ t.name }}<br><small class="muted">{{ t.type === 'expense' ? '支出' : '收入' }} · {{ t.amountCents ? '¥' + amountText(t.amountCents) : '待填金额' }}</small></span>
            </button>
            <button class="text-link" :disabled="busy" @click="edit(t)">编辑</button>
            <button class="danger" :disabled="busy" @click="remove(t)">删除</button>
          </div>
        </div>
        <AutoLoad :finished="!(store.data.templates.length > templateLimit)" @load="templateLimit += 40" />
        <button class="primary" :disabled="busy" @click="edit()">＋ 新建模板</button>
      </template>
      <p v-if="error" role="alert" class="field-error">{{ error }}</p>
    </section>
  </VanPopup>
</template>
<style scoped>
.template-row, .template-row .grow {
  display: flex;
  align-items: center;
  gap: 6px;
  text-align: left;
  overflow-wrap: anywhere;
}
.template-row {
  padding: 8px 0;
  border-bottom: 1px solid var(--line);
}
.template-row button {
  min-height: 44px;
  padding: 4px;
}
.template-drag {
  font-size: 22px;
  touch-action: none;
}
</style>
