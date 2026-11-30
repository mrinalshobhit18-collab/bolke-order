import copy from './copy'
import { Capabilities, Architecture, Engineering, Privacy, TechStack } from './sections/Technical'
import { FinalCta, Footer, Impact, Roadmap } from './sections/Closing'
import { Hero } from './sections/Hero'
import { HowItWorks } from './sections/HowItWorks'
import { Nav } from './sections/Nav'
import { Showcase } from './sections/Showcase'
import { Problem, Solution } from './sections/Story'

export function Landing() {
  return (
    <div id="top">
      <a className="skip" href="#content">
        {copy.common.skip}
      </a>
      <Nav />
      <main id="content">
        <Hero />
        <Problem />
        <Solution />
        <Showcase />
        <HowItWorks />
        <Capabilities />
        <TechStack />
        <Architecture />
        <Privacy />
        <Engineering />
        <Impact />
        <Roadmap />
        <FinalCta />
      </main>
      <Footer />
    </div>
  )
}
