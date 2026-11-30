/** The landing page's chunk: its fonts, its styles and its document title. */
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/space-grotesk'
import { useEffect } from 'react'
import copy from './copy'
import { Landing } from './Landing'
import './landing.css'

export default function LandingPage() {
  useEffect(() => {
    document.title = copy.meta.title
    // The app is served from the same index.html and keeps its own title.
    // A link to a section must work although the page was not there yet.
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
  }, [])

  return <Landing />
}
