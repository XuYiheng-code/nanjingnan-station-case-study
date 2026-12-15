<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import MarkdownText from './MarkdownText.vue'
import './policy-dialogue.css'
const props=defineProps({messages:{type:Array,default:()=>[]},workflows:{type:Array,default:()=>[]},active:Object,actors:{type:Array,default:()=>[]},busy:Boolean,publicCase:Boolean,error:String,connectionNote:String,projectName:String,availableReportId:String,currentSimulationId:String,draft:{type:String,default:''}})
const emit=defineEmits(['submit','select','cancel','resume','report','refresh','citation','update:draft'])
const message=computed({get:()=>props.draft,set:value=>emit('update:draft',value)}),rounds=ref(2),conversation=ref(null)
const terminal=['completed','failed','cancelled','interrupted']
const running=computed(()=>!props.publicCase&&props.active&&!props.active.legacy&&!terminal.includes(props.active.status))
const stateNames={queued:'等待开始',running:'推演中',cancelling:'正在停止',completed:'报告已完成',failed:'未完成',cancelled:'已停止',interrupted:'等待接续',created:'尚未运行',preparing:'准备中',ready:'已就绪',starting:'正在启动',stopping:'正在保存',stopped:'已停止'}
const stages=[{id:'prepare',name:'准备主体'},{id:'simulate',name:'多主体互动'},{id:'save',name:'整理演化图'},{id:'report',name:'生成报告'}]
const stageIndex=computed(()=>props.active?.stage==='completed'?4:stages.findIndex(s=>s.id===props.active?.stage))
const percentage=computed(()=>Number.isFinite(Number(props.active?.progress))?Math.max(0,Math.min(100,Number(props.active.progress))):null)
const activeScope=computed(()=>{const value=props.active;if(!value)return '';const count=Number(value.actual_actor_count ?? value.detail?.actual_actor_count ?? value.actor_count),totalRounds=Number(value.rounds);const parts=[];if(Number.isInteger(count)&&count>0)parts.push(count+' 个主体');if(Number.isInteger(totalRounds)&&totalRounds>0)parts.push(totalRounds+' 轮');return parts.length?(['queued','prepare'].includes(value.stage)?'推演设定':'本次推演')+' · '+parts.join(' · '):''})
function progressCount(value){if(value===null||value===undefined||!['number','string'].includes(typeof value)||(typeof value==='string'&&!/^\d+$/.test(value)))return null;const count=Number(value);return Number.isInteger(count)&&count>=0?count:null}
const detailProgress=computed(()=>{
 const active=props.active,detail=active?.detail
 if(!detail||typeof detail!=='object'||Array.isArray(detail))return null
 const rows=[],pair=(label,current,total,unit,totalLabel)=>{const value=progressCount(current),limit=progressCount(total);if(value!==null)rows.push({label,value:(limit!==null?value+' / '+limit:value)+' '+unit});else if(limit!==null)rows.push({label:totalLabel,value:limit+' '+unit})}
 if(active.stage==='prepare'){
  const names={reading:'读取行动主体',generating_profiles:'生成主体画像',generating_config:'生成互动配置'},item=typeof detail.item_name==='string'?detail.item_name:''
  const isProfiles=['reading','generating_profiles'].includes(detail.substage);pair(isProfiles?'主体进度':'步骤进度',detail.current,detail.total,isProfiles?'个':'步',isProfiles?'主体总数':'总步骤')
  return rows.length||names[detail.substage]||item?{heading:names[detail.substage] || '准备进度',rows,item}:null
 }
 if(active.stage==='save'){
  pair('活动已存储',detail.saved_actions,detail.expected_actions,'条','活动总数')
  pair('模拟资料已提炼',detail.processed_episodes,detail.total_episodes,'段','模拟资料总数')
  for(const [key,label,unit] of [['pending_episodes','待提炼资料','段'],['pending_batches','待处理批次','批']]){const value=progressCount(detail[key]);if(value!==null)rows.push({label,value:value+' '+unit})}
  return rows.length||detail.substage==='extracting_memory'?{heading:'保存与图谱提炼',rows,note:'活动存储保留原始记录；图谱提炼从资料中提取实体与关系。'}:null
 }
 return null
})
const sortedHistory=computed(()=>[...props.workflows].sort((a,b)=>(b.created_at || '').localeCompare(a.created_at || '')))
const examples=['如果建立统一的信息共享机制，各方的协同行为会怎样变化？','比较维持现状与改变协调规则的可能结果，并说明分歧。','在现有材料基础上，识别政策执行中的关键风险与改进路径。']
function submit(launch){if(!message.value.trim()||props.busy||running.value)return;emit('submit',{message:message.value.trim(),launch,rounds:Number(rounds.value)})}
function stateLabel(value){return value?.legacy&&value.status==='completed'&&!value.report_id?'推演已完成':(stateNames[value?.status] || value?.status)}
function hasReport(value){return !!value?.report_id || (!value?.legacy&&value?.status==='completed'&&!!value?.simulation_id)}
function canReadReport(value){return !props.publicCase || value?.report_id===props.availableReportId || value?.simulation_id===props.currentSimulationId}
function content(value){if(typeof value==='string')return value;if(!value)return '';return value.content || value.response || value.text || value.message || JSON.stringify(value)}
function sources(item){return (item.citations || item.sources || []).filter(source=>source && typeof source==='object')}
function actorType(value){return typeof value==='string'?value:(value?.name || value?.label || '')}
const beijingDate=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
function date(value){if(!value)return '—';const timestamp=new Date(value);return Number.isNaN(timestamp.getTime())?'—':beijingDate.format(timestamp).replace(/\//g,'-')}
function workflowName(w){return w.launch_message || w.title || w.instruction || '政策推演'}
watch(()=>props.messages.length,async()=>{await nextTick();if(conversation.value)conversation.value.scrollTop=conversation.value.scrollHeight})
</script>
<template>
<section class="policy-dialogue" aria-label="政策推演对话">
 <div class="policy-intro"><div><span class="eyebrow">政策推演</span><h2>从一个问题，推演可能的变化。</h2><p>{{ publicCase?'沿用公开案例的材料与图谱，推演结果保存到我的研究。':'描述情境与政策变化，也可以先讨论条件，再开始推演。' }}</p></div><span v-if="actors.length" class="policy-actor-count">{{ actors.length }} 个可用主体</span></div>
 <div class="policy-layout">
  <div class="policy-conversation">
   <div v-if="messages.length" ref="conversation" class="policy-messages" role="log" aria-label="政策研究对话"><article v-for="(item,i) in messages" :key="item.id || i" :class="item.role"><div class="policy-message-head"><span>{{ item.role==='user'?'我':'研究助手' }}</span><time v-if="item.created_at" :datetime="item.created_at" title="北京时间（UTC+8）">{{ date(item.created_at) }}</time></div><MarkdownText :text="content(item.content || item.message || item.response)"/><div v-if="sources(item).length" class="citations"><button v-for="(source,j) in sources(item)" :key="source.id || j" @click="emit('citation',source)">{{ source.title || source.locator || '原文来源' }} ↗</button></div></article></div>
   <div v-else class="policy-welcome"><span class="policy-welcome-line"></span><h3>想探索哪一项政策变化？</h3><p>说清改变什么、保留什么条件，以及希望观察的结果。工作台将组织材料中的行动主体，运行推演并形成报告。</p><div class="policy-examples"><button v-for="example in examples" :key="example" @click="message=example" :disabled="busy || running">{{ example }} <span aria-hidden="true">↗</span></button></div></div>
   <form class="policy-composer" @submit.prevent="submit(true)"><label class="sr-only" for="policy-instruction">政策推演要求</label><textarea id="policy-instruction" v-model="message" maxlength="4000" rows="4" :disabled="busy || running" placeholder="例如：在现有案例基础上，建立统一信息共享机制，推演各方的反应与协作变化……"></textarea><div class="policy-composer-bottom"><label>互动轮次<select v-model.number="rounds" :disabled="busy || running"><option :value="2">2 轮</option><option :value="3">3 轮</option><option :value="5">5 轮</option><option :value="10">10 轮</option><option :value="20">20 轮</option><option :value="30">30 轮</option><option :value="40">40 轮</option></select></label><div class="policy-submit-actions"><button type="button" class="outline" :disabled="busy || running || !message.trim()" @click="submit(false)">先讨论设定</button><button class="primary" :disabled="busy || running || !message.trim()">{{ busy?'正在提交…':'启动政策推演' }} <span aria-hidden="true">↗</span></button></div></div><p class="policy-composer-note">{{ running?'当前推演正在服务端进行，可离开页面，稍后从历史记录接续。':'推演使用本项目材料、参考知识与图谱，结果保留完整过程。' }}</p></form>
   <p v-if="error" class="inline-error policy-inline-error" role="alert">{{ error }}</p>
  </div>
  <aside class="policy-process" aria-label="当前推演任务"><div class="policy-process-heading"><span class="eyebrow">研究进程</span><span v-if="active" class="badge" :class="{'is-completed':active.status==='completed'}">{{ stateLabel(active) }}</span></div><h3>{{ active?workflowName(active):'一项完整的推演' }}</h3><p v-if="activeScope" class="policy-process-detail policy-run-scope">{{ activeScope }}</p><ol class="policy-stages"><li v-for="(step,i) in stages" :key="step.id" :class="{done:stageIndex>i,current:stageIndex===i}"><span class="policy-stage-number">{{ stageIndex>i?'✓':String(i+1).padStart(2,'0') }}</span><div><b>{{ step.name }}</b><small>{{ ['根据材料生成角色与初始条件','在两种讨论环境中观察行动','保留原始关系与模拟新增关系','结合运行记录解释结果'][i] }}</small></div></li></ol><template v-if="active"><progress v-if="percentage!==null" :value="percentage" max="100" aria-label="政策推演进度"></progress><p class="policy-process-detail">{{ active.message || active.status_message || (percentage!==null?percentage+'% · '+stateLabel(active):'读取任务状态') }}</p><section v-if="detailProgress" class="policy-stage-detail" role="status" aria-live="polite" aria-atomic="true" aria-label="当前阶段细分进度"><h4>{{ detailProgress.heading }}</h4><dl v-if="detailProgress.rows.length"><template v-for="row in detailProgress.rows" :key="row.label"><dt>{{ row.label }}</dt><dd>{{ row.value }}</dd></template></dl><p v-if="detailProgress.item" class="policy-progress-item">{{ detailProgress.item }}</p><p v-if="detailProgress.note" class="policy-progress-note">{{ detailProgress.note }}</p></section><p v-if="active.error" class="inline-error">{{ content(active.error) }}</p><p v-if="connectionNote" class="policy-connection" role="status">{{ connectionNote }}</p><button v-if="hasReport(active) && canReadReport(active)" class="primary full" aria-label="打开研究报告" @click="emit('report',active)">打开研究报告 ↗</button><div v-if="running" class="policy-task-actions"><button class="text-button" @click="emit('refresh')" :disabled="busy">刷新状态</button><button class="text-button" @click="emit('cancel',active)" :disabled="busy || active.status==='cancelling'">停止当前推演</button></div><div v-if="!publicCase && !active.legacy && ['interrupted','failed'].includes(active.status)" class="policy-task-actions"><button class="outline" @click="emit('resume',{workflow:active,retry:false})" :disabled="busy">接续已有任务</button><button class="text-button" @click="emit('resume',{workflow:active,retry:true})" :disabled="busy">重新执行未完成阶段</button></div></template><p v-else class="policy-idle-note">启动后，每个阶段的状态都会保存在研究记录中。</p><details v-if="actors.length" class="policy-actors"><summary>查看材料中的行动主体 <span>{{ actors.length }}</span></summary><ul><li v-for="(actor,i) in actors" :key="actor.uuid || i">{{ actor.name }}<small>{{ actorType(actor.type) }}</small></li></ul></details></aside>
 </div>
 <section class="policy-history"><div class="subheading"><h3>推演历史</h3><button class="text-button" @click="emit('refresh')" :disabled="busy">刷新记录 ↻</button></div><div v-if="sortedHistory.length" class="policy-history-list"><article v-for="item in sortedHistory" :key="item.id" :class="{selected:active?.id===item.id}"><button class="policy-history-main" @click="emit('select',item)"><span class="policy-history-mark"></span><div><h4>{{ workflowName(item) }}</h4><p><time :datetime="item.created_at" title="北京时间（UTC+8）">{{ date(item.created_at) }}</time> <span>·</span> {{ item.rounds?item.rounds+' 轮':'轮次未记录' }}<span v-if="item.legacy"> · 既有推演</span> <span v-if="item.actor_count">· {{ item.actor_count }} 个主体</span></p></div><span class="badge">{{ stateLabel(item) }}</span></button><button v-if="hasReport(item) && canReadReport(item)" class="policy-history-report text-button" @click="emit('report',item)">查看报告 ↗</button></article></div><div v-else class="policy-history-empty">{{ publicCase?'开始推演后，历史工作会保存到我的研究。':'还没有推演记录。每次运行都会保留要求、设定与报告。' }}</div></section>
</section>
</template>
