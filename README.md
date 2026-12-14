# ollama-nothink

[![CI](https://github.com/MinatoAka/opencode-ollama-nothink/actions/workflows/ci.yml/badge.svg)](https://github.com/MinatoAka/opencode-ollama-nothink/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/MinatoAka/opencode-ollama-nothink)](LICENSE)
[![Version](https://img.shields.io/badge/dynamic/json?label=version&prefix=v&query=%24.version&url=https%3A%2F%2Fraw.githubusercontent.com%2FMinatoAka%2Fopencode-ollama-nothink%2Fmain%2Fpackage.json)](package.json)
[![OpenCode Plugin](https://img.shields.io/badge/OpenCode-plugin%20server-blueviolet)](https://opencode.ai/docs/build/plugins)
[![Node.js](https://img.shields.io/badge/dynamic/json?label=node&color=brightgreen&query=%24.engines.node&url=https%3A%2F%2Fraw.githubusercontent.com%2FMinatoAka%2Fopencode-ollama-nothink%2Fmain%2Fpackage.json)](package.json)
![Ollama](https://img.shields.io/badge/Ollama-localhost-orange)
![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Termux-lightgrey)
[![Support via Saweria](https://img.shields.io/badge/Support-Saweria-orange)](https://saweria.co/AKaAturDompet)

Plugin server OpenCode (V2) kecil khusus Ollama **localhost**: memaksa
*thinking* mati di setiap request API, supaya model thinking lokal seperti
Qwen3 atau Gemma 4 langsung menjawab tanpa membuang token (dan kadang
seluruh budget output) untuk reasoning.

## Kenapa perlu plugin?

Ollama punya dua endpoint chat dengan cara mematikan thinking yang beda:

| Endpoint | Cara mematikan thinking |
|---|---|
| Native `/api/chat`, `/api/generate` | `"think": false` |
| OpenAI-compatible `/v1/chat/completions` | `"reasoning_effort": "none"` |

Di endpoint `/v1`, field `think`/`thinking` **diabaikan diam-diam** — request
terlihat sukses tapi model tetap thinking. Itu sebabnya integrasi Ollama ke
OpenCode terasa susah: config `body: { think: false }` tidak mempan.

Plugin ini merewrite body JSON request tepat sebelum dikirim (hook
`http.request`), memilih field yang benar per endpoint:

- `/v1/chat/completions` → `reasoning_effort: "none"`, `reasoning.effort: "none"`,
  plus `think: false` dan `thinking: false` sebagai jaring pengaman
  (Ollama versi lama membuang field tak dikenal tanpa error).
- `/api/chat` / `/api/generate` → `think: false`, field ala-OpenAI dibuang.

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

## Pasang

### Cara 1 — Installer satu perintah (disarankan)

```bash
curl -fsSL https://raw.githubusercontent.com/MinatoAka/opencode-ollama-nothink/main/install.sh | sh
```

Installer men-clone repo ke `~/.config/opencode/plugins/ollama-nothink`
yang otomatis ditemukan OpenCode. Untuk update, jalankan lagi perintah yang
sama (pull fast-forward); untuk menghapus:

```bash
curl -fsSL https://raw.githubusercontent.com/MinatoAka/opencode-ollama-nothink/main/install.sh | sh -s -- --uninstall
```

### Cara 2 — Manual via config

Tambahkan ke daftar `plugins` di `~/.config/opencode/opencode.json(c)`:

```jsonc
{
  "plugins": [
    {
      "package": "/root/ollama-nothink",
      "options": { "providerID": "ollama" }
    }
  ]
}
```

Lalu jalankan Ollama seperti biasa (`ollama serve`), tarik modelnya,
dan pilih modelnya di `/models`. Tidak perlu restart: OpenCode me-reload
plugin saat config berubah.

Penting: pilih **satu** cara saja. Plugin yang sama terdaftar lewat
installer *dan* entri config membuat hook rewrite berjalan dobel.

### Opsi

| Opsi | Default | Keterangan |
|---|---|---|
| `enabled` | `true` | `false` mematikan plugin (hook tidak terdaftar). |
| `providerID` | `"ollama"` | Samakan dengan ID provider Ollama kamu bila diganti nama di config. |

### On/off cepat (per run)

Env `OLLAMA_NOTHINK` menang atas config dan hanya berlaku untuk proses itu:

```bash
OLLAMA_NOTHINK=off opencode run --model ollama/qwen3:8b "..."  # thinking menyala (default model)
OLLAMA_NOTHINK=on  opencode run --model ollama/qwen3:8b "..."  # thinking dipaksa mati
```

Nilai yang dikenali: `off`/`0`/`false`/`no`/`disable`/`disabled`/`unset` dan `on`/`1`/`true`/`yes`/`enable`/`enabled`.
Untuk mematikan permanen, set `"enabled": false"` di opsi plugin atau hapus
entri plugin dari config. Perubahan config langsung berlaku (live reload,
atau paksa dengan `/reload`).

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

## Development

Prasyarat: Node ≥22 (test memakai test runner bawaan Node).

```bash
npm install
npm test          # 21 test: transform + wiring plugin (mock ctx)
npm run typecheck
```
