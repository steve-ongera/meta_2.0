import { useRef, useState } from 'react'

const read = (key) => {
  try { return JSON.parse(localStorage.getItem(key)) || [] } catch { return [] }
}
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage unavailable */ }
}

/**
 * A column of blocks the person can rearrange.
 * items: [{ id, node }]. Drag the grip at the top of a block, or focus it and use the arrow keys.
 * The order is remembered in this browser under storageKey.
 */
export default function DragStack({ items, storageKey }) {
  const [saved, setSaved] = useState(() => read(storageKey))
  const [armed, setArmed] = useState(null)
  const [dragging, setDragging] = useState(null)
  const [over, setOver] = useState(null)
  const dragId = useRef(null)

  const ids = items.map((i) => i.id)
  const known = saved.filter((id) => ids.includes(id))
  const order = [...known, ...ids.filter((id) => !known.includes(id))]
  const sorted = order.map((id) => items.find((i) => i.id === id))

  const commit = (next) => { setSaved(next); write(storageKey, next) }

  const moveTo = (from, to) => {
    if (!from || !to || from === to) return
    const next = order.filter((id) => id !== from)
    next.splice(order.indexOf(to), 0, from)
    commit(next)
  }
  const nudge = (id, dir) => {
    const i = order.indexOf(id)
    const j = i + dir
    if (j < 0 || j >= order.length) return
    const next = [...order]
    ;[next[i], next[j]] = [next[j], next[i]]
    commit(next)
  }
  const end = () => { dragId.current = null; setDragging(null); setOver(null); setArmed(null) }

  return (
    <div className="drag-stack">
      {sorted.map(({ id, node }) => (
        <div
          key={id}
          className={`drag-item ${dragging === id ? 'dragging' : ''} ${over === id ? 'over' : ''}`}
          draggable={armed === id}
          onDragStart={(e) => {
            dragId.current = id; setDragging(id)
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', id)
          }}
          onDragOver={(e) => { e.preventDefault(); if (dragId.current && dragId.current !== id) setOver(id) }}
          onDrop={(e) => { e.preventDefault(); moveTo(dragId.current, id); end() }}
          onDragEnd={end}
        >
          <div
            className="drag-handle"
            role="button"
            tabIndex={0}
            aria-label="Move this block. Drag, or use the up and down arrow keys."
            title="Drag to rearrange"
            onPointerDown={() => setArmed(id)}
            onPointerUp={() => setArmed(null)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') { e.preventDefault(); nudge(id, -1) }
              if (e.key === 'ArrowDown') { e.preventDefault(); nudge(id, 1) }
            }}
          >
            <i className="bi bi-grip-horizontal" />
          </div>
          {node}
        </div>
      ))}
      {known.length > 0 && (
        <button type="button" className="link-btn fine" onClick={() => commit([])}>Reset layout</button>
      )}
    </div>
  )
}
