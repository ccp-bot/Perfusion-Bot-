// COR Daily Task Assistant — the chat side.
// Decides whether a chat message is about the department checklist / equipment list, and if so answers it.
//
// Flow:
//   1. Cheap regex screen. Most clinical questions never get past this (no DB call, no extra AI call).
//   2. Fast paths with no AI call: "What do I need to do today?" and "D-03 done".
//   3. Everything else that passed the screen goes to Claude with tools; Claude picks the action
//      (or says "not a task message", and the chat falls through to normal COR).
// Every reply from here ends with TASK_MARKER (an invisible character) so a short follow-up
// ("cart 2", "undo") is routed back here instead of to the clinical RAG pipeline.

import Anthropic from '@anthropic-ai/sdk'
import { isTodayListRequest } from './todoIntent'
import {
  DEPT_TZ, localDate, localTime, addDays, zonedToUtc, normalizeCode, shortDay,
  getTodayList, getChecklist, loadGroupState, markTasksDone, updateEquipment, undoLastCompletion, resolveName, canManageEquipment, INVENTORY, resolveTaskGroup,
  formatEquipment, taskStatus, TaskSetupError, NOT_SET_UP, type GroupState, type EquipmentChange, type CardData,
} from './dailyTasks'

export const TASK_MARKER = '⁣' // invisible separator — tags task-assistant replies in chat history

// ── 1. Screening ───────────────────────────────────────────────
const CODE_RE = /\b[DWQ]\s?-?\s?0?\d{1,2}\b/i
const DONE_RE = /\b(done|did|finished|complete|completed|took out|taken out|emptied|cleaned|ran|checked|built|sent( out)?|updated|stocked|restocked|handled|took care of|mark(ed)?|log(ged)?)\b/i
const TASK_WORD_RE = /\b(7\s?(am|a\.m\.)|seven am|update|back-?up|stock|ecmos?|carts?|circuits?|qcs?|quality controls?|database|trash|garbage|pumps?|liver|neck cannula|bypass bag)\b/i
const EQUIP_RE = /\b(expir\w*|exp|tags?|swap\w*|replaced|replacement|equipment (list|check)|lot number|inventory)\b/i
const LIST_RE = /\b(to-?do|task list|checklist|due today|what'?s due|overdue|what'?s left|daily tasks|today'?s (list|tasks))\b/i
// Looser "today" asks the exact patterns miss ("so what's on for us today at davis?") — Claude decides these
const TODAY_HINT_RE = /\b(need to do|have to do|to ?-?do|tasks?|get done|on the list)\b[^.?!]{0,40}\btoday\b|\btoday'?s? (tasks?|list|to ?-?dos?|checklist|duties)\b/i
const EXPORT_RE = /\b(export|download|excel|spreadsheet|xlsx)\b/i
const EXPORT_WHAT_RE = /\b(checklist|daily log|log|tasks?|equipment|expirations?|list|sheet|workbook)\b/i
export function isExportRequest(message: string): boolean {
  const t = (message || '').trim()
  return t.length < 120 && EXPORT_RE.test(t) && EXPORT_WHAT_RE.test(t) && !/\b(case|logbook|case notes)\b/i.test(t)
}
const UNDO_RE = /^\s*(undo|undo that|oops|scratch that|that was (a )?(mistake|wrong))\b/i

function lastAssistantWasTask(messages: any[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'assistant') return String(messages[i]?.content || '').includes(TASK_MARKER)
  }
  return false
}

export function looksLikeTaskMessage(message: string, messages: any[]): boolean {
  const m = (message || '').trim()
  if (!m) return false
  if (isTodayListRequest(m) || parseQuickDone(m) || isExportRequest(m)) return true
  if (lastAssistantWasTask(messages) && (m.length < 400 || EQUIP_RE.test(m))) return true
  return CODE_RE.test(m) || (DONE_RE.test(m) && TASK_WORD_RE.test(m)) || EQUIP_RE.test(m) || LIST_RE.test(m) || UNDO_RE.test(m)
    || (m.length < 160 && TODAY_HINT_RE.test(m))
}

// ── 2. Fast paths ──────────────────────────────────────────────
// "What do I need to do today?" detection lives in todoIntent.ts so the chat screen can use the same rules.
export { isTodayListRequest }

