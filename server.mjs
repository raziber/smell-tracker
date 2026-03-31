import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const app = express()
const port = Number(process.env.PORT || 4321)
const dataDir = path.join(__dirname, 'data')
const dataFile = path.join(dataDir, 'entries.json')
const settingsFile = path.join(dataDir, 'settings.json')
const distDir = path.join(__dirname, 'dist')

fs.mkdirSync(dataDir, { recursive: true })

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {
    return fallback
  }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}

app.use(express.json({ limit: '1mb' }))
app.use((_, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS')
  if (_.method === 'OPTIONS') return res.sendStatus(204)
  next()
})

app.get('/api/entries', (_, res) => {
  const entries = readJson(dataFile, [])
  res.json(entries)
})

app.put('/api/entries', (req, res) => {
  const entries = Array.isArray(req.body) ? req.body : []
  writeJson(dataFile, entries)
  res.json({ ok: true, count: entries.length })
})

app.get('/api/settings', (_, res) => {
  res.json(readJson(settingsFile, { cityLabel: '' }))
})

app.put('/api/settings', (req, res) => {
  const settings = req.body && typeof req.body === 'object' ? req.body : { cityLabel: '' }
  writeJson(settingsFile, settings)
  res.json({ ok: true })
})

app.use(express.static(distDir))
app.get('*', (_, res) => {
  res.sendFile(path.join(distDir, 'index.html'))
})

app.listen(port, '0.0.0.0', () => {
  console.log(`Smell Tracker running on http://0.0.0.0:${port}`)
})
