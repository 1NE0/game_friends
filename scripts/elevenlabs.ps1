param(
  [Parameter(Mandatory = $true)]
  [ValidateSet('sfx', 'tts', 'voices', 'quota')]
  [string]$Action,

  [string]$ApiKey = $env:ELEVENLABS_API_KEY,
  [string]$Text = '',
  [string]$OutFile = '',
  [string]$VoiceId = 'pNInz6obpgDQGcFmaJgB', # Adam (multilingual)
  [string]$ModelId = 'eleven_multilingual_v2',
  [double]$DurationSeconds = 0,
  [double]$PromptInfluence = 0.35
)

$ErrorActionPreference = 'Stop'

if ([string]::IsNullOrWhiteSpace($ApiKey)) {
  throw 'Falta -ApiKey o la variable de entorno ELEVENLABS_API_KEY.'
}

$headers = @{
  'xi-api-key' = $ApiKey
  'Content-Type' = 'application/json'
}

switch ($Action) {
  'quota' {
    $res = Invoke-RestMethod -Uri 'https://api.elevenlabs.io/v1/user/subscription' -Method Get -Headers @{ 'xi-api-key' = $ApiKey }
    Write-Output "Tier: $($res.tier) | Usados: $($res.character_count) / $($res.character_limit)"
  }

  'voices' {
    $res = Invoke-RestMethod -Uri 'https://api.elevenlabs.io/v1/voices' -Method Get -Headers @{ 'xi-api-key' = $ApiKey }
    $res.voices | ForEach-Object {
      Write-Output "$($_.name) -> $($_.voice_id)"
    }
  }

  'sfx' {
    if ([string]::IsNullOrWhiteSpace($Text) -or [string]::IsNullOrWhiteSpace($OutFile)) {
      throw 'Para -Action sfx debes indicar -Text y -OutFile.'
    }
    $dir = Split-Path -Parent $OutFile
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }

    $bodyObj = @{
      text = $Text
      prompt_influence = $PromptInfluence
    }
    if ($DurationSeconds -gt 0) {
      $bodyObj.duration_seconds = $DurationSeconds
    }
    $body = $bodyObj | ConvertTo-Json -Depth 4
    Invoke-WebRequest -Uri 'https://api.elevenlabs.io/v1/sound-generation' -Method Post -Headers $headers -Body $body -OutFile $OutFile
    $size = (Get-Item $OutFile).Length
    Write-Output "SFX guardado en $OutFile ($size bytes)"
  }

  'tts' {
    if ([string]::IsNullOrWhiteSpace($Text) -or [string]::IsNullOrWhiteSpace($OutFile)) {
      throw 'Para -Action tts debes indicar -Text y -OutFile.'
    }
    $dir = Split-Path -Parent $OutFile
    if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }

    $body = @{
      text = $Text
      model_id = $ModelId
      voice_settings = @{
        stability = 0.45
        similarity_boost = 0.78
      }
    } | ConvertTo-Json -Depth 4

    $url = "https://api.elevenlabs.io/v1/text-to-speech/$VoiceId"
    Invoke-WebRequest -Uri $url -Method Post -Headers $headers -Body $body -OutFile $OutFile
    $size = (Get-Item $OutFile).Length
    Write-Output "TTS guardado en $OutFile ($size bytes)"
  }
}
