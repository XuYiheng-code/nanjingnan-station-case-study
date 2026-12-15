<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { api, setCsrf, poll, download } from './workbench/api'
import MarkdownText from './workbench/MarkdownText.vue'
import GraphView from './workbench/GraphView.vue'
import PolicyDialogue from './workbench/PolicyDialogue.vue'
import ResearchRoute from './workbench/ResearchRoute.vue'
import { buildKnowledgeGraph } from './workbench/knowledge-graph'

let workspaceId = ''
const authenticated = ref(false), page = ref('home'), selected = ref(null), publicView = ref(false), tab = ref('materials')
const projects = ref([]), demos = ref([]), library = ref([]), graph = ref(null), simulation = ref(null), profiles = ref([]), config = ref(null), actions = ref([]), run = ref(null), report = ref(null), experiment = ref(null), envAlive = ref(false)
const runGraph = ref(null), graphScope = ref('source')
const projectReferenceMaps = ref([]), projectReferenceKnowledge = ref([]), projectKnowledgeRevision = ref(0), projectKnowledgeIds = ref([]), referenceContextReady = ref(false)
const policyMessages=ref([]), policyWorkflows=ref([]), policyWorkflow=ref(null), policyActorRecords=ref([]), policyConnection=ref(''), policyDraft=ref(''), forking=ref(false)
const policyTerminal=['completed','failed','cancelled','interrupted']
const policyRunning=computed(()=>!publicView.value&&!!policyWorkflow.value&&!policyWorkflow.value.legacy&&!policyTerminal.includes(policyWorkflow.value.status))
const policyActors=computed(()=>policyActorRecords.value.length?policyActorRecords.value:(graph.value?.nodes || []).filter(n=>n.attributes?.is_actor===true || (n.attributes?.is_actor!==false && actorTypeNames.value.some(t=>n.labels?.includes(t.name)))).map(n=>({uuid:n.uuid,name:n.name,type:n.labels?.find(t=>actorTypeNames.value.some(a=>a.name===t)) || ''})))
const projectKnowledgeGraph = computed(() => selectedKnowledge.value.length ? buildKnowledgeGraph(selectedKnowledge.value, projectReferenceMaps.value) : null)
const visibleGraph = computed(() => graphScope.value === 'knowledge' ? projectKnowledgeGraph.value : graphScope.value === 'run' ? runGraph.value : graph.value)
const graphPerspectives = computed(() => [
 { id:'source',label:'材料关系图',description:'材料中的组织、设施、规则及其关联。',graph:graph.value,note:graph.value ? graphSize(graph.value) : '识别主体与关系后构建' },
 { id:'knowledge',label:'参考知识图',description:'所选文献、政策与方法的概念及出处。',graph:projectKnowledgeGraph.value,note:selectedKnowledge.value.length ? `${selectedKnowledge.value.length} 条参考 · ${graphSize(projectKnowledgeGraph.value)}` : '先为本项目选择参考知识' },
 { id:'run',label:'推演关系图',description:'本次运行保留的材料关系与模拟新增关系。',graph:runGraph.value,note:runGraph.value ? graphSize(runGraph.value) : '独立推演后可查看' },
])
const graphPurpose = computed(() => ({source:'材料关系图保留来源主张。选择对象核对原文，也可将线索带入案例提问或推演设定。',knowledge:'参考知识图呈现文献观点和所选知识条目，用于机制解释与假设设计。文献概念不是案例事实，也不会自动成为行动主体。',run:'推演关系图属于当前运行。新增关系明确标为模拟产物，不能据此改写材料事实或认定现实效果。'}[graphScope.value]))
const loading = ref(true), error = ref(''), notice = ref(''), busy = ref(false), task = ref(null)
const newOpen = ref(false), citation = ref(null)
const interviews = ref([]), knowledgeQuestions = ref([]), caseQuestions = ref([]), knowledgeQuestion = ref(''), caseQuestion = ref('')
const ontologyText = ref(''), configText = ref(''), entityTypes = ref([]), rounds = ref(2), actorId = ref(0), interviewText = ref(''), interviewAnswer = ref(''), chatText = ref(''), chats = ref([]), actionFilter = ref('all')
const draft = reactive({ name:'', question:'', mode:'analysis', libraryIds:[], files:[] })
const plan = reactive({ intervention:'', assumptions:'', outcomes:'' })
const importedKnowledge = ref(null), knowledgeMaps = ref([]), knowledgeMapId = ref('')
const knowledgeMap = computed(()=>knowledgeMaps.value.find(m=>m.id===knowledgeMapId.value) || importedKnowledge.value?.map)
const knowledgeGraph = computed(()=>{ const map=knowledgeMap.value;if(!map)return null;const sources=new Set((map.sources || []).map(source=>source.id));const entries=(library.value.length ? library.value : importedKnowledge.value?.entries || []).filter(entry=>sources.has(entry.source_id));return buildKnowledgeGraph(entries,[map]) })
const knowledgeImport = reactive({name:'',kind:'theory',source_url:'',files:[]})
const knowledgeDraft = reactive({ title:'',kind:'theory',source_url:'',content:'' })
const tabs = [{ id:'materials',label:'材料与知识' },{ id:'analysis',label:'案例分析' },{ id:'graph',label:'知识图谱' },{ id:'simulation',label:'政策推演' },{ id:'report',label:'报告与追问' }]
const kinds = { theory:'理论',policy:'政策文件',comparative_case:'比较案例',method:'研究方法' }
const statuses = { created:'待准备',preparing:'准备中',ready:'已就绪',running:'运行中',completed:'已完成',failed:'未完成',stopped:'已停止',stopping:'正在保存推演',starting:'正在启动',idle:'未运行',paused:'已暂停',graph_completed:'图谱已完成',ontology_generated:'本体已生成',pending:'待处理',uploaded:'资料已导入' }
const publicKnowledge = ref([])
const projectKnowledge = computed(() => publicView.value ? publicKnowledge.value : [...new Map([...library.value, ...projectReferenceKnowledge.value].map(item=>[item.id,item])).values()])
const roundsCompleted = computed(() => !!run.value?.twitter_completed && !!run.value?.reddit_completed)
const canInterview = computed(() => envAlive.value && roundsCompleted.value)
const workspace = computed(() => selected.value?.workspace || {})
const analysis = computed(() => workspace.value.analysis)
const selectedKnowledge = computed(() => projectKnowledge.value.filter(k => workspace.value.library_ids?.includes(k.id)))
const usableKnowledge = computed(() => library.value.filter(k => ['source_summary','user_provided','owner_checked','platform_method_note'].includes(k.review_status)))
const knowledgeSelectionChanged = computed(() => JSON.stringify([...projectKnowledgeIds.value].sort()) !== JSON.stringify([...(workspace.value.library_ids || [])].sort()))
const analysisKnowledgeChanged = computed(() => !!analysis.value && JSON.stringify([...(analysis.value.library_ids || [])].sort()) !== JSON.stringify([...(workspace.value.library_ids || [])].sort()))
const activeTypeNames = computed(() => selected.value?.ontology?.entity_types || [])
const actorTypeNames = computed(() => activeTypeNames.value.filter(type => type.is_actor === true))
const filteredActions = computed(() => actions.value.filter(a => actionFilter.value === 'all' || a.platform === actionFilter.value))
const canGenerateReport = computed(() => ['completed','stopped'].includes(run.value?.runner_status) || simulation.value?.status === 'completed')
const simulationIds = computed(() => workspace.value.simulation_ids || [])
const stage = computed(() => report.value?.status === 'completed' ? '报告已完成' : run.value?.runner_status === 'completed' ? '推演已完成' : graph.value ? '图谱已构建' : selected.value?.ontology ? '本体已生成' : '资料已导入')
const facts = [{ key:'findings',title:'材料中的发现',note:'材料主张与可核对线索' },{ key:'mechanisms',title:'机制解释',note:'用参考知识理解主体与制度' },{ key:'gaps',title:'信息缺口',note:'尚需补充或核实的内容' },{ key:'hypotheses',title:'待检验假设',note:'后续推演可以检验的条件' }]
const sourceUrl = import.meta.env.BASE_URL + 'api/workbench/source'
watch([page,loading,()=>selected.value?.project_id,publicView,tab,()=>policyId(policyWorkflow.value)],()=>{
 if(loading.value)return
 const url=new URL(window.location.href);['case','project','view','workflow'].forEach(key=>url.searchParams.delete(key))
 if(page.value==='project' && selected.value){url.searchParams.set(publicView.value?'case':'project',selected.value.project_id);url.searchParams.set('view',tab.value);if(!publicView.value && policyId(policyWorkflow.value))url.searchParams.set('workflow',policyId(policyWorkflow.value))}
 window.history.replaceState(null,'',url)
})
let previousFocus
watch([newOpen,citation], async ([created,ref]) => {
  if(created || ref){ previousFocus=document.activeElement;await nextTick();(document.querySelector('.modal input') || document.querySelector('.modal button, .modal a'))?.focus() }
  else previousFocus?.focus?.()
})
let refreshTimer, graphReadAt = 0, projectGeneration=0, policyReading=false, policyReadAt=0, pendingPolicyRequest=null
const pendingForkRequests=new Map()
const reportRequestCache=new Map()
async function refreshRunGraphDuringTask(id) {
  if(simulation.value?.simulation_id!==id || !simulation.value.graph_id || Date.now()-graphReadAt<30000)return
  graphReadAt=Date.now();const graphId=simulation.value.graph_id
  try {const value=await api('graph/data/'+graphId);if(simulation.value?.simulation_id===id)runGraph.value=value}catch{}
}
function projectName(value) { return String(typeof value==='string'?value:(value?.name || '')).replace(/[（(]资料整理稿[）)]/g,'').trim() }
function fullProjectQuestion(value) { return value?.workspace?.question || value?.simulation_requirement || '' }
function projectQuestion(value) { const text=fullProjectQuestion(value);return text.length>160 ? text.slice(0,160)+'…' : text }
function graphSize(value) { return `${value?.nodes?.length ?? value?.node_count ?? 0} 节点 · ${value?.edges?.length ?? value?.edge_count ?? 0} 关系` }
function policyId(value) { return value?.id || value?.workflow_id }
function shortId(id) { return id?.slice(-6).toUpperCase() || '—' }
function date(value) { return value ? value.slice(0,10) : '—' }
function status(value) { return statuses[value] || value || '待开始' }
function labelForRef(id) { return projectKnowledge.value.find(k => k.id === id)?.title || (id.startsWith('K') ? '参考知识 · '+id : '原文 · '+shortId(id)) }
function showRef(id) {
  const knowledge = projectKnowledge.value.find(k => k.id === id)
  const chunk = workspace.value.chunks?.find(c => c.id === id) || analysis.value?.source_chunks?.find(c => c.id === id)
  if (knowledge) citation.value = { title:knowledge.title,text:typeof knowledge.source_quote==='object' ? (knowledge.source_quote?.text || knowledge.source_quote?.quote || knowledge.content) : (knowledge.source_quote || knowledge.content),source:knowledge.source_url,locator:knowledge.source_locator || knowledge.source_quote?.locator || knowledge.locator || knowledge.source_filename,kind:kinds[knowledge.kind],id }
  else if (chunk) citation.value = { title:workspace.value.sources?.find(s => s.id === chunk.source_id)?.filename || '案例原文',text:chunk.text,locator:chunk.locator,kind:'案例材料',id }
  else citation.value = { title:'参考编号',text:'此条参考的正文未包含在公开展示中。研究者可在研究空间查看来源。',id }
}
async function perform(label, fn) {
  if (busy.value) return
  error.value = ''; notice.value = ''; busy.value = true; task.value = { label,progress:/回答|追问/.test(label)?undefined:0,message:/回答|追问/.test(label)?'模型正在结合资料整理回答，可能需要数分钟。请保持此页面打开。':'请求已发送，等待服务返回。' }
  try { await fn() } catch (e) { error.value = e.message } finally { busy.value = false; task.value = null }
}
function progress(value) { const draining=value.runner_status==='stopping';task.value = { ...task.value,progress:draining?undefined:Math.max(0,Math.min(100,value.progress_percent ?? value.progress ?? task.value?.progress ?? 0)),message:draining?'互动已结束，模型正在整理推演记忆与图谱，完成后可生成报告。':value.message || value.status_message || status(value.status || value.runner_status) } }
async function initial() {
  try {
    const [session, published] = await Promise.all([api('workbench/session'),api('workbench/public')])
    setCsrf(session.csrf_token); workspaceId=session.workspace_id || ''; authenticated.value = session.authenticated; demos.value = published.projects || []
    const query = new URLSearchParams(window.location.search)
    const shared = demos.value.find(item => item.project.project_id === query.get('case'))
    if (authenticated.value){ await loadWorkspace();if(session.access_mode==='open')page.value='workspace';const pending=readKnowledgeTask();if(pending && !shared){page.value='library';void perform('接续文献知识提取',()=>finishKnowledgeTask(pending))} }
    const owned=projects.value.find(item=>item.project_id===query.get('project'))
    if(shared){await openProject(shared.project,shared);if(tabs.some(item=>item.id===query.get('view')))tab.value=query.get('view')}
    else if(owned){await openProject(owned);if(query.get('workflow')){await loadPolicyHistory(query.get('workflow'));if(policyWorkflow.value?.simulation_id && simulation.value?.simulation_id!==policyWorkflow.value.simulation_id)await loadSimulation(policyWorkflow.value.simulation_id)}if(tabs.some(item=>item.id===query.get('view')))tab.value=query.get('view')}
  } catch(e) { error.value=e.message } finally { loading.value=false }
}
async function loadWorkspace() { const result = await Promise.all([api('workbench/projects'),api('workbench/library')]); projects.value=result[0];library.value=result[1];try{knowledgeMaps.value=(await api('workbench/library/maps')).sort((a,b)=>(b.created_at || '').localeCompare(a.created_at || ''));if(!knowledgeMapId.value && knowledgeMaps.value.length)knowledgeMapId.value=knowledgeMaps.value[0].id}catch{} }
async function enterWorkspace() {
 if(busy.value || forking.value)return
 await perform('打开研究空间',async()=>{const session=await api('workbench/session');setCsrf(session.csrf_token);authenticated.value=session.authenticated;await loadWorkspace();page.value='workspace';selected.value=null})
}
function resetProjectState() { policyDraft.value='';policyMessages.value=[];policyWorkflows.value=[];policyWorkflow.value=null;policyActorRecords.value=[];policyConnection.value='';pendingPolicyRequest=null;graph.value=null;runGraph.value=null;graphScope.value='source';projectReferenceMaps.value=[];projectReferenceKnowledge.value=[];projectKnowledgeRevision.value=0;projectKnowledgeIds.value=[];referenceContextReady.value=false;simulation.value=null;profiles.value=[];config.value=null;actions.value=[];run.value=null;report.value=null;experiment.value=null;envAlive.value=false;publicKnowledge.value=[];entityTypes.value=[];interviewAnswer.value='';chatText.value='';chats.value=[];interviews.value=[];caseQuestions.value=[];caseQuestion.value='' }
async function openProject(project, snapshot) {
  const generation=++projectGeneration
  error.value='';notice.value='';resetProjectState();publicView.value=!!snapshot;page.value='project';tab.value='materials'
  if(snapshot){ selected.value={...snapshot.project,workspace:snapshot.workspace};graph.value=snapshot.graph;runGraph.value=snapshot.run_graph || null;simulation.value=snapshot.simulation;profiles.value=snapshot.profiles || [];actions.value=snapshot.actions || [];report.value=snapshot.report;run.value=snapshot.run || null;experiment.value=snapshot.experiment || null;config.value=snapshot.config || null;publicKnowledge.value=snapshot.reference_knowledge || [];projectReferenceMaps.value=snapshot.reference_knowledge_maps || [];projectKnowledgeIds.value=[...(snapshot.workspace?.library_ids || [])];referenceContextReady.value=true;interviews.value=snapshot.interviews || [];policyMessages.value=snapshot.policy_dialogue?.messages || [];policyWorkflows.value=[...(snapshot.policy_dialogue?.workflows || []),...(snapshot.policy_dialogue?.legacy_runs || [])];policyWorkflow.value=policyWorkflows.value.at(-1) || null;return }
  try { const value=await api('workbench/projects/'+project.project_id);if(generation!==projectGeneration)return;selected.value=value;ontologyText.value=JSON.stringify(value.ontology || {},null,2);projectKnowledgeIds.value=[...(workspace.value.library_ids || [])];await loadProjectKnowledge();if(generation!==projectGeneration)return;if(value.graph_id){const result=await api('graph/data/'+value.graph_id);if(generation!==projectGeneration)return;graph.value=result}if(simulationIds.value.length)await loadSimulation(simulationIds.value.at(-1));if(generation===projectGeneration)await loadPolicyHistory() }catch(e){if(generation===projectGeneration)error.value=e.message}
}
async function loadProjectKnowledge() {
 if(!selected.value || publicView.value)return
 const id=selected.value.project_id,generation=projectGeneration
 try{const result=await api(`workbench/projects/${id}/knowledge`);if(id!==selected.value?.project_id || generation!==projectGeneration || publicView.value)return;projectReferenceKnowledge.value=result.entries || [];projectReferenceMaps.value=result.maps || [];projectKnowledgeRevision.value=result.revision ?? 0;projectKnowledgeIds.value=[...(workspace.value.library_ids || [])];referenceContextReady.value=true}catch(e){if(id===selected.value?.project_id&&generation===projectGeneration){referenceContextReady.value=false;notice.value='项目参考知识暂未读取完整，可刷新后再调整。'}}
}
async function saveProjectKnowledge() {
 if(!selected.value || publicView.value || !referenceContextReady.value)return
 const id=selected.value.project_id,generation=projectGeneration,ids=[...projectKnowledgeIds.value]
 await perform('保存本项目参考知识',async()=>{await api(`workbench/projects/${id}/knowledge`,{library_ids:ids,expected_revision:projectKnowledgeRevision.value},'PUT');if(id!==selected.value?.project_id||generation!==projectGeneration)return;await refreshProject();await loadProjectKnowledge();notice.value='参考知识已更新，用于后续分析和新推演；已有运行保留原知识版本。'})
}
async function navigateResearch(value) {
 tab.value=value.tab
 if(value.section==='graph')graphScope.value='source'
 await nextTick()
 if(value.section==='knowledge')document.getElementById('project-reference-knowledge')?.scrollIntoView({block:'start',behavior:'smooth'})
}
async function useGraphForResearch(value) {
 if(publicView.value || busy.value || policyRunning.value)return
 const kind={case_material:'source',reference_knowledge:'knowledge',simulation:'run'}[value.scope] || value.scope
 const scope={source:'材料图谱中的线索（模型整理，仍需回查原文）',knowledge:'参考知识中的观点（不代表案例事实）',run:'既有推演中的记录（不代表现实已发生）'}[kind] || '图谱线索'
 const evidence=value.source_quote ? `\n可核对的原文片段：${String(value.source_quote).slice(0,240)}${value.source_locator?`\n原文定位：${value.source_locator}`:''}` : '\n该对象的摘要不作为逐字原话，需回查材料。'
 const topic=`${scope}：${value.name || '当前关系'}。${value.summary ? '\n条目或图谱摘要（不是逐字原话）：'+String(value.summary).slice(0,400) : ''}${evidence}`
 if(value.intent==='analysis'){
  const text=`${topic}\n请结合本项目材料与参考知识，分析其含义、适用条件和证据缺口，区分材料主张、理论解释与模拟观察。`
  if((caseQuestion.value?caseQuestion.value+'\n\n':'').length+text.length>3000){error.value='案例问题已接近长度上限，请整理后再带入线索。';return}
  caseQuestion.value=(caseQuestion.value?caseQuestion.value+'\n\n':'')+text;tab.value='materials';await nextTick();document.getElementById('case-question')?.focus()
 }else{
  const text=`${topic}\n围绕这一线索讨论可改变的协同条件、主体回应和可能路径；未知权限不补写，尚未检验的解释保留为假设。`
  if((policyDraft.value?policyDraft.value+'\n\n':'').length+text.length>3000){error.value='推演设定已接近长度上限，请整理后再带入线索。';return}
  policyDraft.value=(policyDraft.value?policyDraft.value+'\n\n':'')+text;await goToPolicy()
 }
 notice.value='已将图谱线索带入输入框，请编辑后再提交。'
}
async function refreshProject() {
  if(publicView.value || !selected.value)return
  selected.value=await api('workbench/projects/'+selected.value.project_id)
  ontologyText.value=JSON.stringify(selected.value.ontology || {},null,2)
  if(selected.value.graph_id) graph.value=await api('graph/data/'+selected.value.graph_id)
  await loadWorkspace()
}
async function refreshGraph() {
  await perform('刷新图谱', async () => {
    if(publicView.value) {
      demos.value=(await api('workbench/public')).projects || []
      const snapshot=demos.value.find(s=>s.project.project_id===selected.value.project_id)
      if(!snapshot)throw new Error('此公开成果已撤下。')
      graph.value=snapshot.graph;runGraph.value=snapshot.run_graph || null
      publicKnowledge.value=snapshot.reference_knowledge || [];projectReferenceMaps.value=snapshot.reference_knowledge_maps || [];selected.value={...snapshot.project,workspace:snapshot.workspace}
    } else {
      await refreshProject()
      if(simulation.value?.graph_id)runGraph.value=await api('graph/data/'+simulation.value.graph_id)
    }
  })
}
function changeFiles(event) { draft.files=Array.from(event.target.files) }
async function createProject() {
  await perform('登记研究材料', async () => {
    if(!draft.files.length)throw new Error('请先选择至少一份材料。')
    const data=new FormData();data.set('name',draft.name);data.set('question',draft.question);data.set('mode',draft.mode);data.set('library_ids',JSON.stringify(draft.libraryIds));draft.files.forEach(f=>data.append('files',f))
    const project=await api('workbench/projects',data);newOpen.value=false;await loadWorkspace();await openProject(project);draft.name='';draft.question='';draft.files=[];draft.libraryIds=[]
  })
}
async function runAnalysis() { await perform('分析案例材料',async()=>{const value=await api(`workbench/projects/${selected.value.project_id}/analysis`,{});await poll('workbench/tasks/'+value.id,undefined,progress);await refreshProject();tab.value='analysis'}) }
async function generateOntology() { await perform('识别主体与关系',async()=>{const value=await api(`workbench/projects/${selected.value.project_id}/ontology`,{});await poll('workbench/tasks/'+value.id,undefined,progress);await refreshProject()}) }
async function saveOntology() { await perform('确认本体',async()=>{let data;try{data=JSON.parse(ontologyText.value)}catch{throw new Error('本体不是有效 JSON，请核对括号和引号。')}await api(`workbench/projects/${selected.value.project_id}/ontology`,data,'PUT');await refreshProject();notice.value='本体已保存。可以继续构建图谱。'}) }
async function buildGraph() { await perform('构建材料图谱',async()=>{const value=await api('graph/build',{project_id:selected.value.project_id,graph_name:selected.value.name,chunk_size:1400,chunk_overlap:100});await poll('graph/task/'+value.task_id,undefined,progress);await refreshProject()}) }
async function reviewSources() { await perform('核对资料',async()=>{await api(`workbench/projects/${selected.value.project_id}/review`,{source_ids:workspace.value.sources.map(s=>s.id),note:'研究者在工作台确认已核对导入材料。'});await refreshProject();notice.value='已记录研究者的材料核对确认。'}) }
async function loadSimulation(id) {
  const projectId=selected.value?.project_id,generation=projectGeneration
  const loaded=await api('simulation/'+id);if(projectId!==selected.value?.project_id || generation!==projectGeneration)return
  simulation.value=loaded
  const result=await Promise.allSettled([api(`simulation/${id}/profiles?platform=reddit`),api(`simulation/${id}/config`),api(`simulation/${id}/run-status`),api(`simulation/${id}/actions?limit=200`),api('report/by-simulation/'+id),api(`workbench/simulations/${id}/experiment`),api('simulation/env-status',{simulation_id:id}),api('simulation/interview/history',{simulation_id:id,limit:100})])
  if(projectId!==selected.value?.project_id || generation!==projectGeneration || simulation.value?.simulation_id!==id)return
  const get=index=>result[index].status==='fulfilled'?result[index].value:null
  profiles.value=get(0)?.profiles || [];config.value=get(1);configText.value=JSON.stringify(config.value || {},null,2);run.value=get(2);actions.value=get(3)?.actions || [];report.value=get(4);experiment.value=get(5);envAlive.value=get(6)?.env_alive || false;interviews.value=get(7)?.history || []
  const loadedGraph=simulation.value.graph_id ? await api('graph/data/'+simulation.value.graph_id) : null
  if(projectId!==selected.value?.project_id || generation!==projectGeneration || simulation.value?.simulation_id!==id)return
  runGraph.value=loadedGraph
  if(!publicView.value)await loadReportConversation(id)
}
async function createSimulation() { await perform('登记推演实验',async()=>{const value=await api('workbench/simulations',{project_id:selected.value.project_id,...plan});await refreshProject();await loadSimulation(value.simulation_id);notice.value='实验已登记，请选择作为行动主体的类型。'}) }
async function prepareSimulation() { await perform('准备主体与环境',async()=>{if(!entityTypes.value.length)throw new Error('请至少选择一种可行动的主体类型。');const started=await api('simulation/prepare',{simulation_id:simulation.value.simulation_id,entity_types:entityTypes.value,parallel_profile_count:2});await poll('simulation/prepare/status',{simulation_id:simulation.value.simulation_id,task_id:started.task_id},progress);await loadSimulation(simulation.value.simulation_id);notice.value='主体与环境已准备。请核对配置后开始推演。'}) }
async function saveConfig() { await perform('保存推演配置',async()=>{let data;try{data=JSON.parse(configText.value)}catch{throw new Error('配置不是有效 JSON。')}await api(`workbench/simulations/${simulation.value.simulation_id}/config`,data,'PUT');await loadSimulation(simulation.value.simulation_id);notice.value='研究者修改的配置已保存。'}) }
async function startSimulation() { await perform('执行多主体推演',async()=>{const id=simulation.value.simulation_id;await api('simulation/start',{simulation_id:id,platform:'parallel',max_rounds:Number(rounds.value),enable_graph_memory_update:true});await poll('simulation/'+id+'/run-status',undefined,async value=>{progress(value);if(simulation.value?.simulation_id===id){run.value=value;try{actions.value=(await api('simulation/'+id+'/actions?limit=200')).actions || []}catch{}await refreshRunGraphDuringTask(id)}},{field:'runner_status',finishedPredicate:v=>['completed','stopped'].includes(v.runner_status) || (v.twitter_completed && v.reddit_completed)});await loadSimulation(id);notice.value=run.value?.runner_status==='stopped'?'运行已停止，记录已保留，可以生成研究报告。':'互动轮次已完成。可先采访主体，再结束访谈并保存推演以生成报告。'}) }
async function stopSimulation() {try{await api('simulation/stop',{simulation_id:simulation.value.simulation_id});notice.value='已请求停止，正在保存运行记录。'}catch(e){error.value=e.message} }
async function closeEnvironment() { await perform('保存推演并结束访谈',async()=>{const id=simulation.value.simulation_id;await api('simulation/close-env',{simulation_id:id});await poll('simulation/'+id+'/run-status',undefined,async value=>{if(simulation.value?.simulation_id===id)run.value=value;progress(value);await refreshRunGraphDuringTask(id)},{field:'runner_status',finished:['completed'],timeout:3900000});await loadSimulation(id);notice.value='推演已保存，访谈环境已关闭。可以生成研究报告。'}) }
async function generateReport() { await perform('撰写研究报告',async()=>{const id=simulation.value.simulation_id;const value=await api('report/generate',{simulation_id:id,force_regenerate:!!report.value});if(value.task_id)await poll('report/generate/status',{task_id:value.task_id},progress,{timeout:3900000});await loadSimulation(id);notice.value='报告已生成，结论请结合条件和原文核对。'}) }
async function interview() { await perform('等待模拟主体回答',async()=>{const value=await api('simulation/interview',{simulation_id:simulation.value.simulation_id,agent_id:Number(actorId.value),prompt:interviewText.value,platform:'reddit',timeout:480});interviewAnswer.value=value.result?.response || value.response || JSON.stringify(value.result,null,2);try{interviews.value=(await api('simulation/interview/history',{simulation_id:simulation.value.simulation_id,limit:100})).history || []}catch{}}) }
function reportRequests(key){if(reportRequestCache.has(key))return reportRequestCache.get(key);let records=[];try{const saved=JSON.parse(localStorage.getItem(key) || '[]');if(Array.isArray(saved))records=saved.filter(r=>typeof r?.message==='string'&&typeof r?.request_id==='string')}catch{}reportRequestCache.set(key,records);return records}
function saveReportRequests(key,records){reportRequestCache.set(key,records);try{if(records.length)localStorage.setItem(key,JSON.stringify(records));else localStorage.removeItem(key)}catch{}}
function answeredReportRequest(messages,request){return Array.isArray(messages)&&messages.some(m=>m.role==='user'&&m.request_id===request.request_id&&m.content===request.message)&&messages.some(m=>m.role==='assistant'&&m.request_id===request.request_id&&typeof m.content==='string'&&m.content.trim())}
async function chat() {
 if(busy.value||publicView.value||!simulation.value||!chatText.value.trim())return
 const message=chatText.value.trim(),id=simulation.value.simulation_id,projectId=selected.value?.project_id,generation=projectGeneration,requestWorkspace=workspaceId,key='report-chat-requests:'+workspaceId+':'+id
 const savedQuestion=[...chats.value].reverse().find(r=>r.role==='user'&&r.content===message&&typeof r.request_id==='string'&&answeredReportRequest(chats.value,{request_id:r.request_id,message}))
 const previous=reportRequests(key).find(r=>r.message===message&&r.project_id===projectId) || (savedQuestion?{message,request_id:savedQuestion.request_id,project_id:projectId}:null),request=previous || {message,request_id:crypto.randomUUID(),project_id:projectId,created_at:new Date().toISOString()}
 if(!reportRequests(key).some(r=>r.request_id===request.request_id))saveReportRequests(key,[...reportRequests(key),request])
 const current=()=>workspaceId===requestWorkspace&&selected.value?.project_id===projectId&&projectGeneration===generation&&simulation.value?.simulation_id===id&&!publicView.value
 const restore=value=>{if(!answeredReportRequest(value?.messages,request))return false;saveReportRequests(key,reportRequests(key).filter(r=>r.request_id!==request.request_id));if(current()){chats.value=value.messages;if(chatText.value.trim()===message)chatText.value=''}return true}
 await perform('追问研究报告',async()=>{
  try{
   // An explicit retry checks the saved receipt before any paid request.
   if(previous){const history=await api(`workbench/simulations/${id}/report-chat`);if(restore(history)){if(current())notice.value='已读取保存的回答。';return}if(!current())return}
   const value=await api(`workbench/simulations/${id}/report-chat`,{message,request_id:request.request_id})
   if(!restore(value)){const history=await api(`workbench/simulations/${id}/report-chat`);if(!restore(history))throw new Error('回答尚未完整保存。请先刷新问答；再次发送同一问题会沿用原请求编号。')}
  }catch(e){
   if(e.transient){try{const history=await api(`workbench/simulations/${id}/report-chat`);if(restore(history)){if(current())notice.value='连接曾中断，已找回保存的回答。';return}}catch{}e.message='连接暂时中断，尚未确认回答。请先刷新问答；再次发送同一问题会沿用原请求编号。'}
   if(current())throw e
  }
 })
}
async function loadReportConversation(id,strict=false) {
 const projectId=selected.value?.project_id,generation=projectGeneration,key='report-chat-requests:'+workspaceId+':'+id
 try{const value=await api(`workbench/simulations/${id}/report-chat`);if(simulation.value?.simulation_id!==id||publicView.value||selected.value?.project_id!==projectId||generation!==projectGeneration)return;if(!Array.isArray(value.messages))throw new Error('尚未取得完整问答记录。');chats.value=value.messages;const pending=reportRequests(key),resolved=pending.filter(r=>r.project_id===projectId&&answeredReportRequest(value.messages,r)),remaining=pending.filter(r=>!resolved.includes(r));saveReportRequests(key,remaining);if(resolved.some(r=>r.message===chatText.value.trim()))chatText.value='';if(!chatText.value&&remaining.length)chatText.value=remaining.filter(r=>r.project_id===projectId).at(-1)?.message || ''}catch(e){if(strict&&generation===projectGeneration&&selected.value?.project_id===projectId)throw e}
}
async function refreshReportConversation(){if(!simulation.value||publicView.value)return;const id=simulation.value.simulation_id;await perform('读取已保存问答',()=>loadReportConversation(id,true))}
function rememberPolicyRequest(value) {try{const key='policy-request:'+workspaceId+':'+value.project_id;localStorage.setItem(key,JSON.stringify(value))}catch{} }
function forgetPolicyRequest(id) {try{localStorage.removeItem('policy-request:'+workspaceId+':'+id)}catch{} }
async function ensureOwnedProject() {
 if(!publicView.value)return selected.value
 const sourceId=selected.value.project_id,draftMessage=policyDraft.value,forkKey='policy-fork:'+workspaceId+':'+sourceId;let forkRequestId=pendingForkRequests.get(forkKey);try{forkRequestId=forkRequestId || localStorage.getItem(forkKey)}catch{}if(!forkRequestId){forkRequestId=crypto.randomUUID();try{localStorage.setItem(forkKey,forkRequestId)}catch{}}pendingForkRequests.set(forkKey,forkRequestId);forking.value=true
 try{const copy=await api(`workbench/public/${sourceId}/fork`,{request_id:forkRequestId});const session=await api('workbench/session');setCsrf(session.csrf_token);workspaceId=session.workspace_id || workspaceId;authenticated.value=session.authenticated;await loadWorkspace();await openProject(copy.project || copy);policyDraft.value=draftMessage;tab.value='simulation';try{localStorage.removeItem(forkKey)}catch{}pendingForkRequests.delete(forkKey);return selected.value}finally{forking.value=false}
}
async function loadPolicyHistory(preferredId) {
 if(publicView.value || !selected.value)return
 const id=selected.value.project_id,generation=projectGeneration
 try{const value=await api(`workbench/projects/${id}/policy-dialogue`);if(id!==selected.value?.project_id || generation!==projectGeneration)return;policyMessages.value=value.messages || [];policyWorkflows.value=[...(value.workflows || []),...(value.legacy_runs || [])];policyActorRecords.value=value.actors || [];const ordered=[...policyWorkflows.value].sort((a,b)=>(b.created_at || '').localeCompare(a.created_at || ''));const selectedId=preferredId || policyId(policyWorkflow.value);policyWorkflow.value=policyWorkflows.value.find(w=>policyId(w)===selectedId) || ordered.find(w=>!w.legacy&&!policyTerminal.includes(w.status)) || ordered[0] || null;policyConnection.value='';try{const pending=JSON.parse(localStorage.getItem('policy-request:'+workspaceId+':'+id) || 'null');if(pending){pendingPolicyRequest=pending;if(!policyDraft.value)policyDraft.value=pending.message || '';const existing=policyWorkflows.value.find(w=>w.request_id===pending.request_id);if(existing){policyWorkflow.value=existing;forgetPolicyRequest(id);pendingPolicyRequest=null}}}catch{}}catch(e){if(id===selected.value?.project_id)policyConnection.value=e.transient?'连接暂时中断，稍后会重新读取已有任务。':'暂时无法读取推演记录，请刷新后重试。'}
}
async function submitPolicy(value) {
 if(busy.value || policyRunning.value)return
 await perform(value.launch?'启动政策推演':'讨论推演设定',async()=>{
  await ensureOwnedProject();const id=selected.value.project_id
  const request=pendingPolicyRequest && pendingPolicyRequest.project_id===id && pendingPolicyRequest.message===value.message && pendingPolicyRequest.launch===value.launch && pendingPolicyRequest.rounds===value.rounds ? pendingPolicyRequest : {...value,project_id:id,request_id:crypto.randomUUID()}
  pendingPolicyRequest=request;rememberPolicyRequest(request)
  try{const response=await api(`workbench/projects/${id}/policy-dialogue`,{message:request.message,launch:request.launch,rounds:request.rounds,request_id:request.request_id});if(selected.value?.project_id!==id)return;policyMessages.value=response.messages || policyMessages.value;const started=response.workflow;const workflowId=policyId(started) || response.workflow_id;if(started)policyWorkflow.value=started;forgetPolicyRequest(id);pendingPolicyRequest=null;policyDraft.value='';await loadPolicyHistory(workflowId);if(value.launch){notice.value='推演已启动，过程与报告会保存在历史记录中。';void refreshPolicyWorkflow(true)}}catch(e){if(e.transient){await loadPolicyHistory();if(policyWorkflows.value.some(w=>w.request_id===request.request_id)){forgetPolicyRequest(id);pendingPolicyRequest=null;notice.value='已找回提交的任务，正在继续读取进度。';return}e.message='连接暂时中断。请先刷新历史记录；如需重新提交，同一要求会使用原请求编号。'}if(e.message.includes('新消息编号')){forgetPolicyRequest(id);pendingPolicyRequest=null;e.message='上次讨论未完整保存。再次选择“先讨论设定”将重新执行这条讨论。'}throw e}
 })
}
async function refreshPolicyWorkflow(force=false) {
 if(policyReading || publicView.value || !policyWorkflow.value || !selected.value)return
 if(policyWorkflow.value.legacy){const id=policyWorkflow.value.simulation_id;await loadSimulation(id);await loadPolicyHistory(id);return}
 const id=policyId(policyWorkflow.value),projectId=selected.value.project_id,generation=projectGeneration;policyReading=true
 try{const value=await api(`workbench/policy-workflows/${id}`);if(projectId!==selected.value?.project_id || generation!==projectGeneration || id!==policyId(policyWorkflow.value))return;policyWorkflow.value=value;const index=policyWorkflows.value.findIndex(w=>policyId(w)===id);if(index>=0)policyWorkflows.value.splice(index,1,value);else policyWorkflows.value.push(value);policyConnection.value='';if(value.simulation_id && (force || simulation.value?.simulation_id!==value.simulation_id || Date.now()-policyReadAt>20000)){policyReadAt=Date.now();await loadSimulation(value.simulation_id)}if(value.status==='completed'){await loadPolicyHistory(id)}}catch(e){if(projectId===selected.value?.project_id)policyConnection.value=e.transient?'连接暂时中断，任务仍在服务端进行；正在等待重连。':e.message}finally{policyReading=false}
}
async function selectPolicyWorkflow(value) {
 policyWorkflow.value=value;policyConnection.value='';if(publicView.value)return
 await perform('读取历史推演',async()=>{await refreshPolicyWorkflow(true)})
}
async function refreshPolicyHistory() {await loadPolicyHistory();if(policyWorkflow.value)await refreshPolicyWorkflow(true)}
async function openPolicyReport(value) {
 if(!value.simulation_id)return
 if(publicView.value && value.simulation_id!==simulation.value?.simulation_id){notice.value='此记录未附在当前公开报告中，可复制案例开始自己的研究。';return}
 await perform('打开推演报告',async()=>{if(publicView.value){tab.value='report';return}await loadSimulation(value.simulation_id);policyWorkflow.value=value;tab.value='report'})
}
async function cancelPolicy(value) {if(value.legacy)return;await perform('停止当前推演',async()=>{await api(`workbench/policy-workflows/${policyId(value)}/cancel`,{});await refreshPolicyWorkflow(true)})}
async function resumePolicy({workflow,retry}) {if(workflow.legacy)return;await perform(retry?'重新执行未完成阶段':'接续已有任务',async()=>{const value=await api(`workbench/policy-workflows/${policyId(workflow)}/resume`,{retry_paid_stage:retry});policyWorkflow.value=value.workflow || value;await loadPolicyHistory(policyId(workflow));await refreshPolicyWorkflow(true)})}
async function goToPolicy() {tab.value='simulation';await nextTick();document.getElementById('policy-instruction')?.focus()}
async function publishProject() { await perform('发布项目快照',async()=>{await api(`workbench/projects/${selected.value.project_id}/publish`,{});demos.value=(await api('workbench/public')).projects || [];notice.value='当前材料、分析、图谱、主体和报告已发布为公开快照。'}) }
async function exportProject() { await perform('导出研究记录',async()=>{const value=await api(`workbench/projects/${selected.value.project_id}/export`);download(selected.value.name+'-研究记录.json',JSON.stringify(value,null,2));notice.value='研究记录已导出。'}) }
async function addKnowledge() { await perform('保存参考知识',async()=>{await api('workbench/library',{...knowledgeDraft});await loadWorkspace();Object.assign(knowledgeDraft,{title:'',kind:'theory',source_url:'',content:''});notice.value='参考知识已登记。可在研究项目的材料与知识中选择使用。'}) }
function actorName(action) { return profiles.value.find((p,i)=>Number(p.user_id ?? p.agent_id ?? i)===Number(action.agent_id))?.name || action.agent_name || '主体 '+action.agent_id }
function actionText(action) {
 let value=action.action_args || action.args || action.content || ''
 if(typeof value==='string'){try{value=JSON.parse(value)}catch{return value}}
 if(typeof value!=='object' || value===null)return String(value || '')
 const content=value.content || value.text || value.quote_content || value.comment || value.message
 if(content)return typeof content==='string'?content:JSON.stringify(content)
 if(value.query || value.keyword)return '查找：'+(value.query || value.keyword)
 if(value.post_id !== undefined)return '对应帖子 '+value.post_id
 if(value.followee_id !== undefined || value.user_id !== undefined)return '对应主体 '+(value.followee_id ?? value.user_id)
 return ''
}
function isKnowledgeUsable(k) {return ['source_summary','user_provided','owner_checked','platform_method_note'].includes(k.review_status)}
function showChatCitation(item) {
 const isKnowledge=!!item.content && !item.text
 citation.value={title:item.title || workspace.value.sources?.find(s=>s.id===item.source_id)?.filename || item.source_filename || '原文片段',text:isKnowledge ? (item.source_quote || item.content) : item.text,source:item.source_url,locator:item.source_locator || item.locator || item.source_filename,kind:isKnowledge?'参考知识':'案例材料',id:item.id}
}
async function askKnowledge() { await perform('检索知识并回答',async()=>{const message=knowledgeQuestion.value;const response=await api('workbench/library/ask',{message});knowledgeQuestions.value.push({message,...response});knowledgeQuestion.value=''}) }
async function askCase() { await perform('检索案例资料并回答',async()=>{const message=caseQuestion.value;const response=await api(`workbench/projects/${selected.value.project_id}/chat`,{message});caseQuestions.value.push({message,...response});caseQuestion.value=''}) }
function knowledgeRef(k) { citation.value={title:k.title,text:typeof k.source_quote==='object' ? (k.source_quote?.text || k.source_quote?.quote || k.content) : (k.source_quote || k.content),source:k.source_url,locator:k.source_locator || k.source_quote?.locator || k.locator || k.source_filename,kind:k.source_quote?'文献原文':'参考知识内容',id:k.id} }
async function importKnowledge() { await perform('从文献提取参考知识',async()=>{
 if(!knowledgeImport.files.length)throw new Error('请先选择需要整理的文献。')
 const form=new FormData();for(const key of ['name','kind','source_url'])form.set(key,knowledgeImport[key]);knowledgeImport.files.forEach(file=>form.append('files',file))
 const task=await api('workbench/library/import',form);saveKnowledgeTask(task.id);await finishKnowledgeTask(task.id)
}) }
function readKnowledgeTask() {try{return localStorage.getItem('policy-knowledge-task:'+workspaceId)}catch{return null}}
function saveKnowledgeTask(id) {try{const key='policy-knowledge-task:'+workspaceId;if(id)localStorage.setItem(key,id);else localStorage.removeItem(key)}catch{}}
async function finishKnowledgeTask(id) {
 const done=await poll('workbench/tasks/'+id,undefined,value=>{progress(value);if(['failed','interrupted'].includes(value.status))saveKnowledgeTask(null)})
 importedKnowledge.value=done.result;saveKnowledgeTask(null);await loadWorkspace();knowledgeMapId.value=done.result?.map?.id || knowledgeMapId.value;notice.value='文献知识已提取。请逐条核对原文，确认后再用于项目。'
}
async function confirmKnowledge(k) { await perform('确认参考知识',async()=>{await api(`workbench/library/${k.id}/review`,{},'PUT');await loadWorkspace();notice.value='已记录人工确认，可在新研究中调用。'}) }
function conceptName(value) { return typeof value==='string'?value:(value.name || value.label || value.concept || value.id || '') }
function relationConcept(value) {const key=conceptName(value);const match=importedKnowledge.value?.map?.concepts?.find(item=>typeof item==='object' && (item.id===key || item.name===key));return match?conceptName(match):key}
function relationText(value) { if(typeof value==='string')return value;return [relationConcept(value.source || value.from || ''),value.relation || value.predicate || value.type || '',relationConcept(value.target || value.to || '')].filter(Boolean).join(' → ') || value.text || value.description || '' }
function actionLabel(value) { return {create_post:'发布意见',create_comment:'回应讨论',like_post:'认可意见',dislike_post:'不认可意见',like_comment:'认可回应',dislike_comment:'不认可回应',follow:'建立关注',do_nothing:'保持观察',repost:'转发意见',quote_post:'引用意见',search_posts:'查找信息',search_user:'查找主体',trend:'查看议题趋势',refresh:'查看信息',mute:'屏蔽主体',interview:'接受采访'}[value?.toLowerCase()] || value }
function openCitationClose() { citation.value=null }
function keydown(e) {
 if(e.key==='Tab' && (newOpen.value || citation.value)){const elements=[...document.querySelectorAll('.modal button:not([disabled]), .modal input:not([disabled]), .modal select:not([disabled]), .modal textarea:not([disabled]), .modal a[href]')];const first=elements[0],last=elements.at(-1);if(e.shiftKey && document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first?.focus()}}
 if(e.key==='Escape'){newOpen.value=false;citation.value=null} }
