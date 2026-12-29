import React from 'react'
import { Bike, Bus, CarFront, Footprints, ChevronDown, Route, RotateCcw } from 'lucide-react'
import type { Mode, Visit, Trip, Schedule } from './model'
import { modes, connections, bikeHint } from './connections'
import './connections.css'

export const transportIcons = { walking: Footprints, bicycling: Bike, driving: CarFront, transit: Bus }
type Props = {
  trip: Trip
  base: Visit[]
  visits: Visit[]
  index: number
  failed: (id: string) => boolean
  change?: (slot: string, mode: Mode) => void
  reset?: () => void
}

function Delta({ minutes }: { minutes: number }) {
  return (
    <span className={'difference ' + (minutes < 0 ? 'quicker' : minutes > 0 ? 'slower' : 'same')}>
      {minutes === 0 ? '不变' : (minutes < 0 ? '省 ' : '多 ') + Math.abs(minutes) + ' 分钟'}
    </span>
  )
}

export function TravelOverview({
  trip,
  base,
  index,
  options,
  failed,
  select,
}: Pick<Props, 'trip' | 'base' | 'index' | 'failed'> & {
  options: Schedule[]
  select: (key: string) => void
}) {
  if (base.length < 2) return null
  const current = base[index]
  const letter = (key: string) => String.fromCharCode(65 + current.options.indexOf(key))
  return (
    <div className="choiceOverview">
      <div className="choiceHeading">
        <b>路上用时</b>
        <span>与当前 {letter(current.key)} 比较 · 不含停留</span>
      </div>
      {options.map(({ visits }) => {
        const key = visits[index].key
        const { rows, total, delta } = connections(base, visits, index)
        const unchanged = rows.every((r) => !r.changed)
        const issue = rows.some((r) => failed(r.id))
        return (
          <button key={key} onClick={() => select(key)}>
            <span className="choiceLetter">{letter(key)}</span>
            <span className="choiceTitle">{trip.places[key].name}</span>
            <b>{total != null ? total + ' 分钟' : issue ? '待核实' : '查询中…'}</b>
            {unchanged ? (
              <span className="choiceBase">基准</span>
            ) : delta != null ? (
              <Delta minutes={delta} />
            ) : (
              <span>—</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export default function OptionTravel({ trip, base, visits, index, failed, change, reset }: Props) {
  const { rows, total, delta, original } = connections(base, visits, index)
  if (!rows.length) return null
  const stop = visits[index],
    place = trip.places[stop.key].name
  const baseline = String.fromCharCode(65 + base[index].options.indexOf(base[index].key))
  const unchanged = rows.every((r) => !r.changed)
  const edited = rows.some((r) => r.mode !== r.originalMode)
  const issue = rows.some((r) => !r.leg && failed(r.id))
  return (
    <section className="connections" aria-label={place + '交通对比'}>
      <div className="rideHead" aria-live="polite">
        <Route />
        <b>
          {rows.length === 2 ? '两段合计' : '路上用时'}{' '}
          {total != null ? total + ' 分钟' : issue ? '待确认' : '计算中…'}
        </b>
        {unchanged ? (
          <span className="originalMode">{baseline} · 当前基准</span>
        ) : delta != null ? (
          <span className="totalDelta">
            比 {baseline} <Delta minutes={delta} />
          </span>
        ) : original != null ? (
          <span>基准 {original} 分钟</span>
        ) : (
          <span>基准待确认</span>
        )}
      </div>
      {rows.map((r) => {
        const Icon = transportIcons[r.mode]
        const label = (r.inbound ? '从 ' : '到 ') + trip.places[r.neighbor].name
        const hint = change && r.mode === r.originalMode ? bikeHint(r.leg) : ''
        return (
          <div className="routePiece" key={r.slot}>
            <div className="pieceLabel">
              <span>{label}</span>
              {hint && (
                <button type="button" className="tryBike" onClick={() => change!(r.slot, 'bicycling')}>
                  <Bike />
                  {hint}，试骑行
                </button>
              )}
            </div>
            <div className="pieceData">
              <div className="modePick">
                <Icon />
                {modes[r.mode]}
                {change && (
                  <>
                    <ChevronDown />
                    <select
                      aria-label={place + ' · ' + label + '的交通方式'}
                      value={r.mode}
                      onChange={(e) => change(r.slot, e.target.value as Mode)}
                    >
                      {Object.entries(modes).map(([value, name]) => (
                        <option key={value} value={value}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
              {r.leg ? (
                <>
                  <span className="segmentDistance">
                    {r.leg.meters < 1000 ? r.leg.meters + ' 米' : (r.leg.meters / 1000).toFixed(1) + ' 公里'}
                  </span>
                  <b>{r.leg.minutes} 分钟</b>
                  {!unchanged && (r.delta != null ? <Delta minutes={r.delta} /> : <small>基准待查</small>)}
                </>
              ) : (
                <span className="segmentDistance">{failed(r.id) ? '路线待核实' : '查询路线中…'}</span>
              )}
            </div>
          </div>
        )
      })}
      {edited && (
        <div className="rideReset">
          <span>
            {rows
              .filter((r) => r.mode !== r.originalMode)
              .map(
                (r) =>
                  (r.inbound ? '来程' : '离开后') + '从' + modes[r.originalMode] + '改为' + modes[r.mode],
              )
              .join('，')}
          </span>
          {reset && (
            <button onClick={reset}>
              <RotateCcw />
              还原
            </button>
          )}
        </div>
      )}
    </section>
  )
}
