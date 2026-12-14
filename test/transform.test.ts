import { describe, test } from "node:test"
import assert from "node:assert/strict"
import {
  chatKindOfPath,
  injectNoThink,
  isLoopbackHost,
  rewriteOllamaRequest,
} from "../src/transform.ts"

describe("isLoopbackHost", () => {
  test("localhost dan 127.x adalah loopback", () => {
    for (const host of ["localhost", "foo.localhost", "127.0.0.1", "127.1.2.3", "::1", "[::1]", "LOCALHOST", "0.0.0.0", "::"]) {
      assert.equal(isLoopbackHost(host), true, host)
    }
  })

  test("host remote/network bukan loopback", () => {
    for (const host of ["ollama.example.com", "192.168.1.10", "10.0.0.5", "8.8.8.8", "localhost.evil.com", "127.0.0.999", ""]) {
      assert.equal(isLoopbackHost(host), false, host)
    }
  })

  test("OL-2: IPv4-mapped IPv6 loopback dikenali dalam bentuk dotted dan hex", () => {
    // Parser URL menormalkan ::ffff:127.0.0.1 menjadi ::ffff:7f00:1.
    for (const host of ["::ffff:127.0.0.1", "[::ffff:127.0.0.1]", "::ffff:7f00:1", "::ffff:7f00:0001", "::ffff:127.1.2.3", "0:0:0:0:0:ffff:127.0.0.1"]) {
      assert.equal(isLoopbackHost(host), true, host)
    }
    for (const host of ["::ffff:8.8.8.8", "::ffff:808:808", "::ffff:192.168.1.1"]) {
      assert.equal(isLoopbackHost(host), false, host)
    }
  })
})

describe("chatKindOfPath", () => {
  test("endpoint native dan OpenAI-compatible dikenali", () => {
    assert.equal(chatKindOfPath("/api/chat"), "native")
    assert.equal(chatKindOfPath("/api/generate"), "native")
    assert.equal(chatKindOfPath("/v1/chat/completions"), "openai")
    assert.equal(chatKindOfPath("/chat/completions"), "openai")
  })

  test("discovery dan path lain diabaikan", () => {
    assert.equal(chatKindOfPath("/api/tags"), undefined)
    assert.equal(chatKindOfPath("/api/show"), undefined)
    assert.equal(chatKindOfPath("/v1/models"), undefined)
  })
})

describe("injectNoThink", () => {
  test("native: think false, field ala-OpenAI dibuang", () => {
    const next = injectNoThink(
      { model: "qwen3:8b", messages: [], reasoning_effort: "high", thinking: true },
      "native",
    )
    assert.equal(next.think, false)
    assert.equal("reasoning_effort" in next, false)
    assert.equal("thinking" in next, false)
    assert.equal(next.model, "qwen3:8b")
  })

  test("openai: reasoning_effort none menimpa effort lama", () => {
    const next = injectNoThink(
      { model: "qwen3:8b", messages: [], reasoning_effort: "medium", reasoning: { effort: "high", x: 1 } },
      "openai",
    )
    assert.equal(next.reasoning_effort, "none")
    assert.deepEqual(next.reasoning, { effort: "none", x: 1 })
    assert.equal(next.think, false)
    assert.equal(next.thinking, false)
  })
})

