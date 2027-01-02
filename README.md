# Réservation depuis le site

The `website-booking` plugin of [GuestFlow](https://github.com/adn-dev-adrien/guestFlow). It does not run on its own: GuestFlow lays
`server/` and `manifest.json` in `server/src/plugins/website-booking/`, and `client/` in `client/src/plugins/website-booking/`.

## Work on it

```
npm test                                                       # this repository alone, in the core of the latest GuestFlow release
```

`npm test` needs no GuestFlow checkout; run it before a pull request is merged. For a core not released yet, from a checkout of GuestFlow:
`npm run plugin:test -- <this clone>`.

From a checkout of GuestFlow, with this repository cloned beside it:

```
node scripts/fetch-plugins.mjs --local website-booking=<this clone>        # try the clone in GuestFlow
node scripts/publish-plugin.mjs prepare website-booking --repo <this clone>  # apply versions.d/ to manifest.json
node scripts/publish-plugin.mjs check website-booking --repo <this clone>    # test it in the released GuestFlow and in this one
node scripts/publish-plugin.mjs publish website-booking --repo <this clone> --key <file>
```

Edit this clone, not the laid copy. A change comes with a note `versions.d/website-booking--<added|changed|fixed|removed>--<slug>.md`: French
bullets, shown to the operator when they update. The version is set by `prepare`, never by hand.

Specs: [specs/INDEX.md](specs/INDEX.md). A change that moves a behaviour updates its spec here, in the same pull request.

Specification: `specs/plugins/plugin-repositories.md` in GuestFlow. The history before the first commit is there too.

Licence: source available, all rights reserved ([LICENSE](LICENSE)).
