import { furnish } from './rooms.js'
import { furnishLodge } from './lodge.js'

onmessage = ({ data }) => {
  const room = data.grand ? furnishLodge(data) : furnish(data)
  postMessage({ i: data.i, room }, [room.solid, room.clear].flatMap((a) => Object.values(a).map((v) => v.buffer)))
}
