param(
    [int]$Port = 8080
)

$Root = $PSScriptRoot
$Prefix = "http://localhost:$Port/"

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

Start-Process $Prefix

$MimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".mjs"  = "application/javascript; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".json" = "application/json; charset=utf-8"
    ".glb"  = "model/gltf-binary"
    ".gltf" = "model/gltf+json"
    ".bin"  = "application/octet-stream"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".jpeg" = "image/jpeg"
    ".svg"  = "image/svg+xml"
    ".wav"  = "audio/wav"
    ".mp3"  = "audio/mpeg"
    ".mpeg" = "audio/mpeg"
    ".ogg"  = "audio/ogg"
}

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $Request = $Context.Request
        $Response = $Context.Response
        $IsHead = $Request.HttpMethod -eq 'HEAD'

        try {
            $RelPath = $Request.Url.LocalPath.TrimStart('/')
            if ([string]::IsNullOrWhiteSpace($RelPath)) {
                $RelPath = "index.html"
            }

            $SafeRelPath = $RelPath -replace '/', [System.IO.Path]::DirectorySeparatorChar
            $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $SafeRelPath))

            # Prevent directory traversal outside root
            if (-not $FullPath.StartsWith([System.IO.Path]::GetFullPath($Root))) {
                $Response.StatusCode = 403
                continue
            }

            # Map /models/... to /public/models/... when served without Vite
            if (-not (Test-Path $FullPath -PathType Leaf)) {
                $PublicCandidate = [System.IO.Path]::GetFullPath((Join-Path (Join-Path $Root "public") $SafeRelPath))
                if ($PublicCandidate.StartsWith([System.IO.Path]::GetFullPath($Root)) -and (Test-Path $PublicCandidate -PathType Leaf)) {
                    $FullPath = $PublicCandidate
                }
            }

            if (Test-Path $FullPath -PathType Leaf) {
                $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
                $Response.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
                if ($Ext -in @('.html', '.js', '.mjs', '.css')) {
                    $Response.AddHeader("Cache-Control", "no-store, no-cache, must-revalidate")
                } else {
                    $Response.AddHeader("Cache-Control", "public, max-age=86400")
                }
                $FileInfo = Get-Item $FullPath
                $Response.ContentLength64 = $FileInfo.Length
                if (-not $IsHead) {
                    $Fs = [System.IO.File]::OpenRead($FullPath)
                    try {
                        $Fs.CopyTo($Response.OutputStream)
                    } finally {
                        $Fs.Dispose()
                    }
                }
            } else {
                $Response.StatusCode = 404
                $NotFound = [System.Text.Encoding]::UTF8.GetBytes("404 - No encontrado: $RelPath")
                $Response.ContentLength64 = $NotFound.Length
                if (-not $IsHead) {
                    $Response.OutputStream.Write($NotFound, 0, $NotFound.Length)
                }
            }
        } catch {
            # Ignorar errores de conexión cerrada por el navegador
        } finally {
            try { $Response.Close() } catch {}
        }
    }
} finally {
    $Listener.Stop()
    $Listener.Close()
}
