import {
  cardPlainText,
  type Board,
  type Card,
  type Entity,
} from '../types'

export interface RelationState {
  direction: 'out' | 'in'
  otherId: string
  otherName: string
  label: string
  strength: number
}

export interface EntityState {
  id: string
  name: string
  note: string
  rels: Map<string, RelationState>
}

export interface RelationChange {
  kind: 'added' | 'removed' | 'relabeled' | 'strength'
  direction: 'out' | 'in'
  otherId: string
  otherName: string
  beforeLabel?: string
  afterLabel?: string
  beforeStrength?: number
  afterStrength?: number
}

export interface EntityDiff {
  entityId: string
  name: string
  status: 'added' | 'removed' | 'changed'
  noteBefore?: string
  noteAfter?: string
  noteChanged: boolean
  relationChanges: RelationChange[]
}

export interface BoardDiff {
  groups: EntityDiff[]
  summary: {
    entitiesAdded: number
    entitiesRemoved: number
    notesChanged: number
    relationsAdded: number
    relationsRemoved: number
    relationsChanged: number
  }
}

function stateOf(board: Board, entityMap: Map<string, Entity>): Map<string, EntityState> {
  const states = new Map<string, EntityState>()
  const byCard = new Map<string, Card>()

  for (const c of board.cards) {
    byCard.set(c.id, c)
    if (c.entityId && !states.has(c.entityId)) {
      const ent = entityMap.get(c.entityId)
      states.set(c.entityId, {
        id: c.entityId,
        name: ent?.name ?? '未知实体',
        note: '',
        rels: new Map(),
      })
    }
  }

  for (const c of board.cards) {
    if (!c.entityId) continue
    const st = states.get(c.entityId)
    if (!st) continue
    const text = cardPlainText(c)
    if (text) st.note = st.note ? `${st.note} / ${text}` : text
  }

  for (const l of board.links) {
    const from = byCard.get(l.from)
    const to = byCard.get(l.to)
    if (!from?.entityId || !to?.entityId || from.entityId === to.entityId) continue
    const fs = states.get(from.entityId)
    const ts = states.get(to.entityId)
    if (!fs || !ts) continue
    fs.rels.set(`out:${to.entityId}`, {
      direction: 'out',
      otherId: to.entityId,
      otherName: ts.name,
      label: l.label ?? '',
      strength: l.strength ?? 0,
    })
    ts.rels.set(`in:${from.entityId}`, {
      direction: 'in',
      otherId: from.entityId,
      otherName: fs.name,
      label: l.label ?? '',
      strength: l.strength ?? 0,
    })
  }

  return states
}

export function diffBoards(
  from: Board,
  to: Board,
  entities: Entity[],
): BoardDiff {
  const entityMap = new Map(entities.map((e) => [e.id, e]))
  const a = stateOf(from, entityMap)
  const b = stateOf(to, entityMap)
  const all = new Set([...a.keys(), ...b.keys()])
  const groups: EntityDiff[] = []

  let entitiesAdded = 0
  let entitiesRemoved = 0
  let notesChanged = 0
  const addedRels = new Set<string>()
  const removedRels = new Set<string>()
  const changedRels = new Set<string>()
  const edgeKey = (ownerId: string, r: RelationState) =>
    r.direction === 'out' ? `${ownerId}->${r.otherId}` : `${r.otherId}->${ownerId}`

  for (const id of all) {
    const sa = a.get(id)
    const sb = b.get(id)

    if (!sa && sb) {
      entitiesAdded += 1
      groups.push({
        entityId: id,
        name: sb.name,
        status: 'added',
        noteAfter: sb.note,
        noteChanged: false,
        relationChanges: [...sb.rels.values()].map((r) => ({
          kind: 'added' as const,
          direction: r.direction,
          otherId: r.otherId,
          otherName: r.otherName,
          afterLabel: r.label,
          afterStrength: r.strength,
        })),
      })
      for (const r of sb.rels.values()) addedRels.add(edgeKey(id, r))
      continue
    }

    if (sa && !sb) {
      entitiesRemoved += 1
      groups.push({
        entityId: id,
        name: sa.name,
        status: 'removed',
        noteBefore: sa.note,
        noteChanged: false,
        relationChanges: [...sa.rels.values()].map((r) => ({
          kind: 'removed' as const,
          direction: r.direction,
          otherId: r.otherId,
          otherName: r.otherName,
          beforeLabel: r.label,
          beforeStrength: r.strength,
        })),
      })
      for (const r of sa.rels.values()) removedRels.add(edgeKey(id, r))
      continue
    }

    if (!sa || !sb) continue

    const noteChanged = sa.note !== sb.note
    if (noteChanged) notesChanged += 1

    const changes: RelationChange[] = []
    const keys = new Set([...sa.rels.keys(), ...sb.rels.keys()])

    for (const key of keys) {
      const ra = sa.rels.get(key)
      const rb = sb.rels.get(key)

      if (!ra && rb) {
        changes.push({
          kind: 'added',
          direction: rb.direction,
          otherId: rb.otherId,
          otherName: rb.otherName,
          afterLabel: rb.label,
          afterStrength: rb.strength,
        })
        addedRels.add(edgeKey(id, rb))
        continue
      }
      if (ra && !rb) {
        changes.push({
          kind: 'removed',
          direction: ra.direction,
          otherId: ra.otherId,
          otherName: ra.otherName,
          beforeLabel: ra.label,
          beforeStrength: ra.strength,
        })
        removedRels.add(edgeKey(id, ra))
        continue
      }
      if (!ra || !rb) continue

      if (ra.label !== rb.label) {
        changes.push({
          kind: 'relabeled',
          direction: rb.direction,
          otherId: rb.otherId,
          otherName: rb.otherName,
          beforeLabel: ra.label,
          afterLabel: rb.label,
          beforeStrength: ra.strength,
          afterStrength: rb.strength,
        })
        changedRels.add(edgeKey(id, rb))
      }
      if ((ra.strength ?? 0) !== (rb.strength ?? 0)) {
        changes.push({
          kind: 'strength',
          direction: rb.direction,
          otherId: rb.otherId,
          otherName: rb.otherName,
          beforeLabel: ra.label,
          afterLabel: rb.label,
          beforeStrength: ra.strength,
          afterStrength: rb.strength,
        })
        changedRels.add(edgeKey(id, rb))
      }
    }

    if (noteChanged || changes.length) {
      groups.push({
        entityId: id,
        name: sb.name,
        status: 'changed',
        noteBefore: sa.note,
        noteAfter: sb.note,
        noteChanged,
        relationChanges: changes,
      })
    }
  }

  groups.sort((x, y) => {
    const rank = (s: EntityDiff['status']) =>
      s === 'added' ? 0 : s === 'removed' ? 1 : 2
    return rank(x.status) - rank(y.status) || x.name.localeCompare(y.name, 'zh')
  })

  return {
    groups,
    summary: {
      entitiesAdded,
      entitiesRemoved,
      notesChanged,
      relationsAdded: addedRels.size,
      relationsRemoved: removedRels.size,
      relationsChanged: changedRels.size,
    },
  }
}

export function strengthLabel(n: number): string {
  if (n >= 3) return '强'
  if (n >= 1) return '中'
  if (n === 0) return '弱'
  if (n === -1) return '负'
  if (n === -2) return '对立'
  return '强对立'
}
