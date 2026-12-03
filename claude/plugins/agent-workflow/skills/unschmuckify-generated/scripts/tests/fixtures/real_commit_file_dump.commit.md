feat(linux): workstation provisioner + real apps_linux + Aptfile gaps

Flesh out the Linux dev-workstation path so a fresh Ubuntu box gets the full
toolchain without the macOS Brewfile:

- xtra/linux/workstation.sh: idempotent, state-marked provisioner for the gaps
  newcomp.sh/Aptfile miss - New Wave CLI (eza/atuin/starship + apt set),
  tmux+zellij, Node via fnm, Docker (official repo), Podman, gh, Flutter +
  Android SDK (KVM emulator), code-server, Tailscale. Runs without 1Password.
- profile/apps_linux.sh: rewritten for real Linux PATH + interactive inits;
  macOS app-launcher cruft removed.
- xtra/Aptfile: add zsh/tmux + New Wave apt packages; defer Docker to workstation.sh.

Signed-off-by: A Developer <dev@example.com>
