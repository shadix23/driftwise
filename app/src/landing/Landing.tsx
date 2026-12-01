import { useEffect, useState } from 'react';
import Lenis from 'lenis';
import HeroStory from './HeroStory';
import { Close, Honest, HowItWorks, Novelty, Numbers, People, Tech, WindLab } from './Sections';
import { useReducedMotion } from './env';

const NAV = [
  { href: '#idea', t: 'Идея' },
  { href: '#wind', t: 'Ветер' },
  { href: '#how', t: 'Как работает' },
  { href: '#numbers', t: 'Цифры' },
];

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
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${scrolled ? 'bg-night/80 backdrop-blur-md' : 'bg-transparent'}`}
      >
        <div className="wrap flex h-16 items-center justify-between gap-6">
          <a href="#top" className="flex min-h-11 items-center gap-2.5 text-text no-underline" aria-label="DriftWise, в начало">
            <img src="/brand/logo-32.png" alt="" width={28} height={28} className="h-7 w-7 rounded-[7px] object-contain" />
            <span className="display text-[22px] font-semibold tracking-tight">DriftWise</span>
          </a>
          <nav aria-label="Разделы" className="hidden items-center gap-7 md:flex">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="link py-3 text-[15px] text-text-2 hover:text-text">
                {n.t}
              </a>
            ))}
          </nav>
          <a href="/app" className="btn btn-green !min-h-11 !px-5 !text-[15px]">
            Открыть демо
          </a>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none">
        <HeroStory />
        <Novelty />
        <WindLab />
        <HowItWorks />
        <Numbers />
        <People />
        <Tech />
        <Honest />
        <Close />
      </main>
      <footer className="border-t border-line bg-night py-10 text-[14px] text-text-2">
        <div className="wrap flex flex-col justify-between gap-4 md:flex-row">
          <p>DriftWise. Abai Bol Hackathon 2026, кейс 2 Smart Bloom.</p>
          <p>
            Карта суши: Natural Earth через world-atlas. Ветер на глобусе: процедурная модель.{' '}
            <a href="https://github.com/shadix23/driftwise" className="link text-text" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </p>
        </div>
      </footer>
    </>
  );
}
