import { useEffect, useState } from 'react';
import Lenis from 'lenis';
import HeroStory from './HeroStory';
import { Close, Faq, HowItWorks, Idea, Numbers, People, TrustStrip, WindLab, WindOverKz } from './Sections';
import { Evening } from './Evening';
import { useReducedMotion } from './env';

const NAV = [
  { href: '#idea', t: 'Идея' },
  { href: '#wind', t: 'Ветер' },
  { href: '#how', t: 'Как работает' },
];

const GH = 'https://github.com/shadix23/driftwise';

export default function Landing() {
  const reduced = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis({ autoRaf: true, lerp: 0.11, anchors: true });
    (window as unknown as { __lenis?: Lenis }).__lenis = lenis;
    return () => lenis.destroy();
  }, [reduced]);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  return (
    <>
      <a href="#main" className="skip">
        К содержанию
      </a>
      <header className={`hdr fixed inset-x-0 top-0 z-50 ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="wrap hdr-row flex items-center justify-between gap-6">
          <a href="#top" className="flex min-h-11 items-center gap-2 text-[17px] font-semibold tracking-[-0.02em] text-ink no-underline" aria-label="DriftWise, в начало">
            DriftWise
          </a>
          <nav aria-label="Разделы" className="hidden items-center gap-8 md:flex">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="link py-3 text-[15px] text-ink-2 hover:text-ink">
                {n.t}
              </a>
            ))}
          </nav>
          <a href="/app" className="btn btn-outline btn-sm">
            Открыть демо
          </a>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none">
        <HeroStory />
        <TrustStrip />
        <Evening />
        <WindOverKz />
        <Idea />
        <WindLab />
        <HowItWorks />
        <Numbers />
        <People />
        <Faq />
        <Close />
      </main>
      <footer className="border-t border-line bg-bg py-8">
        <div className="wrap flex flex-col gap-4 text-[14px] text-ink-2 md:flex-row md:items-center md:justify-between">
          <a href="#top" className="flex min-h-11 items-center gap-2 text-[17px] font-semibold tracking-[-0.02em] text-ink no-underline">
            DriftWise
          </a>
          <p>Точечная обработка поля с учётом ветра и пасек</p>
          <nav aria-label="Ссылки" className="flex flex-wrap gap-x-6">
            <a href={GH} target="_blank" rel="noreferrer" className="link inline-flex min-h-11 items-center hover:text-ink">
              GitHub
            </a>
            <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer" className="link inline-flex min-h-11 items-center hover:text-ink">
              Natural Earth
            </a>
            <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="link inline-flex min-h-11 items-center hover:text-ink">
              Open-Meteo
            </a>
          </nav>
        </div>
      </footer>
    </>
  );
}
