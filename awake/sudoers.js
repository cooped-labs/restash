'use strict';

// The whole root surface of Awake: two pmset invocations, nothing else.
// Any program running as this user can use the rule. Callers must say so
// before they ask for a password.

const USER_RE = /^[A-Za-z0-9._-]{1,32}$/;
const SUDOERS_PATH = '/etc/sudoers.d/restash-awake';

function renderSudoers(username) {
  if (!USER_RE.test(String(username || ''))) {
    throw new Error('Refusing to write a sudoers rule for this username.');
  }
  return [
    '# Restash Awake. This user may run only these two commands as root, without a password.',
    `${username} ALL=(root) NOPASSWD: /usr/bin/pmset -a disablesleep 1`,
    `${username} ALL=(root) NOPASSWD: /usr/bin/pmset -a disablesleep 0`,
    '',
  ].join('\n');
}

const INSTALL_SH = `#!/bin/bash
set -euo pipefail
src="$1"
dest="${SUDOERS_PATH}"
/usr/sbin/visudo -cf "$src"
/usr/bin/install -m 0440 -o root -g wheel "$src" "$dest"
`;

const REMOVE_SH = `#!/bin/bash
set -euo pipefail
rm -f "${SUDOERS_PATH}"
`;

module.exports = {
  USER_RE,
  SUDOERS_PATH,
  renderSudoers,
  INSTALL_SH,
  REMOVE_SH,
};
