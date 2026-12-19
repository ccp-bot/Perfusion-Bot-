'use client'

import { useState } from 'react'
import type React from 'react'

// Set this to your real App Store link once the iOS app is live. Empty = the iOS button
// simply scrolls to the contact form ("request access") instead of linking to a dead page.
const APP_STORE_URL = ''

const FEATURES = [
  { icon: '\u{1FA7A}', title: 'Built for perfusion', body: 'Deep expertise across CPB, ECMO, cardioplegia, anticoagulation, blood-gas management, DHCA, pediatrics, and mechanical support — not a generic chatbot.' },
  { icon: '\u{1F4DA}', title: 'Answers from your protocols', body: 'Upload your own protocols, policies, and checklists. COR answers from your documents and cites them by name — auditable, not a black box.' },
  { icon: '\u{1F4D3}', title: 'A logbook that logs itself', body: 'Just say "I have a case." COR builds the entry through chat, lets you review it, and saves it — ready for ABCP export.' },
  { icon: '\u{1F9E0}', title: 'It learns your institution', body: 'Teach it once — "Dr. Smith switched to a 24 Fr cannula" — and it remembers, capturing your team’s know-how instead of losing it.' },
  { icon: '\u{1F512}', title: 'Private by design', body: 'Each hospital’s protocols stay isolated and are never shared with another institution. Built with patient privacy in mind.' },
  { icon: '\u{1F465}', title: 'Aligns your whole team', body: 'A shared institutional brain with owner / admin / perfusionist roles — standardize practice and onboard new perfusionists fast.' },
]

// Live demo: real questions answered from IFUs in COR's library. Each quote is copied word for word from the IFU text.
// Keep them exact; change one only after checking the IFU again.
type Demo = { key: string; label: string; q: string; a: React.ReactNode; quotes: string[]; source: string }
const DEMOS: Demo[] = [
  {
    key: 'hc', label: 'Heater-cooler',
    q: 'How often do we change the aerosol collection set on the 3T?',
    a: <>Replace it <b>within 7 days of installation</b>, and also <b>after the heater-cooler is disinfected</b>.</>,
    quotes: ['The aerosol collection set must be replaced within 7 days of its installation date.', 'The aerosol collection set must also be replaced after the heater-cooler is disinfected.'],
    source: 'LivaNova 3T Aerosol Collection Set IFU, rev 006',
  },
  {
    key: 'rcp', label: 'Retrograde cardioplegia',
    q: 'Coronary sinus pressure is low during retrograde cardioplegia. What does the IFU say?',
    a: <>Below <b>20 mmHg</b> can mean the catheter is <b>out of position</b> or the <b>balloon has lost integrity</b>. Keep monitoring coronary sinus pressure throughout the infusion.</>,
    quotes: ['Coronary sinus pressure less than 20 mmHg may indicate malposition of the device or loss of balloon integrity.', 'Continually monitor coronary sinus pressures during infusion.'],
    source: 'Edwards Retrograde Coronary Sinus Cardioplegia Catheter IFU, DOC-0171127A',
  },
]

