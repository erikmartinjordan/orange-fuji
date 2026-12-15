# Changelog

## [1.20.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.19.0...v1.20.0) (2026-12-15)


### ✨ Features

* **hero:** remove scrolling marquee from landing ([17afecf](https://github.com/erikmartinjordan/orange-fuji/commit/17afecfafdfacfcc8fb0e45275607675e4f41b24))
* **recording:** add configurable mouse cursor ([0d16edf](https://github.com/erikmartinjordan/orange-fuji/commit/0d16edfc40f4b21f4bbfd34fabe44d6453b36204))


### 🐛 Fixes

* **ui:** prevent persistent page zoom from enlarging the app ([4109f3f](https://github.com/erikmartinjordan/orange-fuji/commit/4109f3fc31ace880fd2d98234deb4dfa1bbcf1dc))
* **ui:** prevent persistent page zoom from enlarging the app ([4b86996](https://github.com/erikmartinjordan/orange-fuji/commit/4b8699614ecee9761398c676a3dc793ddc33a84a))

## [1.19.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.18.1...v1.19.0) (2026-11-26)


### ✨ Features

* **hero:** add mascot rampage and carrot easter egg ([3c3bb49](https://github.com/erikmartinjordan/orange-fuji/commit/3c3bb49cec4f7668785fe7dfd377f5031c5df879))


### 🐛 Fixes

* **recording:** keep autozoom on the canvas pipeline ([f85ae37](https://github.com/erikmartinjordan/orange-fuji/commit/f85ae37d74d9e4fdce7bb62814f91c743bb0890d))

## [1.18.1](https://github.com/erikmartinjordan/orange-fuji/compare/v1.18.0...v1.18.1) (2026-11-12)


### 🐛 Fixes

* **recording:** skip native recorder on macOS below 12.3 ([950b1ed](https://github.com/erikmartinjordan/orange-fuji/commit/950b1edb73ab965782d321f1616a99342a4f032d))


### 👷 CI

* **mac:** allow building only the legacy macOS DMG ([71331de](https://github.com/erikmartinjordan/orange-fuji/commit/71331deda2fcbf497fb6028b18193fc21d1aa0a0))

## [1.18.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.17.0...v1.18.0) (2026-11-11)


### ✨ Features

* **menu:** polish recent captures thumbnails and metadata ([334d676](https://github.com/erikmartinjordan/orange-fuji/commit/334d676f0439c3df8a987490aa2717a39cea544c))

## [1.17.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.16.1...v1.17.0) (2026-11-10)


### ✨ Features

* **menu:** add recent captures history ([c42af6a](https://github.com/erikmartinjordan/orange-fuji/commit/c42af6a2d66cfac02a3583573a06f06cf6b3be65))

## [1.16.1](https://github.com/erikmartinjordan/orange-fuji/compare/v1.16.0...v1.16.1) (2026-11-08)


### 🐛 Fixes

* **capture:** prevent macOS Space switches during capture and recording ([ea4de08](https://github.com/erikmartinjordan/orange-fuji/commit/ea4de08a4974d92b56443b2a3361a6b12b24a03e))


### 👷 CI

* prefetch ffmpeg binaries through the GitHub API ([e352bb4](https://github.com/erikmartinjordan/orange-fuji/commit/e352bb48660c786d2ddae69c13bd4ebe26ddabdc))
* use mirror for electron-builder binaries ([af12f36](https://github.com/erikmartinjordan/orange-fuji/commit/af12f36ce4af107ac7445c2268748a1fdfc9c347))
* use npmmirror for Electron and ffmpeg downloads ([5f73885](https://github.com/erikmartinjordan/orange-fuji/commit/5f73885a46f89376ce3bebb6a8eff28a0e2505ac))

## [1.16.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.15.1...v1.16.0) (2026-11-08)


### ✨ Features

* **recording:** add video cropping to recording preview ([7817ae1](https://github.com/erikmartinjordan/orange-fuji/commit/7817ae15a1f50389f54b13239f9d730277cfe5dc))

## [1.15.1](https://github.com/erikmartinjordan/orange-fuji/compare/v1.15.0...v1.15.1) (2026-10-23)


### 🐛 Fixes

* **capture:** honor hide icons and copy recordings to clipboard ([b550ca9](https://github.com/erikmartinjordan/orange-fuji/commit/b550ca98d1d80044a53bec148fc6af24bd93477e))

## [1.15.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.14.0...v1.15.0) (2026-10-20)


### ✨ Features

* **editor:** add paper-style highlighter tool ([415909c](https://github.com/erikmartinjordan/orange-fuji/commit/415909c1d92ad3e7845328ed42db0ab0f6f760a3))
* **web:** new vector mascot with blink, squeeze-o face and chart tooltips ([85d90b9](https://github.com/erikmartinjordan/orange-fuji/commit/85d90b9f020481ced96258509a52e3fb4e8f5241))
* **web:** redesign /open metrics page in a Yaak-style layout ([9ff2a00](https://github.com/erikmartinjordan/orange-fuji/commit/9ff2a007f98b7b015dbb5630b04bb9ffb89d29ff))


### 🐛 Fixes

* **web:** prevent horizontal overflow breaking mobile symmetry ([d061010](https://github.com/erikmartinjordan/orange-fuji/commit/d061010bcc076605766e492c4a86a49822ffb151))

## [1.14.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.13.0...v1.14.0) (2026-10-17)


### ✨ Features

* **mcp:** local API bridge and MCP server ([744999c](https://github.com/erikmartinjordan/orange-fuji/commit/744999cb5bb925341fb07e6750ec8cfe900f354a))
* **web:** add squeeze-the-orange juice game to landing page ([f6d4612](https://github.com/erikmartinjordan/orange-fuji/commit/f6d4612cd737555cc8c18c2395be402542defacb))


### 🐛 Fixes

* **metrics:** avoid stale active-user counts with cache busting and auto-refresh ([b6c9058](https://github.com/erikmartinjordan/orange-fuji/commit/b6c905807a11f8cdec036edb91c45ca96149dc95))
* **web:** align metric cards and drop .html from internal links ([fa45913](https://github.com/erikmartinjordan/orange-fuji/commit/fa459137d81c8798802216167a66c4b7a96788a7))

## [1.13.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.12.2...v1.13.0) (2026-10-07)


### ✨ Features

* **metrics:** public metrics page and anonymous active-user telemetry ([376f960](https://github.com/erikmartinjordan/orange-fuji/commit/376f96037a6a417129782197ed86e3a038e3e27a))


### 🐛 Fixes

* **supabase:** correct metrics_active_snapshot alias in scalar subqueries ([57b346d](https://github.com/erikmartinjordan/orange-fuji/commit/57b346d1553fa23fabbd9c52981e18869adf9c82))

## [1.12.2](https://github.com/erikmartinjordan/orange-fuji/compare/v1.12.1...v1.12.2) (2026-09-29)


### 🐛 Fixes

* **capture:** stop killing Finder on fullscreen to avoid Space switches ([7f3448f](https://github.com/erikmartinjordan/orange-fuji/commit/7f3448f8b34e3dfc288de6f69ecab828403b357c))

## [1.12.1](https://github.com/erikmartinjordan/orange-fuji/compare/v1.12.0...v1.12.1) (2026-09-01)


### 🐛 Fixes

* **license:** correct devices count display from cached 2/2 to 1/2 ([ededfaf](https://github.com/erikmartinjordan/orange-fuji/commit/ededfafaa6effb24227cd4127c1740e490912691))

## [1.12.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.11.0...v1.12.0) (2026-08-31)


### ✨ Features

* **about:** success check with coin collect sound on download completed ([6f07b76](https://github.com/erikmartinjordan/orange-fuji/commit/6f07b7647fb51b3cb86a94b6c44dc20bab5dd3ab))
* **preferences:** add tabs sliding pill from transitions.dev ([a732944](https://github.com/erikmartinjordan/orange-fuji/commit/a7329444e662e9796751f3d4ea3f4604c7473237))
* **preferences:** Inter font, isolated odometer hover and toggle bounce ([e0331e2](https://github.com/erikmartinjordan/orange-fuji/commit/e0331e2d11419370ff13a79bc2f58d4c857d5f23))
* **settings:** About-inspired redesign with polished General window ([0af8b6b](https://github.com/erikmartinjordan/orange-fuji/commit/0af8b6b4be58c0287813fdc438323dbce4dafd04))


### 🐛 Fixes

* **about:** remove auto-open and infinite download loop ([a732944](https://github.com/erikmartinjordan/orange-fuji/commit/a7329444e662e9796751f3d4ea3f4604c7473237))
* **settings:** finger cursor on interactive elements and symbol-only odometer hover ([5c9be1a](https://github.com/erikmartinjordan/orange-fuji/commit/5c9be1a325b128fe8b1ed5d36d270d96d1d1dff4))

## [1.11.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.10.0...v1.11.0) (2026-08-31)


### ✨ Features

* **about:** orange segmented pill download progress with mono stats ([070431f](https://github.com/erikmartinjordan/orange-fuji/commit/070431f8ad8beccaec873f3a90e288fc20015e81))
* **toast:** make screenshot preview draggable to Desktop ([f114482](https://github.com/erikmartinjordan/orange-fuji/commit/f114482687467cb412adc7f42f0054a25965187f))


### 📝 Documentation

* unify platform description to macOS, Windows and Linux ([b5d72f0](https://github.com/erikmartinjordan/orange-fuji/commit/b5d72f0ac611f73c918a291ae25972fb998f2c80))

## [1.10.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.9.0...v1.10.0) (2026-08-27)


### ✨ Features

* **capture:** keep source window focused after capture ([15c4c98](https://github.com/erikmartinjordan/orange-fuji/commit/15c4c98779a99fc39196bbb3a544501e5469ac20))
* **onboarding:** blocking first-run flow with live monitoring ([898f526](https://github.com/erikmartinjordan/orange-fuji/commit/898f526e08f0575b9ca28234c8cf68cc209c48a7))
* **onboarding:** clean first run - no native prompt at boot, two-button entry ([fb360a7](https://github.com/erikmartinjordan/orange-fuji/commit/fb360a7318512aa6fa08e55c374b84a2e0f656d7))
* **onboarding:** drop checking screen, add direct Open System Settings ([2056a43](https://github.com/erikmartinjordan/orange-fuji/commit/2056a43e1b25a0c91a5881b502c905fc4e0607da))
* **onboarding:** macOS Settings mockup with animated green toggle ([93c4b2e](https://github.com/erikmartinjordan/orange-fuji/commit/93c4b2e15ef684e7f3c7b8ceaf5b7b27f891263b))
* **onboarding:** real Settings icons + fix Privacy cut ([8d2fdcb](https://github.com/erikmartinjordan/orange-fuji/commit/8d2fdcb09d8b96c560c2b3c3be694b95e3c0b2a2))
* **onboarding:** single-button flow + Settings mockup with sidebar ([680b711](https://github.com/erikmartinjordan/orange-fuji/commit/680b711fa8aee3746b9c1cd2381ba1cd4b322312))
* **onboarding:** Tahoe fidelity - hand, toggle, no double prompt ([1c21fdc](https://github.com/erikmartinjordan/orange-fuji/commit/1c21fdc754bcf1569bcde132360b53b02b3ced7a))
* **preferences:** default pill auto-hide to 3s on fresh installs ([51d2646](https://github.com/erikmartinjordan/orange-fuji/commit/51d2646d500efb22751bbe48e9854442ee8d50d7))
* **settings:** Tahoe blue mini toggle 36x16 for Orange Fuji ([81619bb](https://github.com/erikmartinjordan/orange-fuji/commit/81619bb9871e2ffa6f9b76f0653b639c26ce6cf6))
* **settings:** Tahoe capsule toggles in orange for Settings ([9a5a8ee](https://github.com/erikmartinjordan/orange-fuji/commit/9a5a8ee7bcd204e5570c73dec24727c3005cee62))


### 🐛 Fixes

* **capture:** keep editor on current Space after region capture ([27c1896](https://github.com/erikmartinjordan/orange-fuji/commit/27c1896bcda989825d01a9d6787b16de9a5b6b32))
* **capture:** keep focus on source app after capture ([504f65a](https://github.com/erikmartinjordan/orange-fuji/commit/504f65a2642c59cca944bc099cbacd32f353e46a))
* **capture:** never hide windows on macOS - contentProtection only ([4d730fd](https://github.com/erikmartinjordan/orange-fuji/commit/4d730fd40f1b344fa9c482f27c74cd083827f719))
* **capture:** region never kills Finder - eliminates Desktop→OpenCode Space switch ([30dd57e](https://github.com/erikmartinjordan/orange-fuji/commit/30dd57e27563482b42b4cbd2d721a3703eb2b02c))
* **capture:** stop stealing app focus during capture flows ([e5c8c1d](https://github.com/erikmartinjordan/orange-fuji/commit/e5c8c1dd2dfe030a89cc4a38498898bdccbe3df8))
* **onboarding:** boot gate trusts real capture probe after restart ([1bc6451](https://github.com/erikmartinjordan/orange-fuji/commit/1bc6451ae1bed73af65c0eeed803f2ad40747679))
* **onboarding:** faithful Tahoe hand for Privacy & fit toggle row ([bf05b08](https://github.com/erikmartinjordan/orange-fuji/commit/bf05b0822dc4f4f1c1ad4544224db49547bcdd65))
* **onboarding:** keep Settings toggles orange, onboarding mock blue ([2b960f3](https://github.com/erikmartinjordan/orange-fuji/commit/2b960f32cb5bc73230c104321d8ed4b2af5c2d20))
* **onboarding:** make Quit and Reopen actually restart and show Restart Now ([1764b13](https://github.com/erikmartinjordan/orange-fuji/commit/1764b134aaa271e745896dce84c5fc289f690fd8))
* **onboarding:** never fire native prompt at launch ([0d1a899](https://github.com/erikmartinjordan/orange-fuji/commit/0d1a8996cef007765de72e53b1b9a876f7650cac))
* **onboarding:** proper palm glyph for Privacy (Material back_hand) ([b604705](https://github.com/erikmartinjordan/orange-fuji/commit/b60470588f3471653e1d6eee6adc05d1b0b393a6))
* **onboarding:** retry capture probe after grant to avoid bounce ([65771e8](https://github.com/erikmartinjordan/orange-fuji/commit/65771e89d2cf02eae5a17f8a2783eea068a469df))
* **onboarding:** smaller Tahoe toggle 44x20 keeps Orange Fuji single line ([d358c5c](https://github.com/erikmartinjordan/orange-fuji/commit/d358c5c011a4e1efa016f2a3680c00a0a5a168d5))
* **onboarding:** stable, non-focus-stealing flow ([1abecab](https://github.com/erikmartinjordan/orange-fuji/commit/1abecabfd238dde4532c5e6a721ac4f5ee7ed204))
* **onboarding:** Tahoe hand icon + no-wrap toggle row ([9705f55](https://github.com/erikmartinjordan/orange-fuji/commit/9705f55bc666196b8993274adc13f3f94ff694a2))
* **onboarding:** Tahoe mini toggle 36x16 blue [#3974](https://github.com/erikmartinjordan/orange-fuji/issues/3974)e0 with blue halo ([6d3d858](https://github.com/erikmartinjordan/orange-fuji/commit/6d3d85842b1b7a6da6a9f82187aab48c08721150))
* **onboarding:** white hand on blue for Privacy (Tahoe) + fit ([2fa2237](https://github.com/erikmartinjordan/orange-fuji/commit/2fa2237bba517f44359b9eb7f7765bf938c4ce26))

## [1.9.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.8.0...v1.9.0) (2026-08-25)


### ✨ Features

* **onboarding:** friendly Screen Recording permissions with single native prompt ([bfa2ad4](https://github.com/erikmartinjordan/orange-fuji/commit/bfa2ad4b2070655c1f46913c7f7366c66ee90eb7))


### 🐛 Fixes

* **tests:** restore capturer probe trust for stale TCC ([f1c505a](https://github.com/erikmartinjordan/orange-fuji/commit/f1c505a5eb05e1434f3660936b0ade9d816aa44c))

## [1.8.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.7.2...v1.8.0) (2026-08-23)


### ✨ Features

* **mac:** native ScreenCaptureKit recorder for full-Retina region capture ([8cd088e](https://github.com/erikmartinjordan/orange-fuji/commit/8cd088edb923cfeadf2f214b0b4099171516fe15))


### 🐛 Fixes

* **mac:** mark bundled helper as multi-arch so universal build merges cleanly ([4b13253](https://github.com/erikmartinjordan/orange-fuji/commit/4b13253ee1bd350ce76e233456a0c0dae77c7968))

## [1.7.2](https://github.com/erikmartinjordan/orange-fuji/compare/v1.7.1...v1.7.2) (2026-08-04)


### 🐛 Fixes

* allow retrying a failed update from the About window instead of getting stuck ([6f58201](https://github.com/erikmartinjordan/orange-fuji/commit/6f5820127877ff5562513388ce9c91e3c83a5033))
* order workflow metadata collection to match regression test ([779e942](https://github.com/erikmartinjordan/orange-fuji/commit/779e942e002c81df707ef2560deac2c43a966bf5))
* skip notarization for unsigned pull-request builds ([9536d04](https://github.com/erikmartinjordan/orange-fuji/commit/9536d04c85cfd4764a02b44ad06d73651e3bd5de))
* surface updater error detail and keep merged latest-mac.yml intact in release workflow ([37209f6](https://github.com/erikmartinjordan/orange-fuji/commit/37209f61dcb5594508c4ae381e6c3c366ee9d679))


### 👷 CI

* build and publish Linux AppImage, run tests; fix site platform claims ([030321b](https://github.com/erikmartinjordan/orange-fuji/commit/030321b73dbe8d5c2d322f46702c309a0dfab89f))

## [1.7.1](https://github.com/erikmartinjordan/orange-fuji/compare/v1.7.0...v1.7.1) (2026-07-30)


### 🐛 Fixes

* merge legacy artifacts into latest-mac.yml so all architectures can update ([8587527](https://github.com/erikmartinjordan/orange-fuji/commit/85875277f7b098ae8a437013266b938668335e03))

## [1.7.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.6.0...v1.7.0) (2026-07-29)


### ✨ Features

* buttery-smooth high-quality screen recording with spring-smoothed cursor ([7fca3bd](https://github.com/erikmartinjordan/orange-fuji/commit/7fca3bd9a15415d848d9c55bf06b20f719070481))
* redesign landing page with cinematic 'Sunrise over Fuji' theme ([1244a6f](https://github.com/erikmartinjordan/orange-fuji/commit/1244a6fab8bf2cd979675b42ac185cf80171f53d))


### 🐛 Fixes

* tray Quit now works on first click instead of requiring two ([178e1e5](https://github.com/erikmartinjordan/orange-fuji/commit/178e1e53b79b14d8ef14dbbf1844c49e941fe763))

## [1.6.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.5.3...v1.6.0) (2026-07-10)


### ✨ Features

* add screenshot slideshow to landing page ([1ae4617](https://github.com/erikmartinjordan/orange-fuji/commit/1ae4617e7e51b99d084045288c5d656fbff42b85))
* add separate paywall window for expired trial ([3e4e73e](https://github.com/erikmartinjordan/orange-fuji/commit/3e4e73e1c93c95bd10fe15c7769d482fc3631bb2))
* deploy edge functions with licenseId/activatedAt/activeDevices, en-US dates, match deactivate button to other fields ([f7492fd](https://github.com/erikmartinjordan/orange-fuji/commit/f7492fd20633fc6836cd2c8d36aced6c748dfb0d))
* redesing license section in preferences tab ([f9e4675](https://github.com/erikmartinjordan/orange-fuji/commit/f9e4675cd3a569432295053fb544dc560d9511a7))
* show license details table in preferences active state ([35e1b0f](https://github.com/erikmartinjordan/orange-fuji/commit/35e1b0fe57d8a89172cbbb0e9bee6ff41919439f))
* store license metadata and add deactivate API ([8516c4e](https://github.com/erikmartinjordan/orange-fuji/commit/8516c4eea63476f9d9fc6737a42b1f32ddf0b466))


### 🐛 Fixes

* dont show purchase banner after deactivation, wait until user action ([2a71bd5](https://github.com/erikmartinjordan/orange-fuji/commit/2a71bd52ca7282d6d8d0199c6c79b2c030347254))
* prevent capture focus jumps ([a3c6777](https://github.com/erikmartinjordan/orange-fuji/commit/a3c6777385da4d852fea5a116f53ef7d2fd0391c))
* Pulse effect while recording ([7fcf89e](https://github.com/erikmartinjordan/orange-fuji/commit/7fcf89ee27685746a3abd5c4d60248551c071620))
* stabilize recording window lifecycle ([949dad4](https://github.com/erikmartinjordan/orange-fuji/commit/949dad4eabba125ad5cb08e4f0578a3e16c92817))
* tray menu buttons not working when main window is closed ([2da90c0](https://github.com/erikmartinjordan/orange-fuji/commit/2da90c0ca467307d863e253150903032610a508f))
* update license window ID assertions in tests ([017772c](https://github.com/erikmartinjordan/orange-fuji/commit/017772c99d95f86f2de86ab91e29ac9a8f0dc728))
* Video selection on retina displays ([2d0d287](https://github.com/erikmartinjordan/orange-fuji/commit/2d0d28757acc4c26baa889003d98d5e0e2daf1d6))


### 📝 Documentation

* explain macos notarization secrets ([eb58798](https://github.com/erikmartinjordan/orange-fuji/commit/eb5879814506081e9429d49f1ad82ad8eabdf10d))


### ♻️ Refactoring

* replace inline license dialog with separate paywall window ([92a03b3](https://github.com/erikmartinjordan/orange-fuji/commit/92a03b31cc4295ffa04ea87724e19abf2815ff8d))


### 👷 CI

* notarize macos builds ([3ba1eb5](https://github.com/erikmartinjordan/orange-fuji/commit/3ba1eb5e6bb3f28f2fdbfc656f78ba5d13759b00))
* notarize macOS builds ([aaba038](https://github.com/erikmartinjordan/orange-fuji/commit/aaba0386462814357fa276167d2a19ee0602f0df))

## [1.5.3](https://github.com/erikmartinjordan/orange-fuji/compare/v1.5.2...v1.5.3) (2026-06-06)


### 🐛 Fixes

* Autoupdates and blockmap assets ([995a1cb](https://github.com/erikmartinjordan/orange-fuji/commit/995a1cb4598fe13039a684752e97d738314e7dd9))
* Signature while no notarization ([980f340](https://github.com/erikmartinjordan/orange-fuji/commit/980f3402797a4f6cd31d3f51bccf53dc5e32a4da))
* window moving around ([ba7c53d](https://github.com/erikmartinjordan/orange-fuji/commit/ba7c53d72300b9db3733f53cfe962dea20dff805))

## [1.5.2](https://github.com/erikmartinjordan/orange-fuji/compare/v1.5.1...v1.5.2) (2026-06-06)


### 🐛 Fixes

* Autoupdates ([347328f](https://github.com/erikmartinjordan/orange-fuji/commit/347328fbb8261672bf96c30ec17de271c09f7b8f))

## [1.5.1](https://github.com/erikmartinjordan/orange-fuji/compare/v1.5.0...v1.5.1) (2026-06-05)


### 🐛 Fixes

* Moving tab on cmd + shift + s ([789e873](https://github.com/erikmartinjordan/orange-fuji/commit/789e8736103d9e3796b8fa7cb232a16d0675cc4a))
* Permissions issues on install in macOS ([3e9fd83](https://github.com/erikmartinjordan/orange-fuji/commit/3e9fd8327b334c1b68ea42db58ce424c86041fde))

## [1.5.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.4.0...v1.5.0) (2026-06-05)


### ✨ Features

* add shortcuts for all options ([335874a](https://github.com/erikmartinjordan/orange-fuji/commit/335874ae9a71d5e578065d57cc5d84ae9398f57d))
* pixelate sensitive info ([8c0cc7e](https://github.com/erikmartinjordan/orange-fuji/commit/8c0cc7ed89b71dd63a8f477a7612eb7e4be28724))


### 🐛 Fixes

* Avoid block installation in macOS ([182d510](https://github.com/erikmartinjordan/orange-fuji/commit/182d5106357e259c03dcffd6dfc101bb96dc34ca))
* Bug that didn't hide pillbar on window capture ([59b8043](https://github.com/erikmartinjordan/orange-fuji/commit/59b8043bab48e1aa2e7c027ab8199d79c3f23d3b))
* check last updates ([1a4fd41](https://github.com/erikmartinjordan/orange-fuji/commit/1a4fd41499ad08b05873988865c4676741946079))
* Download installer depending on OS ([04be852](https://github.com/erikmartinjordan/orange-fuji/commit/04be852b5016fb863283aab0ca7e1b05878e81fd))
* Test OS before downloading the package ([26d11c3](https://github.com/erikmartinjordan/orange-fuji/commit/26d11c3459b2775225e5add7a27d23fd4d9e9263))

## [1.4.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.3.0...v1.4.0) (2026-06-05)


### ✨ Features

* Add text selector to the editor ([e25a711](https://github.com/erikmartinjordan/orange-fuji/commit/e25a711585ab2c61fda9ce0589ff18c3cd89d52e))
* Update version from the About page ([88536c6](https://github.com/erikmartinjordan/orange-fuji/commit/88536c6ead264473482c605f03c317d3a9b3f3e1))


### 🐛 Fixes

* Autocapture after editing mode ([fcdcca6](https://github.com/erikmartinjordan/orange-fuji/commit/fcdcca664a1f0098a2ab2cb98f6ab991faac8bb2))
* Improve tooltips ([b31142c](https://github.com/erikmartinjordan/orange-fuji/commit/b31142ceed39566111e576d9bf1507a7021ca38e))

## [1.3.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.2.1...v1.3.0) (2026-06-04)


### ✨ Features

* add capture region magnifier loupe ([857c285](https://github.com/erikmartinjordan/orange-fuji/commit/857c28597db710159d25ca2a381d32b7f3b31704))
* add capture region magnifier loupe ([f283dfa](https://github.com/erikmartinjordan/orange-fuji/commit/f283dfafa328e7be7ca4f3bcdbf11d6e2fb3d668))
* Set the delay to hide the pill ([cc589e3](https://github.com/erikmartinjordan/orange-fuji/commit/cc589e3d28c80cc8a2d72a94d93d5ab77e931bb9))


### 🐛 Fixes

* Menu structure ([a877513](https://github.com/erikmartinjordan/orange-fuji/commit/a877513fbc1bb3595a3a39b5aebe92ebd4291592))
* Only show frames when ready on video screen-recording ([c08f8e0](https://github.com/erikmartinjordan/orange-fuji/commit/c08f8e001fbf4b18b4be0914d979872ee36ec22c))
* Orange halo in some buttons ([cc095ea](https://github.com/erikmartinjordan/orange-fuji/commit/cc095ea4d9c6272948d002446a4c28469a367242))
* Preferences to autorecord and record video ([f3aae9b](https://github.com/erikmartinjordan/orange-fuji/commit/f3aae9b46b48050097bdd743f8614267ec5f0a59))
* Screen record not moving window to Desktop ([d31024b](https://github.com/erikmartinjordan/orange-fuji/commit/d31024b26960a7d3efe966120dfa0612e475e3c2))
* Separators in dark-mode ([973c3ff](https://github.com/erikmartinjordan/orange-fuji/commit/973c3ffc5b23bb3d0075451c30243ad2536437e7))
* Toast window now shows preview without broken image ([b98c6fa](https://github.com/erikmartinjordan/orange-fuji/commit/b98c6fa41fdb8516a780c641243679e540a33c33))
* use default cursor for region capture ([b9496cd](https://github.com/erikmartinjordan/orange-fuji/commit/b9496cde48e9777f97912e0bc271ee65e38040d4))

## [1.2.1](https://github.com/erikmartinjordan/orange-fuji/compare/v1.2.0...v1.2.1) (2026-06-03)


### 🐛 Fixes

* Activate license process ([904a62a](https://github.com/erikmartinjordan/orange-fuji/commit/904a62add65ca8ca1b1ae44f0e6f3854f95608fe))
* Delete toast notifications ([3575d37](https://github.com/erikmartinjordan/orange-fuji/commit/3575d37695b62bc3d62abb013a7f9ab5421c516b))
* Improved design of About and Preferences ([03c4bf4](https://github.com/erikmartinjordan/orange-fuji/commit/03c4bf4aba8c464b18b94504c7824e39606e255c))
* Landing shows always last release version ([a5fda04](https://github.com/erikmartinjordan/orange-fuji/commit/a5fda04d613f3beced86215aa1b074d6e5b80374))
* Orange halo and losing focus ([7da23b9](https://github.com/erikmartinjordan/orange-fuji/commit/7da23b92143c6c6400463b582365b1017b7190c6))
* Remove trial sentence from landing page ([07dcc2c](https://github.com/erikmartinjordan/orange-fuji/commit/07dcc2cd83de57ed39dc6f0243be2d4c3983dd15))
* Simplify tray menu ([8699b6d](https://github.com/erikmartinjordan/orange-fuji/commit/8699b6de08079470411a9a5ffe15fab9254d5299))

## [1.2.0](https://github.com/erikmartinjordan/orange-fuji/compare/v1.1.0...v1.2.0) (2026-06-02)


### ✨ Features

* Added filmstrip to video recording ([44c3423](https://github.com/erikmartinjordan/orange-fuji/commit/44c34234d7fb57907b46c16020f99ae8be916796))


### 🐛 Fixes

* Adjust video preview borders ([f7a6d8b](https://github.com/erikmartinjordan/orange-fuji/commit/f7a6d8b8f7fdf69e753cd4b9cd8178767c865150))
* Crosshair cursor on region capture ([61bdf87](https://github.com/erikmartinjordan/orange-fuji/commit/61bdf873a373b13ae16f7d3351d7a26a06046497))
* Dark mode theme ([4a33129](https://github.com/erikmartinjordan/orange-fuji/commit/4a33129eabca6a28e828a8a9bb03221861995fab))
* decouple capture preview toast ([4b86106](https://github.com/erikmartinjordan/orange-fuji/commit/4b861068bde83690cec2eb80b01b929ba29f11de))
* decouple capture preview toast and enforce macOS desktop icon hiding ([bdf3609](https://github.com/erikmartinjordan/orange-fuji/commit/bdf360977e4e0f249837cda3cf1dba4be0b65ee7))
* Icon hides on video recording ([3bcbf57](https://github.com/erikmartinjordan/orange-fuji/commit/3bcbf57fa62e80334774daa2cb11830f3ae1195d))
* Icons hidden when preferences are set to do it ([3f01a3e](https://github.com/erikmartinjordan/orange-fuji/commit/3f01a3efb08cca04edc60f7e7a17f43134257ce7))
* Notifications as native toast ([0c017a4](https://github.com/erikmartinjordan/orange-fuji/commit/0c017a4c3ecbb6e783027baf72e5eeec1b3e8d52))
* Now the main window is native, rather than faking it as MacOS native window ([ff2e5f0](https://github.com/erikmartinjordan/orange-fuji/commit/ff2e5f05af6980d95a6c58a7820cee52be2e609b))
* Preferences window in dark mode ([8191784](https://github.com/erikmartinjordan/orange-fuji/commit/819178424ac9734b4f1a290f332bc4b531d2511b))
* Rename landing page ([e1f9bb2](https://github.com/erikmartinjordan/orange-fuji/commit/e1f9bb2a015aebbfbabb08619995bc013a1cc04f))
* rename Pico to Orange Fuji ([4a781a2](https://github.com/erikmartinjordan/orange-fuji/commit/4a781a22127a967bee3afcf4dbd2c76f377d54bf))
* Simplify current controls on video screen recording ([1db7aeb](https://github.com/erikmartinjordan/orange-fuji/commit/1db7aeb074a7390a468df03d3292a3a4ec471a52))
* Toast on the side without shadow ([a0ed4e7](https://github.com/erikmartinjordan/orange-fuji/commit/a0ed4e7628867558153d65a4061ec1fae4bf7563))
* Video miniatures and improved general behavior on trimming ([f8e52a5](https://github.com/erikmartinjordan/orange-fuji/commit/f8e52a508b40cf97f175f34ede805e6ad4aed35c))

## [1.1.0](https://github.com/erikmartinjordan/pico/compare/v1.0.0...v1.1.0) (2026-05-29)


### ✨ Features

* add recording preview video tools ([853befd](https://github.com/erikmartinjordan/pico/commit/853befd0d61b1ad40f46c3c128d9bac59c1615dc))


### 🐛 Fixes

* refine recording preview layout ([9d86038](https://github.com/erikmartinjordan/pico/commit/9d86038bb047415a77624c61fce8021316c03054))
* remove the recording autozoom and delete trial ([a2a1b04](https://github.com/erikmartinjordan/pico/commit/a2a1b041be7eda155fe9acca66ce814e33d3a94d))
* removed buttons from edition mode ([99de179](https://github.com/erikmartinjordan/pico/commit/99de179efeaa5a57468ca393ff31eb7914821f73))
* scope editable tool selection to edition tools group ([1df4432](https://github.com/erikmartinjordan/pico/commit/1df44320d143d2b7f01706f4e445e5b6c64e2eff))
* show recording preview toolbar tools ([aabaaff](https://github.com/erikmartinjordan/pico/commit/aabaaff1586ccdfa36d8f2885fd50ed9625b6d0e))


### ♻️ Refactoring

* simplify recording preview editor ([fb6ec0f](https://github.com/erikmartinjordan/pico/commit/fb6ec0fbcb060266d6ae49dd4296602b520712ee))
* streamline recording preview editor ([7d9fddb](https://github.com/erikmartinjordan/pico/commit/7d9fddb5a6ebe35aefa8bf90175a21e4464d0da4))
* streamline recording preview editor ([f8ed390](https://github.com/erikmartinjordan/pico/commit/f8ed39014e0e8d3c5e27b474c0e899dd91d61640))

## 1.0.0 (2026-05-27)


### Bug Fixes

* **1:** keep clear canvas in pill mode ([e6e089f](https://github.com/erikmartinjordan/pico/commit/e6e089f4ce25ccab628a58f68ffda5afd598b330))
* **2:** smooth recording camera and cursor motion ([3a6a79a](https://github.com/erikmartinjordan/pico/commit/3a6a79a7cc1018156ab42e1bfa4f98a83d671daf))
* **3:** apply preference changes immediately ([3a84273](https://github.com/erikmartinjordan/pico/commit/3a842734239fca11d88b4ecaaddce4018e3a73ed))
* **4:** suppress pill-mode recording save toasts ([74385ef](https://github.com/erikmartinjordan/pico/commit/74385efc967f38fcb1b8d38a46a49f8d6d9523b7))
* **5:** show recording save progress after export starts ([01187c2](https://github.com/erikmartinjordan/pico/commit/01187c2a314251594a834f0a81a35cbdd00f19dd))
* **6:** use native mac preferences styling ([1fb01c3](https://github.com/erikmartinjordan/pico/commit/1fb01c3eb33c707a3f3170dd6428af75c871b3d8))
* **7:** prevent capture overlay black flash ([e4ad61d](https://github.com/erikmartinjordan/pico/commit/e4ad61d0734aa2e64291c5c74544ccd5bc3ffb41))
* **8:** map recording regions to pixel space ([7a02949](https://github.com/erikmartinjordan/pico/commit/7a029492ac6f5a5e8f4a8630011ffe1180163a71))
* harden release builds and align portable artifacts ([39d7d72](https://github.com/erikmartinjordan/pico/commit/39d7d72eb84d5ffa4db4053fa07e2fc19be0eac9))
* harden release builds and align portable artifacts ([cfd8bb1](https://github.com/erikmartinjordan/pico/commit/cfd8bb1ec4f7b6fddf96bdcd235c3a4506e1e435))

## v0.0.0

Initial public release baseline for pico.