onMounted(()=>{initial();window.addEventListener('keydown',keydown);refreshTimer=setInterval(async()=>{if(page.value==='project'&&!publicView.value&&policyRunning.value)void refreshPolicyWorkflow();if(page.value==='project'&&!publicView.value&&simulation.value&&!busy.value&&!policyRunning.value&&['running','stopping','starting'].includes(run.value?.runner_status)){try{await loadSimulation(simulation.value.simulation_id)}catch{}}},7000)})
onUnmounted(()=>{clearInterval(refreshTimer);window.removeEventListener('keydown',keydown)})
</script>

<template>
<a class="skip-link" href="#main">跳到主要内容</a>
<div class="app-shell">
<header class="topbar">
  <button class="brand" :disabled="loading || forking" @click="page='home';selected=null" aria-label="策研工作台首页"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 8h20v17H6zM11 3v27M21 3v27M2 13h28M2 20h28"/></svg><span>策研工作台<small>POLICY RESEARCH STUDIO</small></span></button>
  <nav aria-label="主导航"><button :disabled="loading || forking" @click="page='home';selected=null" :class="{current:page==='home'}">概览</button><button :disabled="loading || forking" @click="enterWorkspace" :class="{current:['workspace','project'].includes(page)}">研究空间</button><button v-if="authenticated" :disabled="loading || forking" @click="page='library';selected=null" :class="{current:page==='library'}">参考知识</button></nav>
  <div class="topbar-actions"><a class="hub-link" href="https://hubcoord.cn">返回 Hub <span aria-hidden="true">↗</span></a><button class="small-primary" @click="enterWorkspace" :disabled="busy || loading || forking">打开工作台 <span aria-hidden="true">↗</span></button></div>
