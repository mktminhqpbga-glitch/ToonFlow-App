#!/bin/sh
set -eu

case "${1:-}" in
  install|upgrade) prepareOnly=1 ;;
  configure) prepareOnly=0 ;;
  abort-upgrade|abort-remove|abort-deconfigure) exit 0 ;;
  *) printf '%s\n' 'Toonflow: Giai đoạn cấu hình cài đặt không được hỗ trợ.' >&2; exit 1 ;;
esac

# runtimeConfig

fail() {
  printf '%s\n' "Toonflow：$*" >&2
  exit 1
}

verifyFile() {
  [ -f "$1" ] && [ ! -L "$1" ] &&
    [ "$(wc -c < "$1")" -eq "$2" ] &&
    [ "$(sha256sum "$1" | cut -d ' ' -f 1)" = "$3" ]
}

case "$runtimeArch" in
  x64) packageArchitecture=amd64 ;;
  arm64) packageArchitecture=arm64 ;;
  *) fail 'Kiến trúc runtime không hợp lệ.' ;;
esac
[ "$(id -u)" -eq 0 ] || fail 'Hãy cài bằng trình quản lý gói với quyền quản trị.'
[ "$(dpkg --print-architecture)" = "$packageArchitecture" ] || fail 'Runtime không khớp kiến trúc hệ thống.'

targetDirectory=/opt/toonflow/bin
targetPath=$targetDirectory/bun
cacheDirectory=/var/cache/toonflow
archivePath=$cacheDirectory/bun-$runtimeVersion-linux-$runtimeArch.zip
downloadPath=
runtimeTemporary=

cleanup() {
  [ -z "$downloadPath" ] || rm -f -- "$downloadPath"
  [ -z "$runtimeTemporary" ] || rm -f -- "$runtimeTemporary"
}
trap cleanup 0
trap 'exit 1' HUP INT TERM

if [ "$prepareOnly" -eq 0 ]; then
  [ ! -L /opt/toonflow ] && [ ! -L "$targetDirectory" ] && [ -d "$targetDirectory" ] || fail 'Thư mục runtime ứng dụng không hợp lệ.'
  [ ! -d "$targetPath" ] || fail 'Đường dẫn đích của Bun đang là một thư mục.'
  if verifyFile "$targetPath" "$executableSize" "$executableSha256"; then
    chmod 755 "$targetPath"
    printf '%s\n' "Toonflow: Đã dùng lại Bun đã qua kiểm tra $runtimeVersion."
    exit 0
  fi
fi

[ ! -L "$cacheDirectory" ] || fail 'Thư mục bộ nhớ đệm runtime không được là liên kết tượng trưng.'
mkdir -p "$cacheDirectory"
chown 0:0 "$cacheDirectory"
chmod 700 "$cacheDirectory"
[ ! -d "$archivePath" ] || fail 'Đường dẫn bộ nhớ đệm runtime đang là một thư mục.'
umask 077

if ! verifyFile "$archivePath" "$archiveSize" "$archiveSha256"; then
  [ "$prepareOnly" -eq 1 ] || fail 'Bộ nhớ đệm runtime bị thiếu hoặc không qua kiểm tra. Hãy cài lại gói Toonflow.'
  for sourceUrl do
    printf '%s\n' "Toonflow: Đang tải Bun $runtimeVersion cần thiết: $sourceUrl"
    downloadPath=$(mktemp "$cacheDirectory/.bunArchive.XXXXXXXX")
    if curl --fail --location --proto '=https' --proto-redir '=https' --tlsv1.2 \
      --connect-timeout 30 --max-time 1200 --speed-limit 1024 --speed-time 60 \
      --max-filesize "$archiveSize" --output "$downloadPath" "$sourceUrl" &&
      verifyFile "$downloadPath" "$archiveSize" "$archiveSha256"; then
      mv -fT -- "$downloadPath" "$archivePath"
      downloadPath=
      break
    fi
    printf '%s\n' 'Toonflow: Nguồn này tải lỗi hoặc không qua kiểm tra. Đang thử nguồn tiếp theo.' >&2
    rm -f -- "$downloadPath"
    downloadPath=
  done
fi
if ! verifyFile "$archivePath" "$archiveSize" "$archiveSha256"; then
  # 离线电脑可预先放入同一缓存位置，重新安装时会先校验并复用，不再联网。
  {
    printf '%s\n' "Toonflow: Nếu máy này không có Internet, có thể dùng máy khác tải ${archiveMember%%/*}.zip (Bun $runtimeVersion); chọn một địa chỉ tải:"
    for sourceUrl do printf '  %s\n' "$sourceUrl"; done
    printf '%s\n' "Toonflow: Sau khi sao chép sang máy này, chạy lệnh dưới đây để đưa vào bộ nhớ đệm rồi cài lại gói Toonflow:" \
      "  sudo install -D -m 600 <tệp đã tải ${archiveMember%%/*}.zip> $archivePath"
  } >&2
  fail 'Tải runtime thất bại. Hãy kiểm tra mạng rồi cài lại gói Toonflow.'
fi

if [ "$prepareOnly" -eq 1 ]; then
  runtimeTemporary=$(mktemp "$cacheDirectory/.bun.XXXXXXXX")
else
  runtimeTemporary=$(mktemp "$targetDirectory/.bun.XXXXXXXX")
fi
# ACT: 只流式读取固定成员，不展开 ZIP 路径；先校验归档，再校验可执行文件。
unzip -p "$archivePath" "$archiveMember" > "$runtimeTemporary" || fail 'Giải nén runtime thất bại.'
verifyFile "$runtimeTemporary" "$executableSize" "$executableSha256" || fail 'Kích thước hoặc SHA-256 của runtime không qua kiểm tra.'
if [ "$prepareOnly" -eq 1 ]; then
  printf '%s\n' "Toonflow：Bun $runtimeVersion: bộ nhớ đệm cài đặt đã sẵn sàng và qua kiểm tra toàn vẹn."
  exit 0
fi
chmod 755 "$runtimeTemporary"
mv -fT -- "$runtimeTemporary" "$targetPath"
runtimeTemporary=
printf '%s\n' "Toonflow：Bun $runtimeVersion: đã cài và qua kiểm tra toàn vẹn."
