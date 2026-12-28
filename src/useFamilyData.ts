
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { saveShoppingSnapshot, notifyNetworkError } from './offlineShopping'

export type FamilyRow = {
  id: string
  family_id: string
  created_at: string
}

export type CalendarEvent = FamilyRow & {
  title: string
  description: string
  location: string
  starts_at: string
  ends_at: string | null
  all_day: boolean
  important: boolean
}

export type ShoppingList = FamilyRow & {
  name: string
}

export type ShoppingItem = FamilyRow & {
  list_id: string
  name: string
  quantity: string
  checked: boolean
}

export type Task = FamilyRow & {
  title: string
  description: string
  assigned_to: string | null
  due_date: string | null
  completed: boolean
  important: boolean
}

export type MealPlan = FamilyRow & {
  meal_date: string
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  title: string
  description: string
}

export type Note = FamilyRow & {
  title: string
  content: string
  pinned: boolean
}

export type Outing = FamilyRow & {
  title: string
  description: string
  location: string
  website: string
  starts_at: string
}

export type OutingResponse = FamilyRow & {
  outing_id: string
  user_id: string
  response: 'yes' | 'no' | 'maybe'
}

export type FamilyMember = {
  id: string
  display_name: string
  family_id: string
  role: 'member' | 'family_admin'
  approved: boolean
}

export type FamilyData = {
  calendar_events: CalendarEvent[]
  shopping_lists: ShoppingList[]
  shopping_items: ShoppingItem[]
  tasks: Task[]
  meal_plans: MealPlan[]
  notes: Note[]
  outings: Outing[]
  outing_responses: OutingResponse[]
  members: FamilyMember[]
}

export type TableName = Exclude<keyof FamilyData, 'members'>

type TableRow<T extends TableName> = FamilyData[T][number]

type WriteData<T extends TableName> = Partial<
  Omit<TableRow<T>, 'id' | 'family_id' | 'created_at'>
>

const TABLES: TableName[] = [
  'calendar_events',
  'shopping_lists',
  'shopping_items',
  'tasks',
  'meal_plans',
  'notes',
  'outings',
  'outing_responses',
]

function emptyData(): FamilyData {
  return {
    calendar_events: [],
    shopping_lists: [],
    shopping_items: [],
    tasks: [],
    meal_plans: [],
    notes: [],
    outings: [],
    outing_responses: [],
    members: [],
  }
}

function errorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error
  ) {
    return String(error.message)
  }

  return 'Ein unbekannter Fehler ist aufgetreten.'
}

