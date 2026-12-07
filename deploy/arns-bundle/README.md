# arns-bundle

Builds `www/vendor/ario-sdk.js`, the one file the overlord names page (`www/overlord-names.html`) loads to read and
write ar.io names. The ar.io SDK is written for Node and bundlers; this gives the site a single browser module with no
CDN.

```bash
cd deploy/arns-bundle
npm install --ignore-scripts @ar.io/sdk@4.5.2 buffer@6.0.3 events @noble/hashes@2.5.0 esbuild
npx esbuild src/entry.js --bundle --format=esm --platform=browser --target=es2022 --minify --legal-comments=none \
  --define:global=globalThis --alias:crypto=./src/crypto-shim.js --inject:./src/buffer-inject.js \
  --outfile=../../www/vendor/ario-sdk.js
```

`src/crypto-shim.js` stands in for the two Node `crypto` calls the SDK makes (sha256 and random bytes).
`src/buffer-inject.js` supplies `Buffer`. `node_modules/` is not kept in the repository.
