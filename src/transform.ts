// Logika inti ollama-nothink: deteksi host loopback, deteksi endpoint chat
// Ollama, dan suntik field pemati thinking ke body JSON request.
//
// Fakta penting soal Ollama (kenapa plugin ini ada):
// - Endpoint native `/api/chat` & `/api/generate` mematikan thinking lewat
//   `"think": false`.
// - Endpoint OpenAI-compatible `/v1/chat/completions` TIDAK kenal field
//   `think`/`thinking` — field tak dikenal dibuang diam-diam, thinking tetap
//   menyala. Di endpoint ini thinking dimatikan lewat
//   `"reasoning_effort": "none"`.
// OpenCode bicara ke Ollama lewat salah satu dari dua endpoint itu (tergantung
// driver/provider yang aktif), jadi plugin menyuntik field yang benar per
// endpoint supaya thinking selalu mati, apa pun jalurnya.

export type ChatKind = "native" | "openai"

/**
 * Hostname ini dianggap lokal sendiri (loopback): tidak pernah keluar mesin.
 *
 * Pengecualian sadar soal alamat unspecified: `0.0.0.0` dan `::` secara
 * teknis BUKAN loopback, melainkan alamat "unspecified" yang artinya
 * "semua interface" — tapi sebagian setup Ollama lokal memang menaruhnya
 * sebagai alamat bind lokal. Plugin ini sengaja tetap memperlakukannya
 * sebagai loopback (keputusan sadar, bukan ketidaktahuan): trade-off-nya
 * menerima kemungkinan kecil salah-kenal host unspecified di luar mesin
 * sendiri, demi tidak membocorkan rewrite ke setup lokal yang bind-nya
 * 0.0.0.0. Jangan "perbaiki" jadi false tanpa memikirkan setup itu.
 */
export function isLoopbackHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "")
  if (!host) return false
  if (host === "localhost" || host.endsWith(".localhost")) return true
  if (host === "::1") return true
  // Alamat unspecified dipakai sebagian setup sebagai loopback lokal (lihat catatan di atas).
  if (host === "0.0.0.0" || host === "::") return true
  // IPv4-mapped IPv6: `::ffff:a.b.c.d` (dari URL biasanya dinormalisasi
  // parser URL menjadi bentuk hex `::ffff:xxxx:xxxx`, mis. 127.0.0.1 ->
  // `::ffff:7f00:1`). Normalkan keduanya ke empat oktet IPv4 lalu cek 127/8.
  const mappedPrefix = host.startsWith("::ffff:")
    ? "::ffff:"
    : host.startsWith("0:0:0:0:0:ffff:")
      ? "0:0:0:0:0:ffff:"
      : undefined
  if (mappedPrefix) {
    const rest = host.slice(mappedPrefix.length)
    if (rest.includes(".")) {
      const octets = rest.split(".")
      if (octets.length !== 4) return false
      if (!octets.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)) return false
      return octets[0] === "127"
    }
    const halves = rest.split(":")
    if (halves.length !== 2) return false
    if (!halves.every((p) => /^[0-9a-f]{1,4}$/.test(p))) return false
    const hi = Number.parseInt(halves[0], 16)
    // Oktet pertama IPv4 hasil mapping = byte tertinggi dari half pertama
    // (half kedua tidak menentukan 127/8, cukup divalidasi hex di atas).
    return (hi >> 8) === 127
  }
  // 127.0.0.0/8 — seluruh blok 127.x.x.x adalah loopback di Linux/macOS/Windows.
  const parts = host.split(".")
  if (parts.length !== 4 || parts[0] !== "127") return false
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255)
}

/** Parse URL secara aman; string rusak/semisal bukan URL -> undefined. */
export function parseUrl(raw: string): URL | undefined {
  try {
    return new URL(raw)
  } catch {
    return undefined
  }
}

/**
 * Golongkan pathname request Ollama:
 * - "native": `/api/chat`, `/api/generate` (butuh `think: false`)
 * - "openai": `.../chat/completions` (butuh `reasoning_effort: "none"`)
 * Selain itu -> undefined (mis. discovery `/api/tags`, `/api/show` — jangan disentuh).
 */