describe("rewriteOllamaRequest", () => {
  function post(url: string, body: unknown, headers: Record<string, string> = {}) {
    return new Request(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  }

  test("POST /v1/chat/completions localhost: thinking dipaksa mati, isi lain utuh", async () => {
    const req = post("http://127.0.0.1:11434/v1/chat/completions", {
      model: "qwen3:8b",
      messages: [{ role: "user", content: "halo" }],
      stream: true,
      reasoning_effort: "high",
    })
    const out = await rewriteOllamaRequest(req)
    assert.ok(out)
    assert.equal(out.url, req.url)
    const body: any = await out.clone().json()
    assert.equal(body.reasoning_effort, "none")
    assert.equal(body.think, false)
    assert.equal(body.thinking, false)
    assert.deepEqual(body.reasoning, { effort: "none" })
    assert.equal(body.model, "qwen3:8b")
    assert.deepEqual(body.messages, [{ role: "user", content: "halo" }])
    assert.equal(body.stream, true)
    // Request asli tidak ikut terkonsumsi oleh clone().
    const original: any = await req.clone().json()
    assert.equal(original.reasoning_effort, "high")
  })

  test("opt-in streamFalse: body streaming ditulis ulang jadi stream:false, tanpa itu stream utuh", async () => {
    const mk = () =>
      post("http://127.0.0.1:11434/v1/chat/completions", {
        model: "qwen3:8b",
        messages: [{ role: "user", content: "halo" }],
        stream: true,
        reasoning_effort: "none",
      })
    // Tanpa opt-in: fast-path OpenAI tidak menyentuh body streaming.
    assert.equal(await rewriteOllamaRequest(mk()), undefined)
    // Dengan opt-in: ditulis ulang khusus untuk mematikan stream.
    const out = await rewriteOllamaRequest(mk(), { streamFalse: true })
    assert.ok(out)
    const body: any = await out.json()
    assert.equal(body.stream, false)
    assert.equal(body.reasoning_effort, "none")
    // Native endpoint juga.
    const native = await rewriteOllamaRequest(
      post("http://127.0.0.1:11434/api/chat", { model: "qwen3:8b", messages: [], stream: true }),
      { streamFalse: true },
    )
    assert.ok(native)
    const nb: any = await native.json()
    assert.equal(nb.stream, false)
    assert.equal(nb.think, false)
  })

  test("POST /api/chat localhost: think false", async () => {
    const out = await rewriteOllamaRequest(
      post("http://localhost:11434/api/chat", { model: "qwen3:8b", messages: [], think: true }),
    )
    assert.ok(out)
    const body: any = await out.json()
    assert.equal(body.think, false)
  })

  test("host remote tidak disentuh walau provider-nya ollama", async () => {
    const out = await rewriteOllamaRequest(
      post("https://ollama.example.com/v1/chat/completions", { model: "x", messages: [] }),
    )
    assert.equal(out, undefined)
  })

  test("path discovery dan method GET tidak disentuh", async () => {
    assert.equal(
      await rewriteOllamaRequest(post("http://127.0.0.1:11434/api/tags", { model: "x" })),
      undefined,
    )
    assert.equal(
      await rewriteOllamaRequest(new Request("http://127.0.0.1:11434/v1/chat/completions")),
      undefined,
    )
  })

  test("body bukan JSON / bukan objek dibiarkan", async () => {
    assert.equal(
      await rewriteOllamaRequest(post("http://127.0.0.1:11434/v1/chat/completions", "bukan-json")),
      undefined,
    )
    assert.equal(
      await rewriteOllamaRequest(post("http://127.0.0.1:11434/v1/chat/completions", "[1,2]")),
      undefined,
    )
  })

  test("body yang sudah terinjeksi penuh tidak di-rewrite ulang", async () => {
    const openai = await rewriteOllamaRequest(
      post("http://127.0.0.1:11434/v1/chat/completions", {
        model: "x",
        messages: [],
        reasoning_effort: "none",
        reasoning: { effort: "none" },
        think: false,
        thinking: false,
      }),
    )
    assert.equal(openai, undefined)
    const native = await rewriteOllamaRequest(
      post("http://localhost:11434/api/chat", { model: "x", messages: [], think: false }),
    )
    assert.equal(native, undefined)
  })

  test("OL-1: body OpenAI dengan hanya reasoning_effort none tidak di-rewrite ulang", async () => {
    const out = await rewriteOllamaRequest(
      post("http://127.0.0.1:11434/v1/chat/completions", {
        model: "x",
        messages: [],
        reasoning_effort: "none",
      }),
    )
    assert.equal(out, undefined)
  })

  test("OL-1: reasoning_effort none tapi ada field pengaktif thinking tetap di-rewrite", async () => {
    const byThink = await rewriteOllamaRequest(
      post("http://127.0.0.1:11434/v1/chat/completions", {
        model: "x",
        messages: [],
        reasoning_effort: "none",
        think: true,
      }),
    )
    assert.ok(byThink)
    const body1: any = await byThink.json()
    assert.equal(body1.think, false)
    assert.equal(body1.reasoning_effort, "none")

    const byEffort = await rewriteOllamaRequest(
      post("http://127.0.0.1:11434/v1/chat/completions", {
        model: "x",
        messages: [],
        reasoning_effort: "none",
        reasoning: { effort: "high" },
      }),
    )
    assert.ok(byEffort)
    const body2: any = await byEffort.json()
    assert.deepEqual(body2.reasoning, { effort: "none" })
  })

  test("content-length lama dibuang di Request hasil rewrite", async () => {
    const req = new Request("http://127.0.0.1:11434/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": "999" },
      body: JSON.stringify({ model: "x", messages: [] }),
    })
    const out = await rewriteOllamaRequest(req)
    assert.ok(out)
    assert.equal(out.headers.get("content-length"), null)
    const body: any = await out.json()
    assert.equal(body.reasoning_effort, "none")
  })

  test("header ikut terbawa ke Request hasil rewrite", async () => {
    const out = await rewriteOllamaRequest(
      post("http://127.0.0.1:11434/v1/chat/completions", { model: "x", messages: [] }, { authorization: "Bearer rahasia" }),
    )
    assert.ok(out)
    assert.equal(out.headers.get("authorization"), "Bearer rahasia")
  })
})
