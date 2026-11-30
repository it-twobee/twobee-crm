'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { temaDi } from '@/lib/tema'

type Theme = 'dark' | 'light'

interface ThemeContextValue {
  theme: Theme
  setTheme: (t: Theme) => void
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('dark')
  const { chiave, base } = temaDi(usePathname() ?? '')
  /* il tema con cui il server ha disegnato la pagina: quello a cui si torna
     uscendo da una sezione che ne ha uno suo */
  const delServer = useRef<Theme | null>(null)

  useEffect(() => {
    const attributo = (): Theme => document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
    delServer.current ??= base ? 'dark' : attributo()
    const stored = localStorage.getItem(chiave) as Theme | null
    const t = stored === 'light' || stored === 'dark' ? stored : base ?? delServer.current
    setThemeState(t)
    document.documentElement.setAttribute('data-theme', t)
  }, [chiave, base])

  const setTheme = (t: Theme) => {
    setThemeState(t)
    localStorage.setItem(chiave, t)
    document.documentElement.setAttribute('data-theme', t)
  }

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
