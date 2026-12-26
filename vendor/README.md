# supabase-js 2.120.0, in one file

Self-hosted because some networks block the usual CDNs. This gives the same file, byte for byte, in an empty folder:

```
npm init -y
npm install --save-exact @supabase/supabase-js@2.120.0 iceberg-js@0.8.1 esbuild@0.28.2
echo "export { createClient } from '@supabase/supabase-js'" > entry.js
npx esbuild entry.js --bundle --minify --format=esm --target=es2019 --outfile=supabase-js-2.120.0.js
```

**Different content needs a different file name.** Installed apps keep this file from their cache until its name changes.
The name is in `core.js`, `index.html` (preload) and, as a version, in `supabase/functions/_shared/kit.ts`.

Inside: @supabase/supabase-js, auth-js, functions-js, postgrest-js, realtime-js and storage-js 2.120.0, @supabase/phoenix 0.4.5,
iceberg-js 0.8.1 (MIT) and tslib 2.8.1 (0BSD).

## Licences

@supabase/*: Copyright (c) 2020 Supabase. @supabase/phoenix: Copyright (c) 2014 Chris McCord. iceberg-js: Copyright (c) 2025 Supabase.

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

tslib: Copyright (c) Microsoft Corporation.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.
