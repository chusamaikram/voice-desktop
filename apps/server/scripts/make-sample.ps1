# Generates a 16 kHz mono 16-bit speech sample with Windows' built-in TTS (offline, no network).
param([string]$Out = "sample.wav", [string]$Text = "Um, so hello there. This is a quick test of voice typing. Please send the report by Friday.")
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$s.SetOutputToWaveFile((Join-Path (Get-Location) $Out), $fmt)
$s.Speak($Text)
$s.Dispose()
Write-Output "wrote $Out"
