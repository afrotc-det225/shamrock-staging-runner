# SHAMROCK release runner

The [application](https://github.com/afrotc-det225/shamrock) owns the website and its pull requests. This repository isolates the Cloudflare publication credential. The historical environment name is `staging-website`. It is restricted to this repository's main branch and targets the production website.

## Release the checked main commit

The [main workflow](.github/workflows/main.yml) checks the application main branch every ten minutes on GitHub's schedule. A maintainer can start the same workflow after application checks pass. There is no custom branch or revision input.

1. A trusted publisher checks branch protection, the merged PR, the exact post-merge build and the current live version.
2. A separate runner builds without the production environment. Its short-lived artifact contains only the Worker, public assets and a digest manifest.
3. The pinned publisher rechecks the main commit before each traffic change. It verifies the candidate at zero default traffic, switches traffic, checks both public sites and emits a verified receipt. The application repository records the tag and GitHub Release.

Use a pull request here to update `PUBLISHER` to a reviewed full SHA from the application. Never execute a candidate's scripts with the production token. See [release and recovery](https://github.com/afrotc-det225/shamrock/blob/main/docs/runbooks/WEBSITE_RELEASES.md).

The older proposal workflow is separate from this release path. Proposal branches cannot deploy directly. Keep the production environment restricted to main and grant no secrets to pull request checks.
