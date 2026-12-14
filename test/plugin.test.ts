import { describe, test } from "node:test"
import assert from "node:assert/strict"
import plugin from "../src/index.ts"

// Simulasi context plugin V2 secukupnya: setup hanya memakai ctx.session.hook.
async function loadPlugin(options: Record<string, unknown> = {}) {
  const registrations: Array<{ name: string; cb: (event: any) => Promise<void>; opts?: unknown }> = []
  const ctx: any = {
    app: { version: "test" },
    options,
    session: {
      hook: async (name: string, cb: (event: any) => Promise<void>, opts?: unknown) => {
        registrations.push({ name, cb, opts })
        return { dispose: async () => {} }
      },
    },
  }
  await (plugin as any).setup(ctx)
  return registrations
}

function chatEvent(url: string, body: unknown) {
  return {
    sessionID: "ses_test",
    agent: "build",
    kind: "primary",
    model: { providerID: "ollama", id: "qwen3:8b" },
    request: new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  }
}

describe("wiring plugin V2 (mock ctx)", () => {
  test("hook http.request terdaftar dengan scope provider ollama", async () => {
    const registrations = await loadPlugin()
    assert.equal(registrations.length, 1)
    assert.equal(registrations[0].name, "http.request")
    assert.deepEqual(registrations[0].opts, { providerID: "ollama" })
  })

  test("providerID kustom dihormati", async () => {
    const registrations = await loadPlugin({ providerID: "ollama-local" })
    assert.deepEqual(registrations[0].opts, { providerID: "ollama-local" })
  })

  test("event localhost /v1/chat/completions: request diganti dengan thinking mati", async () => {
    const registrations = await loadPlugin()
    const event = chatEvent("http://127.0.0.1:11434/v1/chat/completions", {
      model: "qwen3:8b",
      messages: [{ role: "user", content: "halo" }],
      reasoning_effort: "high",
    })
    await registrations[0].cb(event)
    const body: any = await event.request.json()
    assert.equal(body.reasoning_effort, "none")
    assert.equal(body.thinking, false)
    assert.equal(body.model, "qwen3:8b")
  })

  test("event ollama remote tidak diubah", async () => {
    const registrations = await loadPlugin()
    const event = chatEvent("https://ollama.example.com/v1/chat/completions", {
      model: "qwen3:8b",
      messages: [],
    })
    const before = event.request
    await registrations[0].cb(event)
    assert.equal(event.request, before)
  })

  test("enabled=false: hook tidak mendaftar", async () => {
    const registrations = await loadPlugin({ enabled: false })
    assert.deepEqual(registrations, [])
  })

  test("env OLLAMA_NOTHINK=off mematikan plugin walau config menyala", async () => {
    process.env.OLLAMA_NOTHINK = "off"
    try {
      const registrations = await loadPlugin()
      assert.deepEqual(registrations, [])
    } finally {
      delete process.env.OLLAMA_NOTHINK
    }
  })

  test("env OLLAMA_NOTHINK=on menyalakan plugin walau config mati", async () => {
    process.env.OLLAMA_NOTHINK = "on"
    try {
      const registrations = await loadPlugin({ enabled: false })
      assert.equal(registrations.length, 1)
      assert.equal(registrations[0].name, "http.request")
    } finally {
      delete process.env.OLLAMA_NOTHINK
    }
  })

  test("OL-4: env OLLAMA_NOTHINK=unset adalah no-op — config yang berlaku", async () => {
    process.env.OLLAMA_NOTHINK = "unset"
    try {
      // Config menyala -> tetap menyala (unset TIDAK mematikan plugin).
      assert.equal((await loadPlugin()).length, 1)
      // Config mati -> tetap mati (unset juga tidak menyalakan apa-apa).
      assert.deepEqual(await loadPlugin({ enabled: false }), [])
    } finally {
      delete process.env.OLLAMA_NOTHINK
    }
  })

  test("OL-4: env tak dikenal diabaikan dengan warning, bukan diam-diam", async () => {
    process.env.OLLAMA_NOTHINK = "aneh"
    const warnings: string[] = []
    const originalWarn = console.warn
    console.warn = (...args: unknown[]) => {
      warnings.push(args.map(String).join(" "))
    }
    try {
      const registrations = await loadPlugin()
      assert.equal(registrations.length, 1)
    } finally {
      console.warn = originalWarn
      delete process.env.OLLAMA_NOTHINK
    }
    assert.equal(warnings.length, 1)
    assert.match(warnings[0], /OLLAMA_NOTHINK="aneh"/)
  })
})
