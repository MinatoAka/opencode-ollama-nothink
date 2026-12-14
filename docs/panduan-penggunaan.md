# Panduan Penggunaan ollama-nothink

Dokumentasi lengkap plugin **ollama-nothink**. Ringkasannya ada di
[README.md](../README.md).

## Kenapa perlu plugin?

Ollama punya dua endpoint chat dengan cara mematikan thinking yang beda:

| Endpoint | Cara mematikan thinking |
|---|---|
| Native `/api/chat`, `/api/generate` | `"think": false` |
| OpenAI-compatible `/v1/chat/completions` | `"reasoning_effort": "none"` |

Di endpoint `/v1`, field `think`/`thinking` **diabaikan diam-diam** — request
terlihat sukses tapi model tetap thinking. Itu sebabnya integrasi Ollama ke
OpenCode terasa susah: config `body: { think: false }` tidak mempan di jalur
OpenAI-compatible.

Plugin ini merewrite body JSON request tepat sebelum dikirim (hook
`http.request`), memilih field yang benar per endpoint:

- `/v1/chat/completions` → `reasoning_effort: "none"`, `reasoning.effort: "none"`,
  plus `think: false` dan `thinking: false` sebagai jaring pengaman
  (Ollama versi lama membuang field tak dikenal tanpa error).
- `/api/chat` / `/api/generate` → `think: false`, field ala-OpenAI dibuang
  supaya tidak ada dua sumber kebenaran yang bertabrakan.

Field pengatur thinking apa pun yang sudah ada (mis. `reasoning_effort: "high"`
dari variant model) ditimpa — sesuai janji plugin ini: selalu mati.
Body yang sudah lengkap dengan suntikan ini tidak di-rewrite ulang.

## Hanya untuk Ollama localhost

Dua lapis penjaga supaya tidak pernah menyentuh traffic lain:

1. Hook di-scope ke provider `ollama` saja (lewat opsi `{ providerID }`).
2. Rewrite hanya terjadi bila hostname request adalah loopback:
   `localhost`, `*.localhost`, `127.x.x.x`, `::1`, termasuk alamat
   unspecified `0.0.0.0`/`::` yang dipakai sebagian setup sebagai loopback.

Ollama remote/proxy (mis. `https://ollama.example.com/v1`), provider lain,
dan request discovery (`/api/tags`, `/api/show`) tidak diubah sama sekali.
Kalau plugin error di tengah jalan, request asli tetap dikirim apa adanya —
plugin tidak pernah menggagalkan model call.

## On/off cepat (per run)

Env `OLLAMA_NOTHINK` menang atas config dan hanya berlaku untuk proses itu:

```bash
OLLAMA_NOTHINK=off opencode run --model ollama/qwen3:8b "..."  # thinking menyala (default model)
OLLAMA_NOTHINK=on  opencode run --model ollama/qwen3:8b "..."  # thinking dipaksa mati
```

Nilai yang dikenali: `off`/`0`/`false`/`no`/`disable`/`disabled`/`unset` dan
`on`/`1`/`true`/`yes`/`enable`/`enabled`. Nilai lain diabaikan dan config
yang berlaku. Untuk mematikan permanen, set `"enabled": false` di opsi
plugin atau hapus entri plugin dari config. Perubahan config langsung
berlaku (live reload, atau paksa dengan `/reload`).

## Jalan pintas tanpa plugin

Karena OpenCode V2 mendukung `body` di config provider, cara statis ini juga
bisa untuk endpoint `/v1` saja:

```jsonc
{
  "providers": {
    "ollama": {
      "body": { "reasoning_effort": "none" }
    }
  }
}
```

Kekurangannya: berlaku ke semua host (termasuk Ollama remote bila nanti
`baseURL` diganti) dan tidak menangani endpoint native `/api/chat`.
Plugin ini menutup kedua celah itu.
