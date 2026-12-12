import { ButtonLink } from '../components/ui/Button'
import { BarChartIcon, MusicIcon, QuoteIcon, UsersIcon } from '../components/ui/icons'
import { fallbackGradient } from '../lib/format'

const TILE_SEEDS = ['Nocturne', 'Blue Hour', 'Static', 'Afterglow', 'Low Tide', 'Neon', 'Ember', 'Parallax', 'Velvet']

const FEATURES = [
  { icon: <MusicIcon size={20} />, title: 'Track by track', text: 'Score every song out of 10 and write about the lyrics and the sound separately.' },
  { icon: <QuoteIcon size={20} />, title: 'Lyrics at hand', text: 'Lyrics sit beside your notes. Click a line to quote it.' },
  { icon: <BarChartIcon size={20} />, title: 'Your taste in numbers', text: 'See your top albums, songs and artists, and the words you use most.' },
  { icon: <UsersIcon size={20} />, title: 'Share with friends', text: 'Read friends’ reviews and send each other songs to hear next.' },
]

function LandingPage() {
  return (
    <main className="page">
      <section className="grid items-center gap-12 py-10 lg:grid-cols-[1.1fr_1fr] lg:py-16">
        <div>
          <p className="eyebrow">Music Organizer</p>
          <h1 className="mt-4 text-4xl font-extrabold leading-[1.05] tracking-tight text-ink sm:text-6xl">
            Review albums
            <br />
            <span className="bg-gradient-to-r from-[#c4b5fd] via-[#f0abfc] to-[#7dd3fc] bg-clip-text text-transparent">one track at a time.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-ink-2">
            A private music journal for people who listen closely. Build a library of album covers, write about every song,
            and watch your scores add up.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink to="/auth?mode=sign-up" variant="primary" size="lg">Create a free account</ButtonLink>
            <ButtonLink to="/auth" variant="secondary" size="lg">Sign in</ButtonLink>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-md" aria-hidden="true">
          <div className="landing-tiles">
            {TILE_SEEDS.map((seed) => (
              <div key={seed} className="landing-tile" style={{ background: fallbackGradient(seed) }} />
            ))}
          </div>
        </div>
      </section>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((feature) => (
          <div key={feature.title} className="card card-pad">
            <div className="state-icon" style={{ width: 40, height: 40, borderRadius: 12 }}>{feature.icon}</div>
            <h2 className="mt-3 text-base font-bold text-ink">{feature.title}</h2>
            <p className="mt-1 text-sm text-ink-3">{feature.text}</p>
          </div>
        ))}
      </section>
    </main>
  )
}

export default LandingPage
