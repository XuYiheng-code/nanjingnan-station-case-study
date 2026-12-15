let csrf = ''
export function setCsrf(value) { csrf = value || '' }
export async function api(path, data, method) {
  const options = { method: method || (data === undefined ? 'GET' : 'POST'), credentials: 'same-origin', headers: { 'Accept-Language': 'zh', 'X-Workspace-CSRF': csrf } }
  if (data instanceof FormData) options.body = data
  else if (data !== undefined) { options.headers['Content-Type'] = 'application/json'; options.body = JSON.stringify(data) }
  const controller = new AbortController()
  options.signal = controller.signal
  const modelAnswer = ['simulation/interview','report/chat','workbench/library/ask'].includes(path) || /^workbench\/projects\/[^/]+\/(chat|policy-dialogue)$/.test(path) || /^workbench\/simulations\/[^/]+\/report-chat$/.test(path)
  const timeout = options.method === 'GET' ? 30000 : modelAnswer ? 600000 : 240000
  const timer = setTimeout(() => controller.abort(), timeout)
  let response, result
  try {
    response = await fetch(`${import.meta.env.BASE_URL}api/${path}`, options)
    result = await response.json()
  } catch (e) {
    const error = new Error(e.name === 'AbortError' ? '等待服务响应超时，请稍后查看结果。' : '连接暂时中断，请稍后查看结果。')
    error.transient = true
    throw error
  } finally { clearTimeout(timer) }
  if (!response.ok || result.success === false) {
    const error = new Error(result.error || '操作未完成，请核对输入后重试。')
    error.transient = [408, 429, 502, 503, 504].includes(response.status)
    throw error
  }
  return result.data ?? result
}
export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
export async function poll(path, data, onProgress, { field = 'status', finished = ['completed', 'ready'], timeout = 1800000, finishedPredicate }  = {}) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    let value
    try { value = await api(path, data) }
    catch (e) {
      if (!e.transient) throw e
      await onProgress?.({ message:'连接暂时中断，正在重新读取任务状态；已提交的任务仍在服务端运行。' })
      await sleep(4000)
      continue
    }
    await onProgress?.(value)
    if (finishedPredicate ? finishedPredicate(value) : finished.includes(value[field])) return value
    if (['failed', 'interrupted', 'error', 'stopped'].includes(value[field])) throw new Error(value.error || value.message || '任务中断，请查看结果并重新运行。')
    await sleep(2500)
  }
  throw new Error('任务仍在处理。可稍后刷新项目查看结果，避免重复发起。')
}
export function download(name, content, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
}
