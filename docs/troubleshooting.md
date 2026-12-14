# Troubleshooting ollama-nothink

## Thinking tetap menyala

Urut periksa dari yang paling sering:

1. **Provider-nya bukan yang di-scope.** Hook hanya berlaku untuk
   `providerID` terkonfigurasi (default `ollama`). Bila provider
   Ollama-mu diganti nama di config, samakan opsi `providerID`-nya.
2. **Host-nya bukan loopback.** `https://ollama.example.com` dan
   alamat jaringan privat (mis. `192.168.x.x`) sengaja tidak disentuh.
   Arahkan baseURL ke `localhost`/`127.0.0.1` bila Ollama-nya memang
   lokal.
3. **Plugin mati.** Cek `enabled` di opsi dan env `OLLAMA_NOTHINK`
   pada proses yang menjalankan OpenCode — env menang atas config
   untuk run itu. Nilai tak dikenal (mis. `OLLAMA_NOTHINK=banana`)
   diabaikan dan config yang berlaku.
4. **Jalur endpoint-nya discovery, bukan chat.** Plugin hanya
   menyentuh `/api/chat`, `/api/generate`, dan `.../chat/completions`.
   Request lain memang tidak diubah.
5. **Model/driver-nya mengabaikan field-nya sendiri.** Di endpoint
   `/v1`, field yang diakui Ollama adalah `reasoning_effort: "none"`;
   `think: false` saja (tanpa plugin) tidak berpengaruh di jalur itu —
   itulah alasan plugin ini ada.

## Plugin tidak muncul / hook tidak jalan

- `opencode plugin list` harus memuat baris `ollama-nothink`. Bila
  tidak: path di config salah (harus absolut), folder instalasi tidak
  berisi `package.json` + `src/index.ts`, atau plugin terdaftar lewat
  dua cara sekaligus sehingga terlihat dobel — pilih satu cara
  (installer *atau* entri config).
- Log server: `~/.local/share/opencode/log/opencode.log` — cari
  baris `loading plugin` dan nama `ollama-nothink`; baris
  `[ollama-nothink] aktif/nonaktif` dari `console.log` plugin
  menunjukkan keputusan toggle saat setup.
- Setelah mengubah config, reload terpicu otomatis (watcher) atau
  paksa dengan `/reload` / sesi baru.

## Rewrite terasa dobel / request aneh

Plugin ini tidak punya tool yang terlihat — satu-satunya efeknya
adalah field pada body request HTTP ke Ollama lokal. Bila kamu juga
memasang jalan pintas config `providers.ollama.body.reasoning_effort`,
plugin akan mendeteksinya sebagai body yang sudah terinjeksi dan
melewatkannya (fast-path) — tidak ada konflik, tapi juga tidak ada
manfaat ganda. Pilih satu mekanisme agar perilaku mudah diprediksi.

## Error aneh dari server Ollama setelah update

- Body dengan field tak dikenal (`think`/`thinking` di endpoint
  `/v1`) dibuang diam-diam oleh Ollama dan tidak pernah menjadi error
  dengan sendirinya dalam plugin ini.
- Bila servermu menolak `reasoning_effort` sama sekali (versi sangat
  tua/proxy ketat), matikan plugin untuk run itu dengan
  `OLLAMA_NOTHINK=off` dan buka issue dengan versi Ollama + pesan
  error persisnya.
