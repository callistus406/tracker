'use client'

import { useEffect, useRef } from 'react'
import { CONFETTI_EVENT } from '@/lib/feel'

interface Piece {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  spin: number
  angle: number
  color: string
}

const COLORS = ['#34d399', '#fbbf24', '#60a5fa', '#f472b6', '#a78bfa', '#f87171']
const DURATION_MS = 1800

/** A short burst of confetti from the top of the screen. Skipped when the person prefers reduced motion. */
export function Confetti() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0

    const burst = () => {
      const el = canvas.current
      const ctx = el?.getContext('2d')
      if (!el || !ctx || reduce.matches) return
      cancelAnimationFrame(frame)
      const dpr = window.devicePixelRatio || 1
      el.width = window.innerWidth * dpr
      el.height = window.innerHeight * dpr
      ctx.scale(dpr, dpr)
      const w = window.innerWidth
      const pieces: Piece[] = Array.from({ length: 90 }, () => ({
        x: w / 2 + (Math.random() - 0.5) * w * 0.4,
        y: -10,
        vx: (Math.random() - 0.5) * 9,
        vy: 2 + Math.random() * 5,
        size: 5 + Math.random() * 6,
        spin: (Math.random() - 0.5) * 0.4,
        angle: Math.random() * Math.PI,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
      }))
      const t0 = performance.now()
      const draw = (now: number) => {
        const t = now - t0
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
        for (const p of pieces) {
          p.vy += 0.12
          p.x += p.vx
          p.y += p.vy
          p.angle += p.spin
          ctx.save()
          ctx.globalAlpha = Math.max(0, 1 - t / DURATION_MS)
          ctx.translate(p.x, p.y)
          ctx.rotate(p.angle)
          ctx.fillStyle = p.color
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
          ctx.restore()
        }
        if (t < DURATION_MS) frame = requestAnimationFrame(draw)
        else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)
      }
      frame = requestAnimationFrame(draw)
    }

    window.addEventListener(CONFETTI_EVENT, burst)
    return () => {
      window.removeEventListener(CONFETTI_EVENT, burst)
      cancelAnimationFrame(frame)
    }
  }, [])

  return <canvas ref={canvas} aria-hidden className="pointer-events-none fixed inset-0 z-50 h-full w-full" style={{ width: '100%', height: '100%' }} />
}
