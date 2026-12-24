import { fields } from './world.js'

// The landing target. Radius in metres and points, from the middle out. The
// paint on the grass and the score both come from this one table.
export const rings = [
  [1.6, 100],
  [4, 80],
  [7.5, 60],
  [12, 40],
  [18, 20],
  [26, 10],
]
export function score(x, z) {
  const field = fields.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)),
    miss = Math.hypot(x - field.x, z - field.z),
    ring = rings.findIndex(([r]) => miss <= r)
  return { miss, ring, points: ring < 0 ? 0 : rings[ring][1], x: x - field.x, z: z - field.z }
}

const num = (x) => x.toFixed(2)
// vec4: colour, and how much of it covers the grass. `e` blurs the edges.
export const targetGLSL = `
vec2 toField(vec2 p){vec2 a=p-vec2(${num(fields[0].x)},${num(fields[0].z)}),b=p-vec2(${num(fields[1].x)},${num(fields[1].z)});return dot(a,a)<dot(b,b)?a:b;}
vec4 target(vec2 p,float e){
  p=toField(p);float r=length(p);
  if(r>${num(rings.at(-1)[0] + 1)})return vec4(0.);
  vec4 c=vec4(0.);
  ${rings
    .map(([outer], i) => {
      const inner = i ? rings[i - 1][0] + 0.16 : 0,
        paint = i % 2 ? 'vec3(.74,.125,.022)' : 'vec3(.76,.75,.71)'
      return `{float k=(1.-smoothstep(${num(outer - 0.16)}-e,${num(outer - 0.16)}+e,r))*${i ? `smoothstep(${num(inner)}-e,${num(inner)}+e,r)` : '1.'};c=mix(c,vec4(${paint},${num([1, 1, 0.95, 0.9, 0.8, 0.72][i])}),k);}`
    })
    .join('\n  ')}
  return c;
}`
