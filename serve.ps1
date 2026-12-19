param(
    [int]$Port = 8080,
    [switch]$NoOpen
)

$Root = $PSScriptRoot
$Prefix = "http://localhost:$Port/"

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;

public static class ConcurrentStaticServer {
    private static readonly Dictionary<string, string> MimeTypes = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { ".html", "text/html; charset=utf-8" },
        { ".js",   "application/javascript; charset=utf-8" },
        { ".mjs",  "application/javascript; charset=utf-8" },
        { ".css",  "text/css; charset=utf-8" },
        { ".json", "application/json; charset=utf-8" },
        { ".glb",  "model/gltf-binary" },
        { ".gltf", "model/gltf+json" },
        { ".fbx",  "application/octet-stream" },
        { ".bin",  "application/octet-stream" },
        { ".png",  "image/png" },
        { ".jpg",  "image/jpeg" },
        { ".jpeg", "image/jpeg" },
        { ".svg",  "image/svg+xml" },
        { ".wav",  "audio/wav" },
        { ".mp3",  "audio/mpeg" },
        { ".mpeg", "audio/mpeg" },
        { ".ogg",  "audio/ogg" }
    };

    public static void Run(HttpListener listener, string rootDir) {
        string fullRoot = Path.GetFullPath(rootDir);
        while (listener.IsListening) {
            HttpListenerContext ctx;
            try {
                ctx = listener.GetContext();
            } catch {
                break;
            }
            ThreadPool.QueueUserWorkItem(_ => Handle(ctx, fullRoot));
        }
    }

    private static void Handle(HttpListenerContext ctx, string fullRoot) {
        var req = ctx.Request;
        var res = ctx.Response;
        bool isHead = string.Equals(req.HttpMethod, "HEAD", StringComparison.OrdinalIgnoreCase);
        try {
            string relPath = Uri.UnescapeDataString((req.Url.LocalPath ?? "/")).TrimStart('/');
            if (string.IsNullOrWhiteSpace(relPath)) relPath = "index.html";
            string safeRel = relPath.Replace('/', Path.DirectorySeparatorChar);
            string fullPath = Path.GetFullPath(Path.Combine(fullRoot, safeRel));
            if (!fullPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase)) {
                res.StatusCode = 403;
                return;
            }
            if (!File.Exists(fullPath)) {
                string pubCandidate = Path.GetFullPath(Path.Combine(Path.Combine(fullRoot, "public"), safeRel));
                if (pubCandidate.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase) && File.Exists(pubCandidate)) {
                    fullPath = pubCandidate;
                }
            }
            if (!File.Exists(fullPath)) {
                res.StatusCode = 404;
                byte[] nf = Encoding.UTF8.GetBytes("404 - No encontrado: " + relPath);
                res.ContentLength64 = nf.Length;
                if (!isHead) res.OutputStream.Write(nf, 0, nf.Length);
                return;
            }

            var fi = new FileInfo(fullPath);
            string ext = fi.Extension ?? "";
            string mime;
            res.ContentType = MimeTypes.TryGetValue(ext, out mime) ? mime : "application/octet-stream";

            bool isCode = ext.Equals(".html", StringComparison.OrdinalIgnoreCase) ||
                          ext.Equals(".js", StringComparison.OrdinalIgnoreCase) ||
                          ext.Equals(".mjs", StringComparison.OrdinalIgnoreCase) ||
                          ext.Equals(".css", StringComparison.OrdinalIgnoreCase);
            bool isSw = relPath.Equals("sw.js", StringComparison.OrdinalIgnoreCase);
            string etag = "W/\"" + fi.Length + "-" + fi.LastWriteTimeUtc.Ticks + "\"";
            res.AddHeader("ETag", etag);
            res.AddHeader("Cache-Control", (isCode || isSw) ? "no-cache, must-revalidate" : "public, max-age=31536000, immutable");
            if (isSw) res.AddHeader("Service-Worker-Allowed", "/");

            if (req.Headers["If-None-Match"] == etag) {
                res.StatusCode = 304;
                return;
            }

            res.ContentLength64 = fi.Length;
            if (!isHead) {
                using (var fs = new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 65536)) {
                    fs.CopyTo(res.OutputStream);
                }
            }
        } catch {
        } finally {
            try { res.Close(); } catch {}
        }
    }
}
"@

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefix)

try {
    $Listener.Start()
} catch {
    Write-Host "No se pudo iniciar en el puerto $Port. Intenta otro puerto: .\serve.ps1 -Port 8081" -ForegroundColor Red
    exit 1
}

Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  VILLAGORGONA 3D - Servidor Local Activo" -ForegroundColor Green
Write-Host "  Abre en tu navegador: $Prefix" -ForegroundColor Yellow
Write-Host "  Presiona Ctrl+C para detener" -ForegroundColor Gray
Write-Host "=============================================" -ForegroundColor Cyan

if (-not $NoOpen) {
    Start-Process $Prefix
}

try {
    [ConcurrentStaticServer]::Run($Listener, $Root)
} finally {
    $Listener.Stop()
    $Listener.Close()
}
