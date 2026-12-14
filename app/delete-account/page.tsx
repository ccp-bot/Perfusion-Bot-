import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Delete your account — COR Perfusion AI",
  description: "How to delete your COR account and what happens to your data.",
};

// Public page linked from the Google Play listing (Data safety → account deletion URL).
export default function DeleteAccountPage() {
  const link = { color: "#e63946" };
  // Tailwind's reset removes heading sizes and list markers, so style them here
  const h2 = { fontSize: "1.2rem", fontWeight: 600, color: "#f3f4f6", margin: "28px 0 8px" };
  const ol = { listStyle: "decimal", paddingLeft: 22, margin: 0 };
  const ul = { listStyle: "disc", paddingLeft: 22, margin: 0 };
  const li = { margin: "6px 0" };
  return (
    <main
      style={{
        minHeight: "100vh",
        background: "#080b12",
        color: "#e5e7eb",
        padding: "48px 24px",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', system-ui, sans-serif",
      }}
    >
      <article style={{ maxWidth: 720, margin: "0 auto", lineHeight: 1.6 }}>
        <h1 style={{ color: "#e63946", fontSize: "1.8rem", fontWeight: 700, marginBottom: 8 }}>Delete your COR account</h1>
        <p style={{ color: "#9ca3af", marginTop: 0 }}>
          COR Perfusion AI, by Clifton Marschel. Works the same in the Android app, the iPhone app and on the web.
        </p>

        <h2 style={h2}>Delete it yourself</h2>
        <ol style={ol}>
          <li style={li}>
            Sign in to COR in the app, or at{" "}
            <a href="https://www.cor-perfusion.com" style={link}>www.cor-perfusion.com</a>.
          </li>
          <li style={li}>Open the menu (&#9776; at the top left on a phone).</li>
          <li style={li}>At the bottom of the menu, tap <strong>Delete account</strong>.</li>
          <li style={li}>Confirm. Your account is deleted right away and you&apos;re signed out.</li>
        </ol>

        <h2 style={h2}>Can&apos;t sign in?</h2>
        <p>
          Email{" "}
          <a href="mailto:cliftonmarschel@gmail.com?subject=Delete%20my%20COR%20account" style={link}>
            cliftonmarschel@gmail.com
          </a>{" "}
          from the email address on your account, with the subject &ldquo;Delete my COR account&rdquo;.
          We&apos;ll delete it and reply to confirm.
        </p>

        <h2 style={h2}>What gets deleted</h2>
        <ul style={ul}>
          <li style={li}>Your account: email address and password.</li>
          <li style={li}>Your saved conversations and chat history.</li>
          <li style={li}>Your logbook entries, case logs, case notes, and the documents and files you uploaded.</li>
          <li style={li}>Your profile and your membership in any hospital team.</li>
        </ul>

        <h2 style={h2}>What stays</h2>
        <p>
          Records you added to your hospital team&apos;s shared spaces (team schedule entries, equipment
          and inventory records, and daily checklist completions) belong to the department and stay
          with the team after you leave. A team owner or admin can remove them.
        </p>

        <p style={{ color: "#9ca3af", marginTop: 32 }}>
          See also our <a href="/privacy" style={link}>Privacy Policy</a>.
        </p>
      </article>
    </main>
  );
}
