#!/usr/bin/env node
import { pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
const METADATA_URL = 'https://fonts.google.com/metadata/fonts'
const TAGS_URL = 'https://api.github.com/repos/google/fonts/contents/tags/all/families.csv'
const CJK_SUBSETS = ['chinese-simplified', 'chinese-traditional', 'japanese', 'korean']
const CHINESE_SUBSETS = ['chinese-simplified', 'chinese-traditional', 'chinese-hongkong']
const REQUIRED_RUNTIME_FAMILIES = ['Noto Sans SC', 'Noto Serif SC']
const RUNTIME_TAG_PREFIXES = ['/Expressive/', '/Monospace/', '/Purpose/', '/Quality/', '/Sans/', '/Script/', '/Serif/', '/Slab/', '/Theme/']
const RUNTIME_PROFILES = [
  { categories: ['sans-serif'], tags: ['/Expressive/Calm', '/Expressive/Competent'], body: true },
  { categories: ['sans-serif', 'serif'], tags: ['/Expressive/Business', '/Expressive/Competent'], body: true },
  { categories: ['sans-serif'], tags: ['/Expressive/Calm', '/Expressive/Sincere', '/Expressive/Happy', '/Sans/Humanist', '/Sans/Rounded'], body: true },
  { categories: ['serif'], tags: ['/Expressive/Sincere', '/Expressive/Vintage', '/Serif/Transitional', '/Serif/Old Style Garalde'], body: true },
  { categories: ['display'], tags: ['/Expressive/Loud', '/Expressive/Rugged', '/Expressive/Active'] },
  { categories: ['display'], tags: ['/Expressive/Playful', '/Expressive/Happy', '/Expressive/Cute', '/Expressive/Artistic'] },
  { categories: ['sans-serif', 'display', 'monospace'], tags: ['/Expressive/Futuristic', '/Expressive/Competent', '/Expressive/Innovative', '/Theme/Techno', '/Sans/Geometric'] },
  { categories: ['serif', 'display'], tags: ['/Expressive/Sophisticated', '/Expressive/Fancy', '/Expressive/Vintage', '/Serif/Didone', '/Serif/Modern'] },
]
const normalizeCategory = value => String(value || 'sans-serif').trim().toLowerCase().replace(/\s+/g, '-')
function parseCsvColumns (line, lineNumber) {
  const columns = []
  let value = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"'
        index += 1
      } else {
        quoted = !quoted
      }
    } else if (character === ',' && !quoted) {
      columns.push(value)
      value = ''
    } else {
      value += character
    }
  }
  if (quoted) throw new Error(`Invalid Google Fonts tags CSV at line ${lineNumber}`)
  columns.push(value)
  return columns
}
function normalizeFonts(fonts = {}) {
  const entries = Object.keys(fonts)
  return { weights: [...new Set(entries.map(key => Number.parseInt(key, 10)).filter(Number.isFinite))].sort((a, b) => a - b), styles: [...new Set(entries.map(key => key.endsWith('i') ? 'italic' : 'normal'))].sort() }
}
export function parseGoogleFontsTagsCsv (source = '') {
  const tagsByFamily = new Map()
  for (const [index, rawLine] of source.split(/\r?\n/).entries()) {
    const line = rawLine.trim()
    if (!line) continue
    const columns = parseCsvColumns(line, index + 1)
    if (columns.length !== 4) throw new Error(`Invalid Google Fonts tags CSV at line ${index + 1}`)
    const [family, selector, name, rawWeight] = columns
    const weight = Number(rawWeight)
    if (!family || !name || !Number.isFinite(weight)) throw new Error(`Invalid Google Fonts tags CSV at line ${index + 1}`)
    if (selector) continue
    const tags = tagsByFamily.get(family) || []
    tags.push({ name, weight })
    tagsByFamily.set(family, tags)
  }
  return tagsByFamily
}
export function decodeGitHubFile (file) {
  if (typeof file?.content !== 'string' || file.encoding !== undefined && file.encoding !== 'base64') {
    throw new Error('GitHub tags response does not contain base64 file content')
  }
  return Buffer.from(file.content, 'base64').toString('utf8')
}
export function normalizeGoogleFontsSnapshot(metadata, tagsCsv, options = {}) {
  const tagsByFamily = parseGoogleFontsTagsCsv(tagsCsv)
  const fonts = (metadata?.familyMetadataList || []).map(item => {
    const { weights, styles } = normalizeFonts(item.fonts)
    return { family: item.family, category: normalizeCategory(item.category), subsets: [...new Set((item.subsets || []).filter(subset => subset !== 'menu'))].sort(), weights, styles, popularity: Number.isFinite(item.popularity) ? item.popularity : null, tags: (tagsByFamily.get(item.family) || []).map(tag => ({ name: String(tag.name), weight: Number(tag.weight) })).sort((a, b) => a.name.localeCompare(b.name)) }
  }).sort((a, b) => a.family.localeCompare(b.family))
  return { schemaVersion: 1, generatedAt: options.generatedAt || new Date().toISOString(), source: 'google-fonts', tagsAvailable: tagsByFamily.size > 0, fonts }
}

