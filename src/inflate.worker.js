import { expandRock } from './expand-rock.js'
// Blob data is immutable and shared. Transfer the decoded bytes back once.
self.onmessage = async ({ data: { id, blob, rock } }) => {
  try {
    const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'))
    const buffer = await new Response(stream).arrayBuffer()
    if (rock) {
      const data = expandRock(new Uint8Array(buffer), rock)
      self.postMessage({ id, data }, [data.v.buffer, data.i.buffer, data.lighting.buffer])
    } else self.postMessage({ id, data: new Uint8Array(buffer) }, [buffer])
  } catch {
    self.postMessage({ id })
  }
}
