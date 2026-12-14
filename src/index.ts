import { Plugin } from "@opencode/plugin"
import { rewriteOllamaRequest } from "./transform.ts"

// ollama-nothink: plugin OpenCode khusus Ollama di localhost.
//
// Masalah yang diselesaikan: model thinking Ollama (Qwen3, Gemma 4, dll)
// lewat endpoint OpenAI-compatible OpenCode tidak bisa dimatikan thinking-nya
// — field `think: false` diabaikan endpoint itu, effort-nya harus
// `reasoning_effort: "none"`. Plugin ini merewrite body request API tepat
// sebelum dikirim (hook `http.request`), per endpoint:
//   /v1/chat/completions  -> reasoning_effort "none" (+ think/thinking false)
//   /api/chat|generate    -> think: false
//
// Plugin ini sengaja sempit: hanya provider `ollama` (scope hook) DAN hanya
// host loopback (localhost / 127.x / ::1). Ollama remote, provider lain, dan
// request non-chat (discovery /api/tags dsb.) tidak pernah disentuh.

export interface OllamaNoThinkOptions {
  enabled: boolean
  providerID: string
  /**
   * Opt-in eksperimental: paksa `"stream": false` pada body request.
   * Menghilangkan overhead chunk streaming di device lemah, tapi
   * respons baru muncul sekaligus di akhir — dan driver/provider
   * yang mengharapkan SSE bisa menolak body non-stream. Default mati.
   */
  streamFalse: boolean
}

// "unset" SENGAJA tidak ada di ENV_OFF: makna naturalnya adalah
// "abaikan env ini", bukan "matikan plugin" — dulu ia mematikan plugin.
const ENV_OFF = new Set(["0", "false", "off", "no", "disable", "disabled"])
const ENV_ON = new Set(["1", "true", "on", "yes", "enable", "enabled"])
const ENV_NOOP = new Set(["unset"])

/**
 * Toggle plugin, dari yang paling spesifik ke paling umum:
 * 1. Env `OLLAMA_NOTHINK` — per-run, menang atas config.
 *    `OLLAMA_NOTHINK=off opencode run ...` mematikan plugin untuk run itu
 *    saja (thinking mengikuti default model); `=on` menyalakannya.
 *    `=unset` = abaikan env ini (config yang berlaku); nilai tak dikenal
 *    diabaikan dengan warning, bukan diam-diam jatuh ke default.
 * 2. Opsi config `enabled` — permanen di opencode.json(c).
 */
export function resolveOptions(raw: Record<string, unknown> | undefined): OllamaNoThinkOptions {
  const opts = raw ?? {}
  const providerID =
    typeof opts.providerID === "string" && opts.providerID.trim() ? opts.providerID.trim() : "ollama"
  let enabled = opts.enabled !== false
  const env = (process.env.OLLAMA_NOTHINK ?? "").trim().toLowerCase()
  if (ENV_OFF.has(env)) enabled = false
  else if (ENV_ON.has(env)) enabled = true
  else if (env && !ENV_NOOP.has(env)) {
    console.warn(`[ollama-nothink] nilai OLLAMA_NOTHINK="${env}" tidak dikenal — diabaikan, mengikuti config`)
  }
  return {
    enabled,
    providerID,
    streamFalse: opts.stream === false,
  }
}

export default Plugin.define({
  id: "ollama-nothink",
  async setup(ctx) {
    const options = resolveOptions(ctx.options as Record<string, unknown> | undefined)
    if (!options.enabled) {
      console.log("[ollama-nothink] nonaktif — thinking mengikuti default model")
      return
    }
    console.log(
      `[ollama-nothink] aktif (provider=${options.providerID}, hanya host loopback, thinking dipaksa mati)`,
    )

    await ctx.session.hook(
      "http.request",
      async (event) => {
        try {
          const replaced = await rewriteOllamaRequest(event.request, { streamFalse: options.streamFalse })
          if (replaced) event.request = replaced
        } catch (err) {
          // Plugin gagal tidak boleh menggagalkan request model: body asli
          // (yang dibaca lewat clone) tetap terkirim apa adanya.
          console.error("[ollama-nothink] rewrite dilewati karena error:", err)
        }
      },
      { providerID: options.providerID },
    )
  },
})
