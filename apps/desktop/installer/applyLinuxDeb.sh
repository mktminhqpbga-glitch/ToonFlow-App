#!/bin/sh
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin
export PATH
umask 077

fail() { printf '%s\n' "Toonflow: $*" >&2; exit 1; }
[ "$(id -u)" = 0 ] && [ "$#" = 3 ] || fail 'Cần quyền hệ thống để cài bản cập nhật.'
version=$1
size=$2
sha256=$3
printf '%s\n' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || fail 'Phiên bản không hợp lệ.'
case "$size" in ''|*[!0-9]*) fail 'Kích thước không hợp lệ.' ;; esac
[ "$size" -gt 0 ] && [ "$size" -le 536870912 ] || fail 'Kích thước không hợp lệ.'
case "$sha256" in *[!a-f0-9]*) fail 'SHA-256 không hợp lệ.' ;; esac
[ "${#sha256}" = 64 ] || fail 'SHA-256 không hợp lệ.'

# 不让 apt 重新打开用户可修改的文件。授权后只安装 root 独占副本，校验与安装使用同一份字节。
directory=$(mktemp -d /var/tmp/toonflowDeb.XXXXXXXX)
package=$directory/toonflow.deb
trap 'rm -f -- "$package"; rmdir -- "$directory"' EXIT
trap 'exit 1' HUP INT TERM
head -c "$((size + 1))" > "$package"
[ "$(wc -c < "$package")" -eq "$size" ] && [ "$(sha256sum "$package" | cut -d ' ' -f 1)" = "$sha256" ] || fail 'Kiểm tra gói cài đặt đã tải thất bại.'
[ "$(dpkg-deb -f "$package" Package)" = toonflow ] &&
  [ "$(dpkg-deb -f "$package" Architecture)" = "$(dpkg --print-architecture)" ] &&
  [ "$(dpkg-deb -f "$package" Version)" = "$version" ] || fail 'Tên, kiến trúc hoặc phiên bản gói cài đặt không khớp.'
installed=$(dpkg-query -W -f='${Version}' toonflow)
dpkg --compare-versions "$version" ge "$installed" || fail 'Không thể hạ phiên bản Toonflow đã cài.'
DEBIAN_FRONTEND=noninteractive apt-get -y --no-remove --reinstall install "$package"
