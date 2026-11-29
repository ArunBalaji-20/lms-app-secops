import type { ReactNode } from 'react'
import Sidebar from './Sidebar'
import Navbar from './Navbar'
import Footer from './Footer'

/** Signed-in layout: fixed navy sidebar + top navbar + scrollable content + footer. */
export default function AppShell({
  children,
  size = 'default',
  hideGlobalSidebar = false,
}: {
  children: ReactNode
  /** `wide` for two-column import layouts. `full` removes the max-width cap
   *  entirely, for the course reader's own outline+content two-pane layout. */
  size?: 'default' | 'wide' | 'full'
  /** Lets the course reader hide the app's own nav rail while its own course
   *  outline panel is open, so the two don't compete for width — it comes back
   *  the moment that panel is collapsed. */
  hideGlobalSidebar?: boolean
}) {
  return (
    <div className="flex min-h-dvh bg-background">
      {!hideGlobalSidebar && <Sidebar />}
      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar />
        <main className={`flex-1 ${size === 'full' ? '' : 'px-4 py-6 sm:px-6 sm:py-8'}`}>
          {size === 'full' ? (
            children
          ) : (
            <div className={`mx-auto w-full ${size === 'wide' ? 'max-w-6xl' : 'max-w-4xl'}`}>
              {children}
            </div>
          )}
        </main>
        {size !== 'full' && <Footer />}
      </div>
    </div>
  )
}
