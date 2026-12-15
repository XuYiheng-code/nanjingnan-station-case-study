// Reference knowledge stays separate from case facts and simulation participants.
const text = value => typeof value === 'string' ? value : ''
const quoteOf = value => typeof value === 'string' ? value : text(value?.text || value?.quote)
const list = value => Array.isArray(value) ? value : []
const key = (...parts) => parts.map(part => encodeURIComponent(String(part ?? ''))).join(':')

export function buildKnowledgeGraph(entries = [], maps = []) {
 const selected = list(entries).filter(entry => entry && typeof entry === 'object')
 const sourceIds = new Set(selected.map(entry => entry.source_id).filter(Boolean))
 const graph = {graph_id:'reference-knowledge',scope:'reference_knowledge',nodes:[],edges:[],source_episodes:{}}
 const represented = new Set()
 function attributes(item, namespace, index, sources, sourceEpisodes = {}) {
  const source = sources.find(value => value.id === item.source_id) || {}
  const quote = quoteOf(item.source_quote)
  const locator = item.source_locator || item.source_chunk?.locator || item.source_quote?.locator || ''
  const filename = item.source_filename || source.filename || ''
  const proofs = [],seen = new Set()
  const addProof = (proof, ordinal) => {
   const originalId = proof.episode_id || proof.source_id || ''
   const episode = sourceEpisodes[originalId] || {}
   const proofSourceId = proof.source_id || episode.metadata?.source_id || item.source_id
   if (proofSourceId && proofSourceId !== item.source_id && !sourceIds.has(proofSourceId)) return
   const excerpt = quoteOf(proof.source_quote) || text(episode.text)
   if (!excerpt) return
   const proofLocator = proof.source_locator || episode.metadata?.source_locator || locator
   const fingerprint = key(originalId,proofSourceId,proofLocator,excerpt)
   if (seen.has(fingerprint)) return
   seen.add(fingerprint)
   const episodeId = key(namespace,'excerpt',index,ordinal)
   graph.source_episodes[episodeId] = {id:episodeId,text:text(episode.text) || excerpt,metadata:{...(episode.metadata || {}),source_id:proofSourceId,source_locator:proofLocator,source_filename:episode.metadata?.source_filename || filename,scope:'reference_knowledge'}}
   proofs.push({episode_id:episodeId,original_episode_id:originalId,source_id:proofSourceId,source_quote:excerpt,source_locator:proofLocator})
  }
  list(item.source_evidence || item.attributes?.source_evidence).forEach(addProof)
  list(item.episodes).forEach((episodeId,ordinal)=>addProof({episode_id:episodeId},'episode-'+ordinal))
  // Each excerpt receives its own identity; sharing a document never merges quotes.
  if (quote && !proofs.some(proof=>proof.source_quote===quote && proof.source_locator===locator)) addProof({source_id:item.source_id,source_quote:quote,source_locator:locator},'direct')
  return {scope:'reference_knowledge',origin:'reference_knowledge',data_status:'model_generated',review_status:item.review_status || 'model_generated',is_actor:false,source_id:item.source_id,source_quote:quote,source_locator:locator,source_filename:filename,source_url:item.source_url || '',source_evidence:proofs}
 }
 list(maps).forEach((map,mapIndex) => {
  if (!map || typeof map !== 'object') return
  const namespace = key('knowledge-map',map.id || mapIndex,mapIndex)
  const sources = list(map.sources)
  const names = new Map()
  list(map.concepts).forEach((concept,index) => {
   if (!concept || !sourceIds.has(concept.source_id) || !text(concept.name)) return
   const uuid = key(namespace,'concept',index)
   const attrs = attributes(concept,namespace,'concept-'+index,sources,map.source_episodes)
   graph.nodes.push({uuid,name:concept.name,summary:text(concept.description),labels:['TheoreticalConcept'],attributes:attrs,episodes:attrs.source_evidence.map(proof=>proof.episode_id),created_at:map.created_at})
   represented.add(concept.source_id)
   const options = names.get(concept.name) || []
   options.push({uuid,source_id:concept.source_id});names.set(concept.name,options)
  })
  function endpoint(name,sourceId) {
   // Same-name concepts in different documents must never overwrite each other.
   const options = (names.get(name) || []).filter(node=>node.source_id === sourceId)
   return options.length === 1 ? options[0].uuid : null
  }
  list(map.relations).forEach((relation,index) => {
   if (!relation || !sourceIds.has(relation.source_id)) return
   const source = endpoint(relation.source,relation.source_id),target = endpoint(relation.target,relation.source_id)
   if (!source || !target) return
   const attrs = attributes(relation,namespace,'relation-'+index,sources,map.source_episodes)
   graph.edges.push({uuid:key(namespace,'relation',index),source_node_uuid:source,target_node_uuid:target,source_node_name:relation.source,target_node_name:relation.target,name:text(relation.relation),fact_type:text(relation.relation),fact:text(relation.relation),attributes:attrs,episodes:attrs.source_evidence.map(proof=>proof.episode_id),created_at:map.created_at})
  })
 })
 // Manual, seed and unmapped knowledge remain usable without invented links.
 selected.forEach((entry,index)=>{
  if (entry.source_id && represented.has(entry.source_id)) return
  const attrs = attributes(entry,'knowledge-entry','entry-'+index,[])
  attrs.review_status = entry.review_status || 'registered'
  attrs.data_status = 'reference_knowledge'
  graph.nodes.push({uuid:key('knowledge-entry',entry.id || index,index),name:text(entry.title) || '参考知识',summary:text(entry.content),labels:['参考知识条目'],attributes:attrs,episodes:attrs.source_evidence.map(proof=>proof.episode_id),created_at:entry.created_at})
 })
 return graph
}
