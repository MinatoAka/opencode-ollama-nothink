#!/bin/sh
# ollama-nothink — installer
#
# Pakai:
#   curl -fsSL https://raw.githubusercontent.com/MinatoAka/opencode-ollama-nothink/main/install.sh | sh
#
# Installer men-clone repo ke direktori plugin global OpenCode
# (${XDG_CONFIG_HOME:-~/.config}/opencode/plugins/ollama-nothink), yang
# otomatis ditemukan OpenCode saat startup — tidak perlu edit config manual.
#
# Variabel lingkungan:
#   NOTHINK_DIR       tujuan instalasi (default: <config>/opencode/plugins/ollama-nothink)
#   NOTHINK_REF       branch/tag yang di-clone (default: main)
#   NOTHINK_REPO_URL  URL repo (default: https://github.com/MinatoAka/opencode-ollama-nothink.git)
#
# Opsi:
#   --uninstall   hapus instalasi di NOTHINK_DIR
#   --force       timpa direktori tujuan walau bukan clone repo ini, dan lewati penjaga instalasi ganda
#   -h, --help    tampilkan bantuan ini
set -eu

REPO_URL=${NOTHINK_REPO_URL:-https://github.com/MinatoAka/opencode-ollama-nothink.git}
REF=${NOTHINK_REF:-main}
CONFIG_HOME=${XDG_CONFIG_HOME:-"$HOME/.config"}
DEST=${NOTHINK_DIR:-"$CONFIG_HOME/opencode/plugins/ollama-nothink"}

UNINSTALL=0
FORCE=0
for arg in "$@"; do
  case "$arg" in
    --uninstall) UNINSTALL=1 ;;
    --force) FORCE=1 ;;
    -h | --help)
      sed -n '2,22p' "$0" 2>/dev/null || true
      echo "Pakai: curl -fsSL https://raw.githubusercontent.com/MinatoAka/opencode-ollama-nothink/main/install.sh | sh"
      exit 0
      ;;
    *)
      echo "opsi tidak dikenal: $arg (pakai --help)" >&2
      exit 1
      ;;
  esac
done

say() { printf '%s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

command -v git >/dev/null 2>&1 || die "git tidak ditemukan. Install git dulu, lalu jalankan ulang."

# --- uninstall -------------------------------------------------------------
if [ "$UNINSTALL" = 1 ]; then
  if [ -d "$DEST" ]; then
    # pengaman: hanya hapus bila terlihat seperti instalasi ollama-nothink
    if [ -f "$DEST/package.json" ] && grep -q '"opencode-ollama-nothink"' "$DEST/package.json"; then
      rm -rf "$DEST"
      say "ollama-nothink dihapus dari $DEST"
      say "Restart OpenCode (atau /reload) untuk benar-benar mematikannya."
    else
      die "$DEST bukan instalasi ollama-nothink (package.json tidak cocok). Batal menghapus."
    fi
  else
    say "Tidak ada instalasi ollama-nothink di $DEST — tidak ada yang dihapus."
  fi
  exit 0
fi


# --- penjaga instalasi ganda --------------------------------------------------
# Installer memasang ke direktori plugins yang otomatis ditemukan; bila
# plugin yang sama juga terdaftar lewat entri config, hook-nya jalan dobel.
if [ "$FORCE" != 1 ]; then
  for cfg in "$CONFIG_HOME/opencode/opencode.json" "$CONFIG_HOME/opencode/opencode.jsonc" "./opencode.json" "./opencode.jsonc"; do
    [ -f "$cfg" ] || continue
    # Pola diperluas menangkap bentuk entri umum; DEST dicek sebagai
    # string tetap agar path berisi metakarakter regex aman.
    guard_rc=0
    grep -Eq "\"([^\"]*/)?(opencode-)?ollama-nothink(@[^\"]*)?\"|\"[^\"]*/ollama-nothink/" "$cfg" || guard_rc=$?
    if [ "$guard_rc" -gt 1 ]; then
      die "gagal memeriksa $cfg (grep exit $guard_rc) — instalasi dibatalkan demi keamanan"
    fi
    if [ "$guard_rc" -eq 0 ] || grep -Fq "\"$DEST\"" "$cfg"; then
      die "plugin ini sudah terdaftar di $cfg — installer di $DEST akan membuat registrasi ganda (hook dobel). Hapus entri config itu dulu bila mau pindah ke installer, atau update clone yang sudah ada dengan git pull. Pakai --force hanya bila kamu yakin tidak akan dobel."
    fi
  done
fi

# --- install / update --------------------------------------------------------
if [ -e "$DEST" ]; then
  if [ -d "$DEST/.git" ]; then
    say "Instalasi sebelumnya ditemukan di $DEST — memperbarui (fast-forward)..."
    git -C "$DEST" pull --ff-only || die "gagal pull di $DEST (ada perubahan lokal?). Hapus manual atau pakai NOTHINK_DIR lain."
  elif [ "$FORCE" = 1 ]; then
    say "Menimpa $DEST (--force)..."
    rm -rf "$DEST"
    git clone --depth 1 --branch "$REF" "$REPO_URL" "$DEST"
  else
    die "$DEST sudah ada dan bukan clone git. Hapus manual, pakai --force, atau set NOTHINK_DIR ke lokasi lain."
  fi
else
  mkdir -p "$(dirname "$DEST")"
  say "Mengunduh ollama-nothink ($REF) ke $DEST ..."
  git clone --depth 1 --branch "$REF" "$REPO_URL" "$DEST"
fi

[ -f "$DEST/src/index.ts" ] || die "clone selesai tapi $DEST/src/index.ts tidak ada — repo tidak sesuai. Instalasi dibatalkan."
[ -f "$DEST/package.json" ] || die "clone selesai tapi $DEST/package.json tidak ada — repo tidak sesuai. Instalasi dibatalkan."

say ""
say "ollama-nothink terinstal di: $DEST"
say "Plugin (@opencode/plugin) disediakan runtime OpenCode, jadi node_modules tidak perlu diinstall."
say "Peringatan: jangan daftarkan plugin ini juga lewat entri \"plugins\" di opencode.json —"
say "terdaftar dua kali membuat hook rewrite berjalan dobel."
say ""
say "Langkah berikutnya:"
say "  1. Jalankan Ollama (ollama serve) dan tarik model thinking (mis. ollama pull qwen3:8b)"
say "  2. Buka OpenCode (atau ketik /reload di sesi yang sedang jalan)"
say "  3. Verifikasi: opencode plugin list  -> harus ada baris 'ollama-nothink'"
say ""
say "Toggle per run: OLLAMA_NOTHINK=off/on opencode run ... (thinking mengikuti default model saat off)."
say "Detail opsi: $DEST/README.md"
