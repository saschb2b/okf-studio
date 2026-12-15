import assert from "node:assert/strict";
import { test } from "node:test";
import { updateManifest } from "./update-manifest.mjs";

const version = "1.2.3";
const assets = ["amd64.AppImage", "amd64.deb", "x64_en-US.msi", "x64-setup.exe"].flatMap((suffix) => {
  const name = `OKF.Studio_${version}_${suffix}`;
  return [{ name, browser_download_url: `https://example.org/${name}` }, { name: `${name}.sig` }];
});
const release = { tag_name: `v${version}`, assets, published_at: "2026-01-01T00:00:00Z" };

function signature(file) {
  const name = file.replace("OKF.Studio", "OKF Studio").replace(/\.sig$/, "");
  return Buffer.from(`trusted comment: timestamp:123\tfile:${name}\tversion:${version}\n`).toString("base64");
}

test("each desktop package has a signed target and legacy clients keep their formats", () => {
  const { platforms } = updateManifest(release, version, signature);
  assert.match(platforms["linux-x86_64-deb"].url, /amd64\.deb$/);
  assert.match(platforms["linux-x86_64-appimage"].url, /\.AppImage$/);
  assert.match(platforms["windows-x86_64-msi"].url, /\.msi$/);
  assert.match(platforms["windows-x86_64-nsis"].url, /-setup\.exe$/);
  assert.deepEqual(platforms["linux-x86_64"], platforms["linux-x86_64-appimage"]);
  assert.deepEqual(platforms["windows-x86_64"], platforms["windows-x86_64-msi"]);
  for (const { url, signature: actual } of Object.values(platforms)) {
    assert.equal(actual, signature(url.split("/").pop() + ".sig"));
  }
});

test("incomplete or mismatched releases cannot publish a manifest", () => {
  for (const omitted of assets) {
    const partial = { ...release, assets: assets.filter((asset) => asset !== omitted) };
    assert.throws(() => updateManifest(partial, version, signature), /Missing release/);
  }
  assert.throws(() => updateManifest(release, "1.2.4", signature), /Release tag/);
  assert.throws(() => updateManifest(release, version, () => ""), /Signature/);
  assert.throws(() => updateManifest(release, version, () => signature(assets[1].name)), /Signature/);
});
