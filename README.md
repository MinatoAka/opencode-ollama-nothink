# ollama-nothink — OpenCode Ollama No-Think

[![CI](https://github.com/MinatoAka/opencode-ollama-nothink/actions/workflows/ci.yml/badge.svg)](https://github.com/MinatoAka/opencode-ollama-nothink/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/MinatoAka/opencode-ollama-nothink)](LICENSE)
[![Version](https://img.shields.io/badge/dynamic/json?label=version&prefix=v&query=%24.version&url=https%3A%2F%2Fraw.githubusercontent.com%2FMinatoAka%2Fopencode-ollama-nothink%2Fmain%2Fpackage.json)](package.json)
[![OpenCode Plugin](https://img.shields.io/badge/OpenCode-plugin%20server-blueviolet)](https://opencode.ai/docs/build/plugins)
[![Node.js](https://img.shields.io/badge/dynamic/json?label=node&color=brightgreen&query=%24.engines.node&url=https%3A%2F%2Fraw.githubusercontent.com%2FMinatoAka%2Fopencode-ollama-nothink%2Fmain%2Fpackage.json)](package.json)
![Ollama](https://img.shields.io/badge/Ollama-localhost-orange)
![Platform](https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Termux-lightgrey)
[![Support via Saweria](https://img.shields.io/badge/Support-Saweria-orange)](https://saweria.co/AKaAturDompet)

Plugin server OpenCode (V2) kecil khusus Ollama **localhost**: memaksa
*thinking* mati di setiap request API, supaya model thinking lokal
seperti Qwen3 atau Gemma 4 langsung menjawab tanpa membuang token
(dan kadang seluruh budget output) untuk reasoning.

## Kenapa perlu plugin?

Ollama punya dua endpoint chat dengan cara mematikan thinking yang beda:

| Endpoint | Cara mematikan thinking |
|---|---|
| Native `/api/chat`, `/api/generate` | `"think": false` |
| OpenAI-compatible `/v1/chat/completions` | `"reasoning_effort": "none"` |

Di endpoint `/v1`, field `think`/`thinking` **diabaikan diam-diam** — request
terlihat sukses tapi model tetap thinking. Itu sebabnya integrasi Ollama ke
OpenCode terasa susah: config `body: { think: false }` tidak mempan.

## Fitur

| Penjagaan / perilaku | Keterangan |
|---|---|
| Rewrite per endpoint | `/v1/chat/completions` → `reasoning_effort: "none"` + `reasoning.effort: "none"` (+ `think`/`thinking: false` sebagai pengaman); `/api/chat`/`/api/generate` → `think: false` dengan field ala-OpenAI dibuang. |
| Hanya Ollama localhost | Hook di-scope ke satu provider (`providerID`, default `ollama`) **dan** rewrite hanya untuk hostname loopback: `localhost`, `*.localhost`, `127.x.x.x`, `::1`, termasuk `0.0.0.0`/`::`. Remote, provider lain, dan discovery tidak disentuh. |
| Fail-open total | Body dibaca lewat `clone()`; error apa pun membuat request asli terkirim apa adanya — plugin tidak pernah menggagalkan model call. |
| Fast-path | Body yang sudah lengkap dengan suntikan pemati thinking tidak dibangun ulang; header `content-length` basi selalu dibuang dari hasil rewrite. |
| Toggle cepat | Env `OLLAMA_NOTHINK=off/on` (dan sinonimnya) menang atas config untuk satu run; opsi config `enabled` untuk permanen. |

## Struktur

```
ollama-nothink/
├── .github/workflows/ci.yml   CI: test + typecheck (Node 22/24) + shellcheck installer
├── docs/                      Dokumentasi lengkap (lihat bawah)
├── src/
│   ├── index.ts               Setup: opsi, env toggle, hook http.request ter-scope provider
│   └── transform.ts           Loopback/endpoint detection, injeksi no-think, rewrite Request
├── test/                      21 test: transform.test.ts + plugin.test.ts (mock ctx)
├── install.sh                 Installer curl | sh
├── package.json
└── README.md                  File ini
```

## Instalasi

```bash
curl -fsSL https://raw.githubusercontent.com/MinatoAka/opencode-ollama-nothink/main/install.sh | sh
```

Installer men-clone ke `~/.config/opencode/plugins/ollama-nothink` yang
otomatis ditemukan OpenCode (tanpa `npm install`); verifikasi dengan
`opencode plugin list` → harus ada baris `ollama-nothink`. Cara manual
via config, opsi lengkap, dan on/off cepat ada di
[docs/konfigurasi.md](docs/konfigurasi.md). Pilih **satu** cara saja —
plugin yang sama terdaftar dua kali membuat hook rewrite berjalan dobel.

## Dokumentasi

Detail lengkap ada di folder [`docs/`](docs/) — README ini sengaja hanya
ringkasan. Isinya:

- [Panduan Penggunaan](docs/panduan-penggunaan.md) — kenapa plugin ini ada, perilaku rewrite per endpoint, toggle env, jalan pintas tanpa plugin
- [Konfigurasi & Instalasi](docs/konfigurasi.md) — installer dan cara manual via config, verifikasi, tabel opsi
- [Arsitektur](docs/arsitektur.md) — alur hook, deteksi loopback/endpoint, keputusan desain, batasan teknis
- [Troubleshooting](docs/troubleshooting.md) — thinking tetap menyala, plugin tidak muncul, rewrite dobel
- [Hasil Test & Verifikasi](docs/hasil-test.md) — 21 test, perbaikan audit v0.2.0 (content-length, fast-path, loopback unspecified)

Lisensi: MIT ([LICENSE](LICENSE)).