export function chatKindOfPath(pathname: string): ChatKind | undefined {
  const path = pathname.toLowerCase().replace(/\/+$/, "")
  if (path.endsWith("/api/chat") || path.endsWith("/api/generate")) return "native"
  if (path.endsWith("/chat/completions")) return "openai"
  return undefined
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

/**
 * Body sudah dalam keadaan thinking mati untuk endpoint ini? (hindari rewrite ulang)
 *
 * Untuk OpenAI fast-path cukup field operasionalnya saja yang sudah
 * `"none"`: body yang hanya membawa `reasoning_effort: "none"` (mis. dari
 * variant model) tidak perlu ditulis ulang+di-serialize hanya karena
 * field pengaman `think`/`thinking`/`reasoning.effort` belum terisi —
 * selama tidak ada field yang MENGAKTIFKAN thinking (`think === true`,
 * `thinking === true`, atau `reasoning.effort` non-"none").
 */
function hasNoThink(body: Record<string, unknown>, kind: ChatKind, opts?: { streamFalse?: boolean }): boolean {
  if (opts?.streamFalse && body.stream !== false) return false
  if (kind === "native") {
    return body.think === false && !("reasoning_effort" in body) && !("reasoning" in body) && !("thinking" in body)
  }
  if (body.reasoning_effort !== "none") return false
  if (body.think === true || body.thinking === true) return false
  const reasoning = isPlainObject(body.reasoning) ? body.reasoning : undefined
  if (reasoning && reasoning.effort !== undefined && reasoning.effort !== "none") return false
  return true
}

/**
 * Kembalikan salinan body dengan thinking dipaksa mati. Field pengatur
 * thinking apa pun yang sudah ada (mis. `reasoning_effort: "high"` dari
 * variant model) ditimpa — sesuai janji plugin ini: selalu mati.
 *
 * Untuk endpoint OpenAI-compatible ikut disertakan `think: false` dan
 * `thinking: false` sebagai jaring pengaman: versi Ollama lama membuangnya
 * tanpa error, versi/proxy baru yang menerjemahkan ke native API bisa
 * langsung memakainya.
 */
export function injectNoThink(
  body: Record<string, unknown>,
  kind: ChatKind,
  opts?: { streamFalse?: boolean },
): Record<string, unknown> {
  if (kind === "native") {
    const next: Record<string, unknown> = { ...body, think: false, ...(opts?.streamFalse ? { stream: false } : {}) }
    // Field ala-OpenAI tidak ada artinya di native API; buang supaya tidak
    // ada dua sumber kebenaran yang bertabrakan.
    delete next.reasoning_effort
    delete next.reasoning
    delete next.thinking
    return next
  }
  const reasoning = isPlainObject(body.reasoning) ? body.reasoning : {}
  return {
    ...body,
    reasoning_effort: "none",
    reasoning: { ...reasoning, effort: "none" },
    think: false,
    thinking: false,
    ...(opts?.streamFalse ? { stream: false } : {}),
  }
}

/**
 * Baca body JSON sebuah Request, suntik pemati thinking bila cocok, dan
 * kembalikan Request baru. Mengembalikan undefined bila request tidak perlu
 * diubah (bukan POST JSON, bukan endpoint chat, body bukan objek JSON).
 * Request asli tidak pernah dikonsumsi: pembacaan selalu lewat clone().
 */
export async function rewriteOllamaRequest(
  request: Request,
  opts?: { streamFalse?: boolean },
): Promise<Request | undefined> {
  const method = request.method.toUpperCase()
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return undefined

  const url = parseUrl(request.url)
  if (!url || !isLoopbackHost(url.hostname)) return undefined
  const kind = chatKindOfPath(url.pathname)
  if (!kind) return undefined

  const contentType = request.headers.get("content-type") ?? ""
  if (contentType && !contentType.toLowerCase().includes("json")) return undefined

  let parsed: unknown
  try {
    const text = await request.clone().text()
    if (!text.trim()) return undefined
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isPlainObject(parsed)) return undefined
  if (hasNoThink(parsed, kind, opts)) return undefined

  const next = injectNoThink(parsed, kind, opts)
  const headers = new Headers(request.headers)
  // Body berubah panjangnya: header content-length lama (bila ada) basi
  // dan harus dibuang, kalau tidak server bisa menunggu byte yang salah.
  headers.delete("content-length")
  return new Request(request, { body: JSON.stringify(next), headers })
}
