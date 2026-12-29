<script setup lang="ts">
import { ref, watch } from 'vue'
import { Icon as VanIcon, Popup as VanPopup, TimePicker as VanTimePicker, type TimePickerInstance } from 'vant'
import 'vant/lib/icon/style'
import 'vant/lib/time-picker/style'
import { localTime } from '../domain'

const props = defineProps<{ modelValue?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const open = ref(false), draft = ref<string[]>([])
const picker = ref<TimePickerInstance>()

// 每次打开从账单重新取值，未填时间仅预选当前时分。
function show() {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  draft.value = (props.modelValue || localTime()).split(':')
  open.value = true
}

// 只有确认或明确清除才更新账单草稿。
function apply(value: string) {
  emit('update:modelValue', value)
  open.value = false
}

// 安卓返回键只关闭时间选择器，保留下面的账单编辑表单。
watch(open, (visible, _, onCleanup) => {
  if (!visible) return
  function back(event: Event) {
    event.preventDefault()
    event.stopImmediatePropagation()
    open.value = false
  }
  window.addEventListener('journal-back', back, true)
  onCleanup(() => window.removeEventListener('journal-back', back, true))
}, { flush: 'sync' })
</script>

<template>
  <div>
    <span class="muted">时间</span>
    <button type="button" class="time-open row" aria-haspopup="dialog"
      :aria-label="'时间，' + (modelValue || '未填写')" @click="show">
      {{ modelValue || '请选择' }}
      <VanIcon name="clock-o" size="18" aria-hidden="true" />
    </button>
  </div>
  <VanPopup v-model:show="open" teleport="body" round position="bottom" :close-on-popstate="false" aria-label="选择时间">
    <section v-if="open" class="time-sheet">
      <header class="row">
        <h2>选择时间</h2>
        <div>
          <button type="button" class="text-link" @click="draft = localTime().split(':')">现在</button>
          <button v-if="modelValue" type="button" class="text-link" @click="apply('')">清除</button>
        </div>
      </header>
      <div class="time-columns muted"><span>时</span><span>分</span></div>
      <VanTimePicker ref="picker" v-model="draft" :show-toolbar="false" :visible-option-num="5"
        @confirm="apply($event.selectedValues.join(':'))" />
      <footer>
        <button type="button" class="secondary" @click="open = false">取消</button>
        <button type="button" class="primary" @click="picker?.confirm()">确认时间 · {{ draft.join(':') }}</button>
      </footer>
    </section>
  </VanPopup>
</template>

<style scoped>
.time-open {
  width: 100%;
  min-height: 46px;
  margin-top: 7px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 12px;
  font-variant-numeric: tabular-nums;
}
.time-sheet {
  max-width: 640px;
  max-height: 92vh;
  max-height: 92dvh;
  margin: auto;
  padding: 14px 16px max(14px, env(safe-area-inset-bottom));
  overflow-y: auto;
  background: var(--paper);
  --van-picker-background: var(--paper);
  --van-picker-option-text-color: var(--muted);
  --van-picker-option-font-size: 18px;
  --van-picker-mask-color: linear-gradient(var(--paper), transparent), linear-gradient(0deg, var(--paper), transparent);
  --van-border-color: var(--line);
  font-variant-numeric: tabular-nums;
}
.time-columns {
  display: grid;
  grid-template-columns: 1fr 1fr;
  text-align: center;
  margin-top: 8px;
}
.time-sheet :deep(.van-picker-column__item--selected) {
  color: var(--onSoft);
  background: var(--soft);
  font-weight: 600;
}
.time-sheet footer {
  display: grid;
  grid-template-columns: 1fr 2.6fr;
  gap: 10px;
  margin-top: 12px;
}
.time-sheet footer button { min-height: 50px; padding: 8px; }
.time-sheet .primary {
  color: var(--onAction);
  background: var(--action);
  font-weight: 600;
}
</style>
