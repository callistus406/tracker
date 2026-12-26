'use client'

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'

interface ToastOpts {
  action?: { label: string; onClick: () => void }
  ms?: number
}
interface ToastState extends ToastOpts {
  id: number
  message: string
}

/** Newest toasts stack; older ones drop off so an unlock can't hide "Undo". */
const MAX_VISIBLE = 3

const Ctx = createContext<(message: string, opts?: ToastOpts) => void>(() => {})
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastState[]>([])
  const nextId = useRef(0)

  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), [])

  const show = useCallback(
    (message: string, opts: ToastOpts = {}) => {
      const id = ++nextId.current
      setToasts((all) => [...all, { id, message, ...opts }].slice(-MAX_VISIBLE))
      setTimeout(() => dismiss(id), opts.ms ?? 5000)
    },
    [dismiss],
  )

  return (
    <Ctx.Provider value={show}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex flex-col items-center gap-2 px-4 md:bottom-6"
        aria-live="polite"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="pointer-events-auto flex max-w-full items-center gap-4 rounded-xl bg-fg px-4 py-2.5 text-sm text-page shadow-lg"
          >
            <span className="min-w-0 break-words whitespace-pre-line">{toast.message}</span>
            {toast.action && (
              <button
                className="font-semibold underline"
                onClick={() => {
                  toast.action!.onClick()
                  dismiss(toast.id)
                }}
              >
                {toast.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  )
}
