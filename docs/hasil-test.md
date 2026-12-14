# Hasil Test & Verifikasi

Halaman ini mendokumentasikan bukti pengujian plugin ollama-nothink.
Semua angka adalah keluaran perintah yang benar-benar dijalankan di
mesin pengembangan (Linux, Node 24).

## Test otomatis

Perintah:

```bash
npm install
npm test          # node --test test/transform.test.ts test/plugin.test.ts
npm run typecheck # tsc --noEmit
```

Hasil terakhir:

```text
ℹ tests 21
ℹ suites 5
ℹ pass 21
ℹ fail 0
```

Typecheck (`tsc --noEmit`): bersih.

### Yang dicakup test

| Suite | Isi |
|---|---|
| `isLoopbackHost` | localhost/`*.localhost`/127.x/`::1`/`[::1]`/`0.0.0.0`/`::` diterima; host remote, privat (192.168/10.x), `localhost.evil.com`, oktet invalid 999, dan string kosong ditolak |
| `chatKindOfPath` | `/api/chat` + `/api/generate` → native; `/v1/chat/completions` dan `/chat/completions` → openai; discovery (`/api/tags`, `/api/show`, `/v1/models`) diabaikan |
| `injectNoThink` | Native: `think:false` dan field ala-OpenAI dibuang. OpenAI: `reasoning_effort:"none"` menimpa lama, `reasoning.effort` disetel sambil field reasoning lain dipertahankan, `think`/`thinking` false ikut disuntik |
| `rewriteOllamaRequest` | POST localhost kedua endpoint di-rewrite benar dengan isi lain utuh dan request asli tidak terkonsumsi (clone); host remote tidak disentuh; path discovery & method GET diabaikan; body bukan JSON/bukan objek dibiarkan; **header `content-length` lama dibuang** dari hasil rewrite; **body yang sudah terinjeksi penuh tidak di-rewrite ulang**; header authorization terbawa |
| `wiring plugin V2` | Hook `http.request` terdaftar dengan scope `{providerID:"ollama"}`; `providerID` kustom dihormati; event localhost di-rewrite, event remote dibiarkan (objek request sama); `enabled:false` dan env `OLLAMA_NOTHINK=off` mematikan registrasi; env `=on` menyalakan walau config mati |

Semua test offline dengan mock `ctx` V2 dan objek `Request` bawaan
runtime — tanpa server Ollama sungguhan.

## Perbaikan audit v0.2.0

Audit menyeluruh atas plugin ini menemukan satu bug nyata dan dua
peluasan cakupan:

- **Bug: header `content-length` basi.** `new Request(request, {body})`
  mewarisi header `content-length` dari request asli (terverifikasi di
  Node: nilai lama ikut terbawa), padahal body berubah panjang setelah
  suntikan thinking. Bila header itu terisi, server bisa menunggu byte
  yang salah jumlahnya. Perbaikan: header tersebut dihapus eksplisit
  pada Request hasil rewrite — kini ada test regresinya.
- **Fast-path `hasNoThink`**: body yang sudah lengkap dengan suntikan
  pemati thinking (mis. dari config `body` provider) tidak dibangun
  ulang — menghemat stringify + konstruksi Request pada jalur itu.
- **Loopback unspecified**: `0.0.0.0` dan `::` diakui sebagai lokal
  (dipakai sebagian setup sebagai alamat loopback), dan sinonim env
  `disable`/`enable` (+`-d`/`unset`) dikenali selain set nilai lama.

Hal-hal yang diperiksa dan dinyatakan sudah benar (tidak diubah):
deteksi loopback termasuk blok 127/8, klasifikasi endpoint per
akhiran path, scope hook per provider, dan sifat fail-open (clone
tidak mengonsumsi body asli; error plugin tidak menggagalkan
model call).