function tagWeight (font, name) { return font.tags.find(tag => tag.name === name)?.weight || 0 }
function qualityScore (font) { return ['/Quality/Concept', '/Quality/Drawing', '/Quality/Spacing', '/Quality/Wordspace'].reduce((score, name) => score + tagWeight(font, name), 0) / 4 }
function popularityScore (font) { return font.popularity === null ? 0 : Math.max(0, 12 - font.popularity / 100) }
function profileScore (font, tags) { return tags.reduce((score, name) => score + tagWeight(font, name), 0) / tags.length * 0.65 + qualityScore(font) * 0.25 + popularityScore(font) }
function isRuntimeCandidate (font) { return font.subsets.includes('latin') && !CJK_SUBSETS.some(subset => font.subsets.includes(subset)) && font.styles.includes('normal') && qualityScore(font) >= 55 }
function isCjkRuntimeCandidate (font) { return font.subsets.includes('latin') && CHINESE_SUBSETS.some(subset => font.subsets.includes(subset)) && font.styles.includes('normal') && font.tags.length > 0 }
function isBodyCandidate (font) { return ['sans-serif', 'serif', 'monospace'].includes(font.category) && font.weights.includes(400) && font.weights.includes(700) }
function addTopFonts (selected, fonts, score, limit) {
  fonts.sort((left, right) => score(right) - score(left) || (left.popularity ?? Number.MAX_SAFE_INTEGER) - (right.popularity ?? Number.MAX_SAFE_INTEGER) || left.family.localeCompare(right.family)).slice(0, limit).forEach(font => selected.add(font.family))
}
export function curateGoogleFontsSnapshot (snapshot) {
  const selected = new Set(REQUIRED_RUNTIME_FAMILIES)
  const candidates = snapshot.fonts.filter(isRuntimeCandidate)
  snapshot.fonts.filter(isCjkRuntimeCandidate).forEach(font => selected.add(font.family))
  for (const profile of RUNTIME_PROFILES) {
    const profileCandidates = candidates.filter(font => profile.categories.includes(font.category))
    addTopFonts(selected, profileCandidates, font => profileScore(font, profile.tags), 18)
    if (profile.body) addTopFonts(selected, profileCandidates.filter(isBodyCandidate), font => profileScore(font, profile.tags), 12)
  }
  for (const category of ['sans-serif', 'serif', 'display', 'handwriting', 'monospace']) {
    addTopFonts(selected, candidates.filter(font => font.category === category), qualityScore, 10)
  }
  return {
    ...snapshot,
    sourceFontCount: snapshot.fonts.length,
    fonts: snapshot.fonts.filter(font => selected.has(font.family)).map(font => ({
      ...font,
      tags: font.tags.filter(tag => RUNTIME_TAG_PREFIXES.some(prefix => tag.name.startsWith(prefix))),
    })).sort((left, right) => left.family.localeCompare(right.family)),
  }
}
export function serializeSnapshotModule(snapshot) { return `/* Generated by fonts:snapshot. Do not edit. */\nimport type { FontCatalogSnapshot } from './types'\nconst snapshot: FontCatalogSnapshot = ${JSON.stringify(snapshot)}\nexport default snapshot\n` }
async function fetchJson(url) { const response = await fetch(url); if (!response.ok) throw new Error(`Request failed (${response.status}): ${url}`); return JSON.parse((await response.text()).replace(/^\)\]\}'\s*/, '')) }
export async function snapshotGoogleFonts(options = {}) {
  const [metadata, tagsFile] = await Promise.all([
    fetchJson(options.metadataUrl || METADATA_URL),
    fetchJson(options.tagsUrl || TAGS_URL),
  ])
  return normalizeGoogleFontsSnapshot(metadata, decodeGitHubFile(tagsFile), { generatedAt: options.generatedAt })
}
async function main() {
  const valueFor = flag => { const index = process.argv.indexOf(flag); return index >= 0 ? process.argv[index + 1] : undefined }
  const input = valueFor('--input')
  const output = valueFor('--output') || new URL('../data/google-font-catalog.json', import.meta.url)
  const moduleOutput = valueFor('--module-output') || new URL('../src/fonts/catalog-data.ts', import.meta.url)
  if (process.argv.includes('--input') && !input) throw new Error('--input requires a path')
  if (process.argv.includes('--output') && !valueFor('--output')) throw new Error('--output requires a path')
  if (process.argv.includes('--module-output') && !valueFor('--module-output')) throw new Error('--module-output requires a path')
  const snapshot = input
    ? JSON.parse(await readFile(input, 'utf8'))
    : await snapshotGoogleFonts()
  if (!input) await writeFile(output, `${JSON.stringify(snapshot)}\n`)
  const runtimeSnapshot = curateGoogleFontsSnapshot(snapshot)
  await writeFile(moduleOutput, serializeSnapshotModule(runtimeSnapshot))
  process.stdout.write(`Wrote ${runtimeSnapshot.fonts.length} curated fonts from ${snapshot.fonts.length} source fonts to ${moduleOutput}${input ? '' : ` and ${output}`}\n`)
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().catch(error => { console.error(error); process.exitCode = 1 })
