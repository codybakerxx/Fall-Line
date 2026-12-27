// npm run play -- --script tools/arena.mjs --site 31 --size desktop
// Review the course in both directions. Put the camera in the stadium
// without moving any of the props, lamps, skiers or snow.
export default async function arena(g) {
  await g.launchpad()
  const at = ([u, q, h]) => g.page.evaluate(([x,z,h]) =>
    [x, fallLineTest.height(x,z) + h, z], [-3150+u,-1338-q,h])
  const see = async (label,eye,aim,angle=50) => {
    const a=await at(eye), b=await at(aim)
    await g.view(a,b,angle)
    await g.view(a,b,angle)
    await g.still(label)
  }
  await see('pipe entry',[-24,412,6],[-23,470,2])
  await see('wall',[-19,477,8],[-32,494,4],44)
  await see('lip',[3,1101,7],[0,1116,5])
  await see('line',[6,1079,18],[0,1220,7],40)
  await see('finish',[-22,799,7],[-23,854,3])
  await see('rails',[0,765,5],[0,831,1],48)
  await see('cliff',[-273,2781,15],[-270,2830,12])
  await see('takeoff',[-345,2804,23],[-270,2838,12],56)
  await g.page.evaluate(() => fallLineTest.hour('night'))
  await see('pipe after dark',[-24,412,6],[-23,470,2])
  await see('pro night',[4,1092,7],[0,1118,3])
}
