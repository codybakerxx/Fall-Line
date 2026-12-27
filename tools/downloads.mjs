// npm run play -- --script tools/downloads.mjs --site 31 --size phone
import assert from 'node:assert/strict'
export default async function downloads(g) {
  await g.shot('download button')
  const page = g.page
  await page.locator('#offline').click()
  await page.locator('#downloads[data-state=idle]').waitFor()
  await g.still('save mountain', { screen: 'downloads', state: 'idle' })
  await page.locator('#packAction').click()
  await page.locator('#downloads[data-state=ready]').waitFor()
  assert.equal(await page.textContent('#packPct'), '100%')
  await g.still('saved', { screen: 'downloads', state: 'ready' })
}
