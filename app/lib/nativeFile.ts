'use client'
// Files and printing inside the Android app.
//
// The Android app shows COR in Android's WebView, which ignores blob downloads,
// pop-up windows, the Web Share API and window.print(). Inside the Android app these
// helpers save the file and open Android's share sheet (Drive, Files, Gmail…), and print
// through Android's print service (a printer or "Save as PDF").
// In a browser and in the iPhone app, callers keep their existing code.
import { Capacitor, registerPlugin } from '@capacitor/core'

interface CorPrintPlugin {
  printHtml(options: { html: string; name: string }): Promise<void>
  printPage(options: { name: string }): Promise<void>
}
// Native side: android/app/src/main/java/com/corperfusion/app/CorPrintPlugin.java
const CorPrint = registerPlugin<CorPrintPlugin>('CorPrint')

export function isAndroidApp(): boolean {
  return typeof window !== 'undefined' && Capacitor.getPlatform() === 'android'
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/** Android app: save the file and open the share sheet. Resolves false if the person closes the sheet. */
export async function shareFileAndroid(blob: Blob, name: string): Promise<boolean> {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const safeName = name.replace(/[\\/:*?"<>|]+/g, '_')
  const { uri } = await Filesystem.writeFile({
    path: `exports/${safeName}`,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
    recursive: true,
  })
  try {
    await Share.share({ title: safeName, files: [uri] })
    return true
  } catch (e: any) {
    if (/cancel/i.test(String(e?.message || e))) return false
    throw e
  }
}

/** Android app: download a file the server builds (e.g. /api/export), then open the share sheet. */
export async function shareUrlAndroid(url: string, fallbackName: string): Promise<boolean> {
  const res = await fetch(url)
  if (!res.ok) {
    const j = await res.json().catch(() => ({} as any))
    throw new Error(j.error || "Couldn't build the file. Try again.")
  }
  const cd = res.headers.get('Content-Disposition') || ''
  const utf = cd.match(/filename\*=UTF-8''([^;]+)/i)
  const plain = cd.match(/filename="([^"]+)"/i)
  const name = (utf ? decodeURIComponent(utf[1]) : plain ? plain[1] : '') || fallbackName
  return shareFileAndroid(await res.blob(), name)
}

/** Android app: print a standalone HTML page. */
export function printHtmlAndroid(html: string, name: string): Promise<void> {
  return CorPrint.printHtml({ html, name })
}

/** Android app: print what's on screen (uses the page's print CSS). Resolves when the print screen closes. */
export function printPageAndroid(name: string): Promise<void> {
  return CorPrint.printPage({ name })
}
