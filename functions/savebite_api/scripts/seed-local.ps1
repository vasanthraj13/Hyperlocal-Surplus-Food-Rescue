$ErrorActionPreference = 'Stop'

if (-not $env:SAVEBITE_SEED_TOKEN) {
  throw 'Set SAVEBITE_SEED_TOKEN in the environment before running the seed script.'
}

$apiBase = if ($env:SAVEBITE_API_URL) {
  $env:SAVEBITE_API_URL.TrimEnd('/')
} else {
  'http://localhost:3000/server/savebite_api/execute'
}

$headers = @{ 'x-seed-token' = $env:SAVEBITE_SEED_TOKEN }
$result = Invoke-RestMethod -Method Post -Uri "$apiBase/api/admin/seed" -Headers $headers -ContentType 'application/json' -Body '{}'
$result | ConvertTo-Json -Depth 6