/** "D-03 done", "d3 and d5 done", "done W-01" → ['D-03', 'D-05']. Null if the message says anything else. */
export function parseQuickDone(message: string): string[] | null {
  const t = message.trim()
  if (t.length > 80) return null
  const codes = (t.match(/\b[DWQ]\s?-?\s?0?\d{1,2}\b/gi) || []).map(c => normalizeCode(c.replace(/\s+/g, ''))).filter(Boolean) as string[]
  if (!codes.length) return null
  const rest = t
    .replace(/\b[DWQ]\s?-?\s?0?\d{1,2}\b/gi, ' ')
    .replace(/\b(is|are|was|were|all|just|i|we|did|have|has|been|and|also|both|now|today|task|tasks|mark|marked|as|it|please)\b/gi, ' ')
    .replace(/\b(done|complete|completed|finished|checked off|check|checked)\b/gi, ' ')
    .replace(/[,&+.!✓✔\s-]+/g, ' ')
    .trim()
  if (rest) return null
  if (!/\b(done|complete|completed|finished|check|checked|✓|✔)/i.test(t) && !/[✓✔]/.test(t)) return null
  return Array.from(new Set(codes))
}

// ── 3. Claude with tools ───────────────────────────────────────
function buildTools(taskCodes: string[], categories: string[]): Anthropic.Messages.Tool[] {
  return [
    {
      name: 'get_todays_list',
      description: "Show today's checklist: daily tasks, weekly/quarterly tasks due today, overdue tasks, and equipment expiring within 30 days. Use for any request to see what's due, left, overdue, or expiring.",
      input_schema: { type: 'object', properties: {} },
    },
    {
      name: 'mark_tasks_done',
      description: 'Log that one or more checklist tasks were completed.',
      input_schema: {
        type: 'object',
        properties: {
          task_codes: { type: 'array', items: { type: 'string', enum: taskCodes }, description: 'Codes of the tasks that were done.' },
          done_by: { type: 'string', description: 'Only if the user says someone other than themselves did it: that person\'s name as the user wrote it.' },
          completed_at_local: { type: 'string', description: 'Only if the user gives a time or day other than now: local wall-clock time as YYYY-MM-DDTHH:MM (24-hour). For a day with no time, use 12:00.' },
          note: { type: 'string', description: 'Only if the user adds a remark worth keeping with the log (e.g. "low on 3/8 tubing").' },
        },
        required: ['task_codes'],
      },
    },
    {
      name: 'update_equipment',
      description: 'Record a new tag and/or expiration date for equipment (an item was swapped or re-checked), or add items to the equipment list (including a pasted equipment check).',
      input_schema: {
        type: 'object',
        properties: {
          changes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                ref: { type: 'string', description: 'Ref of the existing item (E1, E2 …) when the user means an item already on the list. Leave out only for a genuinely new item.' },
                ...(categories.length ? { category: { type: 'string', enum: categories, description: 'Which task dropdown the item belongs to (see EQUIPMENT GROUPS). Set for new items that fit a group, e.g. an ECMO circuit → ECMO, a cart → Cart.' } } : {}),
                location: { type: 'string', description: 'Where the item lives, e.g. "ECMO cart 2", "OR43". Required for new items.' },
                item: { type: 'string', description: 'What it is, e.g. "Oxygenator", "Circuit pack". Required for new items.' },
                tag: { type: 'string', description: 'New tag/ID number, only if given.' },
                expiration_date: { type: 'string', description: 'New expiration as YYYY-MM-DD, only if given. Month+year only → last day of that month. Two-digit years are 20xx.' },
                notes: { type: 'string' },
                does_not_expire: { type: 'boolean', description: 'true only if the user says the item has no expiration / doesn\'t expire; false if they say it expires again.' },
              },
            },
          },
        },
        required: ['changes'],
      },
    },
    {
      name: 'show_equipment',
      description: 'Look up the equipment list, or items matching a search such as "ECMO 2" or "oxygenator".',
      input_schema: { type: 'object', properties: { search: { type: 'string' } } },
    },
    {
      name: 'undo_last',
      description: "Remove the user's most recent task log when they say it was a mistake.",
      input_schema: { type: 'object', properties: { task_code: { type: 'string', description: 'Only if the user names which task.' } } },
    },
    {
      name: 'ask_clarifying_question',
      description: 'Ask ONE short question when the message is about the checklist or equipment but is ambiguous (e.g. two items match). Do not guess.',
      input_schema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
    },
    {
      name: 'not_task_related',
      description: 'The message is not about the department checklist or equipment list (clinical question, case narrative, protocol, policy, general chat).',
      input_schema: { type: 'object', properties: {} },
    },
  ]
}

