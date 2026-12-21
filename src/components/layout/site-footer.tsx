import { ArrowUpRight, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Logo } from '@/components/brand/logo';

const footerLinks = [
  {
    title: 'Product',
    links: [
      { label: 'Analyze a game', to: '/analyze' },
      { label: 'My saved games', to: '/games' },
      { label: 'Settings', to: '/settings' },
      { label: 'How it works', to: '/#how-it-works' },
    ],
  },
  {
    title: 'Explore',
    links: [
      { label: 'Game review features', to: '/#features' },
      { label: 'Move classifications', to: '/#classifications' },
      { label: 'Practice your mistakes', to: '/#practice' },
      { label: 'FAQ', to: '/#faq' },
    ],
  },
];

const externalLinks = [
  { label: 'Stockfish.js (GPLv3)', href: 'https://github.com/nmrugg/stockfish.js' },
  { label: 'chess.js', href: 'https://github.com/jhlywa/chess.js' },
  { label: 'Lichess ECO openings (CC0)', href: 'https://github.com/lichess-org/chess-openings' },
  { label: 'Chess.com Published Data API', href: 'https://www.chess.com/news/view/published-data-api' },
];

export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden bg-[#0e1b16] text-[#dfe7e0]">
      <div className="pointer-events-none absolute inset-0 opacity-[0.06]" aria-hidden="true">
        <div
          className="h-full w-full"
          style={{
            backgroundImage:
              'linear-gradient(45deg, transparent 48%, #f4efe5 48%, #f4efe5 52%, transparent 52%), linear-gradient(45deg, transparent 48%, #f4efe5 48%, #f4efe5 52%, transparent 52%)',
            backgroundSize: '72px 72px',
            backgroundPosition: '0 0, 36px 36px',
          }}
        />
      </div>
      <div className="relative mx-auto max-w-[1240px] px-4 py-14 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.25fr_2fr]">
          <div className="max-w-sm">
            <Link to="/" className="inline-flex rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              <Logo inverted markClassName="bg-[#1f7659]" />
            </Link>
            <p className="mt-4 text-sm leading-relaxed text-[#a9b8ae]">
              Understand every move. Improve every game. Professional Stockfish analysis that runs entirely in your browser — your
              games and studies stay yours.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[0.72rem] font-semibold text-[#c6d4ca]">
              <ShieldCheck className="size-3.5 text-[#61c79d]" />
              No account. No uploads. No server-side evaluation.
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
            {footerLinks.map((group) => (
              <div key={group.title}>
                <h3 className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[#8fa197]">{group.title}</h3>
                <ul className="mt-4 space-y-2.5">
                  {group.links.map((link) => (
                    <li key={link.to}>
                      <Link to={link.to} className="text-sm text-[#d6e0d8] transition-colors hover:text-[#7bd5b1]">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="col-span-2 sm:col-span-1">
              <h3 className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[#8fa197]">Open source & data</h3>
              <ul className="mt-4 space-y-2.5">
                {externalLinks.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-start gap-1 text-sm text-[#d6e0d8] transition-colors hover:text-[#7bd5b1]"
                    >
                      <span>{link.label}</span>
                      <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 opacity-60" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-white/10 pt-6 text-xs leading-relaxed text-[#8fa197] sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} KnightScope. Built for players who want to understand their chess.</p>
          <p className="max-w-xl sm:text-right">
            Independent project — not affiliated with Chess.com. Stockfish.js is © Chess.com, LLC and contributors, licensed under GPLv3.
            Piece artwork by Colin Burnett (CC BY-SA). Opening data from Lichess (CC0).
          </p>
        </div>
      </div>
    </footer>
  );
}
