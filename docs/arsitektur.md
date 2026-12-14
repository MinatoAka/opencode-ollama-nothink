# Arsitektur ollama-nothink

## Peta modul

```
src/
  index.ts      Opsi + setup: hook http.request ter-scope providerID,
                toleransi error total (fail-open)
  transform.ts  Logika inti murni: isLoopbackHost, chatKindOfPath,
                injectNoThink, hasNoThink, rewriteOllamaRequest
test/
  transform.test.ts  Unit test loopback/endpoint/injeksi/rewrite
  plugin.test.ts     Wiring hook (mock ctx), scope provider, toggle env
docs/
  hasil-test.md    Bukti pengujian dan perbaikan audit v0.2.0
```

Plugin memakai API server V2 dari `@opencode/plugin`
(`Plugin.define`, `ctx.session.hook("http.request", …, { providerID })`).
Tidak ada part TUI/RPC/GUI — sengaja sekecil mungkin: satu hook, satu
transformasi.

## Alur rewrite

1. Hook `http.request` hanya dipanggil host untuk model dari provider
   terkonfigurasi (`providerID`, default `"ollama"`).
2. `rewriteOllamaRequest` memeriksa request secara berurutan:
   method bukan GET/HEAD/OPTIONS → URL ter-parse → hostname loopback
   (`isLoopbackHost`) → pathname endpoint chat (`chatKindOfPath`:
   native `/api/chat|generate`, OpenAI-compatible `.../chat/completions`)
   → content-type JSON (bila header ada) → body ter-clone di-parse
   sebagai objek JSON polos.
3. Bila body sudah lengkap dengan suntikan pemati thinking
   (`hasNoThink`), request asli diteruskan apa adanya — tidak ada
   stringify atau konstruksi Request baru.
4. Selain itu `injectNoThink` membuat salinan body:
   - native: `think: false`, field ala-OpenAI (`reasoning_effort`,
     `reasoning`, `thinking`) dibuang;
   - OpenAI-compatible: `reasoning_effort: "none"`,
     `reasoning.effort: "none"` (field reasoning lain dipertahankan),
     plus `think: false` dan `thinking: false` sebagai pengaman.
5. Request baru dibangun dari request asli dengan body JSON baru.
   Header `content-length` lama **selalu dibuang** — body berubah
   panjang, dan header basi akan membuat server menunggu/menolak byte
   yang salah jumlahnya. Header lain (authorization dll.) terbawa.

Semua kegagalan di jalur ini ditelan: body dibaca dari `clone()`
sehingga request asli tidak pernah terkonsumsi, dan error apa pun
membuat hook melewatkan rewrite tanpa menggagalkan model call.

## Keputusan desain

- **Sempit dengan sengaja.** Hanya provider terkonfigurasi DAN hanya
  host loopback yang disentuh. Ollama remote tidak pernah diubah —
  thinking di sana adalah urusan konfigurasi servernya sendiri, dan
  jalan pintas config `body` (lihat panduan) adalah alternatif sadar
  untuk kasus itu.
- **Selalu mati, bukan hormati variant.** Field thinking yang sudah
  ada dari variant model (`reasoning_effort: "high"`) ditimpa tanpa
  negosiasi — janji plugin ini memang satu: thinking selalu mati
  untuk trafik yang cocok. Toggle diatur lewat config/env, bukan
  per-request dari model.
- **Fail-open total.** Plugin adalah lapisan perbaikan, bukan gerbang:
  kegagalannya (parse, clone, konstruksi) tidak pernah boleh lebih
  buruk daripada tidak adanya plugin.
- **Tanpa dependensi runtime** selain `@opencode/plugin`.

## Batasan teknis yang disadari

- Body request tetap harus dibaca penuh (clone + parse + stringify)
  untuk bisa disuntik — request chat raksasa (mis. banyak gambar
  base64) membayar biaya salin itu. Fast-path `hasNoThink` hanya
  menghindari stringify/rewrite ulang setelah parse, bukan pembacaan.
- Pengecekan loopback berbasis hostname dari URL (termasuk bentuk
  ternormalisasi parser URL seperti `127.1` dan bentuk desimal yang
  dinormalisasi WHATWG URL menjadi dotted quad). Nama host yang
  *mengarah* ke loopback lewat DNS publik tidak diperlakukan sebagai
  loopback — dan memang seharusnya tidak.
- Endpoint chat dengan prefix path khusus (gateway/proxy lokal di
  `localhost:8080/custom/v1/chat/completions`) tetap cocok karena
  pencocokan memakai akhiran path, tetapi itu juga berarti proxy
  lokal apa pun yang mengakhiri path-nya seperti endpoint chat
  Ollama akan ikut disuntik.
- Plugin ini V2-only (tidak ada shim V1) — API hook `http.request`
  yang dipakai adalah API V2.
