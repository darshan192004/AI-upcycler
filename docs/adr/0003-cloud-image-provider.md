# ADR-0003: OpenAI Images adapter with keystore-only credentials

**Date**: 2026-11-29
**Status**: accepted
**Deciders**: device owner (user, via ADR-0001), AI implementation agent

## Context

ADR-0001 selected OpenAI Images as the first cloud image provider for the
master-owned image path. Images are generated in the cloud rather than sharded
across devices; the master alone holds the provider credential. The key is a
long-lived secret, so it must never be checked into the repo, embedded in test
fixtures, written to app files or AsyncStorage, returned from an API, rendered
in UI state, or included in an error/log message. The host used to implement
this task has no provisioned Android/Windows build and no real credential, so
the provider must be verifiable offline with injected IO and a deterministic
mock.

## Decision

Implement one master-side adapter (`packages/cloud-images/src/provider.ts`)
with an injected HTTP client and a fixed `b64_json` response contract. The key
is read on demand from an injected OS-keystore bridge
(`packages/cloud-images/src/secretStore.ts`) under the single scope
`provider:openai`; UI and API surfaces use a boolean presence check and never
receive the key. Failures are fixed-code errors with fixed messages that carry
no upstream or native exception text. `MockOpenAIImageProvider` returns a
synthetic image and ignores the credential for no-real-key tests.

## Alternatives Considered

### Gemini Images
- **Pros**: present in the legacy registry; a second provider would prove the
  adapter boundary.
- **Cons**: different request/response shape; not the requested first provider.
- **Why not**: deferred by ADR-0001; adding it now increases scope before the
  first end-to-end demo.

### Direct fetch from the image screen
- **Pros**: fewer files and no adapter interface.
- **Cons**: puts the key in component state, makes offline tests impossible,
  and couples UI code to a vendor payload format.
- **Why not**: rejected — the key must stay behind the keystore boundary and the
  UI must only see an image and a fixed error.

### Store the key in app preferences/AsyncStorage
- **Pros**: simplest cross-platform implementation.
- **Cons**: unencrypted at rest, easy to leak via backups, logs, or debug views.
- **Why not**: rejected — ADR-0001 requires OS keystore storage.

## Consequences

### Positive
- Offline tests exercise the real request body, header construction, response
  parsing, and failure masking without a network call or a real key.
- One narrow `SecretStore` interface covers Android Keystore and Windows
  Credential Manager bridges; app code never imports a native module directly.
- Generated images contain no credential field, so a result object can be sent
  to UI or over the LAN API without leaking the key.

### Negative
- The real provider path has not been exercised against OpenAI: no credential
  was available, and no app build exists on this host.
- Adding a second provider later requires another adapter and credential scope;
  the current `CloudImageProvider.id` is a literal union of one value.
- `b64_json` images are kept in memory as base64, which costs more than a URL;
  it avoids a second authenticated fetch from the app.

### Risks
- **Risk**: a platform bridge could log the value it receives. **Mitigation**:
  the bridge is injected; the app-side implementation must paste secrets only
  to the OS keystore API and never log inputs. This is a provisioned-host
  checkpoint item.
- **Risk**: upstream error bodies could echo the key. **Mitigation**: the
  adapter discards all upstream text and throws fixed `ImageProviderError`
  messages; tests assert no synthetic marker survives a failure.
- **Risk**: a key exists in a keystore but is empty/corrupt. **Mitigation**:
  `createProviderSecretStore` rejects empty values, and `hasProviderKey`
  returns false so the UI shows a clear missing-key state.

## Related

- `docs/adr/0001-v1-replacement-cluster-decisions.md` — provider choice.
- `packages/cloud-images/src/{provider,secretStore}.ts` — implemented boundary.
