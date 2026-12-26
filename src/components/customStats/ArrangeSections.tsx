import { useRef, useState } from 'react'
import { Reorder } from 'framer-motion'
import { sectionTitle, type StatsPageSection } from '../../lib/customStats'
import { SortableItem } from '../ui/SortableItem'

/** The stats page's sections as a compact list, for putting them in order. */
export function ArrangeSections({ sections, onChange }: { sections: StatsPageSection[]; onChange: (order: string[]) => void }) {
  // The order while a drag is under way; it's only saved on release.
  const [dragOrder, setDragOrder] = useState<string[] | null>(null)
  const latest = useRef<string[] | null>(null)
  const [announcement, setAnnouncement] = useState('')

  const byKey = new Map(sections.map((section) => [section.key, section]))
  const order = dragOrder ?? sections.map((section) => section.key)

  const drop = () => {
    if (latest.current) onChange(latest.current)
    latest.current = null
    setDragOrder(null)
  }

  const step = (key: string, direction: -1 | 1) => {
    const from = order.indexOf(key)
    const to = from + direction
    if (to < 0 || to >= order.length) return
    const next = [...order]
    next.splice(from, 1)
    next.splice(to, 0, key)
    onChange(next)
    setAnnouncement(`Moved to position ${to + 1} of ${next.length}`)
  }

  return (
    <>
      <p className="text-sm text-ink-3">Drag the sections into the order you want. Friends see the same order.</p>
      <Reorder.Group
        axis="y"
        values={order}
        onReorder={(next) => {
          latest.current = next
          setDragOrder(next)
        }}
        className="na-card mt-4 list-none p-3"
      >
        {order.map((key) => {
          const section = byKey.get(key)
          if (!section) return null
          return (
            <SortableItem key={key} value={key} label={sectionTitle(section)} onDrop={drop} onStep={(direction) => step(key, direction)} className="arrange-row">
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{sectionTitle(section)}</span>
              {section.kind === 'custom' && <span className="chip">Custom</span>}
            </SortableItem>
          )
        })}
      </Reorder.Group>
      <p className="sr-only" aria-live="polite">{announcement}</p>
    </>
  )
}
