import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { REGISTRATIONS, POPUP, getStatus } from '../data/registrations'

// ───────── EASY SETTINGS ─────────
const INTERVAL_MS = 15000 // popup appears again this long after it was closed (15 seconds)
const ONLY_EVENT = '/magnitude' // which event the popup is for (its path in registrations.js)

// How many times the popup may appear per person. 1 = only once, 3 = three times,...etc, 0 = unlimited
const MAX_SHOWS = 3

// How long the "already shown" memory lasts:
//   'forever' = remembered on that device even after closing the browser
//   'visit'   = forgotten when the tab/browser is closed (shows again next visit)
const REMEMBER_FOR = 'forever'

// true = once someone taps "Register", never remind them again (uses REMEMBER_FOR above)
const STOP_AFTER_REGISTER = true

// Change this text (e.g. 'v2') to make the popup appear again for everyone who already saw it
const POPUP_VERSION = 'v1'

// Never pop up on these pages (matches the page and anything under it)
const NO_POPUP_ON = ['/magnitude/register', '/admin', '/judging']

// Never pop up while someone is logged in as Admin / Judge.
// Put the storage key(s) your login saves here (localStorage or sessionStorage).
// If any of these keys has a value, the popup stays hidden everywhere on the site.
const STAFF_LOGIN_KEYS = ['admin-auth', 'judge-auth']
// ─────────────────────────────────

const SHOWS_KEY = `magnitude-popup-shows-${POPUP_VERSION}`
const STOP_KEY = `magnitude-popup-registered-${POPUP_VERSION}`

const pad = (n) => String(n).padStart(2, '0')