</header>
<main id="main" tabindex="-1">
  <div v-if="error" class="message error" role="alert"><span>{{ error }}</span><button @click="error=''" aria-label="关闭错误提示">×</button></div>
  <div v-if="notice" class="message success" role="status"><span>{{ notice }}</span><button @click="notice=''" aria-label="关闭提示">×</button></div>
  <div v-if="task" class="task-banner" role="status" aria-live="polite"><div><span class="activity-dot"></span><b>{{ task.label }}</b><span>{{ task.message }}</span></div><progress :value="task.progress" max="100" :aria-label="task.label+'进度'"></progress><small>任务在服务端运行，完成时间随材料和推演规模变化。</small></div>
  <div v-if="loading" class="empty loading">正在连接研究工作台<span class="activity-dot"></span></div>
  <template v-else-if="page==='home'">
    <section class="hero">
      <div class="hero-copy"><div class="eyebrow"><span class="tiny-line"></span>案例研究 / 政策推演</div><h1>从材料出发，<br>看清政策的<br><em>可能路径。</em></h1><p>把分散的文本整理为可核对的关系，<br class="desktop-only">让多方主体在明确条件下互动，<br class="desktop-only">为分析和决策提供有依据的参考。</p><div class="hero-actions"><button class="primary" @click="enterWorkspace">开始一项研究 <span aria-hidden="true">↗</span></button><button v-if="demos.length" class="text-button" @click="openProject(null,demos[0]);tab='report'">查看完整演示 <span aria-hidden="true">→</span></button></div><div class="hero-footnote">材料有出处 · 假设可修改 · 过程可追溯</div></div>
      <div class="research-sheet" aria-label="工作台的研究流程"><div class="sheet-head"><span>RESEARCH WORKFLOW</span><span>01 — 05</span></div><div class="sheet-title">把一个问题，<br>转化为可讨论的研究。</div><div class="workflow-row"><span class="workflow-number">01</span><div><b>材料与参考知识</b><small>案例事实与理论依据分别登记</small></div><i>↓</i></div><div class="workflow-row"><span class="workflow-number">02</span><div><b>主体、关系与机制</b><small>原文定位 · 人工核对 · 知识图谱</small></div><i>↓</i></div><div class="workflow-row"><span class="workflow-number">03</span><div><b>条件性政策推演</b><small>调整情境，观察多主体互动</small></div><i>↓</i></div><div class="sheet-result"><span>RESEARCH OUTPUT</span><b>案例分析 / 推演报告</b><small>回到证据，解释发现与边界</small></div><div class="sheet-bottom"><span class="status-dot"></span>自托管研究空间<span>HUB / STUDIO</span></div></div>
    </section>
    <section class="method-section"><div class="section-heading"><div><span class="eyebrow">两种入口，同一套研究基础</span><h2>先理解，再探索。</h2></div><p>分析可以独立完成；推演在材料整理的基础上，<br class="desktop-only">进一步检验制度和行动条件的变化。</p></div><div class="method-columns"><article><span class="ordinal">01 / ANALYSE</span><h3>案例分析</h3><p>梳理事件与主体关系，把材料中的发现、理论解释、信息缺口和待检验假设分开呈现。每一项发现都可以回到来源。</p></article><article><span class="ordinal">02 / SIMULATE</span><h3>政策推演</h3><p>基于材料生成主体和互动环境，人工设定干预与假设，观察意见表达和协作路径。结果是条件性推演，需结合现实证据检验。</p></article><article><span class="ordinal">REFERENCE LIBRARY</span><h3>知识库如何参与</h3><p>理论帮助识别概念与机制；政策资料提供制度边界；研究方法帮助记录假设。参考知识参与解释和设定，不代替案例事实。</p></article></div></section>
    <section class="demo-section"><div class="section-heading"><div><span class="eyebrow">从真实运行中查看能力</span><h2>公开研究示例</h2></div><span class="badge">公开材料与研究成果</span></div><div v-if="demos.length" class="demo-list"><button v-for="snapshot in demos" :key="snapshot.project.project_id" @click="openProject(null,snapshot)" class="demo-card"><div class="demo-cover"><svg viewBox="0 0 200 150" aria-hidden="true"><path d="M35 75L95 30L162 73L105 127Z M35 75L162 73M95 30L105 127"/><circle cx="35" cy="75" r="9"/><circle cx="95" cy="30" r="9"/><circle cx="162" cy="73" r="9"/><circle cx="105" cy="127" r="9"/></svg></div><div class="demo-card-copy"><span class="eyebrow">{{ snapshot.workspace.material_scope==='case_material'?'案例资料 · 来源可核对':snapshot.workspace.material_scope==='synthetic'?'合成材料 · 流程验证':'研究者发布的案例' }}</span><h3>{{ projectName(snapshot.project) }}</h3><p>{{ projectQuestion({...snapshot.project,workspace:snapshot.workspace}) }}</p><div class="demo-meta"><span>{{ snapshot.graph?.node_count || 0 }} 个关系节点</span><span>{{ snapshot.profiles?.length || 0 }} 个模拟主体</span><span>{{ snapshot.report?.status === 'completed' ? '完整研究报告' : '阶段研究成果' }}</span></div></div><span class="demo-arrow" aria-hidden="true">↗</span></button></div><div v-else class="empty"><p>完整示例在验证后公开。</p><small>研究空间中的材料仅在研究者主动发布后对外展示。</small></div></section>
    <section class="scope-note"><span class="eyebrow">关于预测的边界</span><p>工作台呈现给定材料、主体设定和互动规则下的可能演化。单次运行不能等同于现实概率、历史重现或已证实的因果效应。研究者应核对原文、说明假设，并比较多次运行的差异。</p></section>
  </template>
  <template v-else-if="page==='workspace'">
    <section class="workspace-heading"><div><span class="eyebrow">我的研究空间</span><h1>我的研究</h1><p>从一个明确的问题和一组可核对的材料开始。</p></div><button class="primary" @click="newOpen=true" :disabled="busy">新建研究 <span aria-hidden="true">＋</span></button></section>
    <section v-if="demos.length" class="workspace-examples"><div class="subheading"><h2>从已有案例开始</h2><span>沿用材料与图谱，提出新的研究要求</span></div><div class="workspace-example-grid"><button v-for="snapshot in demos" :key="snapshot.project.project_id" @click="openProject(null,snapshot);tab='simulation'" :disabled="busy"><span class="eyebrow">{{ snapshot.workspace.material_scope==='case_material'?'案例研究':'完整推演示例' }}</span><h3>{{ projectName(snapshot.project) }}</h3><p>{{ snapshot.graph?.node_count || snapshot.graph?.nodes?.length || 0 }} 个节点 · {{ snapshot.graph?.edge_count || snapshot.graph?.edges?.length || 0 }} 条材料关系</p><span class="text-button">开始我的推演 ↗</span></button></div></section>
    <div class="workspace-meta"><span>{{ projects.length }} 个项目</span><span>此浏览器可访问自己的研究记录</span></div>
    <div class="project-list"><button v-for="p in projects" :key="p.project_id" class="project-row" @click="openProject(p)" :disabled="busy"><span class="project-index">{{ shortId(p.project_id) }}</span><div><h2>{{ projectName(p) }}</h2><p>{{ p.workspace?.question || p.simulation_requirement }}</p><div class="project-meta"><span>{{ p.workspace?.mode==='prediction' ? '政策推演' : '案例分析' }}</span><span>{{ p.files?.length || 0 }} 份材料</span><span>{{ date(p.created_at) }}</span></div></div><span class="badge">{{ p.graph_id ? '图谱已构建' : status(p.status) }}</span><span aria-hidden="true">↗</span></button></div>
    <div v-if="!projects.length" class="empty"><h2>还没有研究项目</h2><p>导入案例文本，选择参考知识，开始分析或推演。</p><button class="primary" @click="newOpen=true">导入第一份材料</button></div>
  </template>
  <template v-else-if="page==='library'">
    <section class="workspace-heading"><div><span class="eyebrow">知识库</span><h1>公共政策参考知识</h1><p>逐条登记有来源的理论、政策与方法，按研究问题选择调用。</p></div><span class="badge">{{ library.length }} 条参考</span></section>
    <p class="info-note">当前为可扩充的起始知识库。来源摘要用于解释和设定，不作为案例事实或现成行为参数。</p>
    <section class="panel library-import-panel"><div><span class="eyebrow">从文献建立知识库</span><h2>导入资料，提取概念与依据。</h2><p>先整理理论、政策和研究方法，再核对原文确认。模型提取的条目不会自动成为项目依据。</p></div><form @submit.prevent="importKnowledge"><div class="form-columns"><label>文献或资料组名称<input v-model="knowledgeImport.name" required maxlength="200" placeholder="例如：协同治理理论文献"></label><label>知识类型<select v-model="knowledgeImport.kind"><option v-for="(label,key) in kinds" :key="key" :value="key">{{ label }}</option></select></label></div><label>来源网址 <small>可选</small><input v-model="knowledgeImport.source_url" type="url" placeholder="https://"></label><label class="upload-zone">选择文献文件<input type="file" accept=".pdf,.docx,.md,.txt,.markdown" multiple required @change="knowledgeImport.files=Array.from($event.target.files)"><span>{{ knowledgeImport.files.length ? knowledgeImport.files.map(f=>f.name).join('、') : 'PDF、DOCX、Markdown 或 TXT' }}</span></label><button class="primary" :disabled="busy">提取参考知识 ↗</button></form></section>
    <details v-if="knowledgeMaps.length || importedKnowledge?.map" class="panel knowledge-map"><summary>查看文献概念关系 <span>{{ knowledgeMaps.length }} 组资料</span></summary><label v-if="knowledgeMaps.length>1">选择资料组<select v-model="knowledgeMapId"><option v-for="map in knowledgeMaps" :key="map.id" :value="map.id">{{ map.name || map.sources?.map(s=>s.filename).join('、') || date(map.created_at) }}</option></select></label><p class="info-note">关系来自文献观点的模型提取，可展开逐字来源。研究者需要核对概念的适用范围，再用于案例解释与推演设定。</p><GraphView v-if="knowledgeGraph" :graph="knowledgeGraph" title="文献概念图" graph-kind="knowledge" :loading="busy" @refresh="perform('刷新参考知识',loadWorkspace)"/></details>
    <section class="panel evidence-qa library-qa"><div class="subheading"><h3>向知识库提问</h3><span>检索已确认的文献知识</span></div><form @submit.prevent="askKnowledge"><label class="sr-only" for="knowledge-question">知识库问题</label><textarea id="knowledge-question" v-model="knowledgeQuestion" required maxlength="3000" rows="3" placeholder="例如：资料中的协同治理概念适用于什么条件？"></textarea><button class="primary" :disabled="busy || !knowledgeQuestion.trim()">检索并回答 ↗</button></form><article v-for="(answer,i) in knowledgeQuestions" :key="i"><p class="qa-question">{{ answer.message }}</p><MarkdownText :text="answer.response"/><div class="citations"><button v-for="item in answer.citations" :key="item.id" @click="showChatCitation(item)">{{ item.title || item.locator || '原文来源' }} ↗</button></div></article></section>
    <div class="library-layout"><section class="knowledge-list"><article v-for="k in library" :key="k.id" class="knowledge-card"><div class="knowledge-heading"><span class="badge">{{ kinds[k.kind] }}</span><span v-if="k.review_status==='model_generated'" class="review-badge">模型提取 · 待核对</span><small>{{ k.id }}</small></div><h2>{{ k.title }}</h2><p>{{ k.content }}</p><div class="knowledge-actions"><button class="text-button" @click="knowledgeRef(k)">{{ k.source_quote?'核对原文':'查看知识与来源' }} ↗</button><a v-if="k.source_url" :href="k.source_url" target="_blank" rel="noopener noreferrer">来源网页 ↗</a><button v-if="k.review_status==='model_generated'" class="outline" :disabled="busy" @click="confirmKnowledge(k)">确认可用</button><span v-else class="badge">{{ k.review_status==='owner_checked'?'已人工确认':'已登记' }}</span></div></article></section><form class="panel library-form" @submit.prevent="addKnowledge"><span class="eyebrow">手工登记</span><h2>补充一条知识</h2><label>标题<input v-model="knowledgeDraft.title" required maxlength="200" placeholder="具体概念、政策或研究方法"></label><label>类型<select v-model="knowledgeDraft.kind"><option v-for="(label,key) in kinds" :key="key" :value="key">{{ label }}</option></select></label><label>来源网址<input v-model="knowledgeDraft.source_url" type="url" required placeholder="https://"></label><label>正文或来源摘要<textarea v-model="knowledgeDraft.content" required rows="7" maxlength="30000" placeholder="保留概念边界，注明适用条件。"></textarea></label><button class="primary" :disabled="busy">登记参考知识</button></form></div>
  </template>
  <template v-else-if="page==='project' && selected">
    <section class="project-heading"><div class="breadcrumb"><button :disabled="forking" @click="page=publicView?'home':'workspace';selected=null">{{ publicView ? '公开示例' : '我的研究' }}</button><span>/</span><span>{{ shortId(selected.project_id) }}</span><span class="badge" v-if="publicView">公开案例</span></div><div class="title-row"><div><h1>{{ projectName(selected) }}</h1><p>{{ projectQuestion(selected) }}</p><details v-if="fullProjectQuestion(selected).length>160" class="project-question-detail"><summary>查看完整研究问题</summary><p>{{ fullProjectQuestion(selected) }}</p></details></div><div class="project-actions"><span class="badge stage">{{ stage }}</span><button v-if="publicView" class="primary" @click="goToPolicy" :disabled="busy || forking">开始我的推演 ↗</button><button v-else class="outline" @click="exportProject" :disabled="busy">导出研究</button></div></div></section>
    <nav class="project-tabs" aria-label="研究步骤"><button v-for="(item,i) in tabs" :key="item.id" :class="{active:tab===item.id}" :disabled="forking" @click="tab=item.id"><span>0{{ i+1 }}</span>{{ item.label }}</button></nav>
    <div class="project-content">
      <ResearchRoute :materials="workspace.sources?.length || 0" :knowledge="selectedKnowledge.length" :analysis="!!analysis" :graph="!!graph" :ontology="!!selected.ontology" :run-status="run?.runner_status" :workflow-stage="policyWorkflow?.stage" :workflow-status="policyWorkflow?.status" :report="report?.status==='completed'" :active-tab="tab" :graph-scope="graphScope" :disabled="busy || forking" @navigate="navigateResearch"/>
      <template v-if="tab==='materials'">
        <div class="content-heading"><div><span class="eyebrow">材料依据</span><h2>先确认，研究依据什么。</h2><p>案例材料保留原文位置；参考知识提供解释框架。两者分别记录。</p></div><button v-if="!publicView" class="outline" :disabled="busy || !workspace.sources?.length || workspace.sources.every(s=>s.review_status==='owner_checked')" @click="reviewSources">{{ workspace.sources?.every(s=>s.review_status==='owner_checked') ? '已核对材料' : '确认已核对材料' }}</button></div>
        <div class="materials-layout"><section><div class="subheading"><h3>案例材料</h3><span>{{ workspace.sources?.length || 0 }} 份</span></div><article v-for="s in workspace.sources" :key="s.id" class="source-row"><span class="file-symbol">{{ s.filename.split('.').at(-1).toUpperCase() }}</span><div><h4>{{ s.filename }}</h4><p>{{ s.characters?.toLocaleString() }} 字符 · {{ s.review_status==='owner_checked' ? '研究者已核对' : '待核对' }}</p></div><span class="badge">{{ shortId(s.id) }}</span></article><details class="source-excerpts"><summary>浏览材料原文与定位 <span>{{ workspace.chunks?.length || 0 }} 个片段</span></summary><article v-for="c in workspace.chunks" :key="c.id"><button class="text-button" @click="showRef(c.id)">{{ c.locator }} · {{ shortId(c.id) }} ↗</button><p>{{ c.text.slice(0,240) }}{{ c.text.length>240?'…':'' }}</p></article></details></section><aside id="project-reference-knowledge" class="panel knowledge-side"><span class="eyebrow">参考知识</span><h3>本项目参考知识</h3><template v-if="selectedKnowledge.length"><article v-for="k in selectedKnowledge" :key="k.id"><span class="badge">{{ kinds[k.kind] }}</span><button class="text-button" @click="showRef(k.id)">{{ k.title }} ↗</button><p>{{ k.content }}</p></article></template><p v-else-if="workspace.library_ids?.length" class="muted">项目调用 {{ workspace.library_ids.length }} 条参考知识。完整正文可由研究者在研究空间核对。</p><p v-else class="muted">本项目没有选择参考知识，将基于导入材料进行整理。</p><p class="caption">知识库参与概念识别、机制解释与假设设计；不会替代材料中的事实。</p>
          <button v-if="selectedKnowledge.length" class="text-button" @click="tab='graph';graphScope='knowledge'">查看本项目参考知识图 ↗</button>
          <details v-if="!publicView" class="project-knowledge-controls"><summary>调整本项目参考知识</summary><p class="caption">选择用于后续分析与新推演的理论、政策或方法。已完成运行保留当时的知识版本。</p>
            <fieldset class="project-knowledge-options" :disabled="busy || policyRunning || !referenceContextReady"><legend class="sr-only">本项目可用参考知识</legend><label v-for="k in usableKnowledge" :key="k.id"><input type="checkbox" v-model="projectKnowledgeIds" :value="k.id"><span><b>{{ k.title }}</b><small>{{ kinds[k.kind] }} · {{ k.review_status==='owner_checked'?'已核对原文':'已登记来源' }}</small></span></label></fieldset>
            <p v-if="!usableKnowledge.length" class="caption">可先在知识库登记参考资料，或核对模型提取的条目。</p><p v-if="policyRunning" class="caption">本次推演进行中，结束后再调整项目参考知识。</p>
            <div class="button-row"><button class="outline" :disabled="busy || policyRunning || !referenceContextReady || !knowledgeSelectionChanged" @click="saveProjectKnowledge">保存参考知识</button><button class="text-button" :disabled="busy" @click="page='library';selected=null">管理知识库 ↗</button><button v-if="!referenceContextReady" class="text-button" :disabled="busy" @click="loadProjectKnowledge">重新读取</button></div>
          </details></aside></div>
        <section v-if="!publicView" class="panel evidence-qa case-qa"><div class="subheading"><h3>向案例资料提问</h3><span>回到本项目原文与参考知识</span></div><form @submit.prevent="askCase"><label class="sr-only" for="case-question">案例资料问题</label><textarea id="case-question" v-model="caseQuestion" required maxlength="3000" rows="3" placeholder="例如：材料中哪些信息缺口影响了主体协作？"></textarea><button class="primary" :disabled="busy || !caseQuestion.trim()">检索并回答 ↗</button></form><article v-for="(answer,i) in caseQuestions" :key="i"><p class="qa-question">{{ answer.message }}</p><MarkdownText :text="answer.response"/><div class="citations"><button v-for="item in answer.citations" :key="item.id" @click="showChatCitation(item)">{{ item.title || item.locator || '原文来源' }} ↗</button></div></article></section>
      </template>
      <template v-if="tab==='analysis'">
        <div class="content-heading"><div><span class="eyebrow">独立案例分析</span><h2>从线索到解释。</h2><p>案例分析可独立完成，不需要先运行模拟。</p></div><button v-if="!publicView" class="primary" @click="runAnalysis" :disabled="busy">{{ analysis ? '重新分析' : '开始案例分析' }} ↗</button></div>
        <p v-if="analysisKnowledgeChanged" class="knowledge-revision-note">项目参考知识已调整；下方分析仍保留原来使用的知识版本。如需使用新知识，请重新分析。历史推演与报告保持各自的运行依据。</p><template v-if="analysis"><div class="analysis-summary"><span class="eyebrow">研究摘要</span><p>{{ analysis.summary }}</p><small>{{ date(analysis.created_at) }} · 模型整理，待研究者核对</small></div><div class="analysis-columns"><section v-for="section in facts" :key="section.key" class="analysis-section"><div class="subheading"><h3>{{ section.title }}</h3><span>{{ section.note }}</span></div><article v-for="(item,i) in analysis[section.key]" :key="i"><span class="finding-index">{{ String(i+1).padStart(2,'0') }}</span><div><p>{{ item.text }}</p><div class="citations"><button v-for="id in item.refs" :key="id" @click="showRef(id)">{{ labelForRef(id) }} ↗</button><span v-if="!item.refs?.length" class="caption">未提供原文依据，需进一步检验</span></div></div></article><p v-if="!analysis[section.key]?.length" class="muted">暂无此类条目。</p></section></div></template><div v-else class="empty"><span class="eyebrow">独立分析入口</span><h3>梳理材料中的发现、机制和缺口</h3><p>工作台将检索本项目材料和参考知识，返回带原文定位的分析。</p></div>
      </template>
      <template v-if="tab==='graph'">
        <div v-if="graphScope==='source' && !publicView && selected.status==='failed' && selected.graph_build_task_id" class="panel"><h3>材料图尚未完成</h3><p>原始材料和已确认类型仍保留。重新构建会替换未完成的图谱，再核对全部关系。</p><button class="primary" :disabled="busy" @click="buildGraph">重新构建材料图 ↗</button></div>
        <div class="content-heading"><div><span class="eyebrow">主体与关系</span><h2>让主体与关系可见。</h2><p>按实体类型探索关系，选择节点或连线核对来源。</p></div><button v-if="graphScope==='source' && !publicView && !selected.ontology" class="primary" @click="generateOntology" :disabled="busy">识别主体与关系 ↗</button></div>
        <div v-if="graphScope==='source' && selected.ontology && !graph" class="panel ontology-panel"><div class="subheading"><h3>核对本体结构</h3><span>构建图谱前可修改</span></div><p>主体和关系类型由材料生成。请核对概念边界，避免把抽象议题当成行动主体。</p><div class="type-tags"><span v-for="t in activeTypeNames" :key="t.name" class="badge" :title="t.description">{{ t.name }}</span></div><details v-if="!publicView"><summary>编辑类型与关系 JSON</summary><label class="sr-only" for="ontology-json">本体结构 JSON</label><textarea id="ontology-json" class="code-editor" v-model="ontologyText" rows="14" spellcheck="false"></textarea><button class="outline" @click="saveOntology" :disabled="busy">保存并确认本体</button></details><div class="button-row" v-if="!publicView"><button class="primary" @click="buildGraph" :disabled="busy">确认并构建图谱 ↗</button><button class="text-button" @click="generateOntology" :disabled="busy">重新识别</button></div></div>
        <div class="graph-perspectives graph-scope" aria-label="图谱类型"><button v-for="perspective in graphPerspectives" :key="perspective.id" :aria-label="perspective.label" :aria-pressed="graphScope===perspective.id" :disabled="perspective.id==='run' && !runGraph" @click="graphScope=perspective.id"><b>{{ perspective.label }}</b><span>{{ perspective.description }}</span><small>{{ perspective.note }}</small></button></div>
        <p class="graph-purpose">{{ graphPurpose }}</p>
        <GraphView v-if="visibleGraph" :key="graphScope+selected.project_id" :graph="visibleGraph" :title="graphScope==='run'?'推演关系图':graphScope==='knowledge'?'参考知识图':'材料关系图'" :graph-kind="graphScope" :research-actions="!publicView && !busy && !policyRunning" :loading="busy" :activity="graphScope==='run' && policyRunning ? policyWorkflow : null" @research="useGraphForResearch" @refresh="graphScope==='knowledge' && !publicView ? perform('刷新项目参考知识',loadProjectKnowledge) : refreshGraph()"/>
        <div v-else-if="graphScope==='knowledge'" class="empty"><h3>本项目尚未选择参考知识</h3><p>选用有来源的理论、政策或方法，再查看其概念和出处。没有文献关系时，展示知识条目，不补造联系。</p><button class="outline" @click="navigateResearch({tab:'materials',section:'knowledge'})">查看项目参考知识 ↗</button></div>
        <div v-else-if="!selected.ontology" class="empty"><h3>材料图谱尚未构建</h3><p>识别并核对类型后，从案例材料中提取有出处的关系。案例分析也可独立开展。</p><button class="text-button" @click="tab='analysis'">进入案例分析 ↗</button></div>
      </template>
      <template v-if="tab==='simulation'">
        <section v-if="experiment?.reference_knowledge?.length" class="run-knowledge-basis"><div class="subheading"><h3>本次运行的参考知识</h3><span>{{ experiment.reference_knowledge.length }} 条 · {{ experiment.knowledge_revision === undefined ? '启动时冻结' : '知识版本 '+experiment.knowledge_revision }}</span></div><p>这里展示运行启动时保存的依据。项目后来调整知识选择，不会改变这次推演及其报告。</p><div class="citations"><button v-for="item in experiment.reference_knowledge" :key="item.id" @click="knowledgeRef(item)">{{ item.title }} ↗</button></div></section>
        <PolicyDialogue :key="selected.project_id" v-model:draft="policyDraft" :messages="policyMessages" :workflows="policyWorkflows" :active="policyWorkflow" :actors="policyActors" :busy="busy || forking" :public-case="publicView" :available-report-id="report?.report_id" :current-simulation-id="simulation?.simulation_id" :project-name="projectName(selected)" :error="error" :connection-note="policyConnection" @submit="submitPolicy" @select="selectPolicyWorkflow" @cancel="cancelPolicy" @resume="resumePolicy" @report="openPolicyReport" @refresh="refreshPolicyHistory" @citation="showChatCitation"/>
        <details class="advanced-research"><summary><span>高级研究设置与运行记录</span><small>主体、参数、行动与采访</small></summary><div v-if="policyRunning"><p class="info-note">自动推演正在进行，当前阶段与任务进度显示在上方。已生成的关系可在知识图谱中查看。</p><button class="outline" @click="tab='graph'">查看图谱 ↗</button></div><div v-else>
        <div class="content-heading"><div><span class="eyebrow">条件性政策推演</span><h2>在明确条件下，探索可能变化。</h2><p>沿用材料关系，生成多方主体；每次运行保留独立设定和模拟记录。</p></div><button v-if="!publicView && simulation" class="outline" :disabled="busy" @click="simulation=null;profiles=[];config=null;run=null;report=null">设置新实验</button></div>

        <div v-if="!graph || selected.status!=='graph_completed'" class="empty"><h3>先构建材料图谱</h3><p>推演需要从材料中读取主体与关系。</p><button class="outline" @click="tab='graph'">进入知识图谱</button></div>
        <template v-else-if="!simulation && !publicView"><form class="panel experiment-form" @submit.prevent="createSimulation"><span class="eyebrow">本次实验设定</span><h3>登记一次政策推演</h3><label>政策干预或情境变化<textarea v-model="plan.intervention" required maxlength="3000" rows="3" placeholder="明确此次引入的规则、措施或变化。"></textarea></label><div class="form-columns"><label>需要保留的假设<textarea v-model="plan.assumptions" required maxlength="6000" rows="4" placeholder="说明材料没有直接支持、但推演需要的条件。"></textarea></label><label>希望观察的结果<textarea v-model="plan.outcomes" maxlength="3000" rows="4" placeholder="例如信息缺口、接受与回应、互动路径的变化。"></textarea></label></div><button class="primary" :disabled="busy">登记实验并准备主体 ↗</button></form></template>
        <template v-if="simulation"><div class="run-selection"><div><span class="eyebrow">RUN / {{ shortId(simulation.simulation_id) }}</span><span class="badge">{{ status(run?.runner_status==='idle' ? simulation.status : run?.runner_status || simulation.status) }}</span></div><label v-if="simulationIds.length>1 && !publicView">切换实验<select :value="simulation.simulation_id" @change="loadSimulation($event.target.value)" :disabled="busy"><option v-for="id in simulationIds" :key="id" :value="id">{{ shortId(id) }}</option></select></label><button v-if="!publicView" class="text-button" @click="loadSimulation(simulation.simulation_id)" :disabled="busy">刷新状态 ↻</button></div>
        <div v-if="experiment" class="experiment-record"><div><small>情境干预</small><p>{{ experiment.intervention || '未登记额外干预；沿用研究问题中的情境。' }}</p></div><div><small>推演假设</small><p>{{ experiment.assumptions || '未登记额外假设。请结合生成配置核对。' }}</p></div><div><small>观察目标</small><p>{{ experiment.outcomes || workspace.question }}</p></div></div>
        <p v-if="simulation.error" class="info-note error" role="alert">本次主体准备未完成：{{ simulation.error }}</p>
        <div v-if="!profiles.length && !publicView" class="panel"><h3>选择可行动的主体类型</h3><p class="muted">选择本体中已标明可行动的个人、组织或群体；平台、设施、制度与作业知识保留在图中。</p><p v-if="!actorTypeNames.length" class="info-note">当前本体尚未标明可行动类型。请在新项目构图前核对类型，明确主体及知识对象。</p><div class="type-options"><label v-for="type in actorTypeNames" :key="type.name"><input type="checkbox" v-model="entityTypes" :value="type.name"><span><b>{{ type.name }}</b><small>{{ type.description }}</small></span><span class="badge">{{ graph.nodes.filter(n=>n.labels.includes(type.name)).length }} 节点</span></label></div><button class="primary" @click="prepareSimulation" :disabled="busy || !entityTypes.length">生成主体与环境 ↗</button></div>
        <p v-if="config?.recommendation_strategy" class="caption strategy-note">信息可见顺序：{{ config.recommendation_strategy === 'random' ? '随机分配' : config.recommendation_strategy }}。这是本次实验的环境设定，不能当作现实平台的推荐机制。</p>
        <div v-if="profiles.length" class="profiles-grid"><article v-for="(profile,i) in profiles" :key="profile.user_id ?? i" class="profile-card"><span class="avatar">{{ (profile.name || profile.username || '主体').slice(0,1) }}</span><span class="eyebrow">AGENT {{ String(i+1).padStart(2,'0') }}</span><h3>{{ profile.name || profile.username || '主体 '+i }}</h3><p>{{ profile.bio || profile.description }}</p><details><summary>查看主体设定</summary><p>{{ profile.persona || profile.background || profile.bio }}</p><pre v-if="!profile.persona && !profile.background">{{ JSON.stringify(profile,null,2) }}</pre></details></article></div>
        <details v-if="config && !publicView" class="config-details panel"><summary>核对与编辑推演配置 <span>{{ simulation.status==='ready' ? '可修改' : '本次配置只读' }}</span></summary><p>可核对时间、初始事件和主体行动倾向。标识编号、模型和路径保持固定；修改会保留上一版记录。</p><label class="sr-only" for="simulation-json">完整推演配置</label><textarea id="simulation-json" class="code-editor" v-model="configText" rows="18" :readonly="simulation.status!=='ready'" spellcheck="false"></textarea><button v-if="simulation.status==='ready'" class="outline" @click="saveConfig" :disabled="busy">保存人工修改</button></details>
        <div v-if="config && !publicView && ['ready','created'].includes(simulation.status)" class="start-panel"><div><h3>开始双环境推演</h3><p>并行观察信息流与讨论线程中的主体互动。</p></div><label>推演轮次<input v-model.number="rounds" type="number" min="1" max="40" required></label><button class="primary" @click="startSimulation" :disabled="busy || !Number.isInteger(rounds) || rounds<1 || rounds>40">开始推演 ↗</button></div>
        <div v-if="run && run.runner_status!=='idle'" class="run-metrics"><div><small>运行状态</small><strong>{{ roundsCompleted && envAlive ? '等待访谈' : status(run.runner_status) }}</strong></div><div><small>推演轮次</small><strong>{{ run.current_round || 0 }} <em>/ {{ run.total_rounds || 0 }}</em></strong></div><div><small>主体行动</small><strong>{{ run.total_actions_count || actions.length }}</strong></div><button v-if="!publicView && run.runner_status==='running' && !roundsCompleted" class="outline" @click="stopSimulation">停止运行</button></div>
        <section v-if="actions.length" class="action-section"><div class="subheading"><h3>主体行动记录</h3><label>互动环境<select v-model="actionFilter"><option value="all">全部环境</option><option value="twitter">信息流</option><option value="reddit">讨论线程</option></select></label></div><div class="action-feed"><article v-for="(action,i) in filteredActions" :key="i"><div class="action-rail"><span>{{ String(action.round_num ?? action.round ?? 0).padStart(2,'0') }}</span></div><div><div class="action-meta"><b>{{ actorName(action) }}</b><span>{{ actionLabel(action.action_type) }}</span><span class="badge">{{ action.platform==='twitter'?'信息流':'讨论线程' }}</span></div><p v-if="actionText(action)">{{ actionText(action) }}</p><details class="action-raw"><summary>核对原始记录</summary><pre>{{ JSON.stringify(action,null,2) }}</pre></details></div></article></div><p class="caption">显示最近最多 200 条行动。记录属于模拟输出，不回写为原始案例事实。</p></section><div v-else-if="profiles.length" class="empty compact"><p>主体已生成。行动记录会在推演运行后出现。</p></div>
        <section v-if="!publicView && profiles.length && (roundsCompleted || canGenerateReport)" class="panel interview-panel"><div class="subheading"><h3>采访模拟主体</h3><span class="badge">{{ envAlive?'环境在线':'环境已关闭' }}</span></div><p class="muted">回答来自模拟角色的设定和经历。{{ envAlive?'可进一步追问其信息、判断和行动理由。':'已结束的环境无法接受新采访；可创建新实验并在运行后采访。' }}</p><form @submit.prevent="interview"><label>选择主体<select v-model.number="actorId"><option v-for="(profile,i) in profiles" :key="i" :value="profile.user_id ?? profile.agent_id ?? i">{{ profile.name || profile.username || '主体 '+i }}</option></select></label><label>采访问题<textarea v-model="interviewText" required rows="3" placeholder="本次推演中，哪些信息影响了你的行动？"></textarea></label><button class="outline" :disabled="busy || !canInterview">采访主体 ↗</button></form><MarkdownText v-if="interviewAnswer" :text="interviewAnswer"/></section>
        <section v-if="interviews.length" class="panel interview-archive"><div class="subheading"><h3>采访档案</h3><span>{{ interviews.length }} 条记录</span></div><p class="muted">记录来自当次运行中的模拟角色。环境关闭后仍可核对既有问答；档案不会生成新的采访回答。</p><article v-for="(item,i) in interviews" :key="i"><div class="action-meta"><b>{{ actorName(item) }}</b><span class="badge">{{ item.platform==='twitter'?'信息流':'讨论线程' }}</span><small>{{ item.timestamp?.replace('T',' ').slice(0,19) }}</small></div><p class="archive-question">{{ item.prompt }}</p><MarkdownText :text="typeof item.response==='string' ? item.response : JSON.stringify(item.response)"/></article></section>
        <div v-if="!publicView && roundsCompleted && envAlive" class="next-step"><p>完成采访后关闭环境，保留运行记录并进入报告阶段。</p><button class="primary" :disabled="busy" @click="closeEnvironment">结束访谈并保存推演 →</button></div>
        <div v-if="canGenerateReport && !report" class="next-step"><p>推演完成，可以继续解释结果与边界。</p><button class="primary" @click="tab='report'">进入研究报告 →</button></div></template>
        </div></details>
      </template>
      <template v-if="tab==='report'">
        <div class="content-heading"><div><span class="eyebrow">报告与复核</span><h2>回到证据，解释推演。</h2><p>结合材料、主体行动与演化关系，解释本次推演的发现。</p></div><button v-if="!publicView && canGenerateReport" class="primary" @click="generateReport" :disabled="busy">{{ report?'重新生成报告':'生成研究报告' }} ↗</button></div>
        <template v-if="report"><div class="report-toolbar"><span class="badge">{{ status(report.status) }}</span><span>{{ date(report.completed_at || report.created_at) }}</span><button class="text-button" @click="download(selected.name+'-推演报告.md',report.markdown_content,'text/markdown')">下载报告 ↓</button></div><p class="info-note">本报告对应当前推演的条件与运行记录。</p><MarkdownText :text="report.markdown_content" class="report-content"/><section v-if="!publicView" class="panel report-chat"><div class="subheading"><h3>追问报告</h3><button class="text-button" :disabled="busy" @click="refreshReportConversation">刷新问答 ↻</button></div><div class="chat-records"><article v-for="(item,i) in chats" :key="i" :class="item.role"><span class="eyebrow">{{ item.role==='user'?'研究者':'研究助手' }}</span><MarkdownText :text="item.content"/><small v-if="item.sources?.filter(Boolean).length">检索问题：{{ item.sources.filter(Boolean).join('；') }}</small></article></div><form @submit.prevent="chat"><label class="sr-only" for="report-question">向报告提问</label><textarea id="report-question" v-model="chatText" required rows="3" maxlength="3000" placeholder="哪些发现来自材料，哪些来自模拟？这个结论依赖什么条件？"></textarea><button class="primary" :disabled="busy || !chatText.trim()">发送追问 ↗</button></form></section><div v-if="publicView" class="report-question-entry"><p>想改变条件、继续提问？从这个案例开始一项自己的推演。</p><button class="primary" @click="goToPolicy">开始我的推演 ↗</button></div></template><div v-else class="empty"><h3>研究报告尚未生成</h3><p>{{ canGenerateReport?'运行记录已就绪，可以生成报告。':'完成主体推演后，系统可以结合图谱和行动记录撰写报告。' }}</p><button class="outline" @click="tab='simulation'">查看推演状态</button></div>
      </template>
    </div>
    <div v-if="!publicView" class="publish-panel"><div><b>公开展示当前成果</b><p>发布后，材料原文、分析和最新推演结果可被访客读取。请先核对内容是否适合公开。</p></div><button class="outline" @click="publishProject" :disabled="busy">发布公开快照 ↗</button></div>
  </template>
