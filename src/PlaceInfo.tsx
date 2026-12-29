import React from 'react'
import { ArrowUpRight, Star, Clock3, Utensils, TriangleAlert } from 'lucide-react'
import type { Geo, Visit, Place } from './model'
import { clock } from './model'
import { hoursWarning, poiUrl, regularHours } from './poi'

export function Rating({ geo }: { geo?: Geo }) {
  if (!geo?.rating) return null
  const label = '高德评分 ' + geo.rating.toFixed(1)
  return (
    <span className="score" aria-label={label} title={label}>
      <Star fill="currentColor" />
      {geo.rating.toFixed(1)}
    </span>
  )
}

export function PlaceInfo({
  geo: g,
  place,
  visit,
  date,
  compact = false,
}: {
  geo?: Geo
  place: Place
  visit?: Visit
  date: Date
  compact?: boolean
}) {
  const slots = g?.hours ? regularHours(g.hours, date) : null
  const hours = g?.hours || g?.todayHours
  const timeLabel = slots
    ? slots
        .map((s) =>
          s.start === 0 && s.end === 1440
            ? '全天开放'
            : clock(s.start) + '–' + (s.end === 1440 ? '24:00' : clock(s.end)),
        )
        .join(' / ')
    : ''
  const warning =
    visit && !visit.done && !visit.uncertain && g?.hours
      ? hoursWarning(g.hours, date, visit.begin, visit.end)
      : ''
  const dishes = g?.dishes || []
  const n = compact ? 3 : 5
  return (
    <section className={'poiInfo' + (compact ? ' compact' : '')} aria-label="高德地点信息">
      <div className="poiTop">
        <div>
          {g?.rating ? <Rating geo={g} /> : <small>暂无评分</small>}
          {g?.average != null && <b>人均 ¥{g.average}</b>}
        </div>
        <a
          href={poiUrl(place.poi)}
          target="_blank"
          rel="noreferrer"
          title={'前往高德查看' + place.name + '的评价'}
        >
          高德评价
          <ArrowUpRight />
        </a>
      </div>
      {dishes.length > 0 && (
        <div className="poiRow">
          <Utensils />
          <div>
            <strong>特色菜</strong>
            {dishes.slice(0, n).map((dish, i) => (
              <span className="dish" key={dish}>
                {dish}{i < Math.min(n, dishes.length) - 1 ? '、' : ''}
              </span>
            ))}
            {dishes.length > n && (
              <details>
                <summary>更多菜品（{dishes.length - n}）</summary>
                {dishes.slice(n).join('、')}
              </details>
            )}
          </div>
        </div>
      )}
      <div className="poiRow">
        <Clock3 />
        <div>
          {timeLabel ? (
            <>
              <strong>常规时段</strong>
              {timeLabel}
              {!compact && (
                <details>
                  <summary>查看营业时间原文</summary>
                  {hours}
                </details>
              )}
            </>
          ) : hours && hours.length > 35 ? (
            <details open={!compact}>
              <summary>营业时间 · 分时段查看</summary>
              {hours}
            </details>
          ) : (
            <>
              <strong>{g?.hours ? '营业时间' : '当日参考'}</strong>
              {hours || '营业时间待核实'}
            </>
          )}
        </div>
      </div>
      {warning && visit && (
        <div className="hoursAlert">
          <TriangleAlert />
          {clock(visit.begin)} 抵达 · {warning}，请核实
        </div>
      )}
      {!compact && <small>数据来自高德地图，节假日及临时安排请以现场公告为准。</small>}
    </section>
  )
}
