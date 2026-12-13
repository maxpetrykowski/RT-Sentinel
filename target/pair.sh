#!/bin/sh
# Use sh pair.sh in a fresh private directory on the dedicated guest.
set -eu
umask 077
fingerprint() {
    line=$(openssl x509 -in "$1" -noout -fingerprint -sha256) || exit 3
    printf '%s\n' "${line#*=}" | tr -d ':'
}
case "${1-}" in
init)
    for item in client.key client.pem link.cnf; do
        if [ -e "$item" ] || [ -L "$item" ]; then
            echo "Existing identity. Choose a fresh private directory." >&2
            exit 2
        fi
    done
    printf '[req]\ndistinguished_name=dn\n[dn]\n' > link.cnf
    openssl req -config link.cnf -new -x509 -nodes -newkey ec -pkeyopt ec_paramgen_curve:P-256 -subj /CN=rt-vm -days 1 -keyout client.key -out client.pem
    echo "Enter this guest fingerprint on Windows"
    fingerprint client.pem
    ;;
check)
    echo "Guest"
    fingerprint client.pem
    echo "Receiver"
    fingerprint receiver.pem
    ;;
send)
    # Use a literal host-only address, never DNS or a wildcard.
    [ "$#" -eq 4 ] || exit 2
    expected=$2
    host=$3
    port=$4
    suffix=${host#192.168.56.}
    case "$suffix" in ''|0*|*[!0-9]*) exit 2;; esac
    [ "$host" = "192.168.56.$suffix" ] && [ "${#suffix}" -le 3 ] && [ "$suffix" -le 254 ] || exit 2
    case "$port" in *[!0-9]*) exit 2;; esac
    [ "${#port}" -eq 5 ] && [ "$port" -ge 49152 ] && [ "$port" -le 65535 ] || exit 2
    # The trust file must contain exactly one canonical PEM. A fingerprint of
    # only the first certificate would not detect a second trust anchor.
    pem=$(openssl x509 -in receiver.pem -outform PEM) || exit 3
    [ "$(cat receiver.pem)" = "$pem" ] || {
        echo "Expected a single canonical receiver certificate." >&2
        exit 3
    }
    [ "${#expected}" -eq 64 ] && [ "$expected" = "$(fingerprint receiver.pem)" ] || {
        echo "Receiver fingerprint mismatch. Stop and verify both endpoints." >&2
        exit 3
    }
    exec openssl s_client -quiet -no_ign_eof -nocommands -tls1_3 -connect "$host:$port" -verify_return_error -verify_hostname sentinel.invalid -CAfile receiver.pem -no-CApath -no-CAstore -cert client.pem -key client.key > /dev/null
    ;;
*) echo "Use init, check, or send RECEIVER_SHA256 HOST PORT." >&2; exit 2;;
esac
