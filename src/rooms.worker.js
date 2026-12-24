import { furnish } from './rooms.js'

onmessage = ({ data }) => {
  const room = furnish(data)
  postMessage({ i: data.i, room }, [room.solid, room.clear].flatMap((a) => Object.values(a).map((v) => v.buffer)))
}
