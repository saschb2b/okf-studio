import { readFileSync } from "node:fs";
import { join } from "node:path";

export function updateManifest(release, version, readSignature) {
  if (release.tag_name !== `v${version}` && release.tag_name !== version) {
    throw new Error(`Release tag ${release.tag_name} does not match Studio ${version}`);
  }
  const assets = new Map(release.assets.map((asset) => [asset.name, asset]));
  function signed(suffix) {
    const name = `OKF.Studio_${version}_${suffix}`;
    const asset = assets.get(name);
    if (!asset?.browser_download_url || !assets.has(`${name}.sig`)) {
      throw new Error(`Missing release package or signature for ${name}`);
    }
    const signature = readSignature(`${name}.sig`).trim();
    const comment = Buffer.from(signature, "base64").toString("utf8")
      .split(/\r?\n/).find((line) => line.startsWith("trusted comment: "));
    const fields = comment?.split("\t") ?? [];
    if (!fields.includes(`version:${version}`) || !fields.includes(`file:${name.replace("OKF.Studio", "OKF Studio")}`)) {
      throw new Error(`Signature does not name release package ${name}`);
    }
    return { url: asset.browser_download_url, signature };
  }

  // Older clients request the keys without an installer suffix.
  const appimage = signed("amd64.AppImage");
  const msi = signed("x64_en-US.msi");
  return {
    version,
    pub_date: release.published_at,
    platforms: {
      "linux-x86_64": appimage,
      "linux-x86_64-appimage": appimage,
      "linux-x86_64-deb": signed("amd64.deb"),
      "windows-x86_64": msi,
      "windows-x86_64-msi": msi,
      "windows-x86_64-nsis": signed("x64-setup.exe"),
    },
  };
}

if (import.meta.main) {
  const [, , releaseFile, signatures] = process.argv;
  const release = JSON.parse(readFileSync(releaseFile, "utf8"));
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const manifest = updateManifest(release, version, (name) => readFileSync(join(signatures, name), "utf8"));
  console.log(JSON.stringify(manifest, null, 2));
}