function buildSystem(state: GroupState, today: string, now: Date, userName: string, userEmail: string, recent: string): string {
  const taskLines = [...state.tasks]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(t => {
      const st = taskStatus(t, state.lastDone[t.id] || null, today)
      const status = st.kind === 'done' ? `done ${st.doneOn === today ? 'today' : shortDay(st.doneOn)} by ${st.doneBy}`
        : st.kind === 'overdue' ? `overdue ${st.days} day(s)`
        : st.kind === 'due' ? 'due now' : 'not due today'
      return `${t.task_code} · ${t.name} · ${t.frequency} · ${t.due_rule} · ${status}${t.details ? ` · ${t.details}` : ''}`
    }).join('\n')
  const eqLines = state.equipment
    .map((e, i) => `E${i + 1} · ${e.category ? `[${e.category}] ` : ''}${e.location} · ${e.item} · tag ${e.tag || '—'} · exp ${e.expiration_date || '—'}`)
    .join('\n')
  const groupLines = [...state.tasks.filter(t => t.equipment_category)
    .map(t => `${t.equipment_category} — the equipment checked during "${t.name}"`),
    `${INVENTORY} — things tracked only for their expiration date (supplies, stock, spare cannulas/packs in storage); not part of any daily check`].join('\n')
  const weekdayName = new Intl.DateTimeFormat('en-US', { timeZone: DEPT_TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(now)

  return `You are COR's daily task assistant for a cardiovascular perfusion department. Today is ${weekdayName}, ${localTime(now)} (${today}, ${DEPT_TZ}). Yesterday was ${addDays(today, -1)}.
The user is ${userName} (${userEmail || 'no email'}).

Your only job: work out what the user's LATEST message wants with the department's daily task checklist or the equipment expiration list, and call the matching tool(s). You can call several tools if the message has several parts.

Call not_task_related for anything else — clinical questions, case narratives, protocols, policies, general chat. A clinical narrative is NOT a checklist report: "I checked the circuit and there's air in the venous line" → not_task_related.

- mark_tasks_done only when the user clearly says a task below was completed ("D-03 done", "checked the carts", "Anderson did the trash", "stock is done"). Use only codes from the list. If they say someone else did it, put that name in done_by. If they give a time or day other than now ("at 7", "yesterday"), set completed_at_local.
- update_equipment when the user reports a new tag, a new expiration date, or a swap, or pastes an equipment list. Match an existing item by its ref when they mean an item already on the list; leave ref out only for a genuinely new item. Include only the fields they gave.
- New items that aren't part of a daily check (inventory, supplies, stock, "add X to the expiration list") go under category ${INVENTORY}. If they say where it's kept, that's the location; otherwise use location "${INVENTORY}".
- If two items or tasks could match, call ask_clarifying_question instead of guessing.
- get_todays_list for requests to see what's due, left, overdue, or expiring. show_equipment to look up tags or expirations. undo_last when they say the last log was a mistake.

CHECKLIST TASKS (code · name · frequency · when due · status):
${taskLines || '(none set up)'}

EQUIPMENT GROUPS (category → task):
${groupLines || '(none)'}

EQUIPMENT (ref · [group] location · item · tag · expires):
${eqLines || '(empty — a pasted equipment list should be added as new items)'}

RECENT CONVERSATION (for short follow-ups like "cart 2" or "yes"):
${recent || '(none)'}`
}

function recentText(messages: any[]): string {
  return messages.slice(-4)
    .map(m => `${m.role === 'user' ? 'User' : 'COR'}: ${String(m.content || '').replace(TASK_MARKER, '').slice(0, 1200)}`)
    .join('\n')
}

// ── Entry point ────────────────────────────────────────────────
export interface TaskMessageInput {
  anthropic: Anthropic
  message: string
  messages: any[]
  groupId?: string | null  // the chat's active group; may be empty while it loads
  userId?: string | null
  userEmail?: string | null
}

export interface TaskReply {
  text: string            // ends in TASK_MARKER; also what's saved in history
  card?: CardData         // set when the reply is today's checklist → the chat shows the tap-to-check card
}

/** Returns the reply, or null when the message isn't for the task assistant. */
export async function handleTaskMessage(input: TaskMessageInput): Promise<TaskReply | null> {
  const { anthropic, message, messages, userId, userEmail } = input
  if (!message || !looksLikeTaskMessage(message, messages)) return null
  // A clear "what do I need to do today?" always gets a checklist: if the chat's group hasn't loaded yet, or the
  // owner is viewing a hospital without one, use the person's department that has one.
  const listAsk = isTodayListRequest(message) || isExportRequest(message)
  let groupId = input.groupId ? String(input.groupId) : ''
  let lookupFailed = false
  if (listAsk || !groupId) {
    try { groupId = (await resolveTaskGroup(groupId || null, { userId, email: userEmail })) || '' }
    catch (e) { lookupFailed = true; console.error('[task assistant] group lookup', e) /* keep the chat's group */ }
  }
  if (!groupId) {
    if (!listAsk) return null
    return { text: `${lookupFailed ? "I couldn't load today's checklist just now. Please ask again in a moment." : NOT_SET_UP}${TASK_MARKER}` }
  }
  const tag = (s: string): TaskReply => ({ text: `${s}${TASK_MARKER}` })
  const checklist = async (exportHint = false): Promise<TaskReply> => {
    const { card, text } = await getChecklist(groupId, { userId, email: userEmail })
    return card.setUp ? { text: `${text}${TASK_MARKER}`, card: exportHint ? { ...card, exportHint: true } : card } : tag(text)
  }

  try {
    // Fast path: today's list
    if (isExportRequest(message)) return await checklist(true) // the card carries the Excel buttons
    if (isTodayListRequest(message)) return await checklist()

    const state = await loadGroupState(groupId)
    if (!state.tasks.length && !state.equipment.length) {
      // This department doesn't use the task assistant — let explicit checklist requests know, otherwise stay out of the way.
      return LIST_RE.test(message) || parseQuickDone(message) ? tag(NOT_SET_UP) : null
    }
    const userName = await resolveName(userId, userEmail)

    // Fast path: "D-03 done"
    const quick = parseQuickDone(message)
    if (quick && quick.every(c => state.tasks.some(t => t.task_code.toUpperCase() === c))) {
      return tag(await markTasksDone({ groupId, taskCodes: quick, doneByName: userName, doneByUserId: userId, loggedByEmail: userEmail }))
    }

    // Claude decides
    const now = new Date()
    const today = localDate(now)
    const codes = state.tasks.map(t => t.task_code)
    const res = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4096,
      system: buildSystem(state, today, now, userName, userEmail || '', recentText(messages)),
      tools: buildTools(codes.length ? codes : ['NONE'], Array.from(new Set([...state.tasks.map(t => t.equipment_category).filter(Boolean) as string[], INVENTORY]))),
      tool_choice: { type: 'any' },
      messages: [{ role: 'user', content: message }],
    })

    const calls = res.content.filter((b): b is Anthropic.Messages.ToolUseBlock => b.type === 'tool_use')
    const real = calls.filter(c => c.name !== 'not_task_related')
    if (!real.length) return null
    if (real.length === 1 && real[0].name === 'get_todays_list') return await checklist()

    const parts: string[] = []
    for (const call of real) {
      const args: any = call.input || {}
      switch (call.name) {
        case 'get_todays_list': {
          parts.push((await getTodayList(groupId)).text)
          break
        }
        case 'mark_tasks_done': {
          let completedAt: Date | undefined
          if (args.completed_at_local) {
            const d = zonedToUtc(String(args.completed_at_local))
            if (d) completedAt = d
          }
          const doneBy = args.done_by && String(args.done_by).trim() ? String(args.done_by).trim() : userName
          parts.push(await markTasksDone({
            groupId, taskCodes: (args.task_codes || []).map(String), doneByName: doneBy,
            doneByUserId: doneBy === userName ? userId : null, loggedByEmail: userEmail,
            completedAt, note: args.note ? String(args.note) : null,
          }))
          break
        }
        case 'update_equipment': {
          const changes: EquipmentChange[] = (args.changes || []).map((c: any) => {
            const idx = typeof c.ref === 'string' ? Number(c.ref.replace(/\D/g, '')) - 1 : -1
            const existing = idx >= 0 ? state.equipment[idx] : undefined
            return {
              id: existing?.id || null,
              category: c.category ? String(c.category) : null,
              location: c.location ? String(c.location) : existing?.location || null,
              item: c.item ? String(c.item) : existing?.item || null,
              tag: c.tag != null ? String(c.tag).trim() : null,
              expiration_date: c.expiration_date ? String(c.expiration_date) : null, // bad dates are reported back by updateEquipment
              notes: c.notes ? String(c.notes) : null,
              does_not_expire: typeof c.does_not_expire === 'boolean' ? c.does_not_expire : null,
            }
          })
          parts.push(changes.length ? await updateEquipment(groupId, changes, userName, await canManageEquipment(groupId, { userId, email: userEmail })) : 'I didn\'t catch which item or what changed. Try: "ECMO 2 oxygenator swapped, tag 5520, exp 6/30/27".')
          break
        }
        case 'show_equipment': {
          parts.push(formatEquipment(state.equipment, args.search ? String(args.search) : null, today))
          break
        }
        case 'undo_last': {
          parts.push(await undoLastCompletion(groupId, userEmail, args.task_code ? String(args.task_code) : null))
          break
        }
        case 'ask_clarifying_question': {
          parts.push(String(args.question || 'Which one did you mean?'))
          break
        }
      }
    }
    return parts.length ? tag(parts.join('\n\n')) : null
  } catch (e: any) {
    if (e instanceof TaskSetupError) return tag(e.message)
    console.error('[task assistant]', e)
    // A clear checklist request shouldn't silently turn into a clinical answer
    if (isTodayListRequest(message) || parseQuickDone(message)) return tag("I couldn't reach the task list just now. Please try again in a moment.")
    return null
  }
}
