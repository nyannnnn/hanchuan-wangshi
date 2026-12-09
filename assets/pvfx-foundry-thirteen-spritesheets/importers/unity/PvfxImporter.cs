// PVFX Foundry drop-in importer for Unity (CC0 1.0).
//
// Place this file inside an `Editor/` folder in your Unity project (e.g. `Assets/Editor/PvfxImporter.cs`).
// Select one or more PVFX Foundry `manifest.json` files (or a parent folder) in the Project window,
// then choose: Assets -> PVFX Foundry -> Import Sprite Sheet & AnimationClip.
//
// Works with both `grid` and `packed` sheets, preserves exact per-frame hold durations,
// sets Point filtering with no compression, applies exact Foundry pivots, and configures looping.

#if UNITY_EDITOR
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEngine;

namespace PvfxFoundry
{
    public static class PvfxImporter
    {
        private const string ExpectedSchema = "pvfx.fx.export-manifest/1";

        [Serializable]
        private class Manifest
        {
            public string schema;
            public string profile;
            public string program;
            public string tier;
            public string loop_mode;
            public float[] source_size;
            public float[] pivot;
            public FrameEntry[] frames;
        }

        [Serializable]
        private class FrameEntry
        {
            public int frame;
            public Duration duration;
            public float[] visible_bounds;
            public float[] trim_bounds;
            public float[] trimmed_pivot;
            public SheetRect sheet;
        }

        [Serializable]
        private class Duration
        {
            public float numerator_ms;
            public float denominator;
        }

        [Serializable]
        private class SheetRect
        {
            public string image;
            public float x;
            public float y;
            public float width;
            public float height;
            public float scale;
        }

        [MenuItem("Assets/PVFX Foundry/Import Sprite Sheet & AnimationClip", false, 310)]
        public static void ImportSelected()
        {
            var manifests = CollectSelectedManifests();
            if (manifests.Count == 0)
            {
                Debug.LogWarning("PVFX: Select one or more manifest.json files (or a folder containing them).");
                return;
            }

            int imported = 0;
            foreach (string path in manifests)
            {
                if (ImportManifest(path))
                    imported++;
            }

            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log($"PVFX: Imported {imported} / {manifests.Count} effect(s).");
        }

