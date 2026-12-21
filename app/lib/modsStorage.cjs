// DFF NATIVE MOD STORAGE: File-backed mod directory scanner and loader
//
// Desktop shell's interface to <userData>/Mods/<modId>/...
// Scans folders, reads manifest.json, and safely loads mod files without path traversal.
// Follows the same doctrine as fileStorage.cjs (plain Node, CommonJS, no Electron imports).

'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const BUNDLED_MARKER = '.dff-bundled.json';
const MAX_MOD_BINARY_BYTES = 16 * 1024 * 1024;
const MAX_MOD_LIST_FILES = 2000;
const MAX_MOD_LIST_DEPTH = 12;

function createModsStorage(userDataRoot, { seedExamples = false, bundledExamplesDir = null } = {}) {
  const modsDir = path.join(userDataRoot, 'Mods');

  function ensureDir() {
    try {
      if (!fs.existsSync(modsDir)) {
        fs.mkdirSync(modsDir, { recursive: true });
      }
    } catch (e) {
      console.error('[ModsStorage] Failed to create Mods directory:', e?.message ?? e);
    }
  }

  function findBundledExamplesDir() {
    if (bundledExamplesDir) return bundledExamplesDir;
    const candidates = [
      ...(process.resourcesPath
        ? [
            path.join(process.resourcesPath, 'app.asar.unpacked', 'mods', 'examples'),
            path.join(process.resourcesPath, 'mods', 'examples'),
            path.join(process.resourcesPath, 'app', 'mods', 'examples'),
          ]
        : []),
      path.resolve(__dirname, '..', '..', 'mods', 'examples'),
      path.resolve(__dirname, '..', 'mods', 'examples'),
      path.resolve(__dirname, '..', 'dist', 'mods', 'examples'),
    ];
    for (const cand of candidates) {
      if (fs.existsSync(cand)) return cand;
    }
    return null;
  }

  function copyDirSync(src, dest) {
    fs.mkdirSync(dest, { recursive: true });
    for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, ent.name);
      const d = path.join(dest, ent.name);
      if (ent.isDirectory()) {
        copyDirSync(s, d);
      } else if (ent.isFile()) {
        fs.writeFileSync(d, fs.readFileSync(s));
      }
    }
  }

  function collectModFiles(dir) {
    const out = [];
    const walk = (rel) => {
      const abs = rel ? path.join(dir, rel) : dir;
      for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
        const relPath = rel ? `${rel}/${ent.name}` : ent.name;
        if (ent.isDirectory()) {
          walk(relPath);
        } else if (ent.isFile() && relPath !== BUNDLED_MARKER) {
          out.push(relPath);
        }
      }
    };
    walk('');
    return out.sort();
  }

  function hashDirFiles(dir, files) {
    const h = crypto.createHash('sha256');
    for (const relPath of files) {
      h.update(relPath, 'utf8');
      h.update('\0');
      h.update(fs.readFileSync(path.join(dir, relPath)));
      h.update('\0');
    }
    return h.digest('hex');
  }

  function writeBundledMarker(targetPath, sha256, files) {
    fs.writeFileSync(
      path.join(targetPath, BUNDLED_MARKER),
      JSON.stringify({ schema: 1, sha256, files }, null, 2) + '\n',
      'utf8',
    );
  }

  function readBundledMarker(targetPath) {
    const markerPath = path.join(targetPath, BUNDLED_MARKER);
    try {
      if (!fs.existsSync(markerPath)) return null;
      const parsed = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
      if (
        parsed &&
        parsed.schema === 1 &&
        typeof parsed.sha256 === 'string' &&
        Array.isArray(parsed.files)
      ) {
        return parsed;
      }
    } catch {
      // treat corrupt marker as missing
    }
    return null;
  }

  function seedBundledExamples() {
    if (!seedExamples) return;
    try {
      const examplesDir = findBundledExamplesDir();
      if (!examplesDir || !fs.existsSync(examplesDir)) return;

      const bundled = fs.readdirSync(examplesDir, { withFileTypes: true });
      for (const ent of bundled) {
        if (!ent.isDirectory()) continue;
        const srcDir = path.join(examplesDir, ent.name);
        const targetPath = path.join(modsDir, ent.name);
        try {
          const bundledFiles = collectModFiles(srcDir);
          const bundledHash = hashDirFiles(srcDir, bundledFiles);

          if (!fs.existsSync(targetPath)) {
            copyDirSync(srcDir, targetPath);
            writeBundledMarker(targetPath, bundledHash, bundledFiles);
            continue;
          }

          const marker = readBundledMarker(targetPath);
          if (!marker) {
            copyDirSync(srcDir, targetPath);
            writeBundledMarker(targetPath, bundledHash, bundledFiles);
            continue;
          }

          if (marker.sha256 === bundledHash) continue;

          const currentFiles = collectModFiles(targetPath);
          const currentHash = hashDirFiles(targetPath, currentFiles);
          if (currentHash === marker.sha256) {
            const bundledSet = new Set(bundledFiles);
            const targetRoot = path.resolve(targetPath);
            for (const oldRel of marker.files) {
              if (!bundledSet.has(oldRel)) {
                const candidate = path.resolve(targetRoot, oldRel);
                if (candidate.startsWith(targetRoot + path.sep) && fs.existsSync(candidate)) {
                  fs.unlinkSync(candidate);
                }
              }
            }
            copyDirSync(srcDir, targetPath);
            writeBundledMarker(targetPath, bundledHash, bundledFiles);
          } else {
            console.info(`[ModsStorage] Preserving local edits in bundled mod ${ent.name}`);
          }
        } catch (err) {
          console.warn(`[ModsStorage] Failed to sync mod ${ent.name}:`, err?.message ?? err);
        }
      }
    } catch (e) {
      console.warn('[ModsStorage] Failed to seed bundled examples:', e?.message ?? e);
    }
  }

  ensureDir();
  seedBundledExamples();

  function listMods() {
    ensureDir();
    seedBundledExamples();
    const results = [];
    let entries = [];
    try {
      entries = fs.readdirSync(modsDir, { withFileTypes: true });
    } catch (e) {
      console.warn('[ModsStorage] Failed to read Mods directory:', e?.message ?? e);
      return results;
    }

    for (const ent of entries) {
      if (!ent.isDirectory()) continue;
      const modFolder = path.join(modsDir, ent.name);
      const manifestPath = path.join(modFolder, 'manifest.json');
      if (fs.existsSync(manifestPath)) {
        try {
          const raw = fs.readFileSync(manifestPath, 'utf8');
          const manifest = JSON.parse(raw);
          results.push({
            folder: ent.name,
            id: manifest.id || ent.name,
            manifest,
            path: modFolder,
          });
        } catch (e) {
          console.error(`[ModsStorage] Corrupted manifest in ${ent.name}:`, e?.message ?? e);
          results.push({
            folder: ent.name,
            id: ent.name,
            error: e?.message ?? 'JSON parse error',
            path: modFolder,
          });
        }
      }
    }
    return results;
  }

  function resolveModSubpath(modFolder, relPath, { allowDir = false, allowRoot = false } = {}) {
    const cleanFolder = typeof modFolder === 'string' ? modFolder.trim() : '';
    if (!cleanFolder || cleanFolder !== modFolder || /[/\\]/.test(cleanFolder) || cleanFolder === '.' || cleanFolder === '..') {
      return null;
    }
    if (typeof relPath !== 'string' || relPath.includes('\0')) {
      return null;
    }
    const cleanRel = relPath.replace(/\\/g, '/').trim();
    const parts = cleanRel.split('/').filter((p) => p.length > 0 && p !== '.');
    if (parts.some((p) => p === '..')) {
      console.warn(`[ModsStorage] Blocked path traversal attempt: ${relPath}`);
      return null;
    }
    if (!allowRoot && parts.length === 0) {
      return null;
    }

    const modRoot = path.resolve(modsDir, modFolder);
    if (!fs.existsSync(modRoot)) return null;
    let realModsDir;
    let realModRoot;
    try {
      realModsDir = fs.realpathSync(modsDir);
      realModRoot = fs.realpathSync(modRoot);
    } catch {
      return null;
    }
    if (!realModRoot.startsWith(realModsDir + path.sep)) {
      console.warn(`[ModsStorage] Blocked mod root outside Mods dir: ${modFolder}`);
      return null;
    }

    const candidate = parts.length === 0 ? modRoot : path.resolve(modRoot, parts.join(path.sep));
    if (candidate !== modRoot && !candidate.startsWith(modRoot + path.sep)) {
      console.warn(`[ModsStorage] Blocked path traversal attempt: ${relPath}`);
      return null;
    }
    if (!fs.existsSync(candidate)) return null;

    let realCandidate;
    let stat;
    try {
      realCandidate = fs.realpathSync(candidate);
      if (realCandidate !== realModRoot && !realCandidate.startsWith(realModRoot + path.sep)) {
        console.warn(`[ModsStorage] Blocked symlink escape outside mod folder: ${relPath}`);
        return null;
      }
      stat = fs.statSync(realCandidate);
    } catch {
      return null;
    }

    if (allowDir ? !stat.isDirectory() : !stat.isFile()) return null;
    return { realCandidate, realModRoot, stat };
  }

  function readModFile(modFolder, relPath) {
    const resolved = resolveModSubpath(modFolder, relPath);
    if (!resolved) return null;
    try {
      return fs.readFileSync(resolved.realCandidate, 'utf8');
    } catch (e) {
      console.error(`[ModsStorage] Error reading ${resolved.realCandidate}:`, e?.message ?? e);
      return null;
    }
  }

  function readModFileBytes(modFolder, relPath) {
    const resolved = resolveModSubpath(modFolder, relPath);
    if (!resolved) return null;
    if (resolved.stat.size > MAX_MOD_BINARY_BYTES) {
      console.warn(`[ModsStorage] Blocked oversized binary read (${resolved.stat.size} bytes): ${relPath}`);
      return null;
    }
    try {
      const buf = fs.readFileSync(resolved.realCandidate);
      return new Uint8Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    } catch (e) {
      console.error(`[ModsStorage] Error reading bytes ${resolved.realCandidate}:`, e?.message ?? e);
      return null;
    }
  }

  function listModFiles(modFolder, subDir = '') {
    const resolved = resolveModSubpath(modFolder, typeof subDir === 'string' ? subDir : '', {
      allowDir: true,
      allowRoot: true,
    });
    if (!resolved) return [];

    const { realCandidate: startDir, realModRoot } = resolved;
    const startRel = path.relative(realModRoot, startDir).split(path.sep).filter(Boolean).join('/');
    const out = [];
    const visitedRealDirs = new Set([startDir]);

    const walk = (absDir, relPrefix, depth) => {
      if (depth > MAX_MOD_LIST_DEPTH || out.length >= MAX_MOD_LIST_FILES) return;
      let entries;
      try {
        entries = fs.readdirSync(absDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (out.length >= MAX_MOD_LIST_FILES) break;
        if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
        const absChild = path.join(absDir, ent.name);
        let realChild;
        let stat;
        try {
          realChild = fs.realpathSync(absChild);
          if (!realChild.startsWith(realModRoot + path.sep)) continue;
          stat = fs.statSync(realChild);
        } catch {
          continue;
        }
        const relPath = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
        if (stat.isDirectory()) {
          if (visitedRealDirs.has(realChild)) continue;
          visitedRealDirs.add(realChild);
          walk(realChild, relPath, depth + 1);
        } else if (stat.isFile()) {
          out.push(relPath);
        }
      }
    };

    walk(startDir, startRel, 0);
    return out.sort();
  }

  return {
    dir: modsDir,
    listMods,
    readModFile,
    readModFileBytes,
    listModFiles,
  };
}

module.exports = { createModsStorage };
