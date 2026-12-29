// Run: npx tsx scripts/test-originals-path.mts
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://example.supabase.co'
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'test'
const { originalsPath } = await import('../app/lib/originals')
const base = 'https://example.supabase.co/storage/v1/object/public/originals/'
const cases: [string | null | undefined, string | null][] = [
  [`${base}12/ab-Cart_Checklist.pdf`, '12/ab-Cart_Checklist.pdf'],
  [`${base}12/ab-File%20name.pdf?download=`, '12/ab-File name.pdf'],
  ['12/ab-Cart_Checklist.pdf', '12/ab-Cart_Checklist.pdf'],
  ['https://evil.example/file.pdf', null],
  ['', null], [null, null], [undefined, null],
]
let bad = 0
for (const [input, want] of cases) {
  const got = originalsPath(input)
  if (got !== want) { bad++; console.error('FAIL', input, '->', got, 'wanted', want) }
}
console.log(`${cases.length - bad}/${cases.length} passed`)
process.exit(bad ? 1 : 0)
