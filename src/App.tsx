import { useEffect, useMemo, useState } from 'react'
import './App.css'

type YesNo = 'yes' | 'no' | 'unsure'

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
    coffee: number
    perfume: number
    soap: number
    food: number
  }
  tags: {
    exercised: YesNo
    worked: YesNo
    studied: YesNo
    congested: YesNo
  }
  sleepHours: number
  stress: number
  energy: number
  notes: string
  weather: WeatherSnapshot | null
}

const API_BASE = window.location.origin

const today = new Date().toISOString().slice(0, 10)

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
    smellScore: 5,
    confidence: 5,
    notableScents: {
      coffee: 5,
      perfume: 5,
      soap: 5,
      food: 5,
    },
    tags: {
      exercised: 'unsure',
      worked: 'unsure',
      studied: 'unsure',
      congested: 'unsure',
    },
    sleepHours: 8,
    stress: 5,
    energy: 5,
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

export default function App() {
  const [entries, setEntries] = useState<Entry[]>([])
  const [entry, setEntry] = useState<Entry>(createEmptyEntry())
  const [status, setStatus] = useState('')
  const [weatherLoading, setWeatherLoading] = useState(false)
  const [settings, setSettings] = useState({ cityLabel: '' })

  useEffect(() => {
    async function loadInitialData() {
      try {
        const [entriesRes, settingsRes] = await Promise.all([
          fetch(`${API_BASE}/api/entries`),
          fetch(`${API_BASE}/api/settings`),
        ])
        const saved = (await entriesRes.json()) as Entry[]
        const loadedSettings = (await settingsRes.json()) as { cityLabel: string }
        const sorted = Array.isArray(saved) ? saved.sort((a, b) => b.date.localeCompare(a.date)) : []
        setEntries(sorted)
        setSettings({ cityLabel: loadedSettings.cityLabel ?? '' })
        const todaysEntry = sorted.find((item) => item.date === today)
        setEntry(todaysEntry ?? createEmptyEntry())
      } catch {
        setStatus('Could not reach the Pi storage API.')
      }
    }

    loadInitialData()
  }, [])

  const sortedHistory = useMemo(() => [...entries].sort((a, b) => a.date.localeCompare(b.date)), [entries])

  const overview = useMemo(() => {
    const recent = sortedHistory.slice(-7)
    const smellAvg = average(recent.map((item) => item.smellScore))
    const confidenceAvg = average(recent.map((item) => item.confidence))
    const lowDays = recent.filter((item) => item.smellScore <= 3).length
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
      y: 100 - ((item.smellScore - 1) / 9) * 100,
      label: item.date.slice(5),
      value: item.smellScore,
    }))
  }, [sortedHistory])

  async function fetchWeather() {
    if (!navigator.geolocation) {
      setStatus('Geolocation is not available on this device.')
      return
    }

    setWeatherLoading(true)
    setStatus('')

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const response = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${coords.latitude}&longitude=${coords.longitude}&current=temperature_2m,apparent_temperature,weather_code&timezone=auto`,
          )
          const data = await response.json()
          const snapshot: WeatherSnapshot = {
            temperature: data.current?.temperature_2m ?? null,
            apparentTemperature: data.current?.apparent_temperature ?? null,
            weatherCode: data.current?.weather_code ?? null,
            fetchedAt: new Date().toISOString(),
            cityLabel: settings.cityLabel || undefined,
          }
          setEntry((current) => ({ ...current, weather: snapshot }))
          setStatus('Weather updated for today.')
        } catch {
          setStatus('Could not fetch weather right now.')
        } finally {
          setWeatherLoading(false)
        }
      },
      () => {
        setStatus('Location permission was denied, so weather was skipped.')
        setWeatherLoading(false)
      },
      { enableHighAccuracy: false, timeout: 12000 },
    )
  }

  function updateEntry<K extends keyof Entry>(key: K, value: Entry[K]) {
    setEntry((current) => ({ ...current, [key]: value }))
  }

  async function saveToday() {
    const nextEntries = [entry, ...entries.filter((item) => item.date !== entry.date)].sort((a, b) =>
      b.date.localeCompare(a.date),
    )
    setEntries(nextEntries)
    try {
      await fetch(`${API_BASE}/api/entries`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextEntries),
      })
      setStatus('Saved on the Raspberry Pi.')
    } catch {
      setStatus('Could not save to the Raspberry Pi.')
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
            A calm daily check-in with simple ratings, optional notes, and automatic weather saved locally on your
            device.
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
          <span>Low-smell days this week</span>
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
            <label>
              <span>Overall smell strength</span>
              <b>{entry.smellScore}/10</b>
              <input
                type="range"
                min="1"
                max="10"
                value={entry.smellScore}
                onChange={(e) => updateEntry('smellScore', Number(e.target.value))}
              />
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
            <label>
              <span>Stress level</span>
              <b>{entry.stress}/10</b>
              <input
                type="range"
                min="1"
                max="10"
                value={entry.stress}
                onChange={(e) => updateEntry('stress', Number(e.target.value))}
              />
            </label>
            <label>
              <span>Energy level</span>
              <b>{entry.energy}/10</b>
              <input
                type="range"
                min="1"
                max="10"
                value={entry.energy}
                onChange={(e) => updateEntry('energy', Number(e.target.value))}
              />
            </label>
          </div>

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
                  <b>{value}/10</b>
                  <input
                    type="range"
                    min="1"
                    max="10"
                    value={value}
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
                </label>
              ))}
            </div>
          </div>

          <div className="panel-subsection">
            <p className="section-label">Day context</p>
            <h3>What was today like?</h3>
            <div className="pill-grid">
              {(
                [
                  ['exercised', 'Exercised'],
                  ['worked', 'Worked'],
                  ['studied', 'Studied'],
                  ['congested', 'Congested'],
                ] as const
              ).map(([key, label]) => (
                <div className="pill-group" key={key}>
                  <span>{label}</span>
                  <div className="toggle-row">
                    {(['yes', 'no', 'unsure'] as YesNo[]).map((option) => (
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
                {weatherLoading ? 'Getting weather…' : 'Use my location'}
              </button>
            </div>

            <label className="text-field">
              <span>City label (optional)</span>
              <input
                type="text"
                placeholder="e.g. Tel Aviv"
                value={settings.cityLabel}
                onChange={async (e) => {
                  const next = { cityLabel: e.target.value }
                  setSettings(next)
                  try {
                    await fetch(`${API_BASE}/api/settings`, {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(next),
                    })
                  } catch {}
                }}
              />
            </label>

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
                    <span>Label</span>
                    <strong>{entry.weather.cityLabel || 'Current location'}</strong>
                  </div>
                </>
              ) : (
                <p>No weather added yet for this entry.</p>
              )}
            </div>
          </div>

          <label className="text-field notes-field">
            <span>Notes</span>
            <textarea
              rows={5}
              placeholder="Anything notable today? New scent, illness, medication, stress, exercise, etc."
              value={entry.notes}
              onChange={(e) => updateEntry('notes', e.target.value)}
            />
          </label>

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
                      {point.label}: {point.value}/10
                    </title>
                  </g>
                ))}
              </svg>
            ) : (
              <div className="empty-state">Save a few days to start seeing your trend line.</div>
            )}
          </div>

          <div className="history-list">
            {entries.length ? (
              entries.map((item) => (
                <button key={item.id} className="history-item" onClick={() => loadEntry(item)}>
                  <div>
                    <strong>{item.date}</strong>
                    <span>
                      {item.weather ? `${weatherLabel(item.weather.weatherCode)} · ${item.weather.temperature ?? '—'}°C` : 'No weather'}
                    </span>
                  </div>
                  <div className="history-score">
                    <span>Smell</span>
                    <strong>{item.smellScore}/10</strong>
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
