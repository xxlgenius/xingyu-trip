import { test } from 'node:test'
import assert from 'node:assert/strict'
import { businessInfo, regularHours, hoursWarning, poiUrl } from '../src/poi.ts'

test('restaurant rating, reference cost and dishes are read independently of plan prices', () => {
  const result = businessInfo({
    typecode: '050100|050800',
    tag: '小笼, 猫耳朵，糯米糖藕,小笼,',
    biz_ext: { cost: '68.00', rating: '4.6', opentime2: '周一至周日 06:00-20:00' },
  })
  assert.equal(result.rating, 4.6)
  assert.equal(result.average, 68)
  assert.deepEqual(result.dishes, ['小笼', '猫耳朵', '糯米糖藕'])
  assert.equal(result.hours, '周一至周日 06:00-20:00')
})

test('missing fields do not become zero ratings or free tickets', () => {
  assert.deepEqual(
    businessInfo({ tag: '湖景', typecode: '110100', biz_ext: { cost: [], rating: '0', opentime2: [] } }),
    { rating: null, average: null, dishes: [], hours: '', todayHours: '' },
  )
  assert.equal(businessInfo({ biz_ext: { rating: '4.9' } }).rating, 4.9)
  assert.equal(businessInfo({ biz_ext: { rating: '10' } }).rating, null)
})

test('split service and weekend business hours follow itinerary date', () => {
  const sat = new Date(2027, 3, 17)
  const split = '周一至周日 10:30-14:00,16:30-20:30'
  assert.equal(hoursWarning(split, sat, 630, 840), '')
  assert.match(hoursWarning(split, sat, 840, 870), /未营业/)
  assert.match(hoursWarning(split, sat, 820, 860), /超过/)
  assert.equal(regularHours('周一至周四,周日 10:00-22:00；周五至周六 10:00-22:30', sat)[0].end, 1350)
  assert.equal(regularHours('周一至周日 00:00-24:00', sat)[0].end, 1440)
  for (const h of [
    '',
    '03-16至04-30 周一至周日 08:00-19:00',
    '周五至周日 20:00-02:00',
    '周六 09:00-17:00；节假日另计',
  ]) {
    assert.equal(regularHours(h, sat), null)
    assert.equal(hoursWarning(h, sat, 180, 240), '')
  }
})

test('review link identifies the exact branch', () => {
  const u = new URL(poiUrl('B023B09325'))
  assert.equal(u.origin + u.pathname, 'https://uri.amap.com/poidetail')
  assert.equal(u.searchParams.get('poiid'), 'B023B09325')
})
