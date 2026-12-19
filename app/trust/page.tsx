import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Why teams trust COR — for chiefs and department leads',
  description: 'How COR checks every number against its source, keeps each hospital’s protocols private, and shows what it knows.',
}

// Public page for chiefs (linked from "Send COR to my chief", the free-tier popup and the profile menu).
// Keep every claim here true to the app: if the answer check, roles or library change, update this page.

const LIBRARY: { name: string; type: string; rev: string }[] = [
  { name: 'LivaNova 3T Heater-Cooler: Aerosol Collection Set', type: 'Manufacturer IFU', rev: 'rev 006' },
  { name: 'Getinge HLS Set Advanced 5.0 / 7.0', type: 'Manufacturer IFU', rev: 'rev 3.3 (2025-01)' },
  { name: 'Edwards Arterial Perfusion Cannula', type: 'Manufacturer IFU', rev: 'DOC-0154992A (2020)' },
  { name: 'Edwards Aortic Perfusion Cannula', type: 'Manufacturer IFU', rev: 'DOC-0154993A (2020)' },
  { name: 'Edwards Retrograde Coronary Sinus Cardioplegia Catheter', type: 'Manufacturer IFU', rev: 'DOC-0171127A (2021)' },
]

const FAQ: { q: string; a: string }[] = [
  {
    q: 'Is COR a medical device?',
    a: 'No. COR is an educational and decision-support tool for licensed perfusion professionals. It supports a trained clinician’s judgment and never replaces your protocols, the IFU, or the care team.',
  },
  {
    q: 'What happens when COR isn’t sure?',
    a: 'When an answer uses a number from the library, COR has to quote the source line word for word, and a second check confirms each value sits under the same label in that quote. If the check fails, COR holds the answer back, shows the quotes it found, and sends it to the COR team for review. If the second check can’t run, the answer is marked “Not double-checked” so you know to confirm it in the document.',
  },
  {
    q: 'Who can add our documents?',
    a: 'Only your department’s owners and admins can add or remove protocols, policies and equipment. Staff can read them, ask COR about them and keep their own personal logbook.',
  },
  {
    q: 'How do we report a wrong answer?',
    a: 'Every answer has a “Something’s wrong” button. Reports go straight to the COR team, and a fix can be applied to your hospital only or to everyone.',
  },
]