        public static bool ImportManifest(string manifestAssetPath)
        {
            string fullPath = Path.GetFullPath(manifestAssetPath);
            if (!File.Exists(fullPath))
                return false;

            var manifest = JsonUtility.FromJson<Manifest>(File.ReadAllText(fullPath));
            if (manifest == null || manifest.schema != ExpectedSchema || manifest.frames == null || manifest.frames.Length == 0)
            {
                Debug.LogError($"PVFX: {manifestAssetPath} is not a valid {ExpectedSchema} file.");
                return false;
            }

            string dir = Path.GetDirectoryName(manifestAssetPath)?.Replace('\\', '/') ?? "Assets";
            string sheetName = manifest.frames[0].sheet.image;
            string sheetAssetPath = $"{dir}/{sheetName}";

            var importer = AssetImporter.GetAtPath(sheetAssetPath) as TextureImporter;
            if (importer == null)
            {
                Debug.LogError($"PVFX: Could not find TextureImporter for {sheetAssetPath}.");
                return false;
            }

            // Read actual texture height for top-left -> bottom-left Y conversion.
            int texWidth = 0;
            int texHeight = 0;
            importer.GetSourceTextureWidthAndHeight(out texWidth, out texHeight);

            string effectName = string.IsNullOrEmpty(manifest.program)
                ? "pvfx_effect"
                : manifest.program.Split('/').Last();

            var metas = new List<SpriteMetaData>(manifest.frames.Length);
            bool isPacked = manifest.profile != null && manifest.profile.Contains("packed");

            foreach (var f in manifest.frames)
            {
                float sw = Mathf.Max(1f, f.sheet.width);
                float sh = Mathf.Max(1f, f.sheet.height);
                float scale = f.sheet.scale > 0f ? f.sheet.scale : 1f;
                float unityY = texHeight - f.sheet.y - sh;

                float px;
                float py;
                if (isPacked && f.trimmed_pivot != null && f.trimmed_pivot.Length == 2)
                {
                    px = (f.trimmed_pivot[0] * scale) / sw;
                    py = 1f - ((f.trimmed_pivot[1] * scale) / sh);
                }
                else if (manifest.pivot != null && manifest.pivot.Length == 2)
                {
                    px = (manifest.pivot[0] * scale) / sw;
                    py = 1f - ((manifest.pivot[1] * scale) / sh);
                }
                else
                {
                    px = 0.5f;
                    py = 0.5f;
                }

                metas.Add(new SpriteMetaData
                {
                    name = $"{effectName}_{f.frame:D3}",
                    rect = new Rect(f.sheet.x, unityY, sw, sh),
                    alignment = (int)SpriteAlignment.Custom,
                    pivot = new Vector2(px, py)
                });
            }

            importer.textureType = TextureImporterType.Sprite;
            importer.spriteImportMode = SpriteImportMode.Multiple;
            importer.filterMode = FilterMode.Point;
            importer.textureCompression = TextureImporterCompression.Uncompressed;
            importer.npotScale = TextureImporterNPOTScale.None;
            importer.mipmapEnabled = false;
            importer.alphaIsTransparency = true;
            importer.spritePixelsPerUnit = 16f;
#pragma warning disable 618
            importer.spritesheet = metas.ToArray();
#pragma warning restore 618
            importer.SaveAndReimport();

            var sprites = AssetDatabase.LoadAllAssetsAtPath(sheetAssetPath)
                .OfType<Sprite>()
                .ToDictionary(s => s.name, s => s);

            var clip = new AnimationClip();
            float firstMs = Math.Max(1f, manifest.frames[0].duration.numerator_ms / Math.Max(1f, manifest.frames[0].duration.denominator));
            clip.frameRate = 1000f / firstMs;

            var settings = AnimationUtility.GetAnimationClipSettings(clip);
            settings.loopTime = manifest.loop_mode == "loop";
            AnimationUtility.SetAnimationClipSettings(clip, settings);

            var keyframes = new List<ObjectReferenceKeyframe>(manifest.frames.Length + 1);
            float time = 0f;
            foreach (var f in manifest.frames)
            {
                string spriteName = $"{effectName}_{f.frame:D3}";
                sprites.TryGetValue(spriteName, out Sprite sprite);
                keyframes.Add(new ObjectReferenceKeyframe { time = time, value = sprite });
                float durMs = f.duration.numerator_ms / Math.Max(1f, f.duration.denominator);
                time += durMs / 1000f;
            }

            // Hold the last frame for its full duration.
            if (keyframes.Count > 0)
            {
                keyframes.Add(new ObjectReferenceKeyframe
                {
                    time = Mathf.Max(0f, time - (1f / clip.frameRate) * 0.01f),
                    value = keyframes[keyframes.Count - 1].value
                });
            }

            var binding = new EditorCurveBinding
            {
                type = typeof(SpriteRenderer),
                path = string.Empty,
                propertyName = "m_Sprite"
            };
            AnimationUtility.SetObjectReferenceCurve(clip, binding, keyframes.ToArray());

            string clipPath = $"{dir}/{effectName}.anim";
            if (AssetDatabase.LoadAssetAtPath<AnimationClip>(clipPath) != null)
                AssetDatabase.DeleteAsset(clipPath);
            AssetDatabase.CreateAsset(clip, clipPath);
            return true;
        }

        private static List<string> CollectSelectedManifests()
        {
            var results = new List<string>();
            foreach (var obj in Selection.objects)
            {
                string path = AssetDatabase.GetAssetPath(obj);
                if (string.IsNullOrEmpty(path))
                    continue;
                if (AssetDatabase.IsValidFolder(path))
                {
                    foreach (string full in Directory.GetFiles(Path.GetFullPath(path), "manifest.json", SearchOption.AllDirectories))
                    {
                        string rel = full.Replace('\\', '/');
                        int idx = rel.IndexOf("/Assets/", StringComparison.Ordinal);
                        if (idx >= 0)
                            results.Add(rel.Substring(idx + 1));
                    }
                }
                else if (path.EndsWith("manifest.json", StringComparison.OrdinalIgnoreCase))
                {
                    results.Add(path);
                }
            }
            return results.Distinct().ToList();
        }
    }
}
#endif
