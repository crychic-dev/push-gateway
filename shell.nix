{
  pkgs ? import <nixpkgs> { },
}:
pkgs.mkShellNoCC {
  packages = [
    pkgs.nodejs
    pkgs.wrangler
  ];
  # npm's workerd is linked for FHS distributions; nixpkgs' wrangler ships a patched one.
  MINIFLARE_WORKERD_PATH = "${pkgs.wrangler}/lib/node_modules/.pnpm/node_modules/@cloudflare/workerd-linux-64/bin/workerd";
}