export default function Welcome() {
  const [demo, setDemo] = useState<string>('hc')
  const [form, setForm] = useState({ name: '', email: '', org: '', message: '' })
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(''); setSending(true)
    try {
      const res = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const data = await res.json()
      if (res.ok && data.success) setDone(true)
      else setErr(data.error || 'Something went wrong. Please try again.')
    } catch { setErr('Network error — please try again.') }
    setSending(false)
  }

  const scrollToContact = () => document.getElementById('contact')?.scrollIntoView({ behavior: 'smooth' })

  return (
    <div className="cor-lp">
      <style>{`
        .cor-lp{--bg:#080b12;--panel:#0d1117;--line:rgba(255,255,255,.08);--ink:#e9eef6;--soft:#9aa7b9;--faint:#5c6879;--accent:#e63946;
          background:var(--bg);color:var(--ink);min-height:100vh;
          font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",system-ui,sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased;}
        .cor-lp *{box-sizing:border-box}
        .lp-wrap{max-width:1080px;margin:0 auto;padding:0 1.25rem}
        .lp-nav{display:flex;align-items:center;justify-content:space-between;padding:1rem 0}
        .lp-brand{display:flex;align-items:center;gap:.55rem}
        .lp-brand img{width:38px;height:38px;object-fit:contain}
        .lp-brand b{font-size:1.05rem;letter-spacing:.04em}
        .lp-signin{color:var(--soft);text-decoration:none;font-size:.85rem;border:1px solid var(--line);border-radius:9px;padding:.45rem .85rem}
        .lp-signin:hover{color:var(--ink);border-color:rgba(255,255,255,.2)}
        .lp-hero{display:grid;grid-template-columns:1.1fr .9fr;gap:2rem;align-items:center;padding:2.5rem 0 2rem}
        .lp-eyebrow{color:var(--accent);font-size:.7rem;font-weight:700;letter-spacing:.16em;text-transform:uppercase;margin-bottom:1rem}
        .lp-hero h1{font-size:clamp(2.1rem,5vw,3.3rem);line-height:1.05;letter-spacing:-.025em;font-weight:800;margin:0 0 1rem;text-wrap:balance}
        .lp-hero h1 .r{color:var(--accent)}
        .lp-hero p{font-size:1.08rem;color:var(--soft);max-width:34em;margin:0 0 1.6rem}
        .lp-cta{display:flex;gap:.7rem;flex-wrap:wrap}
        .btn{border:none;border-radius:12px;padding:.8rem 1.3rem;font-size:.9rem;font-weight:600;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:.5rem}
        .btn-primary{background:var(--accent);color:#fff}
        .btn-primary:hover{background:#c9202e}
        .btn-ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}
        .btn-ghost:hover{border-color:rgba(255,255,255,.25)}
        .lp-hero-art{display:flex;justify-content:center}
        .lp-hero-art img{width:100%;max-width:360px;object-fit:contain;filter:drop-shadow(0 20px 50px rgba(0,0,0,.6))}
        .lp-strip{border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:.9rem 0;color:var(--faint);font-size:.8rem;letter-spacing:.02em;text-align:center}
        .lp-strip b{color:var(--soft);font-weight:600}
        .lp-section{padding:3rem 0}
        .lp-section h2{font-size:clamp(1.5rem,3.5vw,2rem);letter-spacing:-.02em;margin:0 0 .5rem;text-wrap:balance}
        .lp-section .sub{color:var(--soft);margin:0 0 2rem;max-width:40em}
        .lp-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:1rem}
        .lp-card{background:var(--panel);border:1px solid var(--line);border-radius:15px;padding:1.25rem}
        .lp-card .ic{font-size:1.5rem;margin-bottom:.6rem}
        .lp-card h3{margin:0 0 .35rem;font-size:1.05rem}
        .lp-card p{margin:0;color:var(--soft);font-size:.9rem}
        .lp-vs{background:linear-gradient(135deg,rgba(230,57,70,.08),transparent 60%),var(--panel);border:1px solid var(--line);border-radius:18px;padding:2rem}
        .lp-vs ul{list-style:none;margin:1rem 0 0;padding:0;display:grid;gap:.7rem}
        .lp-vs li{display:flex;gap:.7rem;color:var(--soft);font-size:.95rem}
        .lp-vs li b{color:var(--ink)}
        .lp-vs .ck{color:var(--accent);font-weight:800}
        .lp-contact{background:var(--panel);border:1px solid var(--line);border-radius:20px;padding:2rem;max-width:560px;margin:0 auto}
        .lp-contact h2{margin-top:0}
        .lp-field{width:100%;padding:.75rem .9rem;border-radius:11px;border:1px solid var(--line);background:rgba(255,255,255,.03);color:var(--ink);font-size:.92rem;font-family:inherit;outline:none;margin-bottom:.65rem}
        .lp-field:focus{border-color:rgba(230,57,70,.5)}
        textarea.lp-field{resize:vertical;min-height:96px}
        .lp-note{color:var(--faint);font-size:.75rem;margin-top:.4rem}
        .lp-err{color:#fca5a5;font-size:.82rem;margin-bottom:.5rem}
        .lp-done{text-align:center;padding:1.5rem 0}
        .lp-done .big{font-size:2.2rem}
        .lp-foot{border-top:1px solid var(--line);padding:1.5rem 0 2.5rem;color:var(--faint);font-size:.78rem;display:flex;justify-content:space-between;flex-wrap:wrap;gap:.5rem}
        .lp-foot a{color:var(--soft);text-decoration:none}
        .lp-disc{color:var(--faint);font-size:.72rem;max-width:60em;margin:1.5rem auto 0;text-align:center;line-height:1.6}
        .lp-navlinks{display:flex;align-items:center;gap:1.4rem;font-size:.85rem}
        .lp-navlinks a.l{color:var(--soft);text-decoration:none}
        .lp-navlinks a.l:hover{color:var(--ink)}
        .lp-demo{background:var(--panel);border:1px solid rgba(94,234,255,.25);border-radius:20px;padding:1.1rem;box-shadow:0 0 30px rgba(94,234,255,.08),0 30px 80px rgba(0,0,0,.55);text-align:left}
        .lp-pills{display:flex;gap:.45rem;flex-wrap:wrap;margin-bottom:.9rem}
        .lp-pill{font:inherit;font-size:.78rem;border-radius:999px;padding:.4rem .75rem;border:1px solid rgba(255,255,255,.14);color:var(--soft);background:transparent;cursor:pointer}
        .lp-pill.on{background:rgba(230,57,70,.18);border-color:rgba(230,57,70,.55);color:#fff}
        .lp-q{display:flex;justify-content:flex-end;margin-bottom:.7rem}
        .lp-q div{background:var(--accent);color:#fff;font-size:.9rem;line-height:1.45;padding:.6rem .85rem;border-radius:14px 14px 4px 14px;max-width:85%}
        .lp-a{display:flex;gap:.6rem;align-items:flex-start}
        .lp-a > img{width:38px;height:38px;object-fit:contain;flex-shrink:0}
        .lp-ab{flex:1;min-width:0;background:#151b25;border:1px solid rgba(255,255,255,.07);border-radius:4px 14px 14px 14px;padding:.75rem .85rem;font-size:.9rem;line-height:1.5}
        .lp-src{font-size:.66rem;font-weight:700;letter-spacing:.1em;color:var(--faint);margin:.7rem 0 .35rem;text-transform:uppercase}
        .lp-quote{background:rgba(255,255,255,.04);border-left:2px solid #5eeaff;border-radius:6px;padding:.45rem .65rem;font-size:.82rem;color:#d3dbe6;margin-bottom:.35rem}
        .lp-meta{display:flex;justify-content:space-between;align-items:center;gap:.5rem;flex-wrap:wrap;margin-top:.45rem}
        .lp-meta span{font-size:.74rem;color:var(--soft)}
        .lp-ok{color:#4ade80 !important;background:rgba(74,222,128,.1);border-radius:999px;padding:.2rem .6rem;font-weight:600}
        .lp-demo-note{font-size:.72rem;color:var(--faint);text-align:center;margin-top:.7rem}
        .lp-own{font-size:.9rem;color:var(--soft);line-height:1.55;padding:.4rem .2rem}
        .lp-robots{display:flex;align-items:center;gap:.8rem;margin-top:1.4rem}
        .lp-robots img{width:190px;object-fit:contain}
        .lp-robots span{font-size:.8rem;color:var(--faint);text-align:left}
        .lp-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem;padding:0 0 2.5rem}
        .lp-step{background:var(--panel);border:1px solid rgba(94,234,255,.18);border-radius:15px;padding:1.1rem}
        .lp-step .n{width:28px;height:28px;border-radius:50%;border:2px solid #5eeaff;color:#5eeaff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.8rem;margin-bottom:.5rem}
        .lp-step h3{margin:0 0 .25rem;font-size:1rem}
        .lp-step p{margin:0;color:var(--soft);font-size:.88rem}
        @media (max-width:760px){.lp-navlinks a.l{display:none}.lp-robots{justify-content:center}.lp-robots span{display:none}.lp-hero h1{font-size:1.9rem}}
        @media (max-width:760px){.lp-hero{grid-template-columns:1fr;text-align:center}.lp-hero p{margin-left:auto;margin-right:auto}.lp-cta{justify-content:center}.lp-hero-art{order:-1}}
      `}</style>

      <div className="lp-wrap">
        <nav className="lp-nav">
          <div className="lp-brand"><img src="/RotatingHeart.webp" alt="COR" /><b>COR</b></div>
          <div className="lp-navlinks">
            <a className="l" href="#demo">See it work</a>
            <a className="l" href="#how">How answers are checked</a>
            <a className="l" href="/trust">For chiefs</a>
            <a className="lp-signin" href="/">Sign in</a>
          </div>
        </nav>

        <header className="lp-hero">
          <div>
            <div className="lp-eyebrow">Cardiovascular Perfusion AI</div>
            <h1>Ask a perfusion question. <span className="r">See the exact line</span> the answer came from.</h1>
            <p>COR answers from manufacturer IFUs, standards and your hospital&rsquo;s own protocols. Every number is checked against the source before you see it.</p>
            <div className="lp-cta">
              <a className="btn btn-primary" href="/login">Start free</a>
              <button className="btn btn-ghost" onClick={scrollToContact}>Bring COR to my hospital</button>
            </div>
            <div style={{ marginTop: '.7rem', fontSize: '.8rem' }}>
              {APP_STORE_URL
                ? <a href={APP_STORE_URL} target="_blank" rel="noreferrer" style={{ color: 'var(--soft)' }}>&#63743; Download on iOS</a>
                : <button onClick={scrollToContact} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--soft)', cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}>&#63743; Get the iOS app</button>}
            </div>
            <div className="lp-robots"><img src="/CORx3Dance.webp" alt="COR, COR-H and COR-T dancing" /><span>COR, COR-H and COR-T<br />do the digging for you.</span></div>
          </div>
          <div id="demo" className="lp-demo" aria-label="Try COR">
            <div className="lp-pills" role="tablist">
              {DEMOS.map(d => <button key={d.key} role="tab" aria-selected={demo === d.key} className={`lp-pill${demo === d.key ? ' on' : ''}`} onClick={() => setDemo(d.key)}>{d.label}</button>)}
              <button role="tab" aria-selected={demo === 'own'} className={`lp-pill${demo === 'own' ? ' on' : ''}`} onClick={() => setDemo('own')}>Your protocol</button>
            </div>
            {(() => {
              const d = DEMOS.find(x => x.key === demo)
              if (!d) return (
                <div className="lp-a">
                  <img src="/cor-avatar.png" alt="" />
                  <div className="lp-ab lp-own">When your department joins, COR answers from <b style={{ color: 'var(--ink)' }}>your own protocols and policies</b> the same way: it quotes the line it used, checks every number, and only your team can see them. <a href="/trust" style={{ color: '#5eeaff' }}>How we keep it safe &rarr;</a></div>
                </div>
              )
              return (
                <>
                  <div className="lp-q"><div>{d.q}</div></div>
                  <div className="lp-a">
                    <img src="/cor-avatar.png" alt="COR" />
                    <div className="lp-ab">
                      {d.a}
                      <div className="lp-src">From the source</div>
                      {d.quotes.map(q => <div key={q} className="lp-quote">&ldquo;{q}&rdquo;</div>)}
                      <div className="lp-meta"><span>{d.source}</span><span className="lp-ok">&#10003; Numbers verified</span></div>
                    </div>
                  </div>
                </>
              )
            })()}
            <div className="lp-demo-note">Example answers from IFUs in COR&rsquo;s library. Always follow your hospital&rsquo;s protocol.</div>
          </div>
        </header>

        <section id="how" className="lp-steps">
          <div className="lp-step"><div className="n">1</div><h3>Finds the source</h3><p>Searches IFUs, standards and your own protocols, never the open web.</p></div>
          <div className="lp-step"><div className="n">2</div><h3>Quotes it word for word</h3><p>Every number in the answer has to appear in a quoted line you can read yourself.</p></div>
          <div className="lp-step"><div className="n">3</div><h3>Double-checks, or holds it back</h3><p>A second check confirms each value. If it doesn&rsquo;t match, COR withholds the answer. <a href="/trust" style={{ color: '#5eeaff' }}>More for chiefs &rarr;</a></p></div>
        </section>
      </div>

      <div className="lp-strip"><b>CPB</b> &middot; <b>ECMO</b> &middot; <b>Cardioplegia</b> &middot; <b>Anticoagulation</b> &middot; <b>Pediatrics</b> &middot; <b>Mechanical support</b></div>

      <div className="lp-wrap">
        <section className="lp-section">
          <h2>Everything a perfusionist needs, in one place</h2>
          <p className="sub">COR combines deep perfusion expertise with your institution&rsquo;s own knowledge — and the day-to-day tools around it.</p>
          <div className="lp-grid">
            {FEATURES.map(f => (
              <div className="lp-card" key={f.title}>
                <div className="ic">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-section" style={{ paddingTop: 0 }}>
          <div className="lp-vs">
            <h2 style={{ margin: 0 }}>Why COR beats &ldquo;just using ChatGPT&rdquo;</h2>
            <ul>
              <li><span className="ck">&#10003;</span><span><b>Specialized, not general</b> — perfusion-first, not a jack-of-all-trades.</span></li>
              <li><span className="ck">&#10003;</span><span><b>Grounded in your protocols</b>, with citations — not made-up answers.</span></li>
              <li><span className="ck">&#10003;</span><span><b>Private per institution</b> — your knowledge stays yours.</span></li>
              <li><span className="ck">&#10003;</span><span><b>Purpose-built tools</b> — logbook, ABCP export, equipment, scheduling.</span></li>
            </ul>
          </div>
        </section>

        <section className="lp-section" id="contact">
          <div className="lp-contact">
            {done ? (
              <div className="lp-done">
                <div className="big">&#127881;</div>
                <h2>Thanks — we&rsquo;ll be in touch.</h2>
                <p style={{ color: 'var(--soft)' }}>Your message reached the COR team. We&rsquo;ll reach out to <b style={{ color: 'var(--ink)' }}>{form.email}</b> shortly.</p>
              </div>
            ) : (
              <>
                <h2>Get COR for you or your team</h2>
                <p className="sub" style={{ marginBottom: '1.2rem' }}>Tell us a bit about you and we&rsquo;ll set you up — individual perfusionist or whole department.</p>
                {err && <div className="lp-err">{err}</div>}
                <form onSubmit={submit}>
                  <input className="lp-field" placeholder="Your name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
                  <input className="lp-field" type="email" placeholder="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
                  <input className="lp-field" placeholder="Hospital / organization (optional)" value={form.org} onChange={e => setForm({ ...form, org: e.target.value })} />
                  <textarea className="lp-field" placeholder="Anything you&rsquo;d like us to know? (optional)" value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} />
                  <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={sending} type="submit">{sending ? 'Sending…' : 'Request access'}</button>
                  <div className="lp-note">We&rsquo;ll only use your email to contact you about COR.</div>
                </form>
              </>
            )}
          </div>

          <p className="lp-disc">COR is an educational and decision-support tool for licensed perfusion professionals. It supports a trained clinician&rsquo;s own judgment and is not a medical device or a source of regulated diagnosis or treatment. Always confirm guidance against your institution&rsquo;s protocols and the patient&rsquo;s care team.</p>
        </section>

        <footer className="lp-foot">
          <span>&copy; {new Date().getFullYear()} COR &middot; Cardiovascular Perfusion AI</span>
          <span><a href="/">Sign in</a> &nbsp;&middot;&nbsp; <a href="/privacy">Privacy</a> &nbsp;&middot;&nbsp; <a href="/terms">Terms</a></span>
        </footer>
      </div>
    </div>
  )
}
