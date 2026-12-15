<script setup>
import { computed } from 'vue'
import './research-route.css'

const props = defineProps({ materials: Number, knowledge: Number, analysis: Boolean, graph: Boolean,
  ontology: Boolean, runStatus: String, workflowStage: String, workflowStatus: String, report: Boolean,
  activeTab: String, graphScope: String, disabled: Boolean })
const emit = defineEmits(['navigate'])
const running = computed(() => ['queued', 'preparing', 'running'].includes(props.workflowStatus)
  || ['starting', 'running', 'stopping'].includes(props.runStatus))
const steps = computed(() => [
  { id: 'materials', label: '案例材料', value: props.materials ? `${props.materials} 份来源` : '等待导入', tab: 'materials', ready: !!props.materials },
  { id: 'knowledge', label: '参考知识', value: props.knowledge ? `已选 ${props.knowledge} 条` : '按研究需要选用', tab: 'materials', ready: !!props.knowledge },
  { id: 'analysis', label: '案例分析', value: props.analysis ? '已有分析' : '可独立开展', tab: 'analysis', ready: props.analysis },
  { id: 'graph', label: '材料图谱', value: props.graph ? '来源关系已建立' : props.ontology ? '类型已识别，待构图' : '待识别主体与关系', tab: 'graph', ready: props.graph },
  { id: 'simulation', label: '政策推演', value: running.value ? '正在进行' : ['failed', 'interrupted', 'cancelled'].includes(props.workflowStatus) ? '查看运行记录' : ['completed', 'stopped'].includes(props.runStatus) ? '已有运行记录' : '讨论条件后启动', tab: 'simulation', ready: ['completed', 'stopped'].includes(props.runStatus) },
  { id: 'report', label: '报告与追问', value: props.report ? '已有完整报告' : props.workflowStage === 'report' && running.value ? '正在生成报告' : '推演后生成', tab: 'report', ready: props.report },
])
function navigate(step) { emit('navigate', { tab: step.tab, section: step.id }) }
</script>

<template>
  <section class="research-route" aria-label="研究路线">
    <div class="research-route-heading"><span class="eyebrow">本项研究</span><p>材料保留事实线索，知识支持解释，推演另存运行记录。</p></div>
    <div class="research-route-steps">
      <button v-for="(step, index) in steps" :key="step.id" :disabled="disabled" :class="{ ready: step.ready, current: activeTab === step.tab && step.id !== 'knowledge' }" @click="navigate(step)">
        <span class="route-number">{{ String(index + 1).padStart(2, '0') }}</span>
        <span><b>{{ step.label }}</b><small>{{ step.value }}</small></span><span class="route-go" aria-hidden="true">↗</span>
      </button>
    </div>
    <p class="research-route-note">案例分析与材料构图可分别开展。参考知识用于解释和设定；推演使用独立图谱，模拟结果保留其来源标记。</p>
  </section>
</template>
