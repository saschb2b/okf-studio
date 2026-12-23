# Producer compatibility corpus

This directory is a deterministic, network-free parser corpus for bundles made outside OKF Studio.

The `google-*` directories contain reduced, modified excerpts from the GoogleCloudPlatform/knowledge-catalog sample bundles at commit `d44368c15e38e7c92481c5992e4f9b5b421a801d` (2026-06-21). They keep the form of OKF 0.1. Sections that do not affect the declared compatibility contract were omitted. Each modified source file carries a notice. The excerpts remain under Apache-2.0; see `LICENSE-Apache-2.0.txt`.

`okf-acme-retail` is the hand-written OKF 0.3 sample from open-knowledge-format/open-knowledge-format at commit `dfef2d1572aba0f9a1b7d305f6cf02836b62cce1` (2026-12-09). The files are unchanged, and only the generated `viz.html` is left out. They are under Apache-2.0 too. The official validator reports nothing for this bundle, so any finding here is a false alarm.

`adversarial-extensions` was authored for OKF Studio and is covered by the repository's MIT license. It proves that nested producer fields and an encoded Markdown target survive parsing.

`manifest.json` is the test oracle. Refreshing a third-party bundle is a deliberate source update: pin a new commit, review the diff, update the declared expectations, and run `cargo test -p okf-core --test producer_compatibility` without network access.
