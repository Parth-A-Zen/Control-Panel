import '@fontsource/alegreya-sans/400.css'
import '@fontsource/alegreya-sans/500.css'
import '@fontsource/alegreya-sans/700.css'
import '@fontsource/marcellus/400.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './style.css'

// Mockups at /mock and /nav, left out of production builds.
const path = import.meta.env.DEV ? location.pathname.replace(/\/$/, '') : ''
const Page = location.pathname.replace(/\/$/, '') === '/tools/whiteboard' ? (await import('./Whiteboard.tsx')).Whiteboard
  : location.pathname.replace(/\/$/, '') === '/tools/notes' ? (await import('./Notes.tsx')).Notes
  : import.meta.env.DEV && path === '/mock' ? (await import('./mock/Mock.tsx')).Mock
  : import.meta.env.DEV && path === '/nav' ? (await import('./mock/Nav.tsx')).Nav
  : App

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
)