</main>
<footer class="footer"><span>策研工作台 <i>/</i> HUB POLICY STUDIO</span><span>从证据出发，为判断提供参考。</span><a :href="sourceUrl" download>源码与许可 ↗</a><span>2026</span></footer>
</div>
<div v-if="newOpen" class="modal-backdrop" @click.self="newOpen=false"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="new-title"><button class="modal-close" @click="newOpen=false" aria-label="关闭新建研究">×</button><span class="eyebrow">导入材料，建立研究</span><h2 id="new-title">建立一项研究</h2><form @submit.prevent="createProject"><label>项目名称<input v-model="draft.name" required maxlength="100" placeholder="用一个具体名称概括研究"></label><fieldset class="mode-choice"><legend>研究入口</legend><label><input type="radio" v-model="draft.mode" value="analysis"><span><b>案例分析</b><small>发现、机制与信息缺口</small></span></label><label><input type="radio" v-model="draft.mode" value="prediction"><span><b>政策推演</b><small>在分析基础上探索变化</small></span></label></fieldset><label>研究问题<textarea v-model="draft.question" required maxlength="3000" rows="3" placeholder="明确想理解的机制，或想推演的政策变化与主体反应。"></textarea></label><label class="upload-zone">导入案例材料<input type="file" accept=".pdf,.docx,.md,.txt,.markdown" multiple @change="changeFiles" required><span>{{ draft.files.length ? draft.files.map(f=>f.name).join('、') : '选择 PDF、DOCX、Markdown 或 TXT' }}</span><small>最多 10 份文件 · 正文合计 10 万字符 · 扫描 PDF 需先识别文字</small></label><fieldset class="knowledge-choice"><legend>选择参考知识 <span>可选</span></legend><label v-for="k in library" :key="k.id"><input type="checkbox" :value="k.id" v-model="draft.libraryIds" :disabled="!isKnowledgeUsable(k)"><span><b>{{ k.title }}</b><small>{{ kinds[k.kind] }} · {{ !isKnowledgeUsable(k)?'待核对，确认后可使用':'不作为案例事实' }}</small></span></label></fieldset><p v-if="error" class="inline-error" role="alert">{{ error }}</p><button class="primary full" :disabled="busy">{{ busy?'正在登记…':'登记材料并进入研究' }} ↗</button></form></section></div>
<div v-if="citation" class="modal-backdrop" @click.self="openCitationClose"><section class="modal citation-modal" role="dialog" aria-modal="true" aria-labelledby="citation-title"><button class="modal-close" @click="openCitationClose" aria-label="关闭原文">×</button><span class="eyebrow">{{ citation.kind }} / {{ citation.id }}</span><h2 id="citation-title">{{ citation.title }}</h2><span v-if="citation.locator" class="badge">{{ citation.locator }}</span><p class="citation-text">{{ citation.text }}</p><a v-if="citation.source" :href="citation.source" target="_blank" rel="noopener noreferrer">打开来源网页 ↗</a></section></div>
</template>
