import { useEffect, useState } from 'react';
import Lenis from 'lenis';
import HeroStory from './HeroStory';
import { Bento, Close, Faq, HowItWorks, Idea, Numbers, People, WindLab } from './Sections';
import { useReducedMotion } from './env';

const NAV = [
  { href: '#idea', t: 'Идея' },
  { href: '#wind', t: 'Ветер' },
  { href: '#how', t: 'Как работает' },
  { href: '#faq', t: 'Вопросы' },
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
          <a href="#top" className="flex min-h-11 items-center gap-2.5 text-ink no-underline" aria-label="DriftWise, в начало">
            <img src="/brand/logo-32.png" alt="" width={28} height={28} className="h-7 w-7 rounded-[7px] object-contain" />
            <span className="text-[19px] font-semibold tracking-[-0.03em]">DriftWise</span>
          </a>
          <nav aria-label="Разделы" className="hidden items-center gap-8 md:flex">
            {NAV.map((n) => (
              <a key={n.href} href={n.href} className="link py-3 text-[15px] text-ink-2 hover:text-ink">
                {n.t}
              </a>
            ))}
          </nav>
          <a href="/app" className="btn btn-primary btn-sm">
            Открыть демо
          </a>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none">
        <HeroStory />
        <Idea />
        <WindLab />
        <HowItWorks />
        <Numbers />
        <Bento />
        <People />
        <Faq />
        <Close />
      </main>
      <footer className="border-t border-line bg-bg pt-16 pb-10">
        <div className="wrap">
          <div className="grid gap-10 md:grid-cols-12 md:gap-x-6">
            <div className="md:col-span-6">
              <a href="#top" className="flex items-center gap-2.5 text-ink no-underline">
                <img src="/brand/logo-32.png" alt="" width={24} height={24} className="h-6 w-6 rounded-[6px]" />
                <span className="text-[17px] font-semibold tracking-[-0.03em]">DriftWise</span>
              </a>
              <p className="mt-4 max-w-[32ch] text-[15px] text-ink-3">Препарат на очаг, облако мимо ульев.</p>
            </div>
            <FootCol
              title="Продукт"
              className="md:col-span-2 md:col-start-7"
              links={[
                { t: 'Демо', h: '/app' },
                { t: 'Подвигать ветер', h: '#wind' },
                { t: 'Как работает', h: '#how' },
              ]}
            />
            <FootCol
              title="Проект"
              className="md:col-span-2 md:col-start-9"
              links={[
                { t: 'Код на GitHub', h: GH, ext: true },
                { t: 'Вопросы', h: '#faq' },
              ]}
            />
            <FootCol
              title="Данные"
              className="md:col-span-2 md:col-start-11"
              links={[
                { t: 'Natural Earth', h: 'https://www.naturalearthdata.com/', ext: true },
                { t: 'FAO об опылителях', h: 'https://www.fao.org/newsroom/detail/Pollinators-vital-to-our-food-supply-under-threat/en', ext: true },
              ]}
            />
          </div>
          <div className="mt-14 flex flex-col justify-between gap-3 border-t border-line pt-6 text-[14px] text-ink-3 md:flex-row">
            <p>2026 DriftWise</p>
            <p>Abai Bol Hackathon, кейс Smart Bloom</p>
          </div>
        </div>
      </footer>
    </>
  );
}

function FootCol({ title, links, className = '' }: { title: string; links: { t: string; h: string; ext?: boolean }[]; className?: string }) {
  return (
    <div className={className}>
      <p className="text-[14px] font-semibold text-ink">{title}</p>
      <ul className="mt-4 space-y-1">
        {links.map((l) => (
          <li key={l.t}>
            <a
              href={l.h}
              className="link inline-block py-1.5 text-[15px] text-ink-3 hover:text-ink"
              {...(l.ext ? { target: '_blank', rel: 'noreferrer' } : {})}
            >
              {l.t}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
