# Third-party notices

NextLead uses open-source libraries installed through npm; each library's own
licence ships inside `node_modules/<library>/LICENSE`.

## Google Maps techniques

Ideas for Google Maps collection (grid search, dedupe by `place_id`, contact-page
crawling for emails, social-link patterns, tech/pixel detection, intent score) come from:

- **google-maps-scraper-kit** — https://github.com/Mahanaicoach/google-maps-scraper-kit
  — MIT Licence.

NextLead re-implements these ideas in TypeScript. Parts derived from that project:

- `electron/scrapers/selectors.ts`: the index positions of place fields inside Google
  Maps result batches, the end-of-list marker, and the place-URL patterns.
- `electron/scrapers/maps.ts`: reading result batches from the network while the
  list scrolls, and the consent-cookie values.

Licence of google-maps-scraper-kit:

```
MIT License

Copyright (c) 2026 Mahan (github.com/Mahanaicoach)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## Nod (n8n)

- Source: https://github.com/n8n-io/nod
- License: Apache License 2.0 — Copyright n8n GmbH and contributors
- Used for: the list of AI providers and their default model names (`src/shared/models.ts`,
  `src/shared/model-defaults.ts`) and the API-key format check (`src/shared/model-keys.ts`),
  adapted in `shared/aiProviders.ts`. Changes: trimmed to providers that work with a plain API key,
  added Ollama and a generic OpenAI-compatible option, rewritten error messages.

A copy of the Apache License 2.0 is available at https://www.apache.org/licenses/LICENSE-2.0.

---

## Yogurt (Frigade)

- Source: https://github.com/FrigadeHQ/yogurt
- License: MIT — Copyright (c) 2026 Frigade
- Used for: the offline-AI model list with download addresses and SHA-256 checksums
  (`catalog/catalog.json`, adapted in `shared/localAi.ts`), the approach of running node-llama-cpp
  in an Electron utility process, and the node-llama-cpp binary-test patch
  (`patches/node-llama-cpp@3.22.1.patch`, re-implemented in `scripts/patch-node-llama-cpp.cjs`).
  Ideas (not code) for the tray, notifications, Electron fuses and auto-update flow.

MIT License: Permission is hereby granted, free of charge, to any person obtaining a copy of this
software and associated documentation files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions: The above copyright notice and
this permission notice shall be included in all copies or substantial portions of the Software.
THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.

The offline-AI models are downloaded by the user from Hugging Face and are not part of NextLead:
Gemma 4 (Google) and Qwen3 (Alibaba Cloud), Apache-2.0.

---

## ical.js

- Source: https://github.com/kewisch/ical.js
- License: Mozilla Public License 2.0 (MPL-2.0) — used unmodified as an npm library to read
  calendar (.ics) files. Its source code is available at the address above.


---

## qrcode-generator

- Source: https://github.com/kazuhikoarase/qrcode-generator
- License: MIT — Copyright (c) 2009 Kazuhiko Arase. Used unmodified as an npm library to draw the
  "Scan to call" QR codes. "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.

## open-bot-avatar

- Source: https://github.com/DominikScholz/open-bot-avatar
- License: MIT — Copyright (c) Dominik Scholz. Used unmodified as an npm library to draw and animate
  "My mascot" (the seven example shapes come from it). The nine extra shapes in
  `shared/mascotShapes.ts` were drawn for NextLead to the same avatar format.
