# Contributing

Use the Node version in `.nvmrc` and the Yarn version pinned in this repository. Run these commands from the repository root.

```sh
corepack enable
yarn install --immutable
yarn typecheck
yarn lint
yarn test
```

The TypeScript API and TurboModule spec live in `src/`. The iOS implementation uses Swift with an Objective-C++ adapter. The Android implementation uses Kotlin. The [example app](example/) links the local package.

## Pull requests

Describe the user-visible change and include a regression test for bug fixes. For native changes, report the device, OS, React Native version and scenarios you tested. Check permission denial, a short recording and another recording after stopping. Confirm the saved clip plays back with an external player.

Use synthetic recordings when reporting bugs. Remove private file paths, credentials and personal audio from attachments and logs. Follow the [code of conduct](CODE_OF_CONDUCT.md).
