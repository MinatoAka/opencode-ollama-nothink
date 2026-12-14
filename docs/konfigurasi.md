# Konfigurasi & Instalasi ollama-nothink

## Prasyarat

- OpenCode sudah terpasang dan bisa dijalankan (`opencode --version`); plugin ini untuk OpenCode V2.
- Ollama jalan lokal (`ollama serve`) dan model thinking-nya sudah ter-pull.
- `git` terpasang untuk installer/clone manual; koneksi internet saat instalasi pertama.
- Tidak perlu Node/npm untuk pemakaian normal — modul `@opencode/plugin` disediakan runtime OpenCode. Node ≥22 hanya untuk test/typecheck dari source.

## Cara 1 — Installer satu perintah (disarankan)

```bash
curl -fsSL https://raw.githubusercontent.com/MinatoAka/opencode-ollama-nothink/main/install.sh | sh
```

Installer men-clone repo ke `~/.config/opencode/plugins/ollama-nothink`
(mengikuti `$XDG_CONFIG_HOME` bila diset) yang otomatis ditemukan OpenCode —
tidak perlu edit config sama sekali, dan tidak menjalankan `npm install`.
Untuk update, jalankan lagi perintah yang sama (pull fast-forward); untuk
menghapus:

```bash
curl -fsSL https://raw.githubusercontent.com/MinatoAka/opencode-ollama-nothink/main/install.sh | sh -s -- --uninstall
```

Variabel installer (bila dipakai): `NOTHINK_DIR`, `NOTHINK_REF`,
`NOTHINK_REPO_URL` — lihat header `install.sh`.

## Cara 2 — Manual via config

Tambahkan ke daftar `plugins` di `~/.config/opencode/opencode.json(c)`:

```jsonc
{
  "plugins": [
    {
      "package": "/path/absolut/ke/ollama-nothink",
      "options": { "providerID": "ollama" }
    }
  ]
}
```

Lalu jalankan Ollama seperti biasa (`ollama serve`), tarik modelnya,
dan pilih modelnya di `/models`. Tidak perlu restart: OpenCode me-reload
plugin saat config berubah. Jalankan `opencode plugin list` untuk
verifikasi baris `ollama-nothink` muncul.

Penting: pilih **satu** cara saja. Plugin yang sama terdaftar lewat
installer *dan* entri config membuat hook rewrite berjalan dobel
(tidak berbahaya karena rewrite-nya idempoten, tapi boros dan membingungkan).

## Opsi

| Opsi | Default | Keterangan |
|---|---|---|
| `enabled` | `true` | `false` mematikan plugin (hook tidak terdaftar). Env `OLLAMA_NOTHINK` menang atas opsi ini per run. |
| `providerID` | `"ollama"` | Samakan dengan ID provider Ollama kamu bila diganti nama di config — hook hanya berlaku untuk provider ini. |
| `stream` | _(tidak diubah)_ | `false` = opt-in eksperimental: paksa `"stream": false` pada body request (respons utuh sekaligus, tanpa chunk streaming). Di device lemah ini menghilangkan overhead chunk/UI dan terbukti cepat lewat API langsung, tapi driver/provider yang mengharapkan SSE bisa menolak respons non-stream — aktifkan hanya bila jalur provider-mu menerimanya, dan matikan lagi bila sesi gagal parse respons. |
