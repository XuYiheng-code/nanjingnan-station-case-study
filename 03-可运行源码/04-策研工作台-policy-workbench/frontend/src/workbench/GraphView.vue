<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { select, forceSimulation, forceLink, forceManyBody, forceCenter, forceCollide, forceX, forceY, zoom, zoomIdentity, drag } from 'd3'
import './graph.css'
const props = defineProps({graph:Object,title:{type:String,default:'材料关系图'},loading:Boolean,activity:Object,researchActions:Boolean,graphKind:{type:String,default:'source'}})
const emit = defineEmits(['refresh','research'])
const activityText=computed(()=>({queued:'等待推演开始',prepare:'正在准备行动主体',simulate:'多主体正在互动',save:'正在整理演化关系',report:'正在生成报告'}[props.activity?.stage] || '推演正在进行'))
const activityProgress=computed(()=>Number.isFinite(Number(props.activity?.progress))?Math.max(0,Math.min(100,Number(props.activity.progress))):undefined)
const host=ref(null), viewport=ref(null), svgElement=ref(null), selected=ref(null), search=ref(''), category=ref('all'), provenance=ref('all'), showLabels=ref(true), zoomLevel=ref(100), expanded=ref(false), fullscreenBusy=ref(false), listTab=ref('nodes')
const uid='network-'+Math.random().toString(36).slice(2,9)
const palette=['#447ca9','#dc8654','#7e6aaf','#42a29a','#c25a79','#a28b3c','#709645','#8a6d58','#667b9e','#af7143','#598b82','#9d6793']
const nodes=computed(()=>props.graph?.nodes || []), edges=computed(()=>props.graph?.edges || [])
const entityDisplayNames={GovernmentAgency:'政府部门',ManagementCommittee:'管理委员会',Company:'企业',RailwayAuthority:'铁路管理机构',Participant:'参与者',Person:'人物',Organization:'组织',DigitalPlatform:'数字平台',Facility:'场站设施',OperationalKnowledge:'业务知识',AdministrativeArea:'行政地域',CommunityCenterDirector:'社区中心负责人',CenterDirector:'中心负责人',CommunityServiceCenter:'社区服务中心',Resident:'居民',ResidentGroup:'居民群体',ResidentRepresentative:'居民代表',ServiceWindowManager:'服务窗口负责人',ServiceWindowSupervisor:'服务窗口主管',VolunteerCoordinator:'志愿服务协调者',VolunteerOrganization:'志愿组织',
 GovernmentDepartment:'政府部门',
 AdministrativeRegion:'行政区域',
 ServiceEnterprise:'服务企业',
 CoordinationBody:'协调机构或机制',
 PublicUser:'公众用户',
 AssetOwner:'资产权属方',
 OperationalRule:'运营规则',
 PolicyDocument:'政策文件',
 ServiceDomain:'业务领域',
 ProblemCategory:'问题类别',
 WorkflowProcess:'工作流程',
 DataInterface:'数据接口',
 EvidenceRecord:'作业证据记录',
 CoordinationIssue:'协调议题',
 ResourceInput:'资源投入',
 ConstraintCondition:'约束条件',
 TheoreticalConcept:'理论概念',
 SourceDocument:'来源文档',
 UnresolvedQuestion:'待解决问题'
}
const relationDisplayNames={COORDINATES_WITH:'协同联络',INVESTS_IN:'出资合作',CONTRACTS_SERVICE_FROM:'采购或发包服务',HAS_RESPONSIBILITY_FOR:'承担职责',OPERATES:'运营服务',USES:'使用',SUPPORTS_OPERATION:'支持作业',REPORTS_OR_FEEDBACK_TO:'报送反馈',HAS_INFORMATION_INTERFACE:'信息接口状态',DESCRIBES_RULE_OR_PROCESS:'规定或描述流程',DATA_NOT_PROVIDED:'数据尚未提供',INFORMATION_NOT_CONNECTED:'接口尚未打通',PROPOSES_TO:'提出建议',RAISES_CONCERN:'表达关切',RAISES_CONCERNS:'表达关切',RESPONDS_TO:'回应',PARTICIPATES_IN:'参与',PROVIDES_ASSISTANCE:'提供协助',REQUESTS_INFORMATION:'请求信息',REPRESENTS:'代表',WORKS_FOR:'任职于',
 LOCATED_IN:'位于',
 MANAGES:'承担管理职责',
 PROVIDES_SERVICE_IN:'提供服务',
 GOVERNED_BY:'受制度管辖',
 ESTABLISHES:'设立',
 TRIGGERS:'触发',
 DETECTS:'检测或识别',
 CONSTRAINED_BY:'受条件约束',
 FOLLOWS_RULE:'遵循规则',
 HAS_INTERFACE_WITH:'接口关联',
 DATA_NOT_PROVIDED_TO:'数据尚未提供',
 REPORTS_TO:'上报信息',
 INVESTS_RESOURCE_IN:'投入资源',
 MANAGES_SUPPLIER:'管理供应商',
 ADDRESSES_ISSUE:'处理议题',
 PRODUCES_RECORD:'生成作业记录',
 DOCUMENTED_IN:'记载于',
 RAISES_QUESTION:'提出待核问题',
 INFORMS_ANALYSIS:'提供分析框架',
 USES_PLATFORM:'使用平台',
 OWNERSHIP_TRANSFER_PENDING:'移交尚未完成',
 AUDITED_BY:'接受审计',
 INTRODUCES_RESOURCE:'导入资源',
 HAS_ASSET_RECORD:'设备档案',
 NEXT_STEP:'流程衔接'
}
const displayType=code=>entityDisplayNames[code] || code
const displayRelation=code=>relationDisplayNames[code] || code
const typeOf=n=>(n.labels || []).find(x=>!['Entity','Node'].includes(x)) || n.type || n.attributes?.entity_type || '未分类实体'
const types=computed(()=>[...new Set(nodes.value.map(typeOf))].sort().map((name,i)=>({name,color:palette[i%palette.length],count:nodes.value.filter(n=>typeOf(n)===name).length})))
const colorOf=n=>types.value.find(t=>t.name===typeOf(n))?.color || '#667b9e'
const simulated=e=>e.attributes?.data_status==='simulated' || e.attributes?.origin==='simulation'
const nodeMap=computed(()=>Object.fromEntries(nodes.value.map(n=>[n.uuid,n])))
const edgeKind=e=>simulated(e)?'simulation':(e.fact_type || e.name)==='DOCUMENTED_IN'?'trace':'business'
const isKnowledge=computed(()=>props.graphKind==='knowledge')
const edgeKindLabel=e=>isKnowledge.value?'文献关系':({simulation:'推演关系',trace:'来源追溯',business:'业务关系'}[edgeKind(e)])
const edgeCounts=computed(()=>({business:edges.value.filter(e=>edgeKind(e)==='business').length,trace:edges.value.filter(e=>edgeKind(e)==='trace').length,simulation:edges.value.filter(e=>edgeKind(e)==='simulation').length}))
const eligibleEdges=computed(()=>edges.value.filter(e=>provenance.value==='all' || (provenance.value==='source'?!simulated(e):edgeKind(e)===provenance.value)))
const filteredNodes=computed(()=>nodes.value.filter(n=>category.value==='all'||typeOf(n)===category.value))
const filteredEdges=computed(()=>{const ids=new Set(filteredNodes.value.map(n=>n.uuid));return eligibleEdges.value.filter(e=>ids.has(e.source_node_uuid)&&ids.has(e.target_node_uuid))})
const match=n=>!search.value.trim() || [n.name,n.summary,n.uuid,typeOf(n),displayType(typeOf(n))].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())
const listNodes=computed(()=>filteredNodes.value.filter(match))
const listEdges=computed(()=>filteredEdges.value.filter(e=>!search.value.trim() || [e.fact,e.name,e.fact_type,displayRelation(e.fact_type || e.name),nodeMap.value[e.source_node_uuid]?.name,nodeMap.value[e.target_node_uuid]?.name,e.uuid].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())))
const record=computed(()=>selected.value?.kind==='node'?nodeMap.value[selected.value.id]:edges.value.find(e=>e.uuid===selected.value?.id))
const adjacent=computed(()=>selected.value?.kind==='node'?edges.value.filter(e=>e.source_node_uuid===selected.value.id||e.target_node_uuid===selected.value.id):[])
const attributeContainers=new Set(['attribute_evidence','simulation_attributes','simulation_attribute_evidence','source_quote','source_evidence','simulation_source_evidence','source_summaries','alias_evidence','simulation_alias_evidence'])
const metadataFields=new Set(['uuid','uuid_','name','labels','summary','graph_id','group_id','created_at','updated_at','is_actor','data_status','review_status','origin','entity_type','source_id','source_locator','source_graph_id','original_episode_id','episodes','source_node_uuid','target_node_uuid','fact','fact_type','valid_at','invalid_at','expired_at','name_embedding','simulation_review_status','latest_simulation_summary','simulation_id','provenance_method','platform','round','action_type','trace_rowid','target_post_id','actor_id','target_actor_id','interpretation'])
const propertyRows=computed(()=>Object.entries(record.value?.attributes || {}).filter(([key])=>!attributeContainers.has(key)&&!metadataFields.has(key)))
const simulationRows=computed(()=>Object.entries(record.value?.attributes?.simulation_attributes || {}))
const metadataRows=computed(()=>Object.entries({...record.value?.attributes,...Object.fromEntries(['updated_at','valid_at','invalid_at','expired_at'].filter(key=>record.value?.[key]).map(key=>[key,record.value[key]]))}).filter(([key])=>metadataFields.has(key)))
function propertyEvidence(key,isSimulation=false){
 const a=record.value?.attributes || {},proof=(isSimulation?a.simulation_attribute_evidence:a.attribute_evidence)?.[key]
 if(!proof || typeof proof!=='object')return null
 const episode=props.graph?.source_episodes?.[proof.episode_id]
 return {id:proof.episode_id || key,text:proof.source_quote || episode?.text,metadata:episode?.metadata || {},simulated:isSimulation,attribute:key}
}
function sourceEvidence(item,isSimulation=false,field){
 const evidence=item?.attributes?.[field || (isSimulation?'simulation_source_evidence':'source_evidence')]
 if(!Array.isArray(evidence))return []
 return evidence.filter(proof=>proof&&typeof proof==='object').map(proof=>{
  const id=proof.episode_id || proof.source_id,episode=props.graph?.source_episodes?.[id]
  const quote=typeof proof.source_quote==='string'?proof.source_quote:''
  return {id,text:quote || episode?.text,metadata:{...(episode?.metadata || {}),...(proof.source_locator?{source_locator:proof.source_locator}:{})},simulated:isSimulation,direct:true,literal:!!quote,aliasNames:field?.includes('alias_evidence')&&typeof proof.name==='string'?[proof.name]:[],sourceMissing:!episode,quoteMismatch:!!(quote&&episode?.text&&!episode.text.includes(quote))}
 })
}
const sources=computed(()=>{
 const r=record.value;if(!r)return []
 const found=[],seen=new Map()
 const add=source=>{
  if(!source?.text)return
  const kind=source.simulated || (source.edge&&simulated(source.edge)) || source.metadata?.simulation_id?'simulation':'source'
  const key=kind+'|'+(source.id || '')+'|'+source.text
  if(seen.has(key)){const existing=found[seen.get(key)];if(source.direct)existing.direct=true;if(source.attribute)existing.attribute=source.attribute;if(source.aliasNames?.length)existing.aliasNames=[...new Set([...(existing.aliasNames || []),...source.aliasNames])];return}
  seen.set(key,found.length);found.push({...source,key})
 }
 // Material and simulation citations remain separate even when they share text.
 sourceEvidence(r).forEach(add);sourceEvidence(r,true).forEach(add)
 sourceEvidence(r,false,'alias_evidence').forEach(add);sourceEvidence(r,true,'simulation_alias_evidence').forEach(add)
 if(r.attributes?.source_quote && !r.attributes.source_evidence?.some(proof=>proof.source_quote===r.attributes.source_quote && (proof.source_id===r.attributes.source_id || proof.episode_id===r.attributes.source_id))){const episode=props.graph?.source_episodes?.[r.attributes.source_id];add({id:r.attributes.source_id || r.uuid,text:r.attributes.source_quote,metadata:{...(episode?.metadata || {}),source_locator:r.attributes.source_locator || episode?.metadata?.source_locator},simulated:selected.value.kind==='edge'&&simulated(r),direct:true,literal:true})}
 propertyRows.value.forEach(([key])=>add(propertyEvidence(key)))
 simulationRows.value.forEach(([key])=>add(propertyEvidence(key,true)))
 const relevant=selected.value.kind==='edge'?[r]:adjacent.value
 relevant.forEach(e=>{
  sourceEvidence(e).forEach(proof=>add({...proof,direct:selected.value.kind==='edge'}))
  sourceEvidence(e,true).forEach(proof=>add({...proof,direct:selected.value.kind==='edge'}))
  ;(e.episodes || []).forEach(id=>{
   const episode=props.graph?.source_episodes?.[id];if(!episode?.text)return
   const kind=simulated(e)||episode.metadata?.simulation_id?'simulation':'source'
   // A literal citation from the same episode already provides a precise entry.
   if(found.some(proof=>proof.id===id&&(proof.simulated || (proof.edge&&simulated(proof.edge)) || proof.metadata?.simulation_id?'simulation':'source')===kind))return
   add({id,...episode,edge:e})
  })
 })
 return found
})
const neighboringNode=e=>nodeMap.value[e.source_node_uuid===record.value?.uuid?e.target_node_uuid:e.source_node_uuid]
const sourceLabel=s=>s.simulated || (s.edge&&simulated(s.edge)) || s.metadata?.simulation_id?'模拟记录':(isKnowledge.value || props.title==='文献概念图'?'文献原文':'案例材料原文')
const relationName=e=>e.fact_type || e.name || '未注明类型'
const short=(text,max=16)=>String(text || '').length>max?String(text).slice(0,max)+'…':String(text || '')
const nameLines=(text,compact=false)=>{const name=short(text,compact?14:15),length=compact?5:8;return name.match(new RegExp('.{1,'+length+'}','g')) || ['']}
const valueText=v=>typeof v==='object'?JSON.stringify(v,null,2):String(v ?? '—')
let layout, zoomBehavior, rootSelection, content, nodeSelection, linkSelection, labelSelection, observer, previousFocus
const storedPositions=new Map()
let renderNodes=[],renderEdges=[],lastWidth=0,lastHeight=0,currentScale=1,hoveredId=null,overviewLabelIds=new Set()
function choose(kind,id){selected.value={kind,id};syncHighlight()}
function research(intent){
 const item=record.value;if(!props.researchActions || !item || !selected.value)return
 // Only the selected record's direct quotation may travel to a research draft.
 const directProofs=sourceEvidence(item)
 const proof=directProofs.find(value=>value.literal && !value.quoteMismatch)
 const directQuote=typeof item.attributes?.source_quote==='string'?item.attributes.source_quote:''
 const directEpisode=props.graph?.source_episodes?.[item.attributes?.source_id]
 const quote=proof?.text || (directQuote && !directProofs.some(value=>value.text===directQuote && value.quoteMismatch) && (!directEpisode?.text || directEpisode.text.includes(directQuote))?directQuote:'')
 emit('research',{intent,kind:selected.value.kind,graph_id:props.graph?.graph_id || '',record_id:item.uuid,name:selected.value.kind==='node'?item.name:[nodeMap.value[item.source_node_uuid]?.name,nodeMap.value[item.target_node_uuid]?.name].join(' → '),summary:selected.value.kind==='node'?item.summary:item.fact,scope:isKnowledge.value?'reference_knowledge':(simulated(item)?'simulation':'case_material'),source_quote:quote,source_locator:proof?.metadata?.source_locator || item.attributes?.source_locator || ''})
}
function clearSelection(){selected.value=null;syncHighlight()}
function edgeActive(e){if(!selected.value)return true;if(selected.value.kind==='edge')return e.uuid===selected.value.id;return e.source.id===selected.value.id || e.target.id===selected.value.id}
function nodeActive(n){if(!selected.value)return match(n.raw);if(selected.value.kind==='node')return n.id===selected.value.id || renderEdges.some(e=>edgeActive(e)&&(e.source.id===n.id || e.target.id===n.id));const e=renderEdges.find(e=>e.uuid===selected.value.id);return e?.source.id===n.id || e?.target.id===n.id}
function syncHighlight(){
 nodeSelection?.attr('opacity',n=>nodeActive(n)?1:.16).select('.network-node-disc').attr('stroke',n=>selected.value?.kind==='node'&&selected.value.id===n.id?'#243c4b':'#fff').attr('stroke-width',n=>selected.value?.kind==='node'&&selected.value.id===n.id?4:2.5)
 linkSelection?.attr('opacity',e=>edgeActive(e)&&(!search.value||match(e.source.raw)||match(e.target.raw)) ? .85 : .1).attr('stroke-width',e=>selected.value&&edgeActive(e)?2.5:1.3)
 labelSelection?.attr('opacity',e=>edgeActive(e)?1:.12).style('display',e=>showLabels.value && (renderEdges.length<=45 || (selected.value && edgeActive(e)))?null:'none')
 syncReadableNames()
}
function syncReadableNames(){
 if(!nodeSelection)return
 const large=renderNodes.length>40,scale=Math.max(.12,currentScale),font=large?Math.max(14,11/scale):14
 const occupied=[],visible=new Set(),focused=!!selected.value||!!search.value.trim(),allNames=!large||scale>=.9
 // Overview labels use actual degree, with overlap removed. All records remain
 // available through selection, search, hover, keyboard and the parallel list.
 if(large&&!allNames&&!focused){
  const ordered=renderNodes.filter(n=>overviewLabelIds.has(n.id)).sort((a,b)=>b.degree-a.degree||a.id.localeCompare(b.id))
  ordered.forEach(n=>{const lines=nameLines(n.raw.name,viewport.value.clientWidth<500),width=Math.max(...lines.map(line=>line.length))*font,height=lines.length*font*1.2,radius=Math.max(n.radius,4.5/scale),box={left:n.x-width/2-7/scale,right:n.x+width/2+7/scale,top:n.y+radius+6/scale,bottom:n.y+radius+6/scale+height};if(!occupied.some(b=>box.left<b.right&&box.right>b.left&&box.top<b.bottom&&box.bottom>b.top)){visible.add(n.id);occupied.push(box)}})
 }
 nodeSelection.select('.network-node-disc').attr('r',n=>large?Math.max(n.radius,4.5/scale):n.radius)
 nodeSelection.select('text').style('font-size',font+'px').attr('y',n=>(large?Math.max(n.radius,4.5/scale):n.radius)+(large?font+3/scale:18)).attr('stroke-width',large?2/scale:4).style('display',n=>allNames||n.id===hoveredId||(focused&&nodeActive(n))||visible.has(n.id)?null:'none').selectAll('tspan').attr('dy',(_,i)=>i?font*1.15:0)
 if(large){const relationFont=Math.max(10,10/scale);labelSelection?.select('text').style('font-size',relationFont+'px');labelSelection?.select('rect').attr('x',e=>-(short(displayRelation(relationName(e)),13).length*relationFont+14/scale)/2).attr('y',-relationFont).attr('width',e=>short(displayRelation(relationName(e)),13).length*relationFont+14/scale).attr('height',relationFont*2)}
}
function edgeGeometry(e){
 const s=e.source,t=e.target,dx=t.x-s.x,dy=t.y-s.y,d=Math.hypot(dx,dy)||1
 if(s.id===t.id){const radius=35+e.indexInPair*13;return {path:`M${s.x+8},${s.y-12} C${s.x+radius*2},${s.y-radius*2} ${s.x+radius*2},${s.y+radius*2} ${s.x+10},${s.y+12}`,x:s.x+radius*1.6,y:s.y}}
 const offset=e.curve*Math.min(210,d*.55);const cx=(s.x+t.x)/2-dy/d*offset,cy=(s.y+t.y)/2+dx/d*offset
 const atx=t.x-cx,aty=t.y-cy,atd=Math.hypot(atx,aty)||1;const endx=t.x-atx/atd*(t.radius+5),endy=t.y-aty/atd*(t.radius+5)
 const stx=cx-s.x,sty=cy-s.y,std=Math.hypot(stx,sty)||1;const startx=s.x+stx/std*(s.radius+3),starty=s.y+sty/std*(s.radius+3)
 return {path:`M${startx},${starty} Q${cx},${cy} ${endx},${endy}`,x:(s.x+2*cx+t.x)/4,y:(s.y+2*cy+t.y)/4}
}
function tick(){
 nodeSelection?.attr('transform',n=>`translate(${n.x},${n.y})`)
 linkSelection?.attr('d',e=>edgeGeometry(e).path)
 labelSelection?.attr('transform',e=>{const p=edgeGeometry(e);return `translate(${p.x},${p.y})`})
 renderNodes.forEach(n=>storedPositions.set(n.id,{x:n.x,y:n.y,fx:n.fx,fy:n.fy}))
 syncReadableNames()
}
function fit(){
 if(!rootSelection || !renderNodes.length)return
 const width=viewport.value.clientWidth,height=viewport.value.clientHeight
 const xs=renderNodes.map(n=>n.x),ys=renderNodes.map(n=>n.y);const minx=Math.min(...xs)-90,maxx=Math.max(...xs)+90,miny=Math.min(...ys)-80,maxy=Math.max(...ys)+80
 const scale=Math.max(.12,Math.min(1.5,(width-55)/(maxx-minx),(height-65)/(maxy-miny)))
 rootSelection.call(zoomBehavior.transform,zoomIdentity.translate(width/2-scale*(maxx+minx)/2,height/2-scale*(maxy+miny)/2).scale(scale))
}
function adjustZoom(amount){rootSelection?.call(zoomBehavior.scaleBy,amount)}
function resetLayout(){storedPositions.clear();render(true)}
function keyboard(e){
 if(e.target!==svgElement.value)return
 if(['+','='].includes(e.key)){e.preventDefault();adjustZoom(1.25)}else if(e.key==='-'){e.preventDefault();adjustZoom(.8)}else if(e.key==='0'){e.preventDefault();fit()}else if(e.key.startsWith('Arrow')){e.preventDefault();const t=select(svgElement.value).property('__zoom');rootSelection.call(zoomBehavior.translateBy,e.key==='ArrowLeft'?60/t.k:e.key==='ArrowRight'?-60/t.k:0,e.key==='ArrowUp'?60/t.k:e.key==='ArrowDown'?-60/t.k:0)}
}
function render(reset=false){
 if(!svgElement.value || !viewport.value?.clientWidth)return
 layout?.stop();const width=viewport.value.clientWidth,height=viewport.value.clientHeight || 620
 if(lastWidth && (Math.abs(lastWidth-width)>60 || Math.abs(lastHeight-height)>150))storedPositions.clear()
 lastWidth=width;lastHeight=height;const compact=width<500
 const degree={};filteredEdges.value.forEach(e=>{degree[e.source_node_uuid]=(degree[e.source_node_uuid]||0)+1;degree[e.target_node_uuid]=(degree[e.target_node_uuid]||0)+1})
 renderNodes=filteredNodes.value.map(n=>({id:n.uuid,raw:n,degree:degree[n.uuid]||0,radius:13+Math.min(12,Math.sqrt(degree[n.uuid]||0)*2),...(reset?{}:storedPositions.get(n.uuid))}))
 overviewLabelIds=new Set([...renderNodes].sort((a,b)=>b.degree-a.degree||a.id.localeCompare(b.id)).slice(0,compact?7:12).map(n=>n.id));hoveredId=null
 const counts={},indices={};filteredEdges.value.forEach(e=>{const k=[e.source_node_uuid,e.target_node_uuid].sort().join('|');counts[k]=(counts[k]||0)+1})
 renderEdges=filteredEdges.value.map(e=>{const k=[e.source_node_uuid,e.target_node_uuid].sort().join('|'),index=indices[k]||0;indices[k]=index+1;return {...e,source:e.source_node_uuid,target:e.target_node_uuid,indexInPair:index,pairCount:counts[k],curve:(index-(counts[k]-1)/2)*.5*(e.source_node_uuid>e.target_node_uuid?-1:1)}})
 rootSelection=select(svgElement.value).attr('viewBox',`0 0 ${width} ${height}`);rootSelection.selectAll('*').remove()
 const defs=rootSelection.append('defs');['source','simulation','trace'].forEach((kind,i)=>defs.append('marker').attr('id',uid+'-'+kind).attr('viewBox','0 -4 8 8').attr('refX',7).attr('refY',0).attr('markerWidth',7).attr('markerHeight',7).attr('orient','auto').append('path').attr('d','M0,-4L8,0L0,4').attr('fill',['#8195a8','#bd7443','#a4adb0'][i]))
 content=rootSelection.append('g').attr('class','network-content')
 zoomBehavior=zoom().extent([[0,0],[width,height]]).scaleExtent([.12,8]).on('zoom',event=>{content.attr('transform',event.transform);currentScale=event.transform.k;zoomLevel.value=Math.round(currentScale*100);syncReadableNames()})
 rootSelection.call(zoomBehavior).on('dblclick.zoom',null).on('click.clear',event=>{if(event.target===svgElement.value)clearSelection()})
 const edgeGroups=content.append('g').selectAll('g').data(renderEdges,e=>e.uuid).join('g').attr('class','network-edge').attr('data-id',e=>e.uuid).attr('data-kind',edgeKind)
 linkSelection=edgeGroups.append('path').attr('class','network-link').attr('fill','none').attr('stroke',e=>edgeKind(e)==='trace'?'#a4adb0':simulated(e)?'#bd7443':'#8195a8').attr('stroke-dasharray',e=>simulated(e)?'5 4':null).attr('marker-end',e=>`url(#${uid}-${edgeKind(e)==='trace'?'trace':simulated(e)?'simulation':'source'})`)
 edgeGroups.append('path').attr('class','network-edge-hit').attr('fill','none').attr('stroke','transparent').attr('stroke-width',12).on('click',(event,e)=>{event.stopPropagation();choose('edge',e.uuid)})
 labelSelection=edgeGroups.append('g').attr('class','network-edge-label').on('click',(event,e)=>{event.stopPropagation();choose('edge',e.uuid)})
 labelSelection.append('rect').attr('x',e=>-Math.min(140,short(displayRelation(relationName(e)),13).length*10+14)/2).attr('y',-10).attr('width',e=>Math.min(140,short(displayRelation(relationName(e)),13).length*10+14)).attr('height',20).attr('rx',3).attr('fill','#fff').attr('opacity',.95)
 labelSelection.append('text').attr('text-anchor','middle').attr('dy','.32em').attr('fill',e=>simulated(e)?'#995b32':'#566d7d').attr('font-size',10).text(e=>short(displayRelation(relationName(e)),13))
 labelSelection.append('title').text(e=>relationName(e)+'：'+e.fact)
 nodeSelection=content.append('g').selectAll('g').data(renderNodes,n=>n.id).join('g').attr('class','network-node graph-node').attr('data-id',n=>n.id).attr('tabindex',0).attr('role','button').attr('aria-label',n=>`查看${n.raw.name}，${displayType(typeOf(n.raw))}`).on('click',(event,n)=>{event.stopPropagation();choose('node',n.id)}).on('keydown',(event,n)=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose('node',n.id)}})
 nodeSelection.append('circle').attr('r',n=>Math.max(24,n.radius+4)).attr('fill','transparent')
 nodeSelection.append('circle').attr('class','network-node-disc').attr('r',n=>n.radius).attr('fill',n=>colorOf(n.raw)).attr('stroke','#fff').attr('stroke-width',2.5)
 nodeSelection.append('text').attr('text-anchor','middle').attr('y',n=>n.radius+18).attr('font-size',14).attr('fill','#283b43').attr('paint-order','stroke').attr('stroke','#fff').attr('stroke-width',4).selectAll('tspan').data(n=>nameLines(n.raw.name,compact)).join('tspan').attr('x',0).attr('dy',(_,i)=>i?16:0).text(line=>line)
 nodeSelection.append('title').text(n=>`${n.raw.name}\n${displayType(typeOf(n.raw))}（${typeOf(n.raw)}） · ${degree[n.id]||0} 条关联\n拖动固定位置，双击释放`)
 nodeSelection.on('mouseenter',(_,n)=>{hoveredId=n.id;syncReadableNames()}).on('mouseleave',()=>{hoveredId=null;syncReadableNames()}).on('focus',(_,n)=>{hoveredId=n.id;syncReadableNames()}).on('blur',()=>{hoveredId=null;syncReadableNames()})
 nodeSelection.call(drag().clickDistance(4).on('start',(event,n)=>{event.sourceEvent.stopPropagation();if(!event.active)layout.alphaTarget(.1).restart();n.fx=n.x;n.fy=n.y}).on('drag',(event,n)=>{n.fx=event.x;n.fy=event.y}).on('end',(event,n)=>{if(!event.active)layout.alphaTarget(0);storedPositions.set(n.id,{x:n.x,y:n.y,fx:n.fx,fy:n.fy})})).on('dblclick',(event,n)=>{event.stopPropagation();n.fx=null;n.fy=null;layout.alpha(.25).restart()})
 // Small research graphs include isolated knowledge nodes: keep them close enough
 // to read at the initial fit, while reserving space for two-line node names.
 const smallGraph=renderNodes.length<=40
 layout=forceSimulation(renderNodes).force('link',forceLink(renderEdges).id(n=>n.id).distance(e=>(smallGraph?(compact?95:115):(compact?85:110))+Math.min(smallGraph?85:(compact?70:100),e.pairCount*(smallGraph?6:(compact?8:10)))).strength(smallGraph?.18:.18)).force('charge',forceManyBody().strength(smallGraph?(compact?-120:-180):(compact?-150:-230))).force('center',forceCenter(width/2,height/2)).force('collision',forceCollide().radius(n=>n.radius+(smallGraph?(compact?34:36):(compact?25:30))).iterations(3)).force('x',forceX(width/2).strength(smallGraph?(compact?.2:.11):(compact?.12:.1))).force('y',forceY(height/2).strength(smallGraph?(compact?.08:.18):(compact?.1:.12))).stop()
 for(let i=0;i<240;i++)layout.tick();tick();edgeGroups.select('.network-edge-hit').attr('d',e=>edgeGeometry(e).path)
 layout.on('tick',()=>{tick();edgeGroups.select('.network-edge-hit').attr('d',e=>edgeGeometry(e).path)}).alpha(.08).restart()
 fit();syncHighlight()
}
async function fullscreen(){
 if(fullscreenBusy.value)return
 fullscreenBusy.value=true
 try{
  if(expanded.value){if(document.fullscreenElement)await document.exitFullscreen();expanded.value=false;await nextTick();render();previousFocus?.focus();return}
  previousFocus=document.activeElement;expanded.value=true;try{await host.value.requestFullscreen()}catch{}await nextTick();render()
 }finally{fullscreenBusy.value=false}
}
function fullscreenChanged(){expanded.value=!!document.fullscreenElement;nextTick(()=>render())}
function escape(e){if(e.key==='Escape'&&expanded.value&&!document.fullscreenElement){expanded.value=false;nextTick(()=>render());previousFocus?.focus()}}
watch(()=>props.graph,()=>{selected.value=null;category.value='all';provenance.value='all';search.value='';storedPositions.clear();showLabels.value=edges.value.length<=45;nextTick(()=>render())})
watch([category,provenance],()=>{selected.value=null;nextTick(()=>render())})
watch(search,()=>{selected.value=null;syncHighlight()})
watch(showLabels,syncHighlight)
onMounted(()=>{observer=new ResizeObserver(()=>{if(viewport.value?.clientWidth)render()});observer.observe(viewport.value);document.addEventListener('fullscreenchange',fullscreenChanged);document.addEventListener('keydown',escape);nextTick(()=>render())})
onUnmounted(()=>{layout?.stop();observer?.disconnect();document.removeEventListener('fullscreenchange',fullscreenChanged);document.removeEventListener('keydown',escape)})
</script>
<template>
<section ref="host" class="graph-explorer" :class="{'is-expanded':expanded}" :aria-label="title">
 <header class="network-heading"><div><span class="eyebrow">可探索的知识网络</span><h3>{{ title }}</h3><p>{{ nodes.length }} 个节点 · {{ edges.length }} 条关系 <span v-if="provenance!=='all'||category!=='all'"> / 当前显示 {{ filteredNodes.length }} 个节点、{{ filteredEdges.length }} 条关系</span></p><p v-if="edges.length" class="network-relation-counts"><span>{{ isKnowledge?'文献关系':'业务关系' }} {{ edgeCounts.business }}</span><span v-if="edgeCounts.trace">来源追溯 {{ edgeCounts.trace }}</span><span v-if="edgeCounts.simulation">推演关系 {{ edgeCounts.simulation }}</span></p></div><div class="network-tools"><button :disabled="loading" @click="emit('refresh')" aria-label="刷新图谱">↻ <span>刷新</span></button><button :disabled="fullscreenBusy" @click="fullscreen" :aria-label="expanded?'退出图谱全屏':'图谱全屏'">{{ expanded?'退出全屏':'全屏' }}</button></div></header>
 <div v-if="activity" class="network-activity" role="status"><span class="activity-dot"></span><span>{{ activityText }}</span><progress :value="activityProgress" max="100" aria-label="推演任务进度"></progress><small v-if="activityProgress!==undefined">{{ activityProgress }}%</small></div>
 <div class="network-filters"><label>查找节点<input v-model="search" placeholder="名称、类型或编号" :id="uid+'-search'"></label><label>实体类别<select v-model="category" aria-label="实体类别"><option value="all">全部类别</option><option v-for="t in types" :key="t.name" :value="t.name" :title="t.name">{{ displayType(t.name) }} · {{ t.count }}</option></select></label><label>关系来源<select v-model="provenance" aria-label="关系来源"><option value="all">全部关系</option><option value="source">{{ isKnowledge?'文献关系':'原始材料关系' }}</option><option v-if="!isKnowledge" value="business">业务关系</option><option v-if="!isKnowledge" value="trace">来源追溯</option><option v-if="!isKnowledge" value="simulation">推演关系</option></select></label><label class="network-label-toggle"><input v-model="showLabels" type="checkbox">显示关系标签</label></div>
 <div class="network-body"><div class="network-stage"><div ref="viewport" class="network-viewport graph-canvas"><svg ref="svgElement" class="network-svg" role="group" tabindex="0" :aria-label="title+'，可拖动节点、缩放平移。键盘加减缩放、方向键平移、0适配。下方列表提供相同内容。'" @keydown="keyboard"></svg><div v-if="!filteredNodes.length" class="network-empty">当前筛选没有节点</div><div class="network-zoom"><button @click="adjustZoom(1.25)" aria-label="放大图谱">＋</button><span>{{ zoomLevel }}%</span><button @click="adjustZoom(.8)" aria-label="缩小图谱">−</button><button @click="fit" aria-label="适配图谱">适配</button><button @click="resetLayout" aria-label="重新布局图谱">重排</button></div></div><p v-if="filteredNodes.length>40" class="network-overview-note" role="status">{{ selected?'当前突出选中节点的关联邻域，其余节点保留在全览中。':'全览保留全部节点，优先标注连接较多的节点。选中或搜索可查看名称与邻域。' }}</p><div class="network-legend"><button v-for="t in types" :key="t.name" :aria-pressed="category===t.name" :title="t.name" @click="category=category===t.name?'all':t.name"><i :style="{background:t.color}"></i>{{ displayType(t.name) }} <small>{{ t.count }}</small></button></div><div class="network-provenance"><span><i class="source-line"></i>{{ isKnowledge?'文献观点':'材料中的业务关系' }}</span><span v-if="edgeCounts.trace"><i class="trace-line"></i>来源追溯</span><span v-if="!isKnowledge"><i class="simulation-line"></i>推演关系</span><small>箭头表示关系方向；连线不直接代表因果。</small></div><p class="network-help">滚轮或按钮缩放 · 拖动空白平移 · 拖动节点固定位置，双击释放。搜索高亮匹配节点，类别筛选隐藏其它类别。</p></div>
 <aside class="network-sidebar"><div v-if="record" class="network-inspector"><div class="inspector-header"><span class="eyebrow">{{ selected.kind==='node'?'节点详情':'关系详情' }}</span><button @click="clearSelection" aria-label="关闭图谱详情">×</button></div><template v-if="selected.kind==='node'"><h3>{{ record.name }}</h3><span class="network-type-badge" :title="typeOf(record)" :style="{'--type-color':colorOf(record)}">{{ displayType(typeOf(record)) }}</span><p class="detail-count">{{ adjacent.length }} 条关联关系</p><p v-if="isKnowledge && (record.attributes?.source_filename || record.attributes?.source_id)" class="network-reference-origin">来源：{{ record.attributes.source_filename || record.attributes.source_id }}</p><p v-if="isKnowledge" class="network-reference-note">参考知识 · {{ record.attributes?.data_status==='model_generated' ? '文献概念，由模型整理' : '已登记的知识条目，需核对来源与适用范围' }}；用于分析与设定，尚未构成案例事实。</p><h4>{{ isKnowledge && record.attributes?.data_status!=='model_generated' ? '知识内容摘要' : '模型整理摘要' }}</h4><p>{{ record.summary || '没有提供摘要。' }}</p></template><template v-else><h3>{{ nodeMap[record.source_node_uuid]?.name }} → {{ nodeMap[record.target_node_uuid]?.name }}</h3><span class="network-type-badge" :class="{'is-simulated':simulated(record)}">{{ edgeKindLabel(record) }}</span><p v-if="isKnowledge" class="network-reference-note">文献观点 · 模型整理的参考关系，需结合原文判断适用范围。</p><h4>关系类型</h4><p :title="relationName(record)">{{ displayRelation(relationName(record)) }}<small class="raw-relation-code">{{ relationName(record) }}</small></p><h4>模型整理的关系说明</h4><p>{{ record.fact }}</p></template><section v-if="researchActions" class="network-research-actions"><p>将选中内容带入草稿，核对后再提交。</p><button type="button" @click="research('analysis')">带入案例提问 ↗</button><button type="button" @click="research('simulation')">带入推演设定 ↗</button></section><dl class="network-metadata"><dt>UUID</dt><dd>{{ record.uuid }}</dd><template v-if="record.created_at"><dt>生成时间</dt><dd>{{ record.created_at }}</dd></template><template v-if="record.labels?.length"><dt>全部标签</dt><dd>{{ record.labels.join('、') }}</dd></template></dl><details v-if="propertyRows.length || simulationRows.length || metadataRows.length" class="network-attributes"><summary>查看完整属性</summary><section v-if="propertyRows.length" class="network-property-group"><h4>{{ isKnowledge?'文献信息':(simulated(record)?'推演记录属性':'材料属性') }}</h4><article v-for="[key,value] in propertyRows" :key="key" class="network-property"><b>{{ key }}</b><p>{{ valueText(value) }}</p><details v-if="propertyEvidence(key)?.text" class="property-proof"><summary>核对属性原文 · {{ sourceLabel(propertyEvidence(key)) }}</summary><small>{{ propertyEvidence(key).id }}</small><p>{{ propertyEvidence(key).text }}</p></details><small v-else class="muted">旧记录未附逐项引文，请结合来源核对。</small></article></section><section v-if="simulationRows.length" class="network-property-group simulation-properties"><h4>模拟属性 · 模型生成</h4><p class="caption">仅属于模拟记录，与材料属性分别保留。</p><article v-for="[key,value] in simulationRows" :key="key" class="network-property"><b>{{ key }}</b><p>{{ valueText(value) }}</p><details v-if="propertyEvidence(key,true)?.text" class="property-proof"><summary>核对模拟属性来源 · 模拟记录</summary><small>{{ propertyEvidence(key,true).id }}</small><p>{{ propertyEvidence(key,true).text }}</p></details><small v-else class="muted">未附逐项模拟来源。</small></article></section><section v-if="metadataRows.length" class="network-property-group"><h4>记录元数据</h4><dl><template v-for="[key,value] in metadataRows" :key="key"><dt>{{ key }}</dt><dd>{{ valueText(value) }}</dd></template></dl></section></details><section v-if="selected.kind==='node' && adjacent.length" class="network-neighbors"><h4>关联邻域 <span>{{ adjacent.length }}</span></h4><article v-for="edge in adjacent" :key="edge.uuid"><button class="neighbor-node" @click="choose('node',neighboringNode(edge)?.uuid)"><i :style="{background:colorOf(neighboringNode(edge) || {})}"></i>{{ neighboringNode(edge)?.name }}</button><button class="neighbor-relation" :title="relationName(edge)" @click="choose('edge',edge.uuid)">{{ edge.source_node_uuid===record.uuid?'→':'←' }} {{ displayRelation(relationName(edge)) }}</button></article></section><section class="network-evidence"><h4>{{ selected.kind==='node' && !sources.some(s=>s.direct||s.attribute)?'关联关系的来源':'来源与原文核验' }}</h4><p v-if="!sources.length" class="muted">当前图谱未附来源正文，请回到材料核对。</p><details v-for="s in sources" :key="s.key || s.id" class="edge-sources"><summary><span v-if="s.aliasNames?.length">名称依据 · {{ s.aliasNames.join('、') }} · </span>{{ sourceLabel(s) }} · {{ s.metadata?.source_locator || short(s.id,12) }}</summary><small>{{ s.id }}<span v-if="s.literal"> · 逐字引文</span></small><p>{{ s.text }}</p><small v-if="s.quoteMismatch" class="evidence-check-note">该引文与附带来源片段不一致，请回到材料核对。</small><small v-else-if="s.sourceMissing" class="evidence-check-note">当前图谱保留了引用，未附该来源全文。</small></details></section></div><div v-else class="inspector-placeholder"><span class="eyebrow">检查节点与关系</span><h3>探索实体与关系。</h3><p>选择节点探索关联邻域；选择连线查看关系方向与原文依据。</p><p v-if="filteredNodes.length>40" class="network-density-note">全览呈现全部节点。选择节点查看关联邻域，或使用搜索、类别筛选和下方列表；缩放后可阅读更多名称。</p><p v-else-if="edges.length>45" class="network-density-note">选择节点查看邻域；勾选关系标签后，在选中的邻域显示。</p></div>
 <div class="network-list"><div class="network-list-tabs"><button :class="{active:listTab==='nodes'}" @click="listTab='nodes'">节点 {{ listNodes.length }}</button><button :class="{active:listTab==='edges'}" @click="listTab='edges'">关系 {{ listEdges.length }}</button></div><div class="node-list" v-if="listTab==='nodes'"><button v-for="n in listNodes" :key="n.uuid" :class="{active:selected?.kind==='node'&&selected.id===n.uuid}" @click="choose('node',n.uuid)"><i :style="{background:colorOf(n)}"></i><b>{{ n.name }}</b><small :title="typeOf(n)">{{ displayType(typeOf(n)) }}{{ isKnowledge && n.attributes?.source_filename ? ' · '+n.attributes.source_filename : '' }}</small></button></div><div class="network-edge-list" v-else><button v-for="e in listEdges" :key="e.uuid" @click="choose('edge',e.uuid)" :class="{active:selected?.kind==='edge'&&selected.id===e.uuid}"><b>{{ nodeMap[e.source_node_uuid]?.name }} → {{ nodeMap[e.target_node_uuid]?.name }}</b><span :title="relationName(e)">{{ short(displayRelation(relationName(e)),35) }}</span><small>{{ edgeKindLabel(e) }}</small></button></div></div>
 </aside></div>
</section>
</template>
