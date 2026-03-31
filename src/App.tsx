import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type YesNo = 'yes' | 'no'

type WeatherSnapshot = {
  temperature: number | null
  apparentTemperature: number | null
  weatherCode: number | null
  fetchedAt: string
  cityLabel?: string
}

type Entry = {
  id: string
  date: string
  smellScore: number
  confidence: number
  notableScents: {
    coffee: number | null
    perfume: number | null
    soap: number | null
    food: number | null
  }
  tags: {
    exercised: YesNo
    studied: YesNo
    congested: YesNo
    nasalSteroids: YesNo
  }
  sleepHours: number
  notes: string
  weather: WeatherSnapshot | null
}

type AppSettings = {
  cityLabel: string
}

const API_BASE = window.location.origin
const STORAGE_KEY = 'smell-tracker.entries.v2'
const SETTINGS_KEY = 'smell-tracker.settings.v2'
const today = new Date().toISOString().slice(0, 10)

const HAIFA_FALLBACK = {
  latitude: 32.794,
  longitude: 35.021,
  cityLabel: "Neve Sha'anan, Haifa",
}

const smellScale = [
  { value: 1, short: 'Nothing', description: 'Absolutely nothing.' },
  { value: 2, short: 'Hint only when equalizing', description: 'Only the faintest hint, and only when I equalize or pump my nose.' },
  { value: 3, short: 'A bit more when equalizing', description: 'A bit more than a hint, but still only when I equalize or pump my nose.' },
  { value: 4, short: 'Close-up only', description: 'I can notice smells close up or while eating, but not much beyond that.' },
  { value: 5, short: 'Pretty good while eating', description: 'Food smells come through fairly well while eating, but the room still feels muted.' },
  { value: 6, short: 'Some ambient smell', description: 'I can pick up some smells around me without trying, though not fully.' },
  { value: 7, short: 'Full smell', description: 'My sense of smell feels basically full and natural.' },
] as const

const weatherCodeLabels: Record<number, string> = {
  0: 'Clear',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Rime fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  71: 'Light snow',
  73: 'Snow',
  75: 'Heavy snow',
  80: 'Rain showers',
  81: 'Showers',
  82: 'Heavy showers',
  95: 'Thunderstorm',
}

function createEmptyEntry(date = today): Entry {
  return {
    id: date,
    date,
    smellScore: 4,
    confidence: 5,
    notableScents: {
      coffee: null,
      perfume: null,
      soap: null,
      food: null,
    },
    tags: {
      exercised: 'no',
      studied: 'no',
      congested: 'no',
      nasalSteroids: 'no',
    },
    sleepHours: 8,
    notes: '',
    weather: null,
  }
}

function weatherLabel(code: number | null | undefined) {
  if (code == null) return 'Unknown'
  return weatherCodeLabels[code] ?? 'Unknown'
}

