<script setup lang="ts" generic="T extends string">
import AutoLoad from './AutoLoad.vue'
import { computed, ref, watch } from 'vue'
import { Search as VanSearch, Radio as VanRadio, RadioGroup as VanRadioGroup, Popup as VanPopup, Picker as VanPicker, type PickerInstance } from 'vant'
import 'vant/lib/picker/style'
import 'vant/lib/search/style'
const props = defineProps<{ modelValue?: T; options: { text: string; value: T }[]; label: string; disabled?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: T]; change: [] }>()
const open = ref(false), draft = ref<string[]>([]), picker = ref<PickerInstance>()
const keyword = ref(''), optionLimit = ref(60)
const matches = computed(() => props.options.filter(o => o.text.toLocaleLowerCase().includes(keyword.value.trim().toLocaleLowerCase())))
watch(keyword, () => { optionLimit.value = 60 })
// 大选项集走搜索和分批列表，小选项集保持滚轮交互。
function choose(value: T) {
  emit('update:modelValue', value)
  emit('change')
  open.value = false
}
const text = computed(() => props.options.find(o => o.value === props.modelValue)?.text || '请选择')
// 选择仅写草稿，确认后才更新父表单。
function show() {
  keyword.value = ''
  optionLimit.value = 60
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  draft.value = [props.modelValue || props.options[0]?.value || '']
  open.value = true
}
function confirm(values: (string | number)[]) {
  if (!values.length) return
  emit('update:modelValue', String(values[0]) as T)
  emit('change')
  open.value = false
}
watch(open, (visible, _, onCleanup) => {
  if (!visible) return
  const back = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); open.value = false }
  window.addEventListener('journal-back', back, true)
  onCleanup(() => window.removeEventListener('journal-back', back, true))
}, { flush: 'sync' })
</script>
<template>
  <div v-if="options.length <= 3"><p class="muted">{{ label }}</p>
    <VanRadioGroup :model-value="modelValue" direction="horizontal" class="choice-row" :disabled="disabled"
      @update:model-value="emit('update:modelValue', $event); emit('change')">
      <VanRadio v-for="option in options" :key="option.value" :name="option.value">{{ option.text }}</VanRadio>
    </VanRadioGroup>
  </div>
  <div v-else><p class="muted">{{ label }}</p><button type="button" class="select-open" :disabled="disabled || !options.length" @click="show">{{ text }} <span aria-hidden="true">⌄</span></button></div>
  <VanPopup v-model:show="open" teleport="body" round position="bottom" :close-on-popstate="false">
    <section v-if="open" class="sheet select-sheet">
      <h2>{{ label }}</h2>
      <VanPicker v-if="options.length <= 100" ref="picker" v-model="draft" :columns="options" :show-toolbar="false" :visible-option-num="5" @confirm="confirm($event.selectedValues)" />
      <template v-else>
        <VanSearch v-model="keyword" placeholder="搜索选项" aria-label="搜索选项" />
        <div class="large-options">
          <button v-for="option in matches.slice(0, optionLimit)" :key="option.value" type="button"
            :aria-pressed="modelValue === option.value" @click="choose(option.value)">{{ option.text }}</button>
          <p v-if="!matches.length" class="muted">没有匹配选项</p>
          <AutoLoad :finished="!(matches.length > optionLimit)" @load="optionLimit += 60" />
        </div>
      </template>
      <div v-if="options.length <= 100" class="pair"><button type="button" class="secondary" @click="open = false">取消</button><button type="button" class="primary" @click="picker?.confirm()">确认</button></div>
    </section>
  </VanPopup>
</template>
<style scoped>
.large-options { max-height: 50dvh; overflow-y: auto; }
.large-options > button { display: block; width: 100%; min-height: 44px; padding: 10px 12px; text-align: left; overflow-wrap: anywhere; }
.large-options > button[aria-pressed=true] { background: var(--soft); color: var(--onSoft); }

.select-open{display:flex;align-items:center;justify-content:space-between;width:100%;margin-top:7px;padding:10px;border:1px solid var(--line);border-radius:12px;min-height:46px;text-align:left}
.select-sheet{--van-picker-background:var(--paper);--van-picker-option-text-color:var(--ink);--van-picker-mask-color:linear-gradient(var(--paper),transparent),linear-gradient(0deg,var(--paper),transparent)}
.select-sheet :deep(.van-picker-column__item--selected){background:var(--soft);color:var(--onSoft)}
.select-sheet .primary{background:var(--action);color:var(--onAction)}
</style>
