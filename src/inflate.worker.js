import { expandRock } from './expand-rock.js'
import { readDetail } from './detail-file.js'

// Fetch and consume the response here. Shader compilation can block the
// renderer long enough for a main-thread timer to abort a completed download.
const active = new Map()
self.onmessage = async ({ data: { id, url, rock, cancel } }) => {
  if (cancel !== undefined) {
    active.get(cancel)?.abort()
    return
  }
  const job = new AbortController()
  active.set(id, job)
  try {
    const bytes = await readDetail(url, job.signal)
    if (job.signal.aborted) return
    if (rock) {
      const data = expandRock(bytes, rock)
      self.postMessage({ id, data }, [data.v.buffer, data.i.buffer, data.lighting.buffer])
    } else self.postMessage({ id, data: bytes }, [bytes.buffer])
  } catch (error) {
    if (!job.signal.aborted) self.postMessage({ id, error: String(error) })
  } finally {
    active.delete(id)
  }
}
