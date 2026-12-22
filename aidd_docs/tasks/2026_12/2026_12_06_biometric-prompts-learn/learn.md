## 2026-12-06 - Session: repeated fingerprint and Face ID prompts, Android distribution

| Lesson | Destination | Decision |
| --- | --- | --- |
| A mobile bug fix derived only from reading the code is a hypothesis; look for the symptom in production data per platform, then report per platform what is proven | `.claude/rules/05-workflows-and-processes/mobile-bug-evidence.md` | validated |
| A client-key refusal relocks iOS only on `ERR_ENCRYPTION_KEY_CHECK_FAILED`; Android also on a missing key, ignored once a key is back | `aidd_docs/memory/auth.md` | validated |