export function useFamilyData(
  familyId: string,
  userId: string,
) {
  const [data, setData] = useState<FamilyData>(emptyData)
  const [loading, setLoading] = useState(true)
  const [savingCount, setSavingCount] = useState(0)
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false)

  const [loadedScope, setLoadedScope] = useState('')
  const requestId = useRef(0)
  const scope = `${familyId}:${userId}`

  const reload = useCallback(async () => {
    const currentRequest = ++requestId.current

    if (!familyId || !userId) {
      setData(emptyData())
      setLoadedScope('')
      setLoading(false)
      return
    }

    try {
      const results = await Promise.all([
        supabase
          .from('calendar_events')
          .select('*')
          .eq('family_id', familyId)
          .order('starts_at'),

        supabase
          .from('shopping_lists')
          .select('*')
          .eq('family_id', familyId)
          .order('created_at'),

        supabase
          .from('shopping_items')
          .select('*')
          .eq('family_id', familyId)
          .order('created_at'),

        supabase
          .from('tasks')
          .select('*')
          .eq('family_id', familyId)
          .order('created_at'),

        supabase
          .from('meal_plans')
          .select('*')
          .eq('family_id', familyId)
          .order('meal_date'),

        supabase
          .from('notes')
          .select('*')
          .eq('family_id', familyId)
          .order('pinned', { ascending: false })
          .order('created_at', { ascending: false }),

        supabase
          .from('outings')
          .select('*')
          .eq('family_id', familyId)
          .order('starts_at'),

        supabase
          .from('outing_responses')
          .select('*')
          .eq('family_id', familyId),

        supabase
          .from('profiles')
          .select('id, display_name, family_id, role, approved')
          .eq('family_id', familyId)
          .eq('approved', true)
          .order('display_name'),
      ])

      for (const result of results) {
        if (result.error) {
          throw result.error
        }
      }

      if (currentRequest !== requestId.current) return

      const nextData: FamilyData = {
        calendar_events:
          (results[0].data ?? []) as CalendarEvent[],
        shopping_lists:
          (results[1].data ?? []) as ShoppingList[],
        shopping_items:
          (results[2].data ?? []) as ShoppingItem[],
        tasks:
          (results[3].data ?? []) as Task[],
        meal_plans:
          (results[4].data ?? []) as MealPlan[],
        notes:
          (results[5].data ?? []) as Note[],
        outings:
          (results[6].data ?? []) as Outing[],
        outing_responses:
          (results[7].data ?? []) as OutingResponse[],
        members:
          (results[8].data ?? []) as FamilyMember[],
      }
      setData(nextData)
      setLoadedScope(scope)
      void saveShoppingSnapshot(userId, familyId, nextData.shopping_lists, nextData.shopping_items).catch(() => undefined)
    } catch (err) {
      if (currentRequest === requestId.current) {
        setError(errorMessage(err))
        notifyNetworkError(err)
      }
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false)
      }
    }
  }, [familyId, userId, scope])

  useEffect(() => {
    setData(emptyData())
    setLoadedScope('')
    setLoading(true)
    setConnected(false)
    setError('')

    if (!familyId || !userId) {
      setLoading(false)
      return
    }

    let active = true
    let refreshTimer: ReturnType<typeof setTimeout> | undefined

    function scheduleRefresh() {
      if (!active) return

      clearTimeout(refreshTimer)

      refreshTimer = setTimeout(() => {
        if (active) void reload()
      }, 200)
    }

    void reload()

    const channel = supabase.channel(
      `familyhub:${familyId}:${userId}:${crypto.randomUUID()}`
    )

    for (const table of TABLES) {
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table,
          filter: `family_id=eq.${familyId}`,
        },
        scheduleRefresh,
      )
    }

    channel.subscribe((status) => {
      if (!active) return

      setConnected(status === 'SUBSCRIBED')

      if (status === 'SUBSCRIBED') {
        scheduleRefresh()
      }
    })

    // Regelmäßige Aktualisierung als Rückfallebene.
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh()
      }
    }, 15000)

    window.addEventListener('focus', scheduleRefresh)
    window.addEventListener('online', scheduleRefresh)
    document.addEventListener(
      'visibilitychange',
      scheduleRefresh,
    )

    return () => {
      active = false
      requestId.current += 1

      clearTimeout(refreshTimer)
      clearInterval(interval)

      window.removeEventListener('focus', scheduleRefresh)
      window.removeEventListener('online', scheduleRefresh)
      document.removeEventListener(
        'visibilitychange',
        scheduleRefresh,
      )

      void supabase.removeChannel(channel)
    }
  }, [familyId, userId, reload])

  async function runMutation(
    action: () => Promise<void>,
  ): Promise<boolean> {
    setError('')
    setSavingCount((count) => count + 1)

    try {
      if (!familyId || !userId) {
        throw new Error('Keine gültige Familienzuordnung.')
      }

      await action()
      await reload()

      return true
    } catch (err) {
      setError(errorMessage(err))
      notifyNetworkError(err)
      return false
    } finally {
      setSavingCount((count) => Math.max(0, count - 1))
    }
  }

  async function createItem<T extends TableName>(
    table: T,
    values: WriteData<T>,
  ): Promise<boolean> {
    return runMutation(async () => {
      const { error } = await supabase
        .from(table)
        .insert({
          ...values,
          family_id: familyId,
        })
        .select('id')
        .single()

      if (error) throw error
    })
  }

  async function updateItem<T extends TableName>(
    table: T,
    id: string,
    values: WriteData<T>,
  ): Promise<boolean> {
    return runMutation(async () => {
      const { error } = await supabase
        .from(table)
        .update(values as Record<string, unknown>)
        .eq('id', id)
        .eq('family_id', familyId)
        .select('id')
        .single()

      if (error) throw error
    })
  }

  async function deleteItem(
    table: TableName,
    id: string,
  ): Promise<boolean> {
    return runMutation(async () => {
      const { error } = await supabase
        .from(table)
        .delete()
        .eq('id', id)
        .eq('family_id', familyId)
        .select('id')
        .single()

      if (error) throw error
    })
  }

  async function respondToOuting(
    outingId: string,
    response: 'yes' | 'no' | 'maybe',
  ): Promise<boolean> {
    return runMutation(async () => {
      const { error } = await supabase
        .from('outing_responses')
        .upsert(
          {
            family_id: familyId,
            outing_id: outingId,
            user_id: userId,
            response,
          },
          {
            onConflict: 'outing_id,user_id',
          },
        )
        .select('id')
        .single()

      if (error) throw error
    })
  }

  return {
    data: loadedScope === scope ? data : emptyData(),
    loading,
    saving: savingCount > 0,
    error,
    connected,
    reload,
    createItem,
    updateItem,
    deleteItem,
    respondToOuting,
    clearError: () => setError(''),
  }
}