export default function TrustPage() {
  return (
    <div className="tr">
      <style>{`
        .tr{--bg:#080b12;--panel:#0d1117;--line:rgba(255,255,255,.08);--ink:#e9eef6;--soft:#9aa7b9;--faint:#64748b;--cyan:#5eeaff;--red:#e63946;
          background:var(--bg);color:var(--ink);min-height:100vh;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",system-ui,sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased}
        .tr *{box-sizing:border-box}
        .tr a{color:var(--cyan)}
        .tr-wrap{max-width:1080px;margin:0 auto;padding:0 1.25rem}
        .tr-nav{display:flex;align-items:center;justify-content:space-between;padding:1rem 0}
        .tr-brand{display:flex;align-items:center;gap:.55rem;color:var(--ink);text-decoration:none}
        .tr-brand img{width:38px;height:38px;object-fit:contain}
        .tr-brand b{font-size:1.05rem;letter-spacing:.04em}
        .tr-signin{color:var(--soft) !important;text-decoration:none;font-size:.85rem;border:1px solid var(--line);border-radius:9px;padding:.45rem .85rem}
        .tr-hero{display:flex;align-items:center;gap:2rem;padding:2rem 0 1.5rem}
        .tr-hero > div{flex:1;min-width:0}
        .tr-eyebrow{color:#ff6b76;font-size:.72rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;margin-bottom:.8rem}
        .tr h1{font-size:clamp(2rem,4.6vw,3rem);line-height:1.08;letter-spacing:-.025em;margin:0 0 .8rem;text-wrap:balance}
        .tr-hero p{color:var(--soft);font-size:1.05rem;margin:0;max-width:36em}
        .tr-hero img{width:190px;flex-shrink:0;object-fit:contain;filter:drop-shadow(0 18px 40px rgba(0,0,0,.6))}
        .tr-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:1rem;margin-bottom:1rem}
        .tr-card{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:1.2rem}
        .tr-tag{color:var(--cyan);font-size:.66rem;font-weight:700;letter-spacing:.14em}
        .tr-card h2{font-size:1.08rem;margin:.35rem 0 .3rem}
        .tr-card p{color:var(--soft);font-size:.9rem;margin:0}
        .tr-two{display:grid;grid-template-columns:1.15fr 1fr;gap:1rem;align-items:start}
        .tr-box{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:1.2rem}
        .tr-box h3{font-size:.85rem;color:var(--soft);margin:0 0 .6rem;font-weight:600}
        .tr-held{background:#151b25;border:1px solid rgba(230,57,70,.4);border-radius:12px;padding:.75rem .9rem;font-size:.9rem}
        .tr-held b{color:#ff6b76}
        .tr-table{width:100%;border-collapse:collapse;font-size:.86rem}
        .tr-table th{color:var(--faint);font-weight:600;font-size:.74rem;text-align:left;padding:.4rem .5rem .4rem 0}
        .tr-table td{border-top:1px solid var(--line);padding:.55rem .5rem .55rem 0;vertical-align:top}
        .tr-table td + td{color:var(--soft)}
        .tr details{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:.75rem 1rem;margin-bottom:.55rem}
        .tr summary{cursor:pointer;font-weight:600;font-size:.95rem}
        .tr details p{color:var(--soft);font-size:.9rem;margin:.55rem 0 0}
        .tr-cta{display:flex;gap:.7rem;flex-wrap:wrap;margin-top:1rem}
        .tr-btn{border-radius:12px;padding:.8rem 1.3rem;font-size:.92rem;font-weight:600;text-decoration:none;display:inline-flex}
        .tr-btn.r{background:var(--red);color:#fff !important;box-shadow:0 0 16px rgba(230,57,70,.4)}
        .tr-btn.o{border:1px solid rgba(255,255,255,.18);color:var(--ink) !important}
        .tr-foot{border-top:1px solid var(--line);margin-top:2.5rem;padding:1.5rem 0 2.5rem;color:var(--faint);font-size:.78rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:.5rem}
        .tr-foot a{color:var(--soft);text-decoration:none}
        @media (max-width:760px){.tr-two{grid-template-columns:1fr}.tr-hero img{width:96px}.tr-hero{gap:.8rem;padding-top:1rem}}
      `}</style>

      <div className="tr-wrap">
        <nav className="tr-nav">
          <a className="tr-brand" href="/welcome"><img src="/RotatingHeart.webp" alt="" /><b>COR</b></a>
          <a className="tr-signin" href="/">Sign in</a>
        </nav>

        <header className="tr-hero">
          <div>
            <div className="tr-eyebrow">For chiefs and department leads</div>
            <h1>Why your team can trust what COR says</h1>
            <p>Straight answers to the questions you&rsquo;ll be asked before COR goes live in your department.</p>
          </div>
          <img src="/LittleCorWave.webp" alt="COR waving" />
        </header>

        <div className="tr-cards">
          <section className="tr-card">
            <div className="tr-tag">CHECKED</div>
            <h2>Every number is checked</h2>
            <p>When an answer uses a value from the library, COR quotes the source line word for word, then a second check confirms each value. If it fails, COR holds the answer back and flags it for review.</p>
          </section>
          <section className="tr-card">
            <div className="tr-tag">PRIVATE</div>
            <h2>Your protocols stay yours</h2>
            <p>Each hospital&rsquo;s protocols, cases and checklists are kept separate and are never shown to another institution. Only your owners and admins add or remove them.</p>
          </section>
          <section className="tr-card">
            <div className="tr-tag">OPEN</div>
            <h2>You can see what it knows</h2>
            <p>COR&rsquo;s shared library is manufacturer IFUs and published standards, each with its revision. Your own protocols sit on top, for your team only.</p>
          </section>
        </div>

        <div className="tr-two">
          <div className="tr-box">
            <h3>What a held-back answer looks like</h3>
            <div className="tr-held">I found information on this in your knowledge base (3T Aerosol Collection Set IFU), but I couldn&rsquo;t confirm that the numbers line up with what you asked, so I&rsquo;m not giving you a value.<br /><br />Please check the original document. The exact text I found is shown below. <b>This answer was sent to the COR team for review.</b></div>
            <h3 style={{ marginTop: '1.2rem' }}>IFUs in COR&rsquo;s shared library (so far)</h3>
            <table className="tr-table">
              <thead><tr><th>Source</th><th>Revision</th></tr></thead>
              <tbody>
                {LIBRARY.map(l => <tr key={l.name}><td>{l.name}<div style={{ color: 'var(--faint)', fontSize: '.74rem' }}>{l.type}</div></td><td>{l.rev}</td></tr>)}
              </tbody>
            </table>
            <p style={{ color: 'var(--faint)', fontSize: '.76rem', margin: '.7rem 0 0' }}>More IFUs are added every week. Your department&rsquo;s own devices go first.</p>
          </div>

          <div>
            {FAQ.map((f, i) => (
              <details key={f.q} open={i === 0}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
            <div className="tr-cta">
              <a className="tr-btn r" href="/welcome#contact">Request a demo</a>
              <a className="tr-btn o" href="/welcome#demo">See COR in action</a>
            </div>
          </div>
        </div>

        <footer className="tr-foot">
          <span>&copy; {new Date().getFullYear()} COR &middot; Cardiovascular Perfusion AI</span>
          <span><a href="/welcome">About COR</a> &nbsp;&middot;&nbsp; <a href="/privacy">Privacy</a> &nbsp;&middot;&nbsp; <a href="/terms">Terms</a></span>
        </footer>
      </div>
    </div>
  )
}
