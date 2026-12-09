import { jalaaliMonthLength } from 'jalaali-js'

// Vercel serverless proxy: holidayapi.ir does not expose browser CORS headers.
export default async function handler(req: any, res: any) {
  const year = Number(req.query?.year)
  const month = Number(req.query?.month)
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || year < 1300 || year > 1600) {
    res.status(400).json({ error: 'Invalid Jalali year/month' })
    return
  }

  const monthLength = jalaaliMonthLength(year, month)
  const results: Record<string, unknown> = {}
  const days = Array.from({ length: monthLength }, (_, index) => index + 1)

  // Keep the upstream concurrency modest and cache the result at the edge for one day.
  for (let index = 0; index < days.length; index += 6) {
    const batch = days.slice(index, index + 6)
    const values = await Promise.all(batch.map(async day => {
      try {
        const response = await fetch(`https://holidayapi.ir/jalali/${year}/${month}/${day}`)
        if (!response.ok) return null
        return { day, data: await response.json() }
      } catch {
        return null
      }
    }))
    for (const value of values) {
      if (value) results[`${year}/${String(month).padStart(2, '0')}/${String(value.day).padStart(2, '0')}`] = value.data
    }
  }

  res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800')
  res.status(200).json(results)
}
