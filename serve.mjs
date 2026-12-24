import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('./dist/', import.meta.url))
const port = 4818
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
}
const server = http.createServer((req, res) => {
  try {
    const end = (code) => {
      res.writeHead(code)
      res.end()
    }
    if (req.headers.host !== '127.0.0.1:' + port) return end(403)
    if (!['GET', 'HEAD'].includes(req.method)) return end(405)
    let name = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
    if (/^\/(practice|space|player\/[\w-]+)?$/.test(name)) name = '/index.html'
    let file = path.resolve(root, '.' + name)
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return end(404)
    const size = fs.statSync(file).size
    let start = 0,
      stop = size - 1
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
    if (range) {
      start = Number(range[1])
      if (range[2]) stop = Math.min(stop, Number(range[2]))
      if (start > stop) {
        res.setHeader('Content-Range', 'bytes */' + size)
        return end(416)
      }
      res.setHeader('Content-Range', 'bytes ' + start + '-' + stop + '/' + size)
    }
    res.writeHead(range ? 206 : 200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream',
      'Accept-Ranges': 'bytes',
      'Content-Length': stop - start + 1,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Permissions-Policy': 'microphone=(), camera=(), geolocation=()',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    })
    if (req.method === 'HEAD') return res.end()
    fs.createReadStream(file, { start, end: stop })
      .on('error', () => res.destroy())
      .pipe(res)
  } catch {
    res.writeHead(400)
    res.end()
  }
})
server.on('error', (err) => {
  console.error(
    err.code === 'EADDRINUSE'
      ? '端口已使用，如果 Beyond 已启动，请访问 http://127.0.0.1:4818/'
      : err.message,
  )
  process.exitCode = 1
})
server.listen(port, '127.0.0.1', () => console.log('beyond.  http://127.0.0.1:4818/'))
