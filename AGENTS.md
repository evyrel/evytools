# evytools

- keep the product name lowercase. use concise lowercase english commit subjects. preserve published history and work on feature branches.
- follow the composition of https://github.com/alienator88/Pearcleaner while retaining the app's own dark silver icon, imagery and voice. use a centered intro, compact language and release links, a concise description of the interface. check light and dark backgrounds.
- keep one bilingual readme.md with english and russian instructions for installation, requirements, use, limitations, building, author and license. update changelog.md and release notes with verified changes. avoid slogans, decorative badges, attribution footers and unverified claims.
- keep the vector icon in docs/assets/branding. keep screenshots, demonstrations and other hardware captures local and outside Git. do not publish them in documentation, release assets or commits.
- use only ASCII hyphen-minus for dashes. exclude U+2013, U+2014 and U+2015 from authored text, UI strings, commits and repository metadata. preserve mandatory licenses, external quotations, dependencies and significant syntax.
- after cloning, run git config --local core.hooksPath .githooks. check staged content with node scripts/typography.mjs and run node scripts/check.mjs, bash scripts/audit.sh, the builds and tests in readme.md. verify public links manually. check both languages after any interface change.
- keep build products, caches, tools and local data on the data volume. source scripts/env.sh from workspace. never commit user configuration, hardware identifiers, diagnostics, backups or secrets. keep the boot volume and firmware read-only.
- publish only tested versions to evyrel/evytools, verify the remote commit, CI and downloaded release checksums. mark preview builds as prereleases.