const countdown = (to, now) => {
  const ms = new Date(to) - now
  if (ms <= 0) return '00h 00m 00s'
  const d = Math.floor(ms / 86400000)
  const h = Math.floor((ms % 86400000) / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  const s = Math.floor((ms % 60000) / 1000)
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}h ${pad(m)}m ${pad(s)}s`
}

const fmt = (iso) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

// Only the Magnitude event, and only while its registration is open right now
const getOpen = (now) =>
  REGISTRATIONS.filter(
    (e) =>
      e.showInPopup !== false &&
      (e.path === ONLY_EVENT || /magnitude/i.test(e.name || '')) &&
      getStatus(e, now) === 'open'
  ).sort((a, b) => new Date(a.closesAt || '2999-01-01') - new Date(b.closesAt || '2999-01-01'))

// ── storage helpers (all wrapped: storage can be blocked in private mode) ──
const memory = () => (REMEMBER_FOR === 'forever' ? window.localStorage : window.sessionStorage)

const readStored = (key) => {
  try {
    return memory().getItem(key)
  } catch {
    return null
  }
}

const writeStored = (key, value) => {
  try {
    memory().setItem(key, value)
  } catch {
    /* storage blocked: the limit only lasts for this page load */
  }
}

const readShows = () => Number(readStored(SHOWS_KEY)) || 0
const readStopped = () => readStored(STOP_KEY) === '1'

// True if an Admin or Judge is logged in (checks both storages)
const isStaffLoggedIn = () => {
  try {
    return STAFF_LOGIN_KEYS.some(
      (k) => window.localStorage.getItem(k) || window.sessionStorage.getItem(k)
    )
  } catch {
    return false
  }
}

const ActionButton = ({ url, onClick }) => {
  const cls =
    'shrink-0 rounded-full bg-red-500 px-6 py-3 text-center text-xs font-bold uppercase tracking-[0.14em] text-black transition hover:bg-red-400 hover:shadow-[0_0_40px_rgba(239,68,68,0.5)]'
  return url.startsWith('/') ? (
    <Link to={url} onClick={onClick} className={cls}>
      Register ↗
    </Link>
  ) : (
    <a href={url} target="_blank" rel="noopener noreferrer" onClick={onClick} className={cls}>
      Register ↗
    </a>
  )
}

export default function EventsPopup() {
  const { pathname } = useLocation()
  const [visible, setVisible] = useState(false)
  const [stopped, setStopped] = useState(readStopped)
  const [shows, setShows] = useState(readShows) // how many times it has appeared so far
  const [tick, setTick] = useState(0) // used to re-schedule when nothing was open yet
  const [now, setNow] = useState(() => new Date())
  const closeRef = useRef(null)

  // Re-checked on every page change, so logging in on /admin hides it straight away
  const staff = isStaffLoggedIn()
  const blocked = staff || NO_POPUP_ON.some((p) => pathname.startsWith(p))
  const limitReached = MAX_SHOWS > 0 && shows >= MAX_SHOWS
  const showing = visible && !blocked

  // Every INTERVAL_MS after the popup is closed (or after the page loads), show it again.
  useEffect(() => {
    if (!POPUP.enabled || visible || stopped || blocked || limitReached) return
    const t = setTimeout(() => {
      const current = new Date()
      if (getOpen(current).length) {
        setNow(current)
        setVisible(true)
        // count this appearance and remember it
        setShows((n) => {
          const next = n + 1
          writeStored(SHOWS_KEY, String(next))
          return next
        })
      } else {
        setTick((n) => n + 1) // Magnitude not open right now: check again in another interval
      }
    }, INTERVAL_MS)
    return () => clearTimeout(t)
  }, [visible, stopped, blocked, limitReached, tick])

  // live countdown while visible
  useEffect(() => {
    if (!showing) return
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [showing])

  const open = getOpen(now)

  const close = () => setVisible(false)

  const onRegister = () => {
    setVisible(false)
    if (!STOP_AFTER_REGISTER) return
    setStopped(true)
    writeStored(STOP_KEY, '1')
  }

  // Esc to close, lock scroll while open, focus the close button
  useEffect(() => {
    if (!showing) return
    const onKey = (e) => e.key === 'Escape' && setVisible(false)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    closeRef.current?.focus()
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [showing])

  if (!POPUP.enabled || !showing || !open.length) return null

  return (
    <div
      className="fixed inset-0 z-200 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="events-popup-title"
    >
      <div className="absolute inset-0 bg-black/80 md:backdrop-blur-md" onClick={close} />

      <div
        className="events-pop relative flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-red-500/40 bg-neutral-950 text-white"
        style={{ boxShadow: '0 30px 100px rgba(239,68,68,0.35)' }}
      >
        <div className="pointer-events-none absolute -top-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-red-600/30 blur-[80px]" />

        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-4 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 text-white/70 transition hover:border-red-500 hover:bg-red-500 hover:text-black"
        >
          ✕
        </button>

        <div className="relative px-7 pb-4 pt-8 text-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-red-400">Registrations open</p>
          <h2
            id="events-popup-title"
            className="mt-3 text-4xl font-extrabold uppercase tracking-tight"
            style={{ textShadow: '0 0 40px rgba(239,68,68,0.6)' }}
          >
            {POPUP.title}
          </h2>
        </div>

        <ul className="relative space-y-3 overflow-y-auto px-5 pb-5">
          {open.map((e) => (
            <li key={e.path} className="rounded-2xl border border-white/10 bg-white/4 p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-white/70">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-green-400" />
                    Open now
                  </span>
                  <h3 className="mt-2 text-2xl font-extrabold tracking-tight">{e.name}</h3>
                  {e.tagline && <p className="mt-1 text-sm text-gray-400">{e.tagline}</p>}
                  {e.date && <p className="mt-1 text-xs text-gray-500">{e.date}</p>}
                  {e.closesAt && (
                    <p className="mt-3 text-sm">
                      <span className="font-bold tabular-nums text-red-400">Closes in {countdown(e.closesAt, now)}</span>
                      <span className="block text-xs text-gray-500">{fmt(e.closesAt)}</span>
                    </p>
                  )}
                </div>
                <ActionButton url={e.registrationLink} onClick={onRegister} />
              </div>
            </li>
          ))}
        </ul>

        <div className="relative border-t border-white/10 px-5 py-4 text-center">
          <button
            type="button"
            onClick={close}
            className="text-xs uppercase tracking-[0.2em] text-white/40 transition hover:text-white"
          >
            Maybe later
          </button>
        </div>
      </div>

      <style>{`
        .events-pop { animation: eventsPop 0.45s cubic-bezier(0.22, 1, 0.36, 1); }
        @keyframes eventsPop {
          from { opacity: 0; transform: translateY(24px) scale(0.96); }
          to { opacity: 1; transform: none; }
        }
        @media (prefers-reduced-motion: reduce) { .events-pop { animation: none; } }
      `}</style>
    </div>
  )
}