function average(values: number[]) {
  if (!values.length) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function linePath(points: Array<{ x: number; y: number }>) {
  if (!points.length) return ''
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`).join(' ')
}

function getSmellLevel(value: number) {
  return smellScale.find((level) => level.value === value) ?? smellScale[0]
}

function sortEntries(items: Entry[]) {
  return [...items].sort((a, b) => b.date.localeCompare(a.date))
}

function readLocalEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as Entry[]
    return Array.isArray(parsed) ? sortEntries(parsed) : []
  } catch {
    return []
  }
}

function saveLocalEntries(entries: Entry[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
}

function readLocalSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return { cityLabel: HAIFA_FALLBACK.cityLabel }
    const parsed = JSON.parse(raw)
    return { cityLabel: parsed.cityLabel || HAIFA_FALLBACK.cityLabel }
  } catch {
    return { cityLabel: HAIFA_FALLBACK.cityLabel }
  }
}

export default function App() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [entry, setEntry] = useState<Entry>(createEmptyEntry())
  const [status, setStatus] = useState('')
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [settings, setSettings] = useState<AppSettings>({ cityLabel: HAIFA_FALLBACK.cityLabel })
  const [storageMode, setStorageMode] = useState<'pi' | 'browser'>('browser')
  const autoWeatherDateRef = useRef<string | null>(null)

  useEffect(() => {
    async function loadInitialData() {
      try {
        const [entriesRes, settingsRes] = await Promise.all([
          fetch(`${API_BASE}/api/entries`),
          fetch(`${API_BASE}/api/settings`),
        ])
        if (!entriesRes.ok || !settingsRes.ok) throw new Error('Storage API unavailable')
        const saved = (await entriesRes.json()) as Entry[]
        const loadedSettings = (await settingsRes.json()) as AppSettings
        const sorted = Array.isArray(saved) ? sortEntries(saved) : []
        const nextSettings = { cityLabel: loadedSettings.cityLabel || HAIFA_FALLBACK.cityLabel }
        setEntries(sorted)
        setSettings(nextSettings)
        setStorageMode('pi')
        const todaysEntry = sorted.find((item) => item.date === today)
        setEntry(todaysEntry ?? createEmptyEntry())
      } catch {
        const localEntries = readLocalEntries()
        const localSettings = readLocalSettings()
        setEntries(localEntries)
        setSettings(localSettings)
        setStorageMode('browser')
        const todaysEntry = localEntries.find((item) => item.date === today)
        setEntry(todaysEntry ?? createEmptyEntry())
        setStatus('Using browser storage here. Pi storage is only available on the Pi-hosted version.')
      }
    }

    loadInitialData()
  }, [])

  const sortedHistory = useMemo(() => [...entries].sort((a, b) => a.date.localeCompare(b.date)), [entries])

  const overview = useMemo(() => {
    const recent = sortedHistory.slice(-7)
    const smellAvg = average(recent.map((item) => item.smellScore))
    const confidenceAvg = average(recent.map((item) => item.confidence))
    const lowDays = recent.filter((item) => item.smellScore <= 2).length
    return {
      totalDays: entries.length,
      smellAvg,
      confidenceAvg,
      lowDays,
    }
  }, [entries, sortedHistory])

  const chartPoints = useMemo(() => {
    const recent = sortedHistory.slice(-14)
    if (!recent.length) return [] as Array<{ x: number; y: number; label: string; value: number }>
    return recent.map((item, index) => ({
      x: (index / Math.max(recent.length - 1, 1)) * 100,
      y: 100 - ((item.smellScore - 1) / (smellScale.length - 1)) * 100,
      label: item.date.slice(5),
      value: item.smellScore,
    }))
  }, [sortedHistory])

  async function loadWeatherForCoords(latitude: number, longitude: number, cityLabel: string) {
    const response = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`,
    )
    const data = await response.json()
    const snapshot: WeatherSnapshot = {
      temperature: data.current?.temperature_2m ?? null,
      apparentTemperature: data.current?.apparent_temperature ?? null,
      weatherCode: data.current?.weather_code ?? null,
      fetchedAt: new Date().toISOString(),
      cityLabel,
    }
    setEntry((current) => ({ ...current, weather: snapshot }))
    setStatus(cityLabel === HAIFA_FALLBACK.cityLabel ? `Weather updated using ${cityLabel}.` : 'Weather updated from your location.')
  }

  async function fetchWeather() {
    setWeatherLoading(true)
    setStatus('')

    const fallback = async () => {
      try {
        await loadWeatherForCoords(HAIFA_FALLBACK.latitude, HAIFA_FALLBACK.longitude, HAIFA_FALLBACK.cityLabel)
      } catch {
        setStatus('Could not fetch weather right now.')
      } finally {
        setWeatherLoading(false)
      }
    }

    if (!navigator.geolocation) {
      await fallback()
      return
    }

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          await loadWeatherForCoords(coords.latitude, coords.longitude, 'Your location')
        } catch {
          await fallback()
          return
        }
        setWeatherLoading(false)
      },
      async () => {
        await fallback()
      },
      { enableHighAccuracy: false, timeout: 12000 },
    )
  }

  useEffect(() => {
    if (autoWeatherDateRef.current === entry.date || entry.weather) return
    autoWeatherDateRef.current = entry.date
    void fetchWeather()
  }, [entry.date, entry.weather])

  function updateEntry<K extends keyof Entry>(key: K, value: Entry[K]) {
    setEntry((current) => ({ ...current, [key]: value }))
  }

  async function persistEntries(nextEntries: Entry[]) {
    if (storageMode === 'pi') {
      await fetch(`${API_BASE}/api/entries`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextEntries),
      })
      return
    }
    saveLocalEntries(nextEntries)
  }

  async function saveToday() {
    const entryToSave = { ...entry, id: entry.date }
    const nextEntries = sortEntries([entryToSave, ...entries.filter((item) => item.date !== entry.date)])
    setEntries(nextEntries)
    setEntry(entryToSave)
    try {
      await persistEntries(nextEntries)
      setStatus(storageMode === 'pi' ? 'Saved on the Raspberry Pi.' : 'Saved in this browser.')
    } catch {
      setStatus(storageMode === 'pi' ? 'Could not save to the Raspberry Pi.' : 'Could not save in this browser.')
    }
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'smell-tracker-data.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  function loadEntry(selected: Entry) {
    setEntry(selected)
    setStatus(`Loaded ${selected.date}.`)
  }

  return (
    <div className="app-shell">
      <header className="hero-card">
        <div>
          <p className="eyebrow">Daily smell tracker</p>
          <h1>Track how your sense of smell changes, day by day.</h1>
          <p className="hero-copy">
            A calm daily check-in with a clearer smell scale, automatic weather, and a simple record you can keep
            consistent over time.
          </p>
        </div>
        <div className="hero-actions">
          <button className="primary-button" onClick={saveToday}>
            Save today’s check-in
          </button>
          <button className="secondary-button" onClick={exportData}>
            Export data
          </button>
        </div>
      </header>

      <section className="overview-grid">
        <article className="metric-card">
          <span>Total days tracked</span>
          <strong>{overview.totalDays}</strong>
        </article>
        <article className="metric-card">
          <span>7-day smell average</span>
          <strong>{overview.smellAvg ? overview.smellAvg.toFixed(1) : '—'}</strong>
        </article>
        <article className="metric-card">
          <span>7-day confidence</span>
          <strong>{overview.confidenceAvg ? overview.confidenceAvg.toFixed(1) : '—'}</strong>
        </article>
        <article className="metric-card">
          <span>Very low-smell days</span>
          <strong>{overview.lowDays}</strong>
        </article>
      </section>

      <main className="main-grid">
        <section className="panel form-panel">
          <div className="panel-header">
            <div>
              <p className="section-label">Today</p>
              <h2>Daily check-in</h2>
            </div>
            <input
              className="date-input"
              type="date"
              value={entry.date}
              onChange={(e) => updateEntry('date', e.target.value)}
            />
          </div>

          <div className="field-grid sliders">
            <label className="smell-scale-card full-width">
              <span>Smelling capability</span>
              <b>
                Level {entry.smellScore} · {getSmellLevel(entry.smellScore).short}
              </b>
              <p className="scale-description">{getSmellLevel(entry.smellScore).description}</p>
              <input
                type="range"
                min="1"
                max={String(smellScale.length)}
                value={entry.smellScore}
                onChange={(e) => updateEntry('smellScore', Number(e.target.value))}
              />
              <div className="scale-markers">
                {smellScale.map((level) => (
                  <button
                    key={level.value}
                    type="button"
                    className={entry.smellScore === level.value ? 'scale-chip active' : 'scale-chip'}
                    onClick={() => updateEntry('smellScore', level.value)}
                  >
                    <strong>{level.value}</strong>
                    <span>{level.short}</span>
                  </button>
                ))}
              </div>
            </label>
            <label>
              <span>How confident are you in today’s rating?</span>
              <b>{entry.confidence}/10</b>
              <input
                type="range"
                min="1"
                max="10"
                value={entry.confidence}
                onChange={(e) => updateEntry('confidence', Number(e.target.value))}
              />
            </label>
            <label>
              <span>Sleep hours</span>
              <b>{entry.sleepHours.toFixed(1)}h</b>
              <input
                type="range"
                min="0"
                max="12"
                step="0.5"
                value={entry.sleepHours}
                onChange={(e) => updateEntry('sleepHours', Number(e.target.value))}
              />
            </label>
          </div>

          <div className="panel-subsection">
            <p className="section-label">Day context</p>
            <h3>What was today like?</h3>
            <div className="pill-grid">
              {(
                [
                  ['exercised', 'Exercised'],
                  ['studied', 'Studied'],
                  ['congested', 'Congested'],
                  ['nasalSteroids', 'Took nasal steroids'],
                ] as const
              ).map(([key, label]) => (
                <div className="pill-group" key={key}>
                  <span>{label}</span>
                  <div className="toggle-row">
                    {(['yes', 'no'] as YesNo[]).map((option) => (
                      <button
                        key={option}
                        type="button"
                        className={entry.tags[key] === option ? 'pill active' : 'pill'}
                        onClick={() =>
                          setEntry((current) => ({
                            ...current,
                            tags: { ...current.tags, [key]: option },
                          }))
                        }
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="panel-subsection">
            <div className="panel-header compact">
              <div>
                <p className="section-label">Automatic</p>
                <h3>Weather snapshot</h3>
              </div>
              <button className="secondary-button" onClick={fetchWeather} disabled={weatherLoading}>
                {weatherLoading ? 'Refreshing weather…' : 'Refresh weather'}
              </button>
            </div>

            <div className="weather-box">
              {entry.weather ? (
                <>
                  <div>
                    <span>Conditions</span>
                    <strong>{weatherLabel(entry.weather.weatherCode)}</strong>
                  </div>
                  <div>
                    <span>Temperature</span>
                    <strong>{entry.weather.temperature != null ? `${entry.weather.temperature}°C` : '—'}</strong>
                  </div>
                  <div>
                    <span>Feels like</span>
                    <strong>
                      {entry.weather.apparentTemperature != null ? `${entry.weather.apparentTemperature}°C` : '—'}
                    </strong>
                  </div>
                  <div>
                    <span>Source</span>
                    <strong>{entry.weather.cityLabel || settings.cityLabel}</strong>
                  </div>
                </>
              ) : (
                <p>Weather will be added automatically from your location, with Haifa as fallback.</p>
              )}
            </div>
          </div>

          <label className="text-field notes-field">
            <span>Notes</span>
            <textarea
              rows={5}
              placeholder="Anything notable today? New scent, illness, medication, exercise, food, or recovery details."
              value={entry.notes}
              onChange={(e) => updateEntry('notes', e.target.value)}
            />
          </label>


          <div className="panel-subsection">
            <div className="panel-header compact">
              <div>
                <p className="section-label">Specific scents</p>
                <h3>Quick smell tests</h3>
              </div>
            </div>
            <div className="field-grid sliders">
              {Object.entries(entry.notableScents).map(([key, value]) => (
                <label key={key}>
                  <span>{key.charAt(0).toUpperCase() + key.slice(1)}</span>
                  <b>{value == null ? 'Optional' : `${value}/7`}</b>
                  <input
                    type="range"
                    min="1"
                    max={String(smellScale.length)}
                    value={value ?? 1}
                    onChange={(e) =>
                      setEntry((current) => ({
                        ...current,
                        notableScents: {
                          ...current.notableScents,
                          [key]: Number(e.target.value),
                        },
                      }))
                    }
                  />
                  <button
                    type="button"
                    className={value == null ? 'pill active' : 'pill'}
                    onClick={() =>
                      setEntry((current) => ({
                        ...current,
                        notableScents: {
                          ...current.notableScents,
                          [key]: null,
                        },
                      }))
                    }
                  >
                    Leave blank
                  </button>
                </label>
              ))}
            </div>
          </div>

          {status ? <p className="status-line">{status}</p> : null}
        </section>

        <section className="panel insights-panel">
          <div className="panel-header">
            <div>
              <p className="section-label">History</p>
              <h2>Patterns over time</h2>
            </div>
          </div>

          <div className="chart-card">
            {chartPoints.length ? (
              <svg viewBox="0 0 100 100" className="chart" preserveAspectRatio="none" aria-label="Smell history chart">
                {[0, 25, 50, 75, 100].map((line) => (
                  <line key={line} x1="0" x2="100" y1={line} y2={line} className="chart-grid" />
                ))}
                <path d={linePath(chartPoints)} className="chart-line" />
                {chartPoints.map((point) => (
                  <g key={point.label}>
                    <circle cx={point.x} cy={point.y} r="1.8" className="chart-dot" />
                    <title>
                      {point.label}: {point.value}/7
                    </title>
                  </g>
                ))}
              </svg>
            ) : (
              <div className="empty-state">Save a few days to start seeing your trend line.</div>
            )}
          </div>

          <div className="storage-note">
            <span>Storage</span>
            <strong>{storageMode === 'pi' ? 'Raspberry Pi' : 'Browser backup mode'}</strong>
          </div>

          <div className="history-list">
            {entries.length ? (
              entries.map((item) => (
                <button key={item.id} className="history-item" onClick={() => loadEntry(item)}>
                  <div>
                    <strong>{item.date}</strong>
                    <span>
                      {item.weather
                        ? `${weatherLabel(item.weather.weatherCode)} · ${item.weather.temperature ?? '—'}°C`
                        : 'No weather'}
                    </span>
                  </div>
                  <div className="history-score">
                    <span>Smell</span>
                    <strong>{item.smellScore}/7</strong>
                  </div>
                </button>
              ))
            ) : (
              <div className="empty-state history-empty">No entries yet. Your first check-in will appear here.</div>
            )}
          </div>
        </section>
      </main>
    </div>
  )
}